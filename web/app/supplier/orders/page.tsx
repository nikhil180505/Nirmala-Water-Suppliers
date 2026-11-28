"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/services/apiClient";
import type { Order, OrderStatus } from "@/types/order";
import { formatCurrency } from "@/utils/decimal";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { OrderStatusBadge } from "@/features/orders/components/OrderStatusBadge";
import { Badge } from "@/components/ui/Badge";
import { paymentMethodLabel, paymentStatusLabel, paymentStatusTone } from "@/utils/payment";
import type { PaginationMeta } from "@/types/api";
import { PageControls } from "@/components/ui/PageControls";

const FILTERS: { value: OrderStatus | ""; label: string }[] = [
  { value: "", label: "All Orders" },
  { value: "PENDING", label: "Needs Action" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "DISPATCHED", label: "Dispatched" },
  { value: "ARRIVED", label: "Arrived" },
  { value: "DELIVERING", label: "Delivering" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function SupplierOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "">("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);

  useEffect(() => {
    let cancelled = false;
    setOrders(null);
    setError(null);
    orderService
      .getSupplierOrders(statusFilter || undefined, page)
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
  }, [statusFilter, page]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
          Orders & Requests Queue
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Track customer water deliveries from dispatch to completion and payment confirmation.
        </p>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => { setPage(1); setStatusFilter(f.value); }}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold transition ${
              statusFilter === f.value
                ? "bg-primary-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {orders === null && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {orders && orders.length === 0 && (
        <Card className="p-10 text-center border-slate-200">
          <p className="text-xs font-semibold text-slate-500">No orders match this filter.</p>
        </Card>
      )}

      {orders && orders.length > 0 && (
        <div className="grid gap-3">
          {orders.map((order) => (
            <Link key={order.id} href={`/supplier/orders/${order.id}`} className="block">
              <Card className="p-5 transition hover:border-primary-400 hover:shadow-md bg-white border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-display font-extrabold text-base text-ink">
                      #{order.orderNumber}
                    </span>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <span className="font-display font-black text-base text-ink">
                    {formatCurrency(order.totalAmount)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs border-t border-slate-100 pt-3">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Customer</span>
                    <span className="font-semibold text-ink">{order.customer.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Tanker & Water</span>
                    <span className="font-semibold text-ink">
                      {order.tanker.capacity.label} — {order.tanker.waterType.name}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Destination</span>
                    <span className="font-semibold text-ink truncate block">
                      {order.deliveryAddressSnapshot}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                  <div className="flex items-center gap-2">
                    {order.payment && (
                      <Badge tone={paymentStatusTone(order.payment.status)}>
                        {paymentMethodLabel(order.payment.method)} · {paymentStatusLabel(order.payment.status)}
                      </Badge>
                    )}
                    <span className="text-slate-400 text-[11px]">
                      {new Date(order.createdAt).toLocaleDateString("en-IN", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  <span className="font-bold text-primary-600">Open Delivery Console →</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      {meta && <PageControls meta={meta} onPage={setPage} />}
    </div>
  );
}
