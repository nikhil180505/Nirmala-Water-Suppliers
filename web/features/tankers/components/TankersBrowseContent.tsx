"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { tankerService } from "@/services/tankerService";
import { ApiError } from "@/services/apiClient";
import type { Tanker, TankerCapacity, WaterType, TankerSortOption } from "@/types/tanker";
import type { PaginationMeta } from "@/types/api";
import { TankerCard } from "@/features/tankers/components/TankerCard";
import { TankerFilters } from "@/features/tankers/components/TankerFilters";
import { Pagination } from "@/features/tankers/components/Pagination";
import { Spinner } from "@/components/ui/Spinner";

export function TankersBrowseContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();

  const [capacities, setCapacities] = useState<TankerCapacity[]>([]);
  const [waterTypes, setWaterTypes] = useState<WaterType[]>([]);

  const [tankers, setTankers] = useState<Tanker[] | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    tankerService.getCapacities().then(setCapacities).catch(() => setCapacities([]));
    tankerService.getWaterTypes().then(setWaterTypes).catch(() => setWaterTypes([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setTankers(null);
    setError(null);

    const params = {
      capacityId: searchParams.get("capacityId") ?? undefined,
      waterTypeId: searchParams.get("waterTypeId") ?? undefined,
      sortBy: (searchParams.get("sortBy") as TankerSortOption | null) ?? undefined,
      page: searchParams.get("page") ? Number(searchParams.get("page")) : undefined,
    };

    tankerService
      .browse(params)
      .then(({ items, meta: resultMeta }) => {
        if (cancelled) return;
        setTankers(items);
        setMeta(resultMeta);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Unable to load tankers.");
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, retryCount]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Header Banner */}
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary-600 mb-1">
            <span className="h-2 w-2 rounded-full bg-primary-500 animate-pulse" />
            Verified Water Fleet
          </div>
          <h1 className="font-display text-3xl font-black text-ink tracking-tight">
            Available Tankers
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-xl">
            Choose from vetted, high-capacity water transport tankers ready for immediate dispatch across your city.
          </p>
        </div>

        {(!user || user.role === "CUSTOMER") && (
          <div className="flex items-center gap-3">
            <Link
              href="/request-tanker"
              className="rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs px-4 py-2.5 shadow-md shadow-primary-600/20 transition-all"
            >
              Express Auto-Match →
            </Link>
          </div>
        )}
      </div>

      {/* Filter controls */}
      <div className="mb-8">
        <TankerFilters capacities={capacities} waterTypes={waterTypes} />
      </div>

      {/* Main Results Body */}
      <div>
        {/* Loading */}
        {tankers === null && !error && (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <Spinner />
            <p className="text-xs font-medium text-slate-400">Finding nearby tankers...</p>
          </div>
        )}

        {/* Error */}
        {error && (
          <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center rounded-2xl border border-rose-200 bg-rose-50/50 p-8">
            <p className="text-sm font-semibold text-rose-700">{error}</p>
            <button
              onClick={() => setRetryCount((n) => n + 1)}
              className="text-xs font-bold text-primary-600 hover:text-primary-700 hover:underline"
            >
              Try loading again
            </button>
          </div>
        )}

        {/* Empty State */}
        {tankers && tankers.length === 0 && !error && (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50/50 py-20 px-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
              🚛
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-ink">No tankers found</h3>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              No active tankers matched the current capacity or water type criteria in this area. Try clearing your filters or use our express booking request.
            </p>
            {(!user || user.role === "CUSTOMER") && (
              <div className="mt-5 flex justify-center gap-3">
                <Link
                  href="/request-tanker"
                  className="rounded-xl bg-primary-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-primary-700 transition"
                >
                  Request Tanker by Location
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Tanker Grid */}
        {tankers && tankers.length > 0 && (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {tankers.map((tanker) => (
                <TankerCard key={tanker.id} tanker={tanker} />
              ))}
            </div>
            {meta && (
              <div className="mt-10 border-t border-slate-200 pt-6">
                <Pagination meta={meta} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
