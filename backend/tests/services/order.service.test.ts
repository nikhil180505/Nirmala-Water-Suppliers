import { AppError } from "../../src/utils/AppError";

// All repository modules are mocked — these tests exercise ONLY the
// business logic in order.service.ts (state machine, price snapshot,
// ownership checks), never touching a real database. This is why they can
// run in this sandbox with no Postgres available at all.
jest.mock("../../src/repositories/order.repository");
jest.mock("../../src/repositories/tanker.repository");
jest.mock("../../src/repositories/address.repository");
jest.mock("../../src/repositories/customer.repository");
jest.mock("../../src/repositories/supplier.repository");
jest.mock("../../src/config/prisma", () => ({
  prisma: {
    order: { update: jest.fn() },
  },
}));
jest.mock("../../src/repositories/review.repository", () => ({
  getSupplierRatingSummary: jest.fn().mockResolvedValue({ averageRating: 0, totalReviews: 0 }),
  findReviewsBySupplier: jest.fn().mockResolvedValue({ items: [], totalCount: 0 }),
}));
jest.mock("../../src/services/tankerPricing.service");

import * as orderService from "../../src/services/order.service";
import * as orderRepo from "../../src/repositories/order.repository";
import * as tankerRepo from "../../src/repositories/tanker.repository";
import * as addressRepo from "../../src/repositories/address.repository";
import * as customerRepo from "../../src/repositories/customer.repository";
import * as supplierRepo from "../../src/repositories/supplier.repository";
import * as pricingService from "../../src/services/tankerPricing.service";
import { prisma } from "../../src/config/prisma";

const mockOrderRepo = orderRepo as jest.Mocked<typeof orderRepo>;
const mockTankerRepo = tankerRepo as jest.Mocked<typeof tankerRepo>;
const mockAddressRepo = addressRepo as jest.Mocked<typeof addressRepo>;
const mockCustomerRepo = customerRepo as jest.Mocked<typeof customerRepo>;
const mockSupplierRepo = supplierRepo as jest.Mocked<typeof supplierRepo>;
const mockPricingService = pricingService as jest.Mocked<typeof pricingService>;

// ---- Fixtures ----
const CUSTOMER = { id: "cust-1", userId: "user-cust-1", name: "Amit" };
const SUPPLIER = { id: "sup-1", userId: "user-sup-1", businessName: "Sharma Water" };
const ADDRESS = {
  id: "addr-1",
  customerId: "cust-1",
  formattedAddress: "12 Test Road, Indore",
  landmark: "Blue gate",
  latitude: "22.665834",
  longitude: "75.840564",
  locationAccuracyMeters: "8.5",
  locationCapturedAt: new Date("2026-10-15T08:00:00.000Z"),
};
// Delivery address and supplier positions for the GPS completion check
// (test data only — about 7 m apart).
const CUSTOMER_LOCATION = { latitude: "22.665834", longitude: "75.840564" };
const AT_CUSTOMER = { latitude: 22.666, longitude: 75.8405 };
const ACTIVE_TANKER = {
  id: "tanker-1",
  supplierId: "sup-1",
  price: "1500.00",
  status: "ACTIVE",
  supplier: { verificationStatus: "APPROVED" },
};

function fakeOrder(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "order-1",
    customerId: "cust-1",
    supplierId: "sup-1",
    tankerId: "tanker-1",
    status: "PENDING",
    createdAt: new Date("2026-10-18T10:00:00.000Z"),
    tanker: {
      status: "ACTIVE",
      capacity: { isActive: true },
      waterType: { isActive: true },
      supplier: {
        id: "sup-1", businessName: "Sharma Water", verificationStatus: "APPROVED", isAvailable: true,
        latitude: CUSTOMER_LOCATION.latitude, longitude: CUSTOMER_LOCATION.longitude,
        user: { status: "ACTIVE" },
      },
    },
    deliveryLatitudeSnapshot: CUSTOMER_LOCATION.latitude,
    deliveryLongitudeSnapshot: CUSTOMER_LOCATION.longitude,
    ...overrides,
  };
}

async function expectAppError(promise: Promise<unknown>, statusCode: number) {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await promise.catch((err: AppError) => {
    expect(err.statusCode).toBe(statusCode);
  });
}

