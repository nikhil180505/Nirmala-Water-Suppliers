"use client";

import { useEffect, useMemo, useState } from "react";
import { adminService } from "@/services/adminService";
import { supplierService } from "@/services/supplierService";
import { tankerService } from "@/services/tankerService";
import type { AnalyticsPeriod, FleetPerformance } from "@/types/fleetPerformance";
import type { Tanker } from "@/types/tanker";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { formatCurrency } from "@/utils/decimal";

const periods: { value: AnalyticsPeriod; label: string }[] = [
  { value: "daily", label: "Today" },
  { value: "weekly", label: "This week" },
  { value: "monthly", label: "This month" },
  { value: "yearly", label: "This year" },
];

const dateRange = (start: string, end: string) => {
  const from = new Date(start).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  const last = new Date(new Date(end).getTime() - 1).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  return from === last ? from : `${from} – ${last}`;
};

export function FleetPerformancePanel({ audience }: { audience: "supplier" | "admin" }) {
  const [period, setPeriod] = useState<AnalyticsPeriod>("monthly");
  const [tankerId, setTankerId] = useState("");
  const [tankers, setTankers] = useState<Tanker[]>([]);
  const [data, setData] = useState<FleetPerformance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (audience !== "admin") return;
    tankerService.listForAdmin({ page: 1, limit: 100 })
      .then(({ items }) => {
        setTankers(items);
        setTankerId((current) => current || items[0]?.id || "");
      })
      .catch(() => setError("Unable to load the tanker list."));
  }, [audience]);

  useEffect(() => {
    if (audience === "admin" && !tankerId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const request = audience === "admin"
      ? adminService.getFleetPerformance(period, tankerId)
      : supplierService.getMyFleetPerformance(period);
    request.then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setError("Unable to load performance for this period."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [audience, period, tankerId]);

  const maxReceived = useMemo(() => Math.max(1, ...((data?.byTanker ?? []).map((row) => row.received))), [data]);

  return <section className="space-y-4" aria-label={audience === "admin" ? "Tanker analytics" : "Supplier performance"}>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="font-display text-xl font-bold text-ink">{audience === "admin" ? "Tanker performance" : "Your performance"}</h2>
        <p className="mt-1 text-xs text-ink-muted">Completed deliveries and confirmed payments, summarized by period.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {audience === "admin" && <select aria-label="Select tanker" value={tankerId} onChange={(event) => setTankerId(event.target.value)} className="min-h-[44px] min-w-52 rounded-xl border border-slate-200 bg-white px-3 text-sm">
          {tankers.length === 0 && <option value="">No tankers</option>}
          {tankers.map((tanker) => <option key={tanker.id} value={tanker.id}>{tanker.registrationNumber} · {tanker.capacity.label}</option>)}
        </select>}
        <select aria-label="Analytics period" value={period} onChange={(event) => setPeriod(event.target.value as AnalyticsPeriod)} className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm">
          {periods.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </div>
    </div>

    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {loading ? <div className="flex justify-center py-10"><Spinner /></div> : data && <>
      <p className="text-xs text-slate-500">{dateRange(data.start, data.end)} · {data.definition}</p>
      {audience === "supplier" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="p-4 border-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Delivered Tankers</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">{data.totals.deliveries}</p>
            <p className="mt-0.5 text-xs text-slate-500">Service value: {formatCurrency(String(data.totals.deliveredValue))}</p>
          </Card>
          <Card className="p-4 border-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Received Payments</p>
            <p className="mt-1 font-display text-2xl font-bold text-emerald-700">{formatCurrency(String(data.totals.received))}</p>
            <p className="mt-0.5 text-xs text-slate-500">{data.totals.paidBookings} paid completed {data.totals.paidBookings === 1 ? "booking" : "bookings"}</p>
          </Card>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4 border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tankers delivered</p><p className="mt-1 text-2xl font-bold text-ink">{data.totals.deliveries}</p></Card>
          <Card className="p-4 border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Delivery value</p><p className="mt-1 text-2xl font-bold text-ink">{formatCurrency(String(data.totals.deliveredValue))}</p></Card>
          <Card className="p-4 border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Payments received</p><p className="mt-1 text-2xl font-bold text-emerald-700">{formatCurrency(String(data.totals.received))}</p></Card>
          <Card className="p-4 border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Paid bookings</p><p className="mt-1 text-2xl font-bold text-ink">{data.totals.paidBookings}</p></Card>
        </div>
      )}
      <Card className="p-4 sm:p-5">
        <h3 className="font-semibold text-ink">By tanker</h3>
        {data.byTanker.length ? <div className="mt-3 divide-y divide-slate-100">
          {data.byTanker.map((row) => <div key={row.tankerId} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{row.tankerName} <span className="font-normal text-slate-500">· {row.capacityLabel} · {row.waterType}</span></p><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500" style={{ width: `${Math.max(4, row.received / maxReceived * 100)}%` }} /></div></div>
            <div className="flex gap-4 text-xs sm:text-right"><span><strong className="block text-ink">{row.deliveries}</strong><span className="text-slate-500">Delivered</span></span><span><strong className="block text-emerald-700">{formatCurrency(String(row.received))}</strong><span className="text-slate-500">Received</span></span></div>
          </div>)}
        </div> : <p className="py-8 text-center text-sm text-slate-500">No completed deliveries in this period.</p>}
      </Card>
    </>}
  </section>;
}
