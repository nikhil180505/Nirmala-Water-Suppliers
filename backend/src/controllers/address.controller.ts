import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as addressService from "../services/address.service";

// POST /api/addresses
export const createAddress = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const address = await addressService.createAddress(req.user.userId, req.body);
  res.status(201).json({ success: true, data: address });
});

// POST /api/addresses/temporary — one-off request pin, not part of saved limit.
export const createTemporaryAddress = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const address = await addressService.createTemporaryAddress(req.user.userId, req.body);
  res.status(201).json({ success: true, data: address });
});

// GET /api/addresses
export const getMyAddresses = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const addresses = await addressService.getMyAddresses(req.user.userId);
  res.status(200).json({ success: true, data: addresses });
});

// PUT /api/addresses/:id
export const updateAddress = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const address = await addressService.updateAddress(req.user.userId, req.params.id, req.body);
  res.status(200).json({ success: true, data: address });
});

// DELETE /api/addresses/:id
export const deleteAddress = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  await addressService.deleteAddress(req.user.userId, req.params.id);
  res.status(200).json({ success: true, message: "Address deleted." });
});

// PATCH /api/addresses/:id/default
export const setDefaultAddress = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const addresses = await addressService.setDefaultAddress(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: addresses });
});
