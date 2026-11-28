"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { tankerRequestService } from "@/services/tankerRequestService";
import { ApiError } from "@/services/apiClient";
import type { IncomingOffer } from "@/types/tankerRequest";
import { usePolling } from "@/hooks/usePolling";
import { paymentMethodLabel } from "@/utils/payment";
import { formatCurrency } from "@/utils/decimal";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

export function IncomingRequests({
  hasServiceLocation,
  isAvailable,
  activeTankerCount,
}: {
  hasServiceLocation: boolean;
  isAvailable: boolean;
  activeTankerCount: number | null;
}) {
  const router = useRouter();
  const [offers, setOffers] = useState<IncomingOffer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canReceiveRequests = hasServiceLocation && isAvailable && activeTankerCount !== 0;

  usePolling(() => tankerRequestService.getIncoming(), [refreshKey], {
    enabled: canReceiveRequests,
    intervalMs: 10_000,
    onResult: (result) => {
      setOffers(result);
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Unable to load incoming requests. Retrying…"),
  });

  useEffect(() => {
    if (!hasServiceLocation) setOffers([]);
  }, [hasServiceLocation]);

  async function respond(id: string, accept: boolean) {
    if (busy) return;
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      if (accept) {
        const order = await tankerRequestService.accept(id);
        router.push(`/supplier/orders/${order.id}`);
        return;
      }
      await tankerRequestService.reject(id);
      setOffers((prev) => prev.filter((o) => o.id !== id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setNotice(err.message);
        setOffers((prev) => prev.filter((o) => o.id !== id));
      } else {
        setError(err instanceof ApiError ? err.message : "Could not respond to the request.");
      }
      setRefreshKey((k) => k + 1);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-sky-500 animate-pulse" />
          <h3 className="min-w-0 break-words font-display text-base font-bold text-ink">
            Next request in your queue
          </h3>
        </div>
        <span className="shrink-0 text-right text-xs text-slate-400 font-medium">Refreshes live</span>
      </div>

      <p className="text-xs text-slate-500">Only the oldest request is shown. Declining it moves you to your next eligible request.</p>

      {error && <p className="text-xs text-rose-600">{error}</p>}
      {notice && <p className="text-xs text-amber-600">{notice}</p>}

      {!hasServiceLocation && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-xs text-amber-800 rounded-xl">
          <Link href="/account#water-supply-location" className="font-semibold underline">Set your Water Supply Location in Account</Link> to receive nearby customer tanker requests.
        </Card>
      )}

      {hasServiceLocation && !isAvailable && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-xs text-amber-800 rounded-xl">
          Turn on <strong>Receiving Requests</strong> above to receive customer tanker requests.
        </Card>
      )}

      {hasServiceLocation && isAvailable && activeTankerCount === 0 && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-xs text-amber-800 rounded-xl">
          <Link href="/account#my-tanker" className="font-semibold underline">Open My Tanker in Account</Link> to add an admin-approved tanker and mark it active to receive requests.
        </Card>
      )}

      {canReceiveRequests && offers.length === 0 && !error && (
        <Card className="p-6 text-center border-slate-200 bg-slate-50/50 rounded-xl">
          <p className="text-xs font-semibold text-slate-500">No matching customer requests nearby right now.</p>
          <p className="text-[11px] text-slate-400 mt-1">
            Requests appear here when a customer orders a matching tanker within 6 km of your saved service location.
          </p>
        </Card>
      )}

      {/* Prominent Booking Request Cards (Matches Mockup Panel 5 "New Booking Request") */}
      <div className="grid gap-3 sm:grid-cols-2">
        {offers.map((offer) => {
          const totalAmount =
            offer.request.tankerPriceSnapshot !== null && offer.request.deliveryChargeSnapshot !== null
              ? String(Number(offer.request.tankerPriceSnapshot) + Number(offer.request.deliveryChargeSnapshot))
              : null;

          return (
            <Card
              key={offer.id}
              className="p-4 sm:p-5 border border-sky-200 bg-white shadow-sm rounded-xl relative overflow-hidden"
            >
              <div className="grid min-w-0 grid-cols-1 items-start gap-2 border-b border-slate-100 pb-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)]">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 block">
                    New Booking Request
                  </span>
                  <h4 className="font-display font-extrabold text-base text-ink">
                    #{offer.request.requestNumber}
                  </h4>
                  <p className="text-xs text-slate-600 font-semibold mt-0.5">
                    {offer.request.capacity.label} · {offer.request.waterType.name}
                  </p>
                </div>

                <div className="min-w-0 text-left sm:text-right">
                  {totalAmount && (
                    <span className="block break-words font-display text-base font-extrabold tabular-nums text-emerald-600 sm:text-lg">
                      {formatCurrency(totalAmount)}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-slate-500">
                    {offer.distanceKm ? `${offer.distanceKm} km away` : "Nearby"}
                  </span>
                </div>
              </div>

              <p className="text-[11px] font-medium text-slate-500">
                Tanker {offer.tanker.registrationNumber} · respond by {new Date(offer.responseExpiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </p>

              <div className="py-3 text-xs space-y-1.5 text-slate-600">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate min-w-0 flex-1">
                    <span className="font-bold text-slate-700">Destination:</span> {offer.request.deliveryAddressSnapshot}
                  </p>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${offer.request.deliveryLatitudeSnapshot},${offer.request.deliveryLongitudeSnapshot}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-sky-600 hover:text-sky-700 hover:underline min-h-[36px]"
                  >
                    <span>Maps App ↗</span>
                  </a>
                </div>
                <p>
                  <span className="font-bold text-slate-700">Payment:</span> {paymentMethodLabel(offer.request.paymentMethod)}
                </p>
                {offer.request.customerNote?.trim() && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-slate-700 whitespace-pre-wrap break-words">
                    <span className="font-bold text-amber-900">Customer note:</span> {offer.request.customerNote}
                  </p>
                )}
              </div>

              {/* Accept & Reject Buttons (Matches Mockup Panel 5) */}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => respond(offer.id, true)}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 transition disabled:opacity-50"
                >
                  {busy === offer.id ? "Accepting…" : "Accept"}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => respond(offer.id, false)}
                  className="min-h-[44px] min-w-[80px] inline-flex items-center justify-center rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

