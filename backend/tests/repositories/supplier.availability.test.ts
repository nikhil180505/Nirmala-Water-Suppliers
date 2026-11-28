const mockTx = {
  $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
  supplierProfile: {
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  notification: { create: jest.fn() },
};

const mockTransaction = jest.fn();

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    $transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

import { setSupplierAvailability, updateSupplierVerification } from "../../src/repositories/supplier.repository";

describe("supplier availability transaction", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTx.supplierProfile.findUnique.mockResolvedValue({
      id: "supplier-1",
      isAvailable: false,
      verificationStatus: "APPROVED",
    });
    mockTx.supplierProfile.update.mockResolvedValue({ id: "supplier-1", isAvailable: true });
    mockTx.supplierProfile.updateMany.mockResolvedValue({ count: 1 });
    mockTx.supplierProfile.findUnique.mockResolvedValue({
      id: "supplier-1",
      userId: "supplier-user-1",
      businessName: "Test Supplier",
      isAvailable: false,
      verificationStatus: "APPROVED",
    });
    mockTx.notification.create.mockResolvedValue({});
    mockTransaction.mockImplementation((callback: (tx: typeof mockTx) => unknown) => callback(mockTx));
  });

  it("allows queue-lock waits to exceed Prisma's default five-second interactive transaction timeout", async () => {
    await setSupplierAvailability("supplier-user-1", true);

    expect(mockTransaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 15000,
    });
    expect(mockTx.supplierProfile.update).toHaveBeenCalledWith({
      where: { id: "supplier-1" },
      data: { isAvailable: true },
    });
  });

  it("gives supplier approval the same bounded queue-lock timeout", async () => {
    await updateSupplierVerification("supplier-1", "APPROVED");

    expect(mockTransaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 15000,
    });
    expect(mockTx.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "supplier-user-1", type: "SUPPLIER_APPROVAL" }),
    });
  });
});
