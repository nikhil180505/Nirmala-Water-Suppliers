"use client";

import { LocationPermissionState } from "@/hooks/useUserLocation";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/i18n/LocaleProvider";

interface FirstLaunchLocationModalProps {
  isOpen: boolean;
  permissionState: LocationPermissionState;
  errorMessage: string | null;
  onRequestLocation: () => Promise<boolean>;
  onOpenManualPicker: () => void;
  onDismiss: () => void;
}

export function FirstLaunchLocationModal({
  isOpen,
  permissionState,
  errorMessage,
  onRequestLocation,
  onOpenManualPicker,
  onDismiss,
}: FirstLaunchLocationModalProps) {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();

  // Delivery location is only relevant for customers requesting tankers. Never show to Admin or Supplier.
  if (!isOpen || isLoading || (user && user.role !== "CUSTOMER")) return null;

  const isRequesting = permissionState === "requesting";

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-[fadeIn_0.2s_ease-out]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-launch-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xl text-center"
      >
        {/* Location Icon */}
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sky-50 text-primary-600 border border-sky-100">
          <svg className="h-7 w-7 fill-none stroke-current" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </div>

        <h2 id="first-launch-title" className="mt-4 font-display text-xl sm:text-2xl font-bold text-ink">
          {t("Welcome to Nirmala Water Supplier")}
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
          {t("Share your delivery location to match nearby tankers and show the available prices and delivery estimates.")}
        </p>

        {/* Permission Denied / Error alert if user denied */}
        {(permissionState === "denied" || permissionState === "unavailable") && (
          <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs text-amber-800">
            <p className="font-bold">
              {permissionState === "denied"
                ? t("Location permission was denied")
                : t("Location detection unavailable")}
            </p>
            <p className="mt-1 text-amber-700">
              {errorMessage || t("You can continue anytime by choosing your sector or area manually.")}
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {permissionState !== "denied" && (
            <button
              type="button"
              disabled={isRequesting}
              onClick={() => void onRequestLocation()}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-500 px-5 py-3 text-sm font-bold text-white shadow-md shadow-primary-500/20 transition disabled:opacity-50"
            >
              {isRequesting ? (
                <>
                  <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  <span>{t("Checking Location…")}</span>
                </>
              ) : (
                <span>{t("Use Current Location")}</span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenManualPicker}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-700 transition"
          >
            {t("Select Area Manually")}
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-semibold text-slate-400 hover:text-slate-600 transition py-2"
          >
            {t("Skip for now")}
          </button>
        </div>
      </div>
    </div>
  );
}

