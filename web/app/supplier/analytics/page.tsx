import { FleetPerformancePanel } from "@/features/revenue/FleetPerformancePanel";

export default function SupplierAnalyticsPage() {
  return <div className="space-y-6">
    <header className="border-b border-line pb-5">
      <h1 className="text-2xl font-semibold text-ink">Analytics</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">Review completed deliveries and confirmed payments by period.</p>
    </header>
    <FleetPerformancePanel audience="supplier" />
  </div>;
}
