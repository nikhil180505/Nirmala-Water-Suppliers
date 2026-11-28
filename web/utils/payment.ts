import type { Payment } from "@/types/order";

// Backend enum -> user-facing wording. COD is "Cash"; payment status
// COMPLETED is "Paid".
export function paymentMethodLabel(method: Payment["method"]) {
  return method === "COD" ? "Cash" : "Online";
}

export function paymentStatusLabel(status: Payment["status"]) {
  switch (status) {
    case "COMPLETED":
      return "Paid";
    case "PENDING":
      return "Payment pending";
    case "FAILED":
      return "Payment failed";
    case "REFUNDED":
      return "Refunded";
  }
}

export function paymentStatusTone(status: Payment["status"]): "success" | "pending" | "danger" {
  return status === "COMPLETED" ? "success" : status === "PENDING" ? "pending" : "danger";
}

// No payment gateway is integrated: an ONLINE payment is "paid" only when
// the supplier confirms they received the transfer. Say so plainly.
export const ONLINE_PAYMENT_NOTE =
  "Online payments are not processed by this app yet. Pay the supplier directly (e.g. UPI); the supplier confirms receipt.";
