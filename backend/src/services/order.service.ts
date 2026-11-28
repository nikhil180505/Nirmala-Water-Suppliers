import { OrderStatus, Prisma } from "@prisma/client";
import { AppError } from "../utils/AppError";
import { logger } from "../utils/logger";
import { generateOrderNumber } from "../utils/orderNumber";
import { distanceKm, isValidCoordinate, isWithinRadiusKm } from "../utils/geo";
import { COMPLETION_RADIUS_KM, SEARCH_RADIUS_KM, TANKER_CYCLE_MINUTES, adjustForServiceHours } from "../config/business";
import { buildPaginationMeta } from "../utils/pagination";
import * as orderRepo from "../repositories/order.repository";
import * as tankerRepo from "../repositories/tanker.repository";
import * as addressRepo from "../repositories/address.repository";
import * as customerRepo from "../repositories/customer.repository";
import * as supplierRepo from "../repositories/supplier.repository";
import * as pricingService from "./tankerPricing.service";
import * as reviewRepo from "../repositories/review.repository";

export function sanitizeOrderForSupplier<T extends Record<string, any>>(order: T): T {
  return order;
}

export function sanitizeOrderForCustomer<T extends Record<string, any>>(order: T): T {
  return order;
}

const MAX_ORDER_NUMBER_RETRIES = 3;

// Single source of truth for every valid order-status transition (spec
// section 11: "do not allow random status changes"). Every function below
// that changes an order's status — accept, reject, dispatch, arrived,
// deliver, complete, cancel — goes through this same check, so the rule is
// enforced in exactly one place rather than re-implemented per action.
const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["ACCEPTED", "REJECTED", "CANCELLED"],
  ACCEPTED: ["DISPATCHED", "CANCELLED"],
  DISPATCHED: ["ARRIVED"], // tanker is en route — customer can no longer cancel
  ARRIVED: ["DELIVERING"],
  DELIVERING: ["COMPLETED"],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
};

function assertValidTransition(current: OrderStatus, next: OrderStatus) {
  const allowed = ORDER_TRANSITIONS[current] ?? [];
  if (!allowed.includes(next)) {
    throw AppError.conflict(`Cannot change order status from ${current} to ${next}.`);
  }
}

// The repository's status writes are compare-and-set on the status the
// service read, and resolve to null if another request changed the order
// in between. Surface that as a 409 so the client refreshes.
async function guardConcurrentChange<T>(write: Promise<T | null>): Promise<T> {
  const result = await write;
  if (result === null) {
    throw AppError.conflict("This order was updated by someone else. Please refresh and try again.");
  }
  return result;
}

// NOTE on deliveryCharge: your spec's order summary (section 10) shows it
// as a separate line item, but no pricing rule was given for computing it
// (e.g. distance-based), and distance/location matching is explicitly
// deferred to Phase 2 (section 8/13). For MVP this is hard-set to 0 —
// delivery is effectively included in the tanker price — so the field
// exists and is stored/displayed correctly, ready to be replaced with a
// real formula once tanker service-area/location data exists.

