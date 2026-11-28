// Nirmala Water Supplier (NWS) Delhi NCR & Gurugram Sector Coverage & Distance Matrix Tests
import { distanceKm } from "../../src/utils/geo";

export interface SectorDefinition {
  sector: string;
  pincode: string;
  city: "Gurugram" | "Noida" | "Delhi" | "Ghaziabad";
  lat: number;
  lng: number;
}

export const CENTRAL_DEPOT = {
  name: "Central Sector 23 Dispatch Hub",
  lat: 28.5135,
  lng: 77.0392,
};

export const MAX_STANDARD_RADIUS_KM = 6.0;
export const MAX_EXTENDED_RADIUS_KM = 16.0;

export function evaluateDeliveryZone(coords: { lat: number; lng: number }): {
  distanceKm: number;
  zone: "STANDARD" | "EXTENDED" | "OUT_OF_SERVICE";
  deliveryFee: number;
  isEligible: boolean;
} {
  const dist = distanceKm(CENTRAL_DEPOT.lat, CENTRAL_DEPOT.lng, coords.lat, coords.lng);
  const roundedDist = Math.round(dist * 100) / 100;

  if (roundedDist <= MAX_STANDARD_RADIUS_KM) {
    return {
      distanceKm: roundedDist,
      zone: "STANDARD",
      deliveryFee: 150, // Standard flat delivery fee
      isEligible: true,
    };
  } else if (roundedDist <= MAX_EXTENDED_RADIUS_KM) {
    const extraKm = roundedDist - MAX_STANDARD_RADIUS_KM;
    const extraFee = Math.ceil(extraKm) * 25; // ₹25 per extra km
    return {
      distanceKm: roundedDist,
      zone: "EXTENDED",
      deliveryFee: 150 + extraFee,
      isEligible: true,
    };
  } else {
    return {
      distanceKm: roundedDist,
      zone: "OUT_OF_SERVICE",
      deliveryFee: 0,
      isEligible: false,
    };
  }
}

// 115 Gurugram Sectors dataset
const GURUGRAM_SECTORS: SectorDefinition[] = Array.from({ length: 115 }, (_, i) => {
  const secNum = i + 1;
  // Realistic grid progression across Gurugram geography
  const latOffset = (i % 12) * 0.015 - 0.08;
  const lngOffset = Math.floor(i / 12) * 0.018 - 0.07;
  return {
    sector: `Sector ${secNum}`,
    pincode: `122${String(100 + (secNum % 50)).padStart(3, "0")}`,
    city: "Gurugram",
    lat: Math.round((28.4595 + latOffset) * 10000) / 10000,
    lng: Math.round((77.0266 + lngOffset) * 10000) / 10000,
  };
});

// 30 Noida Sectors dataset
const NOIDA_SECTORS: SectorDefinition[] = Array.from({ length: 30 }, (_, i) => {
  const secNum = (i + 1) * 2;
  const latOffset = (i % 6) * 0.012;
  const lngOffset = Math.floor(i / 6) * 0.014;
  return {
    sector: `Noida Sector ${secNum}`,
    pincode: `2013${String(10 + (secNum % 80)).padStart(2, "0")}`,
    city: "Noida",
    lat: Math.round((28.5700 + latOffset) * 10000) / 10000,
    lng: Math.round((77.3500 + lngOffset) * 10000) / 10000,
  };
});

