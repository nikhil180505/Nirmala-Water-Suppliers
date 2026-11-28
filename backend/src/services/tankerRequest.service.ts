import { PaymentMethod } from "@prisma/client";
import { createHash, randomUUID } from "crypto";
import { AppError } from "../utils/AppError";
import { prisma } from "../config/prisma";
import {
  SEARCH_RADIUS_KM,
  SERVICE_OPEN_HOUR,
  SERVICE_TIME_ZONE,
  isServiceOpen,
} from "../config/business";
import { distanceKm, isValidCoordinate, isWithinRadiusKm } from "../utils/geo";
import { generateTankerRequestNumber } from "../utils/tankerRequestNumber";
import { generateOrderNumber } from "../utils/orderNumber";
import * as customerRepo from "../repositories/customer.repository";
import * as addressRepo from "../repositories/address.repository";
import * as orderRepo from "../repositories/order.repository";
import * as requestRepo from "../repositories/tankerRequest.repository";
import * as pricingService from "./tankerPricing.service";
import * as premiumFinanceRepo from "../repositories/premiumFinance.repository";
import { estimateCapacitySlots, type QueuedDelivery } from "../utils/capacitySchedule";
import { bookingMetrics } from "../utils/bookingMetrics";

interface CreateRequestInput {
  capacityId: string;
  waterTypeId: string;
  addressId: string;
  quantity?: number;
  idempotencyKey?: string;
  availabilityRevision?: string;
  confirmedAvailability?: boolean;
  paymentMethod?: PaymentMethod;
  customerNote?: string;
}

interface AvailabilityInput { capacityId: string; waterTypeId: string; addressId: string; quantity: number }

type EligibleTanker = Awaited<ReturnType<typeof requestRepo.findEligibleTankers>>[number];

// Picks each eligible tanker independently within the search radius.
// Suppliers or addresses with
// missing/invalid coordinates are excluded, never treated as (0, 0).
export function selectOffers(
  address: { latitude: unknown; longitude: unknown },
  tankers: EligibleTanker[]
) {
  if (!isValidCoordinate(address.latitude, address.longitude)) return [];
  const addressLat = Number(address.latitude);
  const addressLng = Number(address.longitude);

  const seenTankers = new Set<string>();
  const offers: { supplierId: string; supplierUserId: string; tankerId: string; distanceKm: number }[] = [];
  for (const tanker of tankers) {
    if (seenTankers.has(tanker.id)) continue;
    if (!isValidCoordinate(tanker.supplier.latitude, tanker.supplier.longitude)) continue;
    const distance = distanceKm(
      addressLat,
      addressLng,
      Number(tanker.supplier.latitude),
      Number(tanker.supplier.longitude)
    );
    if (isWithinRadiusKm(distance, SEARCH_RADIUS_KM)) {
      seenTankers.add(tanker.id);
      offers.push({
        supplierId: tanker.supplierId,
        supplierUserId: tanker.supplier.userId,
        tankerId: tanker.id,
        distanceKm: Number(distance.toFixed(2)),
      });
    }
  }
  return offers;
}

async function requireCustomer(userId: string) {
  const customer = await customerRepo.findCustomerByUserId(userId);
  if (!customer) throw AppError.notFound("Customer profile not found.");
  return customer;
}

async function prepareBookingContext(userId: string, input: { capacityId: string; waterTypeId: string; addressId: string }) {
  let customer: any;
  let address: any;

  const addressWithCustPromise = (typeof addressRepo.findAddressWithCustomer === "function")
    ? addressRepo.findAddressWithCustomer(input.addressId, userId)
    : Promise.resolve(null);

  const [addressWithCustomer, capacity, waterType, quote] = await Promise.all([
    addressWithCustPromise,
    requestRepo.findSelectableCapacity(input.capacityId),
    requestRepo.findSelectableWaterType(input.waterTypeId),
    pricingService.getQuoteForPair(input.capacityId, input.waterTypeId),
  ]);

  if (addressWithCustomer) {
    const { customer: c, ...a } = addressWithCustomer;
    customer = c;
    address = a;
  } else {
    customer = await requireCustomer(userId);
    if (!customer) throw AppError.notFound("Customer profile not found.");
    const foundAddress = await addressRepo.findAddressById(input.addressId);
    if (!foundAddress || foundAddress.customerId !== customer.id) {
      throw AppError.notFound("Delivery address not found.");
    }
    address = foundAddress;
  }

  if (!isValidCoordinate(address.latitude, address.longitude)) {
    throw AppError.badRequest("This address has no valid location. Please update it and try again.");
  }
  if (!capacity) throw AppError.badRequest("Selected capacity is not currently available.");
  if (!waterType) throw AppError.badRequest("Selected water type is not currently available.");

  return { customer, address, capacity, waterType, quote };
}

