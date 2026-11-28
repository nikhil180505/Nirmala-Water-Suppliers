"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

export function Footer() {
  const { user } = useAuth();
  const pathname = usePathname();
  const isOpsUser = user?.role === "SUPPLIER" || user?.role === "ADMIN";
  const opsMode = pathname.startsWith("/supplier") || pathname.startsWith("/admin") || isOpsUser;

  if (opsMode) {
    return null;
  }

  return (
    <footer className="site-footer mt-auto border-t border-slate-800 bg-[#070E1B] pb-20 text-slate-300 lg:pb-0">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          {/* Brand info */}
          <div className="md:col-span-1">
            <Link href="/" className="inline-flex h-11 min-h-[44px] items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-sky-400 via-primary-500 to-blue-700 shadow-md">
                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white" aria-hidden="true">
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                </svg>
              </span>
              <span className="font-display text-lg font-bold text-white tracking-tight">
                Nirmala Water Supplier
              </span>
            </Link>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Reliable, transparent water tanker delivery for homes, societies, and commercial infrastructure.
            </p>
          </div>

          {/* Quick links */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Platform</h4>
            <ul className="mt-3 space-y-1 text-xs">
              <li>
                <Link href="/" className="inline-flex min-h-[44px] items-center hover:text-sky-400 transition">Find Water</Link>
              </li>
              {(!user || user.role === "CUSTOMER") && (
                <li>
                  <Link href="/request-tanker" className="inline-flex min-h-[44px] items-center hover:text-sky-400 transition">Book a Tanker</Link>
                </li>
              )}
              <li>
                <Link href="/tankers" className="inline-flex min-h-[44px] items-center hover:text-sky-400 transition">Fleet Capacities</Link>
              </li>
              {user?.role === "CUSTOMER" && (
                <li>
                  <Link href="/orders" className="inline-flex min-h-[44px] items-center hover:text-sky-400 transition">Order History</Link>
                </li>
              )}
            </ul>
          </div>

          {/* Suppliers & Partners */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Suppliers & Fleet</h4>
            <ul className="mt-3 space-y-1 text-xs">
              <li>
                <Link href="/register#credentials" className="inline-flex min-h-[44px] items-center hover:text-sky-400 transition">Register as Supplier</Link>
              </li>
              <li>
                <Link href="/supplier" className="inline-flex min-h-[44px] items-center hover:text-sky-400 transition">Supplier Portal</Link>
              </li>
            </ul>
          </div>

          {/* Standards & Transparency */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Quality & Safety</h4>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Supplier and tanker listings are reviewed by the Nirmala Water Supplier operations team. Delivery prices are shown before booking.
            </p>
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-400 border border-sky-400/20">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              Verified listings
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-slate-800/80 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Nirmala Water Supplier. Water delivery, made simple.</p>
        </div>
      </div>
    </footer>
  );
}

