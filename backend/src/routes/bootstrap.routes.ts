import { timingSafeEqual } from "crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { hashPassword } from "../utils/password";
import { normalizePhoneNumber } from "../utils/phone";

export const bootstrapRouter = Router();

const inputSchema = z.object({
  phone: z.string().trim().min(1).transform((value, context) => {
    const normalized = normalizePhoneNumber(value);
    if (!normalized) context.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid phone number." });
    return normalized ?? z.NEVER;
  }),
  password: z.string().min(12).max(128),
}).strict();

function tokenMatches(supplied: string | undefined, expected: string): boolean {
  if (!supplied) return false;
  const suppliedBytes = Buffer.from(supplied, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes);
}

bootstrapRouter.post("/", async (req, res, next) => {
  const expectedToken = env.ADMIN_BOOTSTRAP_TOKEN;
  if (!expectedToken) return res.sendStatus(404);

  const authorization = req.get("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(authorization);
  if (!tokenMatches(match?.[1], expectedToken)) return res.sendStatus(404);

  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid phone number or password." });

  try {
    const phone = parsed.data.phone;
    const passwordHash = await hashPassword(parsed.data.password);
    const admin = await prisma.$transaction(async (tx) => {
      // Serialize bootstrap attempts, including requests routed to different function instances.
      // Return an integer scalar: selecting the void lock function directly
      // makes Prisma fail to deserialize PostgreSQL's `void` result type.
      await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(724190331)`;
      const existingAdmin = await tx.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } });
      if (existingAdmin) return null;
      return tx.user.create({ data: { email: null, phone, passwordHash, role: "ADMIN" }, select: { id: true, role: true } });
    });

    if (!admin) return res.status(409).json({ success: false, message: "An admin account already exists." });
    return res.status(201).json({ success: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return res.status(409).json({ success: false, message: "An account with this phone number already exists." });
    }
    return next(error);
  }
});