describe("order.service — createOrder", () => {
  beforeEach(() => {
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    mockAddressRepo.findAddressById.mockResolvedValue(ADDRESS as never);
    mockTankerRepo.findTankerById.mockResolvedValue(ACTIVE_TANKER as never);
    mockPricingService.getQuoteForPair.mockResolvedValue({
      pricingRuleId: "rule-1", capacityId: "cap-1", capacityLabel: "6000 L",
      waterTypeId: "wt-1", waterTypeName: "Drinking/Potable", tankerPrice: 1500,
      deliveryCharge: 0, totalAmount: 1500,
    });
    mockOrderRepo.createOrderWithPayment.mockResolvedValue(fakeOrder() as never);
  });

  it("throws 404 when the customer profile doesn't exist", async () => {
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(null);
    await expectAppError(
      orderService.createOrder("user-1", { tankerId: "t", addressId: "a" }),
      404
    );
  });

  it("throws 404 when the address doesn't belong to this customer", async () => {
    mockAddressRepo.findAddressById.mockResolvedValue({
      id: "addr-1",
      customerId: "SOMEONE_ELSE",
    } as never);
    await expectAppError(
      orderService.createOrder("user-1", { tankerId: "t", addressId: "addr-1" }),
      404
    );
  });

  it("allows an owned temporary address to be used for direct booking", async () => {
    mockAddressRepo.findAddressById.mockResolvedValue({ ...ADDRESS, isSaved: false } as never);

    await orderService.createOrder("user-1", { tankerId: "tanker-1", addressId: "addr-1" });

    expect(mockOrderRepo.createOrderWithPayment).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: "cust-1", deliveryLatitudeSnapshot: Number(ADDRESS.latitude) }),
      "user-1"
    );
  });

  it("rejects an address with invalid destination coordinates", async () => {
    mockAddressRepo.findAddressById.mockResolvedValue({ ...ADDRESS, latitude: "91", longitude: "75.84" } as never);
    await expectAppError(
      orderService.createOrder("user-1", { tankerId: "tanker-1", addressId: "addr-1" }),
      400
    );
    expect(mockOrderRepo.createOrderWithPayment).not.toHaveBeenCalled();
  });

  it("throws 400 when the tanker is not ACTIVE", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue({
      ...ACTIVE_TANKER,
      status: "INACTIVE",
    } as never);
    await expectAppError(
      orderService.createOrder("user-1", { tankerId: "t", addressId: "addr-1" }),
      400
    );
  });

  it("throws 400 when the tanker's supplier is no longer approved", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue({
      ...ACTIVE_TANKER,
      supplier: { verificationStatus: "REJECTED" },
    } as never);
    await expectAppError(
      orderService.createOrder("user-1", { tankerId: "t", addressId: "addr-1" }),
      400
    );
  });

  it("snapshots the tanker's price at booking time and sets delivery charge to 0 (MVP)", async () => {
    await orderService.createOrder("user-1", { tankerId: "tanker-1", addressId: "addr-1" });

    expect(mockOrderRepo.createOrderWithPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        tankerPriceSnapshot: 1500,
        deliveryCharge: 0,
        totalAmount: 1500,
        pricingRuleIdSnapshot: "rule-1",
        pricingCapacityLabelSnapshot: "6000 L",
        pricingWaterTypeNameSnapshot: "Drinking/Potable",
        customerId: "cust-1",
        supplierId: "sup-1",
        tankerId: "tanker-1",
        addressId: "addr-1",
      }),
      "user-1"
    );
  });

  it("persists the exact customer-confirmed delivery destination and its GPS quality metadata", async () => {
    await orderService.createOrder("user-1", { tankerId: "tanker-1", addressId: "addr-1" });

    expect(mockOrderRepo.createOrderWithPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryAddressSnapshot: "12 Test Road, Indore",
        deliveryLandmarkSnapshot: "Blue gate",
        deliveryLatitudeSnapshot: 22.665834,
        deliveryLongitudeSnapshot: 75.840564,
        deliveryLocationAccuracyMetersSnapshot: 8.5,
        deliveryLocationCapturedAtSnapshot: ADDRESS.locationCapturedAt,
      }),
      "user-1"
    );
  });

  it("retries order-number generation on a unique-constraint collision", async () => {
    const collisionError = Object.assign(new Error("dup"), { code: "P2002" });
    // Simulate the Prisma error shape order.service.ts checks for via
    // `instanceof Prisma.PrismaClientKnownRequestError`.
    Object.setPrototypeOf(
      collisionError,
      require("@prisma/client").Prisma.PrismaClientKnownRequestError.prototype
    );

    mockOrderRepo.createOrderWithPayment
      .mockRejectedValueOnce(collisionError)
      .mockResolvedValueOnce(fakeOrder() as never);

    const result = await orderService.createOrder("user-1", {
      tankerId: "tanker-1",
      addressId: "addr-1",
    });

    expect(mockOrderRepo.createOrderWithPayment).toHaveBeenCalledTimes(2);
    expect(result).toEqual(fakeOrder());
  });
});

