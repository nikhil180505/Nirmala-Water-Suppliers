"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/i18n/LocaleProvider";
import { AdminNav } from "@/features/admin/components/AdminNav";
import { SupplierNav } from "@/features/supplier/components/SupplierNav";

interface NavItem {
  label: string;
  href: string;
  matchPrefixes: string[];
  icon: (active: boolean) => React.ReactNode;
}

export function BottomNavigation() {
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  const { t } = useLocale();

  // Workspace routes render their role nav in their own shell. Shared routes
  // such as Account and Notifications still get the same role-specific bar.
  if (user?.role === "ADMIN" || user?.role === "SUPPLIER") {
    if (pathname.startsWith("/admin") || pathname.startsWith("/supplier")) return null;
    if (pathname === "/account" || pathname === "/notifications") {
      return user.role === "ADMIN" ? <AdminNav mobileOnly /> : <SupplierNav mobileOnly />;
    }
    return null;
  }
  // During auth restoration, wait instead of briefly showing the wrong role's links.
  if (isLoading) return null;
  // In request-tanker flow, the dedicated booking action panel provides sticky footer controls
  if (pathname === "/request-tanker") return null;

  const customerNavItems: NavItem[] = [
    {
      label: t("Home"),
      href: "/",
      matchPrefixes: ["/"],
      icon: (active) => (
        <svg
          className={`h-5 w-5 ${active ? "text-primary-600 fill-primary-600" : "text-slate-500 fill-none"}`}
          stroke="currentColor"
          viewBox="0 0 24 24"
          strokeWidth="2"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
          />
        </svg>
      ),
    },
    {
      label: t("Book"),
      href: "/request-tanker",
      matchPrefixes: ["/request-tanker", "/tankers"],
      icon: (active) => (
        <svg
          className={`h-5 w-5 ${active ? "text-primary-600" : "text-slate-500"}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          strokeWidth="2"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 4v16m8-8H4"
          />
        </svg>
      ),
    },
    {
      label: t("Orders"),
      href: "/orders",
      matchPrefixes: ["/orders", "/requests", "/book"],
      icon: (active) => (
        <svg
          className={`h-5 w-5 ${active ? "text-primary-600" : "text-slate-500"}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          strokeWidth="2"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
      ),
    },
    {
      label: t("Account"),
      href: user ? "/account" : "/login",
      matchPrefixes: ["/account", "/login", "/register"],
      icon: (active) => (
        <svg
          className={`h-5 w-5 ${active ? "text-primary-600" : "text-slate-500"}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          strokeWidth="2"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
          />
        </svg>
      ),
    },
  ];
  const navItems = user ? customerNavItems : [
    customerNavItems[0],
    customerNavItems[1],
    { ...customerNavItems[1], label: t("Tankers"), href: "/tankers", matchPrefixes: ["/tankers"] },
    { ...customerNavItems[3], label: t("Login"), href: "/login#credentials", matchPrefixes: ["/login", "/register"] },
  ];

  return (
    <nav
      aria-label="Bottom navigation bar"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden border-t border-slate-200 bg-white/95 backdrop-blur-md shadow-lg transition-all pb-[max(0.25rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-2 py-1.5 sm:max-w-lg">
        {navItems.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : item.matchPrefixes.some((p) => pathname.startsWith(p));

          return (
            <Link
              key={item.label}
              href={item.href}
              className={`relative flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-xl px-2 py-1 transition-all ${
                isActive ? "text-primary-600 font-bold" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {/* Active top line accent indicator (matches Porter tab indicator) */}
              {isActive && (
                <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary-600 animate-[fadeIn_0.2s_ease-out]" />
              )}
              <div className="mt-0.5">{item.icon(isActive)}</div>
              <span className="mt-0.5 text-[11px] font-semibold leading-tight">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}


