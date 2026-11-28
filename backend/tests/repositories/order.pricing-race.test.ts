const tx = {
  $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
  tanker: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
  },
  tankerPricingRule: { findFirst: jest.fn() },
  order: { count: jest.fn(), create: jest.fn() },
  supplierProfile: { findUnique: jest.fn().mockResolvedValue(null) },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: { $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)) },
}));

import { createOrderWithPayment } from "../../src/repositories/order.repository";
import { prisma } from "../../src/config/prisma";

describe("server-authoritative booking price", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ locked: 1 }]);
    tx.tanker.findFirst.mockResolvedValue({ id: "tanker-1", capacityId: "capacity-1", waterTypeId: "water-1" });
    tx.tanker.findUnique.mockResolvedValue({
      id: "tanker-1",
      status: "ACTIVE",
      capacityId: "capacity-1",
      waterTypeId: "water-1",
      supplier: { verificationStatus: "APPROVED", isAvailable: true, user: { status: "ACTIVE" } },
    });
    tx.tankerPricingRule.findFirst.mockResolvedValue({ tankerPrice: "1750.00", deliveryCharge: "50.00" });
  });

  it("rejects confirmation if the admin price changed after the customer quote", async () => {
    await expect(createOrderWithPayment({
      orderNumber: "ORD-TEST",
      customerId: "customer-1",
      supplierId: "supplier-1",
      tankerId: "tanker-1",
      addressId: "address-1",
      deliveryAddressSnapshot: "Test destination",
      deliveryLatitudeSnapshot: 28.6139,
      deliveryLongitudeSnapshot: 77.209,
      tankerPriceSnapshot: 1500,
      deliveryCharge: 0,
      totalAmount: 1500,
      pricingRuleIdSnapshot: "rule-1",
      pricingCapacityLabelSnapshot: "6,000 L",
      pricingWaterTypeNameSnapshot: "Drinking/Potable",
    }, "customer-user-1")).rejects.toThrow("PRICE_CHANGED");

    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it("persists the complete booking snapshot, including its destination", async () => {
    tx.order.create.mockResolvedValue({ id: "order-1" });
    await createOrderWithPayment({
      orderNumber: "ORD-TEST",
      customerId: "customer-1",
      supplierId: "supplier-1",
      tankerId: "tanker-1",
      addressId: "address-1",
      deliveryAddressSnapshot: "Unit 1, Test Road, Indore",
      deliveryLandmarkSnapshot: "Blue gate",
      deliveryLatitudeSnapshot: 22.665834,
      deliveryLongitudeSnapshot: 75.840564,
      deliveryLocationAccuracyMetersSnapshot: 8.5,
      tankerPriceSnapshot: 1750,
      deliveryCharge: 50,
      totalAmount: 1800,
      pricingRuleIdSnapshot: "rule-1",
      pricingCapacityLabelSnapshot: "6000 L",
      pricingWaterTypeNameSnapshot: "Drinking/Potable",
    }, "customer-user-1");

    expect(tx.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        deliveryAddressSnapshot: "Unit 1, Test Road, Indore",
        deliveryLandmarkSnapshot: "Blue gate",
        deliveryLatitudeSnapshot: 22.665834,
        deliveryLongitudeSnapshot: 75.840564,
        deliveryLocationAccuracyMetersSnapshot: 8.5,
        pricingRuleIdSnapshot: "rule-1",
        pricingCapacityLabelSnapshot: "6000 L",
        pricingWaterTypeNameSnapshot: "Drinking/Potable",
      }),
    }));

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5_000,
      timeout: 15_000,
    });
  });
});

