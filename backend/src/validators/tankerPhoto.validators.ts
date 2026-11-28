import { z } from "zod";

export const tankerPhotoParamsSchema = z.object({
  params: z.object({
    id: z.string().uuid("Invalid tanker id"),
  }),
});

export const photoActionParamsSchema = z.object({
  params: z.object({
    id: z.string().uuid("Invalid tanker id"),
    photoId: z.string().uuid("Invalid photo id"),
  }),
});

export const reorderPhotosSchema = z.object({
  params: z.object({
    id: z.string().uuid("Invalid tanker id"),
  }),
  body: z.object({
    photoIds: z
      .array(z.string().uuid("Invalid photo id"))
      .min(1, "photoIds cannot be empty"),
  }),
});
