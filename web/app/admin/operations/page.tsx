import Link from "next/link";

const sections = [
  { href: "/admin/requests", title: "Broadcast Requests", description: "Monitor queued pool requests, live dispatches, and acceptance status." },
  { href: "/admin/suppliers", title: "Suppliers", description: "Review supplier applications and manage verification." },
  { href: "/admin/customers", title: "Customers", description: "View and manage customer accounts." },
  { href: "/admin/orders", title: "Bookings", description: "Review orders, statuses, and delivery records." },
  { href: "/admin/tankers", title: "Tankers", description: "Review tanker records and availability." },
  { href: "/admin/pricing", title: "Pricing", description: "Manage the existing capacity and water type pricing rules." },
  { href: "/admin/capacity", title: "Delivery capacity", description: "Configure tanker throughput and the booking planning window." },
  { href: "/admin/receivables", title: "Premium receivables", description: "Review premium customer balances, invoices, and payment history." },
];

export default function AdminOperationsPage() {
  return <div className="space-y-6">
    <header className="border-b border-line pb-5">
      <h1 className="text-2xl font-semibold text-ink">Operations</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">Choose an area to review records and use its existing actions.</p>
    </header>
    <nav aria-label="Operations areas" className="divide-y divide-line border-y border-line">
      {sections.map((section) => <Link key={section.href} href={section.href} className="group flex min-h-20 items-center justify-between gap-4 py-4">
        <span><span className="block font-semibold text-ink group-hover:text-primary-700">{section.title}</span><span className="mt-1 block text-sm text-ink-muted">{section.description}</span></span>
        <span aria-hidden="true" className="shrink-0 text-lg text-primary-700">→</span>
      </Link>)}
    </nav>
  </div>;
}
