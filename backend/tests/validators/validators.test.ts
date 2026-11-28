import { createAddressSchema, updateAddressSchema } from "../../src/validators/address.validators";
import { listAllOrdersQuerySchema, listCustomersQuerySchema } from "../../src/validators/admin.validators";
import { loginSchema, registerSchema } from "../../src/validators/auth.validators";
import {
  cancelOrderSchema,
  adminCompleteOrderSchema,
  completeOrderSchema,
  createOrderSchema,
  listSupplierOrdersQuerySchema,
  updatePaymentMethodSchema,
} from "../../src/validators/order.validators";
import { createReviewSchema } from "../../src/validators/review.validators";
import { createTankerRequestSchema } from "../../src/validators/tankerRequest.validators";
import {
  createCapacitySchema,
  createTankerSchema,
  listTankersQuerySchema,
  marketplaceOptionsQuerySchema,
  updateTankerSchema,
} from "../../src/validators/tanker.validators";
import { reorderPhotosSchema } from "../../src/validators/tankerPhoto.validators";
import { updateSupplierProfileSchema } from "../../src/validators/supplier.validators";

const uuid = "123e4567-e89b-42d3-a456-426614174000";

describe("authentication request schemas", () => {
  it.each(["CUSTOMER", "SUPPLIER"])("accepts public registration for %s", (role) => {
    expect(registerSchema.safeParse({ body: { phone: "+91 98765 43210", password: "password123", role, name: "Person" } }).success).toBe(true);
  });

  it.each([
    { email: "not-an-email", phone: "+91 98765 43210", password: "password123", role: "CUSTOMER", name: "Person" },
    { email: "person@example.com", password: "short", role: "CUSTOMER", name: "Person" },
    { email: "person@example.com", password: "password123", role: "ADMIN", name: "Person" },
    { email: "person@example.com", password: "password123", role: "CUSTOMER", name: "P" },
    { phone: "123", password: "password123", role: "CUSTOMER", name: "Person" },
    { phone: "+91 12345 67890", password: "password123", role: "CUSTOMER", name: "Person" },
    { email: "not-an-email", phone: "+91 98765 43210", password: "password123", role: "CUSTOMER", name: "Person" },
  ])("rejects invalid registration payload %#", (body) => {
    expect(registerSchema.safeParse({ body }).success).toBe(false);
  });

  it("accepts a valid login payload", () => {
    expect(loginSchema.safeParse({ body: { identifier: "+91 98765 43210", password: "x" } }).success).toBe(true);
    expect(loginSchema.safeParse({ body: { email: "person@example.com", password: "x" } }).success).toBe(true);
  });

  it("allows email-free registration and normalizes the required phone", () => {
    const parsed = registerSchema.safeParse({ body: { phone: "98765 43210", password: "password123", role: "CUSTOMER", name: "Person" } });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.body.phone).toBe("+919876543210");
  });

  it.each([
    { identifier: "+91 12345 67890", password: "x" },
    { identifier: "bad", password: "secret" },
    { identifier: "+91 98765 43210", password: "" },
  ])("rejects invalid login payload %#", (body) => {
    expect(loginSchema.safeParse({ body }).success).toBe(false);
  });
});

