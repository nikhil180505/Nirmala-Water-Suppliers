import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

// Centralised browser geolocation helpers.
//
// Browsers only expose geolocation in a secure context (HTTPS, or
// http://localhost / 127.0.0.1 during development). On an insecure origin —
// e.g. opening http://192.168.x.x:3000 on a phone — some mobile browsers
// misbehave if getCurrentPosition() is called anyway, so we check first and
// never call it there.

export function isLocalhost() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

/** Returns a user-facing reason geolocation can't be used, or null if it can. */
export function geolocationUnavailableReason(): string | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "Location is not available here.";
  }
  if (Capacitor.isNativePlatform()) return null;
  if (!window.isSecureContext && !isLocalhost()) {
    return "Location access needs a secure (HTTPS) connection. Open the site over HTTPS, or use localhost for local testing.";
  }
  if (!("geolocation" in navigator) || !navigator.geolocation) {
    return "This browser does not support location services.";
  }
  return null;
}

export function canUseGeolocation() {
  return geolocationUnavailableReason() === null;
}

export class GeolocationFailure extends Error {}

export interface GeolocationFix {
  latitude: number;
  longitude: number;
  /** Browser/provider-reported radius in meters; not an app accuracy promise. */
  accuracyMeters: number | null;
  /** Browser-provided capture time as an ISO timestamp. */
  capturedAt: string | null;
}

function messageForError(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return "Location permission was denied. Allow location access for this site in your browser settings and try again.";
    case error.TIMEOUT:
      return "Getting your location timed out. Move to an open area or try again.";
    case error.POSITION_UNAVAILABLE:
    default:
      return "Your location could not be determined. Check that location services are on and try again.";
  }
}

export async function ensureNativeLocationPermission(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const status = await Geolocation.checkPermissions();
    if (status.location === "granted") return;
    if (status.location === "prompt" || status.location === "prompt-with-rationale") {
      const requested = await Geolocation.requestPermissions({
        permissions: ["location", "coarseLocation"],
      });
      if (requested.location === "granted") return;
    }
    throw new GeolocationFailure(
      "Location permission was denied. Please allow location access in your device settings to pinpoint delivery destinations."
    );
  } catch (err) {
    if (err instanceof GeolocationFailure) throw err;
    // Fall through to getCurrentPosition which may trigger platform dialog
  }
}

/**
 * Promise wrapper around navigator.geolocation.getCurrentPosition.
 * Always settles (resolve or reject with a GeolocationFailure carrying a
 * user-facing message), so callers can reliably clear loading states.
 */
export function getCurrentCoordinates(
  options: PositionOptions = { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
): Promise<GeolocationFix> {
  const reason = geolocationUnavailableReason();
  if (reason) return Promise.reject(new GeolocationFailure(reason));

  if (Capacitor.isNativePlatform()) {
    return ensureNativeLocationPermission().then(() =>
      Geolocation.getCurrentPosition({
        enableHighAccuracy: options.enableHighAccuracy,
        timeout: options.timeout,
        maximumAge: options.maximumAge,
      })
    ).then((position) => ({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters: Number.isFinite(position.coords.accuracy) && position.coords.accuracy >= 0 ? position.coords.accuracy : null,
      capturedAt: Number.isFinite(position.timestamp) ? new Date(position.timestamp).toISOString() : null,
    })).catch((error: unknown) => {
      if (error instanceof GeolocationFailure) throw error;
      const message = error instanceof Error ? error.message : "Location could not be determined.";
      const lower = message.toLowerCase();
      if (lower.includes("permission") || lower.includes("denied")) {
        throw new GeolocationFailure(
          "Location permission was denied. Please allow location access in your device settings to pinpoint delivery destinations."
        );
      }
      if (lower.includes("disabled") || lower.includes("services are not enabled") || lower.includes("provider")) {
        throw new GeolocationFailure(
          "Device location services (GPS) are turned off. Please turn on location services in your device settings and try again."
        );
      }
      throw new GeolocationFailure(message);
    });
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    // Some browsers never invoke either callback (e.g. a dismissed prompt);
    // a hard backstop keeps the UI from spinning forever.
    const backstop = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new GeolocationFailure("Getting your location timed out. Please try again."));
    }, (options.timeout ?? 15000) + 5000);

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (settled) return;
          settled = true;
          clearTimeout(backstop);
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: Number.isFinite(position.coords.accuracy) && position.coords.accuracy >= 0
              ? position.coords.accuracy
              : null,
            capturedAt: Number.isFinite(position.timestamp)
              ? new Date(position.timestamp).toISOString()
              : null,
          });
        },
        (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(backstop);
          reject(new GeolocationFailure(messageForError(error)));
        },
        options
      );
    } catch {
      settled = true;
      clearTimeout(backstop);
      reject(new GeolocationFailure("Location could not be requested in this browser."));
    }
  });
}

export function geolocationErrorMessage(err: unknown, fallback = "Could not get your location.") {
  return err instanceof GeolocationFailure ? err.message : fallback;
}