async function prepareAvailability(userId: string, input: AvailabilityInput) {
  const { customer, address, capacity, waterType, quote } = await prepareBookingContext(userId, input);

  const [fleet, queued, capacityWindow] = await Promise.all([
    requestRepo.findAvailabilityFleet(capacity.id, waterType.id),
    requestRepo.findQueuedRequestsForCapacity(capacity.id, waterType.id),
    premiumFinanceRepo.getDeliveryCapacitySnapshot(capacity.id),
  ]);
  const tankers = fleet.map((tanker) => {
    const active = tanker.orders.filter((order) => order.status !== "PENDING");
    const activeOrder = active[0];
    return {
      tankerId: tanker.id,
      latitude: tanker.supplier.latitude,
      longitude: tanker.supplier.longitude,
      activeOrderCount: active.length,
      activeStartedAt: activeOrder ? activeOrder.statusHistory[0]?.createdAt ?? (activeOrder.requestId ? activeOrder.createdAt : null) : null,
    };
  });
  const earlierRequests: QueuedDelivery[] = [
    ...queued.map((request) => ({
      id: request.id, createdAt: request.createdAt,
      latitude: request.deliveryLatitudeSnapshot, longitude: request.deliveryLongitudeSnapshot,
    })),
    ...fleet.flatMap((tanker) => tanker.orders
      .filter((order) => order.status === "PENDING")
      .map((order) => ({
        id: order.id, tankerId: tanker.id, createdAt: order.createdAt,
        latitude: order.deliveryLatitudeSnapshot, longitude: order.deliveryLongitudeSnapshot,
      }))),
  ];
  const schedule = estimateCapacitySlots({
    tankers,
    earlierRequests,
    latitude: address.latitude,
    longitude: address.longitude,
    quantity: input.quantity,
  });
  const revision = createHash("sha256").update(JSON.stringify({
    capacityId: capacity.id, waterTypeId: waterType.id, addressId: address.id, addressPoint: [String(address.latitude), String(address.longitude)], quantity: input.quantity,
    pricing: [quote.pricingRuleId, quote.tankerPrice, quote.deliveryCharge, quote.totalAmount],
    tankers: tankers.map((tanker) => [tanker.tankerId, String(tanker.latitude), String(tanker.longitude), tanker.activeOrderCount, tanker.activeStartedAt?.toISOString() ?? null]).sort(),
    capacityWindow: [capacityWindow.activeTankers, capacityWindow.total, capacityWindow.committed, capacityWindow.remaining],
    queued: [
      ...queued.map((request) => [request.id, request.createdAt.toISOString()]),
      ...earlierRequests.filter((request) => request.tankerId).map((request) => [request.id, request.createdAt.toISOString(), request.tankerId]),
    ],
  })).digest("hex");
  const capacityAllowsRequest = !capacityWindow.applies || (capacityWindow.remaining ?? 0) >= input.quantity;
  const firstCycleQuantity = capacityAllowsRequest ? schedule.slots?.filter((slot) => slot.waitMinutes === 0).length ?? 0 : 0;
  return {
    customer, address, capacity, waterType, quote, revision,
    availability: {
      known: schedule.slots !== null && capacityAllowsRequest,
      eligibleTankerCount: schedule.tankerCount,
      firstCycleQuantity,
      slots: capacityAllowsRequest ? schedule.slots : null,
      reason: capacityAllowsRequest ? schedule.reason : "Our tankers are currently fully booked for the available delivery window. Please try again tomorrow.",
      capacityWindow: capacityWindow.applies ? {
        total: capacityWindow.total,
        committed: capacityWindow.committed,
        remaining: capacityWindow.remaining,
        requested: input.quantity,
        allowed: capacityAllowsRequest,
        tankerCapacityLiters: capacityWindow.config.tankerCapacityLiters,
        dailyTripsPerTanker: capacityWindow.config.dailyTripsPerTanker,
        planningWindowDays: capacityWindow.config.planningWindowDays,
        activeTankers: capacityWindow.activeTankers,
      } : null,
      provisional: true as const,
      arrivalEtaAvailable: false as const,
    },
  };
}

