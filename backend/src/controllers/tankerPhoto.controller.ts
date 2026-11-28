import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as photoService from "../services/tankerPhoto.service";

// POST /api/tankers/:id/photos — SUPPLIER (owner only)
export const addPhotos = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const photos = await photoService.addPhotos(req.user.userId, req.params.id, files);
  res.status(201).json({ success: true, data: photos });
});

// DELETE /api/tankers/:id/photos/:photoId — SUPPLIER (owner only)
export const deletePhoto = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const photos = await photoService.deletePhoto(req.user.userId, req.params.id, req.params.photoId);
  res.status(200).json({ success: true, data: photos });
});

// PATCH /api/tankers/:id/photos/reorder — SUPPLIER (owner only)
export const reorderPhotos = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const photos = await photoService.reorderPhotos(req.user.userId, req.params.id, req.body.photoIds);
  res.status(200).json({ success: true, data: photos });
});

// PATCH /api/tankers/:id/photos/:photoId/primary — SUPPLIER (owner only)
export const setPrimaryPhoto = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const photos = await photoService.setPrimaryPhoto(
    req.user.userId,
    req.params.id,
    req.params.photoId
  );
  res.status(200).json({ success: true, data: photos });
});
