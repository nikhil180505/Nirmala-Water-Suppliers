import { z } from "zod";

export const createPricingRuleSchema = z.object({
  body: z.object({
    capacityId: z.string().uuid(),
    waterTypeId: z.string().uuid(),
    tankerPrice: z.coerce.number().positive().finite(),
    deliveryCharge: z.coerce.number().nonnegative().finite().optional(),
  }).strict(),
});

export const updatePricingRuleSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    tankerPrice: z.coerce.number().positive().finite().optional(),
    deliveryCharge: z.coerce.number().nonnegative().finite().optional(),
    isActive: z.boolean().optional(),
  }).strict().refine((body) => Object.keys(body).length > 0, { message: "Provide a price, delivery fee, or active state." }),
});

export const pricingQuoteQuerySchema = z.object({
  query: z.object({ capacityId: z.string().uuid(), waterTypeId: z.string().uuid() }),
});

export const marketplaceOptionsQuerySchema = z.object({
  query: z.object({
    latitude: z.coerce.number().finite().gte(-90).lte(90),
    longitude: z.coerce.number().finite().gte(-180).lte(180),
  }),
});

export const createTankerSchema = z.object({
  body: z.object({
    registrationNumber: z
      .string()
      .min(3, "Registration number looks too short")
      .max(30, "Registration number looks too long"),
    capacityId: z.string().uuid("Invalid capacity id").optional(),
    capacityLiters: z.coerce.number().int().positive("Liters must be a positive whole number").max(2_147_483_647).optional(),
    waterTypeId: z.string().uuid("Invalid water type id"),
    description: z.string().max(500, "Description must be under 500 characters").optional(),
  }).strict().refine(
    (body) => (body.capacityId ? 1 : 0) + (body.capacityLiters !== undefined ? 1 : 0) === 1,
    { message: "Choose a configured capacity or enter the tanker's litre capacity." }
  ),
});

export const updateTankerSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid tanker id") }),
  body: z
    .object({
      capacityId: z.string().uuid("Invalid capacity id").optional(),
      waterTypeId: z.string().uuid("Invalid water type id").optional(),
      description: z.string().max(500, "Description must be under 500 characters").optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update.",
    }),
});

export const tankerIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid tanker id") }),
});

export const setAvailabilitySchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid tanker id") }),
  body: z.object({ isActive: z.boolean() }),
});

export const listTankersQuerySchema = z.object({
  query: z
    .object({
      // Admin-only filters — honored only when the requester is an ADMIN;
      // ignored server-side for everyone else (enforced in the service).
      status: z.enum(["PENDING_APPROVAL", "ACTIVE", "INACTIVE", "REJECTED", "RETIRED"]).optional(),
      supplierId: z.string().uuid("Invalid supplier id").optional(),

      // Public browsing filters
      capacityId: z.string().uuid("Invalid capacity id").optional(),
      waterTypeId: z.string().uuid("Invalid water type id").optional(),
      minPrice: z.coerce.number().nonnegative("minPrice cannot be negative").optional(),
      maxPrice: z.coerce.number().positive("maxPrice must be greater than 0").optional(),
      sortBy: z.enum(["price_asc", "price_desc", "newest"]).optional(),

      page: z.coerce.number().int().positive().optional(),
      limit: z.coerce.number().int().positive().optional(),
    })
    .refine(
      (data) =>
        data.minPrice === undefined ||
        data.maxPrice === undefined ||
        data.minPrice <= data.maxPrice,
      { message: "minPrice cannot be greater than maxPrice" }
    ),
});

export const rejectTankerSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid tanker id") }),
  body: z.object({
    notes: z
      .string()
      .min(3, "Please provide a brief reason for rejection")
      .max(500, "Notes must be under 500 characters"),
  }),
});

// ---- Capacity/water-type management (ADMIN only) ----

export const createCapacitySchema = z.object({
  body: z.object({
    label: z.string().min(1, "Label is required").max(30, "Label must be under 30 characters"),
    liters: z.coerce.number().int().positive("Liters must be a positive number"),
    displayOrder: z.coerce.number().int().nonnegative().optional(),
  }),
});

export const updateCapacitySchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid capacity id") }),
  body: z
    .object({
      label: z.string().min(1).max(30).optional(),
      liters: z.coerce.number().int().positive().optional(),
      displayOrder: z.coerce.number().int().nonnegative().optional(),
      isActive: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update.",
    }),
});

export const capacityIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid capacity id") }),
});

export const createWaterTypeSchema = z.object({
  body: z.object({
    name: z.string().min(1, "Name is required").max(50, "Name must be under 50 characters"),
    description: z.string().max(300, "Description must be under 300 characters").optional(),
    displayOrder: z.coerce.number().int().nonnegative().optional(),
  }),
});

export const updateWaterTypeSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid water type id") }),
  body: z
    .object({
      name: z.string().min(1).max(50).optional(),
      description: z.string().max(300).optional(),
      displayOrder: z.coerce.number().int().nonnegative().optional(),
      isActive: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update.",
    }),
});

export const waterTypeIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid water type id") }),
});
