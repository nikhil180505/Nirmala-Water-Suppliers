"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, description, confirmLabel, busy = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onCancel(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onCancel]);
  return <div className="fixed inset-0 z-[90] grid place-items-center bg-[#061826]/55 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
    <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description" className="toast-enter w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
      <p className="text-[10px] font-bold uppercase tracking-[.18em] text-primary-600">Please confirm</p><h2 id="confirm-title" className="mt-2 text-xl font-semibold text-slate-900">{title}</h2><p id="confirm-description" className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
      <div className="mt-6 flex justify-end gap-2"><Button ref={cancelRef} type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button><Button type="button" onClick={onConfirm} isLoading={busy}>{confirmLabel}</Button></div>
    </section>
  </div>;
}