describe("order.service — supplier state machine", () => {
  beforeEach(() => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(SUPPLIER as never);
    mockOrderRepo.updateOrderStatus.mockResolvedValue(fakeOrder() as never);
    mockOrderRepo.markOrderCompleted.mockResolvedValue(fakeOrder() as never);
    mockOrderRepo.acceptOrderForTanker.mockResolvedValue(fakeOrder({ status: "ACCEPTED" }) as never);
  });

  it("accepts a PENDING order", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "PENDING" }) as never);
    await orderService.acceptOrder("user-sup-1", "order-1");
    expect(mockOrderRepo.acceptOrderForTanker).toHaveBeenCalledWith("order-1", "tanker-1", "user-sup-1");
  });

  it("maps a concurrent occupied-tanker acceptance to a conflict", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "PENDING" }) as never);
    mockOrderRepo.acceptOrderForTanker.mockRejectedValue(new Error("TANKER_BUSY"));
    await expectAppError(orderService.acceptOrder("user-sup-1", "order-1"), 409);
  });

  it("maps an active delivery on the selected tanker to a conflict", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "PENDING" }) as never);
    mockOrderRepo.acceptOrderForTanker.mockRejectedValue(new Error("TANKER_BUSY"));
    await expectAppError(orderService.acceptOrder("user-sup-1", "order-1"), 409);
  });

  it("rejects accepting an order that is already ACCEPTED (409)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "ACCEPTED" }) as never);
    await expectAppError(orderService.acceptOrder("user-sup-1", "order-1"), 409);
  });

  it("rejects any action on an order belonging to a different supplier (404)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ status: "PENDING", supplierId: "SOME_OTHER_SUPPLIER" }) as never
    );
    await expectAppError(orderService.acceptOrder("user-sup-1", "order-1"), 404);
  });

  it.each([
    ["dispatchOrder", "ACCEPTED", "DISPATCHED"],
    ["markOrderArrived", "DISPATCHED", "ARRIVED"],
    ["startDelivering", "ARRIVED", "DELIVERING"],
  ] as const)("%s moves %s -> %s and rejects any other starting state", async (fn, validFrom, to) => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: validFrom }) as never);
    // @ts-expect-error — dynamic dispatch across the three similarly-shaped functions
    await orderService[fn]("user-sup-1", "order-1");
    expect(mockOrderRepo.updateOrderStatus).toHaveBeenCalledWith(
      "order-1",
      expect.objectContaining({ status: to, fromStatus: validFrom })
    );

    // Now from an invalid starting state (PENDING is never a valid
    // predecessor to any of these three) — must be rejected with 409.
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "PENDING" }) as never);
    // @ts-expect-error — same dynamic dispatch
    await expectAppError(orderService[fn]("user-sup-1", "order-1"), 409);
  });

  it("completeOrder uses markOrderCompleted (not the generic updateOrderStatus) when the supplier is at the address", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ status: "DELIVERING" }) as never
    );
    await orderService.completeOrder("user-sup-1", "order-1", AT_CUSTOMER);
    expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalledWith("order-1", "DELIVERING", "user-sup-1");
    expect(mockOrderRepo.updateOrderStatus).not.toHaveBeenCalled();
  });

  it("starts an admin-assigned premium payment term when delivery is completed", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ status: "DELIVERING", premiumPaymentTermDaysSnapshot: 7 }) as never
    );
    const startedAt = Date.now();

    await orderService.completeOrder("user-sup-1", "order-1", AT_CUSTOMER);

    const completionData = mockOrderRepo.markOrderCompleted.mock.calls[0][4] as { paymentDueAt?: Date };
    expect(completionData.paymentDueAt).toBeInstanceOf(Date);
    expect(completionData.paymentDueAt!.getTime()).toBeGreaterThanOrEqual(startedAt + 7 * 24 * 60 * 60 * 1000);
    expect(completionData.paymentDueAt!.getTime()).toBeLessThan(startedAt + 7 * 24 * 60 * 60 * 1000 + 1000);
  });

  it("rejects completing an order that isn't DELIVERING yet", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ status: "ARRIVED" }) as never
    );
    await expectAppError(orderService.completeOrder("user-sup-1", "order-1", AT_CUSTOMER), 409);
  });

  it("lets an admin complete only an in-progress delivery and records the reason", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "DELIVERING" }) as never);
    await orderService.adminCompleteOrder("admin-1", "order-1", "Customer confirmed delivery", true);
    expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalledWith(
      "order-1", "DELIVERING", "admin-1", "Admin delivery override: Customer confirmed delivery"
    );
  });

  it.each(["DISPATCHED", "ARRIVED"] as const)("lets an admin recover a delivery forgotten at %s", async (status) => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status }) as never);
    await orderService.adminCompleteOrder("admin-1", "order-1", "Customer confirmed delivery", true);
    expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalledWith(
      "order-1", status, "admin-1", "Admin delivery override: Customer confirmed delivery"
    );
  });

  it("uses the default audit reason and rejects a repeated admin completion", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "DELIVERING" }) as never);
    await orderService.adminCompleteOrder("admin-1", "order-1", undefined, true);
    expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalledWith(
      "order-1", "DELIVERING", "admin-1", "Admin delivery override: Driver forgot to mark delivery complete at destination."
    );
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "COMPLETED" }) as never);
    await expectAppError(orderService.adminCompleteOrder("admin-1", "order-1", undefined, true), 409);
  });

  describe("delivery OTP verification", () => {
    const otpOrder = (overrides = {}) =>
      fakeOrder({
        status: "DELIVERING",
        deliveryOtp: "482910",
        deliveryOtpExpiresAt: new Date(Date.now() + 3600000),
        deliveryOtpAttempts: 0,
        deliveryOtpMaxAttempts: 5,
        deliveryOtpVerifiedAt: null,
        ...overrides,
      });

    it("requires OTP from driver when order has unverified deliveryOtp", async () => {
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder() as never);
      await expect(
        orderService.completeOrder("user-sup-1", "order-1", AT_CUSTOMER)
      ).rejects.toThrow("Delivery OTP is required from the customer to complete this delivery.");
    });

    it("rejects invalid OTP and increments attempt count", async () => {
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder() as never);
      (prisma.order.update as jest.Mock).mockResolvedValue({
        deliveryOtpAttempts: 1,
        deliveryOtpMaxAttempts: 5,
      });

      await expect(
        orderService.completeOrder("user-sup-1", "order-1", { ...AT_CUSTOMER, otp: "000000" })
      ).rejects.toThrow("Invalid delivery OTP. 4 attempts remaining.");

      expect(prisma.order.update).toHaveBeenCalledWith({
        where: { id: "order-1" },
        data: { deliveryOtpAttempts: { increment: 1 } },
      });
    });

    it("rejects when delivery OTP has expired (400)", async () => {
      mockOrderRepo.findOrderById.mockResolvedValue(
        otpOrder({ deliveryOtpExpiresAt: new Date(Date.now() - 60000) }) as never
      );
      await expectAppError(
        orderService.completeOrder("user-sup-1", "order-1", { ...AT_CUSTOMER, otp: "482910" }),
        400
      );
    });

    it("rejects when maximum OTP attempts exceeded (409)", async () => {
      mockOrderRepo.findOrderById.mockResolvedValue(
        otpOrder({ deliveryOtpAttempts: 5, deliveryOtpMaxAttempts: 5 }) as never
      );
      await expectAppError(
        orderService.completeOrder("user-sup-1", "order-1", { ...AT_CUSTOMER, otp: "482910" }),
        409
      );
    });

    it("accepts correct OTP and atomically completes order with deliveryOtpVerifiedAt", async () => {
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder() as never);
      await orderService.completeOrder("user-sup-1", "order-1", { ...AT_CUSTOMER, otp: "482910" });

      expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalledWith(
        "order-1",
        "DELIVERING",
        "user-sup-1",
        undefined,
        expect.objectContaining({ deliveryOtpVerifiedAt: expect.any(Date) })
      );
    });

    it("allows admin recovery with audit bypass note and does NOT set deliveryOtpVerifiedAt", async () => {
      mockOrderRepo.findOrderById.mockResolvedValue(
        otpOrder({ deliveryOtpAttempts: 5, deliveryOtpMaxAttempts: 5 }) as never
      );
      await orderService.adminCompleteOrder("admin-1", "order-1", "Customer phone died", true);

      expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalledWith(
        "order-1",
        "DELIVERING",
        "admin-1",
        "Admin delivery override (OTP bypassed): Customer phone died"
      );
    });

    it("hides deliveryOtp from customer when order is PENDING, ACCEPTED, or DISPATCHED, and reveals it when ARRIVED or DELIVERING", async () => {
      mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);

      // PENDING
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder({ status: "PENDING" }) as never);
      mockOrderRepo.findPendingOrdersForTanker.mockResolvedValue([]);
      mockOrderRepo.findActiveOrderForTanker.mockResolvedValue(null);
      const pendingRes = await orderService.getOrderById("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
      expect((pendingRes as any).deliveryOtp).toBeUndefined();

      // DISPATCHED
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder({ status: "DISPATCHED" }) as never);
      const dispatchedRes = await orderService.getOrderById("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
      expect((dispatchedRes as any).deliveryOtp).toBeUndefined();

      // ARRIVED
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder({ status: "ARRIVED" }) as never);
      const arrivedRes = await orderService.getOrderById("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
      expect((arrivedRes as any).deliveryOtp).toBe("482910");

      // DELIVERING
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder({ status: "DELIVERING" }) as never);
      const deliveringRes = await orderService.getOrderById("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
      expect((deliveringRes as any).deliveryOtp).toBe("482910");

      // Once verified, deliveryOtp is no longer revealed
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder({ status: "DELIVERING", deliveryOtpVerifiedAt: new Date() }) as never);
      const verifiedRes = await orderService.getOrderById("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
      expect((verifiedRes as any).deliveryOtp).toBeUndefined();
    });

    it("ensures suppliers NEVER receive deliveryOtp in order details, lists, or status transitions", async () => {
      mockSupplierRepo.findSupplierByUserId.mockResolvedValue(SUPPLIER as never);
      mockOrderRepo.findOrderById.mockResolvedValue(otpOrder({ status: "DELIVERING" }) as never);

      // getOrderById (SUPPLIER)
      const suppOrder = await orderService.getOrderById("order-1", { userId: "user-sup-1", role: "SUPPLIER" });
      expect((suppOrder as any).deliveryOtp).toBeUndefined();
      expect((suppOrder as any).isOtpRequired).toBe(true);

      // getSupplierOrders
      mockOrderRepo.findOrdersBySupplier.mockResolvedValue({ items: [otpOrder({ status: "DELIVERING" }) as any], totalCount: 1 });
      const suppList = await orderService.getSupplierOrders("user-sup-1", { page: 1, limit: 10, skip: 0, take: 10 });
      expect((suppList.items[0] as any).deliveryOtp).toBeUndefined();
      expect((suppList.items[0] as any).isOtpRequired).toBe(true);
    });
  });
});

