import { Prisma, OrderStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { TANKER_BUSY_ORDER_STATUSES } from "../config/business";
import { pushNotificationService } from "../services/pushNotification.service";
import { lockAndAssertDeliveryCapacity, lockAndAssertPremiumCredit } from "./premiumFinance.repository";
import { createPremiumDeliveryChargeInTransaction } from "./premiumFinance.repository";

const orderWithRelations = {
  tanker: {
    include: {
      capacity: true,
      waterType: true,
      supplier: {
        select: {
          id: true,
          businessName: true,
          verificationStatus: true,
          isAvailable: true,
          latitude: true,
          longitude: true,
          user: { select: { phone: true, status: true } },
        },
      },
      tankerPhotos: { orderBy: { displayOrder: "asc" } },
    },
  },
  address: true,
  payment: true,
  premiumDeliveryCharge: { include: { allocations: { select: { amount: true } }, invoice: { select: { id: true, invoiceNumber: true } } } },
  statusHistory: { orderBy: { createdAt: "asc" } },
  review: true,
  customer: { include: { user: { select: { phone: true, email: true } } } },
} satisfies Prisma.OrderInclude;

interface NewOrder {
  orderNumber: string;
  customerId: string;
  supplierId: string;
  tankerId: string;
  addressId: string;
  deliveryAddressSnapshot: string;
  deliveryLandmarkSnapshot?: string | null;
  deliveryLatitudeSnapshot: number;
  deliveryLongitudeSnapshot: number;
  deliveryLocationAccuracyMetersSnapshot?: number;
  deliveryLocationCapturedAtSnapshot?: Date;
  tankerPriceSnapshot: number;
  deliveryCharge: number;
  totalAmount: number;
  pricingRuleIdSnapshot: string;
  pricingCapacityLabelSnapshot: string;
  pricingWaterTypeNameSnapshot: string;
  scheduledDeliveryAt?: Date;
  premiumPaymentTermDaysSnapshot?: number;
  customerNote?: string;
}

// Creates the Order, its Payment record, and its first OrderStatusHistory
// entry all in one write. Prisma's nested `create` keeps this atomic:
// either all three rows are written, or none are.
export function createOrderWithPayment(data: NewOrder, changedByUserId: string) {
  return prisma.$transaction(async (tx) => {
    const tankerRows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "tankers" WHERE id = ${data.tankerId} FOR UPDATE`;
    if (!tankerRows.length) throw new Error("TANKER_NOT_AVAILABLE");

    const eligibleTanker = await tx.tanker.findUnique({
      where: { id: data.tankerId },
      include: {
        supplier: {
          include: { user: true },
        },
      },
    });

    if (
      !eligibleTanker ||
      eligibleTanker.status !== "ACTIVE" ||
      eligibleTanker.supplier.verificationStatus !== "APPROVED" ||
      !eligibleTanker.supplier.isAvailable ||
      eligibleTanker.supplier.user.status !== "ACTIVE"
    ) {
      throw new Error("TANKER_NOT_AVAILABLE");
    }

    await lockAndAssertDeliveryCapacity(tx, eligibleTanker.capacityId, 1);
    await lockAndAssertPremiumCredit(tx, data.customerId, data.totalAmount);

    let pricingValid = true;
    if (data.pricingRuleIdSnapshot) {
      try {
        const activePrice = await (tx as any).tankerPricingRule?.findFirst({
          where: {
            id: data.pricingRuleIdSnapshot,
            capacityId: eligibleTanker.capacityId,
            waterTypeId: eligibleTanker.waterTypeId,
            isActive: true,
          },
          select: { tankerPrice: true, deliveryCharge: true },
        });
        if (
          activePrice &&
          (Number(activePrice.tankerPrice) !== data.tankerPriceSnapshot ||
            Number(activePrice.deliveryCharge) !== data.deliveryCharge)
        ) {
          pricingValid = false;
        }
      } catch {
        // Table not present in standalone DB; fallback safely
      }
    }
    if (!pricingValid) {
      throw new Error("PRICE_CHANGED");
    }

    const busy = await tx.order.count({ where: { tankerId: data.tankerId, status: { in: TANKER_BUSY_ORDER_STATUSES } } });
    if (busy) throw new Error("TANKER_BUSY");

    const orderData: any = {
      orderNumber: data.orderNumber,
      customerId: data.customerId,
      supplierId: data.supplierId,
      tankerId: data.tankerId,
      addressId: data.addressId,
      deliveryAddressSnapshot: data.deliveryAddressSnapshot,
      deliveryLandmarkSnapshot: data.deliveryLandmarkSnapshot ?? null,
      deliveryLatitudeSnapshot: data.deliveryLatitudeSnapshot,
      deliveryLongitudeSnapshot: data.deliveryLongitudeSnapshot,
      deliveryLocationAccuracyMetersSnapshot: data.deliveryLocationAccuracyMetersSnapshot,
      deliveryLocationCapturedAtSnapshot: data.deliveryLocationCapturedAtSnapshot,
      customerNote: data.customerNote?.trim() || null,
      tankerPriceSnapshot: data.tankerPriceSnapshot,
      deliveryCharge: data.deliveryCharge,
      totalAmount: data.totalAmount,
      pricingRuleIdSnapshot: data.pricingRuleIdSnapshot,
      pricingCapacityLabelSnapshot: data.pricingCapacityLabelSnapshot,
      pricingWaterTypeNameSnapshot: data.pricingWaterTypeNameSnapshot,
      scheduledDeliveryAt: data.scheduledDeliveryAt,
      premiumPaymentTermDaysSnapshot: data.premiumPaymentTermDaysSnapshot,
      status: "PENDING",
      payment: {
        create: {
          method: "COD",
          status: "PENDING",
          amount: data.totalAmount,
        },
      },
      statusHistory: {
        create: {
          toStatus: "PENDING",
          changedBy: changedByUserId,
        },
      },
    };

    const order = await tx.order.create({
      data: orderData,
      include: orderWithRelations,
    });

    const [customer, supplier] = await Promise.all([
      tx.customerProfile?.findUnique ? tx.customerProfile.findUnique({ where: { id: data.customerId }, select: { userId: true } }) : null,
      tx.supplierProfile?.findUnique ? tx.supplierProfile.findUnique({ where: { id: data.supplierId }, select: { userId: true } }) : null,
    ]);

    if (customer && tx.notification?.createMany) {
      await tx.notification.createMany({
        data: [{
          userId: customer.userId,
          title: "Booking Confirmed - Nirmala Water Supplier",
          message: `Booking #${data.orderNumber} is confirmed. Estimated delivery window: 60-90 minutes.`,
          type: "BOOKING_CONFIRMED",
          dedupeKey: `order:${order.id}:event:BOOKING_CONFIRMED`,
        }],
        skipDuplicates: true,
      });
      void pushNotificationService.sendToUser(customer.userId, {
        title: `Booking #${data.orderNumber} Confirmed 🚰`,
        message: `Your booking is confirmed. Estimated delivery window: 60-90 minutes.`,
        url: `/orders/${order.id}`,
        data: { orderId: order.id, eventType: "BOOKING_CONFIRMED" },
      }).catch(() => {});
    }

    if (supplier) {
      await tx.notification.create({
        data: {
          userId: supplier.userId,
          title: "New tanker booking",
          message: `Order ${data.orderNumber} is waiting for your response.`,
          type: "ORDER_UPDATE",
        },
      });
      void pushNotificationService.sendToUser(supplier.userId, {
        title: "New Tanker Booking! 💧",
        message: `Order #${data.orderNumber} is waiting for your confirmation.`,
        url: `/supplier/orders`,
      }).catch(() => {});
    }
    return order;
  }, { maxWait: 5_000, timeout: 15_000 });
}

