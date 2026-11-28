"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { tankerService } from "@/services/tankerService";
import { supplierService } from "@/services/supplierService";
import { ApiError } from "@/services/apiClient";
import type { WaterType } from "@/types/tanker";
import type { SupplierProfile } from "@/types/supplier";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";

export default function NewTankerPage() {
  const router = useRouter();
  const [waterTypes, setWaterTypes] = useState<WaterType[]>([]);
  const [profile, setProfile] = useState<SupplierProfile | null>(null);
  const [hasTanker, setHasTanker] = useState(false);
  const [tankerCheckComplete, setTankerCheckComplete] = useState(false);
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [capacityLiters, setCapacityLiters] = useState("");
  const [waterTypeId, setWaterTypeId] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    tankerService.getWaterTypes().then(setWaterTypes).catch(() => setWaterTypes([]));
    supplierService.getMyProfile().then(setProfile).catch((err) => {
      setError(err instanceof ApiError ? err.message : "Unable to verify supplier approval status.");
    });
    tankerService.getMine().then((tankers) => {
      setHasTanker(tankers.length > 0);
      setTankerCheckComplete(true);
    }).catch((err) => {
      setError(err instanceof ApiError ? err.message : "Unable to check your registered tanker.");
      setTankerCheckComplete(true);
    });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const tanker = await tankerService.create({
        registrationNumber: registrationNumber.trim().toUpperCase(),
        capacityLiters: Number(capacityLiters),
        waterTypeId,
        description: description.trim() || undefined,
      });
      router.push(`/supplier/tankers/${tanker.id}/photos`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add this tanker.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const selectClasses =
    "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20";

  if ((!profile || !tankerCheckComplete) && !error) {
    return <div className="flex justify-center py-24"><Spinner /></div>;
  }

  if (error || profile?.verificationStatus !== "APPROVED") {
    return (
      <Card className="max-w-2xl border-amber-300 bg-amber-50 p-6 text-xs text-amber-900 rounded-xl">
        <h1 className="font-display text-lg font-bold">Tanker registration unavailable</h1>
        <p className="mt-2">{error ?? `Your supplier application is ${profile?.verificationStatus.toLowerCase()}. You can register tankers after NWS approves your account.`}</p>
        <Link href="/supplier/tankers" className="mt-4 inline-flex font-semibold text-primary-700 hover:underline">Back to fleet</Link>
      </Card>
    );
  }

  if (hasTanker) {
    return (
      <Card className="max-w-2xl border-sky-200 bg-sky-50 p-6 text-sm text-sky-900 rounded-xl">
        <h1 className="font-display text-lg font-bold">One tanker per driver account</h1>
        <p className="mt-2">This account already has a tanker. Each driver should register with a separate supplier account.</p>
        <Link href="/supplier/tankers" className="mt-4 inline-flex font-semibold text-primary-700 hover:underline">Back to tanker</Link>
      </Card>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Register New Tanker</h1>
          <p className="mt-1 text-sm text-slate-500">
            Add a vehicle to your NWS fleet. You can upload vehicle photos on the next step.
          </p>
        </div>
        <Link
          href="/supplier/tankers"
          className="text-xs font-semibold text-slate-500 hover:text-ink hover:underline"
        >
          ← Back to fleet
        </Link>
      </div>

      <Card className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          <Input
            label="Vehicle Registration Number"
            placeholder="e.g. DL 01 AB 1234"
            required
            value={registrationNumber}
            onChange={(e) => setRegistrationNumber(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600" htmlFor="capacity-liters">
                Tank capacity (litres)
              </label>
              <Input
                id="capacity-liters"
                type="number"
                min="1"
                max="2147483647"
                step="1"
                required
                placeholder="Enter any whole-number capacity"
                value={capacityLiters}
                onChange={(e) => setCapacityLiters(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">Enter the tank&apos;s full capacity. NWS reviews pricing before it appears to customers.</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600" htmlFor="waterType">
                Water Grade / Type
              </label>
              <select
                id="waterType"
                required
                className={selectClasses}
                value={waterTypeId}
                onChange={(e) => setWaterTypeId(e.target.value)}
              >
                <option value="">Select water grade</option>
                {waterTypes.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-900 leading-relaxed">
            <span className="font-bold">Transparent Pricing:</span> NWS must configure an active tariff for this capacity and water grade before approval.
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600" htmlFor="description">
              Vehicle Description or Equipment Notes (Optional)
            </label>
            <textarea
              id="description"
              rows={3}
              placeholder="e.g. Stainless steel tank, high-pressure pump, 100ft food-grade hose included"
              className={selectClasses}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Vehicle undergoes standard admin approval before receiving dispatch jobs.
            </p>
            <Button type="submit" size="md" isLoading={isSubmitting} className="font-bold">
              Continue to Photos →
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
