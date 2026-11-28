"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { notificationService } from "@/services/notificationService";
import { ApiError } from "@/services/apiClient";
import type { AppNotification } from "@/types/notification";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { usePolling } from "@/hooks/usePolling";

const RECENT_NOTIFICATION_LIMIT = 5;

export default function NotificationsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  const fetchNotifications = useCallback(async () => {
    const result = await notificationService.getMine();
    const visibleItems = showAll ? result.items : result.items.slice(0, RECENT_NOTIFICATION_LIMIT);
    const unreadIds = visibleItems.filter((item) => !item.isRead).map((item) => item.id);
    if (unreadIds.length) {
      await notificationService.markDisplayedRead(unreadIds);
      const updated = await notificationService.getMine();
      window.dispatchEvent(new CustomEvent("notifications:changed", { detail: { unreadCount: updated.unreadCount } }));
      return updated;
    }
    window.dispatchEvent(new CustomEvent("notifications:changed", { detail: { unreadCount: result.unreadCount } }));
    return result;
  }, [showAll]);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login?redirect=/notifications#credentials");
  }, [authLoading, user, router]);
  usePolling(fetchNotifications, [user?.id, showAll], {
    enabled: Boolean(user),
    intervalMs: 10_000,
    onResult: (result) => { setItems(result.items); setError(""); setLoading(false); },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not load notifications."),
  });

  async function load() {
    try {
      const result = await fetchNotifications();
      setItems(result.items);
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load notifications.");
    } finally { setLoading(false); }
  }

  if (authLoading || !user || loading) return <div className="flex justify-center py-24"><Spinner /></div>;
  const visibleItems = showAll ? items : items.slice(0, RECENT_NOTIFICATION_LIMIT);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-primary-100 bg-gradient-to-br from-white via-primary-50/70 to-accent-50/60 p-5 shadow-sm sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-xl text-primary-600 shadow-sm">✦</span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-600">Your activity</p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink">Notifications</h1>
              <p className="mt-2 max-w-lg text-sm leading-6 text-ink-muted">Your latest booking, supplier, and payment updates.</p>
            </div>
          </div>
          <Button type="button" variant="ghost" onClick={() => void load()}>Refresh</Button>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-status-danger/10 p-3 text-sm text-status-danger">{error}</p>}
      {items.length === 0 ? (
        <Card className="mt-6 p-8 text-center sm:p-12">
          <span aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary-50 text-2xl text-primary-600">✓</span>
          <p className="mt-4 font-semibold text-ink">You&apos;re all caught up</p>
          <p className="mt-1 text-sm text-ink-muted">New booking, approval, and payment updates will appear here.</p>
        </Card>
      ) : (
        <>
        <div className="mt-6 flex items-center justify-between gap-3">
          <p className="text-sm text-ink-muted" aria-live="polite">
            {showAll
              ? `Showing ${visibleItems.length} recent notifications`
              : `Showing the ${visibleItems.length} latest ${visibleItems.length === 1 ? "notification" : "notifications"}`}
          </p>
          {items.length > RECENT_NOTIFICATION_LIMIT && (
            <Button type="button" variant="ghost" onClick={() => setShowAll((current) => !current)} aria-expanded={showAll}>
              {showAll ? "Show latest 5" : `Show all ${items.length} recent`}
            </Button>
          )}
        </div>
        <ul className="mt-3 space-y-3">
          {visibleItems.map((item, index) => (
            <li key={item.id} className="animate-[route-arrive_.28s_ease-out_both]" style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
              <Card className="p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
                <div className="flex items-start gap-3 sm:gap-4">
                  <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600">{item.isRead ? "✓" : "•"}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <h2 className="font-semibold text-ink">{item.title}</h2>
                      {!item.isRead && <span className="rounded-full bg-primary-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-primary-700">New</span>}
                    </div>
                    <p className="mt-1 text-sm leading-6 text-ink-muted">{item.message}</p>
                    <time className="mt-3 block text-xs text-ink-muted" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
        </>
      )}
    </div>
  );
}
