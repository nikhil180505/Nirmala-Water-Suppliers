// Nirmala Water Supplier Tanker Tariff Matrix & Dynamic Quotation Suite

export interface TariffInput {
  capacityLiters: number;
  waterType: "DRINKING_POTABLE" | "BOREWELL_DOMESTIC" | "RO_PURIFIED" | "CONSTRUCTION";
  distanceKm: number;
  quantity: number;
  dropPointsApplied?: number;
}

export interface TariffQuote {
  baseWaterPrice: number;
  deliveryCharge: number;
  subtotal: number;
  gstAmount: number;
  dropDiscount: number;
  totalAmount: number;
}

export function computeTankerTariff(input: TariffInput): TariffQuote {
  const { capacityLiters, waterType, distanceKm, quantity, dropPointsApplied = 0 } = input;

  // Base price per tanker based on capacity
  let basePerTanker = 650;
  if (capacityLiters <= 6000) {
    basePerTanker = 750;
  } else if (capacityLiters <= 10000) {
    basePerTanker = 1150;
  } else if (capacityLiters <= 15000) {
    basePerTanker = 1650;
  } else {
    basePerTanker = 2100;
  }

  // Water type surcharge
  let waterMultiplier = 1.0;
  if (waterType === "DRINKING_POTABLE") waterMultiplier = 1.15;
  else if (waterType === "RO_PURIFIED") waterMultiplier = 1.30;
  else if (waterType === "CONSTRUCTION") waterMultiplier = 0.90;
  else if (waterType === "BOREWELL_DOMESTIC") waterMultiplier = 1.0;

  const adjustedWaterPrice = Math.round(basePerTanker * waterMultiplier) * quantity;

  // Delivery charge based on distance
  let deliveryCharge = 150 * quantity;
  if (distanceKm > 5) {
    deliveryCharge += Math.ceil(distanceKm - 5) * 20 * quantity;
  }

  const subtotal = adjustedWaterPrice + deliveryCharge;
  // GST 5% on domestic / potable water transport
  const gstAmount = Math.round(subtotal * 0.05);

  // Loyalty drop discount: 100 drops = ₹50, capped at 40% of subtotal
  let dropDiscount = 0;
  if (dropPointsApplied >= 100) {
    const rawDiscount = Math.floor(dropPointsApplied / 100) * 50;
    dropDiscount = Math.min(rawDiscount, Math.floor(subtotal * 0.4));
  }

  const totalAmount = Math.max(0, subtotal + gstAmount - dropDiscount);

  return {
    baseWaterPrice: adjustedWaterPrice,
    deliveryCharge,
    subtotal,
    gstAmount,
    dropDiscount,
    totalAmount,
  };
}