describe("address request schemas", () => {
  it("coerces coordinate strings and accepts geographic boundary values", () => {
    const result = createAddressSchema.safeParse({
      body: { label: "Home", formattedAddress: "42 Example Road", latitude: "90", longitude: "-180" },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.body).toMatchObject({ latitude: 90, longitude: -180 });
  });

  it.each([
    { latitude: 90.01, longitude: 0 },
    { latitude: 0, longitude: -180.01 },
    { latitude: "north", longitude: 0 },
  ])("rejects out-of-range or nonnumeric coordinates %#", ({ latitude, longitude }) => {
    expect(createAddressSchema.safeParse({ body: { label: "Home", formattedAddress: "42 Example Road", latitude, longitude } }).success).toBe(false);
  });

  it("rejects an empty address update", () => {
    expect(updateAddressSchema.safeParse({ params: { id: uuid }, body: {} }).success).toBe(false);
  });

  it("rejects a malformed address identifier", () => {
    expect(updateAddressSchema.safeParse({ params: { id: "address-1" }, body: { label: "Work" } }).success).toBe(false);
  });
});

describe("tanker request schemas", () => {
  it("accepts valid tanker creation without a supplier-controlled price", () => {
    expect(createTankerSchema.safeParse({ body: { registrationNumber: "AB123", capacityId: uuid, waterTypeId: uuid } }).success).toBe(true);
    expect(createTankerSchema.safeParse({ body: { registrationNumber: "AB123", capacityLiters: 13750, waterTypeId: uuid } }).success).toBe(true);
    expect(createTankerSchema.safeParse({ body: { registrationNumber: "AB123", capacityLiters: 0, waterTypeId: uuid } }).success).toBe(false);
    expect(createTankerSchema.safeParse({ body: { registrationNumber: "AB123", capacityId: uuid, capacityLiters: 13750, waterTypeId: uuid } }).success).toBe(false);
  });

  it("rejects supplier attempts to set prices through create or update", () => {
    expect(createTankerSchema.safeParse({ body: { registrationNumber: "AB123", capacityId: uuid, waterTypeId: uuid, price: "1200" } }).success).toBe(false);
    expect(updateTankerSchema.safeParse({ params: { id: uuid }, body: { price: 1 } }).success).toBe(false);
  });

  it("rejects an empty tanker update", () => {
    expect(updateTankerSchema.safeParse({ params: { id: uuid }, body: {} }).success).toBe(false);
  });

  it("rejects a browse query whose minimum price exceeds its maximum", () => {
    expect(listTankersQuerySchema.safeParse({ query: { minPrice: "100", maxPrice: "50" } }).success).toBe(false);
  });

  it("accepts a bounded public browse query", () => {
    expect(listTankersQuerySchema.safeParse({ query: { minPrice: "0", maxPrice: "1000", sortBy: "price_asc", page: "2" } }).success).toBe(true);
  });

  it("validates location-scoped marketplace option coordinates", () => {
    expect(marketplaceOptionsQuerySchema.safeParse({ query: { latitude: "22.7", longitude: "75.8" } }).success).toBe(true);
    expect(marketplaceOptionsQuerySchema.safeParse({ query: { latitude: "91", longitude: "75.8" } }).success).toBe(false);
  });

  it.each(["0", "-10", "1.5", "abc"])("rejects invalid capacity liters %s", (liters) => {
    expect(createCapacitySchema.safeParse({ body: { label: "5000 L", liters } }).success).toBe(false);
  });
});

describe("order request schemas", () => {
  it("accepts valid booking identifiers", () => {
    expect(createOrderSchema.safeParse({ body: { tankerId: uuid, addressId: uuid } }).success).toBe(true);
  });

  it("strips legacy site and vehicle access details from direct bookings", () => {
    const parsed = createOrderSchema.parse({ body: {
      tankerId: uuid, addressId: uuid, customerNote: "Gate instructions", storageType: "Sump",
      hoseDistanceMeters: 30, roadAccessType: "Narrow road",
    } });
    expect(parsed.body).toEqual({ tankerId: uuid, addressId: uuid });
  });

  it("rejects malformed booking identifiers", () => {
    expect(createOrderSchema.safeParse({ body: { tankerId: "tank-1", addressId: uuid } }).success).toBe(false);
  });

  it("rejects scheduled delivery in the past", () => {
    expect(createOrderSchema.safeParse({ body: { tankerId: uuid, addressId: uuid, scheduledDeliveryAt: "2000-01-01T00:00:00Z" } }).success).toBe(false);
  });

  it("accepts valid GPS boundary coordinates after coercion", () => {
    expect(completeOrderSchema.safeParse({ params: { id: uuid }, body: { latitude: "-90", longitude: "180" } }).success).toBe(true);
  });

  it.each([
    { latitude: 90.1, longitude: 0 },
    { latitude: 0, longitude: -180.1 },
    { latitude: "nope", longitude: 0 },
  ])("rejects invalid completion coordinates %#", (body) => {
    expect(completeOrderSchema.safeParse({ params: { id: uuid }, body }).success).toBe(false);
  });

  it("accepts an admin completion override with an optional audit reason", () => {
    expect(adminCompleteOrderSchema.safeParse({ params: { id: uuid }, body: { confirmedDelivery: true } }).success).toBe(true);
    expect(adminCompleteOrderSchema.safeParse({ params: { id: uuid }, body: { confirmedDelivery: true, reason: "Customer confirmed delivery" } }).success).toBe(true);
    expect(adminCompleteOrderSchema.safeParse({ params: { id: uuid }, body: { confirmedDelivery: true, reason: "x".repeat(501) } }).success).toBe(false);
    expect(adminCompleteOrderSchema.safeParse({ params: { id: uuid }, body: { reason: "Customer confirmed delivery" } }).success).toBe(false);
  });

  it("accepts a supported payment method", () => {
    expect(updatePaymentMethodSchema.safeParse({ params: { id: uuid }, body: { method: "ONLINE" } }).success).toBe(true);
  });

  it("rejects unsupported payment methods", () => {
    expect(updatePaymentMethodSchema.safeParse({ params: { id: uuid }, body: { method: "CARD" } }).success).toBe(false);
  });

  it("rejects an invalid cancellation reason", () => {
    expect(cancelOrderSchema.safeParse({ params: { id: uuid }, body: { reason: "no" } }).success).toBe(false);
  });

  it("rejects invalid supplier order status filters", () => {
    expect(listSupplierOrdersQuerySchema.safeParse({ query: { status: "UNKNOWN" } }).success).toBe(false);
  });
});

describe("review and request schemas", () => {
  it.each([1, 2, 3, 4, 5])("accepts rating %i", (rating) => {
    expect(createReviewSchema.safeParse({ body: { orderId: uuid, rating } }).success).toBe(true);
  });

  it.each([0, 6, 2.5])("rejects rating %s", (rating) => {
    expect(createReviewSchema.safeParse({ body: { orderId: uuid, rating } }).success).toBe(false);
  });

  it("accepts an online tanker request", () => {
    expect(createTankerRequestSchema.safeParse({ body: { capacityId: uuid, waterTypeId: uuid, addressId: uuid, paymentMethod: "ONLINE" } }).success).toBe(true);
  });

  it("accepts a bounded bulk quantity and rejects zero, fractional, or excessive quantities", () => {
    const base = { capacityId: uuid, waterTypeId: uuid, addressId: uuid };
    expect(createTankerRequestSchema.safeParse({ body: { ...base, quantity: 5, idempotencyKey: uuid } }).success).toBe(true);
    expect(createTankerRequestSchema.safeParse({ body: { ...base, quantity: 5 } }).success).toBe(false);
    for (const quantity of [0, 1.5, 21]) expect(createTankerRequestSchema.safeParse({ body: { ...base, quantity } }).success).toBe(false);
  });

  it("strips legacy site and vehicle access details from tanker requests", () => {
    const base = { capacityId: uuid, waterTypeId: uuid, addressId: uuid };
    const parsed = createTankerRequestSchema.parse({ body: {
      ...base, customerNote: "Use the east gate", storageType: "Underground sump",
      hoseDistanceMeters: 30, roadAccessType: "Moderate",
    } });
    expect(parsed.body).toEqual({ ...base, quantity: 1 });
  });

  it("rejects an unsupported tanker request payment method", () => {
    expect(createTankerRequestSchema.safeParse({ body: { capacityId: uuid, waterTypeId: uuid, addressId: uuid, paymentMethod: "CARD" } }).success).toBe(false);
  });
});

describe("supplier, photo, and admin schemas", () => {
  it("requires supplier coordinates to be supplied together", () => {
    expect(updateSupplierProfileSchema.safeParse({ body: { businessName: "Water Co", latitude: 22 } }).success).toBe(false);
  });

  it("accepts supplier coordinates together", () => {
    expect(updateSupplierProfileSchema.safeParse({ body: { businessName: "Water Co", latitude: "22", longitude: "75" } }).success).toBe(true);
  });

  it("rejects invalid coordinates in supplier profile", () => {
    expect(updateSupplierProfileSchema.safeParse({ body: { businessName: "Water Co", latitude: 91, longitude: 75 } }).success).toBe(false);
  });

  it("accepts a nonempty ordered photo list", () => {
    expect(reorderPhotosSchema.safeParse({ params: { id: uuid }, body: { photoIds: [uuid] } }).success).toBe(true);
  });

  it("rejects an empty photo list", () => {
    expect(reorderPhotosSchema.safeParse({ params: { id: uuid }, body: { photoIds: [] } }).success).toBe(false);
  });

  it("rejects malformed photo identifiers", () => {
    expect(reorderPhotosSchema.safeParse({ params: { id: uuid }, body: { photoIds: ["photo-1"] } }).success).toBe(false);
  });

  it("coerces admin pagination values", () => {
    expect(listCustomersQuerySchema.safeParse({ query: { page: "2", limit: "25" } }).success).toBe(true);
  });

  it("rejects nonpositive admin pagination values", () => {
    expect(listCustomersQuerySchema.safeParse({ query: { page: "0" } }).success).toBe(false);
  });

  it("rejects an invalid admin order status", () => {
    expect(listAllOrdersQuerySchema.safeParse({ query: { status: "UNKNOWN" } }).success).toBe(false);
  });
});
