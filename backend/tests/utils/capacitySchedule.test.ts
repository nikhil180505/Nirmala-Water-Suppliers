import { estimateCapacitySlots } from "../../src/utils/capacitySchedule";

const now = new Date("2026-10-18T10:00:00.000Z");
const driver = (tankerId: string, activeStartedAt: Date | null = null) => ({
  tankerId, latitude: 22.665834, longitude: 75.840564,
  activeStartedAt, activeOrderCount: activeStartedAt ? 1 : 0,
});

describe("capacity-level provisional delivery schedule", () => {
  it("schedules five deliveries in the first cycle when five drivers are free", () => {
    const result = estimateCapacitySlots({ tankers: Array.from({ length: 5 }, (_, i) => driver(`d${i}`)), earlierRequests: [], latitude: 22.665834, longitude: 75.840564, quantity: 5, now });
    expect(result.tankerCount).toBe(5);
    expect(result.slots?.map((slot) => slot.waitMinutes)).toEqual([0, 0, 0, 0, 0]);
  });

  it("schedules later deliveries in sequential 90-minute cycles when only two drivers are free", () => {
    const result = estimateCapacitySlots({ tankers: [driver("d1"), driver("d2")], earlierRequests: [], latitude: 22.665834, longitude: 75.840564, quantity: 5, now });
    expect(result.slots?.map((slot) => slot.waitMinutes)).toEqual([0, 0, 90, 90, 180]);
  });

  it("keeps the seventh request schedulable behind five active deliveries and six earlier requests", () => {
    const startedAt = new Date(now.getTime() - 30 * 60_000);
    const earlierRequests = Array.from({ length: 6 }, (_, index) => ({
      id: `queued-${index + 1}`,
      createdAt: new Date(now.getTime() - (6 - index) * 60_000),
      latitude: 22.665834,
      longitude: 75.840564,
    }));
    const result = estimateCapacitySlots({
      tankers: Array.from({ length: 5 }, (_, index) => driver(`active-${index + 1}`, startedAt)),
      earlierRequests,
      latitude: 22.665834,
      longitude: 75.840564,
      quantity: 1,
      now,
    });

    expect(result.tankerCount).toBe(5);
    expect(result.slots?.[0].waitMinutes).toBe(150);
  });

  it("uses different recorded active start times and earlier requests while keeping tankers under one supplier distinct", () => {
    const result = estimateCapacitySlots({
      tankers: [driver("busy-1", new Date(now.getTime() - 30 * 60_000)), driver("busy-2", new Date(now.getTime() - 60 * 60_000))],
      earlierRequests: [{ id: "earlier", createdAt: new Date(now.getTime() - 60_000), latitude: 22.665834, longitude: 75.840564 }],
      latitude: 22.665834, longitude: 75.840564, quantity: 1, now,
    });
    expect(result.tankerCount).toBe(2);
    expect(result.slots?.[0].waitMinutes).toBe(60);
  });

  it("counts multiple tankers independently even when their supplier is shared", () => {
    const result = estimateCapacitySlots({ tankers: [driver("t1"), driver("t2"), driver("t3")], earlierRequests: [], latitude: 22.665834, longitude: 75.840564, quantity: 3, now });
    expect(result.tankerCount).toBe(3);
    expect(result.slots?.map((slot) => slot.waitMinutes)).toEqual([0, 0, 0]);
  });

  it("places a seventh assigned request after six earlier pending bookings for the same tanker", () => {
    const earlierRequests = Array.from({ length: 6 }, (_, index) => ({
      id: `pending-${index + 1}`,
      tankerId: "only-tanker",
      createdAt: new Date(now.getTime() - (6 - index) * 60_000),
      latitude: 22.665834,
      longitude: 75.840564,
    }));
    const result = estimateCapacitySlots({
      tankers: [driver("only-tanker")],
      earlierRequests,
      latitude: 22.665834,
      longitude: 75.840564,
      quantity: 1,
      now,
    });

    expect(result.slots?.[0].waitMinutes).toBe(540);
  });

  it("returns unknown when no eligible driver is in the service radius", () => {
    const result = estimateCapacitySlots({ tankers: [driver("far")], earlierRequests: [], latitude: 23.5, longitude: 75.840564, quantity: 1, now });
    expect(result.slots).toBeNull();
    expect(result.reason).toMatch(/6 km/);
  });

  it("returns unknown rather than treating an overdue active delivery as free", () => {
    const result = estimateCapacitySlots({ tankers: [driver("overdue", new Date(now.getTime() - 91 * 60_000))], earlierRequests: [], latitude: 22.665834, longitude: 75.840564, quantity: 1, now });
    expect(result.slots).toBeNull();
  });
});
