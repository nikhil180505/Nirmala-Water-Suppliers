const mockTx = {
  $queryRaw: jest.fn(),
  tanker: { update: jest.fn(), findUnique: jest.fn() },
  tankerApprovalHistory: { create: jest.fn() },
  notification: { create: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    tanker: { findUnique: jest.fn() },
    $transaction: jest.fn((callback: (client: typeof mockTx) => unknown) => callback(mockTx)),
  },
}));

import * as tankerRepo from "../../src/repositories/tanker.repository";

describe("tanker approval status persistence", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTx.$queryRaw.mockResolvedValue([{ status: "PENDING_APPROVAL" }]);
    mockTx.tanker.update.mockResolvedValue({});
    mockTx.tankerApprovalHistory.create.mockResolvedValue({ id: "approval-1" });
    mockTx.tanker.findUnique.mockResolvedValue({ registrationNumber: "ABC-123", supplier: { userId: "supplier-user" } });
    const { prisma } = jest.requireMock("../../src/config/prisma") as { prisma: { tanker: { findUnique: jest.Mock } } };
    prisma.tanker.findUnique.mockResolvedValue({ id: "tanker-1" });
  });

  it("preserves an existing rejection reason when a rejected tanker is approved", async () => {
    await tankerRepo.updateTankerStatus("tanker-1", "ACTIVE");

    expect(mockTx.tanker.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "tanker-1" },
      data: { status: "ACTIVE" },
    }));
  });

  it("stores the supplied reason when an admin rejects a pending tanker", async () => {
    await tankerRepo.updateTankerStatus("tanker-1", "REJECTED", "Registration is unclear");

    expect(mockTx.tanker.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "tanker-1" },
      data: { status: "REJECTED", rejectionReason: "Registration is unclear" },
    }));
  });

  it("atomically records admin actor, action, previous/new status, and rejection reason", async () => {
    await tankerRepo.recordTankerApprovalDecision("tanker-1", "REJECTED", "admin-1", "Registration is unclear");
    expect(mockTx.tankerApprovalHistory.create).toHaveBeenCalledWith({ data: {
      tankerId: "tanker-1",
      actorUserId: "admin-1",
      action: "REJECTED",
      previousStatus: "PENDING_APPROVAL",
      newStatus: "REJECTED",
      reason: "Registration is unclear",
    } });
    expect(mockTx.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      userId: "supplier-user", type: "TANKER_APPROVAL", title: "Tanker review update",
    }) });
  });

  it("records re-approval as a new append-only decision with the previous rejection state", async () => {
    mockTx.$queryRaw.mockResolvedValue([{ status: "REJECTED" }]);
    await tankerRepo.recordTankerApprovalDecision("tanker-1", "ACTIVE", "admin-2");
    expect(mockTx.tankerApprovalHistory.create).toHaveBeenCalledWith({ data: {
      tankerId: "tanker-1",
      actorUserId: "admin-2",
      action: "APPROVED",
      previousStatus: "REJECTED",
      newStatus: "ACTIVE",
      reason: null,
    } });
  });

  it("refuses a stale review decision after a concurrent status change", async () => {
    mockTx.$queryRaw.mockResolvedValue([{ status: "INACTIVE" }]);
    await expect(tankerRepo.recordTankerApprovalDecision("tanker-1", "REJECTED", "admin-1", "reason"))
      .rejects.toThrow("TANKER_STATE_CHANGED");
    expect(mockTx.tankerApprovalHistory.create).not.toHaveBeenCalled();
  });
});
