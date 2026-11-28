// Shared geo helpers used by request matching and
// delivery completion (~200 m proximity check). Kept dependency-free so the
// same math is used everywhere distances are compared.

export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  // null/undefined/"" must not coerce to 0 and be treated as a real location.
  if (latitude === null || latitude === undefined || latitude === "") return false;
  if (longitude === null || longitude === undefined || longitude === "") return false;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return (
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  );
}

// Great-circle distance in kilometres (Haversine formula).
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Treat sub-micrometre floating-point drift as exactly on the radius edge. */
export function isWithinRadiusKm(distance: number, radiusKm: number): boolean {
  return Number.isFinite(distance) && distance <= radiusKm + 1e-9;
}
