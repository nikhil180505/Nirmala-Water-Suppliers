import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

export type AnalyticsPeriod = "daily" | "weekly" | "monthly" | "yearly";

function periodBounds(period: AnalyticsPeriod, now: Date) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (period === "weekly") {
    const daysSinceMonday = (start.getUTCDay() + 6) % 7;
    start.setUTCDate(start.getUTCDate() - daysSinceMonday);
  } else if (period === "monthly") start.setUTCDate(1);
  else if (period === "yearly") { start.setUTCMonth(0, 1); }

  const end = new Date(start);
  if (period === "daily") end.setUTCDate(end.getUTCDate() + 1);
  if (period === "weekly") end.setUTCDate(end.getUTCDate() + 7);
  if (period === "monthly") end.setUTCMonth(end.getUTCMonth() + 1);
  if (period === "yearly") end.setUTCFullYear(end.getUTCFullYear() + 1);
  return { start, end };
}

export async function getFleetPerformance(
  options: { period: AnalyticsPeriod; supplierId?: string; tankerId?: string },
  now = new Date()
) {
  const { start, end } = periodBounds(options.period, now);
  const supplierFilter = options.supplierId ? Prisma.sql`AND o."supplierId" = ${options.supplierId}` : Prisma.empty;
  const tankerFilter = options.tankerId ? Prisma.sql`AND o."tankerId" = ${options.tankerId}` : Prisma.empty;
  const [deliveries, receipts] = await Promise.all([
    prisma.$queryRaw<Array<{ tankerId: string; tankerName: string; capacityLabel: string; waterType: string; deliveries: number; deliveredValue: number }>>(Prisma.sql`
      SELECT t.id AS "tankerId", t."registrationNumber" AS "tankerName",
        COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L') AS "capacityLabel",
        COALESCE(o."pricingWaterTypeNameSnapshot", w.name) AS "waterType",
        COUNT(o.id)::int AS deliveries, COALESCE(SUM(o."totalAmount"), 0)::float8 AS "deliveredValue"
      FROM orders o JOIN tankers t ON t.id = o."tankerId"
      JOIN tanker_capacities c ON c.id = t."capacityId" JOIN water_types w ON w.id = t."waterTypeId"
      WHERE o.status = 'COMPLETED' AND o."deliveredAt" >= ${start} AND o."deliveredAt" < ${end}
        ${supplierFilter} ${tankerFilter}
      GROUP BY t.id, t."registrationNumber", "capacityLabel", "waterType"
      ORDER BY deliveries DESC, "tankerName"`),
    prisma.$queryRaw<Array<{ tankerId: string; tankerName: string; capacityLabel: string; waterType: string; paidBookings: number; received: number }>>(Prisma.sql`
      SELECT t.id AS "tankerId", t."registrationNumber" AS "tankerName",
        COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L') AS "capacityLabel",
        COALESCE(o."pricingWaterTypeNameSnapshot", w.name) AS "waterType",
        COUNT(o.id)::int AS "paidBookings", COALESCE(SUM(p.amount), 0)::float8 AS received
      FROM payments p JOIN orders o ON o.id = p."orderId"
      JOIN tankers t ON t.id = o."tankerId"
      JOIN tanker_capacities c ON c.id = t."capacityId"
      JOIN water_types w ON w.id = t."waterTypeId"
      WHERE p.status = 'COMPLETED' AND p."paidAt" >= ${start} AND p."paidAt" < ${end}
        AND o.status = 'COMPLETED' ${supplierFilter} ${tankerFilter}
      GROUP BY t.id, t."registrationNumber", COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L'),
        COALESCE(o."pricingWaterTypeNameSnapshot", w.name)`),
  ]);
  const receiptsByTanker = new Map(receipts.map((row) => [row.tankerId, row]));
  const deliveryByTanker = new Map(deliveries.map((row) => [row.tankerId, row]));
  const tankerIds = new Set([...deliveryByTanker.keys(), ...receiptsByTanker.keys()]);
  const byTanker = [...tankerIds].map((tankerId) => {
    const delivery = deliveryByTanker.get(tankerId);
    const payment = receiptsByTanker.get(tankerId);
    return {
      tankerId,
      tankerName: delivery?.tankerName ?? payment!.tankerName,
      capacityLabel: delivery?.capacityLabel ?? payment!.capacityLabel,
      waterType: delivery?.waterType ?? payment!.waterType,
      deliveries: Number(delivery?.deliveries ?? 0),
      deliveredValue: Number(delivery?.deliveredValue ?? 0),
      paidBookings: Number(payment?.paidBookings ?? 0),
      received: Number(payment?.received ?? 0),
    };
  }).sort((a, b) => b.deliveries - a.deliveries || b.received - a.received || a.tankerName.localeCompare(b.tankerName));
  return {
    period: options.period,
    start: start.toISOString(),
    end: end.toISOString(),
    definition: "Deliveries are completed orders by delivery date; money received is payment-confirmed value by payment date. Values are not supplier payout or settlement.",
    totals: byTanker.reduce((total, row) => ({
      deliveries: total.deliveries + row.deliveries,
      deliveredValue: total.deliveredValue + row.deliveredValue,
      paidBookings: total.paidBookings + row.paidBookings,
      received: total.received + row.received,
    }), { deliveries: 0, deliveredValue: 0, paidBookings: 0, received: 0 }),
    byTanker,
  };
}

