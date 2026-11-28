import { Request, Response } from "express";
import { OrderStatus } from "@prisma/client";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import { resolvePagination } from "../utils/pagination";
import * as orderService from "../services/order.service";

// POST /api/orders — CUSTOMER only
export const createOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.createOrder(req.user.userId, req.body);
  res.status(201).json({ success: true, data: order });
});

// GET /api/orders/mine — CUSTOMER only, their own order history
export const getMyOrders = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const { page: rawPage, limit: rawLimit } = req.query as { page?: number; limit?: number };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await orderService.getMyOrders(req.user.userId, { page, limit, skip, take });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// GET /api/orders/:id — visibility branches by role inside the service
export const getOrderById = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.getOrderById(req.params.id, {
    userId: req.user.userId,
    role: req.user.role,
  });
  res.status(200).json({ success: true, data: order });
});

// GET /api/orders/supplier/mine — SUPPLIER only, orders assigned to them
export const getSupplierOrders = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const { status, page: rawPage, limit: rawLimit } = req.query as {
    status?: OrderStatus;
    page?: number;
    limit?: number;
  };
  const { page, limit, skip, take } = resolvePagination({ page: rawPage, limit: rawLimit });

  const result = await orderService.getSupplierOrders(req.user.userId, {
    status,
    page,
    limit,
    skip,
    take,
  });
  res.status(200).json({ success: true, data: result.items, meta: result.meta });
});

// POST /api/orders/:id/accept — SUPPLIER only
export const acceptOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.acceptOrder(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: order });
});

// POST /api/orders/:id/reject — SUPPLIER only
export const rejectOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.rejectOrder(req.user.userId, req.params.id, req.body.reason);
  res.status(200).json({ success: true, data: order });
});

// POST /api/orders/:id/dispatch — SUPPLIER only
export const dispatchOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.dispatchOrder(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: order });
});

// POST /api/orders/:id/arrived — SUPPLIER only
export const markOrderArrived = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.markOrderArrived(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: order });
});

// POST /api/orders/:id/start-delivery — SUPPLIER only
export const startDelivering = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.startDelivering(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: order });
});

// POST /api/orders/:id/complete — SUPPLIER only
export const completeOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.completeOrder(req.user.userId, req.params.id, req.body);
  res.status(200).json({ success: true, data: order });
});

export const updatePaymentMethod = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.updatePaymentMethod(req.user.userId, req.params.id, req.body.method);
  res.status(200).json({ success: true, data: order });
});

export const markPaymentReceived = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.markPaymentReceived(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: order });
});

export const getLiveLocation = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const location = await orderService.getOrderLiveLocation(req.params.id, { userId: req.user.userId, role: req.user.role });
  res.status(200).json({ success: true, data: location });
});

export const setLiveLocationSharing = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const result = await orderService.updateSupplierLocationSharing(req.user.userId, req.params.id, req.body.enabled, req.body);
  res.status(200).json({ success: true, data: result });
});

export const updateLiveLocation = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const result = await orderService.updateSupplierLiveLocation(req.user.userId, req.params.id, req.body);
  res.status(200).json({ success: true, data: result });
});

// POST /api/orders/:id/cancel — CUSTOMER only
export const cancelOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await orderService.cancelOrder(req.user.userId, req.params.id, req.body.reason);
  res.status(200).json({ success: true, data: order });
});
