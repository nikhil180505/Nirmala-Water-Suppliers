const mockPrisma = {
  tankerPricingRule: { findMany: jest.fn() },
  tanker: { findMany: jest.fn(), count: jest.fn() },
  $transaction: jest.fn(),
};

jest.mock("../../src/config/prisma", () => ({ prisma: mockPrisma }));

import { listTankers } from "../../src/repositories/tanker.repository";

describe("public marketplace pricing failures", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("fails closed instead of listing tankers when active pricing cannot be checked", async () => {
    mockPrisma.tankerPricingRule.findMany.mockRejectedValue(new Error("temporary database error"));
    await expect(listTankers({ status: "ACTIVE", skip: 0, take: 20, requireActivePricing: true }))
      .rejects.toThrow("temporary database error");
    expect(mockPrisma.tanker.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});
