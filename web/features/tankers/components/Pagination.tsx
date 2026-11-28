"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { PaginationMeta } from "@/types/api";

export function Pagination({ meta }: { meta: PaginationMeta }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function goToPage(page: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(page));
    router.push(`/tankers?${params.toString()}`);
  }

  if (meta.totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between">
      <p className="text-xs font-medium text-slate-500">
        Showing page <span className="font-bold text-ink">{meta.page}</span> of{" "}
        <span className="font-bold text-ink">{meta.totalPages}</span>
      </p>

      <div className="flex items-center gap-2">
        <button
          onClick={() => goToPage(meta.page - 1)}
          disabled={meta.page <= 1}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition hover:border-slate-300 disabled:opacity-40 disabled:hover:border-slate-200"
        >
          ← Previous
        </button>
        <button
          onClick={() => goToPage(meta.page + 1)}
          disabled={meta.page >= meta.totalPages}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition hover:border-slate-300 disabled:opacity-40 disabled:hover:border-slate-200"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
