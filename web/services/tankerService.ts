import { apiClient } from "./apiClient";
import type { PaginationMeta } from "@/types/api";
import type {
  BrowseTankersParams,
  CreateTankerInput,
  Tanker,
  TankerCapacity,
  TankerStatus,
  TankerApprovalHistoryEntry,
  TankerPricingQuote,
  TankerPricingRule,
  WaterType,
} from "@/types/tanker";

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

async function browseTankers(
  params: BrowseTankersParams
): Promise<{ items: Tanker[]; meta: PaginationMeta }> {
  const query = buildQueryString({
    capacityId: params.capacityId,
    waterTypeId: params.waterTypeId,
    minPrice: params.minPrice,
    maxPrice: params.maxPrice,
    sortBy: params.sortBy,
    page: params.page,
    limit: params.limit,
  });

  const { data, meta } = await apiClient.getWithMeta<Tanker[]>(`/api/tankers${query}`);
  return { items: data, meta };
}

export interface AdminListTankersParams {
  status?: TankerStatus;
  page?: number;
  limit?: number;
  supplierId?: string;
}

export interface NearbyMarketplaceOptions {
  capacities: TankerCapacity[];
  waterTypes: WaterType[];
  pairs: {
    capacityId: string;
    waterTypeId: string;
    available?: boolean;
    activeTankerCount?: number;
    availableTankerCount?: number;
  }[];
}

// Same GET /api/tankers endpoint as browseTankers — the backend
// role-branches on the JWT (ADMIN gets the full review queue with any
// status; anyone else gets public ACTIVE-only browsing). See backend
// tanker.controller.ts's getTankerById-style role check.
async function listForAdmin(
  statusOrParams?: TankerStatus | AdminListTankersParams
): Promise<{ items: Tanker[]; meta: PaginationMeta }> {
  const params: AdminListTankersParams =
    typeof statusOrParams === "string"
      ? { status: statusOrParams }
      : statusOrParams ?? {};

  const query = buildQueryString({
    status: params.status,
    page: params.page,
    limit: params.limit,
    supplierId: params.supplierId,
  });
  const { data, meta } = await apiClient.getWithMeta<Tanker[]>(`/api/tankers${query}`);
  return { items: data, meta };
}

export const tankerService = {
  getCapacities: () => apiClient.get<TankerCapacity[]>("/api/tankers/capacities"),
  getWaterTypes: () => apiClient.get<WaterType[]>("/api/tankers/water-types"),
  getNearbyMarketplaceOptions: (latitude: number, longitude: number): Promise<NearbyMarketplaceOptions> =>
    apiClient.get<NearbyMarketplaceOptions>(
      `/api/tankers/marketplace-options${buildQueryString({ latitude, longitude })}`
    ),
  getById: (id: string) => apiClient.get<Tanker>(`/api/tankers/${id}`),
  getPricingQuote: (capacityId: string, waterTypeId: string): Promise<TankerPricingQuote> =>
    apiClient.get<TankerPricingQuote>(
      `/api/tankers/pricing/quote${buildQueryString({ capacityId, waterTypeId })}`
    ),
  browse: browseTankers,

  // Supplier self-service (backend Step 6)
  getMine: () => apiClient.get<Tanker[]>("/api/tankers/mine"),
  create: (input: CreateTankerInput) => apiClient.post<Tanker>("/api/tankers", input),
  setAvailability: (id: string, isActive: boolean) =>
    apiClient.patch<Tanker>(`/api/tankers/${id}/availability`, { isActive }),

  // Admin review queue (backend Step 6)
  listForAdmin,
  approve: (id: string) => apiClient.post<Tanker>(`/api/tankers/${id}/approve`),
  reject: (id: string, notes: string) => apiClient.post<Tanker>(`/api/tankers/${id}/reject`, { notes }),
  getApprovalHistory: (id: string) => apiClient.get<TankerApprovalHistoryEntry[]>(`/api/tankers/${id}/approval-history`),
  listPricingRules: async () => {
    try {
      return await apiClient.get<TankerPricingRule[]>("/api/tankers/pricing");
    } catch {
      return [];
    }
  },
  createPricingRule: (input: { capacityId: string; waterTypeId: string; tankerPrice: number; deliveryCharge?: number }) =>
    apiClient.post<TankerPricingRule>("/api/tankers/pricing", input),
  updatePricingRule: (id: string, input: Partial<{ tankerPrice: number; deliveryCharge: number; isActive: boolean }>) =>
    apiClient.put<TankerPricingRule>(`/api/tankers/pricing/${id}`, input),

  // Admin capacity/water-type ("pricing") management (backend Step 12).
  // getCapacities/getWaterTypes above already return inactive entries too
  // when called with an ADMIN token — the backend branches on role
  // server-side, same endpoint either way.
  createCapacity: (input: { label: string; liters: number; displayOrder?: number }) =>
    apiClient.post<TankerCapacity>("/api/tankers/capacities", input),
  updateCapacity: (
    id: string,
    input: Partial<{ label: string; liters: number; displayOrder: number; isActive: boolean }>
  ) => apiClient.put<TankerCapacity>(`/api/tankers/capacities/${id}`, input),
  createWaterType: (input: { name: string; description?: string; displayOrder?: number }) =>
    apiClient.post<WaterType>("/api/tankers/water-types", input),
  updateWaterType: (
    id: string,
    input: Partial<{ name: string; description: string; displayOrder: number; isActive: boolean }>
  ) => apiClient.put<WaterType>(`/api/tankers/water-types/${id}`, input),
};
