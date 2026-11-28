import { z } from "zod";

export const fleetPerformanceQuerySchema = z.object({
  query: z.object({
    period: z.enum(["daily", "weekly", "monthly", "yearly"]).default("monthly"),
    tankerId: z.string().uuid().optional(),
  }),
});
