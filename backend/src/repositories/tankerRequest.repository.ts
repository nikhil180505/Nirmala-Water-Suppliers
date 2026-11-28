import { PaymentMethod, Prisma, TankerRequestStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { pushNotificationService } from "../services/pushNotification.service";
import {
  BASELINE_CAPACITY_LITERS,
  BASELINE_WATER_TYPE_NAME,
  REQUEST_OFFER_TTL_MINUTES,
  TANKER_BUSY_ORDER_STATUSES,
  isServiceOpen,
  SEARCH_RADIUS_KM,
} from "../config/business";
import { distanceKm, isValidCoordinate, isWithinRadiusKm } from "../utils/geo";
import { lockAndAssertDeliveryCapacity, lockAndAssertPremiumCredit } from "./premiumFinance.repository";

// What a CUSTOMER sees about their own request. Deliberately does NOT
// include the offers' supplier contact details: every supplier that was
// merely *offered* the request is none of the customer's business — only
// the supplier that accepted is shown (acceptedSupplier below).
const customerRequestInclude = {
  address: true,
  capacity: true,
  waterType: true,
  acceptedSupplier: {
    select: { id: true, businessName: true, user: { select: { phone: true } } },
  },
  acceptedTanker: { include: { capacity: true, waterType: true } },
  offers: { select: { id: true, status: true } },
  order: { select: { id: true, orderNumber: true, status: true, payment: true } },
  bookingGroup: {
    select: {
      id: true, quantity: true, totalAmount: true,
      requests: {
        orderBy: { groupSequence: "asc" },
        select: { id: true, requestNumber: true, status: true, groupSequence: true, order: { select: { id: true, orderNumber: true, status: true } } },
      },
    },
  },
} satisfies Prisma.TankerRequestInclude;

// Child requests inside a booking group do not need a recursive self-join
// back to their own parent bookingGroup during group creation/lookup.
const groupChildRequestInclude = {
  address: true,
  capacity: true,
  waterType: true,
  acceptedSupplier: {
    select: { id: true, businessName: true, user: { select: { phone: true } } },
  },
  acceptedTanker: { include: { capacity: true, waterType: true } },
  offers: { select: { id: true, status: true } },
  order: { select: { id: true, orderNumber: true, status: true, payment: true } },
} satisfies Prisma.TankerRequestInclude;

// Request validation keeps baseline lookup IDs compatible, but still requires
// an eligible inventory match before accepting a capacity/water selection.
const approvedActiveInventory = {
  tankers: {
    some: {
      status: "ACTIVE" as const,
      supplier: {
        verificationStatus: "APPROVED" as const, isAvailable: true, user: { status: "ACTIVE" as const },
        latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
      },
    },
  },
};

export function findSelectableCapacity(id: string) {
  return prisma.tankerCapacity.findFirst({
    where: {
      id,
      isActive: true,
      OR: [{ liters: BASELINE_CAPACITY_LITERS }, approvedActiveInventory],
    },
  });
}

export function findSelectableWaterType(id: string) {
  return prisma.waterType.findFirst({
    where: {
      id,
      isActive: true,
      OR: [{ name: BASELINE_WATER_TYPE_NAME }, approvedActiveInventory],
    },
  });
}

export function findAvailabilityFleet(capacityId: string, waterTypeId: string) {
  return prisma.tanker.findMany({
    where: {
      capacityId, waterTypeId, status: "ACTIVE",
      capacity: { isActive: true }, waterType: { isActive: true },
      supplier: {
        verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
        latitude: { not: null }, longitude: { not: null },
      },
    },
    select: {
      id: true,
      orders: {
        // Direct bookings in PENDING are already assigned to this tanker, so
        // include them in estimates even though the supplier has not accepted
        // them yet. Their status history remains separate from active trips.
        where: { status: { in: [...TANKER_BUSY_ORDER_STATUSES, "PENDING"] } },
        select: {
          id: true, requestId: true, status: true, createdAt: true,
          deliveryLatitudeSnapshot: true, deliveryLongitudeSnapshot: true,
          statusHistory: { where: { toStatus: "ACCEPTED" }, select: { createdAt: true }, orderBy: { createdAt: "asc" }, take: 1 },
        },
      },
      supplier: {
        select: {
          id: true, userId: true, latitude: true, longitude: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

export function findQueuedRequestsForCapacity(capacityId: string, waterTypeId: string) {
  return prisma.tankerRequest.findMany({
    where: { capacityId, waterTypeId, status: "SEARCHING" },
    select: { id: true, createdAt: true, deliveryLatitudeSnapshot: true, deliveryLongitudeSnapshot: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function createBookingGroup(data: {
  idempotencyKey: string;
  customerId: string;
  userId?: string;
  addressId: string;
  capacityId: string;
  waterTypeId: string;
  quantity: number;
  totalAmount: number;
  children: Prisma.TankerRequestCreateWithoutBookingGroupInput[];
}) {
  const tCall = performance.now();
  return prisma.$transaction(async (tx) => {
    const tTxAcquired = performance.now();
    const poolWaitMs = tTxAcquired - tCall;

    const tLockStart = performance.now();
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741203, hashtext(${data.customerId} || ':' || ${data.idempotencyKey}))) AS booking_group_lock`;
    const lockWaitMs = performance.now() - tLockStart;

    const tFindStart = performance.now();
    const existing = await tx.tankerBookingGroup.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
      select: { id: true, customerId: true },
    });
    const txFindMs = performance.now() - tFindStart;

    if (existing) {
      if (existing.customerId !== data.customerId) throw new Error("IDEMPOTENCY_KEY_OWNED");
      return tx.tankerBookingGroup.findUniqueOrThrow({
        where: { id: existing.id },
        include: { requests: { orderBy: { groupSequence: "asc" }, include: groupChildRequestInclude } },
      });
    }

    try {
      await lockAndAssertDeliveryCapacity(tx, data.capacityId, data.quantity);
      await lockAndAssertPremiumCredit(tx, data.customerId, data.totalAmount);
    } catch (error) {
      if (error instanceof Error && error.message === "DELIVERY_CAPACITY_EXHAUSTED") throw error;
      if (error instanceof Error && ["PREMIUM_BOOKINGS_SUSPENDED", "PREMIUM_CREDIT_LIMIT_EXCEEDED"].includes(error.message)) throw error;
      throw error;
    }

    const tCreateStart = performance.now();
    const created = await tx.tankerBookingGroup.create({
      data: {
        idempotencyKey: data.idempotencyKey,
        quantity: data.quantity,
        totalAmount: data.totalAmount,
        customer: { connect: { id: data.customerId } },
        address: { connect: { id: data.addressId } },
        capacity: { connect: { id: data.capacityId } },
        waterType: { connect: { id: data.waterTypeId } },
        requests: { create: data.children.map((child, index) => ({ ...child, groupSequence: index + 1 })) },
      },
      include: {
        requests: {
          orderBy: { groupSequence: "asc" },
        },
      },
    });

    // Durable & reliable: persist customer in-app notifications atomically inside the same transaction
    if (data.userId && created.requests && created.requests.length > 0 && tx.notification?.createMany) {
      await tx.notification.createMany({
        data: created.requests.map((request) => ({
          userId: data.userId!,
          title: "Request Queued - Nirmala Water Supplier",
          message: `Delivery ${request.groupSequence} of ${data.quantity} (Request #${request.requestNumber}) is queued. We are searching for available tankers.`,
          type: "TANKER_REQUEST_QUEUED",
          dedupeKey: `request:${request.id}:queued`,
        })),
        skipDuplicates: true,
      });

      for (const req of created.requests) {
        void pushNotificationService.sendToUser(data.userId, {
          title: `Booking Confirmed #${req.requestNumber} 🚰`,
          message: `Your booking is confirmed. Estimated delivery window: 60-90 minutes.`,
          url: `/requests/${req.id}`,
          data: { requestId: req.id, eventType: "BOOKING_CONFIRMED" },
        }).catch(() => {});
      }
    }

    const txCreateMs = performance.now() - tCreateStart;

    return {
      ...created,
      requests: (created.requests ?? []).map((r) => ({
        ...r,
        acceptedSupplier: null,
        acceptedTanker: null,
        offers: [],
        order: null,
      })),
      _timings: { poolWaitMs, lockWaitMs, txFindMs, txCreateMs },
    };
  }, { maxWait: 20000, timeout: 30000 });
}

export function createRequest(data: Prisma.TankerRequestCreateInput, duplicateKey: {
  customerId: string; addressId: string; capacityId: string; waterTypeId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741204, hashtext(${duplicateKey.customerId}))) AS request_create_lock`;
    const existing = await tx.tankerRequest.findFirst({
      where: { ...duplicateKey, status: "SEARCHING" },
      include: customerRequestInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (existing) return existing;
    return tx.tankerRequest.create({ data, include: customerRequestInclude });
  }, { maxWait: 5000, timeout: 15000 });
}

export function findRequestById(id: string) {
  return prisma.tankerRequest.findUnique({ where: { id }, include: customerRequestInclude });
}

export function findBookingGroupByKey(idempotencyKey: string) {
  return prisma.tankerBookingGroup.findUnique({
    where: { idempotencyKey },
    include: { requests: { orderBy: { groupSequence: "asc" }, include: groupChildRequestInclude } },
  });
}

export function findCustomerRequests(customerId: string) {
  return prisma.tankerRequest.findMany({
    where: { customerId },
    include: customerRequestInclude,
    orderBy: { createdAt: "desc" },
  });
}

// Used to make request creation idempotent: a double-click or a retried
// POST after a network error returns the request that's already searching
// instead of creating a duplicate.
export function findActiveDuplicate(input: {
  customerId: string;
  addressId: string;
  capacityId: string;
  waterTypeId: string;
}) {
  return prisma.tankerRequest.findFirst({
    where: { ...input, status: "SEARCHING" },
    include: customerRequestInclude,
    orderBy: { createdAt: "desc" },
  });
}

// Eligible tankers for a request: matching capacity + water type, ACTIVE,
// owned by an APPROVED supplier whose user account is ACTIVE and who has a
// saved service location, and NOT currently busy on an in-progress order.
// Distance filtering happens in the service (needs the Haversine formula).
export function findEligibleTankers(capacityId: string, waterTypeId: string) {
  return prisma.tanker.findMany({
    where: {
      capacityId,
      waterTypeId,
      capacity: { isActive: true },
      waterType: { isActive: true },
      status: "ACTIVE",
      supplier: {
        verificationStatus: "APPROVED",
        isAvailable: true,
        user: { status: "ACTIVE" },
        latitude: { not: null },
        longitude: { not: null },
      },
      orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
    },
    include: { supplier: { select: { id: true, userId: true, latitude: true, longitude: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export function findEligibleTankersForSupplier(supplierId: string) {
  return prisma.tanker.findMany({
    where: {
      supplierId, status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true },
      supplier: {
        verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
        latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
        orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
      },
      orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
    },
    include: { supplier: { select: { id: true, userId: true, latitude: true, longitude: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export function findRequestsForSupplierDispatch(
  supplierId: string,
  pairs: { capacityId: string; waterTypeId: string }[],
  latitude: number,
  longitude: number
) {
  if (!pairs.length || !isValidCoordinate(latitude, longitude)) return Promise.resolve([]);
  // Bound the candidate set in SQL before applying the exact Haversine radius
  // during offer selection. This keeps a supplier poll from scanning the full
  // history of requests as the marketplace grows.
  const latitudeDelta = SEARCH_RADIUS_KM / 111.32;
  const longitudeDelta = SEARCH_RADIUS_KM / Math.max(1, 111.32 * Math.cos(latitude * Math.PI / 180));
  return prisma.tankerRequest.findMany({
    where: {
      status: "SEARCHING",
      OR: pairs.map((pair) => ({ capacityId: pair.capacityId, waterTypeId: pair.waterTypeId })),
      deliveryLatitudeSnapshot: { gte: Math.max(-90, latitude - latitudeDelta), lte: Math.min(90, latitude + latitudeDelta) },
      deliveryLongitudeSnapshot: { gte: Math.max(-180, longitude - longitudeDelta), lte: Math.min(180, longitude + longitudeDelta) },
      supplierDecisions: { none: { supplierId } },
      // Older broadcast-era rows may already exist for this supplier without
      // a supplier-decision row. Skip them here so a duplicate createMany
      // insert cannot stall the FIFO lane on the oldest legacy offer.
      offers: { none: { supplierId } },
    },
    include: customerRequestInclude,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function getTankerPoolCounts(capacityId: string, waterTypeId: string) {
  const [compatible, active] = await Promise.all([
    prisma.tanker.count({ where: { capacityId, waterTypeId } }),
    prisma.tanker.count({
      where: {
        capacityId, waterTypeId, status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true },
        supplier: { verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" }, latitude: { not: null }, longitude: { not: null } },
      },
    }),
  ]);
  return { compatible, active };
}

export function findActiveCompatibleTankers(capacityId: string, waterTypeId: string) {
  return prisma.tanker.findMany({
    where: {
      capacityId, waterTypeId, status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true },
      supplier: { verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" }, latitude: { not: null }, longitude: { not: null } },
    },
    include: { supplier: { select: { id: true, userId: true, latitude: true, longitude: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export function findQueuedRequests(capacityId: string, waterTypeId: string) {
  return prisma.tankerRequest.findMany({
    where: { capacityId, waterTypeId, status: "SEARCHING" },
    select: { id: true, createdAt: true, deliveryLatitudeSnapshot: true, deliveryLongitudeSnapshot: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export function findRequestsForDispatch(customerId?: string, requestId?: string) {
  if (customerId || requestId) {
    return prisma.tankerRequest.findMany({
      where: { status: "SEARCHING", ...(customerId ? { customerId } : {}), ...(requestId ? { id: requestId } : {}) },
      include: customerRequestInclude,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: requestId ? 1 : 200,
    });
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741203, 100)) AS dispatch_cursor_lock`;
    const cursor = await tx.queueDispatchCursor.upsert({
      where: { id: "global" },
      create: { id: "global" },
      update: {},
    });
    const where = cursor.afterCreatedAt && cursor.afterRequestId ? {
      status: "SEARCHING" as const,
      OR: [
        { createdAt: { gt: cursor.afterCreatedAt } },
        { createdAt: cursor.afterCreatedAt, id: { gt: cursor.afterRequestId } },
      ],
    } : { status: "SEARCHING" as const };
    const batch = await tx.tankerRequest.findMany({
      where,
      include: customerRequestInclude,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 200,
    });
    if (!batch.length) {
      await tx.queueDispatchCursor.update({ where: { id: "global" }, data: { afterCreatedAt: null, afterRequestId: null } });
      return [];
    }
    const last = batch[batch.length - 1];
    await tx.queueDispatchCursor.update({ where: { id: "global" }, data: { afterCreatedAt: last.createdAt, afterRequestId: last.id } });
    return batch;
  }, { maxWait: 5000, timeout: 15000 });
}

export function findOfferedTankerIds(requestIds: string[]) {
  return prisma.tankerRequestOffer.findMany({ where: { requestId: { in: requestIds } }, select: { requestId: true, tankerId: true } });
}

export function findDeliveryDurations(capacityId: string, waterTypeId: string) {
  return prisma.order.findMany({
    where: {
      status: "COMPLETED", deliveredAt: { not: null }, tanker: { capacityId, waterTypeId },
    },
    select: {
      requestId: true,
      createdAt: true,
      deliveredAt: true,
      statusHistory: { where: { toStatus: "ACCEPTED" }, select: { createdAt: true }, orderBy: { createdAt: "asc" }, take: 1 },
    },
    orderBy: { deliveredAt: "desc" },
    take: 30,
  });
}

/** Persist a notified snapshot so repeated polls do not spam customers. */
export function notifyMeaningfulQueueChange(requestId: string, userId: string, etaMinutes: number | null, reason: string | null) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ lastNotifiedEtaMinutes: number | null; lastNotifiedAvailabilityReason: string | null }[]>`
      SELECT "lastNotifiedEtaMinutes", "lastNotifiedAvailabilityReason"
      FROM "tanker_requests" WHERE "id" = ${requestId} AND "status" = 'SEARCHING' FOR UPDATE
    `;
    const previous = rows[0];
    if (!previous) return false;
    const reasonChanged = previous.lastNotifiedAvailabilityReason !== reason;
    const etaChanged = etaMinutes !== null && (previous.lastNotifiedEtaMinutes === null || Math.abs(previous.lastNotifiedEtaMinutes - etaMinutes) >= 30);
    if (!reasonChanged && !etaChanged) return false;
    await tx.tankerRequest.update({
      where: { id: requestId },
      data: {
        lastNotifiedEtaMinutes: etaMinutes ?? previous.lastNotifiedEtaMinutes,
        lastNotifiedAvailabilityReason: reason,
      },
    });
    const reasonKey = (reason ?? "available").toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 32);
    const etaBucket = etaMinutes === null ? "na" : String(Math.round(etaMinutes / 30));
    await tx.notification.createMany({
      data: [{
        userId,
        title: reason ? "Tanker availability update" : "Estimated delivery time updated",
        message: reason ?? `Your estimated queue wait is about ${etaMinutes} minutes. This is an estimate and may change.`,
        type: "TANKER_REQUEST_QUEUE_UPDATE",
        dedupeKey: `request:${requestId}:queue:${etaBucket}:${reasonKey}`,
      }],
      skipDuplicates: true,
    });
    return true;
  });
}