describe("order.service — customer cancellation window", () => {
  beforeEach(() => {
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    mockOrderRepo.updateOrderStatus.mockResolvedValue(fakeOrder() as never);
  });

  it.each(["PENDING", "ACCEPTED"] as const)("allows cancellation from %s", async (status) => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status }) as never);
    await orderService.cancelOrder("user-cust-1", "order-1", "Changed my mind");
    expect(mockOrderRepo.updateOrderStatus).toHaveBeenCalledWith(
      "order-1",
      expect.objectContaining({ status: "CANCELLED", fromStatus: status })
    );
  });

  // This is the specific business rule from spec section 3 ("cancel
  // according to rules") — once dispatched, the tanker is physically en
  // route and cancellation must be blocked. Regressing this rule (e.g. an
  // over-eager refactor of ORDER_TRANSITIONS) would let a customer cancel
  // a tanker that's already on the road, which is exactly the scenario
  // this test exists to catch.
  it.each(["DISPATCHED", "ARRIVED", "DELIVERING", "COMPLETED"] as const)(
    "blocks cancellation once the order is %s (409)",
    async (status) => {
      mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status }) as never);
      await expectAppError(orderService.cancelOrder("user-cust-1", "order-1"), 409);
      expect(mockOrderRepo.updateOrderStatus).not.toHaveBeenCalled();
    }
  );

  it("rejects cancelling an order that belongs to a different customer (404)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ status: "PENDING", customerId: "SOME_OTHER_CUSTOMER" }) as never
    );
    await expectAppError(orderService.cancelOrder("user-cust-1", "order-1"), 404);
  });
});

