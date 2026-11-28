"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/services/apiClient";
import type { Order, OrderStatus } from "@/types/order";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { OrderStatusBadge } from "@/features/orders/components/OrderStatusBadge";
import { usePolling } from "@/hooks/usePolling";
import { getCurrentCoordinates, geolocationErrorMessage } from "@/utils/geolocation";
import { buildDirectionsUrl, isNavigationRelevant } from "@/utils/navigation";
import { formatCurrency } from "@/utils/decimal";
import { paymentMethodLabel, paymentStatusLabel, paymentStatusTone } from "@/utils/payment";
import { LiveLocationSharing } from "@/features/orders/components/LiveLocationSharing";
import LocationMapPicker from "@/features/location/LocationMapPicker";

const NEXT_ACTION: Partial<Record<OrderStatus, { label: string; run: (id: string) => Promise<Order> }>> = {
  PENDING: { label: "Accept Order", run: orderService.accept },
  ACCEPTED: { label: "Start Trip (Dispatch)", run: orderService.dispatch },
  DISPATCHED: { label: "Mark Arrived at Destination", run: orderService.markArrived },
  ARRIVED: { label: "Start Water Discharge", run: orderService.startDelivering },
};

const PAYMENT_CONFIRMABLE: OrderStatus[] = ["ARRIVED", "DELIVERING", "COMPLETED"];

function orderIsSettled(order: Order) {
  const deliveryDone = ["COMPLETED", "CANCELLED", "REJECTED"].includes(order.status);
  const paymentDone = !order.payment || order.payment.status !== "PENDING" || order.status !== "COMPLETED";
  return deliveryDone && paymentDone;
}

