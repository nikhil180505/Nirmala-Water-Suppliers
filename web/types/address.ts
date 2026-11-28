export interface Address {
  id: string;
  customerId: string;
  label: string;
  formattedAddress: string;
  landmark: string | null;
  latitude: string; // Decimal — see utils/decimal.ts
  longitude: string; // Decimal
  isDefault: boolean;
  isSaved: boolean;
  locationAccuracyMeters: string | null;
  locationCapturedAt: string | null;
  preferredCapacityId?: string | null;
  preferredWaterTypeId?: string | null;
  preferredCapacity?: { id: string; label: string; liters: number } | null;
  preferredWaterType?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAddressInput {
  label: string;
  formattedAddress: string;
  landmark?: string;
  latitude: number;
  longitude: number;
  locationAccuracyMeters?: number;
  locationCapturedAt?: string;
  isDefault?: boolean;
  preferredCapacityId?: string | null;
  preferredWaterTypeId?: string | null;
}
