import { OrderStatus, TankerRequestStatus, UserRole, UserStatus } from "@prisma/client";
import { AppError } from "../utils/AppError";
import { buildPaginationMeta } from "../utils/pagination";
import * as customerRepo from "../repositories/customer.repository";
import * as supplierRepo from "../repositories/supplier.repository";
import * as tankerRepo from "../repositories/tanker.repository";
import * as orderRepo from "../repositories/order.repository";
import * as userRepo from "../repositories/user.repository";
import * as revenueRepo from "../repositories/revenue.repository";
import * as tankerRequestRepo from "../repositories/tankerRequest.repository";
import * as premiumFinanceRepo from "../repositories/premiumFinance.repository";

export const getRevenueAnalytics = () => revenueRepo.getRevenueAnalytics();
export const getFleetPerformance = (period: revenueRepo.AnalyticsPeriod, tankerId?: string) =>
  revenueRepo.getFleetPerformance({ period, tankerId });

// Orders still in progress — everything that isn't a terminal state.
const IN_PROGRESS_ORDER_STATUSES: OrderStatus[] = [
  "PENDING",
  "ACCEPTED",
  "DISPATCHED",
  "ARRIVED",
  "DELIVERING",
];

export async function getDashboardStats() {
  const [
    totalCustomers,
    totalSuppliers,
    totalTankers,
    activeOrders,
    completedOrders,
    pendingSuppliers,
    pendingTankers,
    revenue,
  ] = await Promise.all([
    customerRepo.countCustomers(),
    supplierRepo.countSuppliers(),
    tankerRepo.countTankers(),
    orderRepo.countOrdersByStatuses(IN_PROGRESS_ORDER_STATUSES),
    orderRepo.countOrdersByStatus("COMPLETED"),
    supplierRepo.countSuppliersByStatus("PENDING"),
    tankerRepo.countTankersByStatus("PENDING_APPROVAL"),
    orderRepo.sumCompletedRevenue(),
  ]);

  return {
    totalCustomers,
    totalSuppliers,
    totalTankers,
    activeOrders,
    completedOrders,
    revenue,
    pendingApprovals: {
      suppliers: pendingSuppliers,
      tankers: pendingTankers,
    },
  };
}

export async function listCustomers(params: {
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount } = await customerRepo.listCustomers({
    skip: params.skip,
    take: params.take,
  });
  return { items, meta: buildPaginationMeta(params.page, params.limit, totalCount) };
}

export async function getCustomerById(id: string) {
  const customer = await customerRepo.findCustomerById(id);
  if (!customer) {
    throw AppError.notFound("Customer not found.");
  }
  return customer;
}

export async function setCustomerPremiumPaymentTerm(id: string, data: { paymentTermDays?: number | null; creditLimit?: number | null; bookingsSuspended?: boolean }) {
  const customer = await customerRepo.findCustomerById(id);
  if (!customer) throw AppError.notFound("Customer not found.");
  return premiumFinanceRepo.updatePremiumPaymentTerms(id, {
    paymentTermDays: data.paymentTermDays === undefined ? customer.premiumPaymentTermDays : data.paymentTermDays,
    creditLimit: data.creditLimit === undefined ? (customer.premiumCreditLimit === null ? null : Number(customer.premiumCreditLimit)) : data.creditLimit,
    bookingsSuspended: data.bookingsSuspended ?? customer.premiumBookingsSuspended,
  });
}

export async function getPremiumReceivables(params: { page: number; limit: number; skip: number; take: number; search?: string }) {
  const { items, totalCount } = await premiumFinanceRepo.listCustomerReceivables({ skip: params.skip, take: params.take, query: params.search });
  return { items, meta: buildPaginationMeta(params.page, params.limit, totalCount) };
}

export async function getPremiumCustomerLedger(customerId: string) {
  const detail = await premiumFinanceRepo.getCustomerReceivable(customerId);
  if (!detail) throw AppError.notFound("Customer not found.");
  return detail;
}

export async function recordPremiumPayment(input: Parameters<typeof premiumFinanceRepo.recordPremiumPayment>[0]) {
  if (!await customerRepo.findCustomerById(input.customerId)) throw AppError.notFound("Customer not found.");
  try {
    return await premiumFinanceRepo.recordPremiumPayment(input);
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_EXCEEDS_OUTSTANDING") throw AppError.conflict("Payment amount exceeds the selected outstanding balance.");
    throw error;
  }
}

export async function generatePremiumInvoice(input: Parameters<typeof premiumFinanceRepo.generatePremiumInvoice>[0]) {
  if (!await customerRepo.findCustomerById(input.customerId)) throw AppError.notFound("Customer not found.");
  try {
    return await premiumFinanceRepo.generatePremiumInvoice(input);
  } catch (error) {
    if (error instanceof Error && error.message === "NO_UNINVOICED_DELIVERIES") throw AppError.conflict("There are no uninvoiced deliveries in that billing period.");
    throw error;
  }
}

