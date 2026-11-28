import { roleHome } from "../../../web/lib/roleHome";

describe("roleHome - segment-safe redirect policy", () => {
  it("allows valid customer booking and fleet paths", () => {
    expect(roleHome("CUSTOMER", "/book/tanker-1")).toBe("/book/tanker-1");
    expect(roleHome("CUSTOMER", "/book")).toBe("/book");
    expect(roleHome("CUSTOMER", "/tankers")).toBe("/tankers");
    expect(roleHome("CUSTOMER", "/tankers/t-123")).toBe("/tankers/t-123");
    expect(roleHome("CUSTOMER", "/orders")).toBe("/orders");
    expect(roleHome("CUSTOMER", "/orders/ord-1")).toBe("/orders/ord-1");
    expect(roleHome("CUSTOMER", "/request-tanker")).toBe("/request-tanker");
    expect(roleHome("CUSTOMER", "/requests/req-1")).toBe("/requests/req-1");
  });

  it("strictly rejects lookalike path prefixes", () => {
    expect(roleHome("CUSTOMER", "/book-fake")).toBe("/");
    expect(roleHome("CUSTOMER", "/booking")).toBe("/");
    expect(roleHome("CUSTOMER", "/tankers-evil")).toBe("/");
    expect(roleHome("SUPPLIER", "/supplier-portal-fake")).toBe("/supplier");
    expect(roleHome("ADMIN", "/admin-fake")).toBe("/admin");
  });

  it("permits shared routes for all authenticated roles", () => {
    expect(roleHome("CUSTOMER", "/account")).toBe("/account");
    expect(roleHome("SUPPLIER", "/account")).toBe("/account");
    expect(roleHome("ADMIN", "/account")).toBe("/account");
    expect(roleHome("CUSTOMER", "/notifications?unread=true")).toBe("/notifications?unread=true");
    expect(roleHome("SUPPLIER", "/notifications")).toBe("/notifications");
    expect(roleHome("ADMIN", "/notifications#top")).toBe("/notifications#top");
  });

  it("enforces role boundaries across customer, supplier, and admin", () => {
    expect(roleHome("CUSTOMER", "/supplier/orders")).toBe("/");
    expect(roleHome("CUSTOMER", "/admin")).toBe("/");
    expect(roleHome("SUPPLIER", "/admin/pricing")).toBe("/supplier");
    expect(roleHome("SUPPLIER", "/supplier/orders/123")).toBe("/supplier/orders/123");
    expect(roleHome("ADMIN", "/admin/suppliers")).toBe("/admin/suppliers");
  });

  it("blocks open redirects and malformed paths", () => {
    expect(roleHome("CUSTOMER", "//evil.com")).toBe("/");
    expect(roleHome("CUSTOMER", "/\\evil.com")).toBe("/");
    expect(roleHome("CUSTOMER", "https://evil.com")).toBe("/");
    expect(roleHome("CUSTOMER", "javascript:alert(1)")).toBe("/");
    expect(roleHome("CUSTOMER", null)).toBe("/");
    expect(roleHome("CUSTOMER", undefined)).toBe("/");
    expect(roleHome("CUSTOMER", "/")).toBe("/");
    expect(roleHome("CUSTOMER", "/orders/../admin")).toBe("/");
    expect(roleHome("CUSTOMER", "/orders/%2e%2e/admin")).toBe("/");
    expect(roleHome("CUSTOMER", "/orders%2fadmin")).toBe("/");
    expect(roleHome("CUSTOMER", "/orders%5cadmin")).toBe("/");
    expect(roleHome("CUSTOMER", "/orders/%ZZ")).toBe("/");
  });
});


