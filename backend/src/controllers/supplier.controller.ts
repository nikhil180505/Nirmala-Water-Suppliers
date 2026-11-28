import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import { resolvePagination } from "../utils/pagination";
import * as supplierService from "../services/supplier.service";

// GET /api/suppliers/me — the logged-in supplier's own full profile
export const getMyProfile = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const supplier = await supplierService.getMyProfile(req.user.userId);
  res.status(200).json({ success: true, data: supplier });
});

export const getMyRevenueAnalytics = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const analytics = await supplierService.getMyRevenueAnalytics(req.user.userId);
  res.status(200).json({ success: true, data: analytics });
});

export const getMyFleetPerformance = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const { period } = req.query as { period: "daily" | "weekly" | "monthly" | "yearly" };
  const data = await supplierService.getMyFleetPerformance(req.user.userId, period);
  res.status(200).json({ success: true, data });
});

// PUT /api/suppliers/me — update own profile
export const updateMyProfile = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const supplier = await supplierService.updateMyProfile(req.user.userId, req.body);
  res.status(200).json({ success: true, data: supplier });
});

export const setMyAvailability = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const supplier = await supplierService.setMyAvailability(req.user.userId, req.body.isAvailable);
  res.status(200).json({ success: true, data: supplier });
});

// GET /api/suppliers/:id — public, approved-only view
export const getSupplierById = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.getPublicSupplierProfile(req.params.id);
  res.status(200).json({ success: true, data: supplier });
});

// GET /api/suppliers — admin: list all suppliers, optionally filtered by status
export const listSuppliers = asyncHandler(async (req: Request, res: Response) => {
  const { status, page: rawPage, limit: rawLimit } = req.query as {
    status?: "PENDING" | "APPROVED" | "REJECTED";
    page?: number;
    limit?: number;
  };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await supplierService.listSuppliersForAdmin({ status, page, limit, skip, take });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// POST /api/suppliers/:id/approve — admin only
export const approveSupplier = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.approveSupplier(req.params.id);
  res.status(200).json({ success: true, data: supplier });
});

// POST /api/suppliers/:id/reject — admin only
export const rejectSupplier = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.rejectSupplier(req.params.id, req.body.notes);
  res.status(200).json({ success: true, data: supplier });
});

// POST /api/suppliers/:id/suspend — admin only
export const suspendSupplier = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.suspendSupplier(req.params.id);
  res.status(200).json({ success: true, data: supplier });
});

// POST /api/suppliers/:id/unsuspend — admin only
export const unsuspendSupplier = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.unsuspendSupplier(req.params.id);
  res.status(200).json({ success: true, data: supplier });
});
