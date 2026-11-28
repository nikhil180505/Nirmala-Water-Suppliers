export type UserRole = "CUSTOMER" | "SUPPLIER" | "ADMIN";

// Matches SafeUser in backend/src/services/auth.service.ts — never
// includes passwordHash, which the backend never sends anyway.
export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  avatarUrl?: string | null;
  name?: string | null;
  businessName?: string | null;
  verificationStatus?: string | null;
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
}

export interface RegisterInput {
  email?: string;
  phone: string;
  password: string;
  role: "CUSTOMER" | "SUPPLIER";
  name: string;
}

export interface LoginInput {
  identifier: string;
  password: string;
}
