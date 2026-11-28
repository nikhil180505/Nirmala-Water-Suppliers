"use client";

import { useEffect, useState } from "react";
import { adminService } from "@/services/adminService";
import { ApiError } from "@/services/apiClient";
import type { DeliveryCapacityConfig } from "@/types/admin";
import { Spinner } from "@/components/ui/Spinner";

export default function AdminDeliveryCapacityPage() {
  const [config, setConfig] = useState<DeliveryCapacityConfig | null>(null);
  const [form, setForm] = useState({ tankerCapacityLiters: "6000", dailyTripsPerTanker: "10", planningWindowDays: "2" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const current = await adminService.getDeliveryCapacityConfig();
    setConfig(current);
    setForm({
      tankerCapacityLiters: String(current.tankerCapacityLiters),
      dailyTripsPerTanker: String(current.dailyTripsPerTanker),
      planningWindowDays: String(current.planningWindowDays),
    });
  }

  useEffect(() => {
    let cancelled = false;
    adminService.getDeliveryCapacityConfig().then((current) => {
      if (cancelled) return;
      setConfig(current);
      setForm({
        tankerCapacityLiters: String(current.tankerCapacityLiters),
        dailyTripsPerTanker: String(current.dailyTripsPerTanker),
        planningWindowDays: String(current.planningWindowDays),
      });
    }).catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load delivery capacity settings."); });
    return () => { cancelled = true; };
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = {
      tankerCapacityLiters: Number(form.tankerCapacityLiters),
      dailyTripsPerTanker: Number(form.dailyTripsPerTanker),
      planningWindowDays: Number(form.planningWindowDays),
    };
    if (Object.values(values).some((value) => !Number.isInteger(value) || value <= 0)) {
      setError("All capacity settings must be positive whole numbers.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminService.updateDeliveryCapacityConfig(values);
      await load();
      setNotice("Delivery capacity settings saved.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save delivery capacity settings.");
    } finally {
      setBusy(false);
    }
  }

  const selectedFleetMatches = Boolean(config && Number(form.tankerCapacityLiters) === config.tankerCapacityLiters);
  const projected = config && selectedFleetMatches
    ? config.activeTankers! * Number(form.dailyTripsPerTanker) * Number(form.planningWindowDays)
    : null;

  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <header className="border-b border-line pb-4">
        <h1 className="text-2xl font-semibold text-ink">Delivery capacity</h1>
        <p className="mt-1 text-sm text-ink-muted">Configure the delivery planning window. Active, approved tanker count is read from the fleet automatically.</p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {!config ? <div className="flex justify-center py-16"><Spinner /></div> : <>
        <dl className="grid grid-cols-2 gap-4 border-y border-line py-5 sm:grid-cols-4">
          <div><dt className="text-xs text-ink-muted">Active tankers</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{config.activeTankers}</dd></div>
          <div><dt className="text-xs text-ink-muted">Total slots</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{projected ?? "—"}</dd></div>
          <div><dt className="text-xs text-ink-muted">Committed</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{selectedFleetMatches ? config.committedCapacity : "—"}</dd></div>
          <div><dt className="text-xs text-ink-muted">Remaining</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{projected === null ? "—" : Math.max(0, projected - (config.committedCapacity ?? 0))}</dd></div>
        </dl>
        <p className="text-xs text-ink-muted">Capacity applies to {config.tankerCapacityLiters.toLocaleString()} L tankers. Requests and uncompleted orders count as committed slots; completed, cancelled, rejected, and expired deliveries release capacity.</p>
        <form onSubmit={(event) => void save(event)} className="space-y-4">
          <label className="block text-sm font-medium text-ink">Tanker size (liters)<input type="number" min="1" max="100000" step="1" required value={form.tankerCapacityLiters} onChange={(event) => setForm((previous) => ({ ...previous, tankerCapacityLiters: event.target.value }))} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base sm:max-w-sm" /></label>
          <label className="block text-sm font-medium text-ink">Trips per tanker per day<input type="number" min="1" max="1000" step="1" required value={form.dailyTripsPerTanker} onChange={(event) => setForm((previous) => ({ ...previous, dailyTripsPerTanker: event.target.value }))} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base sm:max-w-sm" /></label>
          <label className="block text-sm font-medium text-ink">Planning window (days)<input type="number" min="1" max="60" step="1" required value={form.planningWindowDays} onChange={(event) => setForm((previous) => ({ ...previous, planningWindowDays: event.target.value }))} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base sm:max-w-sm" /></label>
          <p className="text-sm text-ink-muted">{projected === null ? `Save to recalculate the active fleet for ${Number(form.tankerCapacityLiters).toLocaleString()} L tankers.` : `Formula: ${config.activeTankers} active tankers × ${form.dailyTripsPerTanker || 0} trips × ${form.planningWindowDays || 0} days = ${projected} delivery slots.`}</p>
          <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50">{busy ? "Saving…" : "Save capacity settings"}</button>
        </form>
      </>}
    </main>
  );
}
