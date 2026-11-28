import { AppError } from "../../src/utils/AppError";

jest.mock("../../src/repositories/tanker.repository");
jest.mock("../../src/repositories/supplier.repository");
jest.mock("../../src/services/tankerPricing.service");

import * as tankerService from "../../src/services/tanker.service";
import * as tankerRepo from "../../src/repositories/tanker.repository";
import * as supplierRepo from "../../src/repositories/supplier.repository";
import * as pricingService from "../../src/services/tankerPricing.service";

const mockTankerRepo = tankerRepo as jest.Mocked<typeof tankerRepo>;
const mockSupplierRepo = supplierRepo as jest.Mocked<typeof supplierRepo>;
const mockPricingService = pricingService as jest.Mocked<typeof pricingService>;

const APPROVED_SUPPLIER = { id: "sup-1", userId: "user-sup-1", verificationStatus: "APPROVED" };
const PENDING_SUPPLIER = { id: "sup-2", userId: "user-sup-2", verificationStatus: "PENDING" };
const ACTIVE_CAPACITY = { id: "cap-1", isActive: true };
const ACTIVE_WATER_TYPE = { id: "wt-1", isActive: true };

describe("tanker.service — marketplace option visibility", () => {
  it("limits anonymous/customer choices to approved-inventory options", async () => {
    await tankerService.listCapacities();
    await tankerService.listWaterTypes();
    expect(mockTankerRepo.findMarketplaceCapacities).toHaveBeenCalled();
    expect(mockTankerRepo.findMarketplaceWaterTypes).toHaveBeenCalled();
  });

  it("lets suppliers choose admin-configured active options to register inventory", async () => {
    await tankerService.listCapacities(false, true);
    await tankerService.listWaterTypes(false, true);
    expect(mockTankerRepo.findActiveCapacities).toHaveBeenCalled();
    expect(mockTankerRepo.findActiveWaterTypes).toHaveBeenCalled();
  });

  it("validates a delivery point and requests nearby options", async () => {
    mockTankerRepo.findNearbyMarketplaceOptions.mockResolvedValue({ capacities: [], waterTypes: [], pairs: [] } as never);
    await tankerService.listNearbyMarketplaceOptions(22.7, 75.8);
    expect(mockTankerRepo.findNearbyMarketplaceOptions).toHaveBeenCalledWith(22.7, 75.8);
    await expect(Promise.resolve().then(() => tankerService.listNearbyMarketplaceOptions(91, 75.8))).rejects.toMatchObject({ statusCode: 400 });
  });

  it("lets admins inspect inactive lookup rows", async () => {
    await tankerService.listCapacities(true);
    await tankerService.listWaterTypes(true);
    expect(mockTankerRepo.findAllCapacities).toHaveBeenCalled();
    expect(mockTankerRepo.findAllWaterTypes).toHaveBeenCalled();
  });
});

describe("tanker.service — baseline marketplace options", () => {
  it("prevents administrators from deactivating the 6000 L baseline", async () => {
    mockTankerRepo.findCapacityById.mockResolvedValue({ id: "base", liters: 6000, isActive: true } as never);
    await expectAppError(tankerService.updateCapacity("base", { isActive: false }), 400);
    expect(mockTankerRepo.updateCapacity).not.toHaveBeenCalled();
  });

  it("prevents administrators from deactivating the Drinking/Potable baseline", async () => {
    mockTankerRepo.findWaterTypeById.mockResolvedValue({ id: "base", name: "Drinking/Potable", isActive: true } as never);
    await expectAppError(tankerService.updateWaterType("base", { isActive: false }), 400);
    expect(mockTankerRepo.updateWaterType).not.toHaveBeenCalled();
  });
});

function fakeTanker(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "tanker-1",
    supplierId: "sup-1",
    status: "ACTIVE",
    ...overrides,
  };
}

async function expectAppError(promise: Promise<unknown>, statusCode: number) {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await promise.catch((err: AppError) => {
    expect(err.statusCode).toBe(statusCode);
  });
}

