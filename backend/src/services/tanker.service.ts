import { TankerStatus } from "@prisma/client";
import { AppError } from "../utils/AppError";
import { buildPaginationMeta } from "../utils/pagination";
import * as tankerRepo from "../repositories/tanker.repository";
import { TankerSortOption } from "../repositories/tanker.repository";
import * as supplierRepo from "../repositories/supplier.repository";
import { BASELINE_CAPACITY_LITERS, BASELINE_WATER_TYPE_NAME } from "../config/business";
import * as pricingService from "./tankerPricing.service";
import { isValidCoordinate } from "../utils/geo";

// ---- Lookups (public, admin sees inactive entries too) ----

export function listCapacities(includeInactive = false, supplierOptions = false) {
  if (includeInactive) return tankerRepo.findAllCapacities();
  return supplierOptions ? tankerRepo.findActiveCapacities() : tankerRepo.findMarketplaceCapacities();
}

export function listWaterTypes(includeInactive = false, supplierOptions = false) {
  if (includeInactive) return tankerRepo.findAllWaterTypes();
  return supplierOptions ? tankerRepo.findActiveWaterTypes() : tankerRepo.findMarketplaceWaterTypes();
}

export function listNearbyMarketplaceOptions(latitude: number, longitude: number) {
  if (!isValidCoordinate(latitude, longitude)) throw AppError.badRequest("Valid delivery coordinates are required.");
  return tankerRepo.findNearbyMarketplaceOptions(latitude, longitude);
}

// ---- Lookup management (ADMIN only — spec sections 4 & 6: "admin should
// eventually be able to manage available capacities/water types") ----

export function createCapacity(input: { label: string; liters: number; displayOrder?: number }) {
  return tankerRepo.createCapacity(input);
}

export async function updateCapacity(
  id: string,
  data: Partial<{ label: string; liters: number; displayOrder: number; isActive: boolean }>
) {
  const capacity = await tankerRepo.findCapacityById(id);
  if (!capacity) {
    throw AppError.notFound("Capacity not found.");
  }
  if (capacity.liters === BASELINE_CAPACITY_LITERS && data.isActive === false) {
    throw AppError.badRequest("The baseline 6000 L customer option must remain active.");
  }
  return tankerRepo.updateCapacity(id, data);
}

export function createWaterType(input: { name: string; description?: string; displayOrder?: number }) {
  return tankerRepo.createWaterType(input);
}

export async function updateWaterType(
  id: string,
  data: Partial<{ name: string; description: string; displayOrder: number; isActive: boolean }>
) {
  const waterType = await tankerRepo.findWaterTypeById(id);
  if (!waterType) {
    throw AppError.notFound("Water type not found.");
  }
  if (waterType.name === BASELINE_WATER_TYPE_NAME && data.isActive === false) {
    throw AppError.badRequest("The baseline Drinking/Potable customer option must remain active.");
  }
  return tankerRepo.updateWaterType(id, data);
}

// Shared validation: both create and update need to confirm a given
// capacity/water type exists AND is currently active before letting a
// tanker reference it.
async function assertCapacityIsUsable(capacityId: string) {
  const capacity = await tankerRepo.findCapacityById(capacityId);
  if (!capacity || !capacity.isActive) {
    throw AppError.badRequest("Selected tanker capacity is not available.");
  }
}

async function assertWaterTypeIsUsable(waterTypeId: string) {
  const waterType = await tankerRepo.findWaterTypeById(waterTypeId);
  if (!waterType || !waterType.isActive) {
    throw AppError.badRequest("Selected water type is not available.");
  }
}

// ---- Supplier self-service ----

