"use client";

import { useState } from "react";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/services/apiClient";
import type { Order } from "@/types/order";
import { Button } from "@/components/ui/Button";

interface CancelOrderControlProps {
  orderId: string;
  onCancelled: (order: Order) => void;
}

export function CancelOrderControl({ orderId, onCancelled }: CancelOrderControlProps) {
  const [showConfirm, setShowConfirm] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleCancel() {
    setError(null);
    setIsSubmitting(true);
    try {
      const order = await orderService.cancel(orderId, reason || undefined);
      onCancelled(order);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel this order.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!showConfirm) {
    return (
      <button
        onClick={() => setShowConfirm(true)}
        className="text-sm font-medium text-status-danger hover:underline inline-flex items-center min-h-[44px]"
      >
        Cancel this order
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-3 border border-line p-4">
      <p className="text-sm text-ink">Are you sure you want to cancel this order?</p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional)"
        rows={2}
        className="rounded border border-line bg-surface-raised px-3 py-2 text-sm text-ink placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      />
      {error && <p className="text-sm text-status-danger">{error}</p>}
      <div className="flex gap-2">
        <Button variant="ghost" onClick={handleCancel} isLoading={isSubmitting}>
          Confirm cancellation
        </Button>
        <Button variant="ghost" onClick={() => setShowConfirm(false)}>
          Keep order
        </Button>
      </div>
    </div>
  );
}
