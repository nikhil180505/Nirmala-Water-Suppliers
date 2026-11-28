jest.mock("../../src/config/business", () => ({
  ...jest.requireActual("../../src/config/business"),
  isServiceOpen: jest.fn(() => true),
}));
jest.mock("../../src/config/prisma", () => ({
  prisma: { $transaction: jest.fn(), tankerRequest: { findMany: jest.fn() } },
}));

import { prisma } from "../../src/config/prisma";
import * as requestRepo from "../../src/repositories/tankerRequest.repository";

const mockPrisma = prisma as unknown as {
  $transaction: jest.Mock;
  tankerRequest: { findMany: jest.Mock };
};
const REQUEST_ID = "req-1";
const SUPPLIER_ID = "supplier-1";
const TANKER_ID = "tanker-1";
const USER_ID = "user-1";
const goodRequest = {
  id: REQUEST_ID, capacityId: "cap-1", waterTypeId: "water-1",
  deliveryLatitudeSnapshot: 22.665834, deliveryLongitudeSnapshot: 75.840564,
};
const goodTanker = { id: TANKER_ID, supplierId: SUPPLIER_ID, capacityId: "cap-1", waterTypeId: "water-1", supplier: { userId: USER_ID, latitude: 22.67, longitude: 75.840564 } };
const offers = [{ requestId: REQUEST_ID, supplierId: SUPPLIER_ID, tankerId: TANKER_ID, distanceKm: 0.46 }];
const notifications = [{ userId: USER_ID, title: "New request", message: "Open the dashboard.", type: "TANKER_REQUEST_NEW", dedupeKey: `request:${REQUEST_ID}:tanker:${TANKER_ID}:offer` }];

function setup({ requests = [goodRequest], tankers = [goodTanker] } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
    tankerRequest: { findMany: jest.fn().mockResolvedValue(requests) },
    tanker: { findMany: jest.fn().mockResolvedValue(tankers) },
    tankerRequestOffer: { createMany: jest.fn().mockResolvedValue({ count: offers.length }) },
    tankerRequestSupplierDecision: { findMany: jest.fn().mockResolvedValue([]) },
    notification: { createMany: jest.fn().mockResolvedValue({ count: notifications.length }) },
  };
  mockPrisma.$transaction.mockImplementation(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
  return tx;
}

describe("request dispatch revalidation", () => {
  it("skips requests already offered to this supplier, including legacy rows without decisions", async () => {
    mockPrisma.tankerRequest.findMany.mockResolvedValue([]);

    await requestRepo.findRequestsForSupplierDispatch(
      SUPPLIER_ID,
      [{ capacityId: "cap-1", waterTypeId: "water-1" }],
      22.67,
      75.840564,
    );

    expect(mockPrisma.tankerRequest.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        supplierDecisions: { none: { supplierId: SUPPLIER_ID } },
        offers: { none: { supplierId: SUPPLIER_ID } },
      }),
    }));
  });

  it("persists offers with their in-app notifications after rechecking live eligibility", async () => {
    const tx = setup();
    await requestRepo.createOffersWithNotifications(offers, notifications);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.tankerRequestOffer.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining(offers[0])], skipDuplicates: true });
    expect(tx.notification.createMany).toHaveBeenCalledWith({ data: notifications, skipDuplicates: true });
  });

  it.each([
    ["request was cancelled", [], [goodTanker]],
    ["supplier or tanker became unavailable", [goodRequest], []],
    ["candidate moved outside the radius", [goodRequest], [{ ...goodTanker, supplier: { ...goodTanker.supplier, latitude: 22.73 } }]],
  ])("does not notify or create an offer when %s", async (_reason, requests, tankers) => {
    const tx = setup({ requests, tankers });
    await requestRepo.createOffersWithNotifications(offers, notifications);
    expect(tx.tankerRequestOffer.createMany).not.toHaveBeenCalled();
    expect(tx.notification.createMany).not.toHaveBeenCalled();
  });
});

