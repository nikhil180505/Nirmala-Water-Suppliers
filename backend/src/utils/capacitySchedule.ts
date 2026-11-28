import {
  SEARCH_RADIUS_KM,
  TANKER_CYCLE_MINUTES,
  adjustForServiceHours,
  getNextOpeningDate,
  getLocalServiceParts,
  isServiceOpen,
} from "../config/business";
import { distanceKm, isValidCoordinate, isWithinRadiusKm } from "./geo";

export interface CapacityTanker {
  tankerId: string;
  latitude: unknown;
  longitude: unknown;
  activeStartedAt: Date | null;
  activeOrderCount: number;
}

export interface QueuedDelivery {
  id: string;
  createdAt: Date;
  latitude: unknown;
  longitude: unknown;
  /** Direct bookings are pinned to a specific tanker; broadcast requests are not. */
  tankerId?: string;
}

export interface AvailabilitySlot {
  deliveryNumber: number;
  earliest: string;
  latest: string;
  waitMinutes: number;
  isNextDay?: boolean;
}

/**
 * Schedules provisional service opportunities across independent tankers based on actual operational capacity.
 * Uses 90-minute average delivery cycle, accounting for active in-progress work, queue order,
 * delivery-area eligibility (6 km), and service hours (rolling into the next morning opening).
 */
export function estimateCapacitySlots(input: {
  tankers: CapacityTanker[];
  earlierRequests: QueuedDelivery[];
  latitude: unknown;
  longitude: unknown;
  quantity: number;
  now?: Date;
}): { slots: AvailabilitySlot[] | null; tankerCount: number; reason: string | null } {
  const now = input.now ?? new Date();
  const candidates = input.tankers.filter(
    (tanker) =>
      isValidCoordinate(tanker.latitude, tanker.longitude) &&
      isValidCoordinate(input.latitude, input.longitude) &&
      isWithinRadiusKm(
        distanceKm(
          Number(tanker.latitude),
          Number(tanker.longitude),
          Number(input.latitude),
          Number(input.longitude)
        ),
        SEARCH_RADIUS_KM
      )
  );

  const tankers = candidates;
  if (!tankers.length) {
    return {
      slots: null,
      tankerCount: 0,
      reason: "No approved, active tanker is within the 6 km service radius.",
    };
  }

  const cycleMs = TANKER_CYCLE_MINUTES * 60_000;
  const tolerance = Math.round(TANKER_CYCLE_MINUTES * 0.25) * 60_000;

  // Determine initial baseline ready time for tankers:
  // If service is currently closed, dispatch operations start at next morning opening (06:00).
  const isCurrentlyOpen = isServiceOpen(now);
  const baseOperatingTimeMs = isCurrentlyOpen ? now.getTime() : getNextOpeningDate(now).getTime();

  const readyAt = new Map<string, number>();

  for (const tanker of tankers) {
    if (tanker.activeOrderCount === 0) {
      readyAt.set(tanker.tankerId, baseOperatingTimeMs);
    } else {
      // Tanker is currently committed to active deliveries
      let tankerFreeAtMs: number;
      if (tanker.activeStartedAt) {
        const elapsedMs = now.getTime() - tanker.activeStartedAt.getTime();
        if (elapsedMs >= 0 && elapsedMs < cycleMs) {
          tankerFreeAtMs = tanker.activeStartedAt.getTime() + cycleMs;
        } else {
          return {
            slots: null,
            tankerCount: tankers.length,
            reason: "Tanker active delivery is overdue; awaiting driver status update before scheduling further capacity.",
          };
        }
      } else {
        tankerFreeAtMs = now.getTime() + cycleMs;
      }

      // If multiple orders, account for remaining active cycle
      if (tanker.activeOrderCount > 1) {
        tankerFreeAtMs += (tanker.activeOrderCount - 1) * cycleMs;
      }

      const adjusted = adjustForServiceHours(Math.max(baseOperatingTimeMs, tankerFreeAtMs));
      readyAt.set(tanker.tankerId, adjusted.adjustedTimeMs);
    }
  }

  // Account for earlier queued requests
  const ordered = [...input.earlierRequests].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)
  );

  const assign = (delivery: QueuedDelivery) => {
    const eligible = tankers.filter(
      (tanker) =>
        (!delivery.tankerId || tanker.tankerId === delivery.tankerId) &&
        isValidCoordinate(delivery.latitude, delivery.longitude) &&
        isWithinRadiusKm(
          distanceKm(
            Number(delivery.latitude),
            Number(delivery.longitude),
            Number(tanker.latitude),
            Number(tanker.longitude)
          ),
          SEARCH_RADIUS_KM
        )
    );
    if (!eligible.length) return;

    eligible.sort(
      (a, b) => readyAt.get(a.tankerId)! - readyAt.get(b.tankerId)! || a.tankerId.localeCompare(b.tankerId)
    );
    const selected = eligible[0];
    const rawStart = readyAt.get(selected.tankerId)!;
    const start = Math.max(baseOperatingTimeMs, rawStart);
    const nextFree = start + cycleMs;
    readyAt.set(selected.tankerId, nextFree);
  };

  for (const request of ordered) {
    assign(request);
  }

  // Calculate slots for the requested quantity
  const slots: AvailabilitySlot[] = [];

  for (let index = 0; index < input.quantity; index++) {
    const eligible = tankers.filter(
      (tanker) =>
        isValidCoordinate(input.latitude, input.longitude) &&
        isWithinRadiusKm(
          distanceKm(
            Number(input.latitude),
            Number(input.longitude),
            Number(tanker.latitude),
            Number(tanker.longitude)
          ),
          SEARCH_RADIUS_KM
        )
    );
    eligible.sort(
      (a, b) => readyAt.get(a.tankerId)! - readyAt.get(b.tankerId)! || a.tankerId.localeCompare(b.tankerId)
    );
    const selected = eligible[0];
    if (!selected) {
      return {
        slots: null,
        tankerCount: tankers.length,
        reason: "No eligible tanker can serve this delivery location.",
      };
    }

    const rawStart = readyAt.get(selected.tankerId)!;
    const start = Math.max(baseOperatingTimeMs, rawStart);
    const isNextDay = getLocalServiceParts(new Date(start)).day !== getLocalServiceParts(now).day;

    const earliestMs = Math.max(now.getTime(), start - tolerance);
    const latestMs = start + tolerance;

    slots.push({
      deliveryNumber: index + 1,
      earliest: new Date(earliestMs).toISOString(),
      latest: new Date(latestMs).toISOString(),
      waitMinutes: Math.max(0, Math.ceil((start - now.getTime()) / 60_000)),
      isNextDay,
    });

    const nextFree = start + cycleMs;
    readyAt.set(selected.tankerId, nextFree);
  }

  return { slots, tankerCount: tankers.length, reason: null };
}
