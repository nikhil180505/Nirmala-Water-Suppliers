export type AnalyticsPeriod = "daily" | "weekly" | "monthly" | "yearly";

export interface FleetPerformance {
  period: AnalyticsPeriod;
  start: string;
  end: string;
  definition: string;
  totals: { deliveries: number; deliveredValue: number; paidBookings: number; received: number };
  byTanker: Array<{
    tankerId: string;
    tankerName: string;
    capacityLabel: string;
    waterType: string;
    deliveries: number;
    deliveredValue: number;
    paidBookings: number;
    received: number;
  }>;
}
