import { estimateCapacitySlots } from "../../src/utils/capacitySchedule";

describe("delivery window estimates across a customer and supplier cohort", () => {
  it("schedules six customers across three independent suppliers without double-counting fleet capacity", () => {
    const now = new Date("2026-11-01T06:00:00.000Z");
    const latitude = 22.665834;
    const longitude = 75.840564;
    const suppliers = ["supplier-1", "supplier-2", "supplier-3"];
    const tankers = suppliers.map((supplierId) => ({
      tankerId: `tanker-${supplierId}`,
      supplierId,
      latitude,
      longitude,
      activeStartedAt: null,
      activeOrderCount: 0,
    }));
    const customers = Array.from({ length: 6 }, (_, index) => ({
      id: `request-customer-${index + 1}`,
      createdAt: new Date(now.getTime() + index * 60_000),
      latitude,
      longitude,
    }));

    const estimatedWaits = customers.map((customer, index) => {
      const estimate = estimateCapacitySlots({
        tankers,
        earlierRequests: customers.slice(0, index),
        latitude: customer.latitude,
        longitude: customer.longitude,
        quantity: 1,
        now,
      });
      expect(estimate.tankerCount).toBe(3);
      expect(estimate.slots).toHaveLength(1);
      return estimate.slots![0].waitMinutes;
    });

    // Three suppliers can each serve one request in the first planning cycle;
    // customers four through six wait for the next 90-minute cycle.
    expect(estimatedWaits).toEqual([0, 0, 0, 90, 90, 90]);
  });
});
