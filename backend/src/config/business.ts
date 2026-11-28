import { OrderStatus } from "@prisma/client";

// Business constants shared across services. Centralised so the matching,
// expiry and completion rules can't silently drift apart.

/** Server-side Haversine match radius. Invalid configuration falls back safely. */
const configuredSearchRadiusKm = Number(process.env.SEARCH_RADIUS_KM ?? 6);
export const SEARCH_RADIUS_KM = Number.isFinite(configuredSearchRadiusKm) && configuredSearchRadiusKm > 0 && configuredSearchRadiusKm <= 100
  ? configuredSearchRadiusKm
  : 6;

/** Daily supplier dispatch window; configure for the actual operating area. */
const configuredTimeZone = process.env.SERVICE_TIME_ZONE || "Asia/Kolkata";
export const SERVICE_TIME_ZONE = (() => {
  try { new Intl.DateTimeFormat("en-GB", { timeZone: configuredTimeZone }); return configuredTimeZone; }
  catch { return "Asia/Kolkata"; }
})();
const configuredOpen = Number(process.env.SERVICE_OPEN_HOUR ?? 6);
const configuredClose = Number(process.env.SERVICE_CLOSE_HOUR ?? 22);
export const SERVICE_OPEN_HOUR = Number.isInteger(configuredOpen) && configuredOpen >= 0 && configuredOpen < 24 ? configuredOpen : 6;
export const SERVICE_CLOSE_HOUR = Number.isInteger(configuredClose) && configuredClose > SERVICE_OPEN_HOUR && configuredClose <= 24 ? configuredClose : 22;
export function isServiceOpen(at = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: SERVICE_TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(at));
  return hour >= SERVICE_OPEN_HOUR && hour < SERVICE_CLOSE_HOUR;
}

export function getLocalServiceParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SERVICE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(
    parts.filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)])
  ) as Record<string, number>;
}

export function getNextOpeningDate(date: Date): Date {
  const local = getLocalServiceParts(date);
  const todayLocalAsUtc = Date.UTC(local.year, local.month - 1, local.day, 0, 0, 0);
  const needsTomorrow = local.hour >= SERVICE_OPEN_HOUR;
  const targetLocalAsUtc =
    todayLocalAsUtc + (needsTomorrow ? 24 : 0) * 60 * 60 * 1000 + SERVICE_OPEN_HOUR * 60 * 60 * 1000;
  const offsetParts = getLocalServiceParts(new Date(targetLocalAsUtc));
  const representedAsUtc = Date.UTC(
    offsetParts.year,
    offsetParts.month - 1,
    offsetParts.day,
    offsetParts.hour,
    offsetParts.minute,
    offsetParts.second
  );
  const offset = representedAsUtc - targetLocalAsUtc;
  return new Date(targetLocalAsUtc - offset);
}

export function adjustForServiceHours(startTimeMs: number): { adjustedTimeMs: number; isNextDay: boolean } {
  const date = new Date(startTimeMs);
  if (isServiceOpen(date)) {
    return { adjustedTimeMs: startTimeMs, isNextDay: false };
  }
  const nextOpen = getNextOpeningDate(date);
  return { adjustedTimeMs: nextOpen.getTime(), isNextDay: true };
}

/** Legacy defaults retained for lookup validation and seeded admin configuration. */
export const BASELINE_CAPACITY_LITERS = 6000;
export const BASELINE_WATER_TYPE_NAME = "Drinking/Potable";

/** Supplier must be within this distance of the delivery address to complete. */
export const COMPLETION_RADIUS_KM = 0.2;

/** Planning assumption for a full tanker cycle; this is not an arrival ETA. */
const configuredCycleMinutes = Number(process.env.TANKER_CYCLE_MINUTES ?? 90);
export const TANKER_CYCLE_MINUTES = Number.isFinite(configuredCycleMinutes) && configuredCycleMinutes > 0
  ? configuredCycleMinutes
  : 90;

/**
 * Orders in these states occupy their tanker. A tanker on such an order is
 * not offered new requests and cannot accept one; it becomes available again
 * automatically once the order reaches COMPLETED / CANCELLED / REJECTED.
 */
export const TANKER_BUSY_ORDER_STATUSES: OrderStatus[] = ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"];

/** How long a supplier has to respond before this request advances in their queue. */
const configuredOfferMinutes = Number(process.env.REQUEST_OFFER_TTL_MINUTES ?? 5);
export const REQUEST_OFFER_TTL_MINUTES = Number.isInteger(configuredOfferMinutes) && configuredOfferMinutes >= 1 && configuredOfferMinutes <= 60
  ? configuredOfferMinutes
  : 5;