export async function createOrder(
  userId: string,
  input: {
    tankerId: string;
    addressId: string;
    scheduledDeliveryAt?: Date;
    customerNote?: string;
  }
) {
  const customer = await customerRepo.findCustomerByUserId(userId);
  if (!customer) {
    throw AppError.notFound("Customer profile not found.");
  }

  const address = await addressRepo.findAddressById(input.addressId);
  if (!address || address.customerId !== customer.id) {
    throw AppError.notFound("Delivery address not found.");
  }
  if (!isValidCoordinate(address.latitude, address.longitude)) {
    throw AppError.badRequest("This delivery address has no valid map location. Update the pin before booking.");
  }

  const tanker = await tankerRepo.findTankerById(input.tankerId);
  // Booking eligibility mirrors the browse-visibility rule from Step 8:
  // the tanker must be ACTIVE and its supplier still approved. A stale
  // tanker id (bookmarked, or from an old page load) can't be booked once
  // either condition stops holding.
  if (!tanker || tanker.status !== "ACTIVE" || tanker.supplier.verificationStatus !== "APPROVED") {
    throw AppError.badRequest("This tanker is not currently available for booking.");
  }

  const quote = await pricingService.getQuoteForPair(tanker.capacityId, tanker.waterTypeId);
  const tankerPriceSnapshot = quote.tankerPrice;
  const deliveryCharge = quote.deliveryCharge;
  const totalAmount = tankerPriceSnapshot + deliveryCharge;

  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ORDER_NUMBER_RETRIES; attempt++) {
    try {
      return await orderRepo.createOrderWithPayment(
        {
          orderNumber: generateOrderNumber(),
          customerId: customer.id,
          supplierId: tanker.supplierId,
          tankerId: tanker.id,
          addressId: address.id,
          deliveryAddressSnapshot: address.formattedAddress,
          deliveryLandmarkSnapshot: address.landmark,
          deliveryLatitudeSnapshot: Number(address.latitude),
          deliveryLongitudeSnapshot: Number(address.longitude),
          deliveryLocationAccuracyMetersSnapshot: address.locationAccuracyMeters == null
            ? undefined
            : Number(address.locationAccuracyMeters),
          deliveryLocationCapturedAtSnapshot: address.locationCapturedAt ?? undefined,
          customerNote: input.customerNote?.trim() || undefined,
          tankerPriceSnapshot,
          deliveryCharge,
          totalAmount,
          pricingRuleIdSnapshot: quote.pricingRuleId,
          pricingCapacityLabelSnapshot: quote.capacityLabel,
          pricingWaterTypeNameSnapshot: quote.waterTypeName,
          scheduledDeliveryAt: input.scheduledDeliveryAt,
          premiumPaymentTermDaysSnapshot: customer.premiumPaymentTermDays ?? undefined,
        },
        userId
      );
    } catch (err) {
      // Order numbers are high-entropy (Step 9 note), so a collision here
      // is vanishingly unlikely — but if it happens, regenerate and retry
      // rather than fail the customer's booking outright.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        lastError = err;
        logger.warn(`Order number collision on attempt ${attempt + 1}, retrying.`);
        continue;
      }
      if (err instanceof Error && err.message === "TANKER_BUSY") throw AppError.conflict("This tanker is already committed to another delivery.");
      if (err instanceof Error && err.message === "TANKER_NOT_AVAILABLE") throw AppError.conflict("This tanker is no longer available for booking.");
      if (err instanceof Error && err.message === "PRICE_CHANGED") throw AppError.conflict("The admin price changed. Refresh the booking summary before confirming.");
      if (err instanceof Error && err.message === "DELIVERY_CAPACITY_EXHAUSTED") throw AppError.conflict("Our tankers are currently fully booked for the available delivery window. Please try again tomorrow.");
      if (err instanceof Error && err.message === "PREMIUM_BOOKINGS_SUSPENDED") throw AppError.forbidden("Premium bookings are temporarily paused for this account. Please contact Nirmala Water Supplier.");
      if (err instanceof Error && err.message === "PREMIUM_CREDIT_LIMIT_EXCEEDED") throw AppError.conflict("This booking exceeds your available premium credit. Please clear an outstanding balance or contact Nirmala Water Supplier.");
      throw err;
    }
  }

  logger.error("Exhausted order number retries:", lastError);
  throw AppError.badRequest("Could not create the order right now. Please try again.");
}

export async function getMyOrders(
  userId: string,
  params: { page: number; limit: number; skip: number; take: number }
) {
  const customer = await customerRepo.findCustomerByUserId(userId);
  if (!customer) {
    throw AppError.notFound("Customer profile not found.");
  }

  const { items, totalCount } = await orderRepo.findOrdersByCustomer(
    customer.id,
    params.skip,
    params.take
  );

  const sanitizedItems = items.map(sanitizeOrderForCustomer);
  return { items: await Promise.all(sanitizedItems.map(addQueueEstimate)), meta: buildPaginationMeta(params.page, params.limit, totalCount) };
}

