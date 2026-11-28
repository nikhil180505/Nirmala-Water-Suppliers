import { z } from "zod";

export const updateSupplierProfileSchema = z.object({
  body: z.object({
    businessName: z
      .string()
      .min(2, "Business name must be at least 2 characters")
      .max(150, "Business name must be under 150 characters"),
    latitude: z.coerce.number().gte(-90).lte(90).optional(),
    longitude: z.coerce.number().gte(-180).lte(180).optional(),
  }).refine(
    (data) => (data.latitude === undefined) === (data.longitude === undefined),
    { message: "Latitude and longitude must be provided together." }
  ),
});

export const supplierAvailabilitySchema = z.object({ body: z.object({ isAvailable: z.boolean() }) });

export const supplierIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid("Invalid supplier id"),
  }),
});

export const listSuppliersQuerySchema = z.object({
  query: z.object({
    status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const rejectSupplierSchema = z.object({
  params: z.object({
    id: z.string().uuid("Invalid supplier id"),
  }),
  body: z.object({
    notes: z
      .string()
      .min(3, "Please provide a brief reason for rejection")
      .max(500, "Notes must be under 500 characters"),
  }),
});
