export interface TankerCapacity {
  id: string;
  label: string;
  liters: number;
  isActive: boolean;
  displayOrder: number;
}

export interface WaterType {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
}

export interface TankerPhoto {
  id: string;
  photoUrl: string;
  displayOrder: number;
  isPrimary: boolean;
}

export interface TankerSupplierSummary {
  id: string;
  businessName: string;
  verificationStatus: "PENDING" | "APPROVED" | "REJECTED";
  latitude?: number | string | null;
  longitude?: number | string | null;
  // Present on order payloads so the customer can contact their supplier.
  user?: { phone: string | null };
  rating?: { average: number; count: number };
  reviews?: { rating: number; comment: string | null; createdAt: string }[];
}

export type TankerStatus = "PENDING_APPROVAL" | "ACTIVE" | "INACTIVE" | "REJECTED" | "RETIRED";

export interface TankerApprovalHistoryEntry {
  id: string;
  action: "APPROVED" | "REJECTED" | "RETIRED";
  previousStatus: TankerStatus;
  newStatus: TankerStatus;
  reason: string | null;
  createdAt: string;
  actor: { id: string; email: string | null; phone: string | null };
}

export interface Tanker {
  id: string;
  supplierId: string;
  registrationNumber: string;
  capacityId: string;
  waterTypeId: string;
  price: string; // Decimal — see utils/decimal.ts
  description: string | null;
  status: TankerStatus;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  capacity: TankerCapacity;
  waterType: WaterType;
  supplier: TankerSupplierSummary;
  tankerPhotos: TankerPhoto[];
}

export interface CreateTankerInput {
  registrationNumber: string;
  capacityId?: string;
  capacityLiters?: number;
  waterTypeId: string;
  description?: string;
}

export interface TankerPricingQuote {
  pricingRuleId: string;
  capacityId: string;
  capacityLabel: string;
  waterTypeId: string;
  waterTypeName: string;
  tankerPrice: number;
  deliveryCharge: number;
  totalAmount: number;
}

export interface TankerPricingRule {
  id: string;
  capacityId: string;
  waterTypeId: string;
  tankerPrice: string;
  deliveryCharge: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  capacity: TankerCapacity;
  waterType: WaterType;
  history: Array<{ id: string; tankerPrice: string; deliveryCharge: string; isActive: boolean; changedByUserId: string; createdAt: string }>;
}

export type TankerSortOption = "price_asc" | "price_desc" | "newest";

export interface BrowseTankersParams {
  capacityId?: string;
  waterTypeId?: string;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: TankerSortOption;
  page?: number;
  limit?: number;
}