export async function estimateRequestAvailability(userId: string, input: AvailabilityInput) {
  const estimate = await prepareAvailability(userId, input);
  return {
    availabilityRevision: estimate.revision,
    availability: estimate.availability,
    quote: estimate.quote,
    quantity: input.quantity,
    totalQuantityLitres: estimate.capacity.liters * input.quantity,
    totalAmount: estimate.quote.totalAmount * input.quantity,
  };
}

export async function createRequest(userId: string, input: CreateRequestInput) {
  const tTotalStart = performance.now();
  const quantity = input.quantity ?? 1;
  const idempotencyKey = input.idempotencyKey ?? randomUUID();
  if (input.idempotencyKey) {
    const existing = await requestRepo.findBookingGroupByKey(idempotencyKey);
    if (existing) {
      if (existing.customerId !== (await requireCustomer(userId)).id) throw AppError.conflict("This booking key belongs to another customer.");
      const { idempotencyKey: _idempotencyKey, ...publicGroup } = existing;
      return publicGroup;
    }
  }

  let context: {
    customer: Awaited<ReturnType<typeof requireCustomer>>;
    address: NonNullable<Awaited<ReturnType<typeof addressRepo.findAddressById>>>;
    capacity: NonNullable<Awaited<ReturnType<typeof requestRepo.findSelectableCapacity>>>;
    waterType: NonNullable<Awaited<ReturnType<typeof requestRepo.findSelectableWaterType>>>;
    quote: Awaited<ReturnType<typeof pricingService.getQuoteForPair>>;
  };

  const tContextStart = performance.now();
  if (input.availabilityRevision || input.confirmedAvailability !== true) {
    const estimate = await prepareAvailability(userId, {
      capacityId: input.capacityId, waterTypeId: input.waterTypeId, addressId: input.addressId, quantity,
    });
    if (input.availabilityRevision && input.availabilityRevision !== estimate.revision) {
      throw AppError.conflict("Fleet availability changed. Refresh the estimate and confirm again.");
    }
    const requiresConfirmation = !estimate.availability.known ||
      (estimate.availability.slots ?? []).some((slot) => slot.waitMinutes > 0) ||
      estimate.availability.firstCycleQuantity < quantity;
    if (requiresConfirmation && input.confirmedAvailability !== true) {
      throw AppError.badRequest("Confirm the provisional delivery schedule before submitting.");
    }
    context = estimate;
  } else {
    context = await prepareBookingContext(userId, {
      capacityId: input.capacityId, waterTypeId: input.waterTypeId, addressId: input.addressId,
    });
  }
  const contextMs = performance.now() - tContextStart;

  const bookingCreatedAt = Date.now();
  const childData = Array.from({ length: quantity }, (_, index) => ({
    requestNumber: generateTankerRequestNumber(),
    createdAt: new Date(bookingCreatedAt + index),
    customer: { connect: { id: context.customer.id } },
    address: { connect: { id: context.address.id } },
    deliveryAddressSnapshot: context.address.formattedAddress,
    deliveryLandmarkSnapshot: context.address.landmark,
    deliveryLatitudeSnapshot: Number(context.address.latitude),
    deliveryLongitudeSnapshot: Number(context.address.longitude),
    deliveryLocationAccuracyMetersSnapshot: context.address.locationAccuracyMeters == null ? undefined : Number(context.address.locationAccuracyMeters),
    deliveryLocationCapturedAtSnapshot: context.address.locationCapturedAt ?? undefined,
    capacity: { connect: { id: context.capacity.id } },
    waterType: { connect: { id: context.waterType.id } },
    status: "SEARCHING" as const,
    customerNote: input.customerNote?.trim() || null,
    paymentMethod: input.paymentMethod ?? "COD",
    premiumPaymentTermDaysSnapshot: context.customer.premiumPaymentTermDays ?? undefined,
    tankerPriceSnapshot: context.quote.tankerPrice,
    deliveryChargeSnapshot: context.quote.deliveryCharge,
    pricingRuleIdSnapshot: context.quote.pricingRuleId,
    pricingCapacityLabelSnapshot: context.quote.capacityLabel,
    pricingWaterTypeNameSnapshot: context.quote.waterTypeName,
    expiresAt: new Date("9999-12-31T23:59:59.999Z"),
  }));
  let group: any;
  try {
    group = await requestRepo.createBookingGroup({
      idempotencyKey, customerId: context.customer.id, userId, addressId: context.address.id,
      capacityId: context.capacity.id, waterTypeId: context.waterType.id, quantity,
      totalAmount: context.quote.totalAmount * quantity, children: childData,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "IDEMPOTENCY_KEY_OWNED") throw AppError.conflict("This booking key belongs to another customer.");
    if (error instanceof Error && error.message === "DELIVERY_CAPACITY_EXHAUSTED") throw AppError.conflict("Our tankers are currently fully booked for the available delivery window. Please try again tomorrow.");
    if (error instanceof Error && error.message === "PREMIUM_BOOKINGS_SUSPENDED") throw AppError.forbidden("Premium bookings are temporarily paused for this account. Please contact Nirmala Water Supplier.");
    if (error instanceof Error && error.message === "PREMIUM_CREDIT_LIMIT_EXCEEDED") throw AppError.conflict("This booking exceeds your available premium credit. Please clear an outstanding balance or contact Nirmala Water Supplier.");
    throw error;
  }

  const totalMs = performance.now() - tTotalStart;
  const timings = group._timings as { poolWaitMs: number; lockWaitMs: number; txFindMs: number; txCreateMs: number } | undefined;
  if (timings) {
    bookingMetrics.record({
      totalMs,
      contextMs,
      notificationMs: 0,
      poolWaitMs: timings.poolWaitMs,
      lockWaitMs: timings.lockWaitMs,
      txFindMs: timings.txFindMs,
      txCreateMs: timings.txCreateMs,
    });
  }

  const { idempotencyKey: _idempotencyKey, _timings: _t, ...publicGroup } = group;
  return {
    ...publicGroup,
    requests: (publicGroup.requests ?? []).map((r: any) => ({
      ...r,
      address: context.address,
      capacity: context.capacity,
      waterType: context.waterType,
    })),
  };
}

export async function getMyRequests(userId: string) {
  const customer = await requireCustomer(userId);
  const requests = await requestRepo.findCustomerRequests(customer.id);
  return Promise.all(requests.map((request) => attachQueueEstimate(request, userId)));
}

async function refreshQueuedRequests(supplierId: string) {
  if (!isServiceOpen()) return;
  const supplierFleet = await requestRepo.findEligibleTankersForSupplier(supplierId);
  if (!supplierFleet.length) return;
  const supplierPairs = [...new Map(supplierFleet.map((tanker) => [
    `${tanker.capacityId}:${tanker.waterTypeId}`,
    { capacityId: tanker.capacityId, waterTypeId: tanker.waterTypeId },
  ])).values()];
  const requests = await requestRepo.findRequestsForSupplierDispatch(
    supplierId,
    supplierPairs,
    Number(supplierFleet[0].supplier.latitude),
    Number(supplierFleet[0].supplier.longitude)
  );
  if (!requests.length) return;
  const groupedTankers = new Map<string, EligibleTanker[]>();
  for (const tanker of supplierFleet) {
    const key = `${tanker.capacityId}:${tanker.waterTypeId}`;
    groupedTankers.set(key, [...(groupedTankers.get(key) ?? []), tanker]);
  }
  for (const request of requests) {
    const tankers = groupedTankers.get(`${request.capacityId}:${request.waterTypeId}`) ?? [];
    const match = selectOffers({
      latitude: request.deliveryLatitudeSnapshot,
      longitude: request.deliveryLongitudeSnapshot,
    }, tankers)[0];
    if (!match) continue;
    await requestRepo.createOffersWithNotifications(
      [{ requestId: request.id, supplierId: match.supplierId, tankerId: match.tankerId, distanceKm: match.distanceKm }],
      [{
        userId: match.supplierUserId,
        title: "New tanker request nearby",
        message: `A customer needs ${request.capacity.label} ${request.waterType.name}. Open supplier requests to respond.`,
        type: "TANKER_REQUEST_NEW",
        dedupeKey: `request:${request.id}:tanker:${match.tankerId}:offer`,
      }]
    );
    return;
  }
}

export async function getRequestById(userId: string, id: string) {
  const customer = await requireCustomer(userId);
  let request = await requestRepo.findRequestById(id);
  if (!request || request.customerId !== customer.id) throw AppError.notFound("Tanker request not found.");
  request = await requestRepo.findRequestById(id);
  if (!request) throw AppError.notFound("Tanker request not found.");
  return attachQueueEstimate(request, userId);
}

function localParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SERVICE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)])) as Record<string, number>;
}

