const mockTx = {
  $queryRaw: jest.fn(),
  tankerBookingGroup: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), create: jest.fn() },
  notification: { createMany: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: { $transaction: jest.fn((callback: (client: typeof mockTx) => unknown) => callback(mockTx)) },
}));

import { createBookingGroup } from "../../src/repositories/tankerRequest.repository";

describe("bulk booking group persistence", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTx.tankerBookingGroup.findUnique.mockResolvedValue(null);
    mockTx.tankerBookingGroup.create.mockResolvedValue({
      id: "group-1",
      requests: [
        { id: "child-1", groupSequence: 1 },
        { id: "child-2", groupSequence: 2 },
      ],
    });
    mockTx.notification.createMany.mockResolvedValue({ count: 2 });
  });

  const input = {
    idempotencyKey: "key-1", customerId: "customer-1", userId: "user-1", addressId: "address-1",
    capacityId: "capacity-1", waterTypeId: "water-1", quantity: 2, totalAmount: 2600,
    children: [{ requestNumber: "REQ-1" }, { requestNumber: "REQ-2" }],
  } as never;

  it("serializes creation and persists each delivery as a separate ordered child", async () => {
    await createBookingGroup(input);
    expect(mockTx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(mockTx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(mockTx.tankerBookingGroup.findUnique.mock.invocationCallOrder[0]);
    expect(mockTx.tankerBookingGroup.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        idempotencyKey: "key-1", quantity: 2, totalAmount: 2600,
        requests: { create: [{ requestNumber: "REQ-1", groupSequence: 1 }, { requestNumber: "REQ-2", groupSequence: 2 }] },
      }),
    }));
    // Verifies durable and reliable notification persistence in the same transaction
    expect(mockTx.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          userId: "user-1",
          type: "TANKER_REQUEST_QUEUED",
          dedupeKey: "request:child-1:queued",
        }),
      ]),
      skipDuplicates: true,
    }));
  });

  it("returns an existing group on a retried key without creating child duplicates", async () => {
    const existing = { id: "group-existing", customerId: "customer-1", requests: [{ id: "child-existing" }] };
    mockTx.tankerBookingGroup.findUnique.mockResolvedValue(existing);
    mockTx.tankerBookingGroup.findUniqueOrThrow.mockResolvedValue(existing);
    await expect(createBookingGroup(input)).resolves.toBe(existing);
    expect(mockTx.tankerBookingGroup.create).not.toHaveBeenCalled();
    expect(mockTx.notification.createMany).not.toHaveBeenCalled();
  });

  it("aborts transaction and fails when customer notification persistence fails (failure case)", async () => {
    mockTx.notification.createMany.mockRejectedValue(new Error("Database write failure on notifications table"));
    await expect(createBookingGroup(input)).rejects.toThrow("Database write failure on notifications table");
  });
});

