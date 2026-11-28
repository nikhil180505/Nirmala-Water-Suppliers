"use client";

import { usePushNotifications } from "@/hooks/usePushNotifications";

export function KnockKnockBanner() {
  const { showBanner, permission, isLoading, requestPermission, dismissBanner } = usePushNotifications();

  if (!showBanner || permission === "granted" || permission === "unsupported") {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Push notifications prompt"
      className="mx-auto w-full max-w-xl transition-all duration-300 animate-[fadeIn_0.3s_ease-out]"
    >
      <div className="relative flex items-center justify-between gap-4 rounded-2xl border border-sky-100 bg-[#EBF3FF] p-4 shadow-md sm:p-5">
        <div className="flex items-center gap-3.5">
          {/* Bell Icon with Alert Indicator */}
          <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-sky-100">
            <svg
              className="h-6 w-6 text-primary-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
            <span
              className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white"
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-display text-sm font-bold tracking-tight text-slate-900 sm:text-base">
              Delivery Alerts
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 leading-snug">
              Enable notifications for live tanker dispatch and delivery arrival alerts.
            </p>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void requestPermission()}
                className="text-xs font-bold text-primary-600 hover:text-primary-700 hover:underline disabled:opacity-50 transition"
              >
                {isLoading ? "Enabling…" : "Allow notifications"}
              </button>
            </div>
          </div>
        </div>

        {/* Dismiss Button */}
        <button
          type="button"
          onClick={() => dismissBanner(7)}
          aria-label="Dismiss notification prompt"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-black/5 hover:text-slate-600 transition"
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
