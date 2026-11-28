import { apiClient } from "./apiClient";
import type { Order, CreateOrderInput, OrderStatus } from "@/types/order";

async function getMine(page?: number) {
  const query = page ? `?page=${page}` : "";
  const { data, meta } = await apiClient.getWithMeta<Order[]>(`/api/orders/mine${query}`);
  return { items: data, meta };
}

async function getSupplierOrders(status?: OrderStatus, page = 1, limit = 20) {
  const search = new URLSearchParams();
  if (status) search.set("status", status);
  search.set("page", String(page));
  search.set("limit", String(limit));
  const { data, meta } = await apiClient.getWithMeta<Order[]>(`/api/orders/supplier/mine?${search.toString()}`);
  return { items: data, meta };
}

async function getCurrentSupplierDelivery() {
  const activeStatuses: OrderStatus[] = ["DELIVERING", "ARRIVED", "DISPATCHED", "ACCEPTED"];
  for (const status of activeStatuses) {
    const { items } = await getSupplierOrders(status, 1, 100);
    if (items.length) return items[0];
  }
  return null;
}

export const orderService = {
  create: (input: CreateOrderInput) => apiClient.post<Order>("/api/orders", input),
  getById: (id: string) => apiClient.get<Order>(`/api/orders/${id}`),
  cancel: (id: string, reason?: string) =>
    apiClient.post<Order>(`/api/orders/${id}/cancel`, reason ? { reason } : undefined),
  getMine,

  // Supplier order management (backend Steps 10-11)
  getSupplierOrders,
  getCurrentSupplierDelivery,
  accept: (id: string) => apiClient.post<Order>(`/api/orders/${id}/accept`),
  reject: (id: string, reason?: string) =>
    apiClient.post<Order>(`/api/orders/${id}/reject`, reason ? { reason } : undefined),
  dispatch: (id: string) => apiClient.post<Order>(`/api/orders/${id}/dispatch`),
  markArrived: (id: string) => apiClient.post<Order>(`/api/orders/${id}/arrived`),
  startDelivering: (id: string) => apiClient.post<Order>(`/api/orders/${id}/start-delivery`),
  complete: (id: string, latitude: number, longitude: number) =>
    apiClient.post<Order>(`/api/orders/${id}/complete`, { latitude, longitude }),
  updatePaymentMethod: (id: string, method: "COD" | "ONLINE") =>
    apiClient.post<Order>(`/api/orders/${id}/payment-method`, { method }),
  markPaymentReceived: (id: string) =>
    apiClient.post<Order>(`/api/orders/${id}/payment/received`),
};
