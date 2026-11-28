import { AppError } from "../../src/utils/AppError";

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    tankerCapacity: { findFirst: jest.fn() },
    waterType: { findFirst: jest.fn() },
    tankerPricingRule: { findUnique: jest.fn() },
  },
}));
jest.mock("../../src/repositories/tankerPricing.repository");

import { prisma } from "../../src/config/prisma";
import * as repository from "../../src/repositories/tankerPricing.repository";
import * as service from "../../src/services/tankerPricing.service";

const db = prisma as unknown as {
  tankerCapacity: { findFirst: jest.Mock };
  waterType: { findFirst: jest.Mock };
  tankerPricingRule: { findUnique: jest.Mock };
};
const repo = repository as jest.Mocked<typeof repository>;

describe("admin tanker pricing", () => {
  beforeEach(() => {
    db.tankerCapacity.findFirst.mockResolvedValue({ id: "capacity-1" });
    db.waterType.findFirst.mockResolvedValue({ id: "water-1" });
    db.tankerPricingRule.findUnique.mockResolvedValue(null);
    repo.createPricingRule.mockResolvedValue({ id: "rule-1" } as never);
    repo.findActivePricingRule.mockResolvedValue({
      id: "rule-1", capacityId: "capacity-1", waterTypeId: "water-1",
      tankerPrice: "1200.00", deliveryCharge: "75.00",
      capacity: { label: "10000 L" }, waterType: { name: "Drinking/Potable" },
    } as never);
  });

  it("creates a tariff only for active lookup rows and records the admin actor", async () => {
    await service.createPricingRule("admin-user", {
      capacityId: "capacity-1", waterTypeId: "water-1", tankerPrice: 1200, deliveryCharge: 75,
    });
    expect(repo.createPricingRule).toHaveBeenCalledWith(expect.objectContaining({
      changedByUserId: "admin-user", tankerPrice: 1200, deliveryCharge: 75,
    }));
  });

  it("rejects zero/negative tank price and fractional paise", async () => {
    for (const tankerPrice of [0, -1, 1.001]) {
      await expect(service.createPricingRule("admin-user", {
        capacityId: "capacity-1", waterTypeId: "water-1", tankerPrice,
      })).rejects.toBeInstanceOf(AppError);
    }
    expect(repo.createPricingRule).not.toHaveBeenCalled();
  });

  it("rejects duplicate pairs instead of creating ambiguous pricing", async () => {
    db.tankerPricingRule.findUnique.mockResolvedValue({ id: "existing" });
    await expect(service.createPricingRule("admin-user", {
      capacityId: "capacity-1", waterTypeId: "water-1", tankerPrice: 1200,
    })).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createPricingRule).not.toHaveBeenCalled();
  });

  it("returns a server calculated quote with its pricing basis", async () => {
    await expect(service.getQuoteForPair("capacity-1", "water-1")).resolves.toEqual({
      pricingRuleId: "rule-1", capacityId: "capacity-1", capacityLabel: "10000 L",
      waterTypeId: "water-1", waterTypeName: "Drinking/Potable", tankerPrice: 1200,
      deliveryCharge: 75, totalAmount: 1275,
    });
  });

  it("blocks booking quotes when no active rule exists", async () => {
    repo.findActivePricingRule.mockResolvedValue(null);
    await expect(service.getQuoteForPair("capacity-1", "water-1")).rejects.toMatchObject({ statusCode: 409 });
  });
});