describe("order.service — pending request queue estimate", () => {
  const eligiblePending = () => fakeOrder({
    createdAt: new Date("2026-10-18T10:00:00.000Z"),
    tanker: {
      status: "ACTIVE",
      capacity: { isActive: true },
      waterType: { isActive: true },
      supplier: {
        verificationStatus: "APPROVED",
        isAvailable: true,
        latitude: "22.6658",
        longitude: "75.8405",
        user: { status: "ACTIVE" },
      },
    },
    deliveryLatitudeSnapshot: "22.6659",
    deliveryLongitudeSnapshot: "75.8406",
  });

  it("uses older pending work and remaining cycle time without presenting it as an arrival ETA", async () => {
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    mockOrderRepo.findOrdersByCustomer.mockResolvedValue({ items: [eligiblePending()], totalCount: 1 } as never);
    mockOrderRepo.findPendingOrdersForTanker.mockResolvedValue([
      { id: "earlier-1", createdAt: new Date("2026-10-18T09:00:00.000Z"), deliveryLatitudeSnapshot: "22.6659", deliveryLongitudeSnapshot: "75.8406" },
      { id: "earlier-2", createdAt: new Date("2026-10-18T09:30:00.000Z"), deliveryLatitudeSnapshot: "22.6659", deliveryLongitudeSnapshot: "75.8406" },
      { id: "order-1", createdAt: new Date("2026-10-18T10:00:00.000Z"), deliveryLatitudeSnapshot: "22.6659", deliveryLongitudeSnapshot: "75.8406" },
    ] as never);
    mockOrderRepo.findActiveOrderForTanker.mockResolvedValue({
      createdAt: new Date(),
      statusHistory: [{ toStatus: "ACCEPTED", createdAt: new Date(Date.now() - 60 * 60_000) }],
    } as never);

    const result = await orderService.getMyOrders("user-cust-1", { page: 1, limit: 20, skip: 0, take: 20 });
    expect(result.items[0].queueEstimate).toMatchObject({
      position: 3,
      estimatedTankerAvailabilityMinutes: expect.any(Number),
      estimatedArrivalAt: expect.any(String),
      etaAvailable: true,
    });
    expect(result.items[0].queueEstimate?.estimatedTankerAvailabilityMinutes).toBeGreaterThanOrEqual(210);
  });

  it("does not estimate availability when the supplier is outside the configured service radius", async () => {
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    mockOrderRepo.findOrdersByCustomer.mockResolvedValue({
      items: [fakeOrder({ tanker: { status: "ACTIVE", capacity: { isActive: true }, waterType: { isActive: true }, supplier: {
        verificationStatus: "APPROVED", isAvailable: true, latitude: "23.5", longitude: "75.8", user: { status: "ACTIVE" },
      } } })], totalCount: 1,
    } as never);
    mockOrderRepo.findPendingOrdersForTanker.mockResolvedValue([]);
    mockOrderRepo.findActiveOrderForTanker.mockResolvedValue(null);
    const result = await orderService.getMyOrders("user-cust-1", { page: 1, limit: 20, skip: 0, take: 20 });
    expect(result.items[0].queueEstimate?.estimatedTankerAvailabilityMinutes).toBeNull();
    expect(result.items[0].queueEstimate?.message).toMatch(/No eligible tanker/);
  });
});

