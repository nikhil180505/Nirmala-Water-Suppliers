import type { Tanker } from "./tanker";
import type { Address } from "./address";
import type { Review } from "./review";

// Mirrors backend/prisma/schema.prisma's OrderStatus enum.
export type OrderStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "CANCELLED"
  | "DISPATCHED"
  | "ARRIVED"
  | "DELIVERING"
  | "COMPLETED";

export interface Payment {
  id: string;
  method: "COD" | "ONLINE";
  status: "PENDING" | "COMPLETED" | "FAILED" | "REFUNDED";
  amount: string; // Decimal
  paidAt?: string | null;
  confirmedBy?: string | null;
}

export interface OrderStatusHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface OrderCustomer {
  name: string;
  user: {
    phone: string | null;
    email: string | null;
  };
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  supplierId: string;
  tankerId: string;
  addressId: string;
  deliveryAddressSnapshot: string;
  deliveryLandmarkSnapshot: string | null;
  deliveryLatitudeSnapshot: string;
  deliveryLongitudeSnapshot: string;
  deliveryLocationAccuracyMetersSnapshot: string | null;
  deliveryLocationCapturedAtSnapshot: string | null;
  customerNote: string | null;
  requestId: string | null;
  status: OrderStatus;
  tankerPriceSnapshot: string; // Decimal
  deliveryCharge: string; // Decimal
  totalAmount: string; // Decimal
  scheduledDeliveryAt: string | null;
  deliveredAt: string | null;
  completedAt?: string | null;
  completedByUserId?: string | null;
  premiumPaymentTermDaysSnapshot?: number | null;
  paymentDueAt?: string | null;
  premiumDeliveryCharge?: {
    id: string;
    totalAmount: string;
    dueAt: string;
    deliveredAt: string;
    quantityLiters: number;
    allocations: { amount: string }[];
    invoice: { id: string; invoiceNumber: string } | null;
  } | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
  tanker: Tanker;
  address: Address;
  payment: Payment | null;
  statusHistory: OrderStatusHistoryEntry[];
  review: Review | null;
  customer: OrderCustomer;
  queueEstimate?: {
    position: number;
    estimatedTankerAvailabilityMinutes: number | null;
    estimatedArrivalAt: null;
    etaAvailable: false;
    message: string;
  };
}

export interface CreateOrderInput {
  tankerId: string;
  addressId: string;
  scheduledDeliveryAt?: string;
  customerNote?: string;
}
