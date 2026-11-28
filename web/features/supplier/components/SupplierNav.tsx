"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNotificationCount } from "@/hooks/useNotificationCount";
import { useLocale } from "@/i18n/LocaleProvider";

const items = [
  { href: "/supplier", label: "Home", exact: true, icon: "M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6" },
  { href: "/supplier/orders", label: "Orders", icon: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" },
  { href: "/supplier/analytics", label: "Analytics", icon: "M3 3v18h18M7 14l4-4 4 3 6-7" },
  { href: "/account", label: "Account", icon: "M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" },
];

export function SupplierNav({ mobileOnly = false }: { mobileOnly?: boolean }) {
  const pathname = usePathname();
  const { t } = useLocale();
  const unreadCount = useNotificationCount(true);
  return (
    <>
      <aside className={mobileOnly ? "hidden" : "ops-sidebar"} aria-label="Supplier navigation">
        <nav className="ops-nav-links">
          {items.map((item) => {
            const active = item.href === "/account" ? pathname === "/account" || pathname.startsWith("/supplier/tankers") : item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className="ops-nav-link">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg>
              <span>{t(item.label)}</span>
            </Link>;
          })}
          <Link href="/notifications" className="ops-nav-link ops-desktop-only">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
            <span>{t("Notifications")}</span>{unreadCount > 0 && <span className="ops-nav-count">{unreadCount}</span>}
          </Link>
        </nav>
      </aside>
      <nav className="ops-mobile-nav" aria-label="Supplier navigation">
        {items.map((item) => {
          const active = item.href === "/account" ? pathname === "/account" || pathname.startsWith("/supplier/tankers") : item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className="ops-mobile-nav-link">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg><span>{t(item.label)}</span>
          </Link>;
        })}
      </nav>
    </>
  );
}