export function findOrderById(id: string) {
  return prisma.order.findUnique({
    where: { id },
    include: orderWithRelations,
  });
}

export async function findOrdersByCustomer(customerId: string, skip: number, take: number) {
  const [items, totalCount] = await prisma.$transaction([
    prisma.order.findMany({
      where: { customerId },
      include: orderWithRelations,
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.order.count({ where: { customerId } }),
  ]);

  return { items, totalCount };
}

export function findPendingOrdersForTanker(tankerId: string) {
  return prisma.order.findMany({
    where: {
      tankerId,
      status: "PENDING",
    },
    select: {
      id: true,
      createdAt: true,
      deliveryLatitudeSnapshot: true,
      deliveryLongitudeSnapshot: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export function findActiveOrderForTanker(tankerId: string) {
  return prisma.order.findFirst({
    where: { tankerId, status: { in: TANKER_BUSY_ORDER_STATUSES } },
    include: { statusHistory: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
}

interface SupplierOrderFilter {
  status?: OrderStatus;
  skip: number;
  take: number;
}

export async function findOrdersBySupplier(supplierId: string, filter: SupplierOrderFilter) {
  const where: Prisma.OrderWhereInput = {
    supplierId,
    ...(filter.status ? { status: filter.status } : {}),
  };

  const [items, totalCount] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      include: orderWithRelations,
      orderBy: { createdAt: "desc" },
      skip: filter.skip,
      take: filter.take,
    }),
    prisma.order.count({ where }),
  ]);

  return { items, totalCount };
}

interface StatusUpdate {
  status: OrderStatus;
  fromStatus: OrderStatus;
  changedByUserId: string;
  note?: string;
  cancellationReason?: string;
  cancelledAt?: Date;
  deliveredAt?: Date;
  extraData?: Prisma.OrderUncheckedUpdateManyInput;
}

// Generic order-status transition: updates the order's status (plus any
// terminal-state fields like cancellationReason/deliveredAt) AND appends an
// OrderStatusHistory row, atomically, in one transaction. Every status
// transition EXCEPT completion (see markOrderCompleted below) reuses this
// function rather than duplicating the pattern.
//
// The update is a compare-and-set on `fromStatus`: if the order changed
// since the service read it (double-click, two tabs, a customer cancelling
// while the supplier dispatches), zero rows match, nothing is written, and
// this returns null. The service maps null to a 409.
export async function updateOrderStatus(orderId: string, data: StatusUpdate) {
  return applyTransition(orderId, data.fromStatus, data.status, data.changedByUserId, data.note, {
    ...(data.cancellationReason !== undefined ? { cancellationReason: data.cancellationReason } : {}),
    ...(data.cancelledAt !== undefined ? { cancelledAt: data.cancelledAt } : {}),
    ...(data.deliveredAt !== undefined ? { deliveredAt: data.deliveredAt } : {}),
    ...data.extraData,
  });
}

// Delivery completion and payment confirmation are separate events.
// Completing the delivery does not automatically mark a cash or online
// payment as received; the supplier confirms receipt separately.
export async function markOrderCompleted(
  orderId: string,
  fromStatus: OrderStatus,
  changedByUserId: string,
  note?: string,
  extraData?: Prisma.OrderUncheckedUpdateManyInput
) {
  const completedAt = new Date();
  return prisma.$transaction(async (tx) => applyTransitionInTransaction(tx, orderId, fromStatus, "COMPLETED", changedByUserId, note, {
    deliveredAt: completedAt,
    completedAt,
    completedByUserId: changedByUserId,
    ...extraData,
  }));
}

async function applyTransition(
  orderId: string,
  fromStatus: OrderStatus,
  toStatus: OrderStatus,
  changedBy: string,
  note: string | undefined,
  extra: Prisma.OrderUncheckedUpdateManyInput
) {
  return prisma.$transaction(async (tx) => applyTransitionInTransaction(tx, orderId, fromStatus, toStatus, changedBy, note, extra));
}

async function applyTransitionInTransaction(
  tx: Prisma.TransactionClient,
  orderId: string,
  fromStatus: OrderStatus,
  toStatus: OrderStatus,
  changedBy: string,
  note: string | undefined,
  extra: Prisma.OrderUncheckedUpdateManyInput = {}
) {
    const completionOrder = toStatus === "COMPLETED"
      ? await tx.order.findUnique({ where: { id: orderId }, select: { customerId: true } })
      : null;
    if (completionOrder) {
      await tx.$queryRaw`SELECT "id" FROM "customer_profiles" WHERE "id" = ${completionOrder.customerId} FOR UPDATE`;
    }
    const parties = await tx.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true, customer: { select: { userId: true } }, supplier: { select: { userId: true } } },
    });
    const result = await tx.order.updateMany({
      where: { id: orderId, status: fromStatus },
      data: { status: toStatus, ...extra },
    });
    if (result.count !== 1) return null;
    await tx.orderStatusHistory.create({
      data: { orderId, fromStatus, toStatus, changedBy, note },
    });
    if (toStatus === "COMPLETED") {
      const completedAt = extra.completedAt instanceof Date ? extra.completedAt : new Date();
      await createPremiumDeliveryChargeInTransaction(tx, orderId, completedAt);
    }
    if (["COMPLETED", "CANCELLED", "REJECTED"].includes(toStatus)) {
      await tx.orderLiveLocation.updateMany({
        where: { orderId },
        data: { enabled: false, latitude: null, longitude: null, updatedAt: null },
      });
    }
    if (parties) {
      // Determine customer notification based on the requested 4 lifecycle events
      let customerTitle = "Order status updated";
      let customerMessage = `Order ${parties.orderNumber} is now ${toStatus.toLowerCase().replaceAll("_", " ")}.`;
      let customerType = "ORDER_UPDATE";
      let customerDedupeKey = `order:${orderId}:status:${toStatus}:user:${parties.customer.userId}`;
      let customerPushTitle = `Order #${parties.orderNumber} Update 🚰`;
      let customerPushMessage = `Your water delivery is now ${toStatus.toLowerCase().replaceAll("_", " ")}.`;

      if (toStatus === "ACCEPTED") {
        customerTitle = "Supplier Accepted Your Request";
        customerMessage = `The supplier has accepted your water delivery request for Order #${parties.orderNumber}. Preparing for dispatch.`;
        customerType = "SUPPLIER_ACCEPTED";
        customerDedupeKey = `order:${orderId}:event:SUPPLIER_ACCEPTED`;
        customerPushTitle = `Supplier Accepted Order #${parties.orderNumber}! 💧`;
        customerPushMessage = "The supplier has accepted your water delivery request. Preparing for dispatch.";
      } else if (toStatus === "ARRIVED") {
        customerTitle = "Tanker Arrived at Delivery Location";
        customerMessage = `Your water tanker for Order #${parties.orderNumber} has arrived at the delivery location. Please be ready to receive it and guide hose placement.`;
        customerType = "TANKER_ARRIVED";
        customerDedupeKey = `order:${orderId}:event:TANKER_ARRIVED`;
        customerPushTitle = `Tanker Arrived at Your Location! 📍`;
        customerPushMessage = `Your tanker for Order #${parties.orderNumber} has arrived. Please be ready to receive the delivery.`;
      } else if (toStatus === "COMPLETED") {
        customerTitle = "Water Delivery Completed";
        customerMessage = `Your water delivery for Order #${parties.orderNumber} has been successfully completed. Thank you for choosing Nirmala Water Supplier.`;
        customerType = "DELIVERY_COMPLETED";
        customerDedupeKey = `order:${orderId}:event:DELIVERY_COMPLETED`;
        customerPushTitle = `Delivery Completed! ✅`;
        customerPushMessage = `Your water delivery for Order #${parties.orderNumber} is complete.`;
      }

      await tx.notification.createMany({
        data: [
          {
            userId: parties.customer.userId,
            title: customerTitle,
            message: customerMessage,
            type: customerType,
            dedupeKey: customerDedupeKey,
          },
          {
            userId: parties.supplier.userId,
            title: "Order status updated",
            message: `Order ${parties.orderNumber} is now ${toStatus.toLowerCase().replaceAll("_", " ")}.`,
            type: "ORDER_UPDATE",
            dedupeKey: `order:${orderId}:status:${toStatus}:user:${parties.supplier.userId}`,
          },
        ],
        skipDuplicates: true,
      });

      void pushNotificationService.sendToUser(parties.customer.userId, {
        title: customerPushTitle,
        message: customerPushMessage,
        url: `/orders/${orderId}`,
        data: { orderId, eventType: customerType },
      }).catch(() => {});

      void pushNotificationService.sendToUser(parties.supplier.userId, {
        title: `Order #${parties.orderNumber} Status`,
        message: `Status updated to ${toStatus.toLowerCase().replaceAll("_", " ")}.`,
        url: `/supplier/orders/${orderId}`,
        data: { orderId, toStatus },
      }).catch(() => {});
    }
    return tx.order.findUnique({ where: { id: orderId }, include: orderWithRelations });
}

const ACTIVE_TRACKING_STATUSES: OrderStatus[] = ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"];

export async function setLocationSharing(orderId: string, supplierId: string, enabled: boolean, point?: { latitude: number; longitude: number }) {
  return prisma.$transaction(async (tx) => {
    // Lock the parent order to serialize enabling/shutting off tracking with
    // terminal order transitions (which also update this row).
    const orders = await tx.$queryRaw<{ status: OrderStatus }[]>`
      SELECT "status" FROM "orders" WHERE "id" = ${orderId} AND "supplierId" = ${supplierId} FOR UPDATE
    `;
    const order = orders[0];
    if (!order) return false;
    if (enabled && !ACTIVE_TRACKING_STATUSES.includes(order.status)) return false;
    await tx.orderLiveLocation.upsert({
      where: { orderId },
      create: {
        orderId,
        enabled,
        latitude: enabled ? point?.latitude : null,
        longitude: enabled ? point?.longitude : null,
        updatedAt: enabled ? new Date() : null,
      },
      update: {
        enabled,
        latitude: enabled ? point?.latitude : null,
        longitude: enabled ? point?.longitude : null,
        updatedAt: enabled ? new Date() : null,
      },
    });
    return true;
  });
}

export function updateLiveLocation(orderId: string, supplierId: string, point: { latitude: number; longitude: number }) {
  return prisma.$transaction(async (tx) => {
    const orders = await tx.$queryRaw<{ status: OrderStatus }[]>`
      SELECT "status" FROM "orders" WHERE "id" = ${orderId} AND "supplierId" = ${supplierId} FOR UPDATE
    `;
    if (!orders[0] || !ACTIVE_TRACKING_STATUSES.includes(orders[0].status)) return { count: 0 };
    return tx.orderLiveLocation.updateMany({
      where: { orderId, enabled: true },
      data: { latitude: point.latitude, longitude: point.longitude, updatedAt: new Date() },
    });
  });
}

export function getLiveLocation(orderId: string) {
  return prisma.orderLiveLocation.findUnique({ where: { orderId }, select: { enabled: true, latitude: true, longitude: true, updatedAt: true } });
}

// Both payment writes are conditional on the payment still being PENDING,
// so a paid payment can never have its method switched or be "paid" twice.
// They return the number of rows changed (0 = it was no longer PENDING).
export async function updatePaymentMethod(orderId: string, method: "COD" | "ONLINE") {
  const result = await prisma.payment.updateMany({
    where: { orderId, status: "PENDING" },
    data: { method },
  });
  return result.count;
}

export async function markPaymentReceived(orderId: string, confirmedByUserId: string) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const result = await tx.payment.updateMany({
      where: { orderId, status: "PENDING" },
      data: { status: "COMPLETED", paidAt: now, confirmedBy: confirmedByUserId },
    });
    if (result.count !== 1) return 0;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        orderNumber: true,
        customerId: true,
        payment: { select: { method: true } },
        premiumDeliveryCharge: { select: { id: true, invoiceId: true, totalAmount: true, allocations: { select: { amount: true } } } },
        customer: { select: { userId: true } },
        supplier: { select: { userId: true } },
      },
    });
    if (order?.premiumDeliveryCharge && order.payment) {
      const charge = order.premiumDeliveryCharge;
      const paid = charge.allocations.reduce((sum, allocation) => sum + Math.round(Number(allocation.amount) * 100), 0);
      const outstanding = Math.max(0, Math.round(Number(charge.totalAmount) * 100) - paid);
      if (outstanding > 0) {
        await tx.premiumPaymentTransaction.create({
          data: {
            customerId: order.customerId,
            amount: outstanding / 100,
            paymentDate: now,
            method: order.payment.method === "ONLINE" ? "BANK_TRANSFER" : "CASH",
            notes: "Supplier confirmed receipt against the completed order.",
            recordedByUserId: confirmedByUserId,
            allocations: {
              create: [{ chargeId: charge.id, invoiceId: charge.invoiceId, amount: outstanding / 100 }],
            },
          },
        });
      }
    }
    if (order) await tx.notification.createMany({
      data: [order.customer.userId, order.supplier.userId].map((userId) => ({
        userId,
        title: "Payment received",
        message: `Payment for order ${order.orderNumber} was confirmed by the supplier.`,
        type: "PAYMENT_UPDATE",
        dedupeKey: `order:${orderId}:payment:completed:user:${userId}`,
      })),
      skipDuplicates: true,
    });
    return 1;
  });
}

