export type SupplierVerificationStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface SupplierRatingSummary {
  averageRating: number;
  totalReviews: number;
}

export interface SupplierProfile {
  id: string;
  userId?: string;
  userStatus?: "ACTIVE" | "SUSPENDED";
  businessName: string;
  verificationStatus: SupplierVerificationStatus;
  isAvailable: boolean;
  verificationNotes: string | null;
  email: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  rating: SupplierRatingSummary;
}

export interface UpdateSupplierProfileInput {
  businessName: string;
  latitude?: number;
  longitude?: number;
}
