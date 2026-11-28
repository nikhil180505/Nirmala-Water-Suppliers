// Shared pagination helper — any list endpoint (suppliers, tankers, orders,
// reviews...) can reuse this instead of reimplementing page/limit math.

export interface PaginationQuery {
  page?: number;
  limit?: number;
}

export interface PaginationParams {
  skip: number;
  take: number;
  page: number;
  limit: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function resolvePagination(query: PaginationQuery): PaginationParams {
  const page = query.page && query.page > 0 ? Math.floor(query.page) : 1;
  const limit =
    query.limit && query.limit > 0 ? Math.min(Math.floor(query.limit), MAX_LIMIT) : DEFAULT_LIMIT;

  return { page, limit, skip: (page - 1) * limit, take: limit };
}

export function buildPaginationMeta(page: number, limit: number, totalCount: number) {
  return {
    page,
    limit,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / limit)),
  };
}
