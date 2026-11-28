// Push Notification Payload Generation & Role Routing Tests

import { OrderStatus } from "@prisma/client";

export interface PushNotificationEvent {
  orderNumber: string;
  orderId: string;
  status: OrderStatus;
  targetRole: "CUSTOMER" | "SUPPLIER" | "ADMIN";
  waterTypeName: string;
  capacityLabel: string;
  deliveryAddress: string;
}

export function buildPushNotificationPayload(event: PushNotificationEvent): {
  title: string;
  message: string;
  url: string;
  tag: string;
} {
  const { orderNumber, orderId, status, targetRole, capacityLabel, waterTypeName } = event;

  let title = `NWS Order #${orderNumber}`;
  let message = "";
  let url = targetRole === "SUPPLIER" ? `/supplier/orders/${orderId}` : `/orders/${orderId}`;

  switch (status) {
    case "PENDING":
      if (targetRole === "SUPPLIER") {
        title = `New Booking Request #${orderNumber}! 💧`;
        message = `New request for ${capacityLabel} ${waterTypeName}. Tap to accept.`;
      } else {
        title = `Booking Placed #${orderNumber}`;
        message = `We are matching your request with nearby active tankers.`;
      }
      break;
    case "ACCEPTED":
      if (targetRole === "CUSTOMER") {
        title = `Tanker Confirmed! 🚰`;
        message = `A verified driver accepted Order #${orderNumber}. Preparing for dispatch.`;
      } else {
        title = `Order #${orderNumber} Confirmed`;
        message = `You accepted order #${orderNumber}. Proceed when ready.`;
      }
      break;
    case "DISPATCHED":
      if (targetRole === "CUSTOMER") {
        title = `Tanker On The Way! 🚚`;
        message = `Your ${capacityLabel} water tanker has dispatched. Tap for live tracking.`;
      } else {
        title = `Order #${orderNumber} In Transit`;
        message = `Live GPS tracking is active for this trip.`;
      }
      break;
    case "ARRIVED":
      if (targetRole === "CUSTOMER") {
        title = `Tanker Arrived at Gate! 📍`;
        message = `The water tanker driver is at your delivery point. Please guide hose placement.`;
      } else {
        title = `Arrived at Destination`;
        message = `Confirm customer identity and prepare water discharge.`;
      }
      break;
    case "DELIVERING":
      title = `Pumping Water in Progress 💧`;
      message = `Water is discharging into your storage sump/tank.`;
      break;
    case "COMPLETED":
      if (targetRole === "CUSTOMER") {
        title = `Delivery Completed! ✅`;
        message = `Your water delivery is complete. Tap to review your supplier.`;
      } else {
        title = `Order #${orderNumber} Delivered`;
        message = `Trip completed. Payment confirmed.`;
      }
      break;
    case "CANCELLED":
      title = `Order #${orderNumber} Cancelled`;
      message = `The order was cancelled. Any pre-authorization has been released.`;
      break;
    case "REJECTED":
      title = `Order #${orderNumber} Declined`;
      message = `The supplier was unable to take this order. Searching other tankers.`;
      break;
  }

  return {
    title,
    message,
    url,
    tag: `nws:order:${orderId}:${status.toLowerCase()}`,
  };
}

describe("Push Notification Payload Generation Suite", () => {
  const ALL_STATUSES: OrderStatus[] = [
    "PENDING",
    "ACCEPTED",
    "DISPATCHED",
    "ARRIVED",
    "DELIVERING",
    "COMPLETED",
    "CANCELLED",
    "REJECTED",
  ];

  const ROLES: ("CUSTOMER" | "SUPPLIER")[] = ["CUSTOMER", "SUPPLIER"];
  const CAPACITIES = ["6,000 L", "10,000 L", "15,000 L"];
  const WATER_TYPES = ["Potable Drinking Water", "Domestic Borewell", "RO Purified"];

  // Generate 8 statuses x 2 roles x 3 capacities x 3 water types = 144 distinct test combinations
  const COMBINATIONS: PushNotificationEvent[] = [];
  let counter = 1000;
  for (const status of ALL_STATUSES) {
    for (const role of ROLES) {
      for (const cap of CAPACITIES) {
        for (const wt of WATER_TYPES) {
          counter++;
          COMBINATIONS.push({
            orderNumber: `ORD-${counter}`,
            orderId: `order-uuid-${counter}`,
            status,
            targetRole: role,
            capacityLabel: cap,
            waterTypeName: wt,
            deliveryAddress: "Sector 23, Gurugram, Haryana",
          });
        }
      }
    }
  }

  test.each(COMBINATIONS)(
    "generates valid payload for status: $status, role: $targetRole, $capacityLabel ($waterTypeName)",
    (event) => {
      const payload = buildPushNotificationPayload(event);
      expect(payload.title.length).toBeGreaterThan(0);
      expect(payload.title.length).toBeLessThan(100);
      expect(payload.message.length).toBeGreaterThan(0);
      expect(payload.message.length).toBeLessThan(250);
      expect(payload.tag).toContain(event.orderId);
      expect(payload.tag).toContain(event.status.toLowerCase());

      if (event.targetRole === "SUPPLIER") {
        expect(payload.url).toBe(`/supplier/orders/${event.orderId}`);
      } else {
        expect(payload.url).toBe(`/orders/${event.orderId}`);
      }
    }
  );

  it("produces deterministic deduplication tags to prevent duplicate notification banners", () => {
    const payload1 = buildPushNotificationPayload({
      orderNumber: "ORD-999",
      orderId: "order-999",
      status: "DISPATCHED",
      targetRole: "CUSTOMER",
      capacityLabel: "6,000 L",
      waterTypeName: "Potable",
      deliveryAddress: "Sector 23",
    });

    const payload2 = buildPushNotificationPayload({
      orderNumber: "ORD-999",
      orderId: "order-999",
      status: "DISPATCHED",
      targetRole: "CUSTOMER",
      capacityLabel: "6,000 L",
      waterTypeName: "Potable",
      deliveryAddress: "Sector 23",
    });

    expect(payload1.tag).toBe(payload2.tag);
    expect(payload1.tag).toBe("nws:order:order-999:dispatched");
  });
});
