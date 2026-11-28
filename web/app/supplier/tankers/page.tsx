"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { tankerService } from "@/services/tankerService";
import { supplierService } from "@/services/supplierService";
import { ApiError } from "@/services/apiClient";
import type { Tanker } from "@/types/tanker";
import type { SupplierProfile } from "@/types/supplier";
import { formatCurrency } from "@/utils/decimal";
import { getTankerStatusDisplay } from "@/utils/tankerStatus";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { notify } from "@/components/ui/ToastViewport";

export default function SupplierTankersPage() {
  const [tankers, setTankers] = useState<Tanker[] | null>(null);
  const [profile, setProfile] = useState<SupplierProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supplierService.getMyProfile().then((result) => { if (!cancelled) setProfile(result); }).catch((err) => {
      if (!cancelled) setError(err instanceof ApiError ? err.message : "Unable to load supplier approval status.");
    });
    tankerService
      .getMine()
      .then((result) => {
        if (!cancelled) setTankers(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Unable to load your tankers.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleAvailability(tanker: Tanker) {
    setTogglingId(tanker.id);
    try {
      const updated = await tankerService.setAvailability(tanker.id, tanker.status !== "ACTIVE");
      setTankers((prev) => (prev ? prev.map((t) => (t.id === updated.id ? updated : t)) : prev));
      notify(updated.status === "ACTIVE" ? `${tanker.registrationNumber} is now Active` : `${tanker.registrationNumber} is Paused`);
    } catch (err) {
      notify("Failed to update status", "error", err instanceof ApiError ? err.message : undefined);
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">My Tankers Fleet</h1>
          <p className="mt-1 text-xs text-slate-500">
            Control vehicle availability and upload actual photographs for customer trust.
          </p>
        </div>
        {profile?.verificationStatus === "APPROVED" && (tankers?.length ?? 0) === 0 && <Link
          href="/supplier/tankers/new"
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-primary-500/20 hover:from-primary-500 hover:to-sky-500 transition"
        >
          <span>+ Add Tanker</span>
        </Link>}
      </div>

      {tankers && tankers.length > 0 && (
        <Card className="border-sky-200 bg-sky-50 p-4 text-xs text-sky-900 rounded-xl">
          This driver account manages one tanker. Each driver should register with a separate supplier account.
        </Card>
      )}

      {profile && profile.verificationStatus !== "APPROVED" && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 rounded-xl">
          <p className="font-bold">Fleet registration is available after approval</p>
          <p className="mt-1">Your supplier application is {profile.verificationStatus.toLowerCase()}. You can add tankers once NWS approves your account.</p>
        </Card>
      )}

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {!tankers && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {tankers && tankers.length === 0 && (
        <Card className="p-12 text-center border-slate-200">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sky-50 text-2xl text-sky-600 mb-3">
            🚚
          </div>
          <h3 className="font-display text-base font-bold text-ink">No tankers registered yet</h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            Add your water tankers with vehicle registration plates, capacity sizes, and photos to begin receiving requests.
          </p>
        </Card>
      )}

      {tankers && tankers.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tankers.map((tanker) => {
            const display = getTankerStatusDisplay(tanker.status);
            const canToggle = tanker.status === "ACTIVE" || tanker.status === "INACTIVE";
            const isAvailable = tanker.status === "ACTIVE";
            const primaryPhoto = tanker.tankerPhotos?.find((p) => p.isPrimary) ?? tanker.tankerPhotos?.[0];
            const svgImg =
              tanker.capacity.liters <= 6000
                ? "/tanker-6000.svg"
                : tanker.capacity.liters <= 10000
                ? "/tanker-10000.svg"
                : "/tanker-15000.svg";

            return (
              <Card
                key={tanker.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-300 transition flex flex-col justify-between"
              >
                <div>
                  {/* Photo Thumbnail Banner */}
                  <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200 mb-3">
                    {primaryPhoto ? (
                      <Image
                        src={primaryPhoto.photoUrl}
                        alt={tanker.registrationNumber}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <Image
                        src={svgImg}
                        alt={tanker.registrationNumber}
                        fill
                        className="object-contain p-2"
                      />
                    )}
                    <div className="absolute top-2 right-2">
                      <Badge tone={display.tone}>{display.label}</Badge>
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:flex-row sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="font-display font-extrabold text-base text-ink">
                        {tanker.capacity.label}
                      </h3>
                      <p className="text-xs font-medium text-slate-500">
                        {tanker.waterType.name}
                      </p>
                    </div>
                    <span className="max-w-full break-all font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                      {tanker.registrationNumber}
                    </span>
                  </div>

                  <p className="mt-2 text-xs font-bold text-primary-600">
                    Price: {formatCurrency(tanker.price)}
                  </p>

                  {tanker.status === "REJECTED" && tanker.rejectionReason && (
                    <p className="mt-2 text-xs text-rose-600 bg-rose-50 p-2 rounded-lg border border-rose-200">
                      Rejection note: {tanker.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <Link
                    href={`/supplier/tankers/${tanker.id}/photos`}
                    className="text-xs font-bold text-primary-600 hover:underline flex items-center gap-1"
                  >
                    <span>📷 Photos ({tanker.tankerPhotos.length})</span>
                  </Link>

                  {canToggle && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">
                        {isAvailable ? "Active" : "Paused"}
                      </span>
                      <button
                        type="button"
                        disabled={togglingId === tanker.id}
                        onClick={() => toggleAvailability(tanker)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          isAvailable ? "bg-emerald-600" : "bg-slate-300"
                        }`}
                        role="switch"
                        aria-checked={isAvailable}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            isAvailable ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
