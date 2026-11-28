"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { tankerService } from "@/services/tankerService";
import { ApiError } from "@/services/apiClient";
import type { Tanker, TankerApprovalHistoryEntry, TankerStatus } from "@/types/tanker";
import type { PaginationMeta } from "@/types/api";
import { formatCurrency } from "@/utils/decimal";
import { getTankerStatusDisplay } from "@/utils/tankerStatus";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { notify } from "@/components/ui/ToastViewport";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

const FILTERS: { value: TankerStatus | ""; label: string }[] = [
  { value: "PENDING_APPROVAL", label: "Pending Review" },
  { value: "ACTIVE", label: "Active Marketplace" },
  { value: "INACTIVE", label: "Paused" },
  { value: "REJECTED", label: "Rejected" },
  { value: "RETIRED", label: "Retired" },
  { value: "", label: "All Tankers" },
];

export default function AdminTankersPage() {
  const [filter, setFilter] = useState<TankerStatus | "">("PENDING_APPROVAL");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [tankers, setTankers] = useState<Tanker[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, TankerApprovalHistoryEntry[]>>({});
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [confirmingTanker, setConfirmingTanker] = useState<Tanker | null>(null);

  function load() {
    setTankers(null);
    tankerService
      .listForAdmin({ status: filter || undefined, page, limit: 20 })
      .then(({ items, meta: paginationMeta }) => {
        setTankers(items);
        setMeta(paginationMeta);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Unable to load tankers."));
  }

  useEffect(load, [filter, page]);

  async function toggleHistory(id: string) {
    setHistoryError(null);
    if (historyFor === id) {
      setHistoryFor(null);
      return;
    }
    setHistoryFor(id);
    if (history[id]) return;
    try {
      const items = await tankerService.getApprovalHistory(id);
      setHistory((current) => ({ ...current, [id]: items }));
    } catch (err) {
      setHistoryError(err instanceof ApiError ? err.message : "Could not load approval history.");
    }
  }

  async function handleApprove(id: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await tankerService.approve(id);
      notify("Tanker Approved", "success", "Vehicle is now active on the marketplace");
      setTankers((prev) => {
        if (!prev) return prev;
        if (filter === "") {
          return prev.map((t) => (t.id === id ? { ...t, status: "ACTIVE" } : t));
        }
        return prev.filter((t) => t.id !== id);
      });
      if (filter !== "") {
        setMeta((prev) => (prev ? { ...prev, totalCount: Math.max(0, prev.totalCount - 1) } : prev));
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not approve this tanker.";
      setActionError(message);
      notify("Approval Failed", "error", message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(id: string) {
    if (!rejectNotes.trim()) {
      setActionError("Please provide a reason for rejection.");
      return;
    }
    setActionError(null);
    setBusyId(id);
    try {
      await tankerService.reject(id, rejectNotes);
      notify("Tanker Rejected", "info", "Decision logged");
      setTankers((prev) => {
        if (!prev) return prev;
        if (filter === "") {
          return prev.map((t) => (t.id === id ? { ...t, status: "REJECTED", rejectionReason: rejectNotes } : t));
        }
        return prev.filter((t) => t.id !== id);
      });
      if (filter !== "") {
        setMeta((prev) => (prev ? { ...prev, totalCount: Math.max(0, prev.totalCount - 1) } : prev));
      }
      setRejectingId(null);
      setRejectNotes("");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not reject this tanker.";
      setActionError(message);
      notify("Rejection Failed", "error", message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
          Fleet Verification & Tanker Queue
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Verify vehicle registration, photographs, and water transport compliance.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value || "all"}
            onClick={() => {
              setFilter(f.value);
              setPage(1);
            }}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
              filter === f.value
                ? "bg-primary-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}
      {actionError && <p className="text-xs text-rose-600">{actionError}</p>}

      {tankers === null && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {tankers && tankers.length === 0 && (
        <Card className="p-10 text-center border-slate-200">
          <p className="text-xs font-semibold text-slate-500">No tankers in this queue.</p>
        </Card>
      )}

      {tankers && tankers.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tankers.map((tanker) => {
            const display = getTankerStatusDisplay(tanker.status);
            const primaryPhoto = tanker.tankerPhotos?.find((p) => p.isPrimary) ?? tanker.tankerPhotos?.[0];
            const svgImg =
              tanker.capacity.liters <= 6000
                ? "/tanker-6000.svg"
                : tanker.capacity.liters <= 10000
                ? "/tanker-10000.svg"
                : "/tanker-15000.svg";

            return (
              <Card
                key={tanker.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-300 transition flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200 mb-3">
                    {primaryPhoto ? (
                      <Image
                        src={primaryPhoto.photoUrl}
                        alt={tanker.registrationNumber}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <Image
                        src={svgImg}
                        alt={tanker.registrationNumber}
                        fill
                        className="object-contain p-2"
                      />
                    )}
                    <div className="absolute top-2 right-2">
                      <Badge tone={display.tone}>{display.label}</Badge>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display font-extrabold text-base text-ink">
                        {tanker.capacity.label}
                      </h3>
                      <p className="text-xs text-slate-500">{tanker.waterType.name}</p>
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                      {tanker.registrationNumber}
                    </span>
                  </div>

                  <div className="mt-2 text-xs text-slate-600 space-y-1">
                    <p>
                      <span className="font-semibold text-slate-500">Supplier:</span>{" "}
                      {tanker.supplier.businessName}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-500">Base Price:</span>{" "}
                      {formatCurrency(tanker.price)}
                    </p>
                  </div>

                  {tanker.status === "REJECTED" && tanker.rejectionReason && (
                    <p className="mt-2 text-xs text-rose-600 bg-rose-50 p-2 rounded-lg">
                      Rejection: {tanker.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                  {(tanker.status === "PENDING_APPROVAL" || tanker.status === "REJECTED") && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === tanker.id}
                        onClick={() => setConfirmingTanker(tanker)}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 transition disabled:opacity-50"
                      >
                        {tanker.status === "REJECTED" ? "Re-Approve" : "Approve Tanker"}
                      </button>
                      {tanker.status === "PENDING_APPROVAL" && (
                        <button
                          type="button"
                          onClick={() => setRejectingId(rejectingId === tanker.id ? null : tanker.id)}
                          className="min-h-[44px] min-w-[80px] inline-flex items-center justify-center rounded-xl border border-rose-300 px-3.5 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition"
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  )}

                  {rejectingId === tanker.id && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                      <textarea
                        value={rejectNotes}
                        onChange={(e) => setRejectNotes(e.target.value)}
                        placeholder="Reason for rejection (required)..."
                        rows={2}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-ink focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busyId === tanker.id}
                        onClick={() => handleReject(tanker.id)}
                        className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 transition"
                      >
                        Confirm Rejection
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleHistory(tanker.id)}
                    className="min-h-[44px] inline-flex items-center text-xs font-semibold text-primary-600 hover:underline pt-1"
                  >
                    {historyFor === tanker.id ? "Hide review history" : "View review history"}
                  </button>

                  {historyFor === tanker.id && (
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                      {historyError && <p className="text-rose-600">{historyError}</p>}
                      {history[tanker.id]?.length ? (
                        history[tanker.id].map((entry) => (
                          <p key={entry.id} className="text-slate-600">
                            <span className="font-bold text-ink">{entry.action}</span> ({entry.previousStatus} → {entry.newStatus}) by {entry.actor.email ?? entry.actor.phone ?? entry.actor.id} on {new Date(entry.createdAt).toLocaleDateString("en-IN")}
                            {entry.reason && ` · Note: ${entry.reason}`}
                          </p>
                        ))
                      ) : (
                        <p className="text-slate-400">No review logs.</p>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs">
          <span className="text-slate-500">Page {meta.page} of {meta.totalPages}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {confirmingTanker && (
        <ConfirmDialog
          title="Approve This Tanker?"
          description={`${confirmingTanker.registrationNumber} (${confirmingTanker.capacity.label}) will become active on the marketplace.`}
          confirmLabel="Approve Tanker"
          busy={busyId === confirmingTanker.id}
          onCancel={() => setConfirmingTanker(null)}
          onConfirm={() => {
            void handleApprove(confirmingTanker.id);
            setConfirmingTanker(null);
          }}
        />
      )}
    </div>
  );
}
