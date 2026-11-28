"use client";

import { useEffect, useState } from "react";

export type ToastKind = "success" | "error" | "info";
export interface ToastMessage { id: string; title: string; message?: string; kind: ToastKind; }

export function notify(title: string, kind: ToastKind = "success", message?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ToastMessage>("nws:toast", { detail: { id: `${Date.now()}-${Math.random()}`, title, message, kind } }));
}

export function ToastViewport() {
  const [items, setItems] = useState<ToastMessage[]>([]);
  useEffect(() => {
    const onToast = (event: Event) => {
      const toast = (event as CustomEvent<ToastMessage>).detail;
      setItems((current) => [...current, toast].slice(-4));
      window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== toast.id)), 5000);
    };
    window.addEventListener("nws:toast", onToast);
    return () => window.removeEventListener("nws:toast", onToast);
  }, []);
  return <div aria-live="polite" aria-relevant="additions removals" className="fixed bottom-4 right-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
    {items.map((item) => <div key={item.id} role={item.kind === "error" ? "alert" : "status"} className={`toast-enter flex items-start gap-3 rounded-xl border bg-white p-4 shadow-xl ${item.kind === "error" ? "border-red-200" : item.kind === "success" ? "border-emerald-200" : "border-slate-200"}`}>
      <span aria-hidden="true" className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${item.kind === "error" ? "bg-red-50 text-red-700" : item.kind === "success" ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-700"}`}>{item.kind === "error" ? "!" : item.kind === "success" ? "✓" : "i"}</span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900">{item.title}</span>{item.message && <span className="mt-1 block text-xs leading-5 text-slate-600">{item.message}</span>}</span>
      <button type="button" onClick={() => setItems((current) => current.filter((toast) => toast.id !== item.id))} aria-label="Dismiss notification" className="rounded px-1 text-slate-400 hover:text-slate-700">×</button>
    </div>)}
  </div>;
}