export async function createTanker(
  userId: string,
  input: {
    registrationNumber: string;
    capacityId?: string;
    capacityLiters?: number;
    waterTypeId: string;
    description?: string;
  }
) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }
  // Only a verified supplier can list tankers — an unapproved supplier
  // account isn't yet trusted to appear in the marketplace at all.
  if (supplier.verificationStatus !== "APPROVED") {
    throw AppError.forbidden("Your supplier account must be approved before adding tankers.");
  }

  // Drivers use individual supplier accounts, with one active tanker per account.
  // Retired tanker records remain in history but do not block replacement registration.
  if ((await tankerRepo.findTankersBySupplier(supplier.id)).length > 0) {
    throw AppError.conflict("Each driver account can register one tanker. Create a separate supplier account for another driver.");
  }

  let capacityId = input.capacityId;
  if (input.capacityLiters !== undefined) {
    try {
      capacityId = (await tankerRepo.findOrCreateSupplierCapacity(input.capacityLiters)).id;
    } catch (error) {
      if (error instanceof Error && error.message === "CAPACITY_DISABLED") {
        throw AppError.conflict("This capacity is disabled. Contact NWS support to review it.");
      }
      throw error;
    }
  }
  if (!capacityId) throw AppError.badRequest("Enter a tanker capacity in litres.");
  await assertCapacityIsUsable(capacityId);
  await assertWaterTypeIsUsable(input.waterTypeId);
  let quote: Awaited<ReturnType<typeof pricingService.getQuoteForPair>> | null = null;
  try {
    quote = await pricingService.getQuoteForPair(capacityId, input.waterTypeId);
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 409 || error.message !== "No active pricing is configured for this tanker option.") throw error;
  }

  try {
    return await tankerRepo.createTanker({
      supplierId: supplier.id,
      registrationNumber: input.registrationNumber,
      capacityId,
      waterTypeId: input.waterTypeId,
      // Kept as a compatibility/display projection; the admin pricing rule is
      // authoritative and order creation reads that rule directly.
      // A new capacity remains hidden from customers until an admin configures
      // its tariff. This lets suppliers register any positive litre size first.
      price: quote?.tankerPrice ?? 0,
      description: input.description,
    });
  } catch (error) {
    const dbError = error as { code?: string; meta?: { target?: string | string[] } };
    const target = Array.isArray(dbError.meta?.target) ? dbError.meta?.target.join(" ") : dbError.meta?.target;
    if (dbError.code === "P2002" && (target?.includes("supplierId") || target?.includes("tankers_supplierId_active_key"))) {
      throw AppError.conflict("Each driver account can register one tanker. Create a separate supplier account for another driver.");
    }
    throw error;
  }
}

export async function getMyTankers(userId: string) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }
  return tankerRepo.findTankersBySupplier(supplier.id);
}

// A regular caller (not the owning supplier, not an admin) only ever sees
// ACTIVE tankers. Anything else — including a real tanker owned by someone
// else or a retired tanker — returns 404, so tanker IDs can't be used to probe
// other suppliers' pending/rejected/paused inventory.
export async function getTankerById(
  id: string,
  requester?: { userId: string; role: "CUSTOMER" | "SUPPLIER" | "ADMIN" }
) {
  const tanker = await tankerRepo.findTankerById(id);
  if (!tanker) {
    throw AppError.notFound("Tanker not found.");
  }
  if (tanker.status === "RETIRED" && requester?.role !== "ADMIN") {
    throw AppError.notFound("Tanker not found.");
  }

  if (tanker.status === "ACTIVE") {
    return tanker;
  }

  if (requester?.role === "ADMIN") {
    return tanker;
  }

  if (requester?.role === "SUPPLIER") {
    const supplier = await supplierRepo.findSupplierByUserId(requester.userId);
    if (supplier && supplier.id === tanker.supplierId) {
      return tanker;
    }
  }

  throw AppError.notFound("Tanker not found.");
}

export async function assertOwnsTanker(userId: string, tankerId: string) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }

  const tanker = await tankerRepo.findTankerById(tankerId);
  // Same 404-for-not-mine pattern as getTankerById: a supplier probing
  // another supplier's tanker id shouldn't be able to tell it exists.
  if (!tanker || tanker.supplierId !== supplier.id) {
    throw AppError.notFound("Tanker not found.");
  }

  return tanker;
}

export async function updateTanker(
  userId: string,
  tankerId: string,
  data: Partial<{
    capacityId: string;
    waterTypeId: string;
    description: string;
  }>
) {
  const tanker = await assertOwnsTanker(userId, tankerId);

  if (data.capacityId) await assertCapacityIsUsable(data.capacityId);
  if (data.waterTypeId) await assertWaterTypeIsUsable(data.waterTypeId);

  const capacityId = data.capacityId ?? tanker.capacityId;
  const waterTypeId = data.waterTypeId ?? tanker.waterTypeId;
  if (data.capacityId || data.waterTypeId) {
    const quote = await pricingService.getQuoteForPair(capacityId, waterTypeId);
    return tankerRepo.updateTanker(tankerId, { ...data, price: quote.tankerPrice });
  }

  return tankerRepo.updateTanker(tankerId, data);
}

