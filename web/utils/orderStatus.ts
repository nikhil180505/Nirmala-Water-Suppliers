// Mirrors backend/prisma/schema.prisma's OrderStatus enum exactly.
export type OrderStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "CANCELLED"
  | "DISPATCHED"
  | "ARRIVED"
  | "DELIVERING"
  | "COMPLETED";

const ORDER_STATUS_DISPLAY: Record<OrderStatus, { label: string; tone: "success" | "pending" | "danger" | "neutral" }> = {
  PENDING: { label: "Pending", tone: "pending" },
  ACCEPTED: { label: "Accepted", tone: "neutral" },
  REJECTED: { label: "Rejected", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
  DISPATCHED: { label: "Dispatched", tone: "neutral" },
  ARRIVED: { label: "Arrived", tone: "neutral" },
  DELIVERING: { label: "Delivering", tone: "neutral" },
  COMPLETED: { label: "Completed", tone: "success" },
};

export function getOrderStatusDisplay(status: OrderStatus) {
  return ORDER_STATUS_DISPLAY[status];
}
