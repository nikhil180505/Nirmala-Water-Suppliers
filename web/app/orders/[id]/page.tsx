"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/services/apiClient";
import type { Order, OrderStatus } from "@/types/order";
import { formatCurrency } from "@/utils/decimal";
import { formatDeliveryWindow } from "@/utils/deliveryWindow";
import { getOrderStatusDisplay } from "@/utils/orderStatus";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { OrderStatusBadge } from "@/features/orders/components/OrderStatusBadge";
import { CancelOrderControl } from "@/features/orders/components/CancelOrderControl";
import { ReviewForm } from "@/features/reviews/components/ReviewForm";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { usePolling } from "@/hooks/usePolling";
import { useAuth } from "@/hooks/useAuth";
import { buildDirectionsUrl, isNavigationRelevant } from "@/utils/navigation";
import { trackingService } from "@/services/trackingService";
import type { LiveLocation } from "@/types/tracking";
import LocationMapPicker from "@/features/location/LocationMapPicker";
import { TankerPhotoGallery } from "@/components/ui/TankerPhotoGallery";
import {
  ONLINE_PAYMENT_NOTE,
  paymentMethodLabel,
  paymentStatusLabel,
  paymentStatusTone,
} from "@/utils/payment";

function orderIsSettled(order: Order) {
  const deliveryDone = ["COMPLETED", "CANCELLED", "REJECTED"].includes(order.status);
  const paymentDone = !order.payment || order.payment.status !== "PENDING" || order.status !== "COMPLETED";
  return deliveryDone && paymentDone;
}

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const requestedFromPage = Number(searchParams.get("fromPage"));
  const fromPage = Number.isInteger(requestedFromPage) && requestedFromPage > 0 ? requestedFromPage : 1;
  const adminReturn = searchParams.get("from");
  const backHref = user?.role === "ADMIN"
    ? adminReturn && /^\/admin\/orders(?:[?#]|$)/.test(adminReturn) ? adminReturn : "/admin/orders"
    : user?.role === "SUPPLIER" ? "/supplier/orders" : fromPage > 1 ? `/orders?page=${fromPage}` : "/orders";
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [savingMethod, setSavingMethod] = useState(false);
  const [liveLocation, setLiveLocation] = useState<LiveLocation | null>(null);
  const [trackingError, setTrackingError] = useState("");
  const trackingActive = !!order && ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"].includes(order.status);

  const estimatedWindowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasAutoScrolled = useRef(false);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const windowData = (order as unknown as { queueEstimate?: { estimatedDeliveryWindow?: { earliest: string; latest: string } } })?.queueEstimate?.estimatedDeliveryWindow;
    if (!windowData || hasAutoScrolled.current) return;
    hasAutoScrolled.current = true;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const performScroll = () => {
      if (estimatedWindowRef.current) {
        estimatedWindowRef.current.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "start",
        });
        headingRef.current?.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
      }
    };

    requestAnimationFrame(performScroll);
    const timer = setTimeout(performScroll, 120);

    return () => clearTimeout(timer);
  }, [order]);

  usePolling(() => orderService.getById(params.id), [params.id], {
    intervalMs: 10_000,
    shouldContinue: (result) => !orderIsSettled(result),
    onResult: (result) => {
      setOrder(result);
      setError(null);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 404) setError("Order not found.");
      else if (!order) setError("Unable to load this order.");
    },
  });

  usePolling(() => trackingService.get(params.id), [params.id, trackingActive], {
    intervalMs: 15_000,
    enabled: trackingActive,
    onResult: (result) => {
      setLiveLocation(result);
      setTrackingError("");
    },
    onError: (err) =>
      setTrackingError(err instanceof ApiError ? err.message : "Live location is temporarily unavailable."),
  });

  async function changeMethod(method: "COD" | "ONLINE") {
    if (!order || order.payment?.method === method) return;
    setActionError(null);
    setSavingMethod(true);
    try {
      setOrder(await orderService.updatePaymentMethod(order.id, method));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Unable to update payment method.");
    } finally {
      setSavingMethod(false);
    }
  }

  if (error && !order) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center text-sm text-status-danger">
        {error}
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  const deliveryLat = Number(order.deliveryLatitudeSnapshot ?? order.address?.latitude ?? 12.9716);
  const deliveryLng = Number(order.deliveryLongitudeSnapshot ?? order.address?.longitude ?? 77.5946);
  const deliveryAddress = order.deliveryAddressSnapshot || order.address?.formattedAddress || "Delivery Address";
  const deliveryLandmark = order.deliveryLandmarkSnapshot || order.address?.landmark;

  const navigationUrl = isNavigationRelevant(order.status)
    ? buildDirectionsUrl(order.tanker.supplier, {
        latitude: deliveryLat,
        longitude: deliveryLng,
      })
    : null;

  // Timeline sequence matching mockup horizontal tracker
  const stages: { key: OrderStatus; label: string }[] = [
    { key: "PENDING", label: "Confirmed" },
    { key: "ACCEPTED", label: "Tanker Assigned" },
    { key: "DISPATCHED", label: "On the way" },
    { key: "ARRIVED", label: "Arriving Soon" },
    { key: "COMPLETED", label: "Delivered" },
  ];

  const statusOrderIndex = (status: OrderStatus) => {
    switch (status) {
      case "PENDING":
        return 0;
      case "ACCEPTED":
        return 1;
      case "DISPATCHED":
        return 2;
      case "ARRIVED":
      case "DELIVERING":
        return 3;
      case "COMPLETED":
        return 4;
      default:
        return -1;
    }
  };

  const currentStageIndex = statusOrderIndex(order.status);
  const isLocationStale = Boolean(
    trackingActive &&
      liveLocation?.updatedAt &&
      Date.now() - new Date(liveLocation.updatedAt).getTime() > 2 * 60 * 1000
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top Header (Matches Mockup Panel 3 Header) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3">
          <Link
            href={backHref}
            className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-primary-600 hover:border-primary-300 transition"
            aria-label="Back to orders list"
          >
            ←
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
                Order #{order.orderNumber}
              </h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Placed on {new Date(order.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 hidden sm:inline">Need assistance?</span>
          {order.tanker.supplier.user?.phone && (
            <a
              href={`tel:${order.tanker.supplier.user.phone}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 min-h-[44px] text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition"
            >
              <span>📞 Contact Supplier</span>
            </a>
          )}
        </div>
      </div>

      {/* Responsive Status Tracker */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        {/* Mobile View (<640px): 100% width segmented progress */}
        <div className="block sm:hidden space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary-600">
              Stage {Math.max(1, currentStageIndex + 1)} of {stages.length}
            </span>
            <span className="text-xs font-bold text-ink">
              {currentStageIndex >= 0 ? stages[currentStageIndex]?.label : getOrderStatusDisplay(order.status).label}
            </span>
          </div>
          {/* 5-segment mini bar that fits 100% mobile screen */}
          <div className="grid grid-cols-5 gap-1.5">
            {stages.map((stage, idx) => {
              const isPast = currentStageIndex > idx;
              const isCurrent = currentStageIndex === idx;
              return (
                <div
                  key={stage.key}
                  className={`h-2 rounded-full transition-all ${
                    isPast
                      ? "bg-emerald-500"
                      : isCurrent
                      ? "bg-primary-600 ring-2 ring-primary-200"
                      : "bg-slate-200"
                  }`}
                  title={stage.label}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
            <span>Started: {stages[0].label}</span>
            <span>Target: {stages[stages.length - 1].label}</span>
          </div>
        </div>

        {/* Desktop / Tablet View (>=640px): Full horizontal stepper */}
        <div className="hidden sm:block overflow-x-auto">
          <div className="min-w-[580px]">
            <div className="relative flex items-center justify-between">
              {/* Background connecting line */}
              <div className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-1 bg-slate-100 z-0" />
              {/* Active connecting line */}
              {currentStageIndex >= 0 && (
                <div
                  className="absolute left-6 top-1/2 -translate-y-1/2 h-1 bg-primary-500 transition-all duration-500 z-0"
                  style={{
                    width: `${(Math.min(currentStageIndex, stages.length - 1) / (stages.length - 1)) * 92}%`,
                  }}
                />
              )}

              {stages.map((stage, idx) => {
                const isPast = currentStageIndex > idx;
                const isCurrent = currentStageIndex === idx;
                // Extract timestamp from statusHistory if present
                const historyItem = order.statusHistory.find((h) => h.toStatus === stage.key);
                const timestamp = historyItem
                  ? new Date(historyItem.createdAt).toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : null;

                return (
                  <div key={stage.key} className="relative z-10 flex flex-col items-center text-center">
                    <div
                      className={`grid h-10 w-10 place-items-center rounded-full border-2 text-xs font-bold transition-all ${
                        isPast
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : isCurrent
                          ? "border-primary-500 bg-primary-600 text-white ring-4 ring-primary-100 shadow-md"
                          : "border-slate-300 bg-white text-slate-400"
                      }`}
                    >
                      {isPast ? "✓" : idx + 1}
                    </div>
                    <span
                      className={`mt-2 text-xs font-bold ${
                        isCurrent ? "text-primary-600" : isPast ? "text-slate-800" : "text-slate-400"
                      }`}
                    >
                      {stage.label}
                    </span>
                    {timestamp && (
                      <span className="text-[10px] text-slate-400 mt-0.5 font-medium">
                        {timestamp}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Estimated Delivery Window (For PENDING Bookings) */}
      {order.status === "PENDING" && (order as unknown as { queueEstimate?: { estimatedDeliveryWindow?: { earliest: string; latest: string; basis: string; isNextDay: boolean }; estimatedTankerAvailabilityMinutes?: number; position?: number } })?.queueEstimate?.estimatedDeliveryWindow && (
        <div
          ref={estimatedWindowRef}
          className="rounded-2xl border border-sky-300 bg-gradient-to-br from-sky-50 via-white to-sky-50/40 p-5 sm:p-6 shadow-sm ring-1 ring-sky-300/50"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800 block">
                Provisional Delivery Schedule
              </span>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="mt-0.5 font-display text-lg font-extrabold text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
              >
                Estimated Delivery Window
              </h2>
              <div aria-live="polite" aria-atomic="true">
                <p className="mt-2 font-display text-2xl font-black text-primary-700">
                  Between {formatDeliveryWindow((order as unknown as { queueEstimate: { estimatedDeliveryWindow: { earliest: string; latest: string } } }).queueEstimate.estimatedDeliveryWindow.earliest, (order as unknown as { queueEstimate: { estimatedDeliveryWindow: { earliest: string; latest: string } } }).queueEstimate.estimatedDeliveryWindow.latest)}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {(order as unknown as { queueEstimate: { estimatedTankerAvailabilityMinutes?: number; position?: number } }).queueEstimate.estimatedTankerAvailabilityMinutes === 0
                    ? "A nearby tanker is available now. The supplier will confirm your dispatch shortly."
                    : `Estimated queue wait: ~${(order as unknown as { queueEstimate: { estimatedTankerAvailabilityMinutes?: number; position?: number } }).queueEstimate.estimatedTankerAvailabilityMinutes} minutes. Queue Position #${(order as unknown as { queueEstimate: { estimatedTankerAvailabilityMinutes?: number; position?: number } }).queueEstimate.position}.`}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {(order as unknown as { queueEstimate: { estimatedDeliveryWindow: { basis: string } } }).queueEstimate.estimatedDeliveryWindow.basis}
                </p>
              </div>
            </div>
            {(order as unknown as { queueEstimate: { estimatedDeliveryWindow: { isNextDay?: boolean } } }).queueEstimate.estimatedDeliveryWindow.isNextDay && (
              <span className="rounded-lg bg-amber-100 border border-amber-300 px-3 py-1 text-xs font-bold text-amber-900 shadow-xs">
                Next Day Delivery Window
              </span>
            )}
          </div>
        </div>
      )}

      {/* 2-COLUMN MAIN CARDS (Matches Mockup Panel 3 side-by-side cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT CARD: Live Tracking & Map */}
        <div className="lg:col-span-7">
          <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col h-full">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-ink">
                  Delivery Route & Live Location
                </h3>
                <p className="text-xs text-slate-500">
                  {trackingActive
                    ? liveLocation?.enabled ? "Supplier vehicle location is shared live" : "Waiting for the supplier to share vehicle location"
                    : "Destination pinned for supplier dispatch"}
                </p>
              </div>

              {navigationUrl && (
                <a
                  href={navigationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 transition inline-flex items-center gap-1 min-h-[44px]"
                >
                  <span>Open Route ↗</span>
                </a>
              )}
            </div>

            {/* Map Container */}
            <div className="relative flex-1 min-h-[300px]">
              {liveLocation?.enabled && liveLocation.latitude != null && liveLocation.longitude != null ? (
                <LocationMapPicker
                  value={{ lat: liveLocation.latitude, lng: liveLocation.longitude }}
                  onChange={() => undefined}
                  interactive={false}
                />
              ) : (
                <LocationMapPicker
                  value={{
                    lat: Number.isFinite(deliveryLat) ? deliveryLat : 12.9716,
                    lng: Number.isFinite(deliveryLng) ? deliveryLng : 77.5946,
                  }}
                  onChange={() => undefined}
                  interactive={false}
                />
              )}

              {/* Status Banner overlay on map */}
              {trackingActive && liveLocation?.updatedAt && (
                <div
                  className={`absolute top-3 left-3 z-[400] rounded-xl px-3 py-2 shadow-lg backdrop-blur-md border text-xs ${
                    isLocationStale
                      ? "bg-amber-50/95 border-amber-300 text-amber-900"
                      : "bg-white/95 border-slate-200 text-slate-800"
                  }`}
                >
                  <span className="font-bold block">
                    {isLocationStale ? "⚠️ Location Data May Be Stale" : "Vehicle GPS Active"}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {isLocationStale
                      ? `Last reported ${Math.round(
                          (Date.now() - new Date(liveLocation.updatedAt).getTime()) / 60000
                        )} min ago`
                      : `Updated ${new Date(liveLocation.updatedAt).toLocaleTimeString("en-IN")}`}
                  </span>
                </div>
              )}
              {trackingActive && !liveLocation?.enabled && (
                <div className="absolute bottom-3 left-3 right-3 z-[400] rounded-xl border border-sky-100 bg-white/95 px-3 py-2 text-xs text-slate-600 shadow-lg">
                  The tanker has been assigned. Live location will appear when the supplier allows GPS sharing.
                </div>
              )}
            </div>

            {/* Bottom Bar: Delivery Address & Amount */}
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0 flex-1">
                <span className="font-bold text-slate-500 block text-[10px] uppercase">
                  Delivery Address
                </span>
                <span className="font-semibold text-ink truncate block">
                  {deliveryAddress}
                </span>
                {deliveryLandmark && (
                  <span className="text-[11px] text-slate-500 block">
                    Near: {deliveryLandmark}
                  </span>
                )}
              </div>

              <div className="text-right">
                <span className="font-bold text-slate-500 block text-[10px] uppercase">
                  Total Amount
                </span>
                <span className="font-display text-lg font-extrabold text-primary-600">
                  {formatCurrency(order.totalAmount)}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {/* RIGHT CARD: Assigned Tanker & Compact Gallery (Matches Mockup Panel 3 Right Card) */}
        <div className="lg:col-span-5">
          <Card className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
            {/* Assigned Tanker Gallery & Details Component */}
            <TankerPhotoGallery
              photos={order.tanker.tankerPhotos}
              tankerLabel={order.tanker.capacity.label}
              waterTypeName={order.tanker.waterType.name}
              vehicleNumber={order.tanker.registrationNumber}
              supplierName={order.tanker.supplier.businessName}
              driverPhone={order.tanker.supplier.user?.phone ?? undefined}
              capacityLiters={order.tanker.capacity.liters}
            />

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="Supplier reviews">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-sm font-bold text-ink">Supplier rating & reviews</h3>
                {order.tanker.supplier.rating && order.tanker.supplier.rating.count > 0 && (
                  <span className="text-sm font-bold text-amber-700">★ {order.tanker.supplier.rating.average.toFixed(1)} <span className="text-xs font-medium text-slate-500">({order.tanker.supplier.rating.count})</span></span>
                )}
              </div>
              {order.tanker.supplier.reviews?.length ? (
                <ul className="mt-3 space-y-3">{order.tanker.supplier.reviews.map((review, index) => (
                  <li key={`${review.createdAt}:${index}`} className="border-t border-slate-200 pt-2 text-xs">
                    <div className="flex items-center justify-between"><span className="text-amber-600">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span><time className="text-slate-400">{new Date(review.createdAt).toLocaleDateString("en-IN")}</time></div>
                    {review.comment && <p className="mt-1 text-slate-600">{review.comment}</p>}
                  </li>
                ))}</ul>
              ) : <p className="mt-2 text-xs text-slate-500">This supplier has no customer reviews yet.</p>}
            </section>

            {/* Payment Section */}
        {user?.role === "CUSTOMER" && order.payment && (
              <div className="border-t border-slate-100 pt-4 text-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-ink uppercase text-[11px]">Payment Status</span>
                  <Badge tone={paymentStatusTone(order.payment.status)}>
                    {paymentStatusLabel(order.payment.status)}
                  </Badge>
                </div>
                <p className="text-slate-500">
                  Method: <span className="font-bold text-ink">{paymentMethodLabel(order.payment.method)}</span> · Total: {formatCurrency(order.payment.amount)}
                </p>
                {order.premiumPaymentTermDaysSnapshot && order.payment.status === "PENDING" && (
                  <p className="mt-2 rounded-lg bg-violet-50 px-3 py-2 text-[11px] text-violet-800">
                    Customer payment term · due {order.paymentDueAt ? new Date(order.paymentDueAt).toLocaleDateString("en-IN") : `${order.premiumPaymentTermDaysSnapshot} days after delivery`}
                  </p>
                )}

                {order.payment.status === "PENDING" && !["CANCELLED", "REJECTED"].includes(order.status) && (
                  <div className="mt-3">
                    <span className="text-[11px] text-slate-500 block mb-1.5">Change Payment Method:</span>
                    <div className="flex gap-2">
                      {(["COD", "ONLINE"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          disabled={savingMethod}
                          onClick={() => changeMethod(m)}
                          className={`rounded-lg px-3.5 py-2 text-xs font-semibold border transition min-h-[44px] inline-flex items-center justify-center ${
                            order.payment?.method === m
                              ? "border-primary-500 bg-primary-50 text-primary-700 font-bold"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          {m === "COD" ? "Cash" : "Online UPI"}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10px] text-slate-400">
                      {order.premiumPaymentTermDaysSnapshot
                        ? `Payment is due after delivery. ${order.payment.method === "ONLINE" ? "Pay the supplier directly" : "Pay by cash"} by ${order.paymentDueAt ? new Date(order.paymentDueAt).toLocaleDateString("en-IN") : `within ${order.premiumPaymentTermDaysSnapshot} days after delivery`}.`
                        : order.payment.method === "ONLINE"
                          ? ONLINE_PAYMENT_NOTE
                          : "Pay cash upon physical arrival of the tanker."}
                    </p>
                  </div>
                )}
                {actionError && <p className="mt-2 text-xs text-rose-600">{actionError}</p>}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* AUDIT TRAIL / TIMELINE (Detailed backend history) */}
      <Card className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <h3 className="font-display text-base font-bold text-ink mb-4">
          Order Status History & Audit Log
        </h3>
        <ol className="space-y-4">
          {order.statusHistory.map((entry) => (
            <li key={entry.id} className="flex items-start gap-3 text-xs">
              <span className="mt-1.5 h-2 w-2 rounded-full bg-primary-500 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ink">
                    {getOrderStatusDisplay(entry.toStatus).label}
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    {new Date(entry.createdAt).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                </div>
                {entry.note && <p className="text-slate-600 mt-0.5">{entry.note}</p>}
              </div>
            </li>
          ))}
        </ol>

        {/* Cancellation Control */}
        {user?.role === "CUSTOMER" && (order.status === "PENDING" || order.status === "ACCEPTED") && (
          <div className="mt-6 pt-4 border-t border-slate-100">
            <CancelOrderControl orderId={order.id} onCancelled={setOrder} />
          </div>
        )}

        {/* Customer Review Control */}
        {user?.role === "CUSTOMER" && order.status === "COMPLETED" && (
          <div className="mt-6 pt-6 border-t border-slate-100">
            <h4 className="font-display text-base font-bold text-ink mb-2">
              {order.review ? "Your Review" : "Rate Your Delivery"}
            </h4>
            {order.review ? (
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200 text-xs">
                <div className="text-amber-500 font-bold text-sm">
                  {"★".repeat(order.review.rating)}
                  <span className="text-slate-300">{"★".repeat(5 - order.review.rating)}</span>
                </div>
                {order.review.comment && (
                  <p className="mt-1 text-slate-700">{order.review.comment}</p>
                )}
              </div>
            ) : (
              <ReviewForm
                orderId={order.id}
                onSubmitted={(review) => setOrder((prev) => (prev ? { ...prev, review } : prev))}
              />
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
