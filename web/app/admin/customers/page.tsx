"use client";

import { useEffect, useState, useMemo } from "react";
import { adminService } from "@/services/adminService";
import { ApiError } from "@/services/apiClient";
import type { AdminCustomer } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import type { PaginationMeta } from "@/types/api";
import { PageControls } from "@/components/ui/PageControls";
import { useLocale } from "@/i18n/LocaleProvider";

export default function AdminCustomersPage() {
  const { t } = useLocale();
  const [customers, setCustomers] = useState<AdminCustomer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [premiumBusyId, setPremiumBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);

  function load() {
    setCustomers(null);
    adminService
      .listCustomers(page)
      .then(({ items, meta: responseMeta }) => { setCustomers(items); setMeta(responseMeta); })
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Unable to load customers.")
      );
  }

  useEffect(load, [page]);

  async function toggleSuspension(customer: AdminCustomer) {
    setActionError(null);
    setBusyId(customer.user.id);
    try {
      if (customer.user.status === "ACTIVE") {
        await adminService.suspendUser(customer.user.id);
      } else {
        await adminService.unsuspendUser(customer.user.id);
      }
      setCustomers((prev) =>
        prev
          ? prev.map((c) =>
              c.id === customer.id
                ? {
                    ...c,
                    user: {
                      ...c.user,
                      status: c.user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                    },
                  }
                : c
            )
          : prev
      );
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not update this account.");
    } finally {
      setBusyId(null);
    }
  }

  async function setPremiumTerm(customer: AdminCustomer, paymentTermDays: 7 | 30 | null) {
    setActionError(null);
    setActionSuccess(null);
    setPremiumBusyId(customer.id);
    try {
      const updated = await adminService.setCustomerPremiumPaymentTerm(customer.id, paymentTermDays);
      setCustomers((prev) => prev?.map((item) => item.id === customer.id
        ? { ...item, premiumPaymentTermDays: updated.premiumPaymentTermDays }
        : item) ?? null);
      setActionSuccess(paymentTermDays === null
        ? t("Payment terms set to standard.")
        : t(paymentTermDays === 7 ? "Payment terms set to 7 days." : "Payment terms set to 30 days."));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not update premium payment terms.");
    } finally {
      setPremiumBusyId(null);
    }
  }

  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    return customers.filter((c) => {
      const matchesStatus =
        statusFilter === "ALL" || c.user.status === statusFilter;
      const q = search.toLowerCase();
      const matchesSearch =
        !search.trim() ||
        c.name.toLowerCase().includes(q) ||
        (c.user.email?.toLowerCase().includes(q) ?? false) ||
        (c.user.phone && c.user.phone.toLowerCase().includes(q));
      return matchesStatus && matchesSearch;
    });
  }, [customers, search, statusFilter]);

  useEffect(() => { setPage(1); }, [search, statusFilter]);

  const stats = useMemo(() => {
    if (!customers) return { total: 0, active: 0, suspended: 0 };
    return {
      total: customers.length,
      active: customers.filter((c) => c.user.status === "ACTIVE").length,
      suspended: customers.filter((c) => c.user.status === "SUSPENDED").length,
    };
  }, [customers]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">{t("Registered Customers")}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {t("Manage customer accounts and access. Payment terms set when eligible business customers pay; they are not a paid subscription.")}
        </p>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </div>
      )}
      {actionSuccess && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{actionSuccess}</p>}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">{t("Total Customers")}</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-ink">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-emerald-700 truncate">{t("Active Accounts")}</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-emerald-700">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3 sm:p-4 shadow-sm">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-rose-700 truncate">{t("Suspended Accounts")}</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-rose-700">{stats.suspended}</p>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["ALL", "ACTIVE", "SUSPENDED"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 ${
                statusFilter === s
                  ? "bg-slate-900 text-white shadow-sm ring-2 ring-slate-900/10"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-ink"
              }`}
            >
              {s === "ALL" ? t("All Customers") : s === "ACTIVE" ? t("Active") : t("Suspended")}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <input
            type="text"
            placeholder={t("Search by name, email, phone...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs text-ink placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-ink"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {customers === null && !error && (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}

      {customers && filteredCustomers.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 py-16 text-center">
          <p className="text-sm font-medium text-slate-600">{t("No customers match your criteria.")}</p>
          <p className="mt-1 text-xs text-slate-400">{t("Try clearing the search or status filters.")}</p>
        </div>
      )}

      {/* Customer List */}
      {filteredCustomers.length > 0 && (
        <div className="grid gap-3">
          {filteredCustomers.map((customer) => (
            <Card
              key={customer.id}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-300 transition-all"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 text-sm font-bold text-white shadow-sm">
                  {customer.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-ink truncate">{customer.name}</p>
                    <Badge tone={customer.user.status === "ACTIVE" ? "success" : "danger"}>
                      {customer.user.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {customer.user.email ?? t("No email provided")}
                    {customer.user.phone ? ` · ${customer.user.phone}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-start lg:justify-end gap-2.5 w-full lg:w-auto">
                <div className="flex flex-wrap items-center rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs max-w-full">
                  <span title={t("Sets when an eligible business customer pays. This is not a paid subscription.")} className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2">{t("Payment Terms:")}</span>
                  <button
                    type="button"
                    disabled={premiumBusyId === customer.id}
                    onClick={() => void setPremiumTerm(customer, null)}
                    className={`min-h-[36px] rounded px-2.5 py-1 text-xs font-semibold transition ${
                      !customer.premiumPaymentTermDays
                        ? "bg-white text-ink shadow-xs border border-slate-200/80"
                        : "text-slate-500 hover:text-ink"
                    }`}
                  >
                    {t("Standard")}
                  </button>
                  <button
                    type="button"
                    disabled={premiumBusyId === customer.id}
                    onClick={() => void setPremiumTerm(customer, 7)}
                    className={`min-h-[36px] rounded px-2.5 py-1 text-xs font-semibold transition ${
                      customer.premiumPaymentTermDays === 7
                        ? "bg-violet-600 text-white shadow-xs"
                        : "text-slate-500 hover:text-ink"
                    }`}
                  >
                    {t("7 days")}
                  </button>
                  <button
                    type="button"
                    disabled={premiumBusyId === customer.id}
                    onClick={() => void setPremiumTerm(customer, 30)}
                    className={`min-h-[36px] rounded px-2.5 py-1 text-xs font-semibold transition ${
                      customer.premiumPaymentTermDays === 30
                        ? "bg-violet-600 text-white shadow-xs"
                        : "text-slate-500 hover:text-ink"
                    }`}
                  >
                    {t("30 days")}
                  </button>
                </div>

                <Button
                  variant={customer.user.status === "ACTIVE" ? "secondary" : "primary"}
                  size="md"
                  className={
                    customer.user.status === "ACTIVE"
                      ? "text-rose-600 hover:bg-rose-50 border-rose-200"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white"
                  }
                  isLoading={busyId === customer.user.id}
                  onClick={() => toggleSuspension(customer)}
                >
                  {customer.user.status === "ACTIVE" ? t("Suspend") : t("Reactivate")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {meta && <PageControls meta={meta} onPage={setPage} />}
    </div>
  );
}
