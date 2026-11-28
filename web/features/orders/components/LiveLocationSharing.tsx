"use client";

import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { trackingService } from "@/services/trackingService";
import { ApiError } from "@/services/apiClient";
import { Button } from "@/components/ui/Button";

function distanceMeters(a: GeolocationPosition, b: GeolocationPosition) {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(b.coords.latitude - a.coords.latitude);
  const dLng = rad(b.coords.longitude - a.coords.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.coords.latitude)) * Math.cos(rad(b.coords.latitude)) * Math.sin(dLng / 2) ** 2;
  return 12_742_000 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export function LiveLocationSharing({ orderId, active, autoStart = false }: { orderId: string; active: boolean; autoStart?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const watchId = useRef<number | string | null>(null);
  const keepWatch = useRef(false);
  const lastPosition = useRef<GeolocationPosition | null>(null);
  const lastSentAt = useRef(0);
  const starting = useRef(false);
  const autoStartAttempted = useRef(false);
  const startAction = useRef<() => void>(() => undefined);

  function clearWatch() {
    keepWatch.current = false;
    if (typeof watchId.current === "number" && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current);
    else if (typeof watchId.current === "string") void Geolocation.clearWatch({ id: watchId.current });
    watchId.current = null;
  }

  useEffect(() => () => clearWatch(), []);
  useEffect(() => { if (!active) clearWatch(); }, [active]);
  useEffect(() => {
    if (!enabled || !active) return;
    const heartbeat = window.setInterval(() => {
      const previous = lastPosition.current;
      if (!previous || Date.now() - lastSentAt.current < 60_000) return;
      lastSentAt.current = Date.now();
      void trackingService.update(orderId, { latitude: previous.coords.latitude, longitude: previous.coords.longitude })
        .then(() => { setLastUpdated(new Date()); setError(""); })
        .catch((err) => setError(err instanceof ApiError ? err.message : "Location heartbeat failed. The customer will see the last update time."));
    }, 10_000);
    return () => window.clearInterval(heartbeat);
  }, [active, enabled, orderId]);

  function handlePosition(position: GeolocationPosition) {
    const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    if (starting.current) {
      starting.current = false;
      lastSentAt.current = Date.now();
      void trackingService.setSharing(orderId, true, point).then(() => {
        lastPosition.current = position;
        lastSentAt.current = Date.now();
        setLastUpdated(new Date());
        setEnabled(true);
        setBusy(false);
        setError("");
      }).catch((err) => {
        clearWatch(); setBusy(false);
        setError(err instanceof ApiError ? err.message : "Could not start live location sharing. Check your connection and try again.");
      });
      return;
    }
    const elapsed = Date.now() - lastSentAt.current;
    if (elapsed < 30_000 || (lastPosition.current && distanceMeters(lastPosition.current, position) < 50)) return;
    lastSentAt.current = Date.now();
    void trackingService.update(orderId, point).then(() => {
      lastPosition.current = position;
      setLastUpdated(new Date());
      setError("");
    }).catch((err) => setError(err instanceof ApiError ? err.message : "Location update failed. The customer will see the last update time."));
  }

  function start() {
    setError("");
    if (!active) return;
    if (!Capacitor.isNativePlatform() && !navigator.geolocation) { setError("GPS is unavailable in this browser."); return; }
    setBusy(true);
    starting.current = true;
    keepWatch.current = true;
    if (Capacitor.isNativePlatform()) {
      void Geolocation.watchPosition({ enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 }, (position, watchError) => {
        if (watchError || !position) {
          starting.current = false;
          clearWatch(); setBusy(false);
          const message = watchError?.message.toLowerCase() ?? "";
          setError(message.includes("permission") ? "Location permission was denied. Allow location access in device settings and try again." : "GPS is unavailable. Check device location services and retry.");
          return;
        }
        handlePosition(position as unknown as GeolocationPosition);
      }).then((id) => {
        if (!keepWatch.current) void Geolocation.clearWatch({ id });
        else watchId.current = id;
      }).catch((watchError: unknown) => {
        starting.current = false;
        clearWatch(); setBusy(false);
        setError(watchError instanceof Error ? watchError.message : "GPS is unavailable. Check device location services and retry.");
      });
      return;
    }
    watchId.current = navigator.geolocation.watchPosition(handlePosition, (geoError) => {
      starting.current = false;
      clearWatch(); setBusy(false);
      setError(geoError.code === geoError.PERMISSION_DENIED ? "Location permission was denied. Allow it in browser settings and try again." : geoError.code === geoError.TIMEOUT ? "GPS timed out. Move to an open area and retry." : "GPS is unavailable. Check device location services and retry.");
    }, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 });
  }

  startAction.current = start;
  useEffect(() => {
    if (active && autoStart && !autoStartAttempted.current) {
      autoStartAttempted.current = true;
      startAction.current();
    }
  }, [active, autoStart]);

  async function stop() {
    clearWatch();
    starting.current = false;
    setBusy(true);
    try {
      await trackingService.setSharing(orderId, false);
      setEnabled(false); setLastUpdated(null); lastPosition.current = null; lastSentAt.current = 0; setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not stop sharing on the server. Retry when connected.");
    } finally { setBusy(false); }
  }

  return <section className="mt-4 rounded-xl border border-line bg-surface p-4" aria-label="Live location sharing">
    <h2 className="font-semibold text-ink">Live delivery location</h2>
    <p className="mt-1 text-sm text-ink-muted">Your precise GPS is shared with this order&apos;s customer only after you opt in. Updates are sent at most every 30 seconds when you move about 50 m.</p>
    {lastUpdated && <p className="mt-2 text-xs text-ink-muted">Last sent {lastUpdated.toLocaleTimeString()}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-status-danger">{error}</p>}
    {!active ? <p className="mt-3 text-sm text-ink-muted">Live sharing starts after you accept an order. Your browser will ask for location permission.</p> : <Button className="mt-3" type="button" isLoading={busy} onClick={() => enabled ? void stop() : start()}>{enabled ? "Stop sharing live location" : "Share my live location"}</Button>}
  </section>;
}
