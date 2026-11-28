import { Prisma, TankerStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { SEARCH_RADIUS_KM, TANKER_BUSY_ORDER_STATUSES } from "../config/business";
import { distanceKm, isValidCoordinate, isWithinRadiusKm } from "../utils/geo";

// ---- Lookup tables ----

export function findActiveCapacities() {
  return prisma.tankerCapacity.findMany({
    where: { isActive: true },
    orderBy: { displayOrder: "asc" },
  });
}

// Customer request controls only advertise options supported by eligible
// approved supplier/tanker inventory. Old lookup rows stay in the database
// for historical references and future supplier onboarding.
export function findMarketplaceCapacities() {
  return prisma.tankerCapacity.findMany({
    where: {
      isActive: true,
      tankers: {
        some: {
          status: "ACTIVE",
          waterType: { isActive: true },
          orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
          supplier: {
            verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
            latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
          },
        },
      },
    },
    orderBy: { displayOrder: "asc" },
  });
}

// Admin sees every capacity (active and inactive); suppliers see all active
// configured options; customers use findMarketplaceCapacities() above.
export function findAllCapacities() {
  return prisma.tankerCapacity.findMany({ orderBy: { displayOrder: "asc" } });
}

export function createCapacity(data: { label: string; liters: number; displayOrder?: number }) {
  return prisma.tankerCapacity.create({ data });
}

export function findOrCreateSupplierCapacity(liters: number) {
  const label = `${liters.toLocaleString("en-IN")} L`;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741207, 1)) AS capacity_lock`;
    const existing = await tx.tankerCapacity.findFirst({ where: { liters, isActive: true } });
    if (existing) return existing;
    const disabled = await tx.tankerCapacity.findFirst({ where: { liters, isActive: false } });
    if (disabled) throw new Error("CAPACITY_DISABLED");
    const sameLabel = await tx.tankerCapacity.findUnique({ where: { label } });
    if (sameLabel) throw new Error("CAPACITY_DISABLED");
    const maximum = await tx.tankerCapacity.aggregate({ _max: { displayOrder: true } });
    return tx.tankerCapacity.create({
      data: { label, liters, displayOrder: (maximum._max.displayOrder ?? 0) + 1 },
    });
  });
}

export function updateCapacity(
  id: string,
  data: Partial<{ label: string; liters: number; displayOrder: number; isActive: boolean }>
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741207, hashtext(${id}))) AS capacity_lock`;
    return tx.tankerCapacity.update({ where: { id }, data });
  });
}

export function findActiveWaterTypes() {
  return prisma.waterType.findMany({
    where: { isActive: true },
    orderBy: { displayOrder: "asc" },
  });
}

export function findMarketplaceWaterTypes() {
  return prisma.waterType.findMany({
    where: {
      isActive: true,
      tankers: {
        some: {
          status: "ACTIVE",
          capacity: { isActive: true },
          orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
          supplier: {
            verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
            latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
          },
        },
      },
    },
    orderBy: { displayOrder: "asc" },
  });
}

// Show priced options and distinguish the active local fleet from idle units.
// Busy active tankers still serve the area and must remain requestable; the
// availability estimate accounts for their current delivery cycles.
export async function findNearbyMarketplaceOptions(latitude: number, longitude: number) {
  const pricingRules: { capacityId: string; waterTypeId: string }[] = await prisma.tankerPricingRule.findMany({
      where: {
        isActive: true,
        capacity: { isActive: true },
        waterType: { isActive: true },
      },
      select: { capacityId: true, waterTypeId: true },
    });

  const tankers = pricingRules.length ? await prisma.tanker.findMany({
    where: {
      status: "ACTIVE",
      supplier: {
        verificationStatus: "APPROVED",
        isAvailable: true,
        user: { status: "ACTIVE" },
        latitude: { gte: -90, lte: 90 },
        longitude: { gte: -180, lte: 180 },
      },
      OR: pricingRules.map((pair) => ({ capacityId: pair.capacityId, waterTypeId: pair.waterTypeId })),
    },
    select: {
      capacityId: true,
      waterTypeId: true,
      supplier: { select: { latitude: true, longitude: true } },
      orders: {
        where: { status: { in: TANKER_BUSY_ORDER_STATUSES } },
        select: { id: true },
      },
    },
  }) : [];

  const fleetByPair = new Map<string, { active: number; idle: number }>();
  for (const tanker of tankers) {
    if (!isValidCoordinate(tanker.supplier.latitude, tanker.supplier.longitude)) continue;
    const supplierLat = Number(tanker.supplier.latitude);
    const supplierLng = Number(tanker.supplier.longitude);
    if (!isWithinRadiusKm(distanceKm(latitude, longitude, supplierLat, supplierLng), SEARCH_RADIUS_KM)) continue;
    const key = `${tanker.capacityId}:${tanker.waterTypeId}`;
    const counts = fleetByPair.get(key) ?? { active: 0, idle: 0 };
    counts.active += 1;
    if (tanker.orders.length === 0) counts.idle += 1;
    fleetByPair.set(key, counts);
  }

  const [capacities, waterTypes] = await Promise.all([
    prisma.tankerCapacity.findMany({ where: { isActive: true }, orderBy: { displayOrder: "asc" } }),
    prisma.waterType.findMany({ where: { isActive: true }, orderBy: { displayOrder: "asc" } }),
  ]);
  return {
    capacities,
    waterTypes,
    pairs: pricingRules.map((pair) => ({
      ...pair,
      available: (fleetByPair.get(`${pair.capacityId}:${pair.waterTypeId}`)?.idle ?? 0) > 0,
      activeTankerCount: fleetByPair.get(`${pair.capacityId}:${pair.waterTypeId}`)?.active ?? 0,
      availableTankerCount: fleetByPair.get(`${pair.capacityId}:${pair.waterTypeId}`)?.idle ?? 0,
    })),
  };
}

