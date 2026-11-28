import { Router } from "express";
import {
  addPhotos,
  deletePhoto,
  reorderPhotos,
  setPrimaryPhoto,
} from "../controllers/tankerPhoto.controller";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import { uploadTankerPhotos, validateTankerPhotoContent } from "../middleware/upload";
import {
  tankerPhotoParamsSchema,
  photoActionParamsSchema,
  reorderPhotosSchema,
} from "../validators/tankerPhoto.validators";

// mergeParams: true so `:id` (the tanker id) from the parent router
// (tanker.routes.ts) is visible on req.params here.
export const tankerPhotoRouter = Router({ mergeParams: true });

tankerPhotoRouter.post(
  "/",
  authenticate,
  requireRole("SUPPLIER"),
  uploadTankerPhotos,
  validateTankerPhotoContent,
  validate(tankerPhotoParamsSchema),
  addPhotos
);

// "/reorder" registered before "/:photoId..." routes for clarity, though
// Express wouldn't actually confuse them here (different path depth).
tankerPhotoRouter.patch(
  "/reorder",
  authenticate,
  requireRole("SUPPLIER"),
  validate(reorderPhotosSchema),
  reorderPhotos
);

tankerPhotoRouter.patch(
  "/:photoId/primary",
  authenticate,
  requireRole("SUPPLIER"),
  validate(photoActionParamsSchema),
  setPrimaryPhoto
);

tankerPhotoRouter.delete(
  "/:photoId",
  authenticate,
  requireRole("SUPPLIER"),
  validate(photoActionParamsSchema),
  deletePhoto
);
