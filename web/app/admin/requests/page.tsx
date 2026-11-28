"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { adminService } from "@/services/adminService";
import { ApiError } from "@/services/apiClient";
import type { AdminBroadcastRequest, BroadcastRequestCounts, TankerRequestStatus } from "@/types/tankerRequest";
import type { PaginationMeta } from "@/types/api";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { PageControls } from "@/components/ui/PageControls";
import { formatCurrency } from "@/utils/decimal";

const FILTERS: { value: TankerRequestStatus | ""; label: string }[] = [
  { value: "", label: "All Requests" },
  { value: "SEARCHING", label: "Queued (In Pool)" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "EXPIRED", label: "Expired" },
  { value: "CANCELLED", label: "Cancelled" },
];

const STATUS_TONE: Record<TankerRequestStatus, "pending" | "success" | "neutral" | "danger"> = {
  SEARCHING: "pending",
  ACCEPTED: "success",
  EXPIRED: "neutral",
  CANCELLED: "danger",
};

const STATUS_LABELS: Record<TankerRequestStatus, string> = {
  SEARCHING: "Queued in Pool",
  ACCEPTED: "Accepted",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

export default function AdminBroadcastRequestsPage() {
  const [filter, setFilter] = useState<TankerRequestStatus | "">("");
  const [search, setSearch] = useState("");
  const [requests, setRequests] = useState<AdminBroadcastRequest[] | null>(null);
  const [counts, setCounts] = useState<BroadcastRequestCounts | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const statusParam = params.get("status") ?? "";
    if (FILTERS.some((f) => f.value === statusParam)) {
      setFilter(statusParam as TankerRequestStatus | "");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setRequests(null);
    adminService
      .listBroadcastRequests({ status: filter || undefined, page })
      .then((res) => {
        if (!cancelled) {
          setRequests(res.items);
          setMeta(res.meta);
          if (res.counts) setCounts(res.counts);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Unable to load broadcast requests.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filter, page]);

  useEffect(() => {
    setPage(1);
  }, [filter, search]);

  const filteredRequests = useMemo(() => {
    if (!requests) return [];
    if (!search.trim()) return requests;
    const q = search.toLowerCase();
    return requests.filter(
      (r) =>
        r.requestNumber.toLowerCase().includes(q) ||
        r.customer.name.toLowerCase().includes(q) ||
        (r.customer.phone && r.customer.phone.toLowerCase().includes(q)) ||
        r.deliveryAddressSnapshot.toLowerCase().includes(q) ||
        r.capacity.label.toLowerCase().includes(q) ||
        r.waterType.name.toLowerCase().includes(q) ||
        (r.acceptedSupplier && r.acceptedSupplier.businessName.toLowerCase().includes(q)) ||
        (r.order && r.order.orderNumber.toLowerCase().includes(q))
    );
  }, [requests, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
              Broadcast Requests & Pool Queue
            </h1>
            <span className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800 shrink-0">
              Live Operations
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 max-w-3xl">
            Monitor open tanker requests broadcast to the supplier pool, track how many customer orders are currently in queue waiting for supplier acceptance, and inspect fulfillment rates.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/admin/orders"
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
          >
            ← View Platform Orders
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-sky-300 bg-gradient-to-br from-sky-50 to-blue-50 p-3 sm:p-4 shadow-sm">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-sky-800 truncate">Queued in Pool</p>
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sky-600"></span>
            </span>
          </div>
          <p className="mt-1 sm:mt-2 font-display text-2xl sm:text-3xl font-extrabold text-sky-900">
            {counts?.queued ?? "—"}
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-sky-700 truncate">Waiting for supplier</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-800 truncate">Accepted</p>
          <p className="mt-1 sm:mt-2 font-display text-2xl sm:text-3xl font-extrabold text-emerald-900">
            {counts?.accepted ?? "—"}
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-emerald-700 truncate">Converted to orders</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 truncate">Expired</p>
          <p className="mt-1 sm:mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-800">
            {counts?.expired ?? "—"}
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-500 truncate">Unanswered timeout</p>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-rose-800 truncate">Cancelled</p>
          <p className="mt-1 sm:mt-2 font-display text-2xl sm:text-3xl font-extrabold text-rose-900">
            {counts?.cancelled ?? "—"}
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-rose-700 truncate">Withdrawn by customer</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm col-span-2 sm:col-span-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 truncate">Total Broadcasts</p>
          <p className="mt-1 sm:mt-2 font-display text-2xl sm:text-3xl font-extrabold text-ink">
            {counts?.total ?? "—"}
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-500 truncate">All-time request volume</p>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const isActive = filter === f.value;
            return (
              <button
                key={f.value || "all"}
                onClick={() => {
                  setPage(1);
                  setFilter(f.value);
                }}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  isActive
                    ? "bg-primary-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                {f.label}
                {f.value === "SEARCHING" && counts && counts.queued > 0 && (
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isActive ? "bg-white text-primary-700" : "bg-sky-100 text-sky-800"
                  }`}>
                    {counts.queued}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by request #, customer, area..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-9 pr-4 text-xs text-ink placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 shadow-sm"
          />
          <svg
            className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Loading state */}
      {requests === null && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {/* Empty State */}
      {requests && filteredRequests.length === 0 && (
        <Card className="p-12 text-center border-slate-200 bg-white">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-sky-50 text-sky-600">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </div>
          <h3 className="mt-3 font-display text-base font-bold text-ink">
            {filter === "SEARCHING"
              ? "Queue is currently clear"
              : "No broadcast requests match this criteria"}
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            {filter === "SEARCHING"
              ? "There are no pending customer requests waiting in the broadcast pool at this moment."
              : "Try switching filters or clearing your search term to see other requests."}
          </p>
        </Card>
      )}

      {/* Request Cards Grid */}
      {requests && filteredRequests.length > 0 && (
        <div className="space-y-3">
          {filteredRequests.map((req) => (
            <Card
              key={req.id}
              className="p-5 rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-slate-300 transition"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {/* Left: Request identification & Customer */}
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink">
                      {req.requestNumber}
                    </span>
                    <Badge tone={STATUS_TONE[req.status]}>
                      {STATUS_LABELS[req.status]}
                    </Badge>
                    <span className="text-[11px] text-slate-400">
                      {new Date(req.createdAt).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                    <div>
                      <p className="font-semibold text-slate-800">{req.customer.name}</p>
                      <p className="text-slate-500">
                        {req.customer.phone ?? "No phone"} {req.customer.email ? `· ${req.customer.email}` : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-700 line-clamp-1" title={req.deliveryAddressSnapshot}>
                        📍 {req.deliveryAddressSnapshot}
                      </p>
                      {req.deliveryLandmarkSnapshot && (
                        <p className="text-slate-400 text-[11px]">
                          Near {req.deliveryLandmarkSnapshot}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Middle: Capacity, Water Type, and Financials */}
                <div className="flex flex-wrap items-center justify-between sm:justify-start gap-4 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5">
                  <div className="text-xs">
                    <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                      {req.capacity.label}
                    </span>
                    <span className="ml-1.5 inline-block rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">
                      {req.waterType.name}
                    </span>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Payment: {req.paymentMethod}
                    </p>
                  </div>

                  <div className="text-right sm:min-w-[100px]">
                    <p className="font-display text-base font-extrabold text-ink">
                      {formatCurrency(String(req.totalAmount))}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Tanker: {formatCurrency(String(req.tankerPriceSnapshot ?? 0))}
                    </p>
                  </div>
                </div>

                {/* Right: Operational Status & Deep-Link */}
                <div className="border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5 w-full lg:w-56 shrink-0">
                  {req.status === "SEARCHING" && (
                    <div className="text-xs space-y-1">
                      <div className="flex items-center gap-1.5 text-sky-700 font-semibold">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-600"></span>
                        </span>
                        In Broadcast Pool
                      </div>
                      <p className="text-slate-500 text-[11px]">
                        Dispatched to {req.offersCount} supplier{req.offersCount === 1 ? "" : "s"}
                      </p>
                    </div>
                  )}

                  {req.status === "ACCEPTED" && req.acceptedSupplier && (
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-emerald-800">
                        ✓ {req.acceptedSupplier.businessName}
                      </p>
                      {req.order && (
                        <Link
                          href={`/admin/orders`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-600 hover:text-primary-700 hover:underline"
                        >
                          Order {req.order.orderNumber} ({req.order.status}) →
                        </Link>
                      )}
                    </div>
                  )}

                  {req.status === "EXPIRED" && (
                    <div className="text-xs text-slate-500">
                      <p className="font-medium text-slate-600">Request Expired</p>
                      <p className="text-[11px]">No supplier claimed within window</p>
                    </div>
                  )}

                  {req.status === "CANCELLED" && (
                    <div className="text-xs text-rose-600">
                      <p className="font-medium">Request Cancelled</p>
                      <p className="text-[11px] text-slate-400">Customer stopped search</p>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Pagination */}
      {meta && <PageControls meta={meta} onPage={setPage} />}
    </div>
  );
}