export function findAllWaterTypes() {
  return prisma.waterType.findMany({ orderBy: { displayOrder: "asc" } });
}

export function createWaterType(data: { name: string; description?: string; displayOrder?: number }) {
  return prisma.waterType.create({ data });
}

export function updateWaterType(
  id: string,
  data: Partial<{ name: string; description: string | null; displayOrder: number; isActive: boolean }>
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741208, hashtext(${id}))) AS water_type_lock`;
    return tx.waterType.update({ where: { id }, data });
  });
}

export function findCapacityById(id: string) {
  return prisma.tankerCapacity.findUnique({ where: { id } });
}

export function findWaterTypeById(id: string) {
  return prisma.waterType.findUnique({ where: { id } });
}

// ---- Tanker CRUD ----

const tankerWithRelations = {
  capacity: true,
  waterType: true,
  supplier: { select: { id: true, businessName: true, verificationStatus: true } },
  tankerPhotos: { orderBy: { displayOrder: "asc" } },
} satisfies Prisma.TankerInclude;

export function createTanker(data: {
  supplierId: string;
  registrationNumber: string;
  capacityId: string;
  waterTypeId: string;
  price: number;
  description?: string;
}) {
  return prisma.tanker.create({
    data,
    include: tankerWithRelations,
  });
}

export function findTankerById(id: string) {
  return prisma.tanker.findUnique({
    where: { id },
    include: tankerWithRelations,
  });
}

export function findTankersBySupplier(supplierId: string) {
  return prisma.tanker.findMany({
    where: { supplierId, status: { not: "RETIRED" } },
    include: tankerWithRelations,
    orderBy: { createdAt: "desc" },
  });
}

export function updateTanker(
  id: string,
  data: Partial<{
    capacityId: string;
    waterTypeId: string;
    price: number;
    description: string | null;
  }>
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741209, hashtext(${id}))) AS tanker_lock`;
    return tx.tanker.update({
      where: { id },
      data,
      include: tankerWithRelations,
    });
  });
}