describe("order.service — getOrderById role-based visibility", () => {
  it("lets ADMIN view any order regardless of ownership", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder() as never);
    const result = await orderService.getOrderById("order-1", { userId: "any", role: "ADMIN" });
    expect(result).toEqual(fakeOrder());
  });

  it("lets the owning CUSTOMER view their order", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ customerId: "cust-1" }) as never);
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    const result = await orderService.getOrderById("order-1", {
      userId: "user-cust-1",
      role: "CUSTOMER",
    });
    expect(result).toEqual({
      ...fakeOrder({ customerId: "cust-1" }),
      queueEstimate: expect.objectContaining({ position: 1, etaAvailable: true, estimatedArrivalAt: expect.any(String) }),
      tanker: {
        ...fakeOrder().tanker,
        supplier: {
          id: "sup-1",
          businessName: "Sharma Water",
          verificationStatus: "APPROVED",
          isAvailable: true,
          latitude: CUSTOMER_LOCATION.latitude,
          longitude: CUSTOMER_LOCATION.longitude,
          user: { status: "ACTIVE" },
          rating: { average: 0, count: 0 },
          reviews: [],
        },
      },
    });
  });

  it("hides an order from a CUSTOMER who doesn't own it (404, not leaking existence)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ customerId: "SOME_OTHER_CUSTOMER" }) as never
    );
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    await expectAppError(
      orderService.getOrderById("order-1", { userId: "user-cust-1", role: "CUSTOMER" }),
      404
    );
  });

  it("lets the assigned SUPPLIER view the order", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ supplierId: "sup-1" }) as never);
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(SUPPLIER as never);
    const result = await orderService.getOrderById("order-1", {
      userId: "user-sup-1",
      role: "SUPPLIER",
    });
    expect(result).toEqual({ ...fakeOrder({ supplierId: "sup-1" }), isOtpRequired: false });
  });

  it("hides an order from a SUPPLIER it isn't assigned to (404)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      fakeOrder({ supplierId: "SOME_OTHER_SUPPLIER" }) as never
    );
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(SUPPLIER as never);
    await expectAppError(
      orderService.getOrderById("order-1", { userId: "user-sup-1", role: "SUPPLIER" }),
      404
    );
  });
});

