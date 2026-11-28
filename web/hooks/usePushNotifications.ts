"use client";

import { useState, useEffect, useCallback } from "react";
import { pushNotificationService, PermissionState, PushStatusResponse } from "@/services/pushNotificationService";
import { useAuth } from "./useAuth";

export function usePushNotifications() {
  const { user } = useAuth();
  const [permission, setPermission] = useState<PermissionState>("default");
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBannerDismissed, setIsBannerDismissed] = useState(true);

  // Load permission state & dismiss status on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const currentPerm = pushNotificationService.getPermissionState();
    setPermission(currentPerm);

    const dismissedUntil = localStorage.getItem("nws_push_dismissed_until");
    const isDismissed = dismissedUntil ? Number(dismissedUntil) > Date.now() : false;
    setIsBannerDismissed(isDismissed || currentPerm === "granted");
  }, []);

  // Fetch server status when logged in
  useEffect(() => {
    if (!user) return;
    let isMounted = true;
    pushNotificationService
      .getStatus()
      .then((st) => {
        if (isMounted) setStatus(st);
      })
      .catch(() => {
        // Backend push status optional if offline
      });
    return () => {
      isMounted = false;
    };
  }, [user]);

  const requestPermission = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await pushNotificationService.requestPermissionAndRegister();
      setPermission(result.permission);
      if (result.permission === "granted") {
        setIsBannerDismissed(true);
        if (user) {
          const updated = await pushNotificationService.getStatus();
          setStatus(updated);
        }
      } else if (result.error) {
        setErrorMessage(result.error);
      }
      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Notification request failed";
      setErrorMessage(msg);
      return { permission: "denied" as PermissionState, error: msg };
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const dismissBanner = useCallback((days: number = 7) => {
    if (typeof window !== "undefined") {
      const expiry = Date.now() + days * 24 * 60 * 60 * 1000;
      localStorage.setItem("nws_push_dismissed_until", String(expiry));
    }
    setIsBannerDismissed(true);
  }, []);

  const sendTestNotification = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await pushNotificationService.sendTestPush();
      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to send test push";
      setErrorMessage(msg);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    permission,
    status,
    isLoading,
    errorMessage,
    showBanner: !isBannerDismissed && permission !== "granted" && permission !== "unsupported",
    requestPermission,
    dismissBanner,
    sendTestNotification,
  };
}
