import { distanceKm, isValidCoordinate } from "../../src/utils/geo";

describe("geo utils", () => {
  it("accepts valid coordinates, including zero", () => {
    expect(isValidCoordinate(22.666202, 75.840567)).toBe(true);
    expect(isValidCoordinate("22.666202", "75.840567")).toBe(true);
    expect(isValidCoordinate(0, 0)).toBe(true);
  });

  it.each([
    [null, 75],
    [22, undefined],
    ["", ""],
    [91, 0],
    [0, 181],
    [Number.NaN, 0],
    ["abc", "75"],
  ])("rejects invalid coordinates (%p, %p)", (lat, lng) => {
    expect(isValidCoordinate(lat, lng)).toBe(false);
  });

  it("computes Haversine distance accurately", () => {
    // Two points ~41 m apart (previously verified test route).
    const d = distanceKm(22.666202, 75.840567, 22.665834, 75.840564);
    expect(d * 1000).toBeGreaterThan(35);
    expect(d * 1000).toBeLessThan(45);
    // One degree of latitude ≈ 111.2 km.
    expect(distanceKm(0, 0, 1, 0)).toBeCloseTo(111.19, 1);
  });
});
