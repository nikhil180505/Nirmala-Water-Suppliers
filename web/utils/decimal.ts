// Prisma's Decimal type (used for price, totalAmount, latitude, etc.)
// serializes to JSON as a STRING, not a number — Decimal implements
// toJSON() returning its string form. Every price/amount field coming
// from the API is typed as `string` in types/*.ts to reflect this
// honestly; these helpers convert at the point of use.

export function toNumber(decimalString: string): number {
  return Number(decimalString);
}

export function formatCurrency(decimalString: string): string {
  const value = toNumber(decimalString);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}
