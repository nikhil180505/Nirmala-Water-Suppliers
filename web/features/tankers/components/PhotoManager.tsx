"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Image from "next/image";
import { tankerPhotoService } from "@/services/tankerPhotoService";
import { ApiError } from "@/services/apiClient";
import type { TankerPhoto } from "@/types/tanker";

const MAX_PHOTOS = 5; // matches the backend's per-tanker limit (Step 7)

interface PhotoManagerProps {
  tankerId: string;
  initialPhotos: TankerPhoto[];
}

export function PhotoManager({ tankerId, initialPhotos }: PhotoManagerProps) {
  const [photos, setPhotos] = useState<TankerPhoto[]>(
    [...initialPhotos].sort((a, b) => a.displayOrder - b.displayOrder)
  );
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const remainingSlots = MAX_PHOTOS - photos.length;

  async function handleFilesSelected(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, remainingSlots);
    await uploadFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setIsUploading(true);
    try {
      const updated = await tankerPhotoService.upload(tankerId, files);
      setPhotos([...updated].sort((a, b) => a.displayOrder - b.displayOrder));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not upload photos.");
    } finally {
      setIsUploading(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (!isUploading) void uploadFiles(Array.from(e.dataTransfer.files).slice(0, remainingSlots));
  }

  async function handleDelete(photoId: string) {
    setError(null);
    setBusyPhotoId(photoId);
    try {
      const updated = await tankerPhotoService.delete(tankerId, photoId);
      setPhotos([...updated].sort((a, b) => a.displayOrder - b.displayOrder));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete this photo.");
    } finally {
      setBusyPhotoId(null);
    }
  }

  async function handleSetPrimary(photoId: string) {
    setError(null);
    setBusyPhotoId(photoId);
    try {
      const updated = await tankerPhotoService.setPrimary(tankerId, photoId);
      setPhotos([...updated].sort((a, b) => a.displayOrder - b.displayOrder));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not set primary photo.");
    } finally {
      setBusyPhotoId(null);
    }
  }

  // Simple left/right reordering rather than drag-and-drop — the backend
  // just needs a full ordered list of photo ids either way, and this
  // avoids pulling in a drag library for a max-5-item list.
  async function handleMove(photoId: string, direction: -1 | 1) {
    const index = photos.findIndex((p) => p.id === photoId);
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= photos.length) return;

    const reordered = [...photos];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
    const previous = photos;
    setPhotos(reordered); // optimistic
    setBusyPhotoId(photoId);
    try {
      const updated = await tankerPhotoService.reorder(
        tankerId,
        reordered.map((p) => p.id)
      );
      setPhotos([...updated].sort((a, b) => a.displayOrder - b.displayOrder));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reorder photos.");
      setPhotos(previous); // revert the optimistic update
    } finally {
      setBusyPhotoId(null);
    }
  }

  return (
    <div>
      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <div key={photo.id} className="overflow-hidden rounded-2xl border border-line/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg">
              <div className="relative aspect-square bg-surface">
                <Image src={photo.photoUrl} alt="Tanker photo" fill className="object-cover" />
                {photo.isPrimary && (
                  <span className="absolute left-2 top-2 rounded bg-primary-500 px-2 py-0.5 text-xs font-medium text-white">
                    Primary
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 p-2">
                <div className="flex gap-1">
                  <button
                    disabled={index === 0 || busyPhotoId === photo.id}
                    onClick={() => handleMove(photo.id, -1)}
                    aria-label="Move earlier"
                    className="text-xs text-ink-muted hover:text-primary-500 disabled:opacity-30"
                  >
                    ←
                  </button>
                  <button
                    disabled={index === photos.length - 1 || busyPhotoId === photo.id}
                    onClick={() => handleMove(photo.id, 1)}
                    aria-label="Move later"
                    className="text-xs text-ink-muted hover:text-primary-500 disabled:opacity-30"
                  >
                    →
                  </button>
                </div>
                <div className="flex gap-2">
                  {!photo.isPrimary && (
                    <button
                      disabled={busyPhotoId === photo.id}
                      onClick={() => handleSetPrimary(photo.id)}
                      className="text-xs text-primary-500 hover:underline disabled:opacity-30"
                    >
                      Make primary
                    </button>
                  )}
                  <button
                    disabled={busyPhotoId === photo.id}
                    onClick={() => handleDelete(photo.id)}
                    className="text-xs text-status-danger hover:underline disabled:opacity-30"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {photos.length === 0 && (
        <div className="rounded-2xl border border-dashed border-primary-200 bg-primary-50/50 px-5 py-10 text-center">
          <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white text-2xl text-primary-600 shadow-sm">▧</span>
          <p className="mt-3 font-semibold text-ink">Give customers a clear look at your tanker</p>
          <p className="mt-1 text-sm text-ink-muted">Add up to {MAX_PHOTOS} photos. The first photo becomes the cover.</p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-status-danger">{error}</p>}

      {remainingSlots > 0 ? (
        <div
          className={`mt-4 rounded-2xl border border-dashed px-4 py-5 transition-colors sm:px-6 ${isDragging ? "border-primary-500 bg-primary-50" : "border-line bg-white/70"}`}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={handleFilesSelected}
            disabled={isUploading}
            className="sr-only"
          />
          <div className="flex flex-col items-center gap-2 text-center">
            <p className="text-sm font-semibold text-ink">{isDragging ? "Drop photos to upload" : "Drag photos here"}</p>
            <p className="text-xs text-ink-muted">{remainingSlots} of {MAX_PHOTOS} slots · JPEG, PNG or WebP · up to 5 MB each</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60"
            >
              {isUploading ? "Uploading…" : "Choose photos"}
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-xs text-neutral-500">Maximum of {MAX_PHOTOS} photos reached.</p>
      )}
    </div>
  );
}
