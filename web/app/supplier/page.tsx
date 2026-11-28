"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supplierService } from "@/services/supplierService";
import { tankerService } from "@/services/tankerService";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/services/apiClient";
import type { SupplierProfile } from "@/types/supplier";
import type { Order } from "@/types/order";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { IncomingRequests } from "@/features/supplier/components/IncomingRequests";
import { notify } from "@/components/ui/ToastViewport";

export default function SupplierDashboardPage() {
  const [profile, setProfile] = useState<SupplierProfile | null>(null);
  const [activeTankerCount, setActiveTankerCount] = useState<number | null>(null);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [availabilityBusy, setAvailabilityBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([supplierService.getMyProfile(), tankerService.getMine(), orderService.getCurrentSupplierDelivery()])
      .then(([profileResult, tankerResult, activeOrderResult]) => {
        if (cancelled) return;
        if (profileResult.status === "fulfilled") setProfile(profileResult.value);
        else setError(profileResult.reason instanceof ApiError ? profileResult.reason.message : "Unable to load supplier profile.");
        if (tankerResult.status === "fulfilled") setActiveTankerCount(tankerResult.value.filter((item) => item.status === "ACTIVE").length);
        if (activeOrderResult.status === "fulfilled") setActiveOrder(activeOrderResult.value);
      });
    return () => { cancelled = true; };
  }, []);

  if (error) return <p role="alert" className="text-sm text-status-danger">{error}</p>;
  if (!profile) return <div className="flex justify-center py-24"><Spinner /></div>;

  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3"><h1 className="truncate text-2xl font-semibold text-ink">{profile.businessName}</h1><Badge tone={profile.verificationStatus === "APPROVED" ? "success" : "pending"}>{profile.verificationStatus}</Badge></div>
        <p className="mt-1 text-sm text-ink-muted">Rating {profile.rating.averageRating.toFixed(1)} · {profile.rating.totalReviews} reviews</p>
      </div>
      {profile.verificationStatus === "APPROVED" && <Link href="/account#my-tanker" className="inline-flex min-h-11 items-center font-semibold text-primary-700 hover:underline">My tanker · {activeTankerCount ?? "…"} active</Link>}
    </header>

    {profile.verificationStatus === "PENDING" && <Card className="border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><h2 className="font-semibold">Account under review</h2><p className="mt-1">The admin team will review your supplier profile before you can receive requests.</p></Card>}
    {profile.verificationStatus === "REJECTED" && <Card className="border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><h2 className="font-semibold">Verification needs attention</h2><p className="mt-1">{profile.verificationNotes || "Contact support to update your supplier details."}</p></Card>}

    {profile.verificationStatus === "APPROVED" && <>
      {activeOrder && <Link href={`/supplier/orders/${activeOrder.id}`} className="block border-y border-primary-200 bg-primary-50 px-4 py-4 hover:bg-primary-100">
        <span className="text-xs font-semibold uppercase tracking-wide text-primary-700">Active order</span>
        <span className="mt-1 flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-ink">#{activeOrder.orderNumber} · {activeOrder.status.toLowerCase().replaceAll("_", " ")}</span><span className="font-semibold text-primary-700">Open order →</span></span>
      </Link>}

      <section className="flex flex-wrap items-center justify-between gap-4 border-b border-line py-4" aria-label="Request availability">
        <div><h2 className="text-sm font-semibold text-ink">Request availability</h2><p className={`mt-1 text-sm ${profile.isAvailable ? "text-emerald-700" : "text-amber-700"}`}>{profile.isAvailable ? "Receiving requests" : "Paused"}</p></div>
        <button type="button" disabled={availabilityBusy} role="switch" aria-checked={profile.isAvailable} aria-label="Toggle supplier availability" onClick={async () => {
          setAvailabilityBusy(true);
          try { const updated = await supplierService.setAvailability(!profile.isAvailable); setProfile(updated); notify(updated.isAvailable ? "Now receiving requests" : "Requests paused"); }
          catch (err) { notify("Could not update status", "error", err instanceof ApiError ? err.message : undefined); }
          finally { setAvailabilityBusy(false); }
        }} className={`relative h-7 w-12 rounded-full transition ${profile.isAvailable ? "bg-emerald-600" : "bg-slate-300"} disabled:opacity-50`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${profile.isAvailable ? "left-6" : "left-1"}`} /></button>
      </section>
      <p className="-mt-4 text-sm text-ink-muted">Supply location: {profile.latitude !== null && profile.longitude !== null ? "Set" : "Needed to match requests"} · <Link href="/account#water-supply-location" className="font-medium text-primary-700 hover:underline">Manage in Account</Link></p>
      <IncomingRequests hasServiceLocation={profile.latitude !== null && profile.longitude !== null} isAvailable={profile.isAvailable} activeTankerCount={activeTankerCount} />
      <div className="border-t border-line pt-4"><Link href="/supplier/orders" className="font-semibold text-primary-700 hover:underline">View all orders →</Link></div>
    </>}
  </div>;
}