export function updateTankerStatus(
  id: string,
  status: TankerStatus,
  rejectionReason?: string | null
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741209, hashtext(${id}))) AS tanker_lock`;
    return tx.tanker.update({
      where: { id },
      data: {
        status,
        ...(rejectionReason !== undefined ? { rejectionReason } : {}),
      },
      include: tankerWithRelations,
    });
  });
}

export async function recordTankerApprovalDecision(
  id: string,
  nextStatus: Extract<TankerStatus, "ACTIVE" | "REJECTED">,
  actorUserId: string,
  reason?: string
) {
  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ status: TankerStatus }>>`SELECT "status" FROM "tankers" WHERE "id" = ${id} FOR UPDATE`;
    if (!rows.length) throw new Error("TANKER_NOT_FOUND");
    const previousStatus = rows[0].status;
    const allowed = nextStatus === "ACTIVE"
      ? previousStatus === "PENDING_APPROVAL" || previousStatus === "REJECTED"
      : previousStatus === "PENDING_APPROVAL";
    if (!allowed) throw new Error("TANKER_STATE_CHANGED");

    await tx.tanker.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === "REJECTED" ? { rejectionReason: reason } : {}),
      },
    });
    const approval = await tx.tankerApprovalHistory.create({
      data: {
        tankerId: id,
        actorUserId,
        action: nextStatus === "ACTIVE" ? "APPROVED" : "REJECTED",
        previousStatus,
        newStatus: nextStatus,
        reason: nextStatus === "REJECTED" ? reason : null,
      },
    });
    const tanker = await tx.tanker.findUnique({
      where: { id },
      select: { registrationNumber: true, supplier: { select: { userId: true } } },
    });
    if (tanker) {
      const approved = nextStatus === "ACTIVE";
      await tx.notification.create({
        data: {
          userId: tanker.supplier.userId,
          title: approved ? "Tanker approved" : "Tanker review update",
          message: approved
            ? `Tanker ${tanker.registrationNumber} is approved and can now receive customer requests.`
            : `Tanker ${tanker.registrationNumber} was not approved. ${reason ?? "Check the supplier dashboard for details."}`,
          type: "TANKER_APPROVAL",
          dedupeKey: `tanker:${id}:approval-decision:${approval.id}`,
        },
      });
    }
  }, { maxWait: 5_000, timeout: 15_000 });
  // Fetch relations after commit. Keeping this read outside the interactive
  // transaction prevents nested relation queries from consuming its timeout.
  return findTankerById(id);
}

export async function findTankerApprovalHistory(tankerId: string) {
  const tanker = await prisma.tanker.findUnique({ where: { id: tankerId }, select: { id: true } });
  if (!tanker) return null;
  return prisma.tankerApprovalHistory.findMany({
    where: { tankerId },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { id: true, email: true, phone: true } } },
  });
}


export type TankerSortOption = "price_asc" | "price_desc" | "newest";

interface TankerListFilter {
  status?: TankerStatus;
  supplierId?: string;
  capacityId?: string;
  waterTypeId?: string;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: TankerSortOption;
  skip: number;
  take: number;
  // Public customer browsing sets this to true so results are also
  // restricted to suppliers who are still approved and not suspended.
  // Admin's review queue leaves it false/undefined — admin needs to see
  // everything regardless of supplier account state.
  requireApprovedActiveSupplier?: boolean;
  requireActivePricing?: boolean;
}

function resolveOrderBy(sortBy?: TankerSortOption): Prisma.TankerOrderByWithRelationInput {
  switch (sortBy) {
    case "price_asc":
      return { price: "asc" };
    case "price_desc":
      return { price: "desc" };
    case "newest":
    default:
      return { createdAt: "desc" };
  }
}

export async function listTankers(filter: TankerListFilter) {
  let pricedPairs: { capacityId: string; waterTypeId: string }[] | null = null;
  if (filter.requireActivePricing) {
    try {
      pricedPairs = await prisma.tankerPricingRule.findMany({
        where: {
          isActive: true,
          capacity: { isActive: true, ...(filter.capacityId ? { id: filter.capacityId } : {}) },
          waterType: { isActive: true, ...(filter.waterTypeId ? { id: filter.waterTypeId } : {}) },
        },
        select: { capacityId: true, waterTypeId: true },
      });
      if (pricedPairs.length === 0) return { items: [], totalCount: 0 };
    } catch (error) {
      // Fail closed: transient pricing lookup errors must not expose inventory
      // without confirming that its capacity/water option has an active price.
      throw error;
    }
  }
  const where: Prisma.TankerWhereInput = {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
    ...(filter.capacityId ? { capacityId: filter.capacityId } : {}),
    ...(filter.waterTypeId ? { waterTypeId: filter.waterTypeId } : {}),
    ...(pricedPairs ? { OR: pricedPairs.map((pair) => ({ capacityId: pair.capacityId, waterTypeId: pair.waterTypeId })) } : {}),
    ...(filter.minPrice !== undefined || filter.maxPrice !== undefined
      ? {
          price: {
            ...(filter.minPrice !== undefined ? { gte: filter.minPrice } : {}),
            ...(filter.maxPrice !== undefined ? { lte: filter.maxPrice } : {}),
          },
        }
      : {}),
    ...(filter.requireApprovedActiveSupplier
      ? {
          supplier: { verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" } },
          orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
        }
      : {}),
  };

  const [items, totalCount] = await Promise.all([
    prisma.tanker.findMany({
      where,
      skip: filter.skip,
      take: filter.take,
      orderBy: resolveOrderBy(filter.sortBy),
      include: tankerWithRelations,
    }),
    prisma.tanker.count({ where }),
  ]);

  return { items, totalCount };
}

// ---- Dashboard counts ----

export function countTankers() {
  return prisma.tanker.count({ where: { status: { not: "RETIRED" } } });
}

export function countTankersByStatus(status: TankerStatus) {
  return prisma.tanker.count({ where: { status } });
}
