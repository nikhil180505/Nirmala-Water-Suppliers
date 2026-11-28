import { apiClient } from "./apiClient";
import type { AuthResponse, AuthUser, LoginInput, RegisterInput } from "@/types/auth";

export const authService = {
  register: (input: RegisterInput) => apiClient.post<AuthResponse>("/api/auth/register", input),
  login: (input: LoginInput) => apiClient.post<AuthResponse>("/api/auth/login", input),
  refresh: () => apiClient.post<{ accessToken: string }>("/api/auth/refresh"),
  logout: () => apiClient.post<{ message?: string }>("/api/auth/logout"),
  // GET /api/auth/me responds with { data: { user } } — unwrap it so callers
  // get the AuthUser itself. (Previously the wrapper object was stored as the
  // user, so user.role was undefined after every page refresh and role-gated
  // pages like /supplier and /admin redirected away.)
  me: async () => (await apiClient.get<{ user: AuthUser }>("/api/auth/me")).user,
  updatePhone: (phone: string, currentPassword: string) =>
    apiClient.put<{ user: AuthUser }>("/api/auth/phone", { phone, currentPassword }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiClient.post<{ message: string }>("/api/auth/change-password", { currentPassword, newPassword }),
  updateProfile: (data: { name?: string; businessName?: string }) =>
    apiClient.put<{ user: AuthUser }>("/api/auth/profile", data),
  uploadAvatar: (formData: FormData) =>
    apiClient.post<{ user: AuthUser }>("/api/auth/avatar", formData),
  getRecoveryStatus: () =>
    apiClient.get<{ configured: boolean; provider: string }>("/api/auth/recovery-status"),
  forgotPassword: (phone: string) =>
    apiClient.post<{ success: boolean; message: string; resendCooldownSeconds: number }>("/api/auth/forgot-password", { phone }),
  resetPassword: (data: { phone: string; otp: string; newPassword: string }) =>
    apiClient.post<{ success: boolean; message: string }>("/api/auth/reset-password", data),
};