function nextOpening(date: Date) {
  const local = localParts(date);
  const todayLocalAsUtc = Date.UTC(local.year, local.month - 1, local.day, 0, 0, 0);
  const needsTomorrow = local.hour >= SERVICE_OPEN_HOUR;
  const targetLocalAsUtc = todayLocalAsUtc + (needsTomorrow ? 24 : 0) * 60 * 60 * 1000 + SERVICE_OPEN_HOUR * 60 * 60 * 1000;
  const offsetParts = localParts(new Date(targetLocalAsUtc));
  const representedAsUtc = Date.UTC(offsetParts.year, offsetParts.month - 1, offsetParts.day, offsetParts.hour, offsetParts.minute, offsetParts.second);
  const offset = representedAsUtc - targetLocalAsUtc;
  return new Date(targetLocalAsUtc - offset).toISOString();
}

async function attachQueueEstimate<T extends {
  id: string; status: string; capacityId: string; waterTypeId: string; createdAt: Date;
  deliveryLatitudeSnapshot: unknown; deliveryLongitudeSnapshot: unknown;
}>(request: T, userId: string) {
  const { lastNotifiedEtaMinutes: _lastEta, lastNotifiedAvailabilityReason: _lastReason, ...publicRequest } = request as T & {
    lastNotifiedEtaMinutes?: number | null;
    lastNotifiedAvailabilityReason?: string | null;
  };
  if (request.status !== "SEARCHING") return { ...publicRequest, queuePosition: null, estimatedQueueWaitMinutes: null, estimatedDeliveryWindow: null, availabilityReason: null, nextOpeningAt: null };
  const now = new Date();
  const closed = !isServiceOpen(now);
  const [fleet, queued] = await Promise.all([
    requestRepo.findAvailabilityFleet(request.capacityId, request.waterTypeId),
    requestRepo.findQueuedRequestsForCapacity(request.capacityId, request.waterTypeId),
  ]);
  const tankers = fleet.map((tanker) => {
    const active = tanker.orders.filter((order) => order.status !== "PENDING");
    const activeOrder = active[0];
    return {
      tankerId: tanker.id, latitude: tanker.supplier.latitude, longitude: tanker.supplier.longitude,
      activeOrderCount: active.length,
      activeStartedAt: activeOrder ? activeOrder.statusHistory[0]?.createdAt ?? (activeOrder.requestId ? activeOrder.createdAt : null) : null,
    };
  });
  const earlier = queued.filter((item) => item.id !== request.id &&
    (item.createdAt < request.createdAt || (item.createdAt.getTime() === request.createdAt.getTime() && item.id < request.id)));
  const earlierRequests: QueuedDelivery[] = [
    ...earlier.map((item) => ({ id: item.id, createdAt: item.createdAt, latitude: item.deliveryLatitudeSnapshot, longitude: item.deliveryLongitudeSnapshot })),
    ...fleet.flatMap((tanker) => tanker.orders
      .filter((order) => order.status === "PENDING" &&
        (order.createdAt < request.createdAt || (order.createdAt.getTime() === request.createdAt.getTime() && order.id < request.id)))
      .map((order) => ({
        id: order.id, tankerId: tanker.id, createdAt: order.createdAt,
        latitude: order.deliveryLatitudeSnapshot, longitude: order.deliveryLongitudeSnapshot,
      }))),
  ];
  const schedule = estimateCapacitySlots({
    tankers,
    earlierRequests,
    latitude: request.deliveryLatitudeSnapshot, longitude: request.deliveryLongitudeSnapshot, quantity: 1, now,
  });
  let availabilityReason: string | null = null;
  let nextOpeningAt: string | null = null;
  if (closed) {
    availabilityReason = "Service is currently closed. Your request will remain queued for the next operating window.";
    nextOpeningAt = nextOpening(now);
  } else if (!schedule.slots) {
    availabilityReason = schedule.reason ?? "Availability is unknown.";
  }

  const queuePosition = schedule.slots ? earlierRequests.length + 1 : null;
  const queueWaitMinutes = schedule.slots?.[0].waitMinutes ?? null;
  const slot = schedule.slots?.[0];
  const minWaitMinutes = slot ? Math.max(0, Math.round((new Date(slot.earliest).getTime() - now.getTime()) / 60000)) : null;
  const maxWaitMinutes = slot ? Math.max(0, Math.round((new Date(slot.latest).getTime() - now.getTime()) / 60000)) : null;

  const deliveryWindow = slot ? {
    earliest: slot.earliest,
    latest: slot.latest,
    minWaitMinutes,
    maxWaitMinutes,
    isNextDay: slot.isNextDay ?? false,
    calculatedAt: now.toISOString(),
    isStale: false,
    basis: slot.isNextDay
      ? "provisional 90-minute operational cycle for next operating window; not a guaranteed arrival promise"
      : "provisional 90-minute operational cycle; not a guaranteed arrival promise",
  } : null;

  await requestRepo.notifyMeaningfulQueueChange(request.id, userId, queueWaitMinutes, availabilityReason);
  return { ...publicRequest, queuePosition, estimatedQueueWaitMinutes: queueWaitMinutes, estimatedDeliveryWindow: deliveryWindow, availabilityReason, nextOpeningAt };
}

