import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import {
  createReview,
  getSupplierReviews,
  listAllReviews,
  deleteReview,
} from "../controllers/review.controller";
import {
  createReviewSchema,
  getSupplierReviewsSchema,
  listAdminReviewsQuerySchema,
  reviewIdParamSchema,
} from "../validators/review.validators";

export const reviewRouter = Router();

reviewRouter.post("/", authenticate, requireRole("CUSTOMER"), validate(createReviewSchema), createReview);

// Public — anyone can read a supplier's reviews before booking them.
reviewRouter.get("/supplier/:supplierId", validate(getSupplierReviewsSchema), getSupplierReviews);

// Admin moderation, matching the pattern of admin actions living on their
// own resource's router (e.g. tanker/supplier approve-reject), rather than
// being centralized under /api/admin.
reviewRouter.get(
  "/admin",
  authenticate,
  requireRole("ADMIN"),
  validate(listAdminReviewsQuerySchema),
  listAllReviews
);
reviewRouter.delete("/:id", authenticate, requireRole("ADMIN"), validate(reviewIdParamSchema), deleteReview);
