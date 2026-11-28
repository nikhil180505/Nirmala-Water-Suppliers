"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { tankerService } from "@/services/tankerService";
import type { TankerCapacity, WaterType } from "@/types/tanker";
import { Button } from "@/components/ui/Button";
import { getCurrentCoordinates, geolocationErrorMessage } from "@/utils/geolocation";
import LocationMapPicker from "@/features/location/LocationMapPicker";

export function HomeSearchForm() {
  const router = useRouter();
  const [capacities, setCapacities] = useState<TankerCapacity[]>([]);
  const [waterTypes, setWaterTypes] = useState<WaterType[]>([]);
  const [availablePairs, setAvailablePairs] = useState<{ capacityId: string; waterTypeId: string; available?: boolean }[]>([]);
  const [capacityId, setCapacityId] = useState("");
  const [waterTypeId, setWaterTypeId] = useState("");
  const [location, setLocation] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [locationState, setLocationState] = useState<"idle" | "loading" | "captured" | "selected" | "error">("idle");
  const [locationError, setLocationError] = useState("");
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState("");

  useEffect(() => {
    let cancelled = false;
    if (!coords) {
      setCapacities([]);
      setWaterTypes([]);
      setAvailablePairs([]);
      setCapacityId("");
      setWaterTypeId("");
      setOptionsLoading(false);
      setOptionsError("");
      return;
    }
    setOptionsLoading(true);
    setOptionsError("");
    tankerService.getNearbyMarketplaceOptions(coords.lat, coords.lng)
      .then(({ capacities: nextCapacities, waterTypes: nextWaterTypes, pairs: nextPairs }) => {
        if (cancelled) return;
        setCapacities(nextCapacities);
        setWaterTypes(nextWaterTypes);
        setAvailablePairs(nextPairs);
        const chosenPair = nextPairs.find((pair) => pair.available !== false) ?? nextPairs[0];
        setCapacityId(chosenPair?.capacityId ?? nextCapacities[0]?.id ?? "");
        setWaterTypeId(chosenPair?.waterTypeId ?? nextWaterTypes[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) {
          setCapacities([]);
          setWaterTypes([]);
          setAvailablePairs([]);
          setCapacityId("");
          setWaterTypeId("");
          setOptionsError("Could not check tanker availability. Please try again.");
        }
      })
      .finally(() => { if (!cancelled) setOptionsLoading(false); });
    return () => { cancelled = true; };
  }, [coords]);

  async function requestCurrentLocation() {
    setLocationError("");
    setLocationState("loading");
    try {
      const fix = await getCurrentCoordinates();
      setCoords({ lat: fix.latitude, lng: fix.longitude });
      setAccuracyMeters(fix.accuracyMeters);
      setCapturedAt(fix.capturedAt);
      setLocationState("captured");
      setLocation("Current location");
    } catch (err) {
      setLocationState("error");
      setLocationError(geolocationErrorMessage(err));
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!coords) {
      setLocationError("Choose your delivery point on the map or allow GPS access.");
      return;
    }
    // Precise delivery coordinates and address text stay out of browser
    // history, copied URLs, and referrer headers. Session storage keeps the
    // selection through navigation and refresh in this tab.
    sessionStorage.setItem("nws:request-location", JSON.stringify({
      coords,
      location: location.trim(),
      locationAccuracyMeters: accuracyMeters,
      locationCapturedAt: capturedAt,
      capacityId,
      waterTypeId,
    }));
    router.push("/request-tanker");
  }

  const selectClasses =
    "min-h-12 rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink transition placeholder:text-neutral-500 focus:border-primary-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-100";

  return (
    <form onSubmit={handleSubmit}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5 sm:col-span-3">
          <label className="text-sm font-medium text-ink" htmlFor="location">
            Address or delivery landmark
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="location"
              placeholder="House, street, area, or nearby landmark"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setCoords(null);
                setAccuracyMeters(null);
                setCapturedAt(null);
                setLocationState("idle");
                setLocationError("");
              }}
              className={`${selectClasses} min-w-0 flex-1`}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={requestCurrentLocation}
              isLoading={locationState === "loading"}
              className="whitespace-nowrap"
            >
              {locationState === "captured" ? "Location captured ✓" : "📍 Use current location"}
            </Button>
          </div>
          {coords && (
            <p className="text-xs text-status-success">
              {locationState === "captured" ? "GPS location selected" : "Delivery pin selected"}: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
            </p>
          )}
          {coords && accuracyMeters !== null && capturedAt && <p className="text-xs text-ink-muted">Device-reported GPS accuracy radius: about {Math.round(accuracyMeters)} m. Actual accuracy depends on your device and surroundings.</p>}
          {coords && accuracyMeters === null && <p className="text-xs text-ink-muted">No device accuracy estimate is available. Check the pin against your delivery address.</p>}
          {locationError && <p className="text-xs text-status-danger">{locationError}</p>}
        </div>

        <div className="sm:col-span-3">
          <p className="mb-2 text-sm font-medium text-ink">Choose the exact delivery point</p>
          <LocationMapPicker value={coords} onChange={(point) => { setCoords(point); setAccuracyMeters(null); setCapturedAt(null); setLocationState("selected"); setLocationError(""); }} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink" htmlFor="capacity">
            Capacity
          </label>
          <select id="capacity" disabled={!coords || optionsLoading || capacities.length === 0} className={selectClasses} value={capacityId} onChange={(e) => {
            const nextCapacityId = e.target.value;
            setCapacityId(nextCapacityId);
            if (!availablePairs.some((pair) => pair.capacityId === nextCapacityId && pair.waterTypeId === waterTypeId)) {
              setWaterTypeId(availablePairs.find((pair) => pair.capacityId === nextCapacityId)?.waterTypeId ?? waterTypes[0]?.id ?? "");
            }
          }}>
            <option value="">Select capacity</option>
            {capacities.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink" htmlFor="waterType">
            Water type
          </label>
          <select id="waterType" disabled={!coords || optionsLoading || waterTypes.length === 0} className={selectClasses} value={waterTypeId} onChange={(e) => setWaterTypeId(e.target.value)}>
            <option value="">Select water type</option>
            {waterTypes.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
      </div>

      {!coords && <p className="mt-2 text-xs text-ink-muted">Choose your delivery point to see tanker options available nearby.</p>}
      {coords && optionsLoading && <p className="mt-2 text-xs text-ink-muted" role="status">Checking nearby tanker options…</p>}
      {optionsError && <p className="mt-2 text-sm text-status-danger" role="alert">{optionsError}</p>}
      {coords && !optionsLoading && !availablePairs.some((pair) => pair.available !== false) && !optionsError && <p className="mt-2 rounded-lg bg-accent-50 p-3 text-sm text-ink-muted" role="status">No priced tanker is currently available near this delivery point. Options remain selectable; booking will open when a matching tanker is available.</p>}

      <Button type="submit" size="lg" className="mt-4 w-full sm:w-auto" disabled={!coords || optionsLoading || !capacityId || !waterTypeId || !availablePairs.some((pair) => pair.capacityId === capacityId && pair.waterTypeId === waterTypeId && pair.available !== false)}>
        Request a tanker
      </Button>
    </form>
  );
}