describe("request offer acceptance transaction budget", () => {
  it("uses an extended timeout for the advisory-lock acceptance transaction", async () => {
    const lockFailure = new Error("stop after capturing transaction options");
    mockPrisma.$transaction.mockImplementationOnce(async (_callback: unknown, options: unknown) => {
      expect(options).toEqual({ maxWait: 5000, timeout: 15000 });
      throw lockFailure;
    });

    await expect(requestRepo.acceptOfferAndCreateOrder("offer-1", USER_ID, "order-1"))
      .rejects.toBe(lockFailure);
  });
});

describe("supplier and tanker acceptance guards", () => {
  it("checks the supplier-wide limit and then the selected tanker", async () => {
    const tx = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ id: SUPPLIER_ID }])
        .mockResolvedValueOnce([{ status: "SEARCHING" }])
        .mockResolvedValueOnce([{ id: TANKER_ID }]),
      tankerRequestOffer: { findUnique: jest.fn().mockResolvedValue({
        id: "offer-1", requestId: REQUEST_ID, supplierId: SUPPLIER_ID, tankerId: TANKER_ID, status: "PENDING", responseExpiresAt: new Date(Date.now() + 60000),
        supplier: { id: SUPPLIER_ID, userId: USER_ID, businessName: "Supplier", verificationStatus: "APPROVED", isAvailable: true, latitude: 22.67, longitude: 75.840564, user: { status: "ACTIVE" } },
        tanker: { id: TANKER_ID, status: "ACTIVE", capacityId: "cap-1", waterTypeId: "water-1", capacity: { isActive: true }, waterType: { isActive: true } },
        request: { id: REQUEST_ID, requestNumber: "REQ-1", status: "SEARCHING", customerId: "customer-1", addressId: "address-1", capacityId: "cap-1", waterTypeId: "water-1", deliveryLatitudeSnapshot: 22.665834, deliveryLongitudeSnapshot: 75.840564 },
      }), update: jest.fn(), updateMany: jest.fn() },
      order: { count: jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1), create: jest.fn() },
      tankerRequestSupplierDecision: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
      tanker: { findUnique: jest.fn().mockResolvedValue({ status: "ACTIVE", capacityId: "cap-1", waterTypeId: "water-1", capacity: { isActive: true }, waterType: { isActive: true } }) },
      tankerRequest: { findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      supplierProfile: { findUnique: jest.fn() },
      notification: { create: jest.fn(), createMany: jest.fn() },
    };
    mockPrisma.$transaction.mockImplementationOnce(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));

    await expect(requestRepo.acceptOfferAndCreateOrder("offer-1", USER_ID, "ORD-TANKER-1")).rejects.toThrow("TANKER_BUSY");
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
    expect(tx.$queryRaw.mock.invocationCallOrder[2]).toBeLessThan(tx.order.count.mock.invocationCallOrder[1]);
    expect((tx.$queryRaw.mock.calls[2][0] as unknown as TemplateStringsArray).join(" ")).toContain("tankers");
    expect(tx.order.count).toHaveBeenNthCalledWith(1, { where: { supplierId: SUPPLIER_ID, status: { in: expect.any(Array) } } });
    expect(tx.order.count).toHaveBeenNthCalledWith(2, { where: { tankerId: TANKER_ID, status: { in: expect.any(Array) } } });
    expect(tx.order.create).not.toHaveBeenCalled();
  });
});

