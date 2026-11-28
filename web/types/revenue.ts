export interface RevenueAnalytics {
  definition: string;
  currency: "INR";
  lifetime: { revenue: number; bookings: number };
  today: { day: string; revenue: number; bookings: number };
  daily: { day: string; revenue: number; bookings: number }[];
  dailyByTanker: { day: string; tankerId: string; tankerName: string; capacityLabel: string; waterType: string; revenue: number; bookings: number }[];
  byTanker: { tankerId: string; tankerName: string; capacityLabel: string; waterType: string; revenue: number; bookings: number }[];
}
