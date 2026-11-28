import { Prisma, PremiumPaymentMethod, PremiumPaymentTransaction } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "../config/prisma";

type Tx = Prisma.TransactionClient;

const CAPACITY_LOCK_CLASS = 741203;
const CAPACITY_LOCK_KEY = 2;
const DEFAULT_CAPACITY = { tankerCapacityLiters: 6000, dailyTripsPerTanker: 10, planningWindowDays: 2 };

export async function getDeliveryCapacitySnapshot(capacityId?: string, tx: Tx = prisma as unknown as Tx) {
  const config = await tx.deliveryCapacityConfig.findUnique({ where: { id: "global" } });
  const settings = config ?? DEFAULT_CAPACITY;
  const selectedCapacity = capacityId
    ? await tx.tankerCapacity.findUnique({ where: { id: capacityId }, select: { liters: true } })
    : null;
  const applies = !selectedCapacity || selectedCapacity.liters === settings.tankerCapacityLiters;
  if (!applies) return { applies: false, config: settings, activeTankers: 0, total: null, committed: null, remaining: null };

  const activeTankers = await tx.tanker.count({
    where: {
      status: "ACTIVE",
      capacity: { liters: settings.tankerCapacityLiters, isActive: true },
      supplier: {
        verificationStatus: "APPROVED",
        isAvailable: true,
        latitude: { gte: -90, lte: 90 },
        longitude: { gte: -180, lte: 180 },
        user: { status: "ACTIVE" },
      },
    },
  });
  const inProgressOrders = await tx.order.count({
    where: {
      tanker: { capacity: { liters: settings.tankerCapacityLiters } },
      status: { in: ["PENDING", "ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"] },
    },
  });
  const queuedRequests = await tx.tankerRequest.count({
    where: {
      capacity: { liters: settings.tankerCapacityLiters },
      status: { in: ["SEARCHING", "ACCEPTED"] },
      order: { is: null },
    },
  });
  const total = activeTankers * settings.dailyTripsPerTanker * settings.planningWindowDays;
  const committed = inProgressOrders + queuedRequests;
  return { applies: true, config: settings, activeTankers, total, committed, remaining: Math.max(0, total - committed) };
}

export async function lockAndAssertDeliveryCapacity(
  tx: Tx,
  capacityId: string,
  quantity: number
) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CAPACITY_LOCK_CLASS}, ${CAPACITY_LOCK_KEY})`;
  const snapshot = await getDeliveryCapacitySnapshot(capacityId, tx);
  if (snapshot.applies && snapshot.remaining !== null && quantity > snapshot.remaining) {
    throw new Error("DELIVERY_CAPACITY_EXHAUSTED");
  }
  return snapshot;
}

export async function updateDeliveryCapacityConfig(data: {
  tankerCapacityLiters: number;
  dailyTripsPerTanker: number;
  planningWindowDays: number;
  updatedByUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CAPACITY_LOCK_CLASS}, ${CAPACITY_LOCK_KEY})`;
    return tx.deliveryCapacityConfig.upsert({
      where: { id: "global" },
      create: { id: "global", ...data },
      update: data,
    });
  });
}

