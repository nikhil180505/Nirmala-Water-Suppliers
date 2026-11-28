import * as supplierRepo from "../../src/repositories/supplier.repository";
import * as reviewRepo from "../../src/repositories/review.repository";
import { listSuppliersForAdmin } from "../../src/services/supplier.service";

describe("admin supplier list loading", () => {
  afterEach(() => jest.restoreAllMocks());

  it("loads all page ratings in one grouped query instead of one query per supplier", async () => {
    const createdAt = new Date("2026-11-10T08:00:00.000Z");
    const suppliers = ["supplier-a", "supplier-b"].map((id) => ({
      id,
      userId: `user-${id}`,
      businessName: id,
      verificationStatus: "APPROVED" as const,
      isAvailable: true,
      verificationNotes: null,
      createdAt,
      latitude: 23.2,
      longitude: 77.4,
      user: { email: null, phone: null, status: "ACTIVE" as const },
    }));
    jest.spyOn(supplierRepo, "listSuppliers").mockResolvedValue({ items: suppliers as any, totalCount: 2 });
    const groupedRatings = jest.spyOn(reviewRepo, "getSupplierRatingSummaries").mockResolvedValue(new Map([
      ["supplier-a", { averageRating: 4.5, totalReviews: 8 }],
    ]));
    const perSupplierRating = jest.spyOn(reviewRepo, "getSupplierRatingSummary");

    const result = await listSuppliersForAdmin({ page: 1, limit: 20, skip: 0, take: 20 });

    expect(groupedRatings).toHaveBeenCalledWith(["supplier-a", "supplier-b"]);
    expect(perSupplierRating).not.toHaveBeenCalled();
    expect(result.items.map((supplier) => supplier.rating)).toEqual([
      { averageRating: 4.5, totalReviews: 8 },
      { averageRating: 0, totalReviews: 0 },
    ]);
  });
});
