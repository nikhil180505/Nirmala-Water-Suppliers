import { apiClient } from "./apiClient";
import type { Order } from "@/types/order";
import type { CreateTankerRequestInput, IncomingOffer, RequestAvailabilityEstimate, TankerBookingGroup, TankerRequest } from "@/types/tankerRequest";

export const tankerRequestService = {
  estimate: (input: { capacityId: string; waterTypeId: string; addressId: string; quantity: number }) =>
    apiClient.post<RequestAvailabilityEstimate>("/api/tanker-requests/estimate", input),
  create: (input: CreateTankerRequestInput) => apiClient.post<TankerBookingGroup>("/api/tanker-requests", input),
  getMine: () => apiClient.get<TankerRequest[]>("/api/tanker-requests/mine"),
  getById: (id: string) => apiClient.get<TankerRequest>(`/api/tanker-requests/${id}`),
  cancel: (id: string) => apiClient.post<TankerRequest>(`/api/tanker-requests/${id}/cancel`),
  getIncoming: () => apiClient.get<IncomingOffer[]>("/api/tanker-requests/incoming"),
  accept: (offerId: string) => apiClient.post<Order>(`/api/tanker-requests/offers/${offerId}/accept`),
  reject: (offerId: string) => apiClient.post(`/api/tanker-requests/offers/${offerId}/reject`),
};
