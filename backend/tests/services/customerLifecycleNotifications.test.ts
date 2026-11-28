import { prisma } from "../../src/config/prisma";
import { createOrderWithPayment, updateOrderStatus } from "../../src/repositories/order.repository";
import { pushNotificationService } from "../../src/services/pushNotification.service";

describe("Customer Lifecycle Notifications (4 Events) Suite", () => {
  let customerUser: { id: string };
  let supplierUser: { id: string };
  let customerProfile: { id: string };
  let supplierProfile: { id: string };
  let tanker: { id: string };
  let address: { id: string };
  let capacity: { id: string };
  let waterType: { id: string };

  const pushedMessages: Array<{ userId: string; payload: unknown }> = [];

  beforeAll(async () => {
    // Clean up any stale records from prior runs
    await prisma.user.deleteMany({
      where: { phone: { in: ["+919888800001", "+919888800002"] } },
    });

    // Spy on push notification delivery
    jest.spyOn(pushNotificationService, "sendToUser").mockImplementation(async (userId, payload) => {
      pushedMessages.push({ userId, payload });
      return {
        userId,
        targetCount: 1,
        successCount: 1,
        failureCount: 0,
        provider: "standard-service-worker",
        timestamp: new Date().toISOString(),
      };
    });

    // Create test customer & supplier
    customerUser = await prisma.user.create({
      data: {
        phone: "+919888800001",
        passwordHash: "hash",
        role: "CUSTOMER",
        customerProfile: { create: { name: "Notification Test Customer" } },
      },
    });
    customerProfile = (await prisma.customerProfile.findUnique({ where: { userId: customerUser.id } }))!;

    supplierUser = await prisma.user.create({
      data: {
        phone: "+919888800002",
        passwordHash: "hash",
        role: "SUPPLIER",
        supplierProfile: {
          create: {
            businessName: "Notification Test Supplier",
            verificationStatus: "APPROVED",
            isAvailable: true,
            latitude: 28.4595,
            longitude: 77.0266,
          },
        },
      },
    });
    supplierProfile = (await prisma.supplierProfile.findUnique({ where: { userId: supplierUser.id } }))!;

    address = await prisma.address.create({
      data: {
        customerId: customerProfile.id,
        label: "Home",
        formattedAddress: "Sector 14, Gurugram",
        latitude: 28.4601,
        longitude: 77.0270,
      },
    });

    capacity = (await prisma.tankerCapacity.findFirst()) || (await prisma.tankerCapacity.create({
      data: { capacityLiters: 6000, label: "6,000 L", isActive: true },
    }));

    waterType = (await prisma.waterType.findFirst()) || (await prisma.waterType.create({
      data: { name: "Drinking Water", description: "Potable", isActive: true },
    }));

    tanker = await prisma.tanker.create({
      data: {
        supplierId: supplierProfile.id,
        capacityId: capacity.id,
        waterTypeId: waterType.id,
        registrationNumber: "HR26NOTIF01",
        price: 1200,
        status: "ACTIVE",
      },
    });
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({
      where: { userId: { in: [customerUser.id, supplierUser.id] } },
    });
    await prisma.orderStatusHistory.deleteMany({
      where: { order: { customerId: customerProfile.id } },
    });
    await prisma.payment.deleteMany({
      where: { order: { customerId: customerProfile.id } },
    });
    await prisma.orderLiveLocation.deleteMany({
      where: { order: { customerId: customerProfile.id } },
    });
    await prisma.order.deleteMany({ where: { customerId: customerProfile.id } });
    if (tanker) await prisma.tanker.deleteMany({ where: { id: tanker.id } });
    if (address) await prisma.address.deleteMany({ where: { id: address.id } });
    if (customerProfile) await prisma.customerProfile.deleteMany({ where: { id: customerProfile.id } });
    if (supplierProfile) await prisma.supplierProfile.deleteMany({ where: { id: supplierProfile.id } });
    await prisma.user.deleteMany({ where: { id: { in: [customerUser.id, supplierUser.id] } } });
  });

  beforeEach(async () => {
    pushedMessages.length = 0;
    await prisma.notification.deleteMany({
      where: { userId: { in: [customerUser.id, supplierUser.id] } },
    });
    await prisma.orderStatusHistory.deleteMany({
      where: { order: { customerId: customerProfile.id } },
    });
    await prisma.payment.deleteMany({
      where: { order: { customerId: customerProfile.id } },
    });
    await prisma.orderLiveLocation.deleteMany({
      where: { order: { customerId: customerProfile.id } },
    });
    await prisma.order.deleteMany({ where: { customerId: customerProfile.id } });
  });

  function createTestOrder(suffix: string) {
    return createOrderWithPayment(
      {
        orderNumber: `ORD-NOTIF-${suffix}`,
        customerId: customerProfile.id,
        supplierId: supplierProfile.id,
        tankerId: tanker.id,
        addressId: address.id,
        deliveryAddressSnapshot: "Sector 14, Gurugram",
        deliveryLatitudeSnapshot: 28.4601,
        deliveryLongitudeSnapshot: 77.0270,
        tankerPriceSnapshot: 1200,
        deliveryCharge: 300,
        totalAmount: 1500,
        paymentMethod: "COD",
      },
      customerUser.id
    );
  }

  it("Event 1: emits booking confirmed notification with delivery window on creation", async () => {
    const order = await createTestOrder("1");

    const notifications = await prisma.notification.findMany({
      where: { userId: customerUser.id, dedupeKey: `order:${order.id}:event:BOOKING_CONFIRMED` },
    });

    expect(notifications.length).toBe(1);
    expect(notifications[0].type).toBe("BOOKING_CONFIRMED");
    expect(notifications[0].title).toContain("Booking Confirmed");
    expect(notifications[0].message).toContain("Estimated delivery window");

    const customerPush = pushedMessages.find((p) => p.userId === customerUser.id);
    expect(customerPush).toBeDefined();
    expect((customerPush?.payload as { url?: string }).url).toBe(`/orders/${order.id}`);
  });

  it("Event 2: emits supplier accepted notification when order is accepted", async () => {
    const order = await createTestOrder("2");

    await updateOrderStatus(order.id, {
      fromStatus: "PENDING",
      status: "ACCEPTED",
      changedByUserId: supplierUser.id,
      note: "Accepted",
    });

    const notifications = await prisma.notification.findMany({
      where: { userId: customerUser.id, dedupeKey: `order:${order.id}:event:SUPPLIER_ACCEPTED` },
    });

    expect(notifications.length).toBe(1);
    expect(notifications[0].type).toBe("SUPPLIER_ACCEPTED");
    expect(notifications[0].title).toBe("Supplier Accepted Your Request");
    expect(notifications[0].message).toContain("accepted your water delivery request");

    const push = pushedMessages.find(
      (p) =>
        p.userId === customerUser.id &&
        (p.payload as { data?: { eventType?: string } }).data?.eventType === "SUPPLIER_ACCEPTED"
    );
    expect(push).toBeDefined();
    expect((push?.payload as { url?: string }).url).toBe(`/orders/${order.id}`);
  });

  it("Event 3: emits tanker arrived notification instructing customer to be ready", async () => {
    const order = await createTestOrder("3");

    await updateOrderStatus(order.id, {
      fromStatus: "PENDING",
      status: "ACCEPTED",
      changedByUserId: supplierUser.id,
    });
    await updateOrderStatus(order.id, {
      fromStatus: "ACCEPTED",
      status: "DISPATCHED",
      changedByUserId: supplierUser.id,
    });
    await updateOrderStatus(order.id, {
      fromStatus: "DISPATCHED",
      status: "ARRIVED",
      changedByUserId: supplierUser.id,
      note: "Arrived",
    });

    const notifications = await prisma.notification.findMany({
      where: { userId: customerUser.id, dedupeKey: `order:${order.id}:event:TANKER_ARRIVED` },
    });

    expect(notifications.length).toBe(1);
    expect(notifications[0].type).toBe("TANKER_ARRIVED");
    expect(notifications[0].title).toBe("Tanker Arrived at Delivery Location");
    expect(notifications[0].message).toContain("Please be ready to receive it");

    const push = pushedMessages.find(
      (p) =>
        p.userId === customerUser.id &&
        (p.payload as { data?: { eventType?: string } }).data?.eventType === "TANKER_ARRIVED"
    );
    expect(push).toBeDefined();
    expect((push?.payload as { message?: string }).message).toContain("Please be ready to receive");
  });

  it("Event 4: emits delivery completed notification", async () => {
    const order = await createTestOrder("4");

    await updateOrderStatus(order.id, {
      fromStatus: "PENDING",
      status: "ACCEPTED",
      changedByUserId: supplierUser.id,
    });
    await updateOrderStatus(order.id, {
      fromStatus: "ACCEPTED",
      status: "DISPATCHED",
      changedByUserId: supplierUser.id,
    });
    await updateOrderStatus(order.id, {
      fromStatus: "DISPATCHED",
      status: "ARRIVED",
      changedByUserId: supplierUser.id,
    });
    await updateOrderStatus(order.id, {
      fromStatus: "ARRIVED",
      status: "DELIVERING",
      changedByUserId: supplierUser.id,
    });
    await updateOrderStatus(order.id, {
      fromStatus: "DELIVERING",
      status: "COMPLETED",
      changedByUserId: supplierUser.id,
      note: "Completed",
    });

    const notifications = await prisma.notification.findMany({
      where: { userId: customerUser.id, dedupeKey: `order:${order.id}:event:DELIVERY_COMPLETED` },
    });

    expect(notifications.length).toBe(1);
    expect(notifications[0].type).toBe("DELIVERY_COMPLETED");
    expect(notifications[0].title).toBe("Water Delivery Completed");
    expect(notifications[0].message).toContain("Thank you for choosing Nirmala Water Supplier");
  });

  it("suppresses duplicate notifications on repeated or retried status transitions", async () => {
    const order = await createTestOrder("5");

    await updateOrderStatus(order.id, {
      fromStatus: "PENDING",
      status: "ACCEPTED",
      changedByUserId: supplierUser.id,
    });

    // Explicitly attempt duplicate insert with same dedupeKey
    await prisma.notification.createMany({
      data: [
        {
          userId: customerUser.id,
          title: "Supplier Accepted Your Request",
          message: "Duplicate attempt",
          type: "SUPPLIER_ACCEPTED",
          dedupeKey: `order:${order.id}:event:SUPPLIER_ACCEPTED`,
        },
      ],
      skipDuplicates: true,
    });

    const count = await prisma.notification.count({
      where: { userId: customerUser.id, dedupeKey: `order:${order.id}:event:SUPPLIER_ACCEPTED` },
    });
    expect(count).toBe(1);
  });
});
