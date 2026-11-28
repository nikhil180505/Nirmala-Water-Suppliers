const mockTx = {
  $queryRaw: jest.fn(),
  queueDispatchCursor: { upsert: jest.fn(), update: jest.fn() },
  tankerRequest: { findMany: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: { $transaction: jest.fn((callback: (client: typeof mockTx) => unknown) => callback(mockTx)) },
}));

import * as requestRepo from "../../src/repositories/tankerRequest.repository";

describe("durable dispatch cursor", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTx.$queryRaw.mockResolvedValue([]);
    mockTx.queueDispatchCursor.upsert.mockResolvedValue({ id: "global", afterCreatedAt: null, afterRequestId: null });
    mockTx.queueDispatchCursor.update.mockResolvedValue({});
  });

  it("persists the stable end of each bounded FIFO batch", async () => {
    const createdAt = new Date("2026-10-14T10:00:00Z");
    mockTx.tankerRequest.findMany.mockResolvedValue([{ id: "req-200", createdAt }]);
    await expect(requestRepo.findRequestsForDispatch()).resolves.toHaveLength(1);
    expect(mockTx.tankerRequest.findMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 200,
    }));
    expect(mockTx.queueDispatchCursor.update).toHaveBeenCalledWith({
      where: { id: "global" }, data: { afterCreatedAt: createdAt, afterRequestId: "req-200" },
    });
  });

  it("rewinds to the oldest queued page after reaching the tail", async () => {
    mockTx.queueDispatchCursor.upsert.mockResolvedValue({ id: "global", afterCreatedAt: new Date(), afterRequestId: "req-z" });
    mockTx.tankerRequest.findMany.mockResolvedValue([]);
    await expect(requestRepo.findRequestsForDispatch()).resolves.toEqual([]);
    expect(mockTx.queueDispatchCursor.update).toHaveBeenCalledWith({
      where: { id: "global" }, data: { afterCreatedAt: null, afterRequestId: null },
    });
  });
});
