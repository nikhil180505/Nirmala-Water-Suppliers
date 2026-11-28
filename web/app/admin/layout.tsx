"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { Spinner } from "@/components/ui/Spinner";
import { AdminNav } from "@/features/admin/components/AdminNav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login?redirect=/admin#credentials");
      return;
    }
    if (user.role !== "ADMIN") {
      router.replace("/");
    }
  }, [user, isLoading, router]);

  if (isLoading || !user || user.role !== "ADMIN") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center py-24">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="ops-workspace">
      <AdminNav />
      <div className="ops-content">
        <div className="ops-topline mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary-600">
                Platform Administration
              </span>
              <span className="text-slate-300">/</span>
              <span className="text-xs font-medium text-ink-muted">Control Center</span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              A focused workspace for current activity and pending actions.
            </p>
          </div>
          <div className="hidden sm:flex sm:items-center sm:gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-primary-700">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-500" />
              Admin Portal
            </span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
