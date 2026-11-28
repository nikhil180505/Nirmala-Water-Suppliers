"use client";

import { useState } from "react";
import { UserLocation, LocationPermissionState } from "@/hooks/useUserLocation";
import { useLocale } from "@/i18n/LocaleProvider";

interface LocationPickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  permissionState: LocationPermissionState;
  errorMessage: string | null;
  currentLocation: UserLocation;
  onRequestLocation: () => Promise<boolean>;
  onSelectManual: (address: string, coords?: { lat: number; lng: number }) => void;
}

export function LocationPickerSheet({ isOpen, onClose, permissionState, errorMessage, currentLocation, onRequestLocation, onSelectManual }: LocationPickerSheetProps) {
  const { t } = useLocale();
  const [searchInput, setSearchInput] = useState("");
  const isRequesting = permissionState === "requesting";
  if (!isOpen) return null;

  function handleManualSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!searchInput.trim()) return;
    onSelectManual(searchInput.trim());
    setSearchInput("");
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="location-sheet-title" className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-xl sm:p-6">
        <header className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 id="location-sheet-title" className="text-lg font-semibold text-ink">{t("Delivery location")}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t("Choose where your water should be delivered.")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close location selector" className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-surface-sunk">×</button>
        </header>
        <p className="mt-4 break-words text-sm"><span className="font-medium text-ink">{t("Selected:")}</span> <span className="text-ink-muted">{currentLocation.address}</span></p>
        {errorMessage && <p role="alert" className="mt-3 text-sm text-status-danger">{errorMessage}</p>}
        <button type="button" disabled={isRequesting} onClick={() => void onRequestLocation()} className="mt-4 min-h-11 w-full rounded-lg border border-line px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-50">
          {isRequesting ? t("Finding your location…") : t("Use current location")}
        </button>
        <form onSubmit={handleManualSubmit} className="mt-5">
          <label htmlFor="address-search-input" className="block text-sm font-medium text-ink">{t("Enter an address or area")}</label>
          <input id="address-search-input" type="text" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder={t("Street, area, or society")} className="mt-2 min-h-11 w-full rounded-md border border-line px-3 text-sm" />
          <button type="submit" disabled={!searchInput.trim()} className="mt-3 min-h-11 w-full rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">{t("Use this address")}</button>
        </form>
      </section>
    </div>
  );
}
