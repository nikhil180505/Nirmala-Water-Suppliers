import { listBroadcastRequests } from "../../src/services/admin.service";
import * as tankerRequestRepo from "../../src/repositories/tankerRequest.repository";

describe("Admin Broadcast Requests Service", () => {
  it("formats items, returns counts and pagination meta", async () => {
    const mockRequest = {
      id: "req-1",
      requestNumber: "REQ-0001",
      status: "SEARCHING" as const,
      customerId: "cust-1",
      customer: {
        id: "cust-1",
        name: "Test Customer",
        user: { phone: "+919876543210", email: "cust@example.com" },
      },
      addressId: "addr-1",
      deliveryAddressSnapshot: "123 Main St",
      deliveryLandmarkSnapshot: "Opposite park",
      deliveryLatitudeSnapshot: "19.076000",
      deliveryLongitudeSnapshot: "72.877700",
      capacity: { id: "cap-1", liters: 6000 },
      waterType: { id: "wt-1", name: "Drinking Water" },
      tankerPriceSnapshot: "5000.00",
      deliveryChargeSnapshot: "250.00",
      paymentMethod: "COD" as const,
      premiumPaymentTermDaysSnapshot: null,
      expiresAt: new Date(),
      createdAt: new Date(),
      acceptedSupplier: null,
      acceptedTanker: null,
      order: null,
      offers: [{ id: "off-1", supplierId: "sup-1", tankerId: "tnk-1", status: "PENDING" as const }],
    };

    jest.spyOn(tankerRequestRepo, "listAllTankerRequests").mockResolvedValueOnce({
      items: [mockRequest as any],
      totalCount: 1,
      counts: {
        queued: 1,
        accepted: 0,
        expired: 0,
        cancelled: 0,
        total: 1,
      },
    });

    const result = await listBroadcastRequests({
      status: "SEARCHING",
      page: 1,
      limit: 10,
      skip: 0,
      take: 10,
    });

    expect(result.counts.queued).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].requestNumber).toBe("REQ-0001");
    expect(result.items[0].deliveryLatitudeSnapshot).toBe(19.076);
    expect(result.items[0].totalAmount).toBe(5250);
    expect(result.items[0].activeOffersCount).toBe(1);
    expect(result.meta.page).toBe(1);
  });
});