interface QueueEstimate {
  position: number;
  estimatedTankerAvailabilityMinutes: number | null;
  estimatedArrivalAt: string | null;
  etaAvailable: boolean;
  message: string;
  estimatedDeliveryWindow: {
    earliest: string;
    latest: string;
    minWaitMinutes: number;
    maxWaitMinutes: number;
    isNextDay: boolean;
    calculatedAt: string;
    basis: string;
  } | null;
}

async function addQueueEstimate<T extends { id: string; tankerId: string; createdAt: Date; status: OrderStatus }>(
  order: T
): Promise<T & { queueEstimate?: QueueEstimate }> {
  if (order.status !== "PENDING") return order;
  const [pendingOrders, activeOrder] = await Promise.all([
    orderRepo.findPendingOrdersForTanker(order.tankerId),
    orderRepo.findActiveOrderForTanker(order.tankerId),
  ]);
  const orderedPending = Array.isArray(pendingOrders) ? pendingOrders : [];
  const detailedOrder = order as T & {
    deliveryLatitudeSnapshot?: number | string;
    deliveryLongitudeSnapshot?: number | string;
    tanker?: {
      status?: string;
      capacity?: { isActive?: boolean };
      waterType?: { isActive?: boolean };
      supplier?: {
        verificationStatus?: string;
        isAvailable?: boolean;
        latitude?: number | string | null;
        longitude?: number | string | null;
        user?: { status?: string };
      };
    };
  };
  const supplier = detailedOrder.tanker?.supplier;
  const supplierHasCoordinates = isValidCoordinate(supplier?.latitude, supplier?.longitude);
  const earlierPendingCount = orderedPending.filter((pending) =>
    (pending.createdAt < order.createdAt || (pending.createdAt.getTime() === order.createdAt.getTime() && pending.id < order.id)) &&
    supplierHasCoordinates &&
    isValidCoordinate(pending.deliveryLatitudeSnapshot, pending.deliveryLongitudeSnapshot) &&
    isWithinRadiusKm(
      distanceKm(Number(supplier?.latitude), Number(supplier?.longitude), Number(pending.deliveryLatitudeSnapshot), Number(pending.deliveryLongitudeSnapshot)),
      SEARCH_RADIUS_KM
    )
  ).length;
  const hasEligibleFleet = detailedOrder.tanker?.status === "ACTIVE" &&
    detailedOrder.tanker.capacity?.isActive !== false &&
    detailedOrder.tanker.waterType?.isActive !== false &&
    supplier?.verificationStatus === "APPROVED" && supplier.isAvailable === true && supplier.user?.status === "ACTIVE" &&
    isValidCoordinate(supplier.latitude, supplier.longitude) &&
    isValidCoordinate(detailedOrder.deliveryLatitudeSnapshot, detailedOrder.deliveryLongitudeSnapshot) &&
    isWithinRadiusKm(
      distanceKm(
        Number(supplier.latitude), Number(supplier.longitude),
        Number(detailedOrder.deliveryLatitudeSnapshot), Number(detailedOrder.deliveryLongitudeSnapshot)
      ),
      SEARCH_RADIUS_KM
    );
  const now = Date.now();
  const activeStartedAt = activeOrder?.statusHistory.find((entry) => entry.toStatus === "ACCEPTED")?.createdAt ?? activeOrder?.createdAt;
  const activeRemainingMinutes = activeStartedAt
    ? Math.max(0, Math.ceil((new Date(activeStartedAt).getTime() + TANKER_CYCLE_MINUTES * 60_000 - now) / 60_000))
    : 0;

  const totalWaitMinutes = hasEligibleFleet
    ? activeRemainingMinutes + earlierPendingCount * TANKER_CYCLE_MINUTES
    : null;

  let estimatedDeliveryWindow: QueueEstimate["estimatedDeliveryWindow"] = null;
  if (hasEligibleFleet && totalWaitMinutes !== null) {
    const rawStartMs = now + totalWaitMinutes * 60_000;
    const { adjustedTimeMs: startMs, isNextDay } = adjustForServiceHours(rawStartMs);
    const toleranceMs = Math.round(TANKER_CYCLE_MINUTES * 0.25) * 60_000;
    const earliest = new Date(Math.max(now, startMs - toleranceMs)).toISOString();
    const latest = new Date(startMs + toleranceMs).toISOString();
    const minWaitMinutes = Math.max(0, Math.round((startMs - toleranceMs - now) / 60000));
    const maxWaitMinutes = Math.max(0, Math.round((startMs + toleranceMs - now) / 60000));

    estimatedDeliveryWindow = {
      earliest,
      latest,
      minWaitMinutes,
      maxWaitMinutes,
      isNextDay,
      calculatedAt: new Date(now).toISOString(),
      basis: isNextDay
        ? "provisional 90-minute operational cycle for next operating window; not a guaranteed arrival promise"
        : "provisional 90-minute operational cycle; not a guaranteed arrival promise",
    };
  }

  return {
    ...order,
    queueEstimate: {
      position: earlierPendingCount + 1,
      estimatedTankerAvailabilityMinutes: totalWaitMinutes,
      estimatedArrivalAt: estimatedDeliveryWindow ? estimatedDeliveryWindow.earliest : null,
      etaAvailable: Boolean(estimatedDeliveryWindow),
      message: hasEligibleFleet
        ? "Estimated delivery window calculated from operational capacity; not a guaranteed arrival promise."
        : "No eligible tanker is currently available for this delivery area; the supplier must review the request.",
      estimatedDeliveryWindow,
    },
  };
}

