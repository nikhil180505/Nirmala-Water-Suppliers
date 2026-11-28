import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

interface NewReview {
  orderId: string;
  customerId: string;
  supplierId: string;
  rating: number;
  comment?: string;
}

export function createReview(data: NewReview) {
  return prisma.review.create({ data });
}

export function findReviewByOrderId(orderId: string) {
  return prisma.review.findUnique({ where: { orderId } });
}

export function findReviewById(id: string) {
  return prisma.review.findUnique({ where: { id } });
}

export async function findReviewsBySupplier(supplierId: string, skip: number, take: number) {
  const [items, totalCount] = await prisma.$transaction([
    prisma.review.findMany({
      where: { supplierId },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.review.count({ where: { supplierId } }),
  ]);

  return { items, totalCount };
}

// Computed on the fly from the Review table rather than stored as a
// denormalized field on SupplierProfile — with review volumes this small
// for an MVP, an aggregate query is simpler and can never drift out of
// sync with the underlying reviews (e.g. after an admin deletes one).
export async function getSupplierRatingSummary(supplierId: string) {
  const result = await prisma.review.aggregate({
    where: { supplierId },
    _avg: { rating: true },
    _count: { rating: true },
  });

  return {
    averageRating: result._avg.rating ?? 0,
    totalReviews: result._count.rating,
  };
}

export async function getSupplierRatingSummaries(supplierIds: string[]) {
  if (supplierIds.length === 0) return new Map<string, { averageRating: number; totalReviews: number }>();
  const results = await prisma.review.groupBy({
    by: ["supplierId"],
    where: { supplierId: { in: supplierIds } },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return new Map(results.map((result) => [result.supplierId, {
    averageRating: result._avg.rating ?? 0,
    totalReviews: result._count.rating,
  }]));
}

export function deleteReviewById(id: string) {
  return prisma.review.delete({ where: { id } });
}

interface AdminReviewFilter {
  supplierId?: string;
  skip: number;
  take: number;
}

export async function listAllReviews(filter: AdminReviewFilter) {
  const where: Prisma.ReviewWhereInput = {
    ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
  };

  const [items, totalCount] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: filter.skip,
      take: filter.take,
    }),
    prisma.review.count({ where }),
  ]);

  return { items, totalCount };
}