describe("tanker.service — createTanker (approval gate)", () => {
  beforeEach(() => {
    mockTankerRepo.findTankersBySupplier.mockResolvedValue([] as never);
    mockTankerRepo.findCapacityById.mockResolvedValue(ACTIVE_CAPACITY as never);
    mockTankerRepo.findWaterTypeById.mockResolvedValue(ACTIVE_WATER_TYPE as never);
    mockTankerRepo.createTanker.mockResolvedValue(fakeTanker() as never);
    mockPricingService.getQuoteForPair.mockResolvedValue({
      pricingRuleId: "rule-1", capacityId: "cap-1", capacityLabel: "6000 L",
      waterTypeId: "wt-1", waterTypeName: "Drinking/Potable", tankerPrice: 1000,
      deliveryCharge: 0, totalAmount: 1000,
    });
  });

  it("throws 404 when the caller has no supplier profile", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(null);
    await expectAppError(
      tankerService.createTanker("user-x", {
        registrationNumber: "DL01AB1234",
        capacityId: "cap-1",
        waterTypeId: "wt-1",
      }),
      404
    );
  });

  // The core business rule from spec section 3/18: an unapproved supplier
  // cannot list a tanker at all, regardless of how valid the tanker data
  // itself is.
  it("throws 403 when the supplier account is not APPROVED", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(PENDING_SUPPLIER as never);
    await expectAppError(
      tankerService.createTanker("user-sup-2", {
        registrationNumber: "DL01AB1234",
        capacityId: "cap-1",
        waterTypeId: "wt-1",
      }),
      403
    );
    expect(mockTankerRepo.createTanker).not.toHaveBeenCalled();
  });

  it("throws 400 when the chosen capacity is inactive", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    mockTankerRepo.findCapacityById.mockResolvedValue({ id: "cap-1", isActive: false } as never);
    await expectAppError(
      tankerService.createTanker("user-sup-1", {
        registrationNumber: "DL01AB1234",
        capacityId: "cap-1",
        waterTypeId: "wt-1",
      }),
      400
    );
  });

  it("throws 400 when the chosen water type is inactive", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    mockTankerRepo.findWaterTypeById.mockResolvedValue({ id: "wt-1", isActive: false } as never);
    await expectAppError(
      tankerService.createTanker("user-sup-1", {
        registrationNumber: "DL01AB1234",
        capacityId: "cap-1",
        waterTypeId: "wt-1",
      }),
      400
    );
  });

  it("creates the tanker under the caller's own supplierId when approved and valid", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    await tankerService.createTanker("user-sup-1", {
      registrationNumber: "DL01AB1234",
      capacityId: "cap-1",
      waterTypeId: "wt-1",
    });
    expect(mockTankerRepo.createTanker).toHaveBeenCalledWith(
      expect.objectContaining({ supplierId: "sup-1", registrationNumber: "DL01AB1234", price: 1000 })
    );
    expect(mockPricingService.getQuoteForPair).toHaveBeenCalledWith("cap-1", "wt-1");
  });

  it("prevents a supplier account from registering a second tanker", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    mockTankerRepo.findTankersBySupplier.mockResolvedValue([fakeTanker()] as never);
    await expectAppError(
      tankerService.createTanker("user-sup-1", {
        registrationNumber: "DL01XY5678",
        capacityId: "cap-1",
        waterTypeId: "wt-1",
      }),
      409
    );
    expect(mockTankerRepo.createTanker).not.toHaveBeenCalled();
  });

  it("lets an approved supplier register a new litre capacity before an admin tariff exists", async () => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    mockTankerRepo.findOrCreateSupplierCapacity.mockResolvedValue({ id: "cap-custom", isActive: true } as never);
    mockPricingService.getQuoteForPair.mockRejectedValueOnce(new AppError("No active pricing is configured for this tanker option.", 409));
    await tankerService.createTanker("user-sup-1", {
      registrationNumber: "DL01XY13750",
      capacityLiters: 13750,
      waterTypeId: "wt-1",
    });
    expect(mockTankerRepo.findOrCreateSupplierCapacity).toHaveBeenCalledWith(13750);
    expect(mockTankerRepo.createTanker).toHaveBeenCalledWith(expect.objectContaining({ capacityId: "cap-custom", price: 0 }));
  });
});

