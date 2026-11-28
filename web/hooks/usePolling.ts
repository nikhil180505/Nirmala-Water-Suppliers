"use client";

import { useEffect, useRef } from "react";
import { ApiError } from "@/services/apiClient";

interface PollingOptions<T> {
  /** Delay before the next poll; may depend on how long polling has run. */
  intervalMs: number | ((elapsedMs: number) => number);
  /** Return false to stop polling (e.g. the order reached a terminal state). */
  shouldContinue?: (result: T) => boolean;
  onResult: (result: T) => void;
  onError?: (err: unknown) => void;
  enabled?: boolean;
}

// Sequential polling with setTimeout (never setInterval): the next request
// is only scheduled after the previous one finished, so slow responses
// can't pile up overlapping requests. Stops on unmount, when shouldContinue
// returns false, and on auth/permission/not-found errors (401/403/404) —
// retrying those would only hammer the API and the rate limiter.
export function usePolling<T>(fetcher: () => Promise<T>, deps: unknown[], options: PollingOptions<T>) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const enabled = options.enabled ?? true;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const startedAt = Date.now();

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };

    const schedule = (delay: number) => {
      clearTimer();
      if (cancelled || document.visibilityState === "hidden") return;
      // A small jitter prevents many open dashboards from polling in lockstep.
      const jitter = Math.floor(Math.random() * Math.min(1500, Math.max(250, delay * 0.2)));
      timer = setTimeout(tick, delay + jitter);
    };

    const tick = async () => {
      if (cancelled || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      let keepGoing = true;
      let delay = 0;
      try {
        const result = await fetcherRef.current();
        if (cancelled) return;
        optionsRef.current.onResult(result);
        keepGoing = optionsRef.current.shouldContinue?.(result) ?? true;
      } catch (err) {
        if (cancelled) return;
        optionsRef.current.onError?.(err);
        if (err instanceof ApiError && [401, 403, 404].includes(err.status)) keepGoing = false;
      } finally {
        inFlight = false;
      }
      if (cancelled || !keepGoing) return;
      const { intervalMs } = optionsRef.current;
      delay = typeof intervalMs === "function" ? intervalMs(Date.now() - startedAt) : intervalMs;
      schedule(delay);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") clearTimer();
      else if (!inFlight && !timer) schedule(250);
    };

    tick();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
}