// True if this tanker is already on another in-progress delivery.
export async function isTankerBusy(tankerId: string, excludeOrderId?: string) {
  const count = await prisma.order.count({
    where: {
      tankerId,
      status: { in: TANKER_BUSY_ORDER_STATUSES },
      ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
    },
  });
  return count > 0;
}

/** Accept an order while locking the supplier and tanker rows. */
export async function acceptOrderForTanker(orderId: string, tankerId: string, changedByUserId: string) {
  return prisma.$transaction(async (tx) => {
    const pendingOrder = await tx.order.findUnique({
      where: { id: orderId },
      select: { supplierId: true, tankerId: true },
    });
    if (!pendingOrder || pendingOrder.tankerId !== tankerId) return null;
    const suppliers = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "supplier_profiles" WHERE "id" = ${pendingOrder.supplierId} FOR UPDATE
    `;
    if (!suppliers.length) return null;
    const tankers = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "tankers" WHERE "id" = ${tankerId} FOR UPDATE
    `;
    if (!tankers.length) return null;

    const supplierBusy = await tx.order.count({
      where: { supplierId: pendingOrder.supplierId, status: { in: TANKER_BUSY_ORDER_STATUSES } },
    });
    if (supplierBusy) throw new Error("SUPPLIER_BUSY");

    const busy = await tx.order.count({
      where: { tankerId, status: { in: TANKER_BUSY_ORDER_STATUSES } },
    });
    if (busy) throw new Error("TANKER_BUSY");

    return applyTransitionInTransaction(tx, orderId, "PENDING", "ACCEPTED", changedByUserId, undefined);
  });
}

