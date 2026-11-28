import { suspendSupplier, unsuspendSupplier } from "../../src/services/supplier.service";
import * as supplierRepo from "../../src/repositories/supplier.repository";
import * as userRepo from "../../src/repositories/user.repository";
import * as reviewRepo from "../../src/repositories/review.repository";

describe("Admin Suspend and Unsuspend Supplier", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(reviewRepo, "getSupplierRatingSummary").mockResolvedValue({
      averageRating: 4.8,
      totalReviews: 12,
    });
  });

  it("suspends an active supplier and disables availability", async () => {
    const mockSupplierActive = {
      id: "sup-123",
      userId: "usr-456",
      businessName: "Acme Water",
      verificationStatus: "APPROVED" as const,
      isAvailable: true,
      verificationNotes: null,
      createdAt: new Date(),
      latitude: 19.07,
      longitude: 72.87,
      user: { email: "acme@example.com", phone: "+919876543210", status: "ACTIVE" as const },
    };

    const mockSupplierSuspended = {
      ...mockSupplierActive,
      isAvailable: false,
      user: { ...mockSupplierActive.user, status: "SUSPENDED" as const },
    };

    jest.spyOn(supplierRepo, "findSupplierById")
      .mockResolvedValueOnce(mockSupplierActive as any)
      .mockResolvedValueOnce(mockSupplierSuspended as any);
    const updateUserStatusSpy = jest.spyOn(userRepo, "updateUserStatus").mockResolvedValue({} as any);
    const setAvailabilitySpy = jest.spyOn(supplierRepo, "setSupplierAvailability").mockResolvedValue({} as any);

    const result = await suspendSupplier("sup-123");

    expect(updateUserStatusSpy).toHaveBeenCalledWith("usr-456", "SUSPENDED");
    expect(setAvailabilitySpy).toHaveBeenCalledWith("usr-456", false);
    expect(result.userStatus).toBe("SUSPENDED");
    expect(result.isAvailable).toBe(false);
  });

  it("throws conflict if supplier is already suspended", async () => {
    const mockSupplierSuspended = {
      id: "sup-123",
      userId: "usr-456",
      businessName: "Acme Water",
      verificationStatus: "APPROVED" as const,
      isAvailable: false,
      verificationNotes: null,
      createdAt: new Date(),
      latitude: 19.07,
      longitude: 72.87,
      user: { email: "acme@example.com", phone: "+919876543210", status: "SUSPENDED" as const },
    };

    jest.spyOn(supplierRepo, "findSupplierById").mockResolvedValueOnce(mockSupplierSuspended as any);

    await expect(suspendSupplier("sup-123")).rejects.toThrow("This supplier is already suspended.");
  });

  it("unsuspends a suspended supplier", async () => {
    const mockSupplierSuspended = {
      id: "sup-123",
      userId: "usr-456",
      businessName: "Acme Water",
      verificationStatus: "APPROVED" as const,
      isAvailable: false,
      verificationNotes: null,
      createdAt: new Date(),
      latitude: 19.07,
      longitude: 72.87,
      user: { email: "acme@example.com", phone: "+919876543210", status: "SUSPENDED" as const },
    };

    const mockSupplierActive = {
      ...mockSupplierSuspended,
      user: { ...mockSupplierSuspended.user, status: "ACTIVE" as const },
    };

    jest.spyOn(supplierRepo, "findSupplierById")
      .mockResolvedValueOnce(mockSupplierSuspended as any)
      .mockResolvedValueOnce(mockSupplierActive as any);
    const updateUserStatusSpy = jest.spyOn(userRepo, "updateUserStatus").mockResolvedValue({} as any);

    const result = await unsuspendSupplier("sup-123");

    expect(updateUserStatusSpy).toHaveBeenCalledWith("usr-456", "ACTIVE");
    expect(result.userStatus).toBe("ACTIVE");
  });

  it("throws conflict if supplier is already active during unsuspend", async () => {
    const mockSupplierActive = {
      id: "sup-123",
      userId: "usr-456",
      businessName: "Acme Water",
      verificationStatus: "APPROVED" as const,
      isAvailable: true,
      verificationNotes: null,
      createdAt: new Date(),
      latitude: 19.07,
      longitude: 72.87,
      user: { email: "acme@example.com", phone: "+919876543210", status: "ACTIVE" as const },
    };

    jest.spyOn(supplierRepo, "findSupplierById").mockResolvedValueOnce(mockSupplierActive as any);

    await expect(unsuspendSupplier("sup-123")).rejects.toThrow("This supplier is already active.");
  });
});
