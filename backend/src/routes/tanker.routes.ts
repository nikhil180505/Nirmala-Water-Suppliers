import { Router } from "express";
import {
  getCapacities,
  createCapacity,
  updateCapacity,
  getWaterTypes,
  getNearbyMarketplaceOptions,
  createWaterType,
  updateWaterType,
  createTanker,
  getMyTankers,
  getTankerById,
  updateTanker,
  setAvailability,
  listTankers,
  approveTanker,
  rejectTanker,
  getTankerApprovalHistory,
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  getPricingQuote,
} from "../controllers/tanker.controller";
import { authenticate } from "../middleware/authenticate";
import { optionalAuthenticate } from "../middleware/optionalAuthenticate";
import { tankerPhotoRouter } from "./tankerPhoto.routes";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import {
  createTankerSchema,
  updateTankerSchema,
  tankerIdParamSchema,
  setAvailabilitySchema,
  listTankersQuerySchema,
  rejectTankerSchema,
  createCapacitySchema,
  updateCapacitySchema,
  createWaterTypeSchema,
  updateWaterTypeSchema,
  createPricingRuleSchema,
  updatePricingRuleSchema,
  pricingQuoteQuerySchema,
  marketplaceOptionsQuerySchema,
} from "../validators/tanker.validators";

export const tankerRouter = Router();

tankerRouter.get("/pricing/quote", validate(pricingQuoteQuerySchema), getPricingQuote);
tankerRouter.get("/pricing", authenticate, requireRole("ADMIN"), listPricingRules);
tankerRouter.post("/pricing", authenticate, requireRole("ADMIN"), validate(createPricingRuleSchema), createPricingRule);
tankerRouter.put("/pricing/:id", authenticate, requireRole("ADMIN"), validate(updatePricingRuleSchema), updatePricingRule);

// --- Public lookups (must be registered before "/:id"). optionalAuthenticate
//     so an ADMIN caller sees inactive entries too (role-branched inside
//     the controller), while everyone else still works without a token. ---
tankerRouter.get("/capacities", optionalAuthenticate, getCapacities);
tankerRouter.post(
  "/capacities",
  authenticate,
  requireRole("ADMIN"),
  validate(createCapacitySchema),
  createCapacity
);
tankerRouter.put(
  "/capacities/:id",
  authenticate,
  requireRole("ADMIN"),
  validate(updateCapacitySchema),
  updateCapacity
);

tankerRouter.get("/water-types", optionalAuthenticate, getWaterTypes);
tankerRouter.get("/marketplace-options", optionalAuthenticate, validate(marketplaceOptionsQuerySchema), getNearbyMarketplaceOptions);
tankerRouter.post(
  "/water-types",
  authenticate,
  requireRole("ADMIN"),
  validate(createWaterTypeSchema),
  createWaterType
);
tankerRouter.put(
  "/water-types/:id",
  authenticate,
  requireRole("ADMIN"),
  validate(updateWaterTypeSchema),
  updateWaterType
);

// --- Supplier self-service (also before "/:id") ---
tankerRouter.get("/mine", authenticate, requireRole("SUPPLIER"), getMyTankers);
tankerRouter.post(
  "/",
  authenticate,
  requireRole("SUPPLIER"),
  validate(createTankerSchema),
  createTanker
);

// --- Public browsing / admin review queue (same endpoint, role-branched
//     inside the controller — see tanker.controller.ts) ---
tankerRouter.get(
  "/",
  optionalAuthenticate,
  validate(listTankersQuerySchema),
  listTankers
);
tankerRouter.post(
  "/:id/approve",
  authenticate,
  requireRole("ADMIN"),
  validate(tankerIdParamSchema),
  approveTanker
);
tankerRouter.post(
  "/:id/reject",
  authenticate,
  requireRole("ADMIN"),
  validate(rejectTankerSchema),
  rejectTanker
);
tankerRouter.get(
  "/:id/approval-history",
  authenticate,
  requireRole("ADMIN"),
  validate(tankerIdParamSchema),
  getTankerApprovalHistory
);

// --- Owner actions on a specific tanker ---
tankerRouter.put(
  "/:id",
  authenticate,
  requireRole("SUPPLIER"),
  validate(updateTankerSchema),
  updateTanker
);
tankerRouter.patch(
  "/:id/availability",
  authenticate,
  requireRole("SUPPLIER"),
  validate(setAvailabilitySchema),
  setAvailability
);

// --- Photos (nested router; auth/role checks live inside it per action) ---
tankerRouter.use("/:id/photos", tankerPhotoRouter);

// --- Generic read-by-id last: optional auth, since visibility depends on
//     who's asking (public/owner/admin), handled inside the service ---
tankerRouter.get("/:id", optionalAuthenticate, validate(tankerIdParamSchema), getTankerById);