describe("tanker.service — getTankerById visibility", () => {
  it("shows an ACTIVE tanker to anyone, even with no requester at all", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "ACTIVE" }) as never);
    const result = await tankerService.getTankerById("tanker-1");
    expect(result).toBeDefined();
  });

  it("throws 404 for a PENDING_APPROVAL tanker with no requester", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "PENDING_APPROVAL" }) as never
    );
    await expectAppError(tankerService.getTankerById("tanker-1"), 404);
  });

  it("throws 404 for a PENDING_APPROVAL tanker to a CUSTOMER", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "PENDING_APPROVAL" }) as never
    );
    await expectAppError(
      tankerService.getTankerById("tanker-1", { userId: "u", role: "CUSTOMER" }),
      404
    );
  });

  it("lets ADMIN see a PENDING_APPROVAL tanker", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "PENDING_APPROVAL" }) as never
    );
    const result = await tankerService.getTankerById("tanker-1", { userId: "u", role: "ADMIN" });
    expect(result).toBeDefined();
  });

  it("lets the OWNING supplier see their own PENDING_APPROVAL tanker", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "PENDING_APPROVAL", supplierId: "sup-1" }) as never
    );
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    const result = await tankerService.getTankerById("tanker-1", {
      userId: "user-sup-1",
      role: "SUPPLIER",
    });
    expect(result).toBeDefined();
  });

  it("hides retired tanker records from suppliers while retaining admin visibility", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "RETIRED" }) as never);
    await expectAppError(
      tankerService.getTankerById("tanker-1", { userId: "u", role: "SUPPLIER" }),
      404,
    );
    await expect(tankerService.getTankerById("tanker-1", { userId: "admin", role: "ADMIN" }))
      .resolves.toBeDefined();
  });

  it("hides a PENDING_APPROVAL tanker from a DIFFERENT supplier (404, not leaking existence)", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "PENDING_APPROVAL", supplierId: "sup-1" }) as never
    );
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue({
      id: "sup-OTHER",
      userId: "user-sup-2",
    } as never);
    await expectAppError(
      tankerService.getTankerById("tanker-1", { userId: "user-sup-2", role: "SUPPLIER" }),
      404
    );
  });
});

describe("tanker.service — setAvailability", () => {
  beforeEach(() => {
    mockSupplierRepo.findSupplierByUserId.mockResolvedValue(APPROVED_SUPPLIER as never);
    mockTankerRepo.updateTankerStatus.mockResolvedValue(fakeTanker() as never);
  });

  // The whole point of this guard: a supplier cannot flip a
  // never-approved or rejected tanker straight to ACTIVE themselves —
  // that would bypass admin approval entirely.
  it.each(["PENDING_APPROVAL", "REJECTED"] as const)(
    "blocks toggling availability while status is %s (409)",
    async (status) => {
      mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status }) as never);
      await expectAppError(tankerService.setAvailability("user-sup-1", "tanker-1", true), 409);
      expect(mockTankerRepo.updateTankerStatus).not.toHaveBeenCalled();
    }
  );

  it("allows ACTIVE -> INACTIVE (pausing)", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "ACTIVE" }) as never);
    await tankerService.setAvailability("user-sup-1", "tanker-1", false);
    expect(mockTankerRepo.updateTankerStatus).toHaveBeenCalledWith("tanker-1", "INACTIVE");
  });

  it("allows INACTIVE -> ACTIVE (resuming)", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "INACTIVE" }) as never);
    await tankerService.setAvailability("user-sup-1", "tanker-1", true);
    expect(mockTankerRepo.updateTankerStatus).toHaveBeenCalledWith("tanker-1", "ACTIVE");
  });

  it("throws 404 when the tanker belongs to a different supplier", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "ACTIVE", supplierId: "SOME_OTHER_SUPPLIER" }) as never
    );
    await expectAppError(tankerService.setAvailability("user-sup-1", "tanker-1", true), 404);
  });
});

