import { AppError } from "../../src/utils/AppError";

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    tankerCapacity: { findFirst: jest.fn() },
    waterType: { findFirst: jest.fn() },
    supplierProfile: { findUnique: jest.fn() },
    notification: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
  },
}));
jest.mock("../../src/repositories/tankerRequest.repository");
jest.mock("../../src/repositories/customer.repository");
jest.mock("../../src/repositories/address.repository");
jest.mock("../../src/repositories/order.repository");
jest.mock("../../src/services/tankerPricing.service");

import * as service from "../../src/services/tankerRequest.service";
import * as requestRepo from "../../src/repositories/tankerRequest.repository";
import * as customerRepo from "../../src/repositories/customer.repository";
import * as addressRepo from "../../src/repositories/address.repository";
import * as pricingService from "../../src/services/tankerPricing.service";
import { SEARCH_RADIUS_KM } from "../../src/config/business";
import * as business from "../../src/config/business";

const mockRequestRepo = requestRepo as jest.Mocked<typeof requestRepo>;
const mockCustomerRepo = customerRepo as jest.Mocked<typeof customerRepo>;
const mockAddressRepo = addressRepo as jest.Mocked<typeof addressRepo>;
const mockPricingService = pricingService as jest.Mocked<typeof pricingService>;

// Test data only: a delivery point and suppliers at known distances.
const ADDRESS = {
  id: "addr-1", customerId: "cust-1", formattedAddress: "12 Test Road, Indore",
  latitude: "22.665834", longitude: "75.840564", locationAccuracyMeters: "8.5",
  locationCapturedAt: new Date("2026-10-15T08:00:00.000Z"),
};
function tanker(id: string, supplierId: string, lat: unknown, lng: unknown) {
  return { id, supplierId, supplier: { id: supplierId, userId: `user-${supplierId}`, latitude: lat, longitude: lng } };
}
const INPUT = {
  capacityId: "11111111-1111-1111-1111-111111111111",
  waterTypeId: "22222222-2222-2222-2222-222222222222",
  addressId: "addr-1",
};

async function expectStatus(promise: Promise<unknown>, statusCode: number) {
  const err = await promise.then(
    () => null,
    (e) => e
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).statusCode).toBe(statusCode);
}

describe("selectOffers — supplier eligibility by location", () => {
  it("includes suppliers inside and at the configured radius and excludes those outside", () => {
    const latitudeAtKm = (km: number) =>
      Number(ADDRESS.latitude) + (km * 180) / (Math.PI * 6371);
    const offers = service.selectOffers(ADDRESS, [
      tanker("t-near", "s-near", latitudeAtKm(5.99), ADDRESS.longitude),
      tanker("t-boundary", "s-boundary", latitudeAtKm(SEARCH_RADIUS_KM), ADDRESS.longitude),
      tanker("t-outside", "s-outside", latitudeAtKm(6.01), ADDRESS.longitude),
    ] as never);
    expect(SEARCH_RADIUS_KM).toBe(6);
    expect(offers.map((o) => o.supplierId)).toEqual(["s-near", "s-boundary"]);
    expect(offers[0].distanceKm).toBeLessThan(6);
  });

  it("excludes suppliers with missing or invalid coordinates", () => {
    const offers = service.selectOffers(ADDRESS, [
      tanker("t1", "s1", null, null),
      tanker("t2", "s2", "999", "75.84"),
      tanker("t3", "s3", "abc", "75.84"),
    ] as never);
    expect(offers).toEqual([]);
  });

  it("creates independent offers for multiple tankers under one supplier", () => {
    const offers = service.selectOffers(ADDRESS, [
      tanker("t1", "s1", "22.666", "75.8405"),
      tanker("t2", "s1", "22.666", "75.8405"),
    ] as never);
    expect(offers).toHaveLength(2);
    expect(offers.map((offer) => offer.tankerId)).toEqual(["t1", "t2"]);
  });

  it("offers the two idle tankers of a supplier while leaving its busy tanker out", () => {
    const tankers = [
      tanker("busy-tanker", "shared-supplier", "22.666", "75.8405"),
      tanker("available-tanker-1", "shared-supplier", "22.666", "75.8405"),
      tanker("available-tanker-2", "shared-supplier", "22.666", "75.8405"),
    ];
    // The repository's tanker-level idle filter excludes only the busy child;
    // the supplier account remains eligible for its other independent units.
    const offers = service.selectOffers(ADDRESS, tankers.slice(1) as never);
    expect(offers.map((offer) => offer.tankerId)).toEqual(["available-tanker-1", "available-tanker-2"]);
  });

  it("returns no offers when the delivery address itself has invalid coordinates", () => {
    const offers = service.selectOffers({ latitude: null, longitude: null }, [
      tanker("t1", "s1", "22.666", "75.8405"),
    ] as never);
    expect(offers).toEqual([]);
  });
});

