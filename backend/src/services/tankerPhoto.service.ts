import { AppError } from "../utils/AppError";
import { logger } from "../utils/logger";
import { uploadImage, deleteImage } from "./image.service";
import { assertOwnsTanker } from "./tanker.service";
import * as photoRepo from "../repositories/tankerPhoto.repository";

const MAX_PHOTOS_PER_TANKER = 5;

export async function addPhotos(userId: string, tankerId: string, files: Express.Multer.File[]) {
  await assertOwnsTanker(userId, tankerId);

  if (files.length === 0) {
    throw AppError.badRequest("No image files were provided.");
  }

  const existingCount = await photoRepo.countPhotosForTanker(tankerId);
  if (existingCount + files.length > MAX_PHOTOS_PER_TANKER) {
    throw AppError.badRequest(
      `A tanker can have at most ${MAX_PHOTOS_PER_TANKER} photos (it currently has ${existingCount}).`
    );
  }

  // Upload every file to Cloudinary first. If any single upload fails
  // partway through the batch, roll back the ones that already succeeded
  // so we never end up with a Cloudinary asset that has no database row
  // pointing to it (spec section 28: "do not leave orphaned images").
  const uploaded: { url: string; publicId: string }[] = [];
  try {
    for (const file of files) {
      const result = await uploadImage(file.buffer, `tankers/${tankerId}`);
      uploaded.push(result);
    }
  } catch (err) {
    await Promise.allSettled(uploaded.map((u) => deleteImage(u.publicId)));
    logger.error("Cloudinary upload failed mid-batch, rolled back partial uploads:", err);
    throw AppError.badRequest("Failed to upload one or more images. Please try again.");
  }

  const photosData = uploaded.map((u, index) => ({
    tankerId,
    photoUrl: u.url,
    publicId: u.publicId,
    displayOrder: existingCount + index,
    // The very first photo ever added to a tanker becomes the primary/cover
    // image automatically (spec section 5); after that, primary is only
    // changed explicitly via setPrimaryPhoto.
    isPrimary: existingCount === 0 && index === 0,
  }));

  try {
    return await photoRepo.createPhotos(photosData);
  } catch (err) {
    // The uploads succeeded but the DB write failed — clean up Cloudinary
    // so we're not storing/paying for images with no database record.
    await Promise.allSettled(uploaded.map((u) => deleteImage(u.publicId)));
    logger.error("DB write failed after successful Cloudinary upload, rolled back:", err);
    throw err;
  }
}

export async function deletePhoto(userId: string, tankerId: string, photoId: string) {
  await assertOwnsTanker(userId, tankerId);

  const photo = await photoRepo.findPhotoById(photoId);
  if (!photo || photo.tankerId !== tankerId) {
    throw AppError.notFound("Photo not found.");
  }

  // Cloudinary deletion happens FIRST. If it fails, we stop here and leave
  // the database record intact: a database row that still points at a real
  // image is safe; a database row with no delete confirmation would be a
  // bigger inconsistency risk than just failing the request and letting the
  // user retry.
  await deleteImage(photo.publicId);
  await photoRepo.deletePhotoById(photoId);

  const remaining = await photoRepo.findPhotosByTankerId(tankerId);

  // If we just deleted the primary photo, promote the next one in display
  // order so a tanker with photos never ends up with no cover image.
  if (photo.isPrimary && remaining.length > 0) {
    await photoRepo.promotePhotoToPrimary(remaining[0].id);
  }

  // Re-sequence displayOrder so there are no gaps (0, 1, 2, ...) after a
  // deletion in the middle of the list.
  await photoRepo.updateDisplayOrders(
    remaining.map((p, index) => ({ id: p.id, displayOrder: index }))
  );

  return photoRepo.findPhotosByTankerId(tankerId);
}

export async function reorderPhotos(userId: string, tankerId: string, photoIds: string[]) {
  await assertOwnsTanker(userId, tankerId);

  const existing = await photoRepo.findPhotosByTankerId(tankerId);
  const existingIds = new Set(existing.map((p) => p.id));
  const incomingIds = new Set(photoIds);

  const sameSize = existing.length === photoIds.length;
  const sameMembers = [...existingIds].every((id) => incomingIds.has(id));

  if (!sameSize || !sameMembers) {
    throw AppError.badRequest(
      "photoIds must include every existing photo for this tanker exactly once."
    );
  }

  await photoRepo.updateDisplayOrders(
    photoIds.map((id, index) => ({ id, displayOrder: index }))
  );
  return photoRepo.findPhotosByTankerId(tankerId);
}

export async function setPrimaryPhoto(userId: string, tankerId: string, photoId: string) {
  await assertOwnsTanker(userId, tankerId);

  const photo = await photoRepo.findPhotoById(photoId);
  if (!photo || photo.tankerId !== tankerId) {
    throw AppError.notFound("Photo not found.");
  }

  await photoRepo.setPrimary(tankerId, photoId);
  return photoRepo.findPhotosByTankerId(tankerId);
}
