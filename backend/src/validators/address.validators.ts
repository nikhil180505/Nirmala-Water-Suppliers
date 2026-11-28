import { z } from "zod";

export const createAddressSchema = z.object({
  body: z.object({
    label: z.string().trim().min(2, "Label must be at least 2 characters").max(50, "Label must be under 50 characters"),
    formattedAddress: z
      .string()
      .trim()
      .min(5, "Address looks too short")
      .max(300, "Address must be under 300 characters"),
    landmark: z.string().trim().max(200, "Landmark must be under 200 characters").optional(),
    latitude: z.coerce.number().gte(-90).lte(90, "Invalid latitude"),
    longitude: z.coerce.number().gte(-180).lte(180, "Invalid longitude"),
    locationAccuracyMeters: z.coerce.number().min(0).max(1000000).optional(),
    locationCapturedAt: z.coerce.date().optional(),
    isDefault: z.boolean().optional(),
    preferredCapacityId: z.string().uuid("Invalid preferred capacity id").optional().nullable(),
    preferredWaterTypeId: z.string().uuid("Invalid preferred water type id").optional().nullable(),
  }),
});

export const updateAddressSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid address id") }),
  body: z
    .object({
      label: z.string().trim().min(2).max(50).optional(),
      formattedAddress: z.string().trim().min(5).max(300).optional(),
      landmark: z.string().trim().max(200).optional(),
      latitude: z.coerce.number().gte(-90).lte(90).optional(),
      longitude: z.coerce.number().gte(-180).lte(180).optional(),
      locationAccuracyMeters: z.coerce.number().min(0).max(1000000).optional(),
      locationCapturedAt: z.coerce.date().optional(),
      preferredCapacityId: z.string().uuid("Invalid preferred capacity id").optional().nullable(),
      preferredWaterTypeId: z.string().uuid("Invalid preferred water type id").optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update.",
    })
    .refine((data) => (data.latitude === undefined) === (data.longitude === undefined), {
      message: "Latitude and longitude must be updated together.",
    }),
});

export const addressIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid address id") }),
});