describe("createRequest", () => {
  beforeEach(() => {
    jest.spyOn(business, "isServiceOpen").mockReturnValue(true);
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue({ id: "cust-1" } as never);
    mockAddressRepo.findAddressById.mockResolvedValue(ADDRESS as never);
    mockRequestRepo.findSelectableCapacity.mockResolvedValue({ id: INPUT.capacityId, label: "6000 L", liters: 6000 } as never);
    mockRequestRepo.findSelectableWaterType.mockResolvedValue({ id: INPUT.waterTypeId, name: "Drinking/Potable" } as never);
    mockRequestRepo.findEligibleTankers.mockResolvedValue([] as never);
    mockRequestRepo.findAvailabilityFleet.mockResolvedValue([
      { id: "tanker-1", orders: [], supplier: { id: "supplier-1", userId: "user-supplier-1", latitude: ADDRESS.latitude, longitude: ADDRESS.longitude } },
    ] as never);
    mockRequestRepo.findQueuedRequestsForCapacity.mockResolvedValue([] as never);
    mockRequestRepo.findBookingGroupByKey.mockResolvedValue(null as never);
    mockRequestRepo.findActiveDuplicate.mockResolvedValue(null);
    mockRequestRepo.createBookingGroup.mockResolvedValue({ id: "group-1", customerId: "cust-1", requests: [{ id: "req-1", groupSequence: 1 }] } as never);
    mockRequestRepo.findRequestById.mockResolvedValue({ id: "req-1" } as never);
    mockPricingService.getQuoteForPair.mockResolvedValue({
      pricingRuleId: "rule-1", capacityId: INPUT.capacityId, capacityLabel: "6000 L",
      waterTypeId: INPUT.waterTypeId, waterTypeName: "Drinking/Potable", tankerPrice: 1250,
      deliveryCharge: 50, totalAmount: 1300,
    });
  });

  it("rejects another customer's address (404) without creating anything", async () => {
    mockAddressRepo.findAddressById.mockResolvedValue({ ...ADDRESS, customerId: "someone-else" } as never);
    await expectStatus(service.createRequest("user-1", INPUT), 404);
    expect(mockRequestRepo.createBookingGroup).not.toHaveBeenCalled();
  });

  it("rejects a capacity that has no approved active tanker", async () => {
    mockRequestRepo.findSelectableCapacity.mockResolvedValue(null);
    await expectStatus(service.createRequest("user-1", INPUT), 400);
    expect(mockRequestRepo.createBookingGroup).not.toHaveBeenCalled();
  });

  it("rejects a water type that has no approved active tanker", async () => {
    mockRequestRepo.findSelectableWaterType.mockResolvedValue(null);
    await expectStatus(service.createRequest("user-1", INPUT), 400);
    expect(mockRequestRepo.createBookingGroup).not.toHaveBeenCalled();
  });

  it("accepts a priced request when no active tanker is currently serving the area", async () => {
    mockRequestRepo.findAvailabilityFleet.mockResolvedValue([] as never);
    mockRequestRepo.findEligibleTankers.mockResolvedValue([] as never);

    const preview = await service.estimateRequestAvailability("user-1", { ...INPUT, quantity: 1 });
    expect(preview.availability.known).toBe(false);
    await service.createRequest("user-1", { ...INPUT, confirmedAvailability: true });

    expect(mockRequestRepo.createBookingGroup).toHaveBeenCalled();
  });

  it("includes earlier direct bookings assigned to a tanker in the delivery window", async () => {
    mockRequestRepo.findAvailabilityFleet.mockResolvedValue([{
      id: "tanker-1",
      orders: [{
        id: "pending-direct-order", requestId: null, status: "PENDING",
        createdAt: new Date(Date.now() - 5 * 60_000),
        deliveryLatitudeSnapshot: Number(ADDRESS.latitude),
        deliveryLongitudeSnapshot: Number(ADDRESS.longitude),
        statusHistory: [],
      }],
      supplier: { id: "supplier-1", userId: "user-supplier-1", latitude: ADDRESS.latitude, longitude: ADDRESS.longitude },
    }] as never);

    const preview = await service.estimateRequestAvailability("user-1", { ...INPUT, quantity: 1 });

    expect(preview.availability.slots?.[0].waitMinutes).toBe(90);
  });

  it("includes an accepted tanker request while its generated order is still PENDING", async () => {
    mockRequestRepo.findAvailabilityFleet.mockResolvedValue([{
      id: "tanker-1",
      orders: [{
        id: "pending-accepted-request-order", requestId: "accepted-request-1", status: "PENDING",
        createdAt: new Date(Date.now() - 5 * 60_000),
        deliveryLatitudeSnapshot: Number(ADDRESS.latitude),
        deliveryLongitudeSnapshot: Number(ADDRESS.longitude),
        statusHistory: [],
      }],
      supplier: { id: "supplier-1", userId: "user-supplier-1", latitude: ADDRESS.latitude, longitude: ADDRESS.longitude },
    }] as never);

    const preview = await service.estimateRequestAvailability("user-1", { ...INPUT, quantity: 1 });

    expect(preview.availability.slots?.[0].waitMinutes).toBe(90);
  });

  it("stores an immutable request destination with the customer-confirmed coordinate order", async () => {
    await service.createRequest("user-1", INPUT);

    expect(mockRequestRepo.createBookingGroup).toHaveBeenCalledWith(expect.objectContaining({
      children: [expect.objectContaining({
        deliveryAddressSnapshot: ADDRESS.formattedAddress,
        deliveryLatitudeSnapshot: 22.665834,
        deliveryLongitudeSnapshot: 75.840564,
        deliveryLocationAccuracyMetersSnapshot: 8.5,
        deliveryLocationCapturedAtSnapshot: ADDRESS.locationCapturedAt,
        tankerPriceSnapshot: 1250,
        deliveryChargeSnapshot: 50,
        pricingRuleIdSnapshot: "rule-1",
        pricingCapacityLabelSnapshot: "6000 L",
        pricingWaterTypeNameSnapshot: "Drinking/Potable",
      })],
      totalAmount: 1300,
    }));
  });

  it("returns the existing booking group for a retried idempotency key", async () => {
    const existing = { id: "existing-group", customerId: "cust-1", requests: [{ id: "existing-child" }] };
    mockRequestRepo.findBookingGroupByKey.mockResolvedValue(existing as never);
    const result = await service.createRequest("user-1", { ...INPUT, idempotencyKey: "booking-key" });
    expect(result).toEqual(existing);
    expect(mockRequestRepo.createBookingGroup).not.toHaveBeenCalled();
  });

  it("keeps a new request queued until the supplier queue exposes it, storing the chosen payment method", async () => {
    mockRequestRepo.findEligibleTankers.mockResolvedValue([tanker("t1", "s1", "22.666", "75.8405")] as never);
    await service.createRequest("user-1", { ...INPUT, paymentMethod: "ONLINE" });
    expect(mockRequestRepo.createBookingGroup).toHaveBeenCalledWith(expect.objectContaining({ children: [expect.objectContaining({ paymentMethod: "ONLINE", status: "SEARCHING" })] }));
    expect(mockRequestRepo.createOffersWithNotifications).not.toHaveBeenCalled();
    expect(mockRequestRepo.expireImmediately).not.toHaveBeenCalled();
  });

  it("keeps a request queued when no supplier is eligible", async () => {
    mockRequestRepo.findEligibleTankers.mockResolvedValue([] as never);
    await service.createRequest("user-1", INPUT);
    expect(mockRequestRepo.expireImmediately).not.toHaveBeenCalled();
    expect(mockRequestRepo.createOffersWithNotifications).not.toHaveBeenCalled();
  });

  it("creates five separately priced child requests in one idempotent group", async () => {
    const requests = Array.from({ length: 5 }, (_, i) => ({ id: `req-${i + 1}`, groupSequence: i + 1 }));
    mockRequestRepo.createBookingGroup.mockResolvedValue({ id: "group-5", customerId: "cust-1", quantity: 5, totalAmount: 6500, requests } as never);
    const result = await service.createRequest("user-1", { ...INPUT, quantity: 5, idempotencyKey: "bulk-key", confirmedAvailability: true });
    expect(result.requests).toHaveLength(5);
    expect(mockRequestRepo.createBookingGroup).toHaveBeenCalledWith(expect.objectContaining({ quantity: 5, totalAmount: 6500, children: expect.arrayContaining([expect.objectContaining({ tankerPriceSnapshot: 1250, deliveryChargeSnapshot: 50 })]) }));
  });

  it("requires explicit confirmation when only part of the bulk can start in the first cycle", async () => {
    mockRequestRepo.findAvailabilityFleet.mockResolvedValue([
      { id: "t1", orders: [], supplier: { id: "s1", userId: "u1", latitude: ADDRESS.latitude, longitude: ADDRESS.longitude } },
      { id: "t2", orders: [], supplier: { id: "s2", userId: "u2", latitude: ADDRESS.latitude, longitude: ADDRESS.longitude } },
    ] as never);
    const preview = await service.estimateRequestAvailability("user-1", { ...INPUT, quantity: 5 });
    expect(preview.availability.firstCycleQuantity).toBe(2);
    await expectStatus(service.createRequest("user-1", { ...INPUT, quantity: 5, availabilityRevision: preview.availabilityRevision }), 400);
    expect(mockRequestRepo.createBookingGroup).not.toHaveBeenCalled();
  });

  it("creates only after a current estimate is reconfirmed", async () => {
    const input = { ...INPUT, quantity: 5 };
    const preview = await service.estimateRequestAvailability("user-1", input);
    await service.createRequest("user-1", { ...input, idempotencyKey: "confirmed-key", availabilityRevision: preview.availabilityRevision, confirmedAvailability: true });
    expect(mockRequestRepo.createBookingGroup).toHaveBeenCalled();
  });
});

