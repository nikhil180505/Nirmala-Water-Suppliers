import type { Payment, OrderStatus } from "./order";

export type TankerRequestStatus = "SEARCHING" | "ACCEPTED" | "EXPIRED" | "CANCELLED";
export type TankerRequestOfferStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
export type PaymentMethod = "COD" | "ONLINE";

export interface IncomingOffer {
  id: string;
  supplierId: string;
  tankerId: string;
  status: TankerRequestOfferStatus;
  responseExpiresAt: string;
  distanceKm: string | null;
  request: {
    id: string;
    requestNumber: string;
    expiresAt: string;
    paymentMethod: PaymentMethod;
    tankerPriceSnapshot: string | null;
    deliveryChargeSnapshot: string | null;
    pricingRuleIdSnapshot: string | null;
    pricingCapacityLabelSnapshot: string | null;
    pricingWaterTypeNameSnapshot: string | null;
    deliveryAddressSnapshot: string;
    deliveryLandmarkSnapshot: string | null;
    deliveryLatitudeSnapshot: string;
    deliveryLongitudeSnapshot: string;
    deliveryLocationAccuracyMetersSnapshot: string | null;
    deliveryLocationCapturedAtSnapshot: string | null;
    customerNote: string | null;
    capacity: { label: string };
    waterType: { name: string };
  };
  tanker: { id: string; registrationNumber: string; capacity: { label: string }; waterType: { name: string } };
}

// Customer's view of their own request. Offers expose only id/status (for
// "sent to N suppliers" counts) — never other suppliers' details.
export interface TankerRequest {
  id: string;
  requestNumber: string;
  customerId: string;
  addressId: string;
  deliveryAddressSnapshot: string;
  deliveryLandmarkSnapshot: string | null;
  deliveryLatitudeSnapshot: string;
  deliveryLongitudeSnapshot: string;
  deliveryLocationAccuracyMetersSnapshot: string | null;
  deliveryLocationCapturedAtSnapshot: string | null;
  customerNote: string | null;
  capacityId: string;
  waterTypeId: string;
  status: TankerRequestStatus;
  paymentMethod: PaymentMethod;
  tankerPriceSnapshot: string | null;
  deliveryChargeSnapshot: string | null;
  pricingRuleIdSnapshot: string | null;
  pricingCapacityLabelSnapshot: string | null;
  pricingWaterTypeNameSnapshot: string | null;
  expiresAt: string;
  cancelledAt: string | null;
  acceptedSupplierId: string | null;
  acceptedTankerId: string | null;
  createdAt: string;
  updatedAt: string;
  groupSequence?: number | null;
  bookingGroup?: {
    id: string;
    quantity: number;
    totalAmount: string;
    requests: Array<{ id: string; requestNumber: string; status: TankerRequestStatus; groupSequence: number | null; order: { id: string; orderNumber: string; status: OrderStatus } | null }>;
  } | null;
  address: { formattedAddress: string; latitude: string; longitude: string; landmark: string | null };
  capacity: { label: string; liters: number };
  waterType: { name: string; description: string | null };
  acceptedSupplier: { id: string; businessName: string; user: { phone: string | null } } | null;
  acceptedTanker: { id: string; capacity: { label: string }; waterType: { name: string } } | null;
  offers: { id: string; status: TankerRequestOfferStatus }[];
  order: { id: string; orderNumber: string; status: OrderStatus; payment: Payment | null } | null;
  queuePosition: number | null;
  estimatedQueueWaitMinutes: number | null;
  estimatedDeliveryWindow: {
    earliest: string;
    latest: string;
    minWaitMinutes?: number | null;
    maxWaitMinutes?: number | null;
    isNextDay?: boolean;
    calculatedAt?: string;
    isStale?: boolean;
    basis: string;
  } | null;
  availabilityReason: string | null;
  nextOpeningAt: string | null;
}

export interface CreateTankerRequestInput {
  capacityId: string;
  waterTypeId: string;
  addressId: string;
  quantity?: number;
  idempotencyKey?: string;
  availabilityRevision?: string;
  confirmedAvailability?: boolean;
  paymentMethod?: PaymentMethod;
  customerNote?: string;
}

export interface RequestAvailabilityEstimate {
  availabilityRevision: string;
  quantity: number;
  totalQuantityLitres: number;
  totalAmount: number;
  quote: { pricingRuleId: string; capacityId: string; capacityLabel: string; waterTypeId: string; waterTypeName: string; tankerPrice: number; deliveryCharge: number; totalAmount: number };
  availability: {
    known: boolean;
    eligibleTankerCount: number;
    firstCycleQuantity: number;
    slots: Array<{ deliveryNumber: number; earliest: string; latest: string; waitMinutes: number }> | null;
    reason: string | null;
    capacityWindow: {
      total: number | null;
      committed: number | null;
      remaining: number | null;
      requested: number;
      allowed: boolean;
      tankerCapacityLiters: number;
      dailyTripsPerTanker: number;
      planningWindowDays: number;
      activeTankers: number;
    } | null;
    provisional: true;
    arrivalEtaAvailable: false;
  };
}

export interface TankerBookingGroup {
  id: string;
  customerId: string;
  quantity: number;
  totalAmount: string;
  requests: TankerRequest[];
}

export interface BroadcastRequestCounts {
  queued: number;
  accepted: number;
  expired: number;
  cancelled: number;
  total: number;
}

export interface AdminBroadcastRequest {
  id: string;
  requestNumber: string;
  status: TankerRequestStatus;
  customerId: string;
  customer: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
  };
  addressId: string;
  deliveryAddressSnapshot: string;
  deliveryLandmarkSnapshot: string | null;
  deliveryLatitudeSnapshot: number;
  deliveryLongitudeSnapshot: number;
  capacity: {
    id: string;
    liters: number;
    label: string;
  };
  waterType: {
    id: string;
    name: string;
  };
  tankerPriceSnapshot: number | null;
  deliveryChargeSnapshot: number | null;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  premiumPaymentTermDaysSnapshot: number | null;
  expiresAt: string;
  createdAt: string;
  acceptedSupplier: {
    id: string;
    businessName: string;
    phone: string | null;
  } | null;
  acceptedTanker: {
    id: string;
    registrationNumber: string;
  } | null;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
  } | null;
  offersCount: number;
  activeOffersCount: number;
}
