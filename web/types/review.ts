export interface Review {
  id: string;
  orderId: string;
  customerId: string;
  supplierId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface CreateReviewInput {
  orderId: string;
  rating: number;
  comment?: string;
}