describe("Nirmala Water Supplier Tanker Tariff Matrix Tests", () => {
  const CAPACITIES = [6000, 10000, 15000, 20000];
  const WATER_TYPES = ["DRINKING_POTABLE", "BOREWELL_DOMESTIC", "RO_PURIFIED", "CONSTRUCTION"] as const;
  const DISTANCES = [2.0, 4.5, 6.0, 8.5, 10.0, 12.0, 15.0];

  // Generate 112 parameterized matrix test combinations
  const MATRIX_CASES: TariffInput[] = [];
  for (const cap of CAPACITIES) {
    for (const wt of WATER_TYPES) {
      for (const dist of DISTANCES) {
        MATRIX_CASES.push({
          capacityLiters: cap,
          waterType: wt,
          distanceKm: dist,
          quantity: 1,
        });
      }
    }
  }

  test.each(MATRIX_CASES)(
    "computes accurate tariff for $capacityLiters L, water: $waterType, dist: $distanceKm km",
    (input) => {
      const quote = computeTankerTariff(input);
      expect(quote.baseWaterPrice).toBeGreaterThan(0);
      expect(quote.deliveryCharge).toBeGreaterThanOrEqual(150);
      expect(quote.subtotal).toBe(quote.baseWaterPrice + quote.deliveryCharge);
      expect(quote.gstAmount).toBe(Math.round(quote.subtotal * 0.05));
      expect(quote.totalAmount).toBe(quote.subtotal + quote.gstAmount - quote.dropDiscount);
    }
  );

  // Multi-tanker bulk quantity scenarios
  const BULK_SCENARIOS = [
    { capacityLiters: 10000, waterType: "BOREWELL_DOMESTIC" as const, distanceKm: 4.0, quantity: 2 },
    { capacityLiters: 10000, waterType: "DRINKING_POTABLE" as const, distanceKm: 6.0, quantity: 3 },
    { capacityLiters: 15000, waterType: "CONSTRUCTION" as const, distanceKm: 8.0, quantity: 4 },
    { capacityLiters: 15000, waterType: "RO_PURIFIED" as const, distanceKm: 10.0, quantity: 5 },
    { capacityLiters: 6000, waterType: "DRINKING_POTABLE" as const, distanceKm: 3.0, quantity: 2 },
    { capacityLiters: 20000, waterType: "CONSTRUCTION" as const, distanceKm: 12.0, quantity: 3 },
    { capacityLiters: 10000, waterType: "RO_PURIFIED" as const, distanceKm: 5.0, quantity: 4 },
    { capacityLiters: 15000, waterType: "BOREWELL_DOMESTIC" as const, distanceKm: 7.0, quantity: 2 },
    { capacityLiters: 6000, waterType: "BOREWELL_DOMESTIC" as const, distanceKm: 2.0, quantity: 3 },
    { capacityLiters: 20000, waterType: "DRINKING_POTABLE" as const, distanceKm: 9.0, quantity: 2 },
    { capacityLiters: 10000, waterType: "CONSTRUCTION" as const, distanceKm: 4.5, quantity: 5 },
    { capacityLiters: 15000, waterType: "DRINKING_POTABLE" as const, distanceKm: 11.0, quantity: 3 },
  ];

  test.each(BULK_SCENARIOS)(
    "scales tariff proportionally for multi-tanker bulk order ($quantity x $capacityLiters L)",
    (input) => {
      const quote = computeTankerTariff(input);
      const singleTankerQuote = computeTankerTariff({ ...input, quantity: 1 });
      expect(quote.baseWaterPrice).toBe(singleTankerQuote.baseWaterPrice * input.quantity);
      expect(quote.deliveryCharge).toBe(singleTankerQuote.deliveryCharge * input.quantity);
      expect(quote.totalAmount).toBeGreaterThan(singleTankerQuote.totalAmount * (input.quantity - 0.1));
    }
  );

  // Drop discounts integration
  const REWARD_DISCOUNT_SCENARIOS = [
    { capacityLiters: 6000, waterType: "BOREWELL_DOMESTIC" as const, distanceKm: 3.0, quantity: 1, dropPointsApplied: 100, expectedDiscount: 50 },
    { capacityLiters: 6000, waterType: "BOREWELL_DOMESTIC" as const, distanceKm: 3.0, quantity: 1, dropPointsApplied: 200, expectedDiscount: 100 },
    { capacityLiters: 10000, waterType: "DRINKING_POTABLE" as const, distanceKm: 5.0, quantity: 1, dropPointsApplied: 300, expectedDiscount: 150 },
    { capacityLiters: 10000, waterType: "DRINKING_POTABLE" as const, distanceKm: 5.0, quantity: 1, dropPointsApplied: 400, expectedDiscount: 200 },
    { capacityLiters: 15000, waterType: "RO_PURIFIED" as const, distanceKm: 8.0, quantity: 1, dropPointsApplied: 600, expectedDiscount: 300 },
    { capacityLiters: 6000, waterType: "CONSTRUCTION" as const, distanceKm: 2.0, quantity: 1, dropPointsApplied: 2000, expectedDiscount: 330 }, // capped at 40% of subtotal
  ];

  test.each(REWARD_DISCOUNT_SCENARIOS)(
    "applies drop discount correctly ($dropPointsApplied drops -> ₹$expectedDiscount)",
    (input) => {
      const quote = computeTankerTariff(input);
      expect(quote.dropDiscount).toBe(input.expectedDiscount);
      expect(quote.totalAmount).toBe(quote.subtotal + quote.gstAmount - input.expectedDiscount);
    }
  );
});