// Role-aware, like getTankerById in Step 6/8: each role sees only orders
// they're entitled to.
export async function getOrderById(
  orderId: string,
  requester: { userId: string; role: "CUSTOMER" | "SUPPLIER" | "ADMIN" }
) {
  const order = await orderRepo.findOrderById(orderId);
  if (!order) {
    throw AppError.notFound("Order not found.");
  }

  if (requester.role === "ADMIN") {
    return order;
  }

  if (requester.role === "CUSTOMER") {
    const customer = await customerRepo.findCustomerByUserId(requester.userId);
    if (customer && order.customerId === customer.id) {
      const [rating, recentReviews] = await Promise.all([
        reviewRepo.getSupplierRatingSummary(order.supplierId),
        reviewRepo.findReviewsBySupplier(order.supplierId, 0, 5),
      ]);
      return {
        ...order,
        ...(order.status === "PENDING" ? { queueEstimate: (await addQueueEstimate(order)).queueEstimate } : {}),
        tanker: {
          ...order.tanker,
          supplier: {
            ...order.tanker.supplier,
            rating: { average: Number(rating.averageRating), count: rating.totalReviews },
            reviews: recentReviews.items.map(({ rating: score, comment, createdAt }) => ({ rating: score, comment, createdAt })),
          },
        },
      };
    }
  }

  // SUPPLIER visibility: the supplier a given order is assigned to (built
  // now, in Step 10 — previously this branch didn't exist and suppliers
  // always got 404 here).
  if (requester.role === "SUPPLIER") {
    const supplier = await supplierRepo.findSupplierByUserId(requester.userId);
    if (supplier && order.supplierId === supplier.id) {
      return sanitizeOrderForSupplier(order);
    }
  }

  throw AppError.notFound("Order not found.");
}

// Shared ownership check for every supplier-side order action below —
// same 404-for-not-mine pattern used throughout the app.
async function assertOrderBelongsToSupplier(userId: string, orderId: string) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }

  const order = await orderRepo.findOrderById(orderId);
  if (!order || order.supplierId !== supplier.id) {
    throw AppError.notFound("Order not found.");
  }

  return order;
}

