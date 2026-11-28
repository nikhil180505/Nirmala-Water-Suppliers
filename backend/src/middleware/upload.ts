import multer from "multer";
import { AppError } from "../utils/AppError";

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB per photo
const MAX_FILES_PER_REQUEST = 5; // matches the max photos per tanker (spec section 5)

// Memory storage: files stay as in-memory buffers, never written to disk,
// and are streamed straight to Cloudinary by image.service.ts.
const storage = multer.memoryStorage();

export const uploadTankerPhotos = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: MAX_FILES_PER_REQUEST },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(AppError.badRequest("Only JPEG, PNG, or WEBP images are allowed."));
      return;
    }
    cb(null, true);
  },
}).array("photos", MAX_FILES_PER_REQUEST);

export const uploadAvatar = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(AppError.badRequest("Only JPEG, PNG, or WEBP images are allowed."));
      return;
    }
    cb(null, true);
  },
}).single("avatar");

/** Validate the actual file signature after Multer has buffered the file.
 * The multipart Content-Type is supplied by the client and is not trusted. */
export function validateTankerPhotoContent(req: import("express").Request, _res: import("express").Response, next: import("express").NextFunction) {
  const files = (req.files ?? []) as Express.Multer.File[];
  for (const file of files) {
    const b = file.buffer;
    const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const isPng = b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isWebp = b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";
    const valid = (file.mimetype === "image/jpeg" && isJpeg) ||
      (file.mimetype === "image/png" && isPng) || (file.mimetype === "image/webp" && isWebp);
    if (!valid) return next(AppError.badRequest("The uploaded file content does not match a supported image type."));
  }
  next();
}

export function validateAvatarContent(req: import("express").Request, _res: import("express").Response, next: import("express").NextFunction) {
  const file = req.file;
  if (!file) return next(AppError.badRequest("An image file is required."));
  const b = file.buffer;
  const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isPng = b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp = b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";
  const valid = (file.mimetype === "image/jpeg" && isJpeg) ||
    (file.mimetype === "image/png" && isPng) || (file.mimetype === "image/webp" && isWebp);
  if (!valid) return next(AppError.badRequest("The uploaded file content does not match a supported image type."));
  next();
}
