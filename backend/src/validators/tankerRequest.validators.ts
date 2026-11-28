import { z } from "zod";

export const createTankerRequestSchema = z.object({
  body: z.object({
    capacityId: z.string().uuid("Invalid capacity id"),
    waterTypeId: z.string().uuid("Invalid water type id"),
    addressId: z.string().uuid("Invalid address id"),
    quantity: z.number().int().min(1).max(20).default(1),
    idempotencyKey: z.string().uuid().optional(),
    availabilityRevision: z.string().length(64).optional(),
    confirmedAvailability: z.boolean().optional(),
    // "COD" is cash on delivery. Optional for backwards compatibility with
    // older clients; defaults to COD.
    paymentMethod: z.enum(["COD", "ONLINE"]).optional(),
    customerNote: z.string().trim().max(1000, "Delivery note must be under 1000 characters").optional(),
  }).superRefine((body, context) => {
    if (body.quantity > 1 && !body.idempotencyKey) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["idempotencyKey"], message: "Bulk bookings require an idempotency key." });
    }
  }),
});

export const estimateTankerRequestSchema = z.object({
  body: z.object({
    capacityId: z.string().uuid("Invalid capacity id"),
    waterTypeId: z.string().uuid("Invalid water type id"),
    addressId: z.string().uuid("Invalid address id"),
    quantity: z.number().int().min(1).max(20),
  }),
});

export const requestIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid request id") }),
});

export const offerIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid offer id") }),
});
