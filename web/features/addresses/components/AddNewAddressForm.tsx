"use client";

import { useEffect, useState } from "react";
import { addressService } from "@/services/addressService";
import { tankerService } from "@/services/tankerService";
import { ApiError } from "@/services/apiClient";
import type { Address } from "@/types/address";
import type { TankerCapacity, WaterType } from "@/types/tanker";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { getCurrentCoordinates, geolocationErrorMessage } from "@/utils/geolocation";
import LocationMapPicker from "@/features/location/LocationMapPicker";

interface AddNewAddressFormProps {
  onCreated: (address: Address) => void;
  onCancel: () => void;
  initialCoordinates?: { lat: number; lng: number } | null;
  initialAddressText?: string;
}

export function AddNewAddressForm({
  onCreated,
  onCancel,
  initialCoordinates = null,
  initialAddressText = "",
}: AddNewAddressFormProps) {
  const [label, setLabel] = useState("Home");
  const [houseNumber, setHouseNumber] = useState("");
  const [street, setStreet] = useState("");
  const [area, setArea] = useState(initialAddressText);
  const [city, setCity] = useState("");
  const [landmark, setLandmark] = useState("");
  const [preferredCapacityId, setPreferredCapacityId] = useState("");
  const [preferredWaterTypeId, setPreferredWaterTypeId] = useState("");
  const [capacities, setCapacities] = useState<TankerCapacity[]>([]);
  const [waterTypes, setWaterTypes] = useState<WaterType[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(initialCoordinates);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [locationStatus, setLocationStatus] = useState<"idle" | "loading" | "denied">("idle");
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [manualLat, setManualLat] = useState("");
  const [manualLng, setManualLng] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([tankerService.getCapacities(), tankerService.getWaterTypes()])
      .then(([caps, types]) => {
        if (cancelled) return;
        setCapacities(caps);
        setWaterTypes(types);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function requestLocation() {
    setLocationStatus("loading");
    setLocationError(null);
    try {
      const fix = await getCurrentCoordinates();
      setCoords({ lat: fix.latitude, lng: fix.longitude });
      setAccuracyMeters(fix.accuracyMeters);
      setCapturedAt(fix.capturedAt);
      setLocationStatus("idle");
    } catch (err) {
      setLocationError(geolocationErrorMessage(err));
      setLocationStatus("denied");
      setShowManualCoords(true);
    }
  }

  const manualValid =
    manualLat !== "" && manualLng !== "" &&
    Number.isFinite(Number(manualLat)) && Math.abs(Number(manualLat)) <= 90 &&
    Number.isFinite(Number(manualLng)) && Math.abs(Number(manualLng)) <= 180;
  const effectiveCoords =
    coords ?? (manualValid ? { lat: Number(manualLat), lng: Number(manualLng) } : null);
  const formattedAddress = [houseNumber, street, area, city]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
  const addressIsValid = formattedAddress.length >= 5;

  async function handleSubmit() {
    if (!effectiveCoords) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const address = await addressService.create({
        label,
        formattedAddress,
        landmark: landmark || undefined,
        latitude: effectiveCoords.lat,
        longitude: effectiveCoords.lng,
        locationAccuracyMeters: coords ? accuracyMeters ?? undefined : undefined,
        locationCapturedAt: coords ? capturedAt ?? undefined : undefined,
        preferredCapacityId: preferredCapacityId || undefined,
        preferredWaterTypeId: preferredWaterTypeId || undefined,
      });
      onCreated(address);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save this address.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div>
        <Input label="Address name / Nickname" value={label} onChange={(e) => setLabel(e.target.value)} minLength={2} maxLength={50} required />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {["Home", "Work", "Apartment", "Villa", "Site Office"].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setLabel(preset)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition min-h-[32px] ${
                label === preset
                  ? "bg-primary-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
      <Input
        label="House / flat number"
        placeholder="e.g. 12B, Flat 4"
        maxLength={100}
        value={houseNumber}
        onChange={(e) => setHouseNumber(e.target.value)}
        required
      />
      <Input
        label="Street / road"
        placeholder="Street name"
        maxLength={120}
        value={street}
        onChange={(e) => setStreet(e.target.value)}
        required
      />
      <Input
        label="Area / locality"
        placeholder="Neighbourhood or locality"
        maxLength={120}
        value={area}
        onChange={(e) => setArea(e.target.value)}
        required
      />
      <Input
        label="City (optional)"
        placeholder="City or town"
        maxLength={80}
        value={city}
        onChange={(e) => setCity(e.target.value)}
      />
      <Input
        label="Landmark (optional)"
        maxLength={200}
        value={landmark}
        onChange={(e) => setLandmark(e.target.value)}
      />

      {/* Optional Location Preferences */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
        <div>
          <span className="text-xs font-bold text-ink block">Saved Location Preferences (Optional)</span>
          <span className="text-[11px] text-slate-500">Auto-selects your preferred tanker size and water type whenever you book for this address.</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Preferred Tanker Size
            </label>
            <select
              value={preferredCapacityId}
              onChange={(e) => setPreferredCapacityId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-ink focus:border-primary-500 focus:outline-none"
            >
              <option value="">-- No preference --</option>
              {capacities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.liters.toLocaleString("en-IN")} L)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Preferred Water Type
            </label>
            <select
              value={preferredWaterTypeId}
              onChange={(e) => setPreferredWaterTypeId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-ink focus:border-primary-500 focus:outline-none"
            >
              <option value="">-- No preference --</option>
              {waterTypes.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-primary-100 bg-primary-50/70 p-3">
        <p className="mb-2 text-sm font-semibold text-ink">Pinpoint your delivery location</p>
        <p className="mb-3 text-xs leading-5 text-ink-muted">Use GPS or place the pin on the map. The pin is the route destination; address text is not geocoded.</p>
        <Button
          type="button"
          variant="ghost"
          onClick={requestLocation}
          isLoading={locationStatus === "loading"}
        >
          {coords ? "Location captured ✓" : "Use current location"}
        </Button>
        {locationStatus === "denied" && (
          <p role="alert" className="mt-2 text-xs text-status-danger">
            {locationError ?? "Location unavailable"} You can enter coordinates manually below.
          </p>
        )}
        <div className="mt-3"><LocationMapPicker value={effectiveCoords} onChange={(point) => { setCoords(point); setAccuracyMeters(null); setCapturedAt(null); setShowManualCoords(false); setLocationError(null); }} /></div>
        {effectiveCoords && <p className="mt-2 text-xs text-status-success">Selected: {effectiveCoords.lat.toFixed(6)}, {effectiveCoords.lng.toFixed(6)}</p>}
        {coords && accuracyMeters !== null && capturedAt && <p className="mt-1 text-xs text-ink-muted">Device-reported GPS accuracy radius: about {Math.round(accuracyMeters)} m, captured {new Date(capturedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}. Actual accuracy depends on the device and surroundings.</p>}
        {effectiveCoords && !coords && <p className="mt-1 text-xs text-ink-muted">Pin selected manually; no device accuracy estimate is available. Please confirm it matches this address.</p>}
      </div>

      {(showManualCoords || locationStatus === "denied") && !coords && (
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Latitude"
            type="number"
            step="any"
            value={manualLat}
            onChange={(e) => setManualLat(e.target.value)}
          />
          <Input
            label="Longitude"
            type="number"
            step="any"
            value={manualLng}
            onChange={(e) => setManualLng(e.target.value)}
          />
        </div>
      )}

      {error && <p className="text-sm text-status-danger">{error}</p>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" onClick={() => void handleSubmit()} isLoading={isSubmitting} disabled={!effectiveCoords || !addressIsValid || label.trim().length < 2 || formattedAddress.length > 300}>
          Save address
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