export async function getSupplierOrders(
  userId: string,
  params: { status?: OrderStatus; page: number; limit: number; skip: number; take: number }
) {
  const supplier = await supplierRepo.findSupplierByUserId(userId);
  if (!supplier) {
    throw AppError.notFound("Supplier profile not found.");
  }

  const { items, totalCount } = await orderRepo.findOrdersBySupplier(supplier.id, {
    status: params.status,
    skip: params.skip,
    take: params.take,
  });

  return { items: items.map(sanitizeOrderForSupplier), meta: buildPaginationMeta(params.page, params.limit, totalCount) };
}

export async function acceptOrder(userId: string, orderId: string) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  assertValidTransition(order.status, "ACCEPTED");
  const supplier = order.tanker.supplier;
  const supplierCoordinatesValid = isValidCoordinate(supplier.latitude, supplier.longitude);
  const deliveryCoordinatesValid = isValidCoordinate(order.deliveryLatitudeSnapshot, order.deliveryLongitudeSnapshot);
  if (
    order.tanker.status !== "ACTIVE" ||
    !order.tanker.capacity.isActive ||
    !order.tanker.waterType.isActive ||
    supplier.verificationStatus !== "APPROVED" ||
    !supplier.isAvailable ||
    supplier.user.status !== "ACTIVE" ||
    !supplierCoordinatesValid ||
    !deliveryCoordinatesValid ||
    !isWithinRadiusKm(
      distanceKm(Number(supplier.latitude), Number(supplier.longitude), Number(order.deliveryLatitudeSnapshot), Number(order.deliveryLongitudeSnapshot)),
      SEARCH_RADIUS_KM
    )
  ) {
    throw AppError.conflict("This tanker is no longer eligible for the customer's delivery area.");
  }
  try {
    const updated = await guardConcurrentChange(orderRepo.acceptOrderForTanker(orderId, order.tankerId, userId));
    return sanitizeOrderForSupplier(updated);
  } catch (error) {
    if (error instanceof Error && error.message === "SUPPLIER_BUSY") {
      throw AppError.conflict("Complete your current delivery before accepting another order.");
    }
    if (error instanceof Error && error.message.includes("orders_one_active_delivery_per_supplier")) {
      throw AppError.conflict("Complete your current delivery before accepting another order.");
    }
    if (error instanceof Error && error.message === "TANKER_BUSY") {
      throw AppError.conflict("This tanker is already on another delivery. Complete it before accepting new orders.");
    }
    if (error instanceof Error && error.message.includes("orders_one_active_delivery_per_tanker")) {
      throw AppError.conflict("This tanker is already handling another delivery. Complete it before accepting new orders.");
    }
    throw error;
  }
}

export async function rejectOrder(userId: string, orderId: string, reason?: string) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  assertValidTransition(order.status, "REJECTED");

  const updated = await guardConcurrentChange(orderRepo.updateOrderStatus(orderId, {
    status: "REJECTED",
    fromStatus: order.status,
    changedByUserId: userId,
    note: reason,
    cancellationReason: reason,
  }));
  return sanitizeOrderForSupplier(updated);
}

export async function dispatchOrder(userId: string, orderId: string) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  assertValidTransition(order.status, "DISPATCHED");

  const updated = await guardConcurrentChange(orderRepo.updateOrderStatus(orderId, {
    status: "DISPATCHED",
    fromStatus: order.status,
    changedByUserId: userId,
  }));
  return sanitizeOrderForSupplier(updated);
}

export async function markOrderArrived(userId: string, orderId: string) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  assertValidTransition(order.status, "ARRIVED");

  const updated = await guardConcurrentChange(orderRepo.updateOrderStatus(orderId, {
    status: "ARRIVED",
    fromStatus: order.status,
    changedByUserId: userId,
  }));
  return sanitizeOrderForSupplier(updated);
}

