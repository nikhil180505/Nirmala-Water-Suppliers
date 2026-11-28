import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import { resolvePagination } from "../utils/pagination";
import * as reviewService from "../services/review.service";

// POST /api/reviews — CUSTOMER only
export const createReview = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const review = await reviewService.createReview(req.user.userId, req.body);
  res.status(201).json({ success: true, data: review });
});

// GET /api/reviews/supplier/:supplierId — public
export const getSupplierReviews = asyncHandler(async (req: Request, res: Response) => {
  const { page: rawPage, limit: rawLimit } = req.query as { page?: number; limit?: number };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await reviewService.getSupplierReviews(req.params.supplierId, {
    page,
    limit,
    skip,
    take,
  });
  res.status(200).json({
    success: true,
    data: result.items,
    summary: result.summary,
    meta: result.meta,
  });
});

// GET /api/reviews/admin — ADMIN only
export const listAllReviews = asyncHandler(async (req: Request, res: Response) => {
  const { supplierId, page: rawPage, limit: rawLimit } = req.query as {
    supplierId?: string;
    page?: number;
    limit?: number;
  };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await reviewService.listAllReviewsForAdmin({ supplierId, page, limit, skip, take });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// DELETE /api/reviews/:id — ADMIN only (moderation)
export const deleteReview = asyncHandler(async (req: Request, res: Response) => {
  await reviewService.deleteReview(req.params.id);
  res.status(200).json({ success: true, message: "Review deleted." });
});
