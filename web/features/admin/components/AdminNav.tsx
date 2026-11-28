"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "@/i18n/LocaleProvider";

const items = [
  { href: "/admin", label: "Home", exact: true, icon: "M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6" },
  { href: "/admin/operations", label: "Operations", icon: "M4 5h16M4 12h16M4 19h16M8 5v14" },
  { href: "/admin/analytics", label: "Analytics", icon: "M3 3v18h18M7 14l4-4 4 3 6-7" },
  { href: "/account", label: "Account", icon: "M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" },
];

export function AdminNav({ mobileOnly = false }: { mobileOnly?: boolean }) {
  const pathname = usePathname();
  const { t } = useLocale();
  return (
    <>
      <aside className={mobileOnly ? "hidden" : "ops-sidebar"} aria-label="Admin navigation">
        <nav className="ops-nav-links">
          {items.map((item) => {
            const active = item.exact ? pathname === item.href : item.href === "/admin/operations" ? pathname.startsWith("/admin/") && pathname !== "/admin/analytics" : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className="ops-nav-link">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg>
              <span>{t(item.label)}</span>
            </Link>;
          })}
          <Link href="/notifications" className="ops-nav-link ops-desktop-only">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg><span>{t("Notifications")}</span>
          </Link>
        </nav>
      </aside>
      <nav className="ops-mobile-nav" aria-label="Admin navigation">
        {items.map((item) => {
          const active = item.exact ? pathname === item.href : item.href === "/admin/operations" ? pathname.startsWith("/admin/") && pathname !== "/admin/analytics" : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className="ops-mobile-nav-link">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg><span>{t(item.label)}</span>
          </Link>;
        })}
      </nav>
    </>
  );
}

