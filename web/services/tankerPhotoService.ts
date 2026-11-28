import { apiClient } from "./apiClient";
import type { TankerPhoto } from "@/types/tanker";

function buildUploadFormData(files: File[]): FormData {
  const formData = new FormData();
  for (const file of files) {
    // Field name must match the backend's multer config exactly
    // (uploadTankerPhotos uses .array("photos", 5)).
    formData.append("photos", file);
  }
  return formData;
}

export const tankerPhotoService = {
  upload: (tankerId: string, files: File[]) =>
    apiClient.upload<TankerPhoto[]>(`/api/tankers/${tankerId}/photos`, buildUploadFormData(files)),
  delete: (tankerId: string, photoId: string) =>
    apiClient.delete<TankerPhoto[]>(`/api/tankers/${tankerId}/photos/${photoId}`),
  reorder: (tankerId: string, photoIds: string[]) =>
    apiClient.patch<TankerPhoto[]>(`/api/tankers/${tankerId}/photos/reorder`, { photoIds }),
  setPrimary: (tankerId: string, photoId: string) =>
    apiClient.patch<TankerPhoto[]>(`/api/tankers/${tankerId}/photos/${photoId}/primary`),
};