export async function createOffersWithNotifications(
  offers: { requestId: string; supplierId: string; tankerId: string; distanceKm: number }[],
  notifications: { userId: string; title: string; message: string; type: string; dedupeKey?: string }[]
) {
  if (!offers.length) return;
  await prisma.$transaction(async (tx) => {
    // Offers are safe to dispatch concurrently: eligibility is rechecked
    // here and the request/tanker unique key makes retries idempotent.
    if (!isServiceOpen()) return;
    const requestIds = [...new Set(offers.map((offer) => offer.requestId))];
    const tankerIds = [...new Set(offers.map((offer) => offer.tankerId))];
    const [requests, tankers] = await Promise.all([
      tx.tankerRequest.findMany({
        where: { id: { in: requestIds }, status: "SEARCHING" },
        select: { id: true, capacityId: true, waterTypeId: true, deliveryLatitudeSnapshot: true, deliveryLongitudeSnapshot: true },
      }),
      tx.tanker.findMany({
        where: {
          id: { in: tankerIds }, status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true },
          supplier: {
            verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
            latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
            orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
          },
          orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
        },
        select: { id: true, supplierId: true, capacityId: true, waterTypeId: true, supplier: { select: { userId: true, latitude: true, longitude: true } } },
      }),
    ]);
    const requestsById = new Map(requests.map((request) => [request.id, request]));
    const tankersById = new Map(tankers.map((tanker) => [tanker.id, tanker]));
    const committedOffers = offers.filter((offer) => {
      const request = requestsById.get(offer.requestId);
      const tanker = tankersById.get(offer.tankerId);
      if (!request || !tanker || tanker.supplierId !== offer.supplierId ||
          tanker.capacityId !== request.capacityId || tanker.waterTypeId !== request.waterTypeId ||
          !isValidCoordinate(request.deliveryLatitudeSnapshot, request.deliveryLongitudeSnapshot) ||
          !isValidCoordinate(tanker.supplier.latitude, tanker.supplier.longitude)) return false;
      return isWithinRadiusKm(distanceKm(
        Number(request.deliveryLatitudeSnapshot), Number(request.deliveryLongitudeSnapshot),
        Number(tanker.supplier.latitude), Number(tanker.supplier.longitude)
      ), SEARCH_RADIUS_KM);
    });
    if (!committedOffers.length) return;
    const decided = await tx.tankerRequestSupplierDecision.findMany({
      where: {
        supplierId: { in: [...new Set(committedOffers.map((offer) => offer.supplierId))] },
        requestId: { in: [...new Set(committedOffers.map((offer) => offer.requestId))] },
      },
      select: { supplierId: true, requestId: true },
    });
    const decisionKeys = new Set(decided.map((item) => `${item.supplierId}:${item.requestId}`));
    const undecidedOffers = committedOffers.filter((offer) => !decisionKeys.has(`${offer.supplierId}:${offer.requestId}`));
    if (!undecidedOffers.length) return;
    const responseExpiresAt = new Date(Date.now() + REQUEST_OFFER_TTL_MINUTES * 60_000);
    const persistedOffers = undecidedOffers.map((offer) => ({ ...offer, responseExpiresAt }));
    // The unique request/tanker key and notification dedupe keys make retries safe.
    await tx.tankerRequestOffer.createMany({ data: persistedOffers, skipDuplicates: true });
    const notificationKeys = new Set(undecidedOffers.map((offer) => `request:${offer.requestId}:tanker:${offer.tankerId}:offer`));
    await tx.notification.createMany({
      data: notifications.filter((notification) => notification.dedupeKey && notificationKeys.has(notification.dedupeKey)),
      skipDuplicates: true,
    });
  }, { maxWait: 5000, timeout: 15000 });
}