export default function SupplierOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "status" | "complete" | "payment">(null);

  usePolling(() => orderService.getById(params.id), [params.id], {
    intervalMs: 10_000,
    shouldContinue: (result) => !orderIsSettled(result),
    onResult: (result) => {
      if (!busy) setOrder(result);
    },
    onError: (err) => {
      if (!order) setError(err instanceof ApiError ? err.message : "Unable to load order.");
    },
  });

  async function run(kind: "status" | "payment", fn: () => Promise<Order>) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      setOrder(await fn());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update order.");
      orderService.getById(params.id).then(setOrder).catch(() => undefined);
    } finally {
      setBusy(null);
    }
  }

  async function completeWithGps() {
    if (busy || !order) return;
    setBusy("complete");
    setError(null);
    try {
      const { latitude, longitude } = await getCurrentCoordinates({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      });
      setOrder(await orderService.complete(order.id, latitude, longitude));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : geolocationErrorMessage(err, "Location is required to complete the delivery.")
      );
    } finally {
      setBusy(null);
    }
  }

  if (!order) {
    return (
      <div className="flex justify-center py-24">
        {error ? <p className="text-sm text-status-danger">{error}</p> : <Spinner />}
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
  const next = NEXT_ACTION[order.status];
  const hasPremiumTerms = Boolean(order.premiumPaymentTermDaysSnapshot);
  const canConfirmPayment =
    PAYMENT_CONFIRMABLE.includes(order.status) && order.payment?.status === "PENDING" &&
    (!hasPremiumTerms || order.status === "COMPLETED");

  return (
    <div className="space-y-6 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
          <Link
            href="/supplier/orders"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-primary-600 transition"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-extrabold text-ink break-words">
                Order #{order.orderNumber}
              </h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Customer: {order.customer.name} · Tanker: {order.tanker.capacity.label} ({order.tanker.registrationNumber})
            </p>
          </div>
        </div>

        {navigationUrl && (
          <a
            href={navigationUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-primary-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-sky-500/20 hover:from-sky-400 hover:to-primary-500 transition"
          >
            <span>Navigate to Customer ↗</span>
          </a>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Main Delivery Console Grid (Actions prioritized on mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Actions Column: First on mobile, Right on desktop */}
        <div className="order-1 lg:order-2 lg:col-span-5 space-y-4">
          <Card className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="font-display text-base font-bold text-ink border-b border-slate-100 pb-3">
              Delivery Actions
            </h3>

            {/* Next status advance button */}
            {next && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run("status", () => next.run(order.id))}
                className="w-full rounded-lg bg-primary-600 hover:bg-primary-700 py-3 text-sm font-bold text-white shadow-sm transition disabled:opacity-50"
              >
                {busy === "status" ? "Updating…" : next.label}
              </button>
            )}

            {order.status === "PENDING" && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run("status", () => orderService.reject(order.id))}
                className="w-full rounded-lg border border-rose-300 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
              >
                Reject Order
              </button>
            )}

            {order.status === "DELIVERING" && (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={completeWithGps}
                  className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 py-3 text-sm font-bold text-white shadow-sm transition disabled:opacity-50"
                >
                  {busy === "complete" ? "Completing delivery…" : "Mark Delivery Complete"}
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  The assigned supplier must be within 200m of the delivery pin.
                </p>
              </div>
            )}

            {order.status === "COMPLETED" && (
              <div className="space-y-2">
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 text-center font-bold">
                  ✓ Delivery Successfully Completed
                </div>
              </div>
            )}

            {/* Payment Confirmation Card */}
            {order.payment && (
              <div className="border-t border-slate-100 pt-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-ink uppercase text-[11px]">Payment</span>
                  <Badge tone={paymentStatusTone(order.payment.status)}>
                    {paymentStatusLabel(order.payment.status)}
                  </Badge>
                </div>
                <p className="text-slate-600">
                  {paymentMethodLabel(order.payment.method)} · Total: {formatCurrency(order.payment.amount)}
                </p>

                {order.premiumDeliveryCharge && (() => {
                  const paid = order.premiumDeliveryCharge.allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0);
                  const outstanding = Math.max(0, Number(order.premiumDeliveryCharge.totalAmount) - paid);
                  return <p className="rounded-lg bg-violet-50 px-3 py-2 text-[11px] text-violet-900">
                    Premium delivery balance · {formatCurrency(String(outstanding))} outstanding · due {new Date(order.premiumDeliveryCharge.dueAt).toLocaleDateString("en-IN")}
                  </p>;
                })()}

                {hasPremiumTerms && order.payment.status === "PENDING" && (
                  <p className="rounded-lg bg-violet-50 px-3 py-2 text-[11px] text-violet-800">
                    Customer payment term · due within {order.premiumPaymentTermDaysSnapshot} days
                    {order.paymentDueAt ? ` · due ${new Date(order.paymentDueAt).toLocaleDateString("en-IN")}` : " · term starts when delivery is completed"}
                  </p>
                )}

                {canConfirmPayment && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => run("payment", () => orderService.markPaymentReceived(order.id))}
                    className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:opacity-50"
                  >
                    {busy === "payment" ? "Confirming…" : "Mark Payment Received"}
                  </button>
                )}
              </div>
            )}

            {/* Customer Contact */}
            <div className="border-t border-slate-100 pt-3 text-xs">
              <span className="font-bold text-slate-500 block text-[10px] uppercase">Customer Contact</span>
              <p className="font-semibold text-ink mt-0.5">{order.customer.name}</p>
              {order.customer.user.phone && (
                <a href={`tel:${order.customer.user.phone}`} className="text-primary-600 font-bold hover:underline">
                  {order.customer.user.phone}
                </a>
              )}
            </div>
          </Card>
        </div>

        {/* Map & Destination Column: Second on mobile, Left on desktop */}
        <div className="order-2 lg:order-1 lg:col-span-7 space-y-4">
          <Card className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-ink">Customer Delivery Pin</h3>
              <a
                href={navigationUrl || `https://www.google.com/maps/dir/?api=1&destination=${deliveryLat},${deliveryLng}&travelmode=driving`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-700 hover:underline min-h-[36px]"
              >
                <span>📍 Open in Maps App ↗</span>
              </a>
            </div>
            <p className="text-xs text-slate-600">
              <span className="font-bold">Address:</span> {deliveryAddress}
            </p>
            {deliveryLandmark && (
              <p className="text-xs text-slate-600">
                <span className="font-bold">Landmark:</span> {deliveryLandmark}
              </p>
            )}
            {order.customerNote?.trim() && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                <p className="text-xs font-bold">Customer delivery note</p>
                <p className="mt-1 whitespace-pre-wrap break-words">{order.customerNote}</p>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <LocationMapPicker
                value={{
                  lat: Number.isFinite(deliveryLat) ? deliveryLat : 12.9716,
                  lng: Number.isFinite(deliveryLng) ? deliveryLng : 77.5946,
                }}
                onChange={() => undefined}
                interactive={false}
              />
            </div>
          </Card>

          {/* Live GPS Sharing Control */}
          <LiveLocationSharing
            orderId={order.id}
            active={["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"].includes(order.status)}
            autoStart={order.status === "ACCEPTED"}
          />
        </div>
      </div>
    </div>
  );
}
