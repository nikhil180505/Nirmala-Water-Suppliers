import { Router } from "express";
import {
  getMyProfile,
  getMyRevenueAnalytics,
  getMyFleetPerformance,
  updateMyProfile,
  setMyAvailability,
  getSupplierById,
  listSuppliers,
  approveSupplier,
  rejectSupplier,
  suspendSupplier,
  unsuspendSupplier,
} from "../controllers/supplier.controller";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import {
  updateSupplierProfileSchema,
  supplierIdParamSchema,
  listSuppliersQuerySchema,
  rejectSupplierSchema,
  supplierAvailabilitySchema,
} from "../validators/supplier.validators";
import { fleetPerformanceQuerySchema } from "../validators/analytics.validators";

export const supplierRouter = Router();

// --- Supplier self-service ---
supplierRouter.get("/me", authenticate, requireRole("SUPPLIER"), getMyProfile);
supplierRouter.get("/me/analytics/revenue", authenticate, requireRole("SUPPLIER"), getMyRevenueAnalytics);
supplierRouter.get("/me/analytics/fleet", authenticate, requireRole("SUPPLIER"), validate(fleetPerformanceQuerySchema), getMyFleetPerformance);
supplierRouter.put(
  "/me",
  authenticate,
  requireRole("SUPPLIER"),
  validate(updateSupplierProfileSchema),
  updateMyProfile
);
supplierRouter.patch("/me/availability", authenticate, requireRole("SUPPLIER"), validate(supplierAvailabilitySchema), setMyAvailability);

// --- Admin verification workflow ---
supplierRouter.get(
  "/",
  authenticate,
  requireRole("ADMIN"),
  validate(listSuppliersQuerySchema),
  listSuppliers
);
supplierRouter.post(
  "/:id/approve",
  authenticate,
  requireRole("ADMIN"),
  validate(supplierIdParamSchema),
  approveSupplier
);
supplierRouter.post(
  "/:id/reject",
  authenticate,
  requireRole("ADMIN"),
  validate(rejectSupplierSchema),
  rejectSupplier
);
supplierRouter.post(
  "/:id/suspend",
  authenticate,
  requireRole("ADMIN"),
  validate(supplierIdParamSchema),
  suspendSupplier
);
supplierRouter.post(
  "/:id/unsuspend",
  authenticate,
  requireRole("ADMIN"),
  validate(supplierIdParamSchema),
  unsuspendSupplier
);

// --- Public lookup (must come after "/", "/me" and the admin routes so
//     Express doesn't try to match "me" as an :id param) ---
supplierRouter.get("/:id", validate(supplierIdParamSchema), getSupplierById);