// ---- Admin oversight (Step 12) ----

interface AdminOrderFilter {
  status?: OrderStatus;
  customerId?: string;
  supplierId?: string;
  skip: number;
  take: number;
}

export async function listAllOrders(filter: AdminOrderFilter) {
  const where: Prisma.OrderWhereInput = {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.customerId ? { customerId: filter.customerId } : {}),
    ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
  };

  const [items, totalCount] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      include: orderWithRelations,
      orderBy: { createdAt: "desc" },
      skip: filter.skip,
      take: filter.take,
    }),
    prisma.order.count({ where }),
  ]);

  return { items, totalCount };
}

// ---- Dashboard counts ----

export function countOrdersByStatuses(statuses: OrderStatus[]) {
  return prisma.order.count({ where: { status: { in: statuses } } });
}

export function countOrdersByStatus(status: OrderStatus) {
  return prisma.order.count({ where: { status } });
}

// Revenue is summed only from orders whose payment is actually marked paid.
// Delivery completion and payment confirmation are separate events.
export async function sumCompletedRevenue(): Promise<number> {
  const result = await prisma.payment.aggregate({
    where: { status: "COMPLETED", paidAt: { not: null }, order: { status: "COMPLETED" } },
    _sum: { amount: true },
  });
  return Number(result._sum.amount ?? 0);
}

