import { z } from "zod";

export const createReviewSchema = z.object({
  body: z.object({
    orderId: z.string().uuid("Invalid order id"),
    rating: z.coerce
      .number()
      .int()
      .min(1, "Rating must be between 1 and 5")
      .max(5, "Rating must be between 1 and 5"),
    comment: z.string().max(1000, "Comment must be under 1000 characters").optional(),
  }),
});

export const getSupplierReviewsSchema = z.object({
  params: z.object({ supplierId: z.string().uuid("Invalid supplier id") }),
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const listAdminReviewsQuerySchema = z.object({
  query: z.object({
    supplierId: z.string().uuid("Invalid supplier id").optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const reviewIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid review id") }),
});
