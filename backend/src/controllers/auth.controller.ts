import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import {
  registerUser,
  loginUser,
  refreshAuthTokens,
  getCurrentUser,
  updatePhoneNumber,
  changePassword as changeUserPassword,
  updateProfile as updateUserProfile,
  updateAvatar as updateUserAvatar,
} from "../services/auth.service";
import { setRefreshTokenCookie, clearRefreshTokenCookie, REFRESH_COOKIE_NAME } from "../utils/cookies";
import { whatsappService } from "../services/whatsapp.service";
import { passwordRecoveryService } from "../services/passwordRecovery.service";

// POST /api/auth/register
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await registerUser(req.body);
  setRefreshTokenCookie(res, refreshToken);
  res.status(201).json({ success: true, data: { user, accessToken } });
});

// POST /api/auth/login
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await loginUser(req.body);
  setRefreshTokenCookie(res, refreshToken);
  res.status(200).json({ success: true, data: { user, accessToken } });
});

// POST /api/auth/refresh
// Reads the refresh token from the httpOnly cookie (never from the body —
// it should never be readable/settable by client-side JS).
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!token) {
    throw AppError.unauthorized("Refresh token missing.");
  }

  const { accessToken, refreshToken } = await refreshAuthTokens(token);
  setRefreshTokenCookie(res, refreshToken);
  res.status(200).json({ success: true, data: { accessToken } });
});

// POST /api/auth/logout
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  clearRefreshTokenCookie(res);
  res.status(200).json({ success: true, message: "Logged out successfully." });
});

// GET /api/auth/me — requires `authenticate` middleware (see route).
// Exists specifically because /auth/refresh only returns a fresh access
// token, not the user — a client restoring a session on page load (from
// the httpOnly refresh cookie) needs a way to find out WHO that token
// belongs to.
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const user = await getCurrentUser(req.user.userId);
  res.status(200).json({ success: true, data: { user } });
});

// PUT /api/auth/phone — requires an authenticated session and current password.
export const updatePhone = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const user = await updatePhoneNumber(req.user.userId, req.body);
  res.status(200).json({ success: true, data: { user } });
});

// POST /api/auth/change-password
export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  await changeUserPassword(req.user.userId, req.body);
  res.status(200).json({ success: true, message: "Password updated successfully." });
});

// PUT /api/auth/profile
export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const user = await updateUserProfile(req.user.userId, req.body);
  res.status(200).json({ success: true, data: { user } });
});

// POST /api/auth/avatar
export const updateAvatar = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  if (!req.file) throw AppError.badRequest("Avatar image is required.");
  const user = await updateUserAvatar(req.user.userId, req.file.buffer);
  res.status(200).json({ success: true, data: { user } });
});

// GET /api/auth/recovery-status
export const getRecoveryStatus = asyncHandler(async (_req: Request, res: Response) => {
  const status = whatsappService.getStatus();
  res.status(200).json({ success: true, data: status });
});

// POST /api/auth/forgot-password
export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const result = await passwordRecoveryService.requestPasswordResetOtp(req.body.phone);
  res.status(200).json(result);
});

// POST /api/auth/reset-password
export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const result = await passwordRecoveryService.resetPasswordWithOtp(req.body);
  res.status(200).json(result);
});