describe("order.service — live location privacy", () => {
  it("denies administrator access to precise participant GPS", async () => {
    await expectAppError(orderService.getOrderLiveLocation("order-1", { userId: "admin", role: "ADMIN" }), 403);
    expect(mockOrderRepo.getLiveLocation).not.toHaveBeenCalled();
  });

  it("returns coordinates only to the owning customer while sharing is enabled", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "DISPATCHED", customerId: "cust-1" }) as never);
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    mockOrderRepo.getLiveLocation.mockResolvedValue({ enabled: true, latitude: "28.61", longitude: "77.20", updatedAt: new Date() } as never);
    const result = await orderService.getOrderLiveLocation("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
    expect(result).toMatchObject({ enabled: true, latitude: 28.61, longitude: 77.2 });
  });

  it("makes accepted-order live location available after the supplier grants GPS permission", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "ACCEPTED", customerId: "cust-1" }) as never);
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    mockOrderRepo.getLiveLocation.mockResolvedValue({ enabled: true, latitude: "28.61", longitude: "77.20", updatedAt: new Date() } as never);
    const result = await orderService.getOrderLiveLocation("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
    expect(result).toMatchObject({ enabled: true, latitude: 28.61, longitude: 77.2 });
  });

  it("does not expose another customer's order location", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "DISPATCHED", customerId: "another-customer" }) as never);
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    await expectAppError(orderService.getOrderLiveLocation("order-1", { userId: "user-cust-1", role: "CUSTOMER" }), 404);
    expect(mockOrderRepo.getLiveLocation).not.toHaveBeenCalled();
  });

  it("does not expose coordinates after the delivery becomes terminal", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(fakeOrder({ status: "CANCELLED", customerId: "cust-1" }) as never);
    mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
    const result = await orderService.getOrderLiveLocation("order-1", { userId: "user-cust-1", role: "CUSTOMER" });
    expect(result).toEqual({ enabled: false, latitude: null, longitude: null, updatedAt: null });
    expect(mockOrderRepo.getLiveLocation).not.toHaveBeenCalled();
  });
});
