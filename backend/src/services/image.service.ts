import { v2 as cloudinary } from "cloudinary";
import { Readable } from "stream";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { logger } from "../utils/logger";

const isCloudinaryConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
} else {
  // Deliberately a warning, not a hard crash: the rest of the API (auth,
  // suppliers, tankers) works fine without Cloudinary configured. Only
  // photo upload/delete calls fail, with a clear error, until it's set up.
  logger.warn(
    "Cloudinary is not configured (CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET missing). " +
      "Tanker photo upload/delete will be unavailable until these are set."
  );
}

export interface UploadedImage {
  url: string;
  publicId: string;
}

function assertConfigured() {
  if (!isCloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      "Image upload is not configured on this server yet."
    );
  }
}

export function uploadImage(buffer: Buffer, folder: string): Promise<UploadedImage> {
  assertConfigured();

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "image" },
      (error, result) => {
        if (error || !result) {
          return reject(error ?? new Error("Cloudinary upload returned no result."));
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    Readable.from(buffer).pipe(uploadStream);
  });
}

export async function deleteImage(publicId: string): Promise<void> {
  assertConfigured();
  await cloudinary.uploader.destroy(publicId);
}
