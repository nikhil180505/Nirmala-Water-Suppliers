"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { tankerService } from "@/services/tankerService";
import { ApiError } from "@/services/apiClient";
import type { Tanker } from "@/types/tanker";
import { formatCurrency } from "@/utils/decimal";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { Card } from "@/components/ui/Card";
import { TankerPhotoGallery } from "@/components/ui/TankerPhotoGallery";

export default function TankerDetailPage() {
  const { user } = useAuth();
  const params = useParams<{ id: string }>();
  const [tanker, setTanker] = useState<Tanker | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTanker(null);
    setError(null);

    tankerService
      .getById(params.id)
      .then((result) => {
        if (!cancelled) setTanker(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError && err.status === 404
            ? "This tanker is not available."
            : "Unable to load this tanker."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 text-center">
        <p className="text-sm text-status-danger">{error}</p>
        <Link href="/tankers" className="mt-4 inline-block text-sm text-primary-500 hover:underline">
          Back to fleet search
        </Link>
      </div>
    );
  }

  if (!tanker) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
        <Link
          href="/tankers"
          className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-primary-600 transition"
        >
          ←
        </Link>
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-primary-600 block">
            Fleet Vehicle
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
            {tanker.capacity.label} Water Tanker
          </h1>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Photo Gallery & Specifications */}
        <div className="lg:col-span-7">
          <Card className="p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-5">
            <TankerPhotoGallery
              photos={tanker.tankerPhotos}
              tankerLabel={tanker.capacity.label}
              waterTypeName={tanker.waterType.name}
              vehicleNumber={tanker.registrationNumber}
              supplierName={tanker.supplier.businessName}
              capacityLiters={tanker.capacity.liters}
            />

            {tanker.description && (
              <div className="border-t border-slate-100 pt-4 text-xs">
                <span className="font-bold text-slate-600 block mb-1">Vehicle Description</span>
                <p className="text-slate-600 leading-relaxed">{tanker.description}</p>
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Pricing & Booking CTA */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-5">
            <div>
              <span className="text-xs font-semibold text-slate-400 block uppercase">
                Base Service Rate
              </span>
              <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0">
                <span className="min-w-0 break-words font-display text-2xl font-black text-primary-600 sm:text-3xl">
                  {formatCurrency(tanker.price)}
                </span>
                <span className="text-xs text-slate-500 font-medium">per tanker delivery</span>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Water Type:</span>
                <Badge tone="neutral">{tanker.waterType.name}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Capacity:</span>
                <span className="font-semibold text-ink">
                  {tanker.capacity.liters.toLocaleString("en-IN")} Litres
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Supplier:</span>
                <span className="font-semibold text-ink">{tanker.supplier.businessName}</span>
              </div>
            </div>

            {(!user || user.role === "CUSTOMER") && (
              <Link href={`/book/${tanker.id}`} className="block pt-2">
                <button
                  type="button"
                  className="w-full rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 py-3 text-sm font-bold text-white shadow-md shadow-primary-500/25 hover:from-primary-500 hover:to-sky-500 transition"
                >
                  Proceed to Book Tanker →
                </button>
              </Link>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
