"use client";

import { useEffect, useState } from "react";
import { supplierService } from "@/services/supplierService";
import { ApiError } from "@/services/apiClient";
import type { SupplierProfile, SupplierVerificationStatus } from "@/types/supplier";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { notify } from "@/components/ui/ToastViewport";
import type { PaginationMeta } from "@/types/api";
import { PageControls } from "@/components/ui/PageControls";

const FILTERS: { value: SupplierVerificationStatus | ""; label: string }[] = [
  { value: "PENDING", label: "Pending Approvals" },
  { value: "APPROVED", label: "Approved Active" },
  { value: "REJECTED", label: "Rejected" },
  { value: "", label: "All Suppliers" },
];

const STATUS_TONE: Record<SupplierVerificationStatus, "success" | "pending" | "danger"> = {
  PENDING: "pending",
  APPROVED: "success",
  REJECTED: "danger",
};

export default function AdminSuppliersPage() {
  const [filter, setFilter] = useState<SupplierVerificationStatus | "">("PENDING");
  const [suppliers, setSuppliers] = useState<SupplierProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [confirmingSupplier, setConfirmingSupplier] = useState<SupplierProfile | null>(null);
  const [suspendingSupplier, setSuspendingSupplier] = useState<SupplierProfile | null>(null);
  const [unsuspendingSupplier, setUnsuspendingSupplier] = useState<SupplierProfile | null>(null);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  function load() {
    setError(null);
    setRefreshing(true);
    supplierService
      .listForAdmin(filter || undefined, page)
      .then(({ items, meta: responseMeta }) => { setSuppliers(items); setMeta(responseMeta); })
      .catch((err) => {
        setSuppliers(null);
        setMeta(null);
        setError(err instanceof ApiError ? err.message : "Unable to load suppliers.");
      })
      .finally(() => setRefreshing(false));
  }

  useEffect(load, [filter, page]);

  async function handleApprove(id: string, name: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await supplierService.approve(id);
      notify("Supplier Approved", "success", `${name} is verified for fleet operations`);
      setSuppliers((prev) => (prev ? prev.filter((s) => s.id !== id) : prev));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not approve this supplier.");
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
      await supplierService.reject(id, rejectNotes);
      notify("Supplier Rejected", "info", "Decision has been logged");
      setSuppliers((prev) => (prev ? prev.filter((s) => s.id !== id) : prev));
      setRejectingId(null);
      setRejectNotes("");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not reject this supplier.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSuspend(id: string, name: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await supplierService.suspend(id);
      notify("Supplier Suspended", "info", `${name}'s account has been suspended and availability paused.`);
      setSuppliers((prev) =>
        prev ? prev.map((s) => (s.id === id ? { ...s, userStatus: "SUSPENDED" as const, isAvailable: false } : s)) : prev
      );
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not suspend this supplier.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnsuspend(id: string, name: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await supplierService.unsuspend(id);
      notify("Supplier Reactivated", "success", `${name}'s account is active.`);
      setSuppliers((prev) =>
        prev ? prev.map((s) => (s.id === id ? { ...s, userStatus: "ACTIVE" as const } : s)) : prev
      );
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not reactivate this supplier.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
          Supplier Operations & Verification
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Verify supplier commercial legitimacy before granting marketplace dispatch rights.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value || "all"}
            onClick={() => { setPage(1); setFilter(f.value); }}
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

      {refreshing && suppliers !== null && <p role="status" className="text-xs text-slate-500">Updating supplier listâ€¦</p>}

      {error && <p className="text-xs text-rose-600">{error}</p>}
      {actionError && <p className="text-xs text-rose-600">{actionError}</p>}

      {suppliers === null && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {suppliers && suppliers.length === 0 && (
        <Card className="p-10 text-center border-slate-200">
          <p className="text-xs font-semibold text-slate-500">No suppliers in this review queue.</p>
        </Card>
      )}

      {suppliers && suppliers.length > 0 && (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2" aria-busy={refreshing}>
          {suppliers.map((supplier) => (
            <Card
              key={supplier.id}
              className="min-w-0 overflow-hidden p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex min-w-0 items-start justify-between gap-2 sm:gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-2 sm:gap-3">
                    <div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-600 text-white font-bold text-base shadow-sm">
                      {supplier.businessName.charAt(0)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words [overflow-wrap:anywhere] font-display font-semibold text-base text-ink">
                        {supplier.businessName}
                      </h3>
                      <p className="break-words [overflow-wrap:anywhere] text-xs text-slate-500">
                        {supplier.email ?? "No email provided"} {supplier.phone && <span>· {supplier.phone}</span>}
                      </p>
                    </div>
                  </div>

                  <div className="flex max-w-[42%] shrink-0 flex-col items-end gap-1.5">
                    <Badge tone={STATUS_TONE[supplier.verificationStatus]}>
                      {supplier.verificationStatus}
                    </Badge>
                    {supplier.userStatus === "SUSPENDED" && (
                      <Badge tone="danger">Suspended</Badge>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                  <p>
                    <span className="font-semibold text-slate-500">Availability:</span>{" "}
                    {supplier.isAvailable ? "Active for orders" : "Paused"}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-500">Rating:</span>{" "}
                    {supplier.rating.averageRating.toFixed(1)} ({supplier.rating.totalReviews} reviews)
                  </p>
                  {supplier.verificationNotes && (
                    <p className="break-words [overflow-wrap:anywhere] text-rose-600 bg-rose-50 p-2 rounded-lg mt-2">
                      Notes: {supplier.verificationNotes}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-col items-stretch gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                {supplier.verificationStatus === "PENDING" ? (
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <button
                      type="button"
                      disabled={refreshing || busyId === supplier.id}
                      onClick={() => setConfirmingSupplier(supplier)}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 transition disabled:opacity-50"
                    >
                      Approve Supplier
                    </button>
                    <button
                      type="button"
                      disabled={refreshing || busyId === supplier.id}
                      onClick={() => setRejectingId(rejectingId === supplier.id ? null : supplier.id)}
                      className="min-h-[44px] min-w-[80px] inline-flex items-center justify-center rounded-xl border border-rose-300 px-4 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500 font-medium">Account Controls</span>
                )}

                {supplier.userStatus === "SUSPENDED" ? (
                  <button
                    type="button"
                    disabled={refreshing || busyId === supplier.id}
                    onClick={() => setUnsuspendingSupplier(supplier)}
                    className="min-h-[44px] w-full shrink-0 inline-flex items-center justify-center rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-50 sm:w-auto"
                  >
                    Unsuspend Supplier
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={refreshing || busyId === supplier.id}
                    onClick={() => setSuspendingSupplier(supplier)}
                    className="min-h-[44px] w-full shrink-0 inline-flex items-center justify-center rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 transition disabled:opacity-50 sm:w-auto"
                  >
                    Suspend Supplier
                  </button>
                )}
              </div>

              {rejectingId === supplier.id && (
                <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <textarea
                    value={rejectNotes}
                    onChange={(e) => setRejectNotes(e.target.value)}
                    placeholder="Reason for rejection (required)..."
                    rows={2}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-ink focus:border-primary-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busyId === supplier.id}
                    onClick={() => handleReject(supplier.id)}
                    className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 transition"
                  >
                    Confirm Rejection
                  </button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {meta && <PageControls meta={meta} onPage={setPage} />}

      {confirmingSupplier && (
        <ConfirmDialog
          title="Approve This Supplier?"
          description={`${confirmingSupplier.businessName} will be granted marketplace access to register tankers and accept customer orders.`}
          confirmLabel="Approve Supplier"
          busy={busyId === confirmingSupplier.id}
          onCancel={() => setConfirmingSupplier(null)}
          onConfirm={() => {
            void handleApprove(confirmingSupplier.id, confirmingSupplier.businessName);
            setConfirmingSupplier(null);
          }}
        />
      )}

      {suspendingSupplier && (
        <ConfirmDialog
          title={`Suspend ${suspendingSupplier.businessName}?`}
          description="This will suspend the supplier's login account, revoke marketplace availability, and prevent receiving new dispatch requests."
          confirmLabel="Suspend Supplier"
          busy={busyId === suspendingSupplier.id}
          onCancel={() => setSuspendingSupplier(null)}
          onConfirm={() => {
            void handleSuspend(suspendingSupplier.id, suspendingSupplier.businessName);
            setSuspendingSupplier(null);
          }}
        />
      )}

      {unsuspendingSupplier && (
        <ConfirmDialog
          title={`Reactivate ${unsuspendingSupplier.businessName}?`}
          description="This will restore the supplier's account status to active so they can log into Nirmala Water Supplier."
          confirmLabel="Reactivate Supplier"
          busy={busyId === unsuspendingSupplier.id}
          onCancel={() => setUnsuspendingSupplier(null)}
          onConfirm={() => {
            void handleUnsuspend(unsuspendingSupplier.id, unsuspendingSupplier.businessName);
            setUnsuspendingSupplier(null);
          }}
        />
      )}
    </div>
  );
}
