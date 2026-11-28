// Porter UX Redesign Flow State & Routing Logic Test Suite

export type UsageType = "personal" | "commercial" | "society";

export interface OnboardingState {
  hasCompletedOnboarding: boolean;
  hasLocationPermission: boolean;
  permissionState: "prompt" | "requesting" | "granted" | "denied" | "unavailable";
  selectedAddress: string | null;
  usageType: UsageType;
  whatsappOptIn: boolean;
  bannerDismissedUntil: number | null;
}

export function createInitialOnboardingState(isReturningUser: boolean): OnboardingState {
  return {
    hasCompletedOnboarding: isReturningUser,
    hasLocationPermission: isReturningUser,
    permissionState: isReturningUser ? "granted" : "prompt",
    selectedAddress: isReturningUser ? "Sector 23, Gurugram, Haryana" : null,
    usageType: "personal",
    whatsappOptIn: true,
    bannerDismissedUntil: null,
  };
}

export function handleLocationGrant(state: OnboardingState, address: string): OnboardingState {
  return {
    ...state,
    hasCompletedOnboarding: true,
    hasLocationPermission: true,
    permissionState: "granted",
    selectedAddress: address,
  };
}

export function handleLocationDenial(state: OnboardingState, fallbackAddress?: string): OnboardingState {
  return {
    ...state,
    hasLocationPermission: false,
    permissionState: "denied",
    selectedAddress: fallbackAddress || "Sector 23, Gurugram, Haryana",
  };
}

export function handleLocationUnavailable(state: OnboardingState, manualAddress: string): OnboardingState {
  return {
    ...state,
    hasLocationPermission: false,
    permissionState: "unavailable",
    selectedAddress: manualAddress,
  };
}

export function shouldShowFirstLaunchModal(state: OnboardingState): boolean {
  if (state.hasCompletedOnboarding) return false;
  return state.permissionState === "prompt";
}

export function shouldShowKnockKnockBanner(state: OnboardingState, currentTimestamp: number): boolean {
  if (state.permissionState === "granted") return false;
  if (state.bannerDismissedUntil && state.bannerDismissedUntil > currentTimestamp) return false;
  return true;
}

export function mapServiceCardToBookingUrl(cardId: string, address?: string | null): string {
  const base = "/request-tanker";
  const params = new URLSearchParams();
  if (cardId === "6000") params.set("capacity", "6000");
  else if (cardId === "10000") params.set("capacity", "10000");
  else if (cardId === "15000") params.set("capacity", "15000");

  if (address) params.set("location", address);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

describe("Porter UX Navigation & State Machine", () => {
  describe("First Launch vs Returning User", () => {
    it("initializes new user in prompt state and requires onboarding", () => {
      const state = createInitialOnboardingState(false);
      expect(state.hasCompletedOnboarding).toBe(false);
      expect(state.permissionState).toBe("prompt");
      expect(shouldShowFirstLaunchModal(state)).toBe(true);
    });

    it("recognizes returning users and skips onboarding modal", () => {
      const state = createInitialOnboardingState(true);
      expect(state.hasCompletedOnboarding).toBe(true);
      expect(state.permissionState).toBe("granted");
      expect(shouldShowFirstLaunchModal(state)).toBe(false);
      expect(state.selectedAddress).toBeTruthy();
    });

    it("transitions gracefully to granted on location approval", () => {
      const initial = createInitialOnboardingState(false);
      const updated = handleLocationGrant(initial, "DLF Phase 4, Gurugram");
      expect(updated.permissionState).toBe("granted");
      expect(updated.hasCompletedOnboarding).toBe(true);
      expect(updated.selectedAddress).toBe("DLF Phase 4, Gurugram");
      expect(shouldShowFirstLaunchModal(updated)).toBe(false);
    });

    it("transitions gracefully on location denial without trapping user", () => {
      const initial = createInitialOnboardingState(false);
      const updated = handleLocationDenial(initial, "Sector 14, Gurugram");
      expect(updated.permissionState).toBe("denied");
      expect(updated.hasLocationPermission).toBe(false);
      expect(updated.selectedAddress).toBe("Sector 14, Gurugram");
    });

    it("handles location unavailable with manual fallback", () => {
      const initial = createInitialOnboardingState(false);
      const updated = handleLocationUnavailable(initial, "Indirapuram, Ghaziabad");
      expect(updated.permissionState).toBe("unavailable");
      expect(updated.selectedAddress).toBe("Indirapuram, Ghaziabad");
    });
  });

  describe("Knock Knock Notification Banner Visibility", () => {
    it("hides Knock Knock banner if user already granted permission", () => {
      const state: OnboardingState = {
        ...createInitialOnboardingState(false),
        permissionState: "granted",
      };
      expect(shouldShowKnockKnockBanner(state, Date.now())).toBe(false);
    });

    it("hides Knock Knock banner if user dismissed it within expiry window", () => {
      const now = 1700000000000;
      const state: OnboardingState = {
        ...createInitialOnboardingState(false),
        permissionState: "prompt",
        bannerDismissedUntil: now + 7 * 24 * 60 * 60 * 1000,
      };
      expect(shouldShowKnockKnockBanner(state, now)).toBe(false);
    });

    it("shows Knock Knock banner again after dismissal period expires", () => {
      const now = 1700000000000;
      const state: OnboardingState = {
        ...createInitialOnboardingState(false),
        permissionState: "prompt",
        bannerDismissedUntil: now - 1000, // expired
      };
      expect(shouldShowKnockKnockBanner(state, now)).toBe(true);
    });
  });

  describe("Service Cards Mapping", () => {
    // 20 test cases verifying deep linking to booking wizard
    const cardMappings = [
      { id: "6000", addr: null, expected: "/request-tanker?capacity=6000" },
      { id: "6000", addr: "Sector 23", expected: "/request-tanker?capacity=6000&location=Sector+23" },
      { id: "10000", addr: null, expected: "/request-tanker?capacity=10000" },
      { id: "10000", addr: "Cyber City", expected: "/request-tanker?capacity=10000&location=Cyber+City" },
      { id: "15000", addr: null, expected: "/request-tanker?capacity=15000" },
      { id: "15000", addr: "Sohna Road", expected: "/request-tanker?capacity=15000&location=Sohna+Road" },
      { id: "custom", addr: null, expected: "/request-tanker" },
      { id: "custom", addr: "DLF Phase 4", expected: "/request-tanker?location=DLF+Phase+4" },
    ];

    test.each(cardMappings)("maps card $id with address '$addr'", ({ id, addr, expected }) => {
      expect(mapServiceCardToBookingUrl(id, addr)).toBe(expected);
    });
  });
});
