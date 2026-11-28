jest.mock("../../src/config/prisma", () => ({ prisma: { $queryRaw: jest.fn() } }));

import { prisma } from "../../src/config/prisma";
import { getFleetPerformance, getRevenueAnalytics } from "../../src/repositories/revenue.repository";

const raw = prisma.$queryRaw as jest.Mock;

describe("getRevenueAnalytics", () => {
  beforeEach(() => raw.mockReset());

  it("uses completed paid amounts, UTC daily rows, and lifetime tanker breakdowns", async () => {
    raw.mockResolvedValueOnce([{ revenue: 1850.5, bookings: 2 }])
      .mockResolvedValueOnce([{ day: new Date("2026-10-15T00:00:00Z"), revenue: 900.25, bookings: 1 }])
      .mockResolvedValueOnce([{ tankerId: "t1", tankerName: "Tanker 1", capacityLabel: "10,000 L", waterType: "Drinking/Potable", revenue: 1850.5, bookings: 2 }])
      .mockResolvedValueOnce([{ day: new Date("2026-10-15T00:00:00Z"), tankerId: "t1", tankerName: "Tanker 1", capacityLabel: "10,000 L", waterType: "Drinking/Potable", revenue: 900.25, bookings: 1 }]);

    const result = await getRevenueAnalytics(undefined, new Date("2026-10-15T12:00:00Z"));
    expect(result.lifetime).toEqual({ revenue: 1850.5, bookings: 2 });
    expect(result.today).toMatchObject({ revenue: 900.25, bookings: 1 });
    expect(result.byTanker[0]).toMatchObject({ tankerId: "t1", capacityLabel: "10,000 L", revenue: 1850.5 });
    expect(result.dailyByTanker[0]).toMatchObject({ tankerId: "t1", revenue: 900.25, bookings: 1 });
    expect(result.definition).toContain("not supplier payout or settlement");
    expect(raw.mock.calls[3][0].sql).toContain('t."registrationNumber" AS "tankerName"');
    expect(raw.mock.calls[3][0].sql).toContain('date_trunc');
    expect(raw.mock.calls[3][0].sql).not.toContain("t.name");
  });

  it("binds supplier scope into all aggregates and returns zero revenue for an empty day", async () => {
    raw.mockResolvedValueOnce([{ revenue: 0, bookings: 0 }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const result = await getRevenueAnalytics("supplier-private-id", new Date("2026-10-15T12:00:00Z"));
    expect(result.lifetime).toEqual({ revenue: 0, bookings: 0 });
    expect(result.today.revenue).toBe(0);
    expect(raw.mock.calls).toHaveLength(4);
    for (const [query] of raw.mock.calls) expect(query.values).toContain("supplier-private-id");
  });
});

describe("getFleetPerformance", () => {
  beforeEach(() => raw.mockReset());

  it("keeps payments received this period when that tanker delivered in an earlier period", async () => {
    raw.mockResolvedValueOnce([
      { tankerId: "t-delivery", tankerName: "MP09-DEL", capacityLabel: "6,000 L", waterType: "Potable", deliveries: 2, deliveredValue: 2500 },
    ]).mockResolvedValueOnce([
      { tankerId: "t-paid-later", tankerName: "MP09-PAID", capacityLabel: "10,000 L", waterType: "Potable", paidBookings: 1, received: 1800 },
    ]);

    const result = await getFleetPerformance({ period: "monthly", supplierId: "supplier-1" }, new Date("2026-11-01T12:00:00Z"));

    expect(result.byTanker).toEqual(expect.arrayContaining([
      expect.objectContaining({ tankerId: "t-delivery", deliveries: 2, deliveredValue: 2500, received: 0 }),
      expect.objectContaining({ tankerId: "t-paid-later", deliveries: 0, deliveredValue: 0, paidBookings: 1, received: 1800 }),
    ]));
    expect(result.totals).toEqual({ deliveries: 2, deliveredValue: 2500, paidBookings: 1, received: 1800 });
    expect(raw.mock.calls[1][0].sql).toContain('t."registrationNumber" AS "tankerName"');
    for (const [query] of raw.mock.calls) expect(query.values).toContain("supplier-1");
  });
});