export async function lockAndAssertPremiumCredit(tx: Tx, customerId: string, incomingAmount: number) {
  const customerRows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "customer_profiles" WHERE "id" = ${customerId} FOR UPDATE
  `;
  if (!customerRows.length) throw new Error("CUSTOMER_PROFILE_MISSING");
  const customer = await tx.customerProfile.findUniqueOrThrow({
    where: { id: customerId },
    select: { premiumPaymentTermDays: true, premiumCreditLimit: true, premiumBookingsSuspended: true },
  });
  if (!customer.premiumPaymentTermDays) return;
  if (customer.premiumBookingsSuspended) throw new Error("PREMIUM_BOOKINGS_SUSPENDED");
  if (customer.premiumCreditLimit === null) return;

  const charges = await tx.premiumDeliveryCharge.findMany({
    where: { customerId },
    select: { totalAmount: true, allocations: { select: { amount: true } } },
  });
  const outstandingCents = charges.reduce((sum, charge) => {
    const paid = charge.allocations.reduce((part, allocation) => part + Math.round(Number(allocation.amount) * 100), 0);
    return sum + Math.max(0, Math.round(Number(charge.totalAmount) * 100) - paid);
  }, 0);
  const orders = await tx.order.findMany({
    where: {
      customerId,
      premiumPaymentTermDaysSnapshot: { not: null },
      status: { in: ["PENDING", "ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"] },
    },
    select: { totalAmount: true },
  });
  const pendingRequests = await tx.tankerRequest.findMany({
    where: {
      customerId,
      premiumPaymentTermDaysSnapshot: { not: null },
      status: { in: ["SEARCHING", "ACCEPTED"] },
      order: { is: null },
    },
    select: { tankerPriceSnapshot: true, deliveryChargeSnapshot: true },
  });
  const reservedCents = orders.reduce((sum, order) => sum + Math.round(Number(order.totalAmount) * 100), 0) +
    pendingRequests.reduce((sum, request) => sum + Math.round((Number(request.tankerPriceSnapshot ?? 0) + Number(request.deliveryChargeSnapshot ?? 0)) * 100), 0);
  const creditUsedCents = outstandingCents + reservedCents + Math.round(incomingAmount * 100);
  if (creditUsedCents > Math.round(Number(customer.premiumCreditLimit) * 100)) {
    throw new Error("PREMIUM_CREDIT_LIMIT_EXCEEDED");
  }
}

export async function createPremiumDeliveryChargeInTransaction(tx: Tx, orderId: string, completedAt: Date) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      customerId: true,
      totalAmount: true,
      tankerPriceSnapshot: true,
      premiumPaymentTermDaysSnapshot: true,
      tanker: { select: { capacity: { select: { liters: true } } } },
    },
  });
  if (!order?.premiumPaymentTermDaysSnapshot) return null;
  const existing = await tx.premiumDeliveryCharge.findUnique({ where: { orderId }, select: { id: true } });
  if (existing) return existing;
  const dueAt = new Date(completedAt.getTime() + order.premiumPaymentTermDaysSnapshot * 24 * 60 * 60 * 1000);
  return tx.premiumDeliveryCharge.create({
    data: {
      customerId: order.customerId,
      orderId,
      deliveredAt: completedAt,
      tankerCount: 1,
      quantityLiters: order.tanker.capacity.liters,
      unitPrice: order.tankerPriceSnapshot,
      totalAmount: order.totalAmount,
      dueAt,
    },
  });
}

export async function updatePremiumPaymentTerms(customerId: string, data: {
  paymentTermDays: number | null;
  creditLimit: number | null;
  bookingsSuspended: boolean;
}) {
  return prisma.customerProfile.update({
    where: { id: customerId },
    data: {
      premiumPaymentTermDays: data.paymentTermDays,
      premiumCreditLimit: data.creditLimit,
      premiumBookingsSuspended: data.bookingsSuspended,
    },
    include: { user: { select: { id: true, email: true, phone: true, status: true } } },
  });
}

function toCents(amount: Prisma.Decimal | number | string) {
  return Math.round(Number(amount) * 100);
}

export function deriveFinancialStatus(input: { outstanding: number; overdue: number; paid: number; total: number; nextDueAt: Date | null }, now = new Date()) {
  if (input.outstanding <= 0) return input.total > 0 ? "PAID" as const : "CURRENT" as const;
  if (input.overdue > 0) return "OVERDUE" as const;
  if (input.paid > 0) return "PARTIALLY PAID" as const;
  if (input.nextDueAt && input.nextDueAt.getTime() <= now.getTime() + 7 * 24 * 60 * 60 * 1000) return "DUE SOON" as const;
  return "CURRENT" as const;
}

async function loadCustomerCharges(tx: Tx, customerId: string) {
  return tx.premiumDeliveryCharge.findMany({
    where: { customerId },
    include: {
      order: { select: { orderNumber: true, completedByUserId: true, completedAt: true, tanker: { select: { registrationNumber: true } } } },
      invoice: { select: { id: true, invoiceNumber: true } },
      allocations: { select: { amount: true, payment: { select: { paymentDate: true } } } },
    },
    orderBy: [{ deliveredAt: "asc" }, { createdAt: "asc" }],
  });
}

function formatCharge(charge: Awaited<ReturnType<typeof loadCustomerCharges>>[number]) {
  const amountPaid = charge.allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0);
  return {
    id: charge.id,
    orderId: charge.orderId,
    orderNumber: charge.order.orderNumber,
    tankerRegistration: charge.order.tanker.registrationNumber,
    deliveredAt: charge.deliveredAt,
    tankerCount: charge.tankerCount,
    quantityLiters: charge.quantityLiters,
    unitPrice: Number(charge.unitPrice),
    totalAmount: Number(charge.totalAmount),
    amountPaid,
    outstanding: Math.max(0, Number(charge.totalAmount) - amountPaid),
    dueAt: charge.dueAt,
    invoice: charge.invoice,
  };
}

export async function getCustomerReceivable(customerId: string) {
  const customer = await prisma.customerProfile.findUnique({
    where: { id: customerId },
    include: { user: { select: { id: true, phone: true, email: true, status: true } } },
  });
  if (!customer) return null;
  const [rawCharges, payments, invoices] = await Promise.all([
    loadCustomerCharges(prisma as unknown as Tx, customerId),
    prisma.premiumPaymentTransaction.findMany({
      where: { customerId },
      include: { recordedBy: { select: { id: true, role: true, customerProfile: { select: { name: true } }, supplierProfile: { select: { businessName: true } } } }, allocations: { select: { amount: true, invoice: { select: { id: true, invoiceNumber: true } } } } },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.premiumInvoice.findMany({
      where: { customerId },
      include: { charges: { include: { allocations: { select: { amount: true } } } }, allocations: { select: { amount: true } } },
      orderBy: { issuedAt: "desc" },
    }),
  ]);
  const charges = rawCharges.map(formatCharge);
  const totalAmount = charges.reduce((sum, charge) => sum + charge.totalAmount, 0);
  const amountPaid = charges.reduce((sum, charge) => sum + charge.amountPaid, 0);
  const outstanding = Math.max(0, totalAmount - amountPaid);
  const now = new Date();
  const overdue = charges.filter((charge) => charge.outstanding > 0 && charge.dueAt < now).reduce((sum, charge) => sum + charge.outstanding, 0);
  const nextDueAt = charges.filter((charge) => charge.outstanding > 0).map((charge) => charge.dueAt).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  return {
    customer: {
      id: customer.id,
      name: customer.name,
      phone: customer.user.phone,
      email: customer.user.email,
      premiumPaymentTermDays: customer.premiumPaymentTermDays,
      premiumCreditLimit: customer.premiumCreditLimit === null ? null : Number(customer.premiumCreditLimit),
      premiumBookingsSuspended: customer.premiumBookingsSuspended,
    },
    summary: {
      tankersReceived: charges.reduce((sum, charge) => sum + charge.tankerCount, 0),
      quantityLiters: charges.reduce((sum, charge) => sum + charge.quantityLiters, 0),
      totalAmount,
      amountPaid,
      outstanding,
      overdue,
      nextDueAt,
      paymentStatus: deriveFinancialStatus({ outstanding, overdue, paid: amountPaid, total: totalAmount, nextDueAt }),
    },
    charges,
    payments: payments.map((payment) => ({
      id: payment.id,
      amount: Number(payment.amount),
      paymentDate: payment.paymentDate,
      method: payment.method,
      referenceId: payment.referenceId,
      notes: payment.notes,
      recordedBy: payment.recordedBy?.customerProfile?.name ?? payment.recordedBy?.supplierProfile?.businessName ?? payment.recordedBy?.role ?? "System import",
      invoices: [...new Map(payment.allocations.filter((allocation) => allocation.invoice).map((allocation) => [allocation.invoice!.id, allocation.invoice!])).values()],
    })),
    invoices: invoices.map((invoice) => {
      const invoiceCharges = invoice.charges.map((charge) => ({
        total: Number(charge.totalAmount),
        paid: charge.allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0),
        dueAt: charge.dueAt,
      }));
      const invoiceTotal = invoiceCharges.reduce((sum, charge) => sum + charge.total, 0);
      const invoicePaid = invoiceCharges.reduce((sum, charge) => sum + charge.paid, 0);
      const invoiceOutstanding = Math.max(0, invoiceTotal - invoicePaid);
      const invoiceOverdue = invoiceCharges.filter((charge) => charge.dueAt < now && charge.total > charge.paid).reduce((sum, charge) => sum + Math.max(0, charge.total - charge.paid), 0);
      const invoiceNextDueAt = invoiceCharges.filter((charge) => charge.total > charge.paid).map((charge) => charge.dueAt).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
      return {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        periodStart: invoice.periodStart,
        periodEnd: invoice.periodEnd,
        issuedAt: invoice.issuedAt,
        state: invoice.state,
        totalAmount: invoiceTotal,
        amountPaid: invoicePaid,
        outstanding: invoiceOutstanding,
        overdue: invoiceOverdue,
        dueAt: invoiceNextDueAt,
        paymentStatus: deriveFinancialStatus({ outstanding: invoiceOutstanding, overdue: invoiceOverdue, paid: invoicePaid, total: invoiceTotal, nextDueAt: invoiceNextDueAt }),
      };
    }),
  };
}

export async function listCustomerReceivables(params: { skip: number; take: number; query?: string }) {
  const where = {
    AND: [
      { OR: [{ premiumPaymentTermDays: { not: null } }, { premiumDeliveryCharges: { some: {} } }] },
      ...(params.query ? [{ OR: [
      { name: { contains: params.query, mode: "insensitive" as const } },
      { user: { phone: { contains: params.query } } },
      { user: { email: { contains: params.query, mode: "insensitive" as const } } },
      ] }] : []),
    ],
  };
  const customers = await prisma.customerProfile.findMany({
    where,
    select: { id: true },
    orderBy: { name: "asc" },
    skip: params.skip,
    take: params.take,
  });
  const [totalCount, items] = await Promise.all([
    prisma.customerProfile.count({ where }),
    Promise.all(customers.map(async ({ id }) => {
      const detail = await getCustomerReceivable(id);
      return detail && { ...detail.customer, ...detail.summary };
    })),
  ]);
  return { items: items.filter(Boolean), totalCount };
}

export async function recordPremiumPayment(input: {
  customerId: string;
  amount: number;
  method: PremiumPaymentMethod;
  recordedByUserId: string;
  paymentDate?: Date;
  referenceId?: string;
  notes?: string;
  invoiceIds?: string[];
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "customer_profiles" WHERE "id" = ${input.customerId} FOR UPDATE`;
    const eligibleCharges = await tx.premiumDeliveryCharge.findMany({
      where: {
        customerId: input.customerId,
        ...(input.invoiceIds?.length ? { invoiceId: { in: input.invoiceIds } } : {}),
      },
      include: { allocations: { select: { amount: true } } },
      orderBy: [{ dueAt: "asc" }, { deliveredAt: "asc" }, { createdAt: "asc" }],
    });
    let remainingCents = toCents(input.amount);
    const allocations: { chargeId: string; invoiceId: string | null; amountCents: number }[] = [];
    for (const charge of eligibleCharges) {
      if (remainingCents <= 0) break;
      const paidCents = charge.allocations.reduce((sum, allocation) => sum + toCents(allocation.amount), 0);
      const balanceCents = Math.max(0, toCents(charge.totalAmount) - paidCents);
      if (!balanceCents) continue;
      const amountCents = Math.min(balanceCents, remainingCents);
      allocations.push({ chargeId: charge.id, invoiceId: charge.invoiceId, amountCents });
      remainingCents -= amountCents;
    }
    if (remainingCents > 0) throw new Error("PAYMENT_EXCEEDS_OUTSTANDING");
    const payment = await tx.premiumPaymentTransaction.create({
      data: {
        customerId: input.customerId,
        amount: input.amount,
        method: input.method,
        paymentDate: input.paymentDate ?? new Date(),
        referenceId: input.referenceId?.trim() || null,
        notes: input.notes?.trim() || null,
        recordedByUserId: input.recordedByUserId,
        allocations: { create: allocations.map((allocation) => ({
          chargeId: allocation.chargeId,
          invoiceId: allocation.invoiceId,
          amount: allocation.amountCents / 100,
        })) },
      },
      include: {
        allocations: {
          include: {
            charge: {
              select: { orderId: true, totalAmount: true, allocations: { select: { amount: true } } },
            },
          },
        },
      },
    });
    for (const allocation of payment.allocations) {
      const paidCents = allocation.charge.allocations.reduce((sum, item) => sum + toCents(item.amount), 0);
      if (paidCents >= toCents(allocation.charge.totalAmount)) {
        await tx.payment.updateMany({
          where: { orderId: allocation.charge.orderId, status: "PENDING" },
          data: { status: "COMPLETED", paidAt: payment.paymentDate, confirmedBy: input.recordedByUserId },
        });
      }
    }
    return payment as PremiumPaymentTransaction;
  }, { maxWait: 10_000, timeout: 20_000 });
}

