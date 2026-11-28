import { Request, Response } from "express";
import { OrderStatus, TankerRequestStatus } from "@prisma/client";
import { asyncHandler } from "../utils/asyncHandler";
import { resolvePagination } from "../utils/pagination";
import * as adminService from "../services/admin.service";
import * as supplierService from "../services/supplier.service";
import { AppError } from "../utils/AppError";

// GET /api/admin/dashboard
export const getDashboard = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await adminService.getDashboardStats();
  res.status(200).json({ success: true, data: stats });
});

export const getRevenueAnalytics = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json({ success: true, data: await adminService.getRevenueAnalytics() });
});

export const getFleetPerformance = asyncHandler(async (req: Request, res: Response) => {
  const { period, tankerId } = req.query as { period: "daily" | "weekly" | "monthly" | "yearly"; tankerId?: string };
  res.status(200).json({ success: true, data: await adminService.getFleetPerformance(period, tankerId) });
});

// GET /api/admin/customers
export const listCustomers = asyncHandler(async (req: Request, res: Response) => {
  const { page: rawPage, limit: rawLimit } = req.query as { page?: number; limit?: number };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await adminService.listCustomers({ page, limit, skip, take });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// GET /api/admin/customers/:id
export const getCustomerById = asyncHandler(async (req: Request, res: Response) => {
  const customer = await adminService.getCustomerById(req.params.id);
  res.status(200).json({ success: true, data: customer });
});

export const setCustomerPremiumPaymentTerm = asyncHandler(async (req: Request, res: Response) => {
  const customer = await adminService.setCustomerPremiumPaymentTerm(req.params.id, req.body);
  res.status(200).json({ success: true, data: customer });
});

export const getPremiumReceivables = asyncHandler(async (req: Request, res: Response) => {
  const { page: rawPage, limit: rawLimit, search } = req.query as { page?: number; limit?: number; search?: string };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });
  const result = await adminService.getPremiumReceivables({ page, limit, skip, take, search });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

export const getPremiumCustomerLedger = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ success: true, data: await adminService.getPremiumCustomerLedger(req.params.id) });
});

export const recordPremiumCustomerPayment = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const payment = await adminService.recordPremiumPayment({
    ...req.body,
    customerId: req.params.id,
    recordedByUserId: req.user.userId,
    paymentDate: req.body.paymentDate ? new Date(req.body.paymentDate) : undefined,
  });
  res.status(201).json({ success: true, data: payment });
});

export const generatePremiumCustomerInvoice = asyncHandler(async (req: Request, res: Response) => {
  const invoice = await adminService.generatePremiumInvoice({
    ...req.body,
    customerId: req.params.id,
    periodStart: new Date(req.body.periodStart),
    periodEnd: new Date(req.body.periodEnd),
  });
  res.status(201).json({ success: true, data: invoice });
});

export const getDeliveryCapacityConfig = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json({ success: true, data: await adminService.getDeliveryCapacityConfig() });
});

export const updateDeliveryCapacityConfig = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const config = await adminService.updateDeliveryCapacityConfig({ ...req.body, updatedByUserId: req.user.userId });
  res.status(200).json({ success: true, data: config });
});

// GET /api/admin/orders
export const listAllOrders = asyncHandler(async (req: Request, res: Response) => {
  const { status, customerId, supplierId, page: rawPage, limit: rawLimit } = req.query as {
    status?: OrderStatus;
    customerId?: string;
    supplierId?: string;
    page?: number;
    limit?: number;
  };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await adminService.listAllOrders({
    status,
    customerId,
    supplierId,
    page,
    limit,
    skip,
    take,
  });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// PATCH /api/admin/users/:id/suspend
export const suspendUser = asyncHandler(async (req: Request, res: Response) => {
  const user = await adminService.suspendUser(req.params.id);
  res.status(200).json({ success: true, data: user });
});

// PATCH /api/admin/users/:id/unsuspend
export const unsuspendUser = asyncHandler(async (req: Request, res: Response) => {
  const user = await adminService.unsuspendUser(req.params.id);
  res.status(200).json({ success: true, data: user });
});

// GET /api/admin/requests
export const listBroadcastRequests = asyncHandler(async (req: Request, res: Response) => {
  const { status, customerId, page: rawPage, limit: rawLimit } = req.query as {
    status?: TankerRequestStatus;
    customerId?: string;
    page?: number;
    limit?: number;
  };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await adminService.listBroadcastRequests({
    status,
    customerId,
    page,
    limit,
    skip,
    take,
  });
  res.status(200).json({ success: true, data: result.items, meta: result.meta, counts: result.counts });
});

// PATCH /api/admin/suppliers/:id/suspend
export const suspendSupplier = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.suspendSupplier(req.params.id);
  res.status(200).json({ success: true, data: supplier });
});

// PATCH /api/admin/suppliers/:id/unsuspend
export const unsuspendSupplier = asyncHandler(async (req: Request, res: Response) => {
  const supplier = await supplierService.unsuspendSupplier(req.params.id);
  res.status(200).json({ success: true, data: supplier });
});
