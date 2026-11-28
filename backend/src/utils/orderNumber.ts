import { randomBytes } from "crypto";

// e.g. "ORD-3F9A21B4" — short enough to read/type/search support tickets
// by, with enough entropy that a collision against the unique constraint
// on Order.orderNumber is vanishingly unlikely (the service layer still
// retries on the rare P2002 conflict, belt-and-suspenders).
export function generateOrderNumber(): string {
  const suffix = randomBytes(4).toString("hex").toUpperCase();
  return `ORD-${suffix}`;
}
