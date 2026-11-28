import type { OrderStatus } from "@/types/order";

type Coord = { latitude?: unknown; longitude?: unknown } | null | undefined;

function toValidPair(point: Coord): [number, number] | null {
  if (!point || point.latitude == null || point.longitude == null) return null;
  if (point.latitude === "" || point.longitude === "") return null;
  const lat = Number(point.latitude);
  const lng = Number(point.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}

/**
 * Google Maps Directions URL from the supplier's saved location (origin) to
 * the customer's delivery location (destination), using each order's real
 * coordinates. If the supplier has no valid saved location, the origin is
 * omitted and Google Maps starts from the device's current position.
 * Returns null if the destination itself is not a valid coordinate.
 */
export function buildDirectionsUrl(origin: Coord, destination: Coord): string | null {
  const dest = toValidPair(destination);
  if (!dest) return null;
  const params = new URLSearchParams({ api: "1", destination: `${dest[0]},${dest[1]}` });
  const from = toValidPair(origin);
  if (from) params.set("origin", `${from[0]},${from[1]}`);
  params.set("travelmode", "driving");
  return `https://www.google.com/maps/dir/?${params.toString().replace(/%2C/g, ",")}`;
}

/** Navigation is only actionable while the tanker is on its way / on site. */
export const NAVIGABLE_STATUSES: OrderStatus[] = ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"];

export function isNavigationRelevant(status: OrderStatus) {
  return NAVIGABLE_STATUSES.includes(status);
}
