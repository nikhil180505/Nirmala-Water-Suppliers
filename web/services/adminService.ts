import { apiClient } from "./apiClient";
import type { AdminCustomer, AdminSafeUser, DashboardStats } from "@/types/admin";
import type { Order, OrderStatus } from "@/types/order";
import type { RevenueAnalytics } from "@/types/revenue";
import type { AnalyticsPeriod, FleetPerformance } from "@/types/fleetPerformance";
import type { AdminBroadcastRequest, BroadcastRequestCounts, TankerRequestStatus } from "@/types/tankerRequest";
import type { SupplierProfile } from "@/types/supplier";
import type { DeliveryCapacityConfig, PremiumCustomerLedger, PremiumPaymentInput, PremiumReceivableSummary } from "@/types/admin";

async function listCustomers(page?: number) {
  const query = page ? `?page=${page}` : "";
  const { data, meta } = await apiClient.getWithMeta<AdminCustomer[]>(`/api/admin/customers${query}`);
  return { items: data, meta };
}

interface ListOrdersParams {
  status?: OrderStatus;
  customerId?: string;
  supplierId?: string;
  page?: number;
}

async function listAllOrders(params: ListOrdersParams = {}) {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.customerId) search.set("customerId", params.customerId);
  if (params.supplierId) search.set("supplierId", params.supplierId);
  if (params.page) search.set("page", String(params.page));
  const query = search.toString() ? `?${search.toString()}` : "";

  const { data, meta } = await apiClient.getWithMeta<Order[]>(`/api/admin/orders${query}`);
  return { items: data, meta };
}

interface ListBroadcastRequestsParams {
  status?: TankerRequestStatus;
  customerId?: string;
  page?: number;
}

async function listBroadcastRequests(params: ListBroadcastRequestsParams = {}) {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.customerId) search.set("customerId", params.customerId);
  if (params.page) search.set("page", String(params.page));
  const query = search.toString() ? `?${search.toString()}` : "";

  const { data, meta, counts } = await apiClient.getWithCounts<AdminBroadcastRequest[], BroadcastRequestCounts>(
    `/api/admin/requests${query}`
  );
  return { items: data, meta, counts };
}

async function listPremiumReceivables(page = 1, search = "") {
  const query = new URLSearchParams({ page: String(page) });
  if (search.trim()) query.set("search", search.trim());
  const { data, meta } = await apiClient.getWithMeta<PremiumReceivableSummary[]>(`/api/admin/premium/receivables?${query}`);
  return { items: data, meta };
}

export const adminService = {
  getDashboardStats: () => apiClient.get<DashboardStats>("/api/admin/dashboard"),
  getRevenueAnalytics: () => apiClient.get<RevenueAnalytics>("/api/admin/analytics/revenue"),
  getFleetPerformance: (period: AnalyticsPeriod, tankerId?: string) => {
    const query = new URLSearchParams({ period });
    if (tankerId) query.set("tankerId", tankerId);
    return apiClient.get<FleetPerformance>(`/api/admin/analytics/fleet?${query.toString()}`);
  },
  listCustomers,
  getCustomerById: (id: string) => apiClient.get<AdminCustomer>(`/api/admin/customers/${id}`),
  setCustomerPremiumPaymentTerm: (id: string, paymentTermDays: 7 | 30 | null) =>
    apiClient.patch<AdminCustomer>(`/api/admin/customers/${id}/premium`, { paymentTermDays }),
  updatePremiumPolicy: (id: string, input: { paymentTermDays: number | null; creditLimit: number | null; bookingsSuspended: boolean }) =>
    apiClient.patch<AdminCustomer>(`/api/admin/customers/${id}/premium`, input),
  listPremiumReceivables,
  getPremiumCustomerLedger: (id: string) => apiClient.get<PremiumCustomerLedger>(`/api/admin/premium/customers/${id}`),
  recordPremiumPayment: (id: string, input: PremiumPaymentInput) =>
    apiClient.post(`/api/admin/premium/customers/${id}/payments`, input),
  generatePremiumInvoice: (id: string, input: { periodStart: string; periodEnd: string; notes?: string }) =>
    apiClient.post(`/api/admin/premium/customers/${id}/invoices`, input),
  getDeliveryCapacityConfig: () => apiClient.get<DeliveryCapacityConfig>("/api/admin/delivery-capacity"),
  updateDeliveryCapacityConfig: (input: DeliveryCapacityConfig) =>
    apiClient.patch<DeliveryCapacityConfig>("/api/admin/delivery-capacity", input),
  listAllOrders,
  listBroadcastRequests,
  suspendUser: (id: string) => apiClient.patch<AdminSafeUser>(`/api/admin/users/${id}/suspend`),
  unsuspendUser: (id: string) => apiClient.patch<AdminSafeUser>(`/api/admin/users/${id}/unsuspend`),
  suspendSupplier: (id: string) => apiClient.patch<SupplierProfile>(`/api/admin/suppliers/${id}/suspend`),
  unsuspendSupplier: (id: string) => apiClient.patch<SupplierProfile>(`/api/admin/suppliers/${id}/unsuspend`),
};