// Availability (ACTIVE <-> INACTIVE) is a SEPARATE concept from admin
// approval (PENDING_APPROVAL -> ACTIVE/REJECTED), even though they share
// the same `status` field. A supplier may only toggle availability once
// the tanker has been approved at least once — they can't self-approve by
// flipping a pending/rejected tanker straight to ACTIVE.
export async function setAvailability(userId: string, tankerId: string, isActive: boolean) {
  const tanker = await assertOwnsTanker(userId, tankerId);

  if (tanker.status !== "ACTIVE" && tanker.status !== "INACTIVE") {
    throw AppError.conflict(
      "This tanker must be approved by an admin before its availability can be changed."
    );
  }

  const nextStatus: TankerStatus = isActive ? "ACTIVE" : "INACTIVE";
  return tankerRepo.updateTankerStatus(tankerId, nextStatus);
}

// ---- Public browsing (customers) ----
// Always forces status=ACTIVE — a public/customer caller can never see
// pending, rejected, or paused tankers through this path, regardless of
// what query params they send. Only listTankersForAdmin (below), gated by
// role in the controller, can see other statuses.
export async function browseTankers(params: {
  capacityId?: string;
  waterTypeId?: string;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: TankerSortOption;
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount } = await tankerRepo.listTankers({
    status: "ACTIVE",
    capacityId: params.capacityId,
    waterTypeId: params.waterTypeId,
    minPrice: params.minPrice,
    maxPrice: params.maxPrice,
    sortBy: params.sortBy,
    skip: params.skip,
    take: params.take,
    requireApprovedActiveSupplier: true,
    requireActivePricing: true,
  });

  return {
    items,
    meta: buildPaginationMeta(params.page, params.limit, totalCount),
  };
}

// ---- Admin review workflow ----

export async function listTankersForAdmin(params: {
  status?: TankerStatus;
  supplierId?: string;
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount } = await tankerRepo.listTankers({
    status: params.status,
    supplierId: params.supplierId,
    skip: params.skip,
    take: params.take,
  });

  return {
    items,
    meta: buildPaginationMeta(params.page, params.limit, totalCount),
  };
}

export async function approveTanker(id: string, actorUserId: string) {
  const tanker = await tankerRepo.findTankerById(id);
  if (!tanker) {
    throw AppError.notFound("Tanker not found.");
  }
  if (tanker.status !== "PENDING_APPROVAL" && tanker.status !== "REJECTED") {
    throw AppError.conflict("Only a pending or previously rejected tanker can be approved.");
  }
  let priceRule: Awaited<ReturnType<typeof pricingService.getQuoteForPair>> | null = null;
  try {
    priceRule = await pricingService.getQuoteForPair(tanker.capacityId, tanker.waterTypeId);
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 409 || error.message !== "No active pricing is configured for this tanker option.") throw error;
  }
  if (!priceRule) throw AppError.conflict("Configure an active price for this capacity and water type before approving the tanker.");

  try {
    return await tankerRepo.recordTankerApprovalDecision(id, "ACTIVE", actorUserId);
  } catch (error) {
    if (error instanceof Error && error.message === "TANKER_STATE_CHANGED") {
      throw AppError.conflict("This tanker was reviewed by another admin. Refresh the list and try again.");
    }
    throw error;
  }
}

export async function rejectTanker(id: string, notes: string, actorUserId: string) {
  const tanker = await tankerRepo.findTankerById(id);
  if (!tanker) {
    throw AppError.notFound("Tanker not found.");
  }
  if (tanker.status !== "PENDING_APPROVAL") {
    throw AppError.conflict("Only a tanker pending approval can be rejected.");
  }

  try {
    return await tankerRepo.recordTankerApprovalDecision(id, "REJECTED", actorUserId, notes);
  } catch (error) {
    if (error instanceof Error && error.message === "TANKER_STATE_CHANGED") {
      throw AppError.conflict("This tanker was reviewed by another admin. Refresh the list and try again.");
    }
    throw error;
  }
}

export async function listTankerApprovalHistory(id: string) {
  const history = await tankerRepo.findTankerApprovalHistory(id);
  if (history === null) throw AppError.notFound("Tanker not found.");
  return history;
}