export async function getDeliveryCapacityConfig() {
  const [config, snapshot] = await Promise.all([
    premiumFinanceRepo.getDeliveryCapacityConfig(),
    premiumFinanceRepo.getDeliveryCapacitySnapshot(),
  ]);
  return {
    ...config,
    activeTankers: snapshot.activeTankers,
    totalCapacity: snapshot.total,
    committedCapacity: snapshot.committed,
    remainingCapacity: snapshot.remaining,
  };
}

export async function updateDeliveryCapacityConfig(input: { tankerCapacityLiters: number; dailyTripsPerTanker: number; planningWindowDays: number; updatedByUserId: string }) {
  return premiumFinanceRepo.updateDeliveryCapacityConfig(input);
}

export async function listAllOrders(params: {
  status?: OrderStatus;
  customerId?: string;
  supplierId?: string;
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount } = await orderRepo.listAllOrders({
    status: params.status,
    customerId: params.customerId,
    supplierId: params.supplierId,
    skip: params.skip,
    take: params.take,
  });
  return { items, meta: buildPaginationMeta(params.page, params.limit, totalCount) };
}

export async function listBroadcastRequests(params: {
  status?: TankerRequestStatus;
  customerId?: string;
  page: number;
  limit: number;
  skip: number;
  take: number;
}) {
  const { items, totalCount, counts } = await tankerRequestRepo.listAllTankerRequests({
    status: params.status,
    customerId: params.customerId,
    skip: params.skip,
    take: params.take,
  });

  const formattedItems = items.map((r) => ({
    id: r.id,
    requestNumber: r.requestNumber,
    status: r.status,
    customerId: r.customerId,
    customer: {
      id: r.customer.id,
      name: r.customer.name,
      phone: r.customer.user.phone,
      email: r.customer.user.email,
    },
    addressId: r.addressId,
    deliveryAddressSnapshot: r.deliveryAddressSnapshot,
    deliveryLandmarkSnapshot: r.deliveryLandmarkSnapshot,
    deliveryLatitudeSnapshot: Number(r.deliveryLatitudeSnapshot),
    deliveryLongitudeSnapshot: Number(r.deliveryLongitudeSnapshot),
    capacity: {
      id: r.capacity.id,
      liters: r.capacity.liters,
      label: `${r.capacity.liters.toLocaleString()} L`,
    },
    waterType: {
      id: r.waterType.id,
      name: r.waterType.name,
    },
    tankerPriceSnapshot: r.tankerPriceSnapshot !== null ? Number(r.tankerPriceSnapshot) : null,
    deliveryChargeSnapshot: r.deliveryChargeSnapshot !== null ? Number(r.deliveryChargeSnapshot) : null,
    totalAmount: (r.tankerPriceSnapshot !== null ? Number(r.tankerPriceSnapshot) : 0) +
                 (r.deliveryChargeSnapshot !== null ? Number(r.deliveryChargeSnapshot) : 0),
    paymentMethod: r.paymentMethod,
    premiumPaymentTermDaysSnapshot: r.premiumPaymentTermDaysSnapshot,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
    acceptedSupplier: r.acceptedSupplier ? {
      id: r.acceptedSupplier.id,
      businessName: r.acceptedSupplier.businessName,
      phone: r.acceptedSupplier.user.phone,
    } : null,
    acceptedTanker: r.acceptedTanker ? {
      id: r.acceptedTanker.id,
      registrationNumber: r.acceptedTanker.registrationNumber,
    } : null,
    order: r.order ? {
      id: r.order.id,
      orderNumber: r.order.orderNumber,
      status: r.order.status,
    } : null,
    offersCount: r.offers.length,
    activeOffersCount: r.offers.filter((o) => o.status === "PENDING").length,
  }));

  return {
    items: formattedItems,
    meta: buildPaginationMeta(params.page, params.limit, totalCount),
    counts,
  };
}

interface SafeUser {
  id: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
}

function toSafeUser(user: {
  id: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
}): SafeUser {
  return { id: user.id, email: user.email, phone: user.phone, role: user.role, status: user.status };
}

export async function suspendUser(userId: string): Promise<SafeUser> {
  const user = await userRepo.findUserById(userId);
  if (!user) {
    throw AppError.notFound("User not found.");
  }
  // An admin account can never be suspended through this endpoint — there's
  // no "who watches the watchers" flow built, so this is a hard block
  // rather than a business rule that could be relaxed later by accident.
  if (user.role === "ADMIN") {
    throw AppError.forbidden("Admin accounts cannot be suspended.");
  }
  if (user.status === "SUSPENDED") {
    throw AppError.conflict("This user is already suspended.");
  }

  const updated = await userRepo.updateUserStatus(userId, "SUSPENDED");
  return toSafeUser(updated);
}

export async function unsuspendUser(userId: string): Promise<SafeUser> {
  const user = await userRepo.findUserById(userId);
  if (!user) {
    throw AppError.notFound("User not found.");
  }
  if (user.status === "ACTIVE") {
    throw AppError.conflict("This user is already active.");
  }

  const updated = await userRepo.updateUserStatus(userId, "ACTIVE");
  return toSafeUser(updated);
}