export async function cancelRequest(userId: string, id: string) {
  const customer = await requireCustomer(userId);
  const request = await requestRepo.findRequestById(id);
  if (!request || request.customerId !== customer.id) throw AppError.notFound("Tanker request not found.");

  const cancelled = await requestRepo.cancelRequest(id, customer.id);
  if (!cancelled) {
    // Re-read so the message reflects what actually happened first.
    const current = await requestRepo.findRequestById(id);
    if (current?.status === "ACCEPTED") {
      throw AppError.conflict("A supplier has already accepted this request. Cancel the order instead.");
    }
    throw AppError.conflict("This request is no longer searching and cannot be cancelled.");
  }
  return requestRepo.findRequestById(id);
}

export async function getIncomingOffers(userId: string) {
  const supplier = await prisma.supplierProfile.findUnique({ where: { userId }, include: { user: { select: { status: true } } } });
  if (!supplier) throw AppError.notFound("Supplier profile not found.");
  if (supplier.verificationStatus !== "APPROVED" || supplier.user.status !== "ACTIVE" || !supplier.isAvailable) return [];
  // Most polls happen while the supplier already has an unanswered offer.
  // Serve that read directly instead of repeatedly opening expiry/dispatch
  // write transactions on every tab and every 10-second poll.
  let offers = await requestRepo.findIncomingOffers(supplier.id);
  if (!offers.length) {
    await requestRepo.expireSupplierOffers(supplier.id);
    await refreshQueuedRequests(supplier.id);
    offers = await requestRepo.findIncomingOffers(supplier.id);
  }
  const decisions = offers.length ? [] : await requestRepo.findSupplierRequestDecisions(supplier.id);
  const decidedRequestIds = new Set(decisions.map((decision) => decision.requestId));
  const eligible = offers.filter((offer) => !decidedRequestIds.has(offer.requestId));
  // Offer rows can exist for multiple tankers owned by one supplier. Show
  // one oldest request with its nearest currently eligible tanker.
  const firstRequestId = eligible[0]?.requestId;
  if (!firstRequestId) return [];
  const firstOffer = eligible.find((offer) => offer.requestId === firstRequestId);
  if (!firstOffer) return [];
  const now = new Date();
  if (firstOffer.responseExpiresAt.getTime() > now.getTime() + 365 * 24 * 60 * 60_000) {
    const responseExpiresAt = await requestRepo.startSupplierOfferResponseWindow(supplier.id, firstRequestId, now);
    return [{ ...firstOffer, responseExpiresAt }];
  }
  return [firstOffer];
}

