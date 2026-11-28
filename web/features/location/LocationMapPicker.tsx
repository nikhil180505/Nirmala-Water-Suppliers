"use client";

import dynamic from "next/dynamic";

const LocationMap = dynamic(() => import("./LocationMap"), {
  ssr: false,
  loading: () => <div className="flex h-64 items-center justify-center rounded-lg border border-line bg-surface text-sm text-ink-muted">Loading map…</div>,
});

export default LocationMap;
