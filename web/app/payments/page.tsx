"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";

export default function PaymentsPage() {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      {/* Payment Methods Card */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink">Payments & Billing</h1>
            <p className="mt-0.5 text-xs text-slate-500">Manage payment options and view delivery invoices</p>
          </div>
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary-50 text-primary-600 text-lg">
            💳
          </span>
        </div>

        {/* Saved / Available Payment Methods */}
        <div className="mt-5 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Supported Payment Options
          </span>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 hover:border-primary-400 transition">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 font-bold text-base">
                💵
              </span>
              <div>
                <h3 className="text-xs font-bold text-ink">Cash on Delivery (COD)</h3>
                <p className="text-[11px] text-slate-500">Pay directly to the tanker driver upon delivery</p>
              </div>
            </div>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              Default
            </span>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 hover:border-primary-400 transition">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600 font-bold text-base">
                📱
              </span>
              <div>
                <h3 className="text-xs font-bold text-ink">UPI / Online Transfer</h3>
                <p className="text-[11px] text-slate-500">Scan QR or pay via UPI upon arrival</p>
              </div>
            </div>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2.5 py-1 rounded-full border border-sky-200">
              Enabled
            </span>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 hover:border-primary-400 transition">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-purple-50 text-purple-600 font-bold text-base">
                🏢
              </span>
              <div>
                <h3 className="text-xs font-bold text-ink">Society & Commercial Credit</h3>
                <p className="text-[11px] text-slate-500">7-day / 30-day billing terms for verified enterprises</p>
              </div>
            </div>
            <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2.5 py-1 rounded-full border border-purple-200">
              Enterprise
            </span>
          </div>
        </div>

        {/* Invoices link */}
        <div className="mt-6 border-t border-slate-100 pt-4 flex items-center justify-between">
          <span className="text-xs text-slate-500">Looking for past delivery receipts?</span>
          <Link
            href="/orders"
            className="text-xs font-bold text-primary-600 hover:text-primary-700 hover:underline"
          >
            View in Orders →
          </Link>
        </div>
      </div>
    </div>
  );
}
