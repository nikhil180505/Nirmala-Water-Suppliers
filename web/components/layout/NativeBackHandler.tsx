"use client";

import { useEffect, useRef } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

export function NativeBackHandler() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  const routeStack = useRef<string[]>([]);
  const lastRoute = useRef<string | null>(null);
  const currentState = useRef({ pathname, isLoading, role: user?.role });
  currentState.current = { pathname, isLoading, role: user?.role };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    document.body.classList.add("capacitor-app");
    return () => document.body.classList.remove("capacitor-app");
  }, []);

  useEffect(() => {
    const resetHistory = () => {
      routeStack.current = [];
      lastRoute.current = null;
    };
    window.addEventListener("nws:native-history-reset", resetHistory);
    return () => window.removeEventListener("nws:native-history-reset", resetHistory);
  }, []);

  useEffect(() => {
    const route = `${window.location.pathname}${window.location.search}`;
    const previous = lastRoute.current;
    const stack = routeStack.current;
    if (!previous) {
      stack.push(route);
    } else if (previous !== route) {
      if (stack.length > 1 && stack.at(-2) === route) {
        stack.pop();
      } else if (stack.at(-1) !== route) {
        // Authentication commonly replaces the login route with the saved
        // destination. Keep that replace from leaving a dead login back step.
        if (user && /^\/(login|register)(?:[/?#]|$)/.test(stack.at(-1) ?? "")) {
          stack[stack.length - 1] = route;
        } else {
          stack.push(route);
        }
      }
    }
    lastRoute.current = route;
  }, [pathname, user]);

  // Mobile browsers and WebViews can leave the site when Back reaches the
  // first Home entry. Keep a same-URL guard entry behind Home so Back stays
  // inside NWS; in-app route history remains available above it.
  useEffect(() => {
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!isMobile && !isStandalone && !Capacitor.isNativePlatform()) return;

    const ensureHomeGuard = () => {
      if (window.location.pathname !== "/" || window.history.state?.__nwsHomeBackGuard === true) return;
      window.history.pushState(
        { ...(window.history.state ?? {}), __nwsHomeBackGuard: true },
        "",
        window.location.href
      );
    };
    const keepHomeOpen = () => ensureHomeGuard();

    ensureHomeGuard();
    window.addEventListener("popstate", keepHomeOpen);
    return () => window.removeEventListener("popstate", keepHomeOpen);
  }, [pathname]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let listener: Awaited<ReturnType<typeof App.addListener>> | undefined;
    const handleNativeBack = () => {
      const state = currentState.current;
      if (state.isLoading) return;

      const modalClose = document.querySelector<HTMLButtonElement>("[data-native-back-close]");
      if (modalClose) {
        modalClose.click();
        return;
      }

      const stack = routeStack.current;
      if (stack.length > 1) {
        stack.pop();
        const target = stack[stack.length - 1];
        lastRoute.current = target;
        router.replace(target);
        return;
      }

      // Do not delegate to WebView history here. Capacitor's canGoBack can be
      // true because of the remote server URL/redirect chain even when the
      // user is already at the app's Home screen; WebView.goBack then leaves
      // the app and looks like Android closed it. Use only the in-app route
      // stack and safe route fallbacks below.
      if (state.pathname.startsWith("/admin/orders/")) {
        router.replace("/admin/orders");
      } else if (state.pathname.startsWith("/orders/")) {
        router.replace(state.role === "ADMIN" ? "/admin/orders" : state.role === "SUPPLIER" ? "/supplier/orders" : "/orders");
      } else if (state.role === "ADMIN") {
        router.replace("/admin");
      } else if (state.role === "SUPPLIER") {
        router.replace("/supplier");
      } else if (state.pathname !== "/") {
        router.replace("/");
      }
    };
    // MainActivity consumes Android system Back and forwards it here. The
    // Capacitor event remains supported for platforms without that override.
    window.addEventListener("nws:native-back", handleNativeBack);
    void App.addListener("backButton", handleNativeBack).then((handle) => {
      if (disposed) void handle.remove();
      else listener = handle;
    }).catch((error: unknown) => {
      console.error("Unable to register native back navigation", error);
    });
    return () => {
      disposed = true;
      window.removeEventListener("nws:native-back", handleNativeBack);
      if (listener) void listener.remove();
    };
  }, [router]);

  return null;
}
