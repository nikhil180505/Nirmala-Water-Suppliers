"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { adminService } from "@/services/adminService";
import { supplierService } from "@/services/supplierService";
import type { DashboardStats } from "@/types/admin";
import type { Order } from "@/types/order";
import { ApiError } from "@/services/apiClient";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { OrderStatusBadge } from "@/features/orders/components/OrderStatusBadge";
import { useLocale } from "@/i18n/LocaleProvider";

export default function AdminDashboardPage() {
  const { t } = useLocale();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [pendingSuppliers, setPendingSuppliers] = useState<number | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      adminService.getDashboardStats(),
      supplierService.listForAdmin("PENDING"),
      adminService.listAllOrders({ page: 1 }),
    ]).then(([statsResult, suppliersResult, ordersResult]) => {
      if (cancelled) return;
      if (statsResult.status === "fulfilled") setStats(statsResult.value);
      else setError(statsResult.reason instanceof ApiError ? statsResult.reason.message : "Unable to load the operations overview.");
      if (suppliersResult.status === "fulfilled") setPendingSuppliers(suppliersResult.value.items.length);
      if (ordersResult.status === "fulfilled") setRecentOrders(ordersResult.value.items.slice(0, 5));
    });
    return () => { cancelled = true; };
  }, []);

  if (error && !stats) return <p role="alert" className="text-sm text-status-danger">{error}</p>;
  if (!stats) return <div className="flex justify-center py-24"><Spinner /></div>;

  const summaries = [
    { label: t("Customers"), value: stats.totalCustomers, href: "/admin/customers" },
    { label: t("Suppliers"), value: stats.totalSuppliers, href: "/admin/suppliers" },
    { label: t("Active bookings"), value: stats.activeOrders, href: "/admin/orders" },
    { label: t("Pending approvals"), value: stats.pendingApprovals.suppliers + stats.pendingApprovals.tankers, href: "/admin/operations" },
  ];

  return <div className="space-y-8">
    <header className="border-b border-line pb-5">
      <h1 className="text-2xl font-semibold text-ink">{t("Home")}</h1>
      <p className="mt-2 text-sm text-ink-muted">{t("A concise snapshot of activity and items that need review.")}</p>
    </header>

    <section aria-label="Platform activity" className="grid grid-cols-2 gap-x-5 sm:grid-cols-4">
      {summaries.map((item) => <Link key={item.label} href={item.href} className="border-b border-line py-4 hover:text-primary-700">
        <span className="block text-sm text-ink-muted">{item.label}</span>
        <span className="mt-1 block font-display text-2xl font-semibold tabular-nums text-ink">{item.value}</span>
      </Link>)}
    </section>

    <section className="space-y-4" aria-labelledby="attention-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="attention-heading" className="text-lg font-semibold text-ink">{t("Needs review")}</h2><Link href="/admin/operations" className="min-h-11 py-2 text-sm font-semibold text-primary-700 hover:underline">{t("All operations")} →</Link></div>
      <div className="divide-y divide-line border-y border-line">
        <Link href="/admin/suppliers" className="flex min-h-16 items-center justify-between gap-4 py-3 hover:text-primary-700"><span><span className="block font-medium text-ink">Supplier approvals</span><span className="mt-1 block text-sm text-ink-muted">{pendingSuppliers === null ? "Loading" : `${pendingSuppliers} pending`}</span></span><span aria-hidden="true">→</span></Link>
        <Link href="/admin/tankers?status=PENDING_APPROVAL" className="flex min-h-16 items-center justify-between gap-4 py-3 hover:text-primary-700"><span><span className="block font-medium text-ink">Tanker approvals</span><span className="mt-1 block text-sm text-ink-muted">{stats.pendingApprovals.tankers} pending</span></span><span aria-hidden="true">→</span></Link>
      </div>
    </section>

    <section className="space-y-4" aria-labelledby="recent-orders-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><div><h2 id="recent-orders-heading" className="text-lg font-semibold text-ink">{t("Recent bookings")}</h2><p className="mt-1 text-sm text-ink-muted">{t("Latest activity from the booking list.")}</p></div><Link href="/admin/orders" className="min-h-11 py-2 text-sm font-semibold text-primary-700 hover:underline">{t("View bookings")} →</Link></div>
      {recentOrders === null ? <div className="flex justify-center py-8"><Spinner /></div> : recentOrders.length === 0 ? <p className="border-y border-line py-8 text-center text-sm text-ink-muted">No bookings recorded yet.</p> : <div className="divide-y divide-line border-y border-line">
        {recentOrders.map((order) => <Link key={order.id} href="/admin/orders" className="flex flex-wrap items-center justify-between gap-3 py-4 hover:bg-surface-sunk/50">
          <span className="min-w-0"><span className="block font-semibold text-ink">#{order.orderNumber} · {order.customer.name}</span><span className="mt-1 block truncate text-sm text-ink-muted">{order.tanker.capacity.label} · {order.tanker.waterType.name} · {order.tanker.supplier.businessName}</span></span><OrderStatusBadge status={order.status} />
        </Link>)}
      </div>}
    </section>
  </div>;
}
