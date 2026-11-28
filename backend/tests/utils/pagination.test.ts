import { buildPaginationMeta, resolvePagination } from "../../src/utils/pagination";

describe("pagination helpers", () => {
  it("uses page one and the default limit when no values are provided", () => {
    expect(resolvePagination({})).toEqual({ page: 1, limit: 20, skip: 0, take: 20 });
  });

  it("calculates the offset for a requested page", () => {
    expect(resolvePagination({ page: 3, limit: 10 })).toEqual({ page: 3, limit: 10, skip: 20, take: 10 });
  });

  it("caps the requested limit at 100", () => {
    expect(resolvePagination({ page: 2, limit: 500 })).toEqual({ page: 2, limit: 100, skip: 100, take: 100 });
  });

  it.each([0, -1, Number.NaN])("falls back for nonpositive or invalid page %s", (page) => {
    expect(resolvePagination({ page, limit: 10 }).page).toBe(1);
  });

  it.each([0, -10, Number.NaN])("uses default limit for nonpositive or invalid limit %s", (limit) => {
    expect(resolvePagination({ page: 1, limit }).limit).toBe(20);
  });

  it("floors positive fractional page and limit inputs", () => {
    expect(resolvePagination({ page: 2.8, limit: 5.9 })).toEqual({ page: 2, limit: 5, skip: 5, take: 5 });
  });

  it("builds metadata for a partially filled final page", () => {
    expect(buildPaginationMeta(2, 10, 11)).toEqual({ page: 2, limit: 10, totalCount: 11, totalPages: 2 });
  });

  it("reports one page for an empty result set", () => {
    expect(buildPaginationMeta(1, 20, 0)).toEqual({ page: 1, limit: 20, totalCount: 0, totalPages: 1 });
  });
});
