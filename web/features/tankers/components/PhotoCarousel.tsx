"use client";

import { useState } from "react";
import Image from "next/image";
import type { TankerPhoto } from "@/types/tanker";

export function PhotoCarousel({ photos }: { photos: TankerPhoto[] }) {
  const [index, setIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center bg-line text-sm text-neutral-500">
        No photos yet
      </div>
    );
  }

  const current = photos[index];

  function goTo(nextIndex: number) {
    setIndex((nextIndex + photos.length) % photos.length);
  }

  return (
    <div className="relative aspect-[4/3] bg-line">
      <Image
        src={current.photoUrl}
        alt={`Tanker photo ${index + 1} of ${photos.length}`}
        fill
        className="object-cover"
        sizes="(min-width: 768px) 50vw, 100vw"
        priority
      />

      {photos.length > 1 && (
        <>
          <button
            aria-label="Previous photo"
            onClick={() => goTo(index - 1)}
            className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink/60 text-white hover:bg-ink/80"
          >
            ‹
          </button>
          <button
            aria-label="Next photo"
            onClick={() => goTo(index + 1)}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink/60 text-white hover:bg-ink/80"
          >
            ›
          </button>

          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {photos.map((photo, i) => (
              <button
                key={photo.id}
                aria-label={`Go to photo ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`h-1.5 w-1.5 rounded-full ${i === index ? "bg-white" : "bg-white/50"}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
