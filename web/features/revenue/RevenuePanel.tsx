import { Card } from "@/components/ui/Card";
import type { RevenueAnalytics } from "@/types/revenue";

const money = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);
const date = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));

export function RevenuePanel({ data, title = "Payment-confirmed service value" }: { data: RevenueAnalytics; title?: string }) {
  return <section className="mt-6" aria-label={title}>
    <h2 className="mb-3 font-display text-lg font-semibold text-ink">{title}</h2>
    <p className="mb-3 text-xs text-ink-muted">{data.definition}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Card className="p-4"><p className="text-xs text-neutral-500">Lifetime</p><p className="mt-1 text-xl font-semibold">{money(data.lifetime.revenue)}</p><p className="text-xs text-ink-muted">{data.lifetime.bookings} paid completed bookings</p></Card>
      <Card className="p-4"><p className="text-xs text-neutral-500">Today (UTC)</p><p className="mt-1 text-xl font-semibold">{money(data.today.revenue)}</p><p className="text-xs text-ink-muted">{data.today.bookings} paid completed bookings</p></Card>
    </div>
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <Card className="p-4"><h3 className="font-semibold">Daily · last 30 UTC days</h3>{data.daily.length ? <ul className="mt-2 space-y-1 text-sm">{data.daily.slice().reverse().map((row) => <li key={row.day} className="flex justify-between gap-3"><span>{date(row.day)}</span><span>{money(row.revenue)} · {row.bookings}</span></li>)}</ul> : <p className="mt-2 text-sm text-ink-muted">No paid completed bookings in this period.</p>}</Card>
      <Card className="p-4"><h3 className="font-semibold">Lifetime by tanker</h3>{data.byTanker.length ? <ul className="mt-2 space-y-1 text-sm">{data.byTanker.map((row) => <li key={`${row.tankerId}:${row.capacityLabel}:${row.waterType}`} className="flex justify-between gap-3"><span>{row.tankerName} · {row.capacityLabel} · {row.waterType}</span><span>{money(row.revenue)} · {row.bookings}</span></li>)}</ul> : <p className="mt-2 text-sm text-ink-muted">No paid completed bookings yet.</p>}</Card>
    </div>
    <Card className="mt-3 overflow-hidden p-4">
      <h3 className="font-semibold">Daily earnings by tanker · last 30 UTC days</h3>
      {data.dailyByTanker.length ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b text-xs text-ink-muted"><th className="py-2 pr-4">Day (UTC)</th><th className="py-2 pr-4">Tanker</th><th className="py-2 pr-4">Capacity · water</th><th className="py-2 pr-4 text-right">Paid earnings</th><th className="py-2 text-right">Bookings</th></tr></thead>
            <tbody>{data.dailyByTanker.map((row) => <tr key={`${row.day}:${row.tankerId}`} className="border-b border-line/60"><td className="py-2 pr-4">{date(row.day)}</td><td className="py-2 pr-4 font-medium">{row.tankerName}</td><td className="py-2 pr-4">{row.capacityLabel} · {row.waterType}</td><td className="py-2 pr-4 text-right font-semibold">{money(row.revenue)}</td><td className="py-2 text-right">{row.bookings}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <p className="mt-2 text-sm text-ink-muted">No paid completed tanker deliveries in this period.</p>}
    </Card>
  </section>;
}
