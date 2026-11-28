// Independent Oracle for Capacity Scheduling
// Matches backend logic independently for validation

export const SEARCH_RADIUS_KM = 6;
export const TANKER_CYCLE_MINUTES = 90;

export function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function isValidCoordinate(lat, lng) {
  if (lat == null || lng == null) return false;
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return false;
  return numLat >= -90 && numLat <= 90 && numLng >= -180 && numLng <= 180;
}

export function isWithinRadiusKm(distance, radiusKm = SEARCH_RADIUS_KM) {
  return distance <= radiusKm + 1e-9;
}

export function oracleEstimateCapacitySlots({
  tankers,
  earlierRequests = [],
  latitude,
  longitude,
  quantity,
  now = new Date(),
}) {
  const candidates = tankers.filter(
    (t) =>
      isValidCoordinate(t.latitude, t.longitude) &&
      isValidCoordinate(latitude, longitude) &&
      isWithinRadiusKm(
        distanceKm(Number(t.latitude), Number(t.longitude), Number(latitude), Number(longitude)),
        SEARCH_RADIUS_KM
      )
  );

  if (!candidates.length) {
    return {
      slots: null,
      tankerCount: 0,
      reason: "No approved, active tanker is within the 6 km service radius.",
    };
  }

  const readyAt = new Map();
  for (const tanker of candidates) {
    if (tanker.activeOrderCount > 1) {
      return {
        slots: null,
        tankerCount: candidates.length,
        reason: "An active delivery record is ambiguous; availability cannot be estimated reliably.",
      };
    }
    if (!tanker.activeOrderCount) {
      readyAt.set(tanker.tankerId, now.getTime());
    } else if (
      !tanker.activeStartedAt ||
      tanker.activeStartedAt.getTime() > now.getTime() ||
      now.getTime() - tanker.activeStartedAt.getTime() > TANKER_CYCLE_MINUTES * 60_000
    ) {
      return {
        slots: null,
        tankerCount: candidates.length,
        reason: "A busy tanker's cycle timing is unavailable or overdue; availability is unknown.",
      };
    } else {
      readyAt.set(
        tanker.tankerId,
        tanker.activeStartedAt.getTime() + TANKER_CYCLE_MINUTES * 60_000
      );
    }
  }

  const ordered = [...earlierRequests].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)
  );

  for (const delivery of ordered) {
    const eligible = candidates.filter(
      (t) =>
        (!delivery.tankerId || t.tankerId === delivery.tankerId) &&
        isValidCoordinate(delivery.latitude, delivery.longitude) &&
        isWithinRadiusKm(
          distanceKm(
            Number(delivery.latitude),
            Number(delivery.longitude),
            Number(t.latitude),
            Number(t.longitude)
          ),
          SEARCH_RADIUS_KM
        )
    );
    if (!eligible.length) continue;
    eligible.sort(
      (a, b) =>
        readyAt.get(a.tankerId) - readyAt.get(b.tankerId) ||
        a.tankerId.localeCompare(b.tankerId)
    );
    const selected = eligible[0];
    const start = Math.max(now.getTime(), readyAt.get(selected.tankerId));
    readyAt.set(selected.tankerId, start + TANKER_CYCLE_MINUTES * 60_000);
  }

  const slots = [];
  const tolerance = Math.round(TANKER_CYCLE_MINUTES * 0.25) * 60_000;
  for (let index = 0; index < quantity; index++) {
    const eligible = candidates.filter(
      (t) =>
        isValidCoordinate(latitude, longitude) &&
        isWithinRadiusKm(
          distanceKm(
            Number(latitude),
            Number(longitude),
            Number(t.latitude),
            Number(t.longitude)
          ),
          SEARCH_RADIUS_KM
        )
    );
    eligible.sort(
      (a, b) =>
        readyAt.get(a.tankerId) - readyAt.get(b.tankerId) ||
        a.tankerId.localeCompare(b.tankerId)
    );
    const selected = eligible[0];
    if (!selected) {
      return {
        slots: null,
        tankerCount: candidates.length,
        reason: "No eligible tanker can serve this delivery location.",
      };
    }
    const start = Math.max(now.getTime(), readyAt.get(selected.tankerId));
    slots.push({
      deliveryNumber: index + 1,
      earliest: new Date(Math.max(now.getTime(), start - tolerance)).toISOString(),
      latest: new Date(start + tolerance).toISOString(),
      waitMinutes: Math.max(0, Math.ceil((start - now.getTime()) / 60_000)),
    });
    readyAt.set(selected.tankerId, start + TANKER_CYCLE_MINUTES * 60_000);
  }

  return { slots, tankerCount: candidates.length, reason: null };
}
