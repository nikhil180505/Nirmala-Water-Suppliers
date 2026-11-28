"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/services/apiClient";
import { notificationService } from "@/services/notificationService";

/** Keep the navigation badge current, including when a background tab returns. */
export function useNotificationCount(enabled: boolean) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    const result = await notificationService.getMine();
    setCount(result.unreadCount);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return;
    }

    let stopped = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        await refresh();
      } catch (error) {
        // Stop retrying when the session is no longer authorized. Auth state
        // changes will re-run this effect when the user signs in again.
        if (error instanceof ApiError && [401, 403].includes(error.status)) stopped = true;
      } finally {
        inFlight = false;
        if (!stopped) timer = setTimeout(update, 10_000);
      }
    };
    const onReturn = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        void update();
      }
    };
    const onNotificationsChanged = (event: Event) => {
      const unreadCount = (event as CustomEvent<{ unreadCount?: unknown }>).detail?.unreadCount;
      if (typeof unreadCount === "number" && Number.isFinite(unreadCount)) {
        setCount(unreadCount);
        return;
      }
      onReturn();
    };

    void update();
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("notifications:changed", onNotificationsChanged);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("notifications:changed", onNotificationsChanged);
    };
  }, [enabled, refresh]);

  return count;
}
