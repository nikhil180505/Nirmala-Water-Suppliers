import { SupplierVerificationStatus, UserStatus } from "@prisma/client";
import { AppError } from "../utils/AppError";
import { buildPaginationMeta } from "../utils/pagination";
import * as supplierRepo from "../repositories/supplier.repository";
import * as reviewRepo from "../repositories/review.repository";
import * as revenueRepo from "../repositories/revenue.repository";
import * as userRepo from "../repositories/user.repository";
import type { AnalyticsPeriod } from "../repositories/revenue.repository";

export async function getMyRevenueAnalytics(userId: string) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) throw AppError.notFound("Supplier profile not found.");
  return revenueRepo.getRevenueAnalytics(supplier.id);
}

export async function getMyFleetPerformance(userId: string, period: AnalyticsPeriod) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) throw AppError.notFound("Supplier profile not found.");
  return revenueRepo.getFleetPerformance({ supplierId: supplier.id, period });
}

interface RatingSummary {
  averageRating: number;
  totalReviews: number;
}

// ---- Shapes returned to different audiences ----
// Public callers (e.g. a customer viewing a tanker's supplier info) get a
// deliberately narrow view — no contact info, no verification internals —
// but DO get the rating summary, since that's exactly what helps a
// customer decide whether to book (spec sections 7/9 mockups).
interface PublicSupplierView {
  id: string;
  businessName: string;
  rating: RatingSummary;
}

// The supplier viewing their own profile, or an admin managing them, sees
// the full record.
export interface FullSupplierView extends PublicSupplierView {
  verificationStatus: SupplierVerificationStatus;
  isAvailable: boolean;
  verificationNotes: string | null;
  email: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: Date;
  userId?: string;
  userStatus?: UserStatus;
}

async function toPublicView(supplier: {
  id: string;
  businessName: string;
}): Promise<PublicSupplierView> {
  const rating = await reviewRepo.getSupplierRatingSummary(supplier.id);
  return { id: supplier.id, businessName: supplier.businessName, rating };
}

interface SupplierFullRecord {
  id: string;
  userId?: string;
  businessName: string;
  verificationStatus: SupplierVerificationStatus;
  isAvailable: boolean;
  verificationNotes: string | null;
  createdAt: Date;
  latitude: any;
  longitude: any;
  user: { email: string | null; phone: string | null; status?: UserStatus };
}

function toFullViewWithRating(supplier: SupplierFullRecord, rating: RatingSummary): FullSupplierView {
  return {
    id: supplier.id,
    userId: supplier.userId,
    userStatus: supplier.user?.status,
    businessName: supplier.businessName,
    verificationStatus: supplier.verificationStatus,
    isAvailable: supplier.isAvailable,
    verificationNotes: supplier.verificationNotes,
    email: supplier.user.email,
    phone: supplier.user.phone,
    latitude: supplier.latitude === null ? null : Number(supplier.latitude),
    longitude: supplier.longitude === null ? null : Number(supplier.longitude),
    createdAt: supplier.createdAt,
    rating,
  };
}

async function toFullView(supplier: SupplierFullRecord): Promise<FullSupplierView> {
  const rating = await reviewRepo.getSupplierRatingSummary(supplier.id);
  return toFullViewWithRating(supplier, rating);
}

export async function setMyAvailability(userId: string, isAvailable: boolean) {
  try {
    const supplier = await supplierRepo.setSupplierAvailability(userId, isAvailable);
    if (!supplier) throw AppError.notFound("Supplier profile not found.");
    const full = await supplierRepo.findSupplierById(supplier.id);
    if (!full) throw AppError.notFound("Supplier profile not found.");
    return toFullView(full);
  } catch (error) {
    if (error instanceof Error && error.message === "SUPPLIER_NOT_APPROVED") {
      throw AppError.forbidden("Your supplier account must be approved before going active.");
    }
    throw error;
  }
}

export async function getMyProfile(userId: string): Promise<FullSupplierView> {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }
  // findSupplierByUserId doesn't join `user` — refetch by id to reuse the
  // shared full-view mapper, which expects it. Small trade-off for
  // keeping the repository functions single-purpose.
  const full = await supplierRepo.findSupplierById(supplier.id);
  if (!full) {
    throw AppError.notFound("Supplier profile not found.");
  }
  return toFullView(full);
}