/** Expire supplier-specific offers and advance only that supplier's queue. */
export async function expireSupplierOffers(supplierId: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const candidates = await tx.tankerRequestOffer.findMany({
      where: { supplierId, status: "PENDING", responseExpiresAt: { lte: now }, request: { status: "SEARCHING" } },
      select: { requestId: true },
      distinct: ["requestId"],
      take: 100,
    });
    let expiredCount = 0;
    for (const candidate of candidates) {
      // Keep request-row lock order consistent with accept/reject operations.
      const requestRows = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status" FROM "tanker_requests" WHERE "id" = ${candidate.requestId} FOR UPDATE
      `;
      if (requestRows[0]?.status !== "SEARCHING") continue;
      const updated = await tx.tankerRequestOffer.updateMany({
        where: { supplierId, requestId: candidate.requestId, status: "PENDING", responseExpiresAt: { lte: now } },
        data: { status: "EXPIRED" },
      });
      if (!updated.count) continue;
      await tx.tankerRequestSupplierDecision.upsert({
        where: { supplierId_requestId: { supplierId, requestId: candidate.requestId } },
        create: { supplierId, requestId: candidate.requestId, status: "TIMED_OUT" },
        update: { status: "TIMED_OUT" },
      });
      expiredCount += updated.count;
    }
    return expiredCount;
  }, { maxWait: 5000, timeout: 15000 });
}

export function findSupplierRequestDecisions(supplierId: string) {
  return prisma.tankerRequestSupplierDecision.findMany({
    where: { supplierId },
    select: { requestId: true, status: true },
  });
}

/** Start the TTL for a legacy pre-queue offer only when it first becomes visible. */
export async function startSupplierOfferResponseWindow(supplierId: string, requestId: string, now = new Date()) {
  const responseExpiresAt = new Date(now.getTime() + REQUEST_OFFER_TTL_MINUTES * 60_000);
  await prisma.tankerRequestOffer.updateMany({
    where: {
      supplierId, requestId, status: "PENDING",
      responseExpiresAt: { gt: new Date(now.getTime() + 365 * 24 * 60 * 60_000) },
    },
    data: { responseExpiresAt },
  });
  return responseExpiresAt;
}

// Compatibility shim retained for callers from older releases.
export async function expireImmediately(requestId: string, customerUserId: string) {
  // Kept as a compatibility shim for older callers. Requests without an
  // eligible tanker remain durable in SEARCHING until availability changes.
  void requestId;
  void customerUserId;
}

// Compatibility shim: durable queued requests do not time out.
export async function expireOverdueRequests(customerId?: string): Promise<number> {
  void customerId;
  return 0;
}

export async function cancelRequest(requestId: string, customerId: string) {
  return prisma.$transaction(async (tx) => {
    // Conditional update: only a request that is still SEARCHING (and not
    // yet past its deadline) can be cancelled. If a supplier accepted a
    // split-second earlier, this matches zero rows and nothing changes.
    const result = await tx.tankerRequest.updateMany({
      where: { id: requestId, customerId, status: "SEARCHING" },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    if (result.count !== 1) return false;
    await tx.tankerRequestOffer.updateMany({
      where: { requestId, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    const audience = await tx.tankerRequestOffer.findMany({ where: { requestId }, select: { supplier: { select: { userId: true } } } });
    const customer = await tx.tankerRequest.findUnique({ where: { id: requestId }, select: { customer: { select: { userId: true } } } });
    if (customer) await tx.notification.createMany({ data: [customer.customer.userId, ...audience.map((offer) => offer.supplier.userId)].map((userId) => ({
      userId,
      title: "Tanker request cancelled",
      message: "The customer cancelled this queued request.",
      type: "TANKER_REQUEST_CANCELLED",
      dedupeKey: `request:${requestId}:cancelled:user:${userId}`,
    })), skipDuplicates: true });
    return true;
  });
}

export function findIncomingOffers(supplierId: string) {
  const now = new Date();
  return prisma.tankerRequestOffer.findMany({
    where: {
      supplierId,
      status: "PENDING",
      responseExpiresAt: { gt: now },
      request: { status: "SEARCHING" },
      tanker: {
        status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true },
        orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
      },
      supplier: {
        isAvailable: true, verificationStatus: "APPROVED", user: { status: "ACTIVE" },
        orders: { none: { status: { in: TANKER_BUSY_ORDER_STATUSES } } },
      },
    },
    include: {
      request: {
        select: {
          id: true,
          requestNumber: true,
          expiresAt: true,
          paymentMethod: true,
          premiumPaymentTermDaysSnapshot: true,
          tankerPriceSnapshot: true,
          deliveryChargeSnapshot: true,
          pricingRuleIdSnapshot: true,
          pricingCapacityLabelSnapshot: true,
          pricingWaterTypeNameSnapshot: true,
          deliveryAddressSnapshot: true,
          deliveryLandmarkSnapshot: true,
          deliveryLatitudeSnapshot: true,
          deliveryLongitudeSnapshot: true,
          deliveryLocationAccuracyMetersSnapshot: true,
          deliveryLocationCapturedAtSnapshot: true,
          capacity: true,
          waterType: true,
        },
      },
      tanker: { include: { capacity: true, waterType: true } },
    },
    orderBy: [{ request: { createdAt: "asc" } }, { distanceKm: "asc" }, { requestId: "asc" }],
  });
}

export async function rejectOffer(offerId: string, supplierUserId: string) {
  return prisma.$transaction(async (tx) => {
    const initial = await tx.tankerRequestOffer.findUnique({
      where: { id: offerId },
      include: { supplier: { select: { id: true, userId: true } } },
    });
    if (!initial) throw new Error("OFFER_NOT_FOUND");
    if (initial.supplier.userId !== supplierUserId) throw new Error("OFFER_NOT_OWNED");

    await tx.$queryRaw`SELECT "id" FROM "supplier_profiles" WHERE "id" = ${initial.supplierId} FOR UPDATE`;
    const requestRows = await tx.$queryRaw<{ status: string }[]>`
      SELECT "status" FROM "tanker_requests" WHERE "id" = ${initial.requestId} FOR UPDATE
    `;
    if (requestRows[0]?.status !== "SEARCHING") throw new Error("OFFER_NOT_PENDING");

    // A supplier decision applies across all of that supplier's tankers.
    const updated = await tx.tankerRequestOffer.updateMany({
      where: { supplierId: initial.supplierId, requestId: initial.requestId, status: "PENDING" },
      data: { status: "REJECTED" },
    });
    if (updated.count < 1) throw new Error("OFFER_NOT_PENDING");
    await tx.tankerRequestSupplierDecision.upsert({
      where: { supplierId_requestId: { supplierId: initial.supplierId, requestId: initial.requestId } },
      create: { supplierId: initial.supplierId, requestId: initial.requestId, status: "REJECTED" },
      update: { status: "REJECTED" },
    });
    return initial.requestId;
  });
}

export async function acceptOfferAndCreateOrder(offerId: string, supplierUserId: string, orderNumber: string) {
  return prisma.$transaction(async (tx) => {
    if (!isServiceOpen()) throw new Error("SERVICE_CLOSED");
    const initial = await tx.tankerRequestOffer.findUnique({
      where: { id: offerId },
      include: { supplier: { select: { id: true, userId: true } } },
    });
    if (!initial) throw new Error("OFFER_NOT_FOUND");
    if (initial.supplier.userId !== supplierUserId) throw new Error("OFFER_NOT_OWNED");

    // Lock only this supplier, request, and tanker. Independent suppliers and
    // requests no longer queue behind one application-wide mutex.
    const supplierRows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "supplier_profiles" WHERE "id" = ${initial.supplierId} FOR UPDATE
    `;
    if (!supplierRows.length) throw new Error("SUPPLIER_INACTIVE");
    const requestRows = await tx.$queryRaw<{ status: string }[]>`
      SELECT "status" FROM "tanker_requests" WHERE "id" = ${initial.requestId} FOR UPDATE
    `;
    if (requestRows[0]?.status !== "SEARCHING") throw new Error("REQUEST_NOT_SEARCHING");

    const offer = await tx.tankerRequestOffer.findUnique({
      where: { id: offerId },
      include: {
        request: { include: { customer: true } },
        supplier: { include: { user: { select: { status: true } } } },
        tanker: { include: { capacity: true, waterType: true } },
      },
    });
    if (!offer) throw new Error("OFFER_NOT_FOUND");
    if (offer.supplier.userId !== supplierUserId) throw new Error("OFFER_NOT_OWNED");
    if (offer.status !== "PENDING") throw new Error("OFFER_NOT_PENDING");
    if (offer.request.status !== "SEARCHING") throw new Error("REQUEST_NOT_SEARCHING");
    if (offer.responseExpiresAt <= new Date()) throw new Error("OFFER_EXPIRED");
    const decision = await tx.tankerRequestSupplierDecision.findUnique({
      where: { supplierId_requestId: { supplierId: offer.supplierId, requestId: offer.requestId } },
      select: { status: true },
    });
    if (decision) throw new Error("OFFER_NOT_PENDING");
    if (offer.supplier.isAvailable !== true) throw new Error("SUPPLIER_INACTIVE");
    if (
      offer.tanker.status !== "ACTIVE" ||
      !offer.tanker.capacity.isActive ||
      !offer.tanker.waterType.isActive ||
      offer.supplier.verificationStatus !== "APPROVED" ||
      offer.supplier.user.status !== "ACTIVE" ||
      offer.tanker.capacityId !== offer.request.capacityId ||
      offer.tanker.waterTypeId !== offer.request.waterTypeId
    ) {
      throw new Error("TANKER_NOT_AVAILABLE");
    }
    if (!isValidCoordinate(offer.supplier.latitude, offer.supplier.longitude) ||
      !isValidCoordinate(offer.request.deliveryLatitudeSnapshot, offer.request.deliveryLongitudeSnapshot) ||
      !isWithinRadiusKm(distanceKm(Number(offer.supplier.latitude), Number(offer.supplier.longitude), Number(offer.request.deliveryLatitudeSnapshot), Number(offer.request.deliveryLongitudeSnapshot)), SEARCH_RADIUS_KM)) {
      throw new Error("SUPPLIER_LOCATION_INVALID");
    }

    const supplierBusy = await tx.order.count({
      where: { supplierId: offer.supplierId, status: { in: TANKER_BUSY_ORDER_STATUSES } },
    });
    if (supplierBusy > 0) throw new Error("SUPPLIER_BUSY");

    // The supplier-level cap is the product rule; this tanker lock also
    // protects direct order flows and simultaneous fleet changes.
    await tx.$queryRaw`SELECT id FROM "tankers" WHERE id = ${offer.tankerId} FOR UPDATE`;
    const currentTanker = await tx.tanker.findUnique({
      where: { id: offer.tankerId },
      select: { status: true, capacityId: true, waterTypeId: true, capacity: { select: { isActive: true } }, waterType: { select: { isActive: true } } },
    });
    if (!currentTanker || currentTanker.status !== "ACTIVE" || !currentTanker.capacity.isActive || !currentTanker.waterType.isActive ||
      currentTanker.capacityId !== offer.request.capacityId || currentTanker.waterTypeId !== offer.request.waterTypeId) {
      throw new Error("TANKER_NOT_AVAILABLE");
    }
    const busy = await tx.order.count({
      where: { tankerId: offer.tankerId, status: { in: TANKER_BUSY_ORDER_STATUSES } },
    });
    if (busy > 0) throw new Error("TANKER_BUSY");

    // A supplier may accept only their oldest eligible request. Offers are
    // persisted only for compatible tankers within range; rejected and timed
    // out requests have no PENDING offers and therefore do not block the lane.
    const earlier = await tx.tankerRequestOffer.findMany({
      where: {
        supplierId: offer.supplierId,
        requestId: { not: offer.requestId },
        status: "PENDING",
        responseExpiresAt: { gt: new Date() },
        request: {
          status: "SEARCHING",
          OR: [
            { createdAt: { lt: offer.request.createdAt } },
            { createdAt: offer.request.createdAt, id: { lt: offer.requestId } },
          ],
        },
        tanker: {
          status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true },
        },
      },
      select: { requestId: true, request: { select: { deliveryLatitudeSnapshot: true, deliveryLongitudeSnapshot: true } } },
    });
    const earlierDecisions = earlier.length ? await tx.tankerRequestSupplierDecision.findMany({
      where: { supplierId: offer.supplierId, requestId: { in: [...new Set(earlier.map((item) => item.requestId))] } },
      select: { requestId: true },
    }) : [];
    const decidedRequestIds = new Set(earlierDecisions.map((item) => item.requestId));
    if (offer.supplier.latitude != null && offer.supplier.longitude != null) {
      const canServeEarlier = earlier.some(({ requestId, request }) => !decidedRequestIds.has(requestId) &&
        isValidCoordinate(offer.supplier.latitude, offer.supplier.longitude) &&
        isValidCoordinate(request.deliveryLatitudeSnapshot, request.deliveryLongitudeSnapshot) &&
        isWithinRadiusKm(distanceKm(Number(offer.supplier.latitude), Number(offer.supplier.longitude), Number(request.deliveryLatitudeSnapshot), Number(request.deliveryLongitudeSnapshot)), SEARCH_RADIUS_KM)
      );
      if (canServeEarlier) throw new Error("EARLIER_REQUEST_QUEUED");
    }

    if (offer.request.tankerPriceSnapshot == null || offer.request.deliveryChargeSnapshot == null || !offer.request.pricingRuleIdSnapshot) {
      throw new Error("PRICING_NOT_CONFIGURED");
    }

    // Atomically claim the request so two suppliers accepting at nearly the
    // same time cannot both win. If another transaction already changed the
    // request away from SEARCHING, this update affects zero rows.
    const claim = await tx.tankerRequest.updateMany({
      where: { id: offer.requestId, status: "SEARCHING" },
      data: { status: "ACCEPTED", acceptedSupplierId: offer.supplierId, acceptedTankerId: offer.tankerId },
    });
    if (claim.count !== 1) throw new Error("REQUEST_NOT_SEARCHING");

    const price = Number(offer.request.tankerPriceSnapshot);
    const deliveryCharge = Number(offer.request.deliveryChargeSnapshot);
    const totalAmount = price + deliveryCharge;
    const paymentMethod: PaymentMethod = offer.request.paymentMethod;
    const order = await tx.order.create({
      data: {
        orderNumber,
        customerId: offer.request.customerId,
        supplierId: offer.supplierId,
        tankerId: offer.tankerId,
        addressId: offer.request.addressId,
        deliveryAddressSnapshot: offer.request.deliveryAddressSnapshot,
        deliveryLandmarkSnapshot: offer.request.deliveryLandmarkSnapshot,
        deliveryLatitudeSnapshot: offer.request.deliveryLatitudeSnapshot,
        deliveryLongitudeSnapshot: offer.request.deliveryLongitudeSnapshot,
        deliveryLocationAccuracyMetersSnapshot: offer.request.deliveryLocationAccuracyMetersSnapshot,
        deliveryLocationCapturedAtSnapshot: offer.request.deliveryLocationCapturedAtSnapshot,
        customerNote: offer.request.customerNote,
        requestId: offer.requestId,
        status: "ACCEPTED",
        tankerPriceSnapshot: price,
        deliveryCharge,
        totalAmount,
        pricingRuleIdSnapshot: offer.request.pricingRuleIdSnapshot,
        pricingCapacityLabelSnapshot: offer.request.pricingCapacityLabelSnapshot,
        pricingWaterTypeNameSnapshot: offer.request.pricingWaterTypeNameSnapshot,
        premiumPaymentTermDaysSnapshot: offer.request.premiumPaymentTermDaysSnapshot,
        payment: { create: { method: paymentMethod, status: "PENDING", amount: totalAmount } },
        statusHistory: {
          create: { toStatus: "ACCEPTED", changedBy: supplierUserId, note: "Supplier accepted tanker request." },
        },
      },
    });

    await tx.tankerRequestOffer.update({ where: { id: offerId }, data: { status: "ACCEPTED" } });
    // Everyone else's offer is closed — they can no longer accept.
    await tx.tankerRequestOffer.updateMany({
      where: { requestId: offer.requestId, id: { not: offerId }, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    await tx.notification.createMany({
      data: [{
        userId: offer.request.customer.userId,
        title: "Supplier Accepted Your Request",
        message: `${offer.supplier.businessName} has accepted your water delivery request #${offer.request.requestNumber}. Preparing for dispatch.`,
        type: "SUPPLIER_ACCEPTED",
        dedupeKey: `order:${order.id}:event:SUPPLIER_ACCEPTED`,
      }, {
        userId: supplierUserId,
        title: "Request assigned to your tanker",
        message: `Your tanker was assigned request ${offer.request.requestNumber}.`,
        type: "TANKER_REQUEST_ASSIGNED",
        dedupeKey: `request:${offer.requestId}:assigned`,
      }],
      skipDuplicates: true,
    });

    void pushNotificationService.sendToUser(offer.request.customer.userId, {
      title: "Supplier Accepted Your Request! 💧",
      message: `${offer.supplier.businessName} has accepted your water delivery request #${offer.request.requestNumber}. Preparing for dispatch.`,
      url: `/orders/${order.id}`,
      data: { orderId: order.id, eventType: "SUPPLIER_ACCEPTED" },
    }).catch(() => {});

    return order.id;
  }, { maxWait: 5000, timeout: 15000 });
}

export interface AdminTankerRequestFilter {
  status?: TankerRequestStatus;
  customerId?: string;
  skip: number;
  take: number;
}

export async function listAllTankerRequests(filter: AdminTankerRequestFilter) {
  const where: Prisma.TankerRequestWhereInput = {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.customerId ? { customerId: filter.customerId } : {}),
  };

  const [items, totalCount, queuedCount, acceptedCount, expiredCount, cancelledCount] = await prisma.$transaction([
    prisma.tankerRequest.findMany({
      where,
      include: {
        customer: {
          include: {
            user: { select: { phone: true, email: true } },
          },
        },
        address: true,
        capacity: true,
        waterType: true,
        acceptedSupplier: {
          select: { id: true, businessName: true, user: { select: { phone: true } } },
        },
        acceptedTanker: {
          select: { id: true, registrationNumber: true },
        },
        order: {
          select: { id: true, orderNumber: true, status: true },
        },
        offers: {
          select: { id: true, supplierId: true, tankerId: true, status: true, responseExpiresAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: filter.skip,
      take: filter.take,
    }),
    prisma.tankerRequest.count({ where }),
    prisma.tankerRequest.count({ where: { status: "SEARCHING" } }),
    prisma.tankerRequest.count({ where: { status: "ACCEPTED" } }),
    prisma.tankerRequest.count({ where: { status: "EXPIRED" } }),
    prisma.tankerRequest.count({ where: { status: "CANCELLED" } }),
  ]);

  return {
    items,
    totalCount,
    counts: {
      queued: queuedCount,
      accepted: acceptedCount,
      expired: expiredCount,
      cancelled: cancelledCount,
      total: queuedCount + acceptedCount + expiredCount + cancelledCount,
    },
  };
}
