"use client";

import { useState } from "react";
import { supplierService } from "@/services/supplierService";
import { ApiError } from "@/services/apiClient";
import type { SupplierProfile } from "@/types/supplier";
import { Button } from "@/components/ui/Button";
import { getCurrentCoordinates, geolocationErrorMessage } from "@/utils/geolocation";
import LocationMapPicker from "@/features/location/LocationMapPicker";

export function ServiceLocation({ profile, onUpdated }: { profile: SupplierProfile; onUpdated: (profile: SupplierProfile) => void }) {
  const [status, setStatus] = useState<"idle" | "loading">("idle");
  const [error, setError] = useState<string | null>(null);
  const savedPoint = profile.latitude != null && profile.longitude != null
    ? { lat: Number(profile.latitude), lng: Number(profile.longitude) }
    : null;
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(savedPoint);
  const hasUnsavedChanges = point?.lat !== savedPoint?.lat || point?.lng !== savedPoint?.lng;

  async function save(nextPoint: { lat: number; lng: number }) {
    setStatus("loading"); setError(null);
    try {
      const updated = await supplierService.updateMyProfile({ businessName: profile.businessName, latitude: nextPoint.lat, longitude: nextPoint.lng });
      onUpdated(updated);
      setPoint(nextPoint);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : geolocationErrorMessage(err, "Could not save your service location."));
    } finally {
      setStatus("idle");
    }
  }

  async function capture() {
    try {
      const { latitude, longitude } = await getCurrentCoordinates();
      setPoint({ lat: latitude, lng: longitude });
      setError(null);
    } catch (err) { setError(geolocationErrorMessage(err, "Could not get your current location.")); }
  }

  return <div className="mt-6 border border-line p-4">
    <p className="font-medium text-ink">Water Supply Location</p>
    <p className="mt-1 text-sm text-ink-muted">Set the supplier base or dispatch point for your fleet. This is saved to your supplier profile, separately from customer delivery addresses, and used to match nearby requests.</p>
    <div className="mt-3"><LocationMapPicker value={point} onChange={(next) => { setPoint(next); setError(null); }} helperText="Tap the map to choose your supplier service location. This does not change any customer's delivery address." /></div>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button type="button" variant="ghost" isLoading={status === "loading"} disabled={status === "loading"} onClick={capture}>Use current GPS location</Button>
      <Button type="button" isLoading={status === "loading"} disabled={!point || !hasUnsavedChanges || status === "loading"} onClick={() => point && void save(point)}>{savedPoint ? "Update service location" : "Save service location"}</Button>
    </div>
    {point && <p className="mt-2 text-xs text-ink-muted">Selected location: {point.lat.toFixed(6)}, {point.lng.toFixed(6)}{hasUnsavedChanges ? " | Save to use this location" : ""}</p>}
    {savedPoint && hasUnsavedChanges && <p className="mt-1 text-xs text-ink-muted">Current saved location: {savedPoint.lat.toFixed(6)}, {savedPoint.lng.toFixed(6)}. It stays active until you save this update.</p>}
    {savedPoint && !hasUnsavedChanges && <p role="status" className="mt-1 text-xs text-status-success">Saved supplier service location is used for nearby matching.</p>}
    {!savedPoint && <p className="mt-1 text-xs text-amber-700">No service location saved yet. Save one to receive nearby requests after your account is approved.</p>}
    {error && <p role="alert" className="mt-2 text-xs text-status-danger">{error}</p>}
  </div>;
}


