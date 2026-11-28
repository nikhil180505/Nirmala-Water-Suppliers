import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as scheduleService from "../services/deliverySchedule.service";

// POST /api/schedules
export const createSchedule = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const schedule = await scheduleService.createSchedule(req.user.userId, req.body);
  res.status(201).json({ success: true, data: { schedule } });
});

// GET /api/schedules/mine
export const getMySchedules = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const schedules = await scheduleService.getCustomerSchedules(req.user.userId);
  res.status(200).json({ success: true, data: { schedules } });
});

// PATCH /api/schedules/:id
export const updateSchedule = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const schedule = await scheduleService.updateSchedule(req.user.userId, req.params.id, req.body);
  res.status(200).json({ success: true, data: { schedule } });
});

// POST /api/schedules/:id/skip
export const skipNextOccurrence = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const schedule = await scheduleService.skipNextOccurrence(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: { schedule } });
});

// POST /api/schedules/:id/deliver-today
export const deliverToday = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const result = await scheduleService.deliverToday(req.user.userId, req.params.id);
  res.status(200).json({ success: true, data: result });
});

// DELETE /api/schedules/:id
export const deleteSchedule = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  await scheduleService.deleteSchedule(req.user.userId, req.params.id);
  res.status(200).json({ success: true, message: "Schedule deleted successfully." });
});

// POST /api/schedules/process-due
export const processDueSchedules = asyncHandler(async (_req: Request, res: Response) => {
  const result = await scheduleService.processDueSchedules();
  res.status(200).json({ success: true, data: result });
});
