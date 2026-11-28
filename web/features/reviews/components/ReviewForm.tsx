"use client";

import { useState, type FormEvent } from "react";
import { reviewService } from "@/services/reviewService";
import { ApiError } from "@/services/apiClient";
import type { Review } from "@/types/review";
import { Button } from "@/components/ui/Button";
import { StarRatingInput } from "./StarRatingInput";

interface ReviewFormProps {
  orderId: string;
  onSubmitted: (review: Review) => void;
}

export function ReviewForm({ orderId, onSubmitted }: ReviewFormProps) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (rating === 0) {
      setError("Please select a rating.");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const review = await reviewService.create({ orderId, rating, comment: comment || undefined });
      onSubmitted(review);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit your review.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <StarRatingInput value={rating} onChange={setRating} />
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="How was your delivery? (optional)"
        rows={3}
        className="rounded border border-line bg-surface-raised px-3 py-2 text-sm text-ink placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      />
      {error && <p className="text-sm text-status-danger">{error}</p>}
      <Button type="submit" isLoading={isSubmitting} className="self-start">
        Submit review
      </Button>
    </form>
  );
}
