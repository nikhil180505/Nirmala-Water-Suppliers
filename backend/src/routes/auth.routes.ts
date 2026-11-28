import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  getMe,
  updatePhone,
  changePassword,
  updateProfile,
  updateAvatar,
  forgotPassword,
  resetPassword,
  getRecoveryStatus,
} from "../controllers/auth.controller";
import { authenticate } from "../middleware/authenticate";
import { validate } from "../middleware/validate";
import {
  registerSchema,
  loginSchema,
  updatePhoneSchema,
  changePasswordSchema,
  updateProfileSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../validators/auth.validators";
import { authRateLimiter } from "../middleware/authRateLimiter";
import { uploadAvatar, validateAvatarContent } from "../middleware/upload";

export const authRouter = Router();

authRouter.post("/register", authRateLimiter, validate(registerSchema), register);
authRouter.post("/login", authRateLimiter, validate(loginSchema), login);
authRouter.get("/recovery-status", getRecoveryStatus);
authRouter.post("/forgot-password", authRateLimiter, validate(forgotPasswordSchema), forgotPassword);
authRouter.post("/reset-password", authRateLimiter, validate(resetPasswordSchema), resetPassword);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", logout);
authRouter.get("/me", authenticate, getMe);
authRouter.put("/phone", authenticate, validate(updatePhoneSchema), updatePhone);
authRouter.post("/change-password", authenticate, validate(changePasswordSchema), changePassword);
authRouter.put("/profile", authenticate, validate(updateProfileSchema), updateProfile);
authRouter.post("/avatar", authenticate, uploadAvatar, validateAvatarContent, updateAvatar);
