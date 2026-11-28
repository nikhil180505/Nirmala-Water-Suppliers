const tx = {
  $queryRaw: jest.fn(),
  order: {
    count: jest.fn(),
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  },
  orderStatusHistory: { create: jest.fn() },
  orderLiveLocation: { updateMany: jest.fn() },
  notification: { createMany: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: { $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)) },
}));

import { acceptOrderForTanker } from "../../src/repositories/order.repository";

describe("acceptOrderForTanker concurrency guard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: "supplier-1" }]);
    tx.order.count.mockResolvedValue(0);
    tx.order.findUnique.mockImplementation(({ select }: { select?: Record<string, unknown> }) =>
      select?.supplierId ? { supplierId: "supplier-1", tankerId: "tanker-1" } :
        { orderNumber: "ORD-1", customer: { userId: "customer-user" }, supplier: { userId: "supplier-user" } });
    tx.order.updateMany.mockResolvedValue({ count: 1 });
    tx.orderStatusHistory.create.mockResolvedValue({});
    tx.orderLiveLocation.updateMany.mockResolvedValue({ count: 0 });
    tx.notification.createMany.mockResolvedValue({ count: 2 });
  });

  it("locks supplier and tanker before checking active deliveries and changing order state", async () => {
    await acceptOrderForTanker("order-1", "tanker-1", "supplier-user");
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(tx.order.count.mock.invocationCallOrder[0]);
    expect(tx.order.count.mock.invocationCallOrder[0]).toBeLessThan(tx.order.updateMany.mock.invocationCallOrder[0]);
    expect(tx.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "order-1", status: "PENDING" },
      data: { status: "ACCEPTED" },
    }));
  });

  it("refuses a competing request when the supplier already has an active delivery", async () => {
    tx.order.count.mockResolvedValueOnce(1);
    await expect(acceptOrderForTanker("order-2", "tanker-1", "supplier-user")).rejects.toThrow("SUPPLIER_BUSY");
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it("checks the supplier cap before the selected tanker cap", async () => {
    await acceptOrderForTanker("order-1", "tanker-1", "supplier-user");
    expect(tx.order.count).toHaveBeenNthCalledWith(1, { where: { supplierId: "supplier-1", status: { in: expect.any(Array) } } });
    expect(tx.order.count).toHaveBeenNthCalledWith(2, { where: { tankerId: "tanker-1", status: { in: expect.any(Array) } } });
  });

  it("returns no update when the same request changed before its conditional transition", async () => {
    tx.order.updateMany.mockResolvedValue({ count: 0 });
    await expect(acceptOrderForTanker("order-1", "tanker-1", "supplier-user")).resolves.toBeNull();
  });
});