describe("getIncomingOffers supplier FIFO", () => {
  it("dispatches and returns only the oldest nearby eligible request", async () => {
    const { prisma } = jest.requireMock("../../src/config/prisma") as { prisma: { supplierProfile: { findUnique: jest.Mock } } };
    prisma.supplierProfile.findUnique.mockResolvedValue({
      id: "supplier-1", verificationStatus: "APPROVED", isAvailable: true,
      latitude: 22.666, longitude: 75.8405, user: { status: "ACTIVE" },
    });
    const fleet = [
      { id: "tanker-1", supplierId: "supplier-1", capacityId: "cap-1", waterTypeId: "water-1", supplier: { id: "supplier-1", userId: "user-supplier-1", latitude: 22.666, longitude: 75.8405 } },
    ];
    const request = (id: string, createdAt: string) => ({
      id, createdAt: new Date(createdAt), capacityId: "cap-1", waterTypeId: "water-1",
      deliveryLatitudeSnapshot: 22.665834, deliveryLongitudeSnapshot: 75.840564,
      capacity: { label: "6000 L" }, waterType: { name: "Drinking water" },
    });
    mockRequestRepo.findEligibleTankersForSupplier.mockResolvedValue(fleet as never);
    mockRequestRepo.findRequestsForSupplierDispatch.mockResolvedValue([
      request("oldest", "2026-10-19T10:00:00Z"), request("later", "2026-10-19T10:01:00Z"),
    ] as never);
    const offer = (requestId: string) => ({
      requestId, supplierId: "supplier-1", tankerId: "tanker-1", responseExpiresAt: new Date(Date.now() + 60_000),
      distanceKm: 0.1, request: { id: requestId, createdAt: requestId === "oldest" ? new Date("2026-10-19T10:00:00Z") : new Date("2026-10-19T10:01:00Z") },
    });
    mockRequestRepo.findIncomingOffers
      .mockResolvedValueOnce([] as never)
      .mockResolvedValue([offer("oldest"), offer("later")] as never);
    mockRequestRepo.findSupplierRequestDecisions.mockResolvedValue([] as never);

    const result = await service.getIncomingOffers("user-supplier-1");

    expect(mockRequestRepo.createOffersWithNotifications).toHaveBeenCalledWith(
      [expect.objectContaining({ requestId: "oldest", tankerId: "tanker-1" })], expect.any(Array),
    );
    expect(result).toHaveLength(1);
    expect(result[0].requestId).toBe("oldest");
  });

  it("serves a live offer without running expiry or dispatch writes again on every poll", async () => {
    const { prisma } = jest.requireMock("../../src/config/prisma") as { prisma: { supplierProfile: { findUnique: jest.Mock } } };
    prisma.supplierProfile.findUnique.mockResolvedValue({
      id: "supplier-1", verificationStatus: "APPROVED", isAvailable: true,
      latitude: 22.666, longitude: 75.8405, user: { status: "ACTIVE" },
    });
    const liveOffer = {
      id: "offer-1", requestId: "request-1", supplierId: "supplier-1", tankerId: "tanker-1",
      responseExpiresAt: new Date(Date.now() + 60_000),
      request: { id: "request-1", createdAt: new Date() },
    };
    mockRequestRepo.findIncomingOffers.mockResolvedValue([liveOffer] as never);

    const result = await service.getIncomingOffers("user-supplier-1");

    expect(result).toEqual([liveOffer]);
    expect(mockRequestRepo.expireSupplierOffers).not.toHaveBeenCalled();
    expect(mockRequestRepo.findEligibleTankersForSupplier).not.toHaveBeenCalled();
  });
});