export async function startDelivering(userId: string, orderId: string) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  assertValidTransition(order.status, "DELIVERING");

  const updated = await guardConcurrentChange(orderRepo.updateOrderStatus(orderId, {
    status: "DELIVERING",
    fromStatus: order.status,
    changedByUserId: userId,
  }));
  return sanitizeOrderForSupplier(updated);
}

export async function completeOrder(
  userId: string,
  orderId: string,
  currentLocation: { latitude: number; longitude: number }
) {
  // Never trust the client for distance: the supplier sends raw
  // coordinates, and the proximity check happens here.
  if (!currentLocation || !isValidCoordinate(currentLocation.latitude, currentLocation.longitude)) {
    throw AppError.badRequest("Your current location is required to complete the delivery.");
  }

  const order = await assertOrderBelongsToSupplier(userId, orderId);
  assertValidTransition(order.status, "COMPLETED");

  if (!isValidCoordinate(order.deliveryLatitudeSnapshot, order.deliveryLongitudeSnapshot)) {
    throw AppError.conflict("The delivery address has no valid location, so completion cannot be verified.");
  }

  const distance = distanceKm(
    Number(currentLocation.latitude),
    Number(currentLocation.longitude),
    Number(order.deliveryLatitudeSnapshot),
    Number(order.deliveryLongitudeSnapshot)
  );

  if (distance > COMPLETION_RADIUS_KM) {
    throw AppError.conflict(
      `You are about ${Math.round(distance * 1000)} m from the delivery location. Move within ${Math.round(
        COMPLETION_RADIUS_KM * 1000
      )} m of the customer and try again.`
    );
  }

  // Delivery completion and payment confirmation are intentionally separate.
  // The supplier confirms receipt of cash/online transfer independently.
  const completionData: Prisma.OrderUncheckedUpdateManyInput = {};
  if (order.premiumPaymentTermDaysSnapshot) {
    completionData.paymentDueAt = new Date(Date.now() + order.premiumPaymentTermDaysSnapshot * 24 * 60 * 60 * 1000);
  }
  const completionWrite = Object.keys(completionData).length
    ? orderRepo.markOrderCompleted(orderId, order.status, userId, undefined, completionData)
    : orderRepo.markOrderCompleted(orderId, order.status, userId);
  const updated = await guardConcurrentChange(completionWrite);
  return sanitizeOrderForSupplier(updated);
}

// Payment method can be changed by the customer while the payment is still
// PENDING and the order hasn't been cancelled/rejected.
export async function updatePaymentMethod(
  userId: string,
  orderId: string,
  method: "COD" | "ONLINE"
) {
  const order = await assertOrderBelongsToCustomer(userId, orderId);
  if (["CANCELLED", "REJECTED"].includes(order.status)) {
    throw AppError.conflict("Payment method can no longer be changed for this order.");
  }
  if (!order.payment) {
    throw AppError.conflict("This order has no payment record.");
  }
  const changed = await orderRepo.updatePaymentMethod(orderId, method);
  if (changed === 0) {
    throw AppError.conflict("This order has already been paid, so the payment method can't be changed.");
  }
  return orderRepo.findOrderById(orderId);
}

// Statuses in which the supplier is physically with the customer (or has
// finished) and can therefore have received the payment.
const PAYMENT_CONFIRMABLE_STATUSES: OrderStatus[] = ["ARRIVED", "DELIVERING", "COMPLETED"];