export async function acceptOffer(userId: string, offerId: string) {
  let orderId: string;
  try {
    orderId = await requestRepo.acceptOfferAndCreateOrder(offerId, userId, generateOrderNumber());
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (code === "OFFER_NOT_FOUND" || code === "OFFER_NOT_OWNED") throw AppError.notFound("Tanker request offer not found.");
    if (code === "OFFER_NOT_PENDING") throw AppError.conflict("This request has already been answered.");
    if (code === "REQUEST_NOT_SEARCHING" || code === "REQUEST_EXPIRED") {
      throw AppError.conflict("This tanker request is no longer accepting responses.");
    }
    if (code === "TANKER_NOT_AVAILABLE") throw AppError.conflict("This tanker is no longer available.");
    if (code === "TANKER_BUSY") {
      throw AppError.conflict("This tanker is already on another delivery. Complete it before accepting new requests.");
    }
    if (code === "SUPPLIER_BUSY") {
      throw AppError.conflict("Complete your current delivery before accepting another request.");
    }
    if (code.includes("orders_one_active_delivery_per_supplier")) {
      throw AppError.conflict("Complete your current delivery before accepting another request.");
    }
    if (code === "OFFER_EXPIRED") {
      throw AppError.conflict("This offer has expired. Your next eligible request is now available.");
    }
    if (code.includes("orders_one_active_delivery_per_tanker")) {
      throw AppError.conflict("This tanker is already handling another delivery. Complete it before accepting new requests.");
    }
    if (code === "SUPPLIER_INACTIVE") throw AppError.conflict("Go active before accepting new requests.");
    if (code === "PRICING_NOT_CONFIGURED") throw AppError.conflict("This older request has no agreed admin price. Ask the customer to submit a new request.");
    if (code === "EARLIER_REQUEST_QUEUED") throw AppError.conflict("An earlier eligible request must be served first.");
    if (code === "SERVICE_CLOSED") throw AppError.conflict("Service is currently closed. This request will remain queued for the next operating window.");
    if (code === "SUPPLIER_LOCATION_INVALID") throw AppError.conflict("The supplier service location is no longer eligible for this request.");
    throw err;
  }
  return orderRepo.findOrderById(orderId);
}

export async function rejectOffer(userId: string, offerId: string) {
  try {
    await requestRepo.rejectOffer(offerId, userId);
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (code === "OFFER_NOT_FOUND" || code === "OFFER_NOT_OWNED") throw AppError.notFound("Tanker request offer not found.");
    if (code === "OFFER_NOT_PENDING") throw AppError.conflict("This request has already been answered.");
    throw err;
  }
  return { message: "Request rejected." };
}