// Revenue means payment-confirmed value for completed orders. Payments are
// one-to-one with orders; paidAt is the UTC reporting date. This is not payout
// or settlement data, and the schema has no refund records.
export async function getRevenueAnalytics(supplierId?: string, now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const supplierFilter = supplierId ? Prisma.sql`AND o."supplierId" = ${supplierId}` : Prisma.empty;
  const eligible = Prisma.sql`p.status = 'COMPLETED' AND p."paidAt" IS NOT NULL AND o.status = 'COMPLETED' ${supplierFilter}`;
  const [lifetime, daily, byTanker] = await Promise.all([
    prisma.$queryRaw<Array<{ revenue: number; bookings: number }>>(Prisma.sql`
      SELECT COALESCE(SUM(p.amount), 0)::float8 AS revenue, COUNT(*)::int AS bookings
      FROM payments p JOIN orders o ON o.id = p."orderId" WHERE ${eligible}`),
    prisma.$queryRaw<Array<{ day: Date; revenue: number; bookings: number }>>(Prisma.sql`
      SELECT date_trunc('day', p."paidAt" AT TIME ZONE 'UTC') AS day,
        SUM(p.amount)::float8 AS revenue, COUNT(*)::int AS bookings
      FROM payments p JOIN orders o ON o.id = p."orderId"
      WHERE ${eligible} AND p."paidAt" >= ${from} AND p."paidAt" < ${to}
      GROUP BY 1 ORDER BY 1`),
    prisma.$queryRaw<Array<{ tankerId: string; tankerName: string; capacityLabel: string; waterType: string; revenue: number; bookings: number }>>(Prisma.sql`
      SELECT t.id AS "tankerId", t."registrationNumber" AS "tankerName",
        COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L') AS "capacityLabel",
        COALESCE(o."pricingWaterTypeNameSnapshot", w.name) AS "waterType",
        SUM(p.amount)::float8 AS revenue, COUNT(*)::int AS bookings
      FROM payments p JOIN orders o ON o.id = p."orderId"
      JOIN tankers t ON t.id = o."tankerId"
      JOIN tanker_capacities c ON c.id = t."capacityId"
      JOIN water_types w ON w.id = t."waterTypeId"
      WHERE ${eligible}
      GROUP BY t.id, t."registrationNumber", COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L'),
        COALESCE(o."pricingWaterTypeNameSnapshot", w.name) ORDER BY revenue DESC`),
  ]);
  const dailyByTanker = await prisma.$queryRaw<Array<{ day: Date; tankerId: string; tankerName: string; capacityLabel: string; waterType: string; revenue: number; bookings: number }>>(Prisma.sql`
    SELECT date_trunc('day', p."paidAt" AT TIME ZONE 'UTC') AS day,
      t.id AS "tankerId", t."registrationNumber" AS "tankerName",
      COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L') AS "capacityLabel",
      COALESCE(o."pricingWaterTypeNameSnapshot", w.name) AS "waterType",
      SUM(p.amount)::float8 AS revenue, COUNT(*)::int AS bookings
    FROM payments p JOIN orders o ON o.id = p."orderId"
    JOIN tankers t ON t.id = o."tankerId"
    JOIN tanker_capacities c ON c.id = t."capacityId"
    JOIN water_types w ON w.id = t."waterTypeId"
    WHERE ${eligible} AND p."paidAt" >= ${from} AND p."paidAt" < ${to}
    GROUP BY 1, t.id, t."registrationNumber",
      COALESCE(o."pricingCapacityLabelSnapshot", c.liters::text || ' L'),
      COALESCE(o."pricingWaterTypeNameSnapshot", w.name)
    ORDER BY 1 DESC, revenue DESC`);
  return {
    definition: "Payment-confirmed value for completed orders; not supplier payout or settlement. UTC days. Refunds are not represented in the current data model.",
    currency: "INR",
    lifetime: { revenue: Number(lifetime[0]?.revenue ?? 0), bookings: Number(lifetime[0]?.bookings ?? 0) },
    today: daily.find((item) => item.day.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)) ?? { day: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), revenue: 0, bookings: 0 },
    daily: daily.map((item) => ({ ...item, revenue: Number(item.revenue), bookings: Number(item.bookings) })),
    dailyByTanker: dailyByTanker.map((item) => ({ ...item, revenue: Number(item.revenue), bookings: Number(item.bookings) })),
    byTanker: byTanker.map((item) => ({ ...item, revenue: Number(item.revenue), bookings: Number(item.bookings) })),
  };
}
