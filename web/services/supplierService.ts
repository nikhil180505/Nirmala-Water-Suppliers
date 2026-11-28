import { apiClient } from "./apiClient";
import type {
  SupplierProfile,
  SupplierVerificationStatus,
  UpdateSupplierProfileInput,
} from "@/types/supplier";
import type { RevenueAnalytics } from "@/types/revenue";
import type { AnalyticsPeriod, FleetPerformance } from "@/types/fleetPerformance";

async function listForAdmin(status?: SupplierVerificationStatus, page = 1) {
  const search = new URLSearchParams();
  if (status) search.set("status", status);
  search.set("page", String(page));
  const query = `?${search.toString()}`;
  const { data, meta } = await apiClient.getWithMeta<SupplierProfile[]>(`/api/suppliers${query}`);
  return { items: data, meta };
}

export const supplierService = {
  getMyProfile: () => apiClient.get<SupplierProfile>("/api/suppliers/me"),
  getMyRevenueAnalytics: () => apiClient.get<RevenueAnalytics>("/api/suppliers/me/analytics/revenue"),
  getMyFleetPerformance: (period: AnalyticsPeriod) =>
    apiClient.get<FleetPerformance>(`/api/suppliers/me/analytics/fleet?period=${period}`),
  updateMyProfile: (input: UpdateSupplierProfileInput) =>
    apiClient.put<SupplierProfile>("/api/suppliers/me", input),
  setAvailability: (isAvailable: boolean) =>
    apiClient.patch<SupplierProfile>("/api/suppliers/me/availability", { isAvailable }),

  // Admin verification workflow (backend Step 5)
  listForAdmin,
  approve: (id: string) => apiClient.post<SupplierProfile>(`/api/suppliers/${id}/approve`),
  reject: (id: string, notes: string) =>
    apiClient.post<SupplierProfile>(`/api/suppliers/${id}/reject`, { notes }),
  suspend: (id: string) => apiClient.patch<SupplierProfile>(`/api/admin/suppliers/${id}/suspend`),
  unsuspend: (id: string) => apiClient.patch<SupplierProfile>(`/api/admin/suppliers/${id}/unsuspend`),
};
