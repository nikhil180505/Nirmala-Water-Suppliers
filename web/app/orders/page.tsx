"use client";

import { useRef, useState, useEffect, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { orderService } from "@/services/orderService";
import { tankerRequestService } from "@/services/tankerRequestService";
import { deliveryScheduleService } from "@/services/deliveryScheduleService";
import { ApiError } from "@/services/apiClient";
import type { Order } from "@/types/order";
import type { TankerRequest } from "@/types/tankerRequest";
import type { DeliverySchedule } from "@/types/schedule";
import { usePolling } from "@/hooks/usePolling";
import { formatCurrency } from "@/utils/decimal";
import { paymentMethodLabel, paymentStatusLabel, paymentStatusTone } from "@/utils/payment";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { OrderStatusBadge } from "@/features/orders/components/OrderStatusBadge";
import { CustomerScheduleCalendar } from "@/features/schedules/components/CustomerScheduleCalendar";
import { formatDeliveryWindow } from "@/utils/deliveryWindow";
import type { PaginationMeta } from "@/types/api";
import { PageControls } from "@/components/ui/PageControls";
import { useLocale } from "@/i18n/LocaleProvider";

const ACTIVE_ORDER_STATUSES = ["PENDING", "ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"];

function requestBadge(status: TankerRequest["status"], t: (value: string) => string) {
  switch (status) {
    case "SEARCHING":
      return <Badge tone="pending">{t("Finding nearby tankers…")}</Badge>;
    case "EXPIRED":
      return <Badge tone="danger">{t("No supplier accepted")}</Badge>;
    case "CANCELLED":
      return <Badge tone="danger">{t("Cancelled")}</Badge>;
    case "ACCEPTED":
      return <Badge tone="success">{t("Accepted")}</Badge>;
  }
}

function RequestCard({ request }: { request: TankerRequest }) {
  const { t } = useLocale();
  const isSearching = request.status === "SEARCHING";
  return (
    <Link href={`/requests/${request.id}`} className="block">
      <Card className={`p-5 transition hover:border-primary-400 hover:shadow-md ${isSearching ? "border-sky-300 bg-sky-50/30" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${isSearching ? "bg-sky-500 animate-ping" : "bg-slate-400"}`} />
            <span className="font-display font-bold text-sm text-ink">{request.requestNumber}</span>
          </div>
          {requestBadge(request.status, t)}
        </div>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-slate-400 block text-[11px]">Requested Tanker</span>
            <span className="font-semibold text-ink">
              {request.capacity.label} · {request.waterType.name}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">Destination</span>
            <span className="font-semibold text-ink truncate block">
              {request.deliveryAddressSnapshot}
            </span>
          </div>
        </div>

        {isSearching && (
          <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Estimated delivery: </span>
            {request.estimatedDeliveryWindow
              ? `between ${formatDeliveryWindow(request.estimatedDeliveryWindow.earliest, request.estimatedDeliveryWindow.latest)}`
              : "time not available yet; we’ll notify you when a supplier accepts."}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
          <span className="text-slate-500">
            {request.status === "SEARCHING"
              ? request.queuePosition !== null
                ? `Queue position #${request.queuePosition}`
                : "Queued for eligible suppliers"
              : new Date(request.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
          </span>
          <span className="font-bold text-primary-600">{t("Track Request →")}</span>
        </div>
      </Card>
    </Link>
  );
}

function OrderCard({ order, page }: { order: Order; page: number }) {
  const { t } = useLocale();
  const isActive = ACTIVE_ORDER_STATUSES.includes(order.status);
  return <Link href={`/orders/${order.id}?fromPage=${page}`} className="block border-b border-line py-4 hover:bg-surface-sunk/50">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="min-w-0"><span className="block font-semibold text-ink">#{order.orderNumber}</span><span className="mt-1 block text-sm text-ink-muted">{order.tanker.capacity.label} · {order.tanker.waterType.name}</span></span>
      <span className="flex flex-wrap items-center justify-end gap-3"><span className="font-semibold tabular-nums text-ink">{formatCurrency(order.totalAmount)}</span><OrderStatusBadge status={order.status} /></span>
    </div>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted"><span>{new Date(order.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}</span><span className="font-medium text-primary-700">{isActive ? t("Track delivery →") : t("View details →")}</span></div>
  </Link>;
}
function OrdersPageContent() {
  const { t } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectedToActiveDelivery = useRef(false);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [requests, setRequests] = useState<TankerRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initialTab = searchParams.get("tab") === "scheduled" ? "scheduled" : "orders";
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get("page") || 1)));
  const [orderMeta, setOrderMeta] = useState<PaginationMeta | null>(null);
  const [currentTab, setCurrentTab] = useState<"orders" | "scheduled">(initialTab);
  const [scheduledViewMode, setScheduledViewMode] = useState<"list" | "calendar">("list");
  const [schedules, setSchedules] = useState<DeliverySchedule[] | null>(null);
  const [schedulesLoading, setSchedulesLoading] = useState(false);
  const [scheduleActionError, setScheduleActionError] = useState<string | null>(null);
  const [deliveringTodayId, setDeliveringTodayId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSchedulesLoading(true);
    deliveryScheduleService
      .getMine()
      .then((data) => {
        if (!cancelled) setSchedules(data);
      })
      .catch(() => {
        if (!cancelled) setSchedules([]);
      })
      .finally(() => {
        if (!cancelled) setSchedulesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDeliverToday(id: string) {
    setScheduleActionError(null);
    setDeliveringTodayId(id);
    try {
      const res = await deliveryScheduleService.deliverToday(id);
      if (res.schedule) {
        setSchedules((prev) => prev?.map((s) => (s.id === id ? res.schedule : s)) ?? []);
      }
      if (res.request?.id) {
        router.push(`/requests/${res.request.id}`);
      }
    } catch (err) {
      setScheduleActionError(err instanceof ApiError ? err.message : "Unable to dispatch delivery today.");
    } finally {
      setDeliveringTodayId(null);
    }
  }

  async function handleSkipSchedule(id: string) {
    setScheduleActionError(null);
    try {
      const updated = await deliveryScheduleService.skip(id);
      setSchedules((prev) => prev?.map((s) => (s.id === id ? updated : s)) ?? []);
    } catch (err) {
      setScheduleActionError(err instanceof ApiError ? err.message : "Unable to skip delivery.");
    }
  }

  async function handleToggleScheduleStatus(schedule: DeliverySchedule) {
    setScheduleActionError(null);
    try {
      const newStatus = schedule.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
      const updated = await deliveryScheduleService.update(schedule.id, { status: newStatus });
      setSchedules((prev) => prev?.map((s) => (s.id === schedule.id ? updated : s)) ?? []);
    } catch (err) {
      setScheduleActionError(err instanceof ApiError ? err.message : "Unable to update schedule.");
    }
  }

  async function handleCancelSchedule(id: string) {
    setScheduleActionError(null);
    try {
      await deliveryScheduleService.delete(id);
      setSchedules((prev) => prev?.filter((s) => s.id !== id) ?? []);
    } catch (err) {
      setScheduleActionError(err instanceof ApiError ? err.message : "Unable to cancel schedule.");
    }
  }

  usePolling(
    () => Promise.all([orderService.getMine(page), tankerRequestService.getMine()]),
    [page],
    {
      intervalMs: 10_000,
      shouldContinue: ([orderResult, requestResult]) =>
        requestResult.some((r) => r.status === "SEARCHING") ||
        orderResult.items.some((o) => ACTIVE_ORDER_STATUSES.includes(o.status)),
      onResult: ([orderResult, requestResult]) => {
        setOrders(orderResult.items);
        setOrderMeta(orderResult.meta);
        setRequests(requestResult);
        setError(null);
        if (!redirectedToActiveDelivery.current) {
          const activeOrder = orderResult.items.find((order) => ACTIVE_ORDER_STATUSES.includes(order.status));
          const activeRequest = requestResult.find((request) => request.status === "SEARCHING");
          const destination = activeOrder
            ? `/orders/${activeOrder.id}`
            : activeRequest
              ? `/requests/${activeRequest.id}`
              : null;
          if (destination) {
            redirectedToActiveDelivery.current = true;
            router.replace(destination);
          }
        }
      },
      onError: (err) => setError(err instanceof ApiError ? err.message : "Unable to load your orders."),
    }
  );

  const searching = requests?.filter((r) => r.status === "SEARCHING") ?? [];
  const pastRequests = requests?.filter((r) => r.status === "EXPIRED" || r.status === "CANCELLED") ?? [];
  const activeOrders = orders?.filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status)) ?? [];
  const pastOrders = orders?.filter((o) => !ACTIVE_ORDER_STATUSES.includes(o.status)) ?? [];
  const loaded = orders !== null && requests !== null;
  const empty = loaded && orders.length === 0 && requests.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-ink">{t("My Bookings & Orders")}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {t("Real-time delivery progress, assigned vehicles, and past supply history.")}
          </p>
        </div>
        <Link
          href="/request-tanker"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-primary-500/20 hover:from-primary-500 hover:to-sky-500 transition"
        >
          <span>+ {t("Book a Tanker")}</span>
        </Link>
      </div>

      {/* Sub-Tabs: Orders vs Scheduled */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setCurrentTab("orders")}
          className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold transition ${
            currentTab === "orders"
              ? "bg-slate-900 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Orders & Deliveries ({orders?.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setCurrentTab("scheduled")}
          className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold transition ${
            currentTab === "scheduled"
              ? "bg-sky-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Scheduled Deliveries ({schedules?.length ?? 0})
        </button>
      </div>

      {scheduleActionError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
          {scheduleActionError}
        </div>
      )}

      {currentTab === "scheduled" ? (
        <div className="space-y-4">
          {/* Launch Dormancy Notice */}
          <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3">
            <span className="text-base select-none" aria-hidden="true">!</span>
            <div className="space-y-0.5">
              <div className="font-bold text-amber-900">Scheduled Delivery Processing Paused for Launch</div>
              <div className="text-amber-800 text-[11px] leading-relaxed">
                Automated scheduled delivery processing is currently disabled for launch. Occurrences will not be dispatched automatically. For water deliveries, please book an on-demand tanker or use &quot;Deliver Today Instead&quot; on existing schedules.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScheduledViewMode("list")}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold min-h-[44px] transition ${
                  scheduledViewMode === "list"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                List View
              </button>
              <button
                type="button"
                onClick={() => setScheduledViewMode("calendar")}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold min-h-[44px] transition ${
                  scheduledViewMode === "calendar"
                    ? "bg-sky-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Calendar View
              </button>
            </div>

            <Link
              href="/request-tanker"
              className="rounded-xl bg-primary-600 px-4 py-2.5 min-h-[44px] inline-flex items-center justify-center text-xs font-bold text-white shadow-sm hover:bg-primary-700 transition"
            >
              + Book On-Demand Tanker
            </Link>
          </div>

          {schedulesLoading && !schedules && (
            <div className="flex justify-center py-20">
              <Spinner />
            </div>
          )}

          {schedules && schedules.length === 0 && (
            <Card className="p-12 text-center border-slate-200">
              <h3 className="font-display text-lg font-bold text-ink">Scheduled Deliveries Paused</h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Automated recurring deliveries are temporarily disabled for early launch. On-demand tanker booking is fully active.
              </p>
              <Link
                href="/request-tanker"
                className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary-600 px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-primary-600/20 hover:bg-primary-700 transition"
              >
                <span>Book an On-Demand Tanker Now</span>
                <span>→</span>
              </Link>
            </Card>
          )}

          {schedules && schedules.length > 0 && scheduledViewMode === "calendar" && (
            <CustomerScheduleCalendar
              schedules={schedules}
              onDeliverToday={handleDeliverToday}
              onSkip={handleSkipSchedule}
              onToggleStatus={handleToggleScheduleStatus}
              onCancel={handleCancelSchedule}
              deliveringTodayId={deliveringTodayId}
            />
          )}

          {schedules && schedules.length > 0 && scheduledViewMode === "list" && (
            <div className="grid gap-4">
              {schedules.map((schedule) => {
                const freqLabel =
                  schedule.frequency === "EVERY_TWO_DAYS"
                    ? "Every 2 Days"
                    : schedule.frequency === "DAILY"
                    ? "Daily"
                    : schedule.frequency === "WEEKLY"
                    ? "Weekly"
                    : "One-Time Future";

                const statusTone =
                  schedule.status === "ACTIVE"
                    ? "success"
                    : schedule.status === "PAUSED"
                    ? "pending"
                    : "neutral";

                return (
                  <Card key={schedule.id} className="p-5 border-slate-200 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-base text-ink">
                          {freqLabel}
                        </span>
                        <Badge tone={statusTone}>{schedule.status}</Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {schedule.status === "ACTIVE" && (
                          <button
                            type="button"
                            disabled={deliveringTodayId === schedule.id}
                            onClick={() => void handleDeliverToday(schedule.id)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 transition disabled:opacity-50"
                          >
                            {deliveringTodayId === schedule.id ? "Dispatching…" : "Deliver Today Instead"}
                          </button>
                        )}
                        {schedule.status === "ACTIVE" && (
                          <button
                            type="button"
                            onClick={() => void handleSkipSchedule(schedule.id)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                          >
                            Skip Next
                          </button>
                        )}
                        {schedule.status !== "CANCELLED" && schedule.status !== "COMPLETED" && (
                          <button
                            type="button"
                            onClick={() => void handleToggleScheduleStatus(schedule)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                          >
                            {schedule.status === "ACTIVE" ? "Pause" : "Resume"}
                          </button>
                        )}
                        {schedule.status !== "CANCELLED" && (
                          <button
                            type="button"
                            onClick={() => void handleCancelSchedule(schedule.id)}
                            className="inline-flex min-h-[44px] items-center justify-center px-3.5 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 transition"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Tanker & Water</span>
                        <span className="font-semibold text-ink">
                          {schedule.capacity.label} · {schedule.waterType.name}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block text-[11px]">Next Scheduled Dispatch</span>
                        <span className="font-semibold text-primary-700">
                          {new Date(schedule.nextRunAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}{" "}
                          at {schedule.deliveryTime}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block text-[11px]">Delivery Point</span>
                        <span className="font-semibold text-ink truncate block">
                          {schedule.address.formattedAddress}
                        </span>
                      </div>
                    </div>

                    {schedule.occurrences && schedule.occurrences.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-slate-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                          Recent Occurrence Dispatches
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {schedule.occurrences.map((occ) => (
                            <span
                              key={occ.id}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border ${
                                occ.status === "DISPATCHED"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : occ.status === "SKIPPED"
                                  ? "bg-amber-50 text-amber-700 border-amber-200"
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                              }`}
                            >
                              <span>
                                {new Date(occ.scheduledFor).toLocaleDateString("en-IN", {
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                              <span>· {occ.status}</span>
                              {occ.request && (
                                <Link
                                  href={`/requests/${occ.request.id}`}
                                  className="underline font-bold ml-1 hover:text-emerald-900"
                                >
                                  {occ.request.requestNumber}
                                </Link>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Top Stats Overview Cards */}
      {loaded && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="p-4 flex items-center justify-between border-slate-200">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Active Deliveries</span>
              <span className="font-display text-2xl font-black text-emerald-600">
                {activeOrders.length}
              </span>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 text-lg">
              šš
            </span>
          </Card>

          <Card className="p-4 flex items-center justify-between border-slate-200">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Finding Tanker</span>
              <span className="font-display text-2xl font-black text-sky-600">
                {searching.length}
              </span>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600 text-lg">
              …
            </span>
          </Card>

          <Card className="p-4 flex items-center justify-between border-slate-200">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Past Completed</span>
              <span className="font-display text-2xl font-black text-slate-700">
                {pastOrders.length}
              </span>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600 text-lg">
              ✓
            </span>
          </Card>
        </div>
      )}

      {!loaded && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {/* Active Orders & Searching Requests */}
      {(searching.length > 0 || activeOrders.length > 0) && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="font-display text-base font-bold text-ink uppercase tracking-wider text-xs">
              {t("Active in Progress")}
            </h2>
          </div>
          <div className="grid gap-4">
            {searching.map((r) => (
              <RequestCard key={r.id} request={r} />
            ))}
            {activeOrders.map((o) => (
              <OrderCard key={o.id} order={o} page={page} />
            ))}
          </div>
        </section>
      )}

      {/* Past Orders */}
      {pastOrders.length > 0 && (
        <section className="space-y-3 pt-4">
          <h2 className="font-display text-base font-bold text-ink uppercase tracking-wider text-xs text-slate-500">
            {t("Past Deliveries")} ({pastOrders.length})
          </h2>
          <div className="grid gap-3">
            {pastOrders.map((o) => (
              <OrderCard key={o.id} order={o} page={page} />
            ))}
          </div>
        </section>
      )}
      {orderMeta && <PageControls meta={orderMeta} onPage={(nextPage) => {
        setPage(nextPage);
        const params = new URLSearchParams(searchParams.toString());
        params.set("page", String(nextPage));
        router.replace(`/orders?${params.toString()}`);
      }} />}

      {/* Past Requests (Expired/Cancelled) */}
      {pastRequests.length > 0 && (
        <section className="space-y-3 pt-4">
          <h2 className="font-display text-base font-bold text-ink uppercase tracking-wider text-xs text-slate-500">
            {t("Archived Requests")} ({pastRequests.length})
          </h2>
          <div className="grid gap-3">
            {pastRequests.map((r) => (
              <RequestCard key={r.id} request={r} />
            ))}
          </div>
        </section>
      )}

      {empty && (
        <Card className="p-12 text-center border-slate-200">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sky-50 text-2xl text-sky-600 mb-4">
            ’§
          </div>
          <h3 className="font-display text-lg font-bold text-ink">No deliveries yet</h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            Ready to receive clean, verified water? Place your first request in seconds.
          </p>
          <Link
            href="/request-tanker"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-primary-500/20"
          >
            <span>Book a Tanker Now</span>
            <span>→</span>
          </Link>
        </Card>
      )}
        </>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Spinner />
        </div>
      }
    >
      <OrdersPageContent />
    </Suspense>
  );
}


