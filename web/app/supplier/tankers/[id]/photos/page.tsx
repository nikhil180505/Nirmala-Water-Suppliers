"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { tankerService } from "@/services/tankerService";
import { ApiError } from "@/services/apiClient";
import type { Tanker } from "@/types/tanker";
import { Spinner } from "@/components/ui/Spinner";
import { PhotoManager } from "@/features/tankers/components/PhotoManager";

export default function ManageTankerPhotosPage() {
  const params = useParams<{ id: string }>();
  const [tanker, setTanker] = useState<Tanker | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    tankerService
      .getById(params.id)
      .then((result) => {
        if (!cancelled) setTanker(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Unable to load this tanker.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (error) return <p className="text-sm text-status-danger">{error}</p>;

  if (!tanker) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-2xl font-semibold text-ink">
        Photos — {tanker.capacity.label} ({tanker.registrationNumber})
      </h1>

      <div className="mt-6">
        <PhotoManager tankerId={tanker.id} initialPhotos={tanker.tankerPhotos} />
      </div>

      <Link
        href="/supplier/tankers"
        className="mt-8 inline-block text-sm text-primary-500 hover:underline"
      >
        Back to my tankers
      </Link>
    </div>
  );
}
