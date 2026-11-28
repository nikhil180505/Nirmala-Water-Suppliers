import { apiClient } from "./apiClient";
import type { Review, CreateReviewInput } from "@/types/review";

export const reviewService = {
  create: (input: CreateReviewInput) => apiClient.post<Review>("/api/reviews", input),
};
