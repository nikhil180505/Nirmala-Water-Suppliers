import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as service from "../services/tankerRequest.service";

export const createRequest = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const request = await service.createRequest(req.user.userId, req.body);
  res.status(201).json({ success: true, data: request });
});

export const estimateAvailability = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const estimate = await service.estimateRequestAvailability(req.user.userId, req.body);
  res.status(200).json({ success: true, data: estimate });
});

export const getMine = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const requests = await service.getMyRequests(req.user.userId);
  res.status(200).json({ success: true, data: requests });
});

export const getById = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const request = await service.getRequestById(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: request });
});

export const cancel = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const request = await service.cancelRequest(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: request });
});

export const incoming = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const offers = await service.getIncomingOffers(req.user.userId);
  res.status(200).json({ success: true, data: offers });
});

export const accept = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const order = await service.acceptOffer(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: order });
});

export const reject = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const result = await service.rejectOffer(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: result });
});
