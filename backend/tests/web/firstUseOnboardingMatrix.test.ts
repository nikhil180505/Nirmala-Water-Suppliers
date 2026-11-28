// First-Use Onboarding & Navigation Decision Matrix Tests

export type UserRoleType = "ANONYMOUS" | "CUSTOMER" | "SUPPLIER" | "ADMIN";
export type LocationStatusType = "DEFAULT" | "REQUESTING" | "GRANTED" | "DENIED" | "UNAVAILABLE";

export interface UserContext {
  role: UserRoleType;
  hasStoredLocation: boolean;
  locationStatus: LocationStatusType;
  isOnboardingCompleted: boolean;
  activePath: string;
}

export function determineInitialModalAction(ctx: UserContext): {
  showLocationOnboarding: boolean;
  showKnockKnock: boolean;
  defaultRedirectPath: string;
} {
  // If user is supplier or admin, skip customer onboarding modal and direct to their portal
  if (ctx.role === "SUPPLIER") {
    return {
      showLocationOnboarding: false,
      showKnockKnock: false,
      defaultRedirectPath: "/supplier",
    };
  }
  if (ctx.role === "ADMIN") {
    return {
      showLocationOnboarding: false,
      showKnockKnock: false,
      defaultRedirectPath: "/admin",
    };
  }

  // Returning user who already completed onboarding
  if (ctx.isOnboardingCompleted || ctx.hasStoredLocation) {
    return {
      showLocationOnboarding: false,
      showKnockKnock: ctx.locationStatus !== "GRANTED",
      defaultRedirectPath: "/",
    };
  }

  // New first-time user
  return {
    showLocationOnboarding: ctx.locationStatus === "DEFAULT",
    showKnockKnock: false, // Don't overwhelm with both modals at first glance
    defaultRedirectPath: "/",
  };
}

export function resolveBottomNavActiveTab(path: string): "Home" | "Orders" | "Coins" | "Payments" | "Account" | null {
  if (path.startsWith("/supplier") || path.startsWith("/admin")) return null;
  if (path === "/") return "Home";
  if (path.startsWith("/orders") || path.startsWith("/requests") || path.startsWith("/book")) return "Orders";
  if (path.startsWith("/rewards")) return "Coins";
  if (path.startsWith("/payments")) return "Payments";
  if (path.startsWith("/account") || path.startsWith("/login") || path.startsWith("/register")) return "Account";
  return "Home";
}

describe("First-Use Onboarding & Navigation Matrix Suite", () => {
  const ROLES: UserRoleType[] = ["ANONYMOUS", "CUSTOMER", "SUPPLIER", "ADMIN"];
  const LOCATION_STATUSES: LocationStatusType[] = ["DEFAULT", "REQUESTING", "GRANTED", "DENIED", "UNAVAILABLE"];
  const BOOLEANS = [true, false];

  // Generate 4 roles x 5 location statuses x 2 stored location states x 2 onboarding states = 80 test cases
  const ONBOARDING_CASES: UserContext[] = [];
  for (const role of ROLES) {
    for (const locStatus of LOCATION_STATUSES) {
      for (const hasStored of BOOLEANS) {
        for (const isCompleted of BOOLEANS) {
          ONBOARDING_CASES.push({
            role,
            locationStatus: locStatus,
            hasStoredLocation: hasStored,
            isOnboardingCompleted: isCompleted,
            activePath: "/",
          });
        }
      }
    }
  }

  test.each(ONBOARDING_CASES)(
    "evaluates flow for role: $role, locStatus: $locationStatus, stored: $hasStoredLocation, completed: $isOnboardingCompleted",
    (ctx) => {
      const result = determineInitialModalAction(ctx);

      if (ctx.role === "SUPPLIER") {
        expect(result.defaultRedirectPath).toBe("/supplier");
        expect(result.showLocationOnboarding).toBe(false);
      } else if (ctx.role === "ADMIN") {
        expect(result.defaultRedirectPath).toBe("/admin");
        expect(result.showLocationOnboarding).toBe(false);
      } else {
        expect(result.defaultRedirectPath).toBe("/");
        if (ctx.isOnboardingCompleted || ctx.hasStoredLocation) {
          expect(result.showLocationOnboarding).toBe(false);
        } else if (ctx.locationStatus === "DEFAULT") {
          expect(result.showLocationOnboarding).toBe(true);
        }
      }
    }
  );

  // Bottom navigation tab mapping across 50 paths
  const PATH_SAMPLES = [
    { path: "/", expected: "Home" },
    { path: "/request-tanker", expected: "Home" },
    { path: "/orders", expected: "Orders" },
    { path: "/orders/123", expected: "Orders" },
    { path: "/orders/abc-def-ghi", expected: "Orders" },
    { path: "/requests/123", expected: "Orders" },
    { path: "/book/tanker-1", expected: "Orders" },
    { path: "/rewards", expected: "Coins" },
    { path: "/payments", expected: "Payments" },
    { path: "/account", expected: "Account" },
    { path: "/login", expected: "Account" },
    { path: "/register", expected: "Account" },
    { path: "/supplier", expected: null },
    { path: "/supplier/orders", expected: null },
    { path: "/admin", expected: null },
    { path: "/admin/orders", expected: null },
  ];

  test.each(PATH_SAMPLES)("correctly highlights '$expected' bottom tab for path '$path'", ({ path, expected }) => {
    expect(resolveBottomNavActiveTab(path)).toBe(expected);
  });
});
