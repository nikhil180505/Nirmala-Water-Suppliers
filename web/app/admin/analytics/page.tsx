import { FleetPerformancePanel } from "@/features/revenue/FleetPerformancePanel";

export default function AdminAnalyticsPage() {
  return <div className="space-y-6">
    <header className="border-b border-slate-200 pb-5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-600">Fleet insights</p>
      <h1 className="mt-1 font-display text-2xl font-extrabold text-ink sm:text-3xl">Tanker analytics</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">Choose a tanker and review its completed deliveries and confirmed payments for today, this week, this month, or this year.</p>
    </header>
    <FleetPerformancePanel audience="admin" />
  </div>;
}