describe("legacy pricing regression on request offer acceptance", () => {
  const goodOfferForAccept = {
    id: "offer-1",
    requestId: REQUEST_ID,
    supplierId: SUPPLIER_ID,
    tankerId: TANKER_ID,
    status: "PENDING",
    supplier: {
      id: SUPPLIER_ID,
      userId: USER_ID,
      businessName: "Aqua Express",
      verificationStatus: "APPROVED",
      isAvailable: true,
      latitude: 22.67,
      longitude: 75.840564,
      user: { status: "ACTIVE" },
    },
    tanker: {
      id: TANKER_ID,
      status: "ACTIVE",
      capacityId: "cap-1",
      waterTypeId: "water-1",
      capacity: { isActive: true },
      waterType: { isActive: true },
    },
    request: {
      id: REQUEST_ID,
      requestNumber: "REQ-1001",
      status: "SEARCHING",
      customerId: "cust-1",
      addressId: "addr-1",
      capacityId: "cap-1",
      waterTypeId: "water-1",
      deliveryLatitudeSnapshot: 22.665834,
      deliveryLongitudeSnapshot: 75.840564,
      deliveryAddressSnapshot: "123 Main St",
      deliveryLandmarkSnapshot: "Near Park",
      deliveryLocationAccuracyMetersSnapshot: 10,
      deliveryLocationCapturedAtSnapshot: new Date("2026-03-01T10:00:00Z"),
      customerNote: "Urgent",
      paymentMethod: "CASH_ON_DELIVERY",
      createdAt: new Date("2026-03-01T10:00:00Z"),
      customer: { userId: "customer-user-1" },
      tankerPriceSnapshot: 1200,
      deliveryChargeSnapshot: 150,
      pricingRuleIdSnapshot: "rule-1",
      pricingCapacityLabelSnapshot: "6000L",
      pricingWaterTypeNameSnapshot: "Drinking Water",
    },
  };

  it.each([
    ["tankerPriceSnapshot", { tankerPriceSnapshot: null }],
    ["deliveryChargeSnapshot", { deliveryChargeSnapshot: null }],
    ["pricingRuleIdSnapshot", { pricingRuleIdSnapshot: null }],
  ])(
    "rejects when %s is missing and does not claim request, create order, update offers, or notify",
    async (_field, pricingOverride) => {
      const offer = {
        ...goodOfferForAccept,
        request: {
          ...goodOfferForAccept.request,
          ...pricingOverride,
        },
      };

      const tx = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ id: SUPPLIER_ID }])
        .mockResolvedValueOnce([{ status: "SEARCHING" }])
        .mockResolvedValueOnce([{ id: TANKER_ID }]),
        tankerRequestOffer: {
          findUnique: jest.fn().mockResolvedValue(offer),
          findMany: jest.fn().mockResolvedValue([]),
          update: jest.fn(),
          updateMany: jest.fn(),
        },
        order: {
          count: jest.fn().mockResolvedValue(0),
          create: jest.fn(),
        },
      tanker: { findUnique: jest.fn().mockResolvedValue({ status: "ACTIVE", capacityId: "cap-1", waterTypeId: "water-1", capacity: { isActive: true }, waterType: { isActive: true } }) },
      tankerRequestSupplierDecision: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
        tankerRequest: {
          findMany: jest.fn().mockResolvedValue([]),
          update: jest.fn(),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        supplierProfile: {
          findUnique: jest.fn().mockResolvedValue({
            latitude: goodOfferForAccept.supplier.latitude,
            longitude: goodOfferForAccept.supplier.longitude,
          }),
        },
        notification: {
          create: jest.fn(),
          createMany: jest.fn(),
        },
      };

      mockPrisma.$transaction.mockImplementation(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));

      await expect(
        requestRepo.acceptOfferAndCreateOrder(offer.id, USER_ID, "ORD-1001")
      ).rejects.toThrow("PRICING_NOT_CONFIGURED");

      expect(tx.tankerRequest.updateMany).not.toHaveBeenCalled();
      expect(tx.tankerRequest.update).not.toHaveBeenCalled();
      expect(tx.order.create).not.toHaveBeenCalled();
      expect(tx.tankerRequestOffer.update).not.toHaveBeenCalled();
      expect(tx.tankerRequestOffer.updateMany).not.toHaveBeenCalled();
      expect(tx.notification.createMany).not.toHaveBeenCalled();
      expect(tx.notification.create).not.toHaveBeenCalled();
    }
  );
});
