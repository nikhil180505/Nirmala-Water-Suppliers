"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { tankerRequestService } from "@/services/tankerRequestService";
import { ApiError } from "@/services/apiClient";
import type { TankerRequest } from "@/types/tankerRequest";
import { usePolling } from "@/hooks/usePolling";
import { paymentMethodLabel } from "@/utils/payment";
import { formatCurrency } from "@/utils/decimal";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";
import { formatDeliveryWindow } from "@/utils/deliveryWindow";

export default function RequestStatusPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [request, setRequest] = useState<TankerRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const estimatedWindowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasAutoScrolled = useRef(false);

  useEffect(() => {
    if (!authLoading && (!user || user.role !== "CUSTOMER")) {
      router.replace(user ? "/" : `/login?redirect=${encodeURIComponent(`/requests/${params.id}`)}#credentials`);
    }
  }, [authLoading, user, router, params.id]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    if (!request || hasAutoScrolled.current) return;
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
  }, [request]);

  usePolling(() => tankerRequestService.getById(params.id), [params.id], {
    enabled: !authLoading && user?.role === "CUSTOMER",
    intervalMs: 10_000,
    shouldContinue: (result) => result.status === "SEARCHING" || (result.bookingGroup?.quantity ?? 1) > 1 && !!result.bookingGroup?.requests.some((child) => child.status === "SEARCHING"),
    onResult: (result) => {
      setRequest(result);
      setError(null);
      if (result.status === "ACCEPTED" && result.order && (result.bookingGroup?.quantity ?? 1) === 1) router.replace(`/orders/${result.order.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 404) setError("Tanker request not found.");
      else if (err instanceof ApiError && err.status === 401) setError("Your session could not be restored. Sign in again to view this request.");
      else setError("Connecting to server…");
    },
  });

  async function cancel() {
    setActionError(null);
    setCancelling(true);
    try {
      setRequest(await tankerRequestService.cancel(params.id));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not cancel the request.");
    } finally {
      setCancelling(false);
    }
  }

  if (!request) {
    return (
      <div className="flex justify-center py-24">
        {error ? <p className="px-4 text-center text-sm text-status-danger">{error}</p> : <Spinner />}
      </div>
    );
  }

  const offerCount = request.offers.length;
  const isSearching = request.status === "SEARCHING";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <span className="font-mono text-xs font-bold text-primary-600 block">
            #{request.requestNumber}
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-ink">
            Tanker Request Status
          </h1>
        </div>
        <Link href="/orders" className="text-xs font-bold text-primary-600 hover:underline">
          View all orders & requests →
        </Link>
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {request.bookingGroup && request.bookingGroup.quantity > 1 && (
        <Card className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">Grouped booking · {request.bookingGroup.quantity} deliveries</h2>
              <p className="mt-1 text-xs text-slate-600">Each request is accepted and completed independently. Some deliveries may be accepted while others remain pending, are rejected, or are cancelled. Pending requests do not reserve a driver.</p>
            </div>
            <span className="font-display text-lg font-extrabold text-primary-700">{formatCurrency(request.bookingGroup.totalAmount)}</span>
          </div>
          <ul className="mt-4 divide-y divide-sky-100">
            {request.bookingGroup.requests.map((child) => (
              <li key={child.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="font-semibold text-slate-700">Delivery {child.groupSequence ?? "—"} · #{child.requestNumber}</span>
                {child.order ? (
                  <Link href={`/orders/${child.order.id}`} className="font-bold text-primary-700 hover:underline">{child.order.status} · Track</Link>
                ) : (
                  <Link href={`/requests/${child.id}`} className="font-bold text-slate-600 hover:underline">{child.status}</Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* SEARCHING STATE (Active dispatch animation) */}
      {isSearching && (
        <Card className="rounded-2xl border-sky-300 bg-gradient-to-br from-white via-sky-50/30 to-white p-6 sm:p-8 shadow-md">
          <div className="flex items-center gap-3.5 mb-4">
            <span className="relative flex h-3.5 w-3.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-500 opacity-75" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-sky-600" />
            </span>
            <h2 className="font-display text-xl font-extrabold text-ink">
              Searching for Nearby Tankers…
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-xl">
            {offerCount > 0
              ? `Your confirmed request has been sent to ${offerCount} nearby supplier${offerCount === 1 ? "" : "s"}. We’ll notify you as soon as one accepts.`
              : "Your confirmed request is being sent to nearby suppliers. We’ll notify you as soon as one accepts."}
          </p>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {request.queuePosition !== null && (
              <div className="rounded-xl border border-sky-200 bg-white p-3.5 text-xs">
                <span className="text-slate-400 block font-semibold text-[11px]">Queue Position</span>
                <span className="font-display text-lg font-black text-primary-600">
                  #{request.queuePosition}
                </span>
              </div>
            )}
            {request.estimatedDeliveryWindow ? (
              <div
                ref={estimatedWindowRef}
                className="rounded-xl border border-sky-300 bg-white p-3.5 text-xs shadow-sm ring-1 ring-sky-300/40"
              >
                <div className="flex items-center justify-between">
                  <h3
                    ref={headingRef}
                    tabIndex={-1}
                    className="font-bold text-[11px] uppercase tracking-wider text-primary-700 outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
                  >
                    Estimated Delivery Window
                  </h3>
                  {request.estimatedDeliveryWindow.isNextDay && (
                    <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      Next Day
                    </span>
                  )}
                </div>
                <div aria-live="polite" aria-atomic="true">
                  <span className="mt-1 block font-display text-base font-bold text-slate-900">
                    Between {formatDeliveryWindow(request.estimatedDeliveryWindow.earliest, request.estimatedDeliveryWindow.latest)}
                  </span>
                  <span className="mt-1 block text-[11px] text-slate-500">
                    {request.estimatedQueueWaitMinutes === 0
                      ? "A nearby tanker is available now. We’ll update you when a supplier accepts."
                      : "Nearby tankers are completing earlier bookings. We’ll update you when a supplier accepts."}
                  </span>
                  {request.estimatedDeliveryWindow.basis && (
                    <span className="mt-1 block text-[10px] text-slate-400">
                      {request.estimatedDeliveryWindow.basis}
                    </span>
                  )}
                </div>
              </div>
            ) : request.estimatedQueueWaitMinutes !== null ? (
              <div ref={estimatedWindowRef} className="rounded-xl border border-sky-200 bg-white p-3.5 text-xs">
                <span className="text-slate-400 block font-semibold text-[11px]">Delivery window</span>
                <span className="font-display text-lg font-black text-slate-800">
                  Not available yet
                </span>
                <span className="mt-1 block text-[10px] text-slate-500">We’ll notify you as soon as a supplier accepts and confirms timing.</span>
              </div>
            ) : (
              <div ref={estimatedWindowRef} className="rounded-xl border border-sky-200 bg-white p-3.5 text-xs">
                <span className="text-slate-400 block font-semibold text-[11px]">Delivery window</span>
                <span className="font-display text-lg font-black text-slate-800">Not available yet</span>
                <span className="mt-1 block text-[10px] text-slate-500">Your request is in the queue. We’ll notify you as soon as a supplier accepts.</span>
              </div>
            )}
          </div>

          {actionError && <p className="mt-3 text-xs text-rose-600">{actionError}</p>}

          <div className="mt-6 pt-4 border-t border-sky-100 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              You can leave this page; the request will stay active in the queue.
            </span>
            <button
              type="button"
              disabled={cancelling}
              onClick={cancel}
              className="rounded-xl border border-rose-300 px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
            >
              {cancelling ? "Cancelling…" : "Cancel Request"}
            </button>
          </div>
        </Card>
      )}

      {/* EXPIRED / NO SUPPLIER */}
      {request.status === "EXPIRED" && (
        <Card className="rounded-2xl border-amber-300 bg-amber-50/50 p-6 sm:p-8">
          <h2 className="font-display text-lg font-bold text-amber-900">No Supplier Available</h2>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            No supplier was able to accept your request within the designated window. You may retry with a different capacity or check back shortly.
          </p>
          <Link
            href="/request-tanker"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm"
          >
            <span>Try Again</span>
            <span>→</span>
          </Link>
        </Card>
      )}

      {/* CANCELLED */}
      {request.status === "CANCELLED" && (
        <Card className="rounded-2xl border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="font-display text-lg font-bold text-ink">Request Cancelled</h2>
          <p className="mt-1 text-xs text-slate-500">
            This request was cancelled prior to supplier acceptance.
          </p>
          <Link
            href="/request-tanker"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm"
          >
            <span>New Request</span>
            <span>→</span>
          </Link>
        </Card>
      )}

      {/* ACCEPTED */}
      {request.status === "ACCEPTED" && (
        <Card className="rounded-2xl border-emerald-300 bg-emerald-50/50 p-6 sm:p-8">
          <h2 className="font-display text-lg font-bold text-emerald-900">
            ✓ Tanker Request Accepted!
          </h2>
          {request.acceptedSupplier && (
            <p className="mt-1 text-xs text-emerald-800">
              {request.acceptedSupplier.businessName} has accepted your order.
            </p>
          )}
          {request.order && (
            <Link
              href={`/orders/${request.order.id}`}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-emerald-600/25"
            >
              <span>Track Live Delivery →</span>
            </Link>
          )}
        </Card>
      )}

      {/* REQUEST SPECIFICATIONS CARD */}
      <Card className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm text-xs space-y-4">
        <h3 className="font-display text-base font-bold text-ink border-b border-slate-100 pb-3">
          Request Specifications
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <span className="text-slate-400 block font-medium">Capacity</span>
            <span className="font-bold text-ink text-sm">{request.capacity.label}</span>
          </div>
          <div>
            <span className="text-slate-400 block font-medium">Water Type</span>
            <span className="font-bold text-ink text-sm">{request.waterType.name}</span>
          </div>
          <div>
            <span className="text-slate-400 block font-medium">Payment</span>
            <span className="font-bold text-ink text-sm">{paymentMethodLabel(request.paymentMethod)}</span>
          </div>
          <div>
            <span className="text-slate-400 block font-medium">Total Price</span>
            <span className="font-bold text-primary-600 text-sm">
              {request.tankerPriceSnapshot !== null && request.deliveryChargeSnapshot !== null
                ? formatCurrency(String(Number(request.tankerPriceSnapshot) + Number(request.deliveryChargeSnapshot)))
                : "Quoting…"}
            </span>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3">
          <span className="text-slate-400 block font-medium">Delivery Destination</span>
          <p className="font-semibold text-ink mt-0.5">{request.deliveryAddressSnapshot}</p>
          {request.deliveryLandmarkSnapshot && (
            <p className="text-slate-500 mt-0.5">Landmark: {request.deliveryLandmarkSnapshot}</p>
          )}
        </div>

      </Card>
    </div>
  );
}