// Interim workflow (no payment gateway yet): the supplier assigned to the
// order confirms they received the money — cash in hand, or an online
// transfer they can see in their own account. Customers have no endpoint
// that can mark a payment paid.
export async function markPaymentReceived(userId: string, orderId: string) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  if (!PAYMENT_CONFIRMABLE_STATUSES.includes(order.status)) {
    throw AppError.conflict("Payment can be confirmed once you have arrived at the customer.");
  }
  if (order.premiumPaymentTermDaysSnapshot && order.status !== "COMPLETED") {
    throw AppError.conflict("Premium customer payment can be confirmed after delivery is completed.");
  }
  if (!order.payment) {
    throw AppError.conflict("This order has no payment record.");
  }
  if (order.payment.status === "COMPLETED") {
    // Idempotent for double-clicks: already paid, nothing to change.
    return order;
  }
  if (order.payment.status !== "PENDING") {
    throw AppError.conflict("This payment can't be marked as received.");
  }
  await orderRepo.markPaymentReceived(orderId, userId);
  return orderRepo.findOrderById(orderId);
}

// Same 404-for-not-mine ownership pattern as assertOrderBelongsToSupplier,
// but for the customer side (needed for cancellation).
async function assertOrderBelongsToCustomer(userId: string, orderId: string) {
  const customer = await customerRepo.findCustomerByUserId(userId);
  if (!customer) {
    throw AppError.notFound("Customer profile not found.");
  }

  const order = await orderRepo.findOrderById(orderId);
  if (!order || order.customerId !== customer.id) {
    throw AppError.notFound("Order not found.");
  }

  return order;
}

// Cancellation rule (spec section 3: "Cancel order according to rules"):
// a customer can only cancel while the order is PENDING or ACCEPTED — the
// state machine table above only allows a CANCELLED transition from those
// two states, so once a tanker is DISPATCHED the customer can no longer
// cancel (enforced the same way as every other transition, not a special
// case here).
export async function cancelOrder(userId: string, orderId: string, reason?: string) {
  const order = await assertOrderBelongsToCustomer(userId, orderId);
  assertValidTransition(order.status, "CANCELLED");

  return guardConcurrentChange(orderRepo.updateOrderStatus(orderId, {
    status: "CANCELLED",
    fromStatus: order.status,
    changedByUserId: userId,
    note: reason,
    cancellationReason: reason,
    cancelledAt: new Date(),
  }));
}

export async function updateSupplierLocationSharing(
  userId: string,
  orderId: string,
  enabled: boolean,
  point?: { latitude: number; longitude: number }
) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  if (enabled && (!point || !isValidCoordinate(point.latitude, point.longitude))) {
    throw AppError.badRequest("A valid current location is required before sharing can start.");
  }
  const updated = await orderRepo.setLocationSharing(orderId, order.supplierId, enabled, point);
  if (!updated) throw AppError.conflict("Live location can only be shared during an active delivery.");
  return { enabled };
}

export async function updateSupplierLiveLocation(userId: string, orderId: string, point: { latitude: number; longitude: number }) {
  const order = await assertOrderBelongsToSupplier(userId, orderId);
  if (!isValidCoordinate(point.latitude, point.longitude)) throw AppError.badRequest("Invalid GPS coordinates.");
  const result = await orderRepo.updateLiveLocation(orderId, order.supplierId, point);
  if (result.count !== 1) throw AppError.conflict("Location sharing is off or the delivery is no longer active.");
  return { updated: true };
}

export async function getOrderLiveLocation(orderId: string, requester: { userId: string; role: "CUSTOMER" | "SUPPLIER" | "ADMIN" }) {
  if (requester.role === "ADMIN") throw AppError.forbidden("Live supplier location is limited to the customer and assigned supplier.");
  const order = await getOrderById(orderId, requester);
  if (!["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"].includes(order.status)) {
    return { enabled: false, latitude: null, longitude: null, updatedAt: null };
  }
  const point = await orderRepo.getLiveLocation(orderId);
  if (!point?.enabled || point.latitude == null || point.longitude == null) {
    return { enabled: false, latitude: null, longitude: null, updatedAt: null };
  }
  return { enabled: true, latitude: Number(point.latitude), longitude: Number(point.longitude), updatedAt: point.updatedAt };
}
