"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { Spinner } from "@/components/ui/Spinner";
import { SupplierNav } from "@/features/supplier/components/SupplierNav";

export default function SupplierLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login?redirect=/supplier#credentials");
      return;
    }
    if (user.role !== "SUPPLIER") {
      // A customer or admin account has no business here — send them home
      // rather than showing a supplier-only screen.
      router.replace("/");
    }
  }, [user, isLoading, router]);

  if (isLoading || !user || user.role !== "SUPPLIER") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center py-24">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="ops-workspace">
      <SupplierNav />
      <div className="ops-content">
        <div className="ops-topline mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary-600">
                Supplier Workspace
              </span>
              <span className="text-slate-300">/</span>
              <span className="text-xs font-medium text-ink-muted">Operations</span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Manage fleet availability, incoming requests, and dispatch tankers
            </p>
          </div>
          <div className="hidden sm:flex sm:items-center sm:gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Supplier Active
            </span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
