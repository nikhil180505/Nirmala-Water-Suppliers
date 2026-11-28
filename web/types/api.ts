// Mirrors the response envelope every backend endpoint returns
// (see backend/src/middleware/errorHandler.ts and every controller).

export interface ApiSuccessBody<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  counts?: any;
  summary?: unknown;
  message?: string;
}

export interface ApiErrorBody {
  success: false;
  message: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}
