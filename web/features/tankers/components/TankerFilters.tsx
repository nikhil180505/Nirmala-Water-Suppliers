"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { TankerCapacity, WaterType } from "@/types/tanker";

interface TankerFiltersProps {
  capacities: TankerCapacity[];
  waterTypes: WaterType[];
}

export function TankerFilters({ capacities, waterTypes }: TankerFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeCapacity = searchParams.get("capacityId") ?? "";
  const activeWaterType = searchParams.get("waterTypeId") ?? "";
  const activeSort = searchParams.get("sortBy") ?? "newest";

  const hasActiveFilters = Boolean(activeCapacity || activeWaterType || (activeSort && activeSort !== "newest"));

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.delete("page"); // any filter change resets to page 1
    router.push(`/tankers?${params.toString()}`);
  }

  function clearAllFilters() {
    router.push("/tankers");
  }

  const selectClasses =
    "rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Filters:
        </span>

        {/* Capacity Filter */}
        <select
          aria-label="Filter by capacity"
          className={selectClasses}
          value={activeCapacity}
          onChange={(e) => updateParam("capacityId", e.target.value)}
        >
          <option value="">All Capacities</option>
          {capacities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} ({c.liters.toLocaleString()} L)
            </option>
          ))}
        </select>

        {/* Water Type Filter */}
        <select
          aria-label="Filter by water type"
          className={selectClasses}
          value={activeWaterType}
          onChange={(e) => updateParam("waterTypeId", e.target.value)}
        >
          <option value="">All Water Types</option>
          {waterTypes.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>

        {/* Reset button if active */}
        {hasActiveFilters && (
          <button
            onClick={clearAllFilters}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 shadow-sm hover:bg-rose-50 hover:border-rose-200 transition"
          >
            Clear Filters ×
          </button>
        )}
      </div>

      {/* Sort Selector */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Sort by:
        </span>
        <select
          aria-label="Sort by"
          className={selectClasses}
          value={activeSort}
          onChange={(e) => updateParam("sortBy", e.target.value)}
        >
          <option value="newest">Newest Fleet</option>
          <option value="price_asc">Price: Low to high</option>
          <option value="price_desc">Price: High to low</option>
        </select>
      </div>
    </div>
  );
}
