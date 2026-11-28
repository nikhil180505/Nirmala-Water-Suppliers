"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { adminService } from "@/services/adminService";
import { ApiError } from "@/services/apiClient";
import type { Order, OrderStatus } from "@/types/order";
import { formatCurrency } from "@/utils/decimal";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { OrderStatusBadge } from "@/features/orders/components/OrderStatusBadge";
import type { PaginationMeta } from "@/types/api";
import { PageControls } from "@/components/ui/PageControls";

const FILTERS: { value: OrderStatus | ""; label: string }[] = [
  { value: "", label: "All Orders" },
  { value: "PENDING", label: "Pending" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "DISPATCHED", label: "Dispatched" },
  { value: "ARRIVED", label: "Arrived" },
  { value: "DELIVERING", label: "Delivering" },
  { value: "COMPLETED", label: "Completed" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function AdminOrdersPage() {
  const [filter, setFilter] = useState<OrderStatus | "">("");
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [queuedRequestsCount, setQueuedRequestsCount] = useState<number | null>(null);

  useEffect(() => {
    adminService
      .listBroadcastRequests({ status: "SEARCHING", page: 1 })
      .then(({ counts }) => {
        setQueuedRequestsCount(counts?.queued ?? 0);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("status") ?? "";
    if (FILTERS.some((option) => option.value === status)) setFilter(status as OrderStatus | "");
    const requestedPage = Number(params.get("page"));
    if (Number.isInteger(requestedPage) && requestedPage > 0) setPage(requestedPage);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setOrders(null);
    adminService
      .listAllOrders({ status: filter || undefined, page })
      .then(({ items, meta: responseMeta }) => {
        if (!cancelled) { setOrders(items); setMeta(responseMeta); }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Unable to load orders.");
      });
    return () => {
      cancelled = true;
    };
  }, [filter, page]);

  useEffect(() => { setPage(1); }, [filter, search]);

  const filteredOrders = useMemo(() => {
    if (!orders) return [];
    if (!search.trim()) return orders;
    const q = search.toLowerCase();
    return orders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customer.name.toLowerCase().includes(q) ||
        o.tanker.supplier.businessName.toLowerCase().includes(q) ||
        o.tanker.registrationNumber.toLowerCase().includes(q)
    );
  }, [orders, search]);

  const stats = useMemo(() => {
    if (!orders) return { total: 0, active: 0, completed: 0, totalAmount: 0 };
    return {
      total: orders.length,
      active: orders.filter((o) =>
        ["PENDING", "ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"].includes(o.status)
      ).length,
      completed: orders.filter((o) => o.status === "COMPLETED").length,
      totalAmount: orders
        .filter((o) => o.status === "COMPLETED")
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
    };
  }, [orders]);
  const returnToOrders = `/admin/orders${filter ? `?status=${filter}&page=${page}` : page > 1 ? `?page=${page}` : ""}`;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Platform Orders</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Track, audit, and inspect all customer deliveries across all registered suppliers.
          </p>
        </div>
      </div>

      {/* Top Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">Orders Shown</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-ink">{orders?.length ?? "—"}</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-blue-700 truncate">Active In Transit</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-primary-600">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-emerald-700 truncate">Completed</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-emerald-700">{stats.completed}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">Delivered Volume</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-ink truncate">
            {formatCurrency(String(stats.totalAmount))}
          </p>
        </div>
      </div>

      {/* Broadcast Pool Queue Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3 w-3 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-600"></span>
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-900">Broadcast Requests Queue</p>
            <p className="text-sm text-sky-800">
              {queuedRequestsCount !== null ? (
                <>
                  <strong className="font-bold">{queuedRequestsCount}</strong> request{queuedRequestsCount === 1 ? "" : "s"} currently in the open broadcast pool waiting for a supplier.
                </>
              ) : (
                "Loading open requests in broadcast pool..."
              )}
            </p>
          </div>
        </div>
        <Link
          href="/admin/requests"
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-sky-500 transition shrink-0"
        >
          View Broadcast Requests Queue →
        </Link>
      </div>

      {/* Controls: Filter Pills & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const isActive = filter === f.value;
            return (
              <button
                key={f.value || "all"}
                onClick={() => { setPage(1); setFilter(f.value); }}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-xs font-semibold transition-all duration-150 ${
                  isActive
                    ? "bg-slate-900 text-white shadow-sm ring-2 ring-slate-900/10"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <input
            type="text"
            placeholder="Search order #, customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-3.5 pr-10 text-xs text-ink placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-xs text-slate-400 hover:text-ink"
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {orders === null && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {orders && filteredOrders.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 py-16 text-center">
          <p className="text-sm font-medium text-slate-600">No orders found.</p>
          <p className="mt-1 text-xs text-slate-400">Try adjusting your status filter or search query.</p>
        </div>
      )}

      {/* Orders Table */}
      {filteredOrders.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 p-3 sm:p-4 lg:hidden">
            {filteredOrders.map((order) => (
              <article key={order.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-sm font-bold text-ink">{order.orderNumber}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {new Date(order.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <div className="shrink-0"><OrderStatusBadge status={order.status} /></div>
                </div>

                <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-sm">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Customer & delivery</p>
                    <p className="mt-1 font-semibold text-ink">{order.customer.name}</p>
                    <p className="break-words text-xs text-slate-600">{order.deliveryAddressSnapshot}</p>
                  </div>

                  <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Supplier & tanker</p>
                      <p className="mt-1 break-words text-xs font-semibold text-slate-800">{order.tanker.supplier.businessName}</p>
                      <p className="break-all font-mono text-[10px] text-slate-500">{order.tanker.registrationNumber}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Capacity & water</p>
                      <p className="mt-1 text-xs font-semibold text-primary-700">{order.tanker.capacity.label}</p>
                      <p className="break-words text-xs text-slate-600">{order.tanker.waterType.name}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Amount · {order.payment?.method ?? "COD"}</p>
                      <p className="mt-0.5 font-display text-base font-bold text-ink">{formatCurrency(order.totalAmount)}</p>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <Link
                      href={`/orders/${order.id}?from=${encodeURIComponent(returnToOrders)}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary-200 px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
                    >
                      Inspect order
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order Number</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Supplier & Fleet</th>
                  <th className="px-4 py-3">Capacity & Water</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-ink">
                      {order.orderNumber}
                      <p className="text-[10px] font-normal text-slate-400 font-sans">
                        {new Date(order.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-ink">{order.customer.name}</span>
                      <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                        {order.deliveryAddressSnapshot}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-800">
                        {order.tanker.supplier.businessName}
                      </span>
                      <p className="font-mono text-[10px] text-slate-500">
                        {order.tanker.registrationNumber}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded bg-blue-50 px-2 py-0.5 font-semibold text-primary-700">
                        {order.tanker.capacity.label}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5">{order.tanker.waterType.name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-display font-bold text-ink">
                        {formatCurrency(order.totalAmount)}
                      </span>
                      <p className="text-[10px] text-slate-400 uppercase">{order.payment?.method ?? "COD"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/orders/${order.id}?from=${encodeURIComponent(returnToOrders)}`}
                        className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:text-primary-700 hover:underline"
                      >
                        Inspect →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {meta && <PageControls meta={meta} onPage={setPage} />}
    </div>
  );
}
