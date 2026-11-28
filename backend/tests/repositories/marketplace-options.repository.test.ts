jest.mock("../../src/config/prisma", () => ({
  prisma: {
    tankerCapacity: { findMany: jest.fn() },
    waterType: { findMany: jest.fn() },
    tankerPricingRule: { findMany: jest.fn() },
    tanker: { findMany: jest.fn() },
  },
}));

import { prisma } from "../../src/config/prisma";
import * as tankerRepo from "../../src/repositories/tanker.repository";

const mockPrisma = prisma as unknown as {
  tankerCapacity: { findMany: jest.Mock };
  waterType: { findMany: jest.Mock };
  tankerPricingRule: { findMany: jest.Mock };
  tanker: { findMany: jest.Mock };
};

describe("customer marketplace options", () => {
  it("shows only capacities backed by an approved active supplier and available tanker", async () => {
    await tankerRepo.findMarketplaceCapacities();
    expect(mockPrisma.tankerCapacity.findMany).toHaveBeenCalledWith({
      where: {
        isActive: true,
        tankers: {
          some: {
            status: "ACTIVE",
            waterType: { isActive: true },
            orders: { none: { status: { in: ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"] } } },
            supplier: {
              verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
              latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
            },
          },
        },
      },
      orderBy: { displayOrder: "asc" },
    });
  });

  it("shows only water types backed by an approved active supplier and available tanker", async () => {
    await tankerRepo.findMarketplaceWaterTypes();
    expect(mockPrisma.waterType.findMany).toHaveBeenCalledWith({
      where: {
        isActive: true,
        tankers: {
          some: {
            status: "ACTIVE",
            capacity: { isActive: true },
            orders: { none: { status: { in: ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"] } } },
            supplier: {
              verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" },
              latitude: { gte: -90, lte: 90 }, longitude: { gte: -180, lte: 180 },
            },
          },
        },
      },
      orderBy: { displayOrder: "asc" },
    });
  });
});

describe("location-scoped customer marketplace options", () => {
  beforeEach(() => jest.clearAllMocks());

  it("keeps priced selectors visible and reports active versus idle nearby tankers separately", async () => {
    mockPrisma.tankerPricingRule.findMany.mockResolvedValue([
      { capacityId: "near-cap", waterTypeId: "near-water" },
      { capacityId: "far-cap", waterTypeId: "far-water" },
    ]);
    mockPrisma.tanker.findMany.mockResolvedValue([
      { capacityId: "near-cap", waterTypeId: "near-water", supplier: { latitude: 0.04, longitude: 0 }, orders: [{ id: "busy" }] },
      { capacityId: "far-cap", waterTypeId: "far-water", supplier: { latitude: 0.07, longitude: 0 }, orders: [] },
    ] as never);
    mockPrisma.tankerCapacity.findMany.mockResolvedValue([{ id: "near-cap" }, { id: "far-cap" }] as never);
    mockPrisma.waterType.findMany.mockResolvedValue([{ id: "near-water" }, { id: "far-water" }] as never);

    const result = await tankerRepo.findNearbyMarketplaceOptions(0, 0);

    expect(result).toEqual({
      capacities: [{ id: "near-cap" }, { id: "far-cap" }],
      waterTypes: [{ id: "near-water" }, { id: "far-water" }],
      pairs: [
        { capacityId: "near-cap", waterTypeId: "near-water", available: false, activeTankerCount: 1, availableTankerCount: 0 },
        { capacityId: "far-cap", waterTypeId: "far-water", available: false, activeTankerCount: 0, availableTankerCount: 0 },
      ],
    });
    expect(mockPrisma.tankerPricingRule.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { isActive: true, capacity: { isActive: true }, waterType: { isActive: true } },
    }));
    expect(mockPrisma.tanker.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: "ACTIVE",
        supplier: expect.objectContaining({ verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" } }),
        OR: [
          { capacityId: "near-cap", waterTypeId: "near-water" },
          { capacityId: "far-cap", waterTypeId: "far-water" },
        ],
      }),
      select: expect.objectContaining({
        orders: { where: { status: { in: ["ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"] } }, select: { id: true } },
      }),
    }));
  });

  it("returns configured selectors with no available pairs when no active price rules exist", async () => {
    mockPrisma.tankerPricingRule.findMany.mockResolvedValue([]);
    mockPrisma.tankerCapacity.findMany.mockResolvedValue([{ id: "cap-1" }] as never);
    mockPrisma.waterType.findMany.mockResolvedValue([{ id: "water-1" }] as never);
    await expect(tankerRepo.findNearbyMarketplaceOptions(0, 0)).resolves.toEqual({ capacities: [{ id: "cap-1" }], waterTypes: [{ id: "water-1" }], pairs: [] });
    expect(mockPrisma.tanker.findMany).not.toHaveBeenCalled();
  });
});