export async function updateMyProfile(
  userId: string,
  data: { businessName: string; latitude?: number; longitude?: number }
): Promise<FullSupplierView> {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }

  await supplierRepo.updateSupplierProfile(supplier.id, data);

  const updated = await supplierRepo.findSupplierById(supplier.id);
  if (!updated) {
    throw AppError.notFound("Supplier profile not found.");
  }
  return toFullView(updated);
}

// Public lookup — only APPROVED suppliers are visible. A PENDING or
// REJECTED supplier returns 404 rather than a "not approved" message, so
// their existence/status isn't leaked to the public.
export async function getPublicSupplierProfile(id: string): Promise<PublicSupplierView> {
  const supplier = await supplierRepo.findSupplierById(id);
  if (!supplier || supplier.verificationStatus !== "APPROVED") {
    throw AppError.notFound("Supplier not found.");
  }
  return toPublicView(supplier);
}

export async function listSuppliersForAdmin(params: {
  status?: SupplierVerificationStatus;
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount } = await supplierRepo.listSuppliers({
    verificationStatus: params.status,
    skip: params.skip,
    take: params.take,
  });

  const ratings = await reviewRepo.getSupplierRatingSummaries(items.map((supplier) => supplier.id));
  return {
    items: items.map((supplier) => toFullViewWithRating(supplier, ratings.get(supplier.id) ?? { averageRating: 0, totalReviews: 0 })),
    meta: buildPaginationMeta(params.page, params.limit, totalCount),
  };
}

export async function approveSupplier(id: string): Promise<FullSupplierView> {
  const supplier = await supplierRepo.findSupplierById(id);
  if (!supplier) {
    throw AppError.notFound("Supplier not found.");
  }
  if (supplier.verificationStatus === "APPROVED") {
    throw AppError.conflict("Supplier is already approved.");
  }

  const updated = await supplierRepo.updateSupplierVerification(id, "APPROVED", undefined);
  if (!updated) throw AppError.conflict("Supplier status changed while this approval was being processed. Refresh and retry.");
  const full = await supplierRepo.findSupplierById(updated.id);
  return toFullView(full!);
}

export async function rejectSupplier(id: string, notes: string): Promise<FullSupplierView> {
  const supplier = await supplierRepo.findSupplierById(id);
  if (!supplier) {
    throw AppError.notFound("Supplier not found.");
  }
  if (supplier.verificationStatus === "REJECTED") {
    throw AppError.conflict("Supplier is already rejected.");
  }

  const updated = await supplierRepo.updateSupplierVerification(id, "REJECTED", notes);
  if (!updated) throw AppError.conflict("Supplier status changed while this review was being processed. Refresh and retry.");
  const full = await supplierRepo.findSupplierById(updated.id);
  return toFullView(full!);
}

export async function suspendSupplier(supplierId: string): Promise<FullSupplierView> {
  const supplier = await supplierRepo.findSupplierById(supplierId);
  if (!supplier) {
    throw AppError.notFound("Supplier not found.");
  }
  if (supplier.user.status === "SUSPENDED") {
    throw AppError.conflict("This supplier is already suspended.");
  }
  await userRepo.updateUserStatus(supplier.userId, "SUSPENDED");
  await supplierRepo.setSupplierAvailability(supplier.userId, false);
  const updated = await supplierRepo.findSupplierById(supplierId);
  return toFullView(updated!);
}

export async function unsuspendSupplier(supplierId: string): Promise<FullSupplierView> {
  const supplier = await supplierRepo.findSupplierById(supplierId);
  if (!supplier) {
    throw AppError.notFound("Supplier not found.");
  }
  if (supplier.user.status === "ACTIVE") {
    throw AppError.conflict("This supplier is already active.");
  }
  await userRepo.updateUserStatus(supplier.userId, "ACTIVE");
  const updated = await supplierRepo.findSupplierById(supplierId);
  return toFullView(updated!);
}
