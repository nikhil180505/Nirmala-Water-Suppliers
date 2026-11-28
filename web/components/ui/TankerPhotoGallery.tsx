"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import type { TankerPhoto } from "@/types/tanker";

interface TankerPhotoGalleryProps {
  photos?: TankerPhoto[] | null;
  tankerLabel?: string;
  waterTypeName?: string;
  vehicleNumber?: string;
  supplierName?: string;
  driverName?: string;
  driverPhone?: string;
  capacityLiters?: number;
  className?: string;
}

export function TankerPhotoGallery({
  photos = [],
  tankerLabel = "Water Tanker",
  waterTypeName = "Potable Water",
  vehicleNumber,
  supplierName,
  driverName,
  driverPhone,
  capacityLiters,
  className = "",
}: TankerPhotoGalleryProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [imageError, setImageError] = useState<Record<string, boolean>>({});

  // Fallback illustration based on capacity
  const fallbackSvg =
    capacityLiters && capacityLiters <= 6000
      ? "/tanker-6000.svg"
      : capacityLiters && capacityLiters <= 10000
      ? "/tanker-10000.svg"
      : "/tanker-15000.svg";

  const safePhotos = photos && photos.length > 0 ? photos : [];
  const hasPhotos = safePhotos.length > 0;
  const currentPhoto = hasPhotos ? safePhotos[currentIndex] : null;

  const handleNext = useCallback(() => {
    if (safePhotos.length > 1) {
      setCurrentIndex((prev) => (prev + 1) % safePhotos.length);
    }
  }, [safePhotos.length]);

  const handlePrev = useCallback(() => {
    if (safePhotos.length > 1) {
      setCurrentIndex((prev) => (prev - 1 + safePhotos.length) % safePhotos.length);
    }
  }, [safePhotos.length]);

  useEffect(() => {
    if (!lightboxOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxOpen(false);
      if (e.key === "ArrowRight") handleNext();
      if (e.key === "ArrowLeft") handlePrev();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, handleNext, handlePrev]);

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Header bar: Assigned Tanker & View Photos Link */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-sky-500 animate-pulse" />
          <h3 className="font-display text-sm font-bold tracking-tight text-ink uppercase">
            Assigned Tanker
          </h3>
        </div>
        {hasPhotos && (
          <button
            type="button"
            onClick={() => {
              setCurrentIndex(0);
              setLightboxOpen(true);
            }}
            className="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline inline-flex items-center gap-1"
          >
            <span>View Photos ({safePhotos.length})</span>
            <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </button>
        )}
      </div>

      {/* Compact Gallery Layout (matches Mockup Panel 3) */}
      <div className="grid grid-cols-3 gap-2 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 p-1.5 shadow-inner">
        {/* Main larger thumbnail on left (spans 2 cols) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setCurrentIndex(0);
            setLightboxOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              setCurrentIndex(0);
              setLightboxOpen(true);
            }
          }}
          className="col-span-2 relative aspect-[16/10] overflow-hidden rounded-lg bg-slate-900 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-primary-500"
          aria-label="Click to enlarge primary tanker photo"
        >
          {hasPhotos && !imageError[safePhotos[0].id] ? (
            <Image
              src={safePhotos[0].photoUrl}
              alt="Assigned Tanker Main Photo"
              fill
              className="object-cover transition-transform duration-300 group-hover:scale-105"
              onError={() => setImageError((prev) => ({ ...prev, [safePhotos[0].id]: true }))}
              sizes="(max-width: 768px) 60vw, 30vw"
            />
          ) : (
            <div className="relative w-full h-full flex flex-col items-center justify-center p-3 bg-gradient-to-br from-slate-900 to-navy-900 text-white">
              <Image
                src={fallbackSvg}
                alt="Tanker vehicle silhouette"
                fill
                className="object-contain p-2 opacity-90 transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute bottom-1 right-2 text-[9px] bg-slate-800/80 px-1.5 py-0.5 rounded text-slate-300">
                Vehicle Spec
              </span>
            </div>
          )}

          <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <span className="bg-black/70 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md backdrop-blur-sm flex items-center gap-1 shadow-sm">
              <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
              </svg>
              Enlarge
            </span>
          </div>
        </div>

        {/* Stacked 2 micro thumbnails on right (spans 1 col) */}
        <div className="col-span-1 flex flex-col gap-2">
          {[1, 2].map((idx) => {
            const photo = safePhotos[idx];
            return (
              <div
                key={idx}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setCurrentIndex(photo ? idx : 0);
                  setLightboxOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    setCurrentIndex(photo ? idx : 0);
                    setLightboxOpen(true);
                  }
                }}
                className="relative flex-1 aspect-[4/3] overflow-hidden rounded-lg bg-slate-900 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-primary-500"
                aria-label={photo ? `Photo ${idx + 1}` : "Vehicle preview"}
              >
                {photo && !imageError[photo.id] ? (
                  <Image
                    src={photo.photoUrl}
                    alt={`Tanker angle ${idx + 1}`}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                    onError={() => setImageError((prev) => ({ ...prev, [photo.id]: true }))}
                    sizes="(max-width: 768px) 30vw, 15vw"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-slate-400 p-1">
                    <Image
                      src={fallbackSvg}
                      alt="Tanker detail"
                      fill
                      className="object-contain p-1.5 opacity-60"
                    />
                  </div>
                )}
                {photo && (
                  <span className="absolute bottom-1 right-1 bg-black/60 text-[9px] text-white px-1 py-0.2 rounded">
                    #{idx + 1}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Specifications Grid below photos (matches Mockup Panel 3 right card) */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2 text-xs border-t border-slate-100">
        <div>
          <span className="text-slate-400 block text-[11px] font-medium">Capacity</span>
          <span className="font-semibold text-ink">{tankerLabel}</span>
        </div>
        <div>
          <span className="text-slate-400 block text-[11px] font-medium">Water Type</span>
          <span className="font-semibold text-ink">{waterTypeName}</span>
        </div>
        {vehicleNumber && (
          <div>
            <span className="text-slate-400 block text-[11px] font-medium">Vehicle Number</span>
            <span className="font-semibold font-mono text-ink bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 inline-block mt-0.5">
              {vehicleNumber}
            </span>
          </div>
        )}
        {supplierName && (
          <div>
            <span className="text-slate-400 block text-[11px] font-medium">Supplier</span>
            <span className="font-semibold text-ink truncate block">{supplierName}</span>
          </div>
        )}
        {driverName && (
          <div>
            <span className="text-slate-400 block text-[11px] font-medium">Driver</span>
            <span className="font-semibold text-ink">{driverName}</span>
          </div>
        )}
        {driverPhone && (
          <div>
            <span className="text-slate-400 block text-[11px] font-medium">Contact</span>
            <a href={`tel:${driverPhone}`} className="font-semibold text-primary-600 hover:underline">
              {driverPhone}
            </a>
          </div>
        )}
      </div>

      {/* Accessible Tanker Photos Lightbox Modal (matches Mockup Panel 4) */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assigned tanker photo gallery viewer"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 animate-fade-in"
        >
          <div className="relative w-full max-w-4xl max-h-[95vh] flex flex-col rounded-2xl bg-[#0B1528] border border-white/10 text-white shadow-2xl overflow-hidden">
            {/* Top Bar */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 bg-black/40">
              <div className="flex items-center gap-3">
                <span className="font-display font-bold text-sm tracking-wide text-white">
                  Tanker Photographs
                </span>
                {hasPhotos && (
                  <span className="text-xs text-slate-400 bg-white/10 px-2 py-0.5 rounded-full font-mono">
                    {currentIndex + 1} of {safePhotos.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white transition focus:outline-none focus:ring-2 focus:ring-primary-400"
                  aria-label="Close photo viewer"
                >
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Main Stage Image with Navigation */}
            <div className="relative flex-1 min-h-[320px] max-h-[60vh] bg-[#070E1B] flex items-center justify-center p-4">
              {currentPhoto && !imageError[currentPhoto.id] ? (
                <div className="relative w-full h-full min-h-[300px]">
                  <Image
                    src={currentPhoto.photoUrl}
                    alt={`Assigned tanker photo ${currentIndex + 1}`}
                    fill
                    priority
                    className="object-contain"
                    sizes="(max-width: 1200px) 90vw, 1000px"
                  />
                </div>
              ) : (
                <div className="relative w-full h-full min-h-[300px] flex flex-col items-center justify-center">
                  <Image
                    src={fallbackSvg}
                    alt="Tanker vehicle specification"
                    fill
                    className="object-contain p-4"
                  />
                </div>
              )}

              {/* Prev / Next Buttons */}
              {safePhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous photo"
                    className="absolute left-4 top-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm border border-white/20 transition hover:bg-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next photo"
                    className="absolute right-4 top-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm border border-white/20 transition hover:bg-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </>
              )}
            </div>

            {/* Bottom Details Footer (matches Panel 4 specification list) */}
            <div className="border-t border-white/10 bg-[#0F1C36] p-4 sm:p-5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Capacity</span>
                  <span className="font-semibold text-white text-sm">{tankerLabel}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Water Type</span>
                  <span className="font-semibold text-sky-300 text-sm">{waterTypeName}</span>
                </div>
                {vehicleNumber && (
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Vehicle Plate</span>
                    <span className="font-semibold font-mono text-white text-sm bg-black/40 px-2 py-0.5 rounded border border-white/10 inline-block">
                      {vehicleNumber}
                    </span>
                  </div>
                )}
                {supplierName && (
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Supplier</span>
                    <span className="font-semibold text-white text-sm truncate block">{supplierName}</span>
                  </div>
                )}
                {driverName && (
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Driver</span>
                    <span className="font-semibold text-white text-sm">
                      {driverName} {driverPhone ? `· ${driverPhone}` : ""}
                    </span>
                  </div>
                )}
              </div>

              {/* Thumbnail Strip */}
              {safePhotos.length > 1 && (
                <div className="mt-4 flex gap-2 overflow-x-auto pt-2 border-t border-white/10">
                  {safePhotos.map((photo, i) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setCurrentIndex(i)}
                      className={`relative h-14 w-20 flex-shrink-0 overflow-hidden rounded-lg border-2 transition ${
                        i === currentIndex
                          ? "border-primary-400 ring-2 ring-primary-400/50 scale-105"
                          : "border-transparent opacity-60 hover:opacity-100"
                      }`}
                    >
                      <Image
                        src={photo.photoUrl}
                        alt={`Thumbnail ${i + 1}`}
                        fill
                        className="object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