describe("acceptOffer / rejectOffer error mapping", () => {
  it.each([
    ["OFFER_NOT_FOUND", 404],
    ["OFFER_NOT_OWNED", 404],
    ["OFFER_NOT_PENDING", 409],
    ["REQUEST_NOT_SEARCHING", 409],
    ["REQUEST_EXPIRED", 409],
    ["TANKER_NOT_AVAILABLE", 409],
    ["TANKER_BUSY", 409],
  ])("maps %s to %i", async (code, status) => {
    mockRequestRepo.acceptOfferAndCreateOrder.mockRejectedValue(new Error(code));
    await expectStatus(service.acceptOffer("user-sup", "offer-1"), status);
  });

  it("maps a second reject of the same offer to 409", async () => {
    mockRequestRepo.rejectOffer.mockRejectedValue(new Error("OFFER_NOT_PENDING"));
    await expectStatus(service.rejectOffer("user-sup", "offer-1"), 409);
  });
});

describe("cancelRequest", () => {
  beforeEach(() => {
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue({ id: "cust-1" } as never);
  });

  it("cancels a searching request", async () => {
    mockRequestRepo.findRequestById.mockResolvedValue({ id: "req-1", customerId: "cust-1", status: "SEARCHING" } as never);
    mockRequestRepo.cancelRequest.mockResolvedValue(true);
    await service.cancelRequest("user-1", "req-1");
    expect(mockRequestRepo.cancelRequest).toHaveBeenCalledWith("req-1", "cust-1");
  });

  it("refuses once a supplier accepted (409)", async () => {
    mockRequestRepo.findRequestById.mockResolvedValue({ id: "req-1", customerId: "cust-1", status: "ACCEPTED" } as never);
    mockRequestRepo.cancelRequest.mockResolvedValue(false);
    await expectStatus(service.cancelRequest("user-1", "req-1"), 409);
  });

  it("hides another customer's request (404)", async () => {
    mockRequestRepo.findRequestById.mockResolvedValue({ id: "req-1", customerId: "other" } as never);
    await expectStatus(service.cancelRequest("user-1", "req-1"), 404);
    expect(mockRequestRepo.cancelRequest).not.toHaveBeenCalled();
  });
});

