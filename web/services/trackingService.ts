import { apiClient } from "./apiClient";
import type { LiveLocation } from "@/types/tracking";

export const trackingService = {
  get: (orderId: string) => apiClient.get<LiveLocation>(`/api/orders/${orderId}/tracking`),
  setSharing: (orderId: string, enabled: boolean, point?: { latitude: number; longitude: number }) =>
    apiClient.post<{ enabled: boolean }>(`/api/orders/${orderId}/tracking`, { enabled, ...point }),
  update: (orderId: string, point: { latitude: number; longitude: number }) =>
    apiClient.put<{ updated: boolean }>(`/api/orders/${orderId}/tracking/location`, point),
};
