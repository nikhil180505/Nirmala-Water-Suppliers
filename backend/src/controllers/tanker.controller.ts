import { Request, Response } from "express";
import { TankerStatus } from "@prisma/client";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import { resolvePagination } from "../utils/pagination";
import * as tankerService from "../services/tanker.service";
import * as pricingService from "../services/tankerPricing.service";

// GET /api/tankers/capacities — customers see globally supported inventory;
// suppliers see configured active options; ADMIN sees inactive rows too.
export const getCapacities = asyncHandler(async (req: Request, res: Response) => {
  const isAdmin = req.user?.role === "ADMIN";
  const isSupplier = req.user?.role === "SUPPLIER";
  const capacities = await tankerService.listCapacities(isAdmin, isSupplier);
  res.status(200).json({ success: true, data: capacities });
});

// POST /api/tankers/capacities — ADMIN only
export const createCapacity = asyncHandler(async (req: Request, res: Response) => {
  const capacity = await tankerService.createCapacity(req.body);
  res.status(201).json({ success: true, data: capacity });
});

// PUT /api/tankers/capacities/:id — ADMIN only
export const updateCapacity = asyncHandler(async (req: Request, res: Response) => {
  const capacity = await tankerService.updateCapacity(req.params.id, req.body);
  res.status(200).json({ success: true, data: capacity });
});

// GET /api/tankers/water-types — role-specific options; see getCapacities.
export const getWaterTypes = asyncHandler(async (req: Request, res: Response) => {
  const isAdmin = req.user?.role === "ADMIN";
  const isSupplier = req.user?.role === "SUPPLIER";
  const waterTypes = await tankerService.listWaterTypes(isAdmin, isSupplier);
  res.status(200).json({ success: true, data: waterTypes });
});

// GET /api/tankers/marketplace-options?latitude=&longitude=
export const getNearbyMarketplaceOptions = asyncHandler(async (req: Request, res: Response) => {
  const { latitude, longitude } = req.query as unknown as { latitude: number; longitude: number };
  const options = await tankerService.listNearbyMarketplaceOptions(latitude, longitude);
  res.status(200).json({ success: true, data: options });
});

export const listPricingRules = asyncHandler(async (_req: Request, res: Response) => {
  const rules = await pricingService.listPricingRules();
  res.status(200).json({ success: true, data: rules });
});

export const createPricingRule = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const rule = await pricingService.createPricingRule(req.user.userId, req.body);
  res.status(201).json({ success: true, data: rule });
});

export const updatePricingRule = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const rule = await pricingService.updatePricingRule(req.user.userId, req.params.id, req.body);
  res.status(200).json({ success: true, data: rule });
});

export const getPricingQuote = asyncHandler(async (req: Request, res: Response) => {
  const { capacityId, waterTypeId } = req.query as { capacityId: string; waterTypeId: string };
  const quote = await pricingService.getQuoteForPair(capacityId, waterTypeId);
  res.status(200).json({ success: true, data: quote });
});

// POST /api/tankers/water-types — ADMIN only
export const createWaterType = asyncHandler(async (req: Request, res: Response) => {
  const waterType = await tankerService.createWaterType(req.body);
  res.status(201).json({ success: true, data: waterType });
});

// PUT /api/tankers/water-types/:id — ADMIN only
export const updateWaterType = asyncHandler(async (req: Request, res: Response) => {
  const waterType = await tankerService.updateWaterType(req.params.id, req.body);
  res.status(200).json({ success: true, data: waterType });
});

// POST /api/tankers — SUPPLIER only
export const createTanker = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const tanker = await tankerService.createTanker(req.user.userId, req.body);
  res.status(201).json({ success: true, data: tanker });
});

// GET /api/tankers/mine — SUPPLIER only
export const getMyTankers = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const tankers = await tankerService.getMyTankers(req.user.userId);
  res.status(200).json({ success: true, data: tankers });
});

// GET /api/tankers/:id — public (ACTIVE only) / owner supplier / admin
export const getTankerById = asyncHandler(async (req: Request, res: Response) => {
  const requester = req.user
    ? { userId: req.user.userId, role: req.user.role }
    : undefined;
  const tanker = await tankerService.getTankerById(req.params.id, requester);
  res.status(200).json({ success: true, data: tanker });
});

// PUT /api/tankers/:id — SUPPLIER (owner only)
export const updateTanker = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const tanker = await tankerService.updateTanker(req.user.userId, req.params.id, req.body);
  res.status(200).json({ success: true, data: tanker });
});

// PATCH /api/tankers/:id/availability — SUPPLIER (owner only)
export const setAvailability = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const tanker = await tankerService.setAvailability(
    req.user.userId,
    req.params.id,
    req.body.isActive
  );
  res.status(200).json({ success: true, data: tanker });
});

// GET /api/tankers — public browsing for everyone; admins additionally get
// the full review queue (any status, filterable by supplier) via the same
// endpoint. Which behavior applies is decided here from the verified JWT
// role, never from a client-supplied query param.
export const listTankers = asyncHandler(async (req: Request, res: Response) => {
  const {
    status,
    supplierId,
    capacityId,
    waterTypeId,
    minPrice,
    maxPrice,
    sortBy,
    page: rawPage,
    limit: rawLimit,
  } = req.query as {
    status?: TankerStatus;
    supplierId?: string;
    capacityId?: string;
    waterTypeId?: string;
    minPrice?: number;
    maxPrice?: number;
    sortBy?: "price_asc" | "price_desc" | "newest";
    page?: number;
    limit?: number;
  };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result =
    req.user?.role === "ADMIN"
      ? await tankerService.listTankersForAdmin({ status, supplierId, page, limit, skip, take })
      : await tankerService.browseTankers({
          capacityId,
          waterTypeId,
          minPrice,
          maxPrice,
          sortBy,
          page,
          limit,
          skip,
          take,
        });

  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// POST /api/tankers/:id/approve — ADMIN only
export const approveTanker = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const tanker = await tankerService.approveTanker(req.params.id, req.user.userId);
  res.status(200).json({ success: true, data: tanker });
});

// POST /api/tankers/:id/reject — ADMIN only
export const rejectTanker = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const tanker = await tankerService.rejectTanker(req.params.id, req.body.notes, req.user.userId);
  res.status(200).json({ success: true, data: tanker });
});

export const getTankerApprovalHistory = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const history = await tankerService.listTankerApprovalHistory(req.params.id);
  res.status(200).json({ success: true, data: history });
});