describe("booking availability across multiple customers and suppliers", () => {
  it("returns a consistent preview for six queued customers sharing three suppliers", async () => {
    jest.spyOn(business, "isServiceOpen").mockReturnValue(true);
    const customers = Array.from({ length: 6 }, (_, index) => ({
      id: `cohort-customer-${index + 1}`,
      createdAt: new Date(Date.now() - (6 - index) * 60_000),
      latitude: Number(ADDRESS.latitude),
      longitude: Number(ADDRESS.longitude),
    }));
    const fleet = ["supplier-a", "supplier-b", "supplier-c"].map((supplierId) => ({
      id: `tanker-${supplierId}`,
      orders: [],
      supplier: { id: supplierId, userId: `user-${supplierId}`, latitude: ADDRESS.latitude, longitude: ADDRESS.longitude },
    }));

    mockRequestRepo.findSelectableCapacity.mockResolvedValue({ id: INPUT.capacityId, label: "6000 L", liters: 6000 } as never);
    mockRequestRepo.findSelectableWaterType.mockResolvedValue({ id: INPUT.waterTypeId, name: "Drinking/Potable" } as never);
    mockPricingService.getQuoteForPair.mockResolvedValue({
      pricingRuleId: "rule-cohort", capacityId: INPUT.capacityId, capacityLabel: "6000 L",
      waterTypeId: INPUT.waterTypeId, waterTypeName: "Drinking/Potable", tankerPrice: 1250,
      deliveryCharge: 50, totalAmount: 1300,
    });
    mockRequestRepo.findAvailabilityFleet.mockResolvedValue(fleet as never);

    const previews = [];
    for (let index = 0; index < customers.length; index++) {
      const customer = customers[index];
      mockCustomerRepo.findCustomerByUserId.mockResolvedValueOnce({ id: customer.id } as never);
      mockAddressRepo.findAddressById.mockResolvedValueOnce({ ...ADDRESS, customerId: customer.id } as never);
      mockRequestRepo.findQueuedRequestsForCapacity.mockResolvedValueOnce(customers.slice(0, index).map((queued) => ({
        id: queued.id,
        createdAt: queued.createdAt,
        deliveryLatitudeSnapshot: queued.latitude,
        deliveryLongitudeSnapshot: queued.longitude,
      })) as never);
      const preview = await service.estimateRequestAvailability(`user-${customer.id}`, { ...INPUT, quantity: 1 });
      previews.push(preview.availability);
    }

    expect(previews.map((availability) => availability.eligibleTankerCount)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(previews.map((availability) => availability.slots?.[0].waitMinutes)).toEqual([0, 0, 0, 90, 90, 90]);
    expect(previews.every((availability) => availability.provisional && !availability.arrivalEtaAvailable)).toBe(true);
  });
});
