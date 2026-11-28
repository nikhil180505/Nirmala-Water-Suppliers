"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useNotificationCount } from "@/hooks/useNotificationCount";
import { useLocale } from "@/i18n/LocaleProvider";
import { LanguageSelector } from "@/components/layout/LanguageSelector";

export function Header() {
  const { user, isLoading, logout } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const isOpsUser = user?.role === "SUPPLIER" || user?.role === "ADMIN";
  const opsMode = pathname.startsWith("/supplier") || pathname.startsWith("/admin") || isOpsUser;
  const unreadCount = useNotificationCount(Boolean(user));
  const home = user?.role === "SUPPLIER" ? "/supplier" : user?.role === "ADMIN" ? "/admin" : "/";

  async function handleLogout() {
    await logout();
    router.replace("/login#credentials");
    router.refresh();
  }

  // --- SIGNED-IN OPERATIONS HEADER (Supplier & Admin) ---
  if (opsMode) {
    const isSupplier = user?.role === "SUPPLIER" || pathname.startsWith("/supplier");
    return (
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070E1B] text-white shadow-md">
        <div className="flex min-h-[58px] items-center justify-between gap-2 px-2 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <Link
              href={home}
              className="group inline-flex h-11 min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:flex-none sm:gap-2.5"
              aria-label="Nirmala Water Supplier operations home"
            >
              <span className="relative grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-primary-500 to-sky-600 shadow-sm shadow-primary-500/30">
                <Image src="/nws-mark.svg" alt="" width={20} height={20} priority className="invert brightness-200" />
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <span className="hidden min-w-0 truncate whitespace-nowrap font-display text-[13px] font-bold tracking-tight text-white min-[380px]:inline sm:text-base">
                  Nirmala Water Supplier
                </span>
                <span className="hidden shrink-0 font-display text-sm font-bold tracking-tight text-white max-[379px]:inline">NWS</span>
                <span className="hidden text-xs text-slate-300 md:inline">{t("Operations")}</span>
                <span className={`hidden rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider sm:inline-flex ${
                  isSupplier
                    ? "bg-sky-500/20 text-sky-300 border border-sky-400/30"
                    : "bg-indigo-500/20 text-indigo-300 border border-indigo-400/30"
                }`}>
                  {isSupplier ? "Supplier" : "Admin"}
                </span>
              </span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            <LanguageSelector />
            {user && (
              <Link
                href="/notifications"
                className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>
                <span className="hidden sm:inline">{t("Notifications")}</span>
                {unreadCount > 0 && (
                  <span aria-hidden="true" className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 py-0.2 text-[10px] font-bold text-white shadow-sm">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
            )}

            {user && (
              <Link
                href="/account"
                className="hidden min-h-[44px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:inline-flex"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <span className="hidden sm:inline">{t("Account")}</span>
              </Link>
            )}

            {(user?.email || user?.phone) && (
              <span className="hidden min-h-[44px] items-center max-w-[14rem] truncate rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 xl:inline-flex">
                {user.phone ?? user.email}
              </span>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Log out"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:px-3.5"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span className="hidden sm:inline">{t("Log out")}</span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  // --- PUBLIC / CUSTOMER HEADER (Matches Mockup Panel 1) ---
  const isHome = pathname === "/";
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070E1B]/95 text-white backdrop-blur-md shadow-md">
      <div className="mx-auto flex min-h-[60px] sm:min-h-[64px] max-w-7xl items-center justify-between gap-2 px-2.5 sm:gap-4 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <Link
          href={home}
          className="group inline-flex h-11 min-h-[44px] min-w-0 shrink items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:gap-2.5"
          aria-label="Nirmala Water Supplier home"
        >
          <span className="relative grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-400 via-primary-500 to-blue-700 shadow-md shadow-sky-500/25">
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5 fill-white" aria-hidden="true">
              <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
            </svg>
          </span>
          <span className="min-w-0 flex items-center">
            <span className="hidden min-w-0 truncate whitespace-nowrap font-display text-[13px] sm:text-base lg:text-lg font-extrabold tracking-tight text-white group-hover:text-sky-300 transition-colors min-[400px]:inline">
              Nirmala Water Supplier
            </span>
            <span className="shrink-0 font-display text-sm font-bold tracking-tight text-white max-[399px]:inline hidden">
              NWS
            </span>
            <span className="hidden text-xs font-medium text-slate-300 sm:block ml-2">{t("Water Delivery & Logistics")}</span>
          </span>
        </Link>

        {/* Public Navigation Links (Matches Mockup Panel 1) */}
        <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-medium text-slate-300 lg:flex">
          <Link href="/" className={`transition hover:text-white ${isHome ? "text-white font-semibold" : ""}`}>
            {t("Home")}
          </Link>
          {(!user || user.role === "CUSTOMER") && (
            <Link href="/request-tanker" className="transition hover:text-white">
              {t("Book a Tanker")}
            </Link>
          )}
          <Link href="/tankers" className="transition hover:text-white">
            {t("Fleet & Pricing")}
          </Link>
          {user?.role === "CUSTOMER" && (
            <Link href="/orders" className="transition hover:text-white">
              {t("My Bookings")}
            </Link>
          )}
          {user?.role === "SUPPLIER" && (
            <Link href="/supplier" className="transition hover:text-white">
              {t("Supplier Portal")}
            </Link>
          )}
          {user?.role === "ADMIN" && (
            <Link href="/admin" className="transition hover:text-white">
              Admin Portal
            </Link>
          )}
        </nav>

        {/* Right CTA / User controls */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <LanguageSelector />
          {isLoading ? (
            <span className="h-9 w-16 sm:w-20 animate-pulse rounded-lg bg-white/10" aria-label="Loading account" />
          ) : user ? (
            <>
              {user.role === "CUSTOMER" && (
                <Link
                  href="/request-tanker"
                  className="hidden sm:inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-primary-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-sky-500/20 hover:from-sky-400 hover:to-primary-500 transition"
                >
                  <span>+ Book Tanker</span>
                </Link>
              )}

              <Link
                href="/notifications"
                className="relative grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-lg border border-white/15 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>
                {unreadCount > 0 && (
                  <span aria-hidden="true" className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>

              <Link href="/account" className="hidden min-h-[44px] items-center text-xs font-semibold text-slate-300 hover:text-white sm:inline-flex">{t("Account")}</Link>

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/15 bg-white/5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login#credentials"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/20 bg-white/5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                Login
              </Link>
              <Link
                href="/register#credentials"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-gradient-to-r from-sky-500 to-primary-600 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-bold text-white shadow-md shadow-sky-500/25 transition hover:from-sky-400 hover:to-primary-500 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                Sign Up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
