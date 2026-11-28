const mockTx = {
  $queryRaw: jest.fn(),
  tankerRequest: { update: jest.fn() },
  notification: { createMany: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    $transaction: jest.fn((callback: (client: typeof mockTx) => unknown) => callback(mockTx)),
  },
}));

import * as requestRepo from "../../src/repositories/tankerRequest.repository";

describe("meaningful queue update notifications", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTx.$queryRaw.mockResolvedValue([{ lastNotifiedEtaMinutes: 90, lastNotifiedAvailabilityReason: null }]);
    mockTx.tankerRequest.update.mockResolvedValue({});
    mockTx.notification.createMany.mockResolvedValue({ count: 1 });
  });

  it("does not notify for ETA movement below 30 minutes", async () => {
    await expect(requestRepo.notifyMeaningfulQueueChange("request-1", "user-1", 119, null)).resolves.toBe(false);
    expect(mockTx.notification.createMany).not.toHaveBeenCalled();
    expect(mockTx.tankerRequest.update).not.toHaveBeenCalled();
  });

  it("notifies and persists a material ETA change", async () => {
    await expect(requestRepo.notifyMeaningfulQueueChange("request-1", "user-1", 120, null)).resolves.toBe(true);
    expect(mockTx.tankerRequest.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ lastNotifiedEtaMinutes: 120 }),
    }));
    expect(mockTx.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ type: "TANKER_REQUEST_QUEUE_UPDATE", dedupeKey: expect.stringContaining("request-1") })],
      skipDuplicates: true,
    }));
  });

  it("notifies when the availability reason changes", async () => {
    await expect(requestRepo.notifyMeaningfulQueueChange("request-1", "user-1", null, "Service is currently closed.")).resolves.toBe(true);
    expect(mockTx.notification.createMany).toHaveBeenCalledTimes(1);
  });
});

