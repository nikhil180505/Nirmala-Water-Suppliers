// Nirmala Water Supplier Loyalty Rewards & Drop Rules Test Suite

export function calculateOrderDrops(amountRupees: number): number {
  if (amountRupees <= 0) return 0;
  // 2 drops per 100 spent (integer division)
  return Math.floor(amountRupees / 100) * 2;
}

export function calculateDropDiscount(drops: number, orderTotalRupees: number): number {
  if (drops < 100 || orderTotalRupees <= 0) return 0;
  // 100 drops = ₹50 discount
  const availableDiscount = Math.floor(drops / 100) * 50;
  // Cap at 50% of order total
  const maxAllowedDiscount = Math.floor(orderTotalRupees * 0.5);
  return Math.min(availableDiscount, maxAllowedDiscount);
}

export function calculateDropsRemaining(initialDrops: number, usedDiscountRupees: number): number {
  const dropsUsed = (usedDiscountRupees / 50) * 100;
  return Math.max(0, initialDrops - dropsUsed);
}

describe("Nirmala Water Supplier Loyalty Rewards & Drops System", () => {
  describe("calculateOrderDrops", () => {
    it("awards 0 drops for orders under 100", () => {
      expect(calculateOrderDrops(0)).toBe(0);
      expect(calculateOrderDrops(50)).toBe(0);
      expect(calculateOrderDrops(99.99)).toBe(0);
    });

    it("awards 2 drops for exact 100 order", () => {
      expect(calculateOrderDrops(100)).toBe(2);
    });

    it("awards correct drops for standard tanker prices", () => {
      // Standard 6,000L tanker approx ₹800 -> 16 drops
      expect(calculateOrderDrops(800)).toBe(16);
      // 10,000L tanker approx ₹1,200 -> 24 drops
      expect(calculateOrderDrops(1200)).toBe(24);
      // 15,000L tanker approx ₹1,800 -> 36 drops
      expect(calculateOrderDrops(1800)).toBe(36);
    });

    it("handles large bulk commercial orders correctly", () => {
      expect(calculateOrderDrops(10000)).toBe(200);
      expect(calculateOrderDrops(50000)).toBe(1000);
    });

    // Parameterized test cases across 50 distinct realistic order amounts
    const testAmounts = [
      150, 250, 350, 450, 550, 650, 750, 850, 950, 1050,
      1150, 1250, 1350, 1450, 1550, 1650, 1750, 1850, 1950, 2050,
      2200, 2400, 2600, 2800, 3000, 3200, 3400, 3600, 3800, 4000,
      4500, 5000, 5500, 6000, 6500, 7000, 7500, 8000, 8500, 9000,
      11000, 12000, 13000, 14000, 15000, 16000, 17000, 18000, 19000, 25000
    ];

    test.each(testAmounts)("computes proportional drops for order amount ₹%i", (amount) => {
      const drops = calculateOrderDrops(amount);
      const expected = Math.floor(amount / 100) * 2;
      expect(drops).toBe(expected);
      expect(drops % 2).toBe(0);
    });
  });

  describe("calculateDropDiscount", () => {
    it("returns 0 discount if user has less than 100 drops", () => {
      expect(calculateDropDiscount(0, 800)).toBe(0);
      expect(calculateDropDiscount(99, 800)).toBe(0);
    });

    it("calculates ₹50 discount for 100 drops", () => {
      expect(calculateDropDiscount(100, 800)).toBe(50);
    });

    it("calculates ₹100 discount for 200 drops", () => {
      expect(calculateDropDiscount(200, 800)).toBe(100);
    });

    it("caps discount at 50% of order total", () => {
      // 1000 drops = ₹500 nominal discount, but order is ₹600 -> cap at ₹300
      expect(calculateDropDiscount(1000, 600)).toBe(300);
    });

    // 25 parameterized discount scenarios
    const discountScenarios = [
      { drops: 100, orderTotal: 500, expected: 50 },
      { drops: 200, orderTotal: 500, expected: 100 },
      { drops: 300, orderTotal: 500, expected: 150 },
      { drops: 400, orderTotal: 500, expected: 200 },
      { drops: 500, orderTotal: 500, expected: 250 },
      { drops: 600, orderTotal: 500, expected: 250 }, // capped
      { drops: 100, orderTotal: 1000, expected: 50 },
      { drops: 200, orderTotal: 1000, expected: 100 },
      { drops: 400, orderTotal: 1000, expected: 200 },
      { drops: 600, orderTotal: 1000, expected: 300 },
      { drops: 800, orderTotal: 1000, expected: 400 },
      { drops: 1000, orderTotal: 1000, expected: 500 },
      { drops: 1200, orderTotal: 1000, expected: 500 }, // capped
      { drops: 100, orderTotal: 1500, expected: 50 },
      { drops: 300, orderTotal: 1500, expected: 150 },
      { drops: 500, orderTotal: 1500, expected: 250 },
      { drops: 700, orderTotal: 1500, expected: 350 },
      { drops: 900, orderTotal: 1500, expected: 450 },
      { drops: 1000, orderTotal: 1500, expected: 500 },
      { drops: 1500, orderTotal: 1500, expected: 750 },
      { drops: 2000, orderTotal: 1500, expected: 750 }, // capped
      { drops: 100, orderTotal: 2000, expected: 50 },
      { drops: 500, orderTotal: 2000, expected: 250 },
      { drops: 1000, orderTotal: 2000, expected: 500 },
      { drops: 2000, orderTotal: 2000, expected: 1000 },
    ];

    test.each(discountScenarios)(
      "drops: $drops, orderTotal: $orderTotal -> discount: $expected",
      ({ drops, orderTotal, expected }) => {
        expect(calculateDropDiscount(drops, orderTotal)).toBe(expected);
      }
    );
  });

  describe("calculateDropsRemaining", () => {
    it("deducts 100 drops per ₹50 of discount used", () => {
      expect(calculateDropsRemaining(500, 50)).toBe(400);
      expect(calculateDropsRemaining(500, 100)).toBe(300);
      expect(calculateDropsRemaining(500, 250)).toBe(0);
    });

    it("does not allow drops remaining to fall below zero", () => {
      expect(calculateDropsRemaining(100, 100)).toBe(0);
    });
  });
});
