import { Prisma } from "@prisma/client";
import { AppError } from "../utils/AppError";
import { buildPaginationMeta } from "../utils/pagination";
import * as reviewRepo from "../repositories/review.repository";
import * as orderRepo from "../repositories/order.repository";
import * as customerRepo from "../repositories/customer.repository";

export async function createReview(
  userId: string,
  input: { orderId: string; rating: number; comment?: string }
) {
  const customer = await customerRepo.findCustomerByUserId(userId);
  if (!customer) {
    throw AppError.notFound("Customer profile not found.");
  }

  const order = await orderRepo.findOrderById(input.orderId);
  // Same 404-for-not-mine pattern used throughout the app (spec section 16:
  // "Prevent customers from reviewing orders they did not make") — a
  // customer probing another customer's order id shouldn't learn it exists.
  if (!order || order.customerId !== customer.id) {
    throw AppError.notFound("Order not found.");
  }

  // Spec section 16: reviews only happen "after completion."
  if (order.status !== "COMPLETED") {
    throw AppError.badRequest("You can only review a completed order.");
  }

  const existing = await reviewRepo.findReviewByOrderId(order.id);
  if (existing) {
    throw AppError.conflict("You have already reviewed this order.");
  }

  try {
    return await reviewRepo.createReview({
      orderId: order.id,
      customerId: customer.id,
      supplierId: order.supplierId,
      rating: input.rating,
      comment: input.comment,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw AppError.conflict("You have already reviewed this order.");
    }
    throw error;
  }
}

export async function getSupplierReviews(
  supplierId: string,
  params: { page: number; limit: number; skip: number; take: number }
) {
  const [{ items, totalCount }, summary] = await Promise.all([
    reviewRepo.findReviewsBySupplier(supplierId, params.skip, params.take),
    reviewRepo.getSupplierRatingSummary(supplierId),
  ]);

  return {
    items,
    summary,
    meta: buildPaginationMeta(params.page, params.limit, totalCount),
  };
}

export async function listAllReviewsForAdmin(params: {
  supplierId?: string;
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount } = await reviewRepo.listAllReviews({
    supplierId: params.supplierId,
    skip: params.skip,
    take: params.take,
  });

  return { items, meta: buildPaginationMeta(params.page, params.limit, totalCount) };
}

export async function deleteReview(id: string) {
  const review = await reviewRepo.findReviewById(id);
  if (!review) {
    throw AppError.notFound("Review not found.");
  }
  await reviewRepo.deleteReviewById(id);
}
