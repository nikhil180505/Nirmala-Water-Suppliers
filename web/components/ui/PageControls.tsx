"use client";

import type { PaginationMeta } from "@/types/api";
import { useLocale } from "@/i18n/LocaleProvider";

export function PageControls({ meta, onPage }: { meta: PaginationMeta; onPage: (page: number) => void }) {
  const { t } = useLocale();
  if (meta.totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
      <p className="text-sm text-slate-600">{t("Page ")}{meta.page}{t(" of ")}{meta.totalPages} · {meta.totalCount} {t("results")}</p>
      <div className="flex gap-2">
        <button type="button" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-40">{t("Previous")}</button>
        <button type="button" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-40">{t("Next")}</button>
      </div>
    </nav>
  );
}
