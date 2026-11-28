import { AppError } from "../../src/utils/AppError";

// Repository modules are mocked: these tests cover the business rules for
// GPS-verified completion, payment authorization and concurrent-change
// handling in order.service.ts.
jest.mock("../../src/repositories/order.repository");
jest.mock("../../src/repositories/tanker.repository");
jest.mock("../../src/repositories/address.repository");
jest.mock("../../src/repositories/customer.repository");
jest.mock("../../src/repositories/supplier.repository");

import * as orderService from "../../src/services/order.service";
import * as orderRepo from "../../src/repositories/order.repository";
import * as customerRepo from "../../src/repositories/customer.repository";
import * as supplierRepo from "../../src/repositories/supplier.repository";

const mockOrderRepo = orderRepo as jest.Mocked<typeof orderRepo>;
const mockCustomerRepo = customerRepo as jest.Mocked<typeof customerRepo>;
const mockSupplierRepo = supplierRepo as jest.Mocked<typeof supplierRepo>;

const CUSTOMER = { id: "cust-1", userId: "user-cust-1" };
const SUPPLIER = { id: "sup-1", userId: "user-sup-1" };
const ADDRESS = { latitude: "22.665834", longitude: "75.840564" };

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: "order-1",
    customerId: "cust-1",
    supplierId: "sup-1",
    tankerId: "tanker-1",
    status: "DELIVERING",
    tanker: {
      status: "ACTIVE",
      capacity: { isActive: true },
      waterType: { isActive: true },
      supplier: {
        verificationStatus: "APPROVED",
        isAvailable: true,
        latitude: ADDRESS.latitude,
        longitude: ADDRESS.longitude,
        user: { status: "ACTIVE" },
      },
    },
    address: ADDRESS,
    deliveryLatitudeSnapshot: ADDRESS.latitude,
    deliveryLongitudeSnapshot: ADDRESS.longitude,
    payment: { method: "COD", status: "PENDING" },
    ...overrides,
  };
}

async function expectStatus(promise: Promise<unknown>, statusCode: number) {
  const err = await promise.then(
    () => null,
    (e) => e
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).statusCode).toBe(statusCode);
}

beforeEach(() => {
  mockSupplierRepo.findSupplierByUserId.mockResolvedValue(SUPPLIER as never);
  mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
  mockOrderRepo.markOrderCompleted.mockResolvedValue(order({ status: "COMPLETED" }) as never);
  mockOrderRepo.updateOrderStatus.mockResolvedValue(order() as never);
});

describe("completeOrder — backend GPS proximity check", () => {
  it("completes when the supplier is within 200 m", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order() as never);
    await orderService.completeOrder("user-sup-1", "order-1", { latitude: 22.6662, longitude: 75.8406 });
    expect(mockOrderRepo.markOrderCompleted).toHaveBeenCalled();
  });

  it("rejects when the supplier is ~1 km away (409) and does not complete", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order() as never);
    await expectStatus(
      orderService.completeOrder("user-sup-1", "order-1", { latitude: 22.675, longitude: 75.8405 }),
      409
    );
    expect(mockOrderRepo.markOrderCompleted).not.toHaveBeenCalled();
  });

  it("rejects missing or invalid coordinates (400)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order() as never);
    await expectStatus(
      orderService.completeOrder("user-sup-1", "order-1", { latitude: NaN, longitude: 75 }),
      400
    );
    await expectStatus(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      orderService.completeOrder("user-sup-1", "order-1", undefined as any),
      400
    );
  });

  it("does not let a supplier complete another supplier's order (404)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ supplierId: "other" }) as never);
    await expectStatus(
      orderService.completeOrder("user-sup-1", "order-1", { latitude: 22.6662, longitude: 75.8406 }),
      404
    );
  });

  it("completion never touches the payment", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order() as never);
    await orderService.completeOrder("user-sup-1", "order-1", { latitude: 22.6662, longitude: 75.8406 });
    expect(mockOrderRepo.markPaymentReceived).not.toHaveBeenCalled();
  });
});