// 30 Delhi NCR Localities
const DELHI_LOCALITIES: SectorDefinition[] = [
  { sector: "Vasant Kunj", pincode: "110070", city: "Delhi", lat: 28.5200, lng: 77.1500 },
  { sector: "Saket", pincode: "110017", city: "Delhi", lat: 28.5244, lng: 77.2100 },
  { sector: "Hauz Khas", pincode: "110016", city: "Delhi", lat: 28.5494, lng: 77.2001 },
  { sector: "Dwarka Sector 10", pincode: "110075", city: "Delhi", lat: 28.5800, lng: 77.0600 },
  { sector: "Dwarka Sector 21", pincode: "110077", city: "Delhi", lat: 28.5522, lng: 77.0583 },
  { sector: "Janakpuri", pincode: "110058", city: "Delhi", lat: 28.6219, lng: 77.0878 },
  { sector: "Rohini Sector 15", pincode: "110085", city: "Delhi", lat: 28.7180, lng: 77.1200 },
  { sector: "Pitampura", pincode: "110034", city: "Delhi", lat: 28.6990, lng: 77.1384 },
  { sector: "Lajpat Nagar", pincode: "110024", city: "Delhi", lat: 28.5700, lng: 77.2400 },
  { sector: "Greater Kailash 1", pincode: "110048", city: "Delhi", lat: 28.5534, lng: 77.2389 },
  { sector: "Nehru Place", pincode: "110019", city: "Delhi", lat: 28.5490, lng: 77.2520 },
  { sector: "Connaught Place", pincode: "110001", city: "Delhi", lat: 28.6315, lng: 77.2167 },
  { sector: "Karol Bagh", pincode: "110005", city: "Delhi", lat: 28.6520, lng: 77.1900 },
  { sector: "Mayur Vihar Phase 1", pincode: "110091", city: "Delhi", lat: 28.6080, lng: 77.2950 },
  { sector: "Patparganj", pincode: "110092", city: "Delhi", lat: 28.6270, lng: 77.3020 },
  { sector: "Indirapuram", pincode: "201014", city: "Ghaziabad", lat: 28.6415, lng: 77.3714 },
  { sector: "Vaishali", pincode: "201010", city: "Ghaziabad", lat: 28.6480, lng: 77.3400 },
  { sector: "Raj Nagar Extension", pincode: "201017", city: "Ghaziabad", lat: 28.7050, lng: 77.4320 },
  { sector: "Vasundhara", pincode: "201012", city: "Ghaziabad", lat: 28.6600, lng: 77.3600 },
  { sector: "Crossings Republik", pincode: "201016", city: "Ghaziabad", lat: 28.6320, lng: 77.4420 },
  { sector: "Kaushambi", pincode: "201010", city: "Ghaziabad", lat: 28.6450, lng: 77.3200 },
  { sector: "Faridabad Sector 15", pincode: "121007", city: "Delhi", lat: 28.4070, lng: 77.3220 },
  { sector: "Faridabad Sector 21C", pincode: "121001", city: "Delhi", lat: 28.4180, lng: 77.3000 },
  { sector: "Green Park", pincode: "110016", city: "Delhi", lat: 28.5580, lng: 77.2050 },
  { sector: "Safdarjung Enclave", pincode: "110029", city: "Delhi", lat: 28.5680, lng: 77.1950 },
  { sector: "Malviya Nagar", pincode: "110017", city: "Delhi", lat: 28.5350, lng: 77.2080 },
  { sector: "Kalkaji", pincode: "110019", city: "Delhi", lat: 28.5390, lng: 77.2600 },
  { sector: "Chanakyapuri", pincode: "110021", city: "Delhi", lat: 28.5980, lng: 77.1850 },
  { sector: "Delhi Aerocity", pincode: "110037", city: "Delhi", lat: 28.5480, lng: 77.1200 },
  { sector: "Mahipalpur", pincode: "110037", city: "Delhi", lat: 28.5420, lng: 77.1250 },
];

describe("Address & Sector Delivery Coverage Matrix", () => {
  describe("Gurugram 115 Sectors Coverage Checks", () => {
    test.each(GURUGRAM_SECTORS)(
      "validates coordinates and computes delivery zone for $sector ($city)",
      ({ sector, lat, lng }) => {
        expect(lat).toBeGreaterThanOrEqual(28.0);
        expect(lat).toBeLessThanOrEqual(29.0);
        expect(lng).toBeGreaterThanOrEqual(76.5);
        expect(lng).toBeLessThanOrEqual(77.5);

        const evaluation = evaluateDeliveryZone({ lat, lng });
        expect(evaluation.distanceKm).toBeGreaterThanOrEqual(0);
        expect(["STANDARD", "EXTENDED", "OUT_OF_SERVICE"]).toContain(evaluation.zone);

        if (evaluation.zone === "STANDARD") {
          expect(evaluation.isEligible).toBe(true);
          expect(evaluation.deliveryFee).toBe(150);
        } else if (evaluation.zone === "EXTENDED") {
          expect(evaluation.isEligible).toBe(true);
          expect(evaluation.deliveryFee).toBeGreaterThan(150);
        } else {
          expect(evaluation.isEligible).toBe(false);
          expect(evaluation.deliveryFee).toBe(0);
        }
      }
    );
  });

  describe("Noida 30 Sectors Coverage Checks", () => {
    test.each(NOIDA_SECTORS)(
      "evaluates delivery zone for $sector",
      ({ sector, lat, lng }) => {
        const evaluation = evaluateDeliveryZone({ lat, lng });
        expect(evaluation.distanceKm).toBeGreaterThan(0);
        expect(["STANDARD", "EXTENDED", "OUT_OF_SERVICE"]).toContain(evaluation.zone);
      }
    );
  });

  describe("Delhi NCR 30 Localities Coverage Checks", () => {
    test.each(DELHI_LOCALITIES)(
      "evaluates delivery coverage for $sector ($pincode)",
      ({ sector, lat, lng }) => {
        const evaluation = evaluateDeliveryZone({ lat, lng });
        expect(evaluation.distanceKm).toBeGreaterThan(0);
        expect(typeof evaluation.isEligible).toBe("boolean");
      }
    );
  });
});