describe("tanker.service — admin approve/reject", () => {
  beforeEach(() => {
    mockTankerRepo.updateTankerStatus.mockResolvedValue(fakeTanker() as never);
    mockTankerRepo.recordTankerApprovalDecision.mockResolvedValue(fakeTanker() as never);
    mockPricingService.getQuoteForPair.mockResolvedValue({
      pricingRuleId: "rule-1", capacityId: "cap-1", capacityLabel: "6000 L",
      waterTypeId: "wt-1", waterTypeName: "Drinking/Potable", tankerPrice: 1000,
      deliveryCharge: 0, totalAmount: 1000,
    });
  });

  it.each(["PENDING_APPROVAL", "REJECTED"] as const)(
    "approves a tanker from %s",
    async (status) => {
      mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status }) as never);
      await tankerService.approveTanker("tanker-1", "admin-user-1");
      expect(mockTankerRepo.recordTankerApprovalDecision).toHaveBeenCalledWith("tanker-1", "ACTIVE", "admin-user-1");
    }
  );

  it("throws 409 approving a tanker that's already ACTIVE", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "ACTIVE" }) as never);
    await expectAppError(tankerService.approveTanker("tanker-1", "admin-user-1"), 409);
  });

  it("requires an active tariff before activating a custom-capacity tanker", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "PENDING_APPROVAL", capacityId: "new-cap", waterTypeId: "wt-1" }) as never);
    mockPricingService.getQuoteForPair.mockRejectedValueOnce(new AppError("No active pricing is configured for this tanker option.", 409));
    await expectAppError(tankerService.approveTanker("tanker-1", "admin-user-1"), 409);
    expect(mockTankerRepo.recordTankerApprovalDecision).not.toHaveBeenCalled();
  });

  it("throws 404 approving a tanker that doesn't exist", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(null);
    await expectAppError(tankerService.approveTanker("tanker-1", "admin-user-1"), 404);
  });

  it("rejects a PENDING_APPROVAL tanker and passes the admin's notes through", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(
      fakeTanker({ status: "PENDING_APPROVAL" }) as never
    );
    await tankerService.rejectTanker("tanker-1", "Registration number looks fake", "admin-user-1");
    expect(mockTankerRepo.recordTankerApprovalDecision).toHaveBeenCalledWith(
      "tanker-1",
      "REJECTED",
      "admin-user-1",
      "Registration number looks fake"
    );
  });

  it("throws 409 rejecting a tanker that's already ACTIVE", async () => {
    mockTankerRepo.findTankerById.mockResolvedValue(fakeTanker({ status: "ACTIVE" }) as never);
    await expectAppError(tankerService.rejectTanker("tanker-1", "reason", "admin-user-1"), 409);
  });
});

describe("tanker.service — browseTankers (public visibility floor)", () => {
  // Defense in depth: no matter what filters a caller sends, public
  // browsing must always force status=ACTIVE and
  // requireApprovedActiveSupplier=true at the repository layer — this is
  // what keeps pending/rejected/paused tankers and suspended suppliers out
  // of customer-facing search results.
  it("always forces status=ACTIVE and requireApprovedActiveSupplier=true regardless of input", async () => {
    mockTankerRepo.listTankers.mockResolvedValue({ items: [], totalCount: 0 } as never);

    await tankerService.browseTankers({
      page: 1,
      limit: 20,
      skip: 0,
      take: 20,
    });

    expect(mockTankerRepo.listTankers).toHaveBeenCalledWith(
      expect.objectContaining({ status: "ACTIVE", requireApprovedActiveSupplier: true })
    );
  });
});