describe("markOrderArrived — no GPS required", () => {
  it("moves DISPATCHED -> ARRIVED with no coordinates", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "DISPATCHED" }) as never);
    await orderService.markOrderArrived("user-sup-1", "order-1");
    expect(mockOrderRepo.updateOrderStatus).toHaveBeenCalledWith(
      "order-1",
      expect.objectContaining({ status: "ARRIVED", fromStatus: "DISPATCHED" })
    );
  });
});

describe("concurrent status changes", () => {
  it("maps a lost compare-and-set (repository returns null) to 409", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "ACCEPTED" }) as never);
    mockOrderRepo.updateOrderStatus.mockResolvedValue(null);
    await expectStatus(orderService.dispatchOrder("user-sup-1", "order-1"), 409);
  });
});

describe("payments", () => {
  it.each(["ARRIVED", "DELIVERING", "COMPLETED"])("supplier can mark payment received when %s", async (status) => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status }) as never);
    mockOrderRepo.markPaymentReceived.mockResolvedValue(1);
    await orderService.markPaymentReceived("user-sup-1", "order-1");
    expect(mockOrderRepo.markPaymentReceived).toHaveBeenCalledWith("order-1", "user-sup-1");
  });

  it.each(["ACCEPTED", "DISPATCHED", "CANCELLED"])("supplier cannot mark payment received when %s", async (status) => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status }) as never);
    await expectStatus(orderService.markPaymentReceived("user-sup-1", "order-1"), 409);
    expect(mockOrderRepo.markPaymentReceived).not.toHaveBeenCalled();
  });

  it("defers premium payment confirmation until after delivery is completed", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "DELIVERING", premiumPaymentTermDaysSnapshot: 30 }) as never);
    await expectStatus(orderService.markPaymentReceived("user-sup-1", "order-1"), 409);
    expect(mockOrderRepo.markPaymentReceived).not.toHaveBeenCalled();
  });

  it("is idempotent when already paid", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(
      order({ status: "COMPLETED", payment: { method: "COD", status: "COMPLETED" } }) as never
    );
    await orderService.markPaymentReceived("user-sup-1", "order-1");
    expect(mockOrderRepo.markPaymentReceived).not.toHaveBeenCalled();
  });

  it("another supplier cannot mark payment received (404)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "COMPLETED", supplierId: "x" }) as never);
    await expectStatus(orderService.markPaymentReceived("user-sup-1", "order-1"), 404);
  });

  it("customer can switch method while pending", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "ACCEPTED" }) as never);
    mockOrderRepo.updatePaymentMethod.mockResolvedValue(1);
    await orderService.updatePaymentMethod("user-cust-1", "order-1", "ONLINE");
    expect(mockOrderRepo.updatePaymentMethod).toHaveBeenCalledWith("order-1", "ONLINE");
  });

  it("customer cannot switch method once paid (409)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "COMPLETED" }) as never);
    mockOrderRepo.updatePaymentMethod.mockResolvedValue(0);
    await expectStatus(orderService.updatePaymentMethod("user-cust-1", "order-1", "ONLINE"), 409);
  });

  it("customer cannot change payment on another customer's order (404)", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ customerId: "other" }) as never);
    await expectStatus(orderService.updatePaymentMethod("user-cust-1", "order-1", "COD"), 404);
  });
});

describe("tanker availability on legacy order accept", () => {
  it("refuses to accept a PENDING order when the tanker is busy", async () => {
    mockOrderRepo.findOrderById.mockResolvedValue(order({ status: "PENDING" }) as never);
    mockOrderRepo.acceptOrderForTanker.mockRejectedValue(new Error("TANKER_BUSY"));
    await expectStatus(orderService.acceptOrder("user-sup-1", "order-1"), 409);
  });
});