export async function generatePremiumInvoice(input: {
  customerId: string;
  periodStart: Date;
  periodEnd: Date;
  notes?: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "customer_profiles" WHERE "id" = ${input.customerId} FOR UPDATE`;
    const charges = await tx.premiumDeliveryCharge.findMany({
      where: { customerId: input.customerId, invoiceId: null, deliveredAt: { gte: input.periodStart, lt: input.periodEnd } },
      select: { id: true, dueAt: true },
      orderBy: { deliveredAt: "asc" },
    });
    if (!charges.length) throw new Error("NO_UNINVOICED_DELIVERIES");
    const invoice = await tx.premiumInvoice.create({
      data: {
        invoiceNumber: `NWS-${input.periodStart.toISOString().slice(0, 7).replace("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`,
        customerId: input.customerId,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        notes: input.notes?.trim() || null,
        charges: { connect: charges.map(({ id }) => ({ id })) },
      },
      include: { charges: { select: { id: true } } },
    });
    await tx.premiumPaymentAllocation.updateMany({
      where: { chargeId: { in: charges.map(({ id }) => id) }, invoiceId: null },
      data: { invoiceId: invoice.id },
    });
    return invoice;
  }, { maxWait: 10_000, timeout: 20_000 });
}

export async function getDeliveryCapacityConfig() {
  return (await prisma.deliveryCapacityConfig.findUnique({ where: { id: "global" } })) ?? DEFAULT_CAPACITY;
}
