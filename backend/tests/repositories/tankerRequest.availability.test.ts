const mockPrisma = {
  tanker: { findMany: jest.fn() },
  tankerRequest: { findMany: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({ prisma: mockPrisma }));

import * as requestRepo from "../../src/repositories/tankerRequest.repository";

describe("capacity availability fleet query", () => {
  beforeEach(() => jest.clearAllMocks());

  it("includes busy active tankers for estimates but filters out inactive and unapproved fleet", async () => {
    mockPrisma.tanker.findMany.mockResolvedValue([]);
    await requestRepo.findAvailabilityFleet("capacity-1", "water-1");
    const query = mockPrisma.tanker.findMany.mock.calls[0][0];
    expect(query.where).toEqual(expect.objectContaining({
      capacityId: "capacity-1", waterTypeId: "water-1", status: "ACTIVE",
      capacity: { isActive: true }, waterType: { isActive: true },
      supplier: expect.objectContaining({ verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" } }),
    }));
    expect(query.where).not.toHaveProperty("orders");
    expect(query.select.orders.where.status.in).toContain("DELIVERING");
    expect(query.select.orders.where.status.in).toContain("PENDING");
    expect(query.select.orders.select).toEqual(expect.objectContaining({ status: true, deliveryLatitudeSnapshot: true, deliveryLongitudeSnapshot: true }));
  });

  it("offers pending requests to each operational idle tanker independently", async () => {
    mockPrisma.tanker.findMany.mockResolvedValue([]);
    await requestRepo.findEligibleTankers("capacity-1", "water-1");
    const query = mockPrisma.tanker.findMany.mock.calls[0][0];
    expect(query.where.orders).toEqual({ none: { status: { in: expect.arrayContaining(["ACCEPTED", "DELIVERING"]) } } });
  });
});
