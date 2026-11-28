"use client";

import { useEffect, useMemo, useState } from "react";
import { adminService } from "@/services/adminService";
import { ApiError } from "@/services/apiClient";
import { formatCurrency } from "@/utils/decimal";
import type { PremiumCustomerLedger, PremiumPaymentInput, PremiumReceivableSummary } from "@/types/admin";
import type { PaginationMeta } from "@/types/api";
import { PageControls } from "@/components/ui/PageControls";
import { Spinner } from "@/components/ui/Spinner";

const PAYMENT_METHODS: PremiumPaymentInput["method"][] = ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "OTHER"];

function localDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function asUtcDateStart(value: string) {
  return new Date(`${value}T00:00:00.000Z`).toISOString();
}

function statusTone(status: string) {
  if (status === "PAID" || status === "CURRENT") return "bg-emerald-50 text-emerald-800";
  if (status === "DUE SOON" || status === "PARTIALLY PAID") return "bg-amber-50 text-amber-900";
  if (status === "OVERDUE") return "bg-rose-50 text-rose-800";
  return "bg-slate-100 text-slate-700";
}

function money(value: number) {
  return formatCurrency(String(value));
}

export default function AdminReceivablesPage() {
  const [items, setItems] = useState<PremiumReceivableSummary[] | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [ledger, setLedger] = useState<PremiumCustomerLedger | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [termDays, setTermDays] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [bookingsSuspended, setBookingsSuspended] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => localDateInputValue());
  const [paymentMethod, setPaymentMethod] = useState<PremiumPaymentInput["method"]>("CASH");
  const [referenceId, setReferenceId] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [invoicePeriodStart, setInvoicePeriodStart] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [invoicePeriodEnd, setInvoicePeriodEnd] = useState(() => {
    const now = new Date();
    return localDateInputValue(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  });
  const [invoiceIds, setInvoiceIds] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError("");
    adminService.listPremiumReceivables(page, search)
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setMeta(result.meta);
        setSelectedId((current) => {
          if (!result.items.length) return "";
          if (!current || !result.items.some((item) => item.id === current)) return result.items[0].id;
          return current;
        });
      })
      .catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load premium receivables."); });
    return () => { cancelled = true; };
  }, [page, search, refreshKey]);

  useEffect(() => {
    if (!selectedId) { setLedger(null); return; }
    let cancelled = false;
    setLedger(null);
    adminService.getPremiumCustomerLedger(selectedId)
      .then((result) => {
        if (cancelled) return;
        setLedger(result);
        setTermDays(result.customer.premiumPaymentTermDays?.toString() ?? "");
        setCreditLimit(result.customer.premiumCreditLimit?.toString() ?? "");
        setBookingsSuspended(result.customer.premiumBookingsSuspended);
        setInvoiceIds([]);
      })
      .catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load this customer ledger."); });
    return () => { cancelled = true; };
  }, [selectedId]);

  async function refreshSelected() {
    if (!selectedId) return;
    const [detail, list] = await Promise.all([
      adminService.getPremiumCustomerLedger(selectedId),
      adminService.listPremiumReceivables(page, search),
    ]);
    setLedger(detail);
    setItems(list.items);
    setMeta(list.meta);
    setTermDays(detail.customer.premiumPaymentTermDays?.toString() ?? "");
    setCreditLimit(detail.customer.premiumCreditLimit?.toString() ?? "");
    setBookingsSuspended(detail.customer.premiumBookingsSuspended);
  }

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await refreshSelected();
      setNotice(successMessage);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The financial record could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const upcomingMonthLabel = useMemo(() => invoicePeriodStart.slice(0, 7), [invoicePeriodStart]);

  async function savePolicy() {
    if (!ledger) return;
    const parsedTerm = termDays.trim() ? Number(termDays) : null;
    const parsedLimit = creditLimit.trim() ? Number(creditLimit) : null;
    if (parsedTerm !== null && (!Number.isInteger(parsedTerm) || parsedTerm < 1 || parsedTerm > 120)) {
      setError("Payment terms must be between 1 and 120 days, or blank for standard payment.");
      return;
    }
    if (parsedLimit !== null && (!Number.isFinite(parsedLimit) || parsedLimit < 0)) {
      setError("Enter a valid credit limit or leave it blank for no limit.");
      return;
    }
    await runAction(() => adminService.updatePremiumPolicy(ledger.customer.id, {
      paymentTermDays: parsedTerm,
      creditLimit: parsedLimit,
      bookingsSuspended,
    }), "Premium account settings saved.");
  }

  async function submitPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ledger) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) { setError("Enter a payment amount greater than zero."); return; }
    const input: PremiumPaymentInput = {
      amount,
      method: paymentMethod,
      paymentDate: asUtcDateStart(paymentDate),
      referenceId: referenceId.trim() || undefined,
      notes: paymentNotes.trim() || undefined,
      invoiceIds: invoiceIds.length ? invoiceIds : undefined,
    };
    await runAction(() => adminService.recordPremiumPayment(ledger.customer.id, input), "Payment transaction recorded and allocated.");
    setPaymentAmount("");
    setReferenceId("");
    setPaymentNotes("");
  }

  async function createInvoice() {
    if (!ledger) return;
    if (!invoicePeriodStart || !invoicePeriodEnd || invoicePeriodEnd < invoicePeriodStart) {
      setError("Choose a valid invoice period.");
      return;
    }
    const endExclusive = new Date(`${invoicePeriodEnd}T00:00:00.000Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    await runAction(() => adminService.generatePremiumInvoice(ledger.customer.id, {
      periodStart: asUtcDateStart(invoicePeriodStart),
      periodEnd: endExclusive.toISOString(),
    }), `Invoice created for ${upcomingMonthLabel} deliveries.`);
  }

  const active = items?.find((item) => item.id === selectedId) ?? null;

  function exportCurrentPage() {
    if (!items?.length) return;
    const values = [
      ["Customer", "Phone", "Tankers received", "Liters", "Total amount", "Amount paid", "Outstanding", "Overdue", "Next due", "Payment status"],
      ...items.map((item) => [item.name, item.phone ?? "", item.tankersReceived, item.quantityLiters, item.totalAmount, item.amountPaid, item.outstanding, item.overdue, item.nextDueAt ?? "", item.paymentStatus]),
    ];
    const csv = values.map((row) => row.map((value) => {
      const text = String(value).replace(/^[=+\-@]/, "'$&");
      return `"${text.replace(/"/g, '""')}"`;
    }).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `premium-receivables-page-${page}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <main className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Premium receivables</h1>
          <p className="mt-1 text-sm text-ink-muted">Completed premium deliveries, invoices, payments, and credit status.</p>
        </div>
        <label className="w-full sm:w-72">
          <span className="sr-only">Search customers</span>
          <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search customer or phone" className="min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary-500" />
        </label>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">{meta ? `${items?.length ?? 0} shown · ${meta.totalCount} accounts` : "Loading account count…"}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="min-h-11 rounded-lg border border-line px-3 text-sm font-medium text-ink hover:bg-surface-sunk">Refresh</button>
          <button type="button" disabled={!items?.length} onClick={exportCurrentPage} className="min-h-11 rounded-lg border border-line px-3 text-sm font-medium text-ink hover:bg-surface-sunk disabled:opacity-50">Export page CSV</button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(19rem,0.85fr)_minmax(0,1.6fr)]">
        <section aria-label="Premium customer balances" className="min-w-0">
          {items === null ? <div className="flex justify-center py-16"><Spinner /></div> : items.length === 0 ? (
            <div className="border-y border-line py-12 text-center text-sm text-ink-muted">No premium accounts match this search.</div>
          ) : (
            <div className="divide-y divide-line border-y border-line">
              {items.map((item) => (
                <button key={item.id} type="button" onClick={() => { setSelectedId(item.id); setError(""); setNotice(""); }} aria-pressed={selectedId === item.id} className={`grid min-h-24 w-full gap-2 px-3 py-3 text-left transition sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${selectedId === item.id ? "bg-surface-sunk" : "bg-white hover:bg-surface-sunk/60"}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-primary-700">{item.name}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{item.phone ?? item.email ?? "No contact details"} · {item.tankersReceived} tanker{item.tankersReceived === 1 ? "" : "s"}</span>
                    <span className="mt-1 block text-xs text-ink-muted">Paid {money(item.amountPaid)} of {money(item.totalAmount)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-3 sm:block sm:text-right">
                    <span className="block text-sm font-semibold tabular-nums text-ink">{money(item.outstanding)}</span>
                    <span className={`mt-1 inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${statusTone(item.paymentStatus)}`}>{item.paymentStatus}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {meta && <div className="mt-3"><PageControls meta={meta} onPage={setPage} /></div>}
        </section>

        <section aria-label="Customer financial ledger" className="min-w-0 space-y-6">
          {!selectedId ? <p className="border-y border-line py-10 text-sm text-ink-muted">Select a premium customer to review their ledger.</p> : !ledger ? <div className="flex justify-center py-16"><Spinner /></div> : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div className="min-w-0">
                  <h2 className="break-words text-xl font-semibold text-ink">{ledger.customer.name}</h2>
                  <p className="mt-1 text-sm text-ink-muted">{ledger.customer.phone ?? ledger.customer.email ?? "No contact details"}</p>
                </div>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(ledger.summary.paymentStatus)}`}>{ledger.summary.paymentStatus}</span>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-b border-line pb-5 sm:grid-cols-3">
                <div><dt className="text-xs text-ink-muted">Tankers received</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{ledger.summary.tankersReceived}</dd></div>
                <div><dt className="text-xs text-ink-muted">Total charged</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{money(ledger.summary.totalAmount)}</dd></div>
                <div><dt className="text-xs text-ink-muted">Amount paid</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{money(ledger.summary.amountPaid)}</dd></div>
                <div><dt className="text-xs text-ink-muted">Outstanding</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{money(ledger.summary.outstanding)}</dd></div>
                <div><dt className="text-xs text-ink-muted">Overdue</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-rose-700">{money(ledger.summary.overdue)}</dd></div>
                <div><dt className="text-xs text-ink-muted">Next due date</dt><dd className="mt-1 text-sm font-medium text-ink">{ledger.summary.nextDueAt ? new Date(ledger.summary.nextDueAt).toLocaleDateString("en-IN") : "—"}</dd></div>
              </dl>

              <section aria-labelledby="premium-policy-heading" className="space-y-3 border-b border-line pb-5">
                <div><h3 id="premium-policy-heading" className="text-base font-semibold text-ink">Credit policy</h3><p className="mt-1 text-xs text-ink-muted">Outstanding balances and uncompleted premium bookings count against the limit.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-ink">Payment terms (days)<input type="number" min="1" max="120" value={termDays} onChange={(event) => setTermDays(event.target.value)} placeholder="Standard payment" className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                  <label className="text-xs font-medium text-ink">Credit limit (₹)<input type="number" min="0" step="0.01" value={creditLimit} onChange={(event) => setCreditLimit(event.target.value)} placeholder="No limit" className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm text-ink"><input type="checkbox" checked={bookingsSuspended} onChange={(event) => setBookingsSuspended(event.target.checked)} />Pause new premium bookings</label>
                <button type="button" disabled={busy} onClick={() => void savePolicy()} className="min-h-11 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50">{busy ? "Saving…" : "Save credit policy"}</button>
              </section>

              <section aria-labelledby="record-payment-heading" className="space-y-3 border-b border-line pb-5">
                <div><h3 id="record-payment-heading" className="text-base font-semibold text-ink">Record payment</h3><p className="mt-1 text-xs text-ink-muted">Payments allocate to the oldest open deliveries first unless invoices are selected.</p></div>
                <form onSubmit={(event) => void submitPayment(event)} className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-ink">Amount (₹)<input type="number" min="0.01" step="0.01" max={ledger.summary.outstanding} required value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base" /></label>
                  <label className="text-xs font-medium text-ink">Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PremiumPaymentInput["method"])} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm">{PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method.replaceAll("_", " ")}</option>)}</select></label>
                  <label className="text-xs font-medium text-ink">Payment date<input type="date" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                  <label className="text-xs font-medium text-ink">Reference / transaction ID<input value={referenceId} onChange={(event) => setReferenceId(event.target.value)} maxLength={160} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                  <label className="text-xs font-medium text-ink">Notes<input value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} maxLength={1000} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                  {ledger.invoices.length > 0 && <fieldset className="sm:col-span-2"><legend className="text-xs font-medium text-ink">Apply to invoices (optional)</legend><div className="mt-2 flex max-h-28 flex-wrap gap-x-4 gap-y-2 overflow-y-auto">{ledger.invoices.filter((invoice) => invoice.outstanding > 0).map((invoice) => <label key={invoice.id} className="inline-flex items-center gap-2 text-xs text-ink"><input type="checkbox" checked={invoiceIds.includes(invoice.id)} onChange={(event) => setInvoiceIds((previous) => event.target.checked ? [...previous, invoice.id] : previous.filter((id) => id !== invoice.id))} />{invoice.invoiceNumber} · {money(invoice.outstanding)}</label>)}</div></fieldset>}
                  <button type="submit" disabled={busy || ledger.summary.outstanding <= 0} className="min-h-11 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50 sm:col-span-2 sm:justify-self-start">{busy ? "Recording…" : "Record payment"}</button>
                </form>
              </section>

              <section aria-labelledby="invoice-heading" className="space-y-3 border-b border-line pb-5">
                <div><h3 id="invoice-heading" className="text-base font-semibold text-ink">Invoices</h3><p className="mt-1 text-xs text-ink-muted">Create an invoice for uninvoiced deliveries in a billing period.</p></div>
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <label className="text-xs font-medium text-ink">From<input type="date" value={invoicePeriodStart} onChange={(event) => setInvoicePeriodStart(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                  <label className="text-xs font-medium text-ink">Through<input type="date" value={invoicePeriodEnd} onChange={(event) => setInvoicePeriodEnd(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm" /></label>
                  <button type="button" disabled={busy} onClick={() => void createInvoice()} className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium text-primary-800 hover:bg-surface-sunk disabled:opacity-50">Generate invoice</button>
                </div>
                {ledger.invoices.length > 0 && <div className="divide-y divide-line border-y border-line">{ledger.invoices.map((invoice) => <div key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><div><p className="font-medium text-primary-700">{invoice.invoiceNumber}</p><p className="mt-0.5 text-xs text-ink-muted">{new Date(invoice.periodStart).toLocaleDateString("en-IN")} – {new Date(invoice.periodEnd).toLocaleDateString("en-IN")}</p></div><div className="text-right"><p className="font-medium tabular-nums text-ink">{money(invoice.outstanding)} due</p><p className="text-xs text-ink-muted">{invoice.paymentStatus}{invoice.dueAt ? ` · ${new Date(invoice.dueAt).toLocaleDateString("en-IN")}` : ""}</p></div></div>)}</div>}
              </section>

              <section aria-labelledby="deliveries-heading" className="space-y-2">
                <h3 id="deliveries-heading" className="text-base font-semibold text-ink">Delivery ledger</h3>
                {ledger.charges.length === 0 ? <p className="py-5 text-sm text-ink-muted">No completed premium deliveries yet.</p> : <div className="divide-y divide-line border-y border-line">{ledger.charges.map((charge) => <article key={charge.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div><p className="text-sm font-medium text-ink">Order {charge.orderNumber} · {charge.quantityLiters.toLocaleString()} L</p><p className="mt-0.5 text-xs text-ink-muted">Tanker {charge.tankerRegistration} · {money(charge.unitPrice)} per tanker · delivered {new Date(charge.deliveredAt).toLocaleDateString("en-IN")}</p><p className="mt-0.5 text-xs text-ink-muted">Due {new Date(charge.dueAt).toLocaleDateString("en-IN")} · {charge.invoice?.invoiceNumber ?? "Not invoiced"}</p></div><div className="sm:text-right"><p className="text-sm font-semibold tabular-nums text-ink">{money(charge.totalAmount)}</p><p className="text-xs text-ink-muted">Paid {money(charge.amountPaid)} · balance {money(charge.outstanding)}</p></div></article>)}</div>}
              </section>

              <section aria-labelledby="payments-heading" className="space-y-2">
                <h3 id="payments-heading" className="text-base font-semibold text-ink">Payment history</h3>
                {ledger.payments.length === 0 ? <p className="py-5 text-sm text-ink-muted">No payments recorded yet.</p> : <div className="divide-y divide-line border-y border-line">{ledger.payments.map((payment) => <article key={payment.id} className="flex flex-wrap items-start justify-between gap-2 py-3"><div className="min-w-0"><p className="text-sm font-medium text-ink">{payment.method.replaceAll("_", " ")} · {payment.referenceId ?? "No reference"}</p><p className="mt-0.5 break-words text-xs text-ink-muted">Payment {payment.id} · {new Date(payment.paymentDate).toLocaleDateString("en-IN")} · recorded by {payment.recordedBy}{payment.invoices.length ? ` · ${payment.invoices.map((invoice) => invoice.invoiceNumber).join(", ")}` : ""}</p>{payment.notes && <p className="mt-1 text-xs text-ink-muted">{payment.notes}</p>}</div><p className="text-sm font-semibold tabular-nums text-ink">{money(payment.amount)}</p></article>)}</div>}
              </section>
            </>
          )}
          {active && !ledger && <span className="sr-only">Loading {active.name} ledger</span>}
        </section>
      </div>
    </main>
  );
}
