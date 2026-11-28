import { estimateCapacitySlots, CapacityTanker, QueuedDelivery } from "../../src/utils/capacitySchedule";

describe("Capacity Schedule & Delivery Window Calculation Suite", () => {
  const baseLat = 28.4595;
  const baseLng = 77.0266;

  it("calculates immediate 90-minute slot when a tanker is free within 6 km", () => {
    const tankers: CapacityTanker[] = [
      {
        tankerId: "tanker-1",
        latitude: baseLat,
        longitude: baseLng,
        activeStartedAt: null,
        activeOrderCount: 0,
      },
    ];

    const now = new Date("2026-11-10T10:00:00.000Z"); // Daytime in IST
    const result = estimateCapacitySlots({
      tankers,
      earlierRequests: [],
      latitude: baseLat + 0.01,
      longitude: baseLng + 0.01,
      quantity: 1,
      now,
    });

    expect(result.slots).not.toBeNull();
    expect(result.slots!.length).toBe(1);
    expect(result.slots![0].waitMinutes).toBe(0);
    expect(result.tankerCount).toBe(1);
  });

  it("calculates estimated window for busy tankers without failing", () => {
    const now = new Date("2026-11-10T10:00:00.000Z");
    const activeStartedAt = new Date(now.getTime() - 30 * 60_000); // 30 mins into 90-min cycle

    const tankers: CapacityTanker[] = [
      {
        tankerId: "tanker-busy-1",
        latitude: baseLat,
        longitude: baseLng,
        activeStartedAt,
        activeOrderCount: 1,
      },
    ];

    const result = estimateCapacitySlots({
      tankers,
      earlierRequests: [],
      latitude: baseLat,
      longitude: baseLng,
      quantity: 1,
      now,
    });

    expect(result.slots).not.toBeNull();
    expect(result.slots!.length).toBe(1);
    // Should be ready in ~60 minutes (90 - 30)
    expect(result.slots![0].waitMinutes).toBe(60);
  });

  it("handles overdue active deliveries gracefully by not treating them as free", () => {
    const now = new Date("2026-11-10T10:00:00.000Z");
    const activeStartedAt = new Date(now.getTime() - 120 * 60_000); // 120 mins ago (overdue)

    const tankers: CapacityTanker[] = [
      {
        tankerId: "tanker-overdue",
        latitude: baseLat,
        longitude: baseLng,
        activeStartedAt,
        activeOrderCount: 1,
      },
    ];

    const result = estimateCapacitySlots({
      tankers,
      earlierRequests: [],
      latitude: baseLat,
      longitude: baseLng,
      quantity: 1,
      now,
    });

    expect(result.slots).toBeNull();
  });

  it("prioritizes earlier queued requests sequentially across tankers", () => {
    const now = new Date("2026-11-10T10:00:00.000Z");
    const tankers: CapacityTanker[] = [
      {
        tankerId: "tanker-q1",
        latitude: baseLat,
        longitude: baseLng,
        activeStartedAt: null,
        activeOrderCount: 0,
      },
    ];

    const earlier: QueuedDelivery[] = [
      {
        id: "req-earlier-1",
        createdAt: new Date(now.getTime() - 10 * 60_000),
        latitude: baseLat,
        longitude: baseLng,
      },
    ];

    const result = estimateCapacitySlots({
      tankers,
      earlierRequests: earlier,
      latitude: baseLat,
      longitude: baseLng,
      quantity: 1,
      now,
    });

    expect(result.slots).not.toBeNull();
    // 1 earlier request takes 1 cycle (90 mins), so 2nd request waits 90 mins
    expect(result.slots![0].waitMinutes).toBe(90);
  });

  it("rolls forward into next operating window when closed hours apply", () => {
    // 23:30 IST is closed (06:00 - 22:00)
    // 18:00 UTC = 23:30 IST
    const closedTime = new Date("2026-11-10T18:00:00.000Z");

    const tankers: CapacityTanker[] = [
      {
        tankerId: "tanker-night",
        latitude: baseLat,
        longitude: baseLng,
        activeStartedAt: null,
        activeOrderCount: 0,
      },
    ];

    const result = estimateCapacitySlots({
      tankers,
      earlierRequests: [],
      latitude: baseLat,
      longitude: baseLng,
      quantity: 1,
      now: closedTime,
    });

    expect(result.slots).not.toBeNull();
    expect(result.slots![0].isNextDay).toBe(true);
    // Morning opening at 06:00 IST = 00:30 UTC next day
    const earliestDate = new Date(result.slots![0].earliest);
    expect(earliestDate.getUTCHours()).toBe(0);
    expect(earliestDate.getUTCMinutes()).toBeGreaterThanOrEqual(7); // 00:30 - 22.5 min tolerance
  });

  it("returns null with clear reason when no active tanker is within 6 km", () => {
    const tankers: CapacityTanker[] = [
      {
        tankerId: "tanker-far",
        latitude: 25.0, // Far outside 6 km
        longitude: 75.0,
        activeStartedAt: null,
        activeOrderCount: 0,
      },
    ];

    const result = estimateCapacitySlots({
      tankers,
      earlierRequests: [],
      latitude: baseLat,
      longitude: baseLng,
      quantity: 1,
      now: new Date(),
    });

    expect(result.slots).toBeNull();
    expect(result.tankerCount).toBe(0);
    expect(result.reason).toContain("6 km service radius");
  });
});
