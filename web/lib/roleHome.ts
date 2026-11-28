import type { AuthUser } from "@/types/auth";

const SHARED_PREFIXES = ["/account", "/notifications"];

const CUSTOMER_PREFIXES = [
  "/orders",
  "/request-tanker",
  "/requests",
  "/tankers",
  "/book",
];

const SUPPLIER_PREFIXES = ["/supplier"];

const ADMIN_PREFIXES = ["/admin"];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function matchesAnyPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => matchesPrefix(pathname, prefix));
}

function extractPathname(target: string): string {
  const queryIdx = target.indexOf("?");
  const hashIdx = target.indexOf("#");
  const cutIdx = queryIdx === -1 ? hashIdx : hashIdx === -1 ? queryIdx : Math.min(queryIdx, hashIdx);
  return cutIdx === -1 ? target : target.slice(0, cutIdx);
}

function hasUnsafePathNormalization(pathname: string): boolean {
  try {
    const normalizedPath = new URL(pathname, "https://nws.invalid").pathname;
    const decodedPath = decodeURIComponent(pathname);
    return normalizedPath !== pathname
      || /%(?:2f|5c)/i.test(pathname)
      || decodedPath.includes("\\")
      || decodedPath.split("/").some((segment) => segment === "." || segment === "..");
  } catch {
    return true;
  }
}

export function roleHome(role: AuthUser["role"], requestedPath?: string | null): string {
  const fallback = role === "SUPPLIER" ? "/supplier" : role === "ADMIN" ? "/admin" : "/";

  if (!requestedPath || typeof requestedPath !== "string") return fallback;
  if (!requestedPath.startsWith("/") || requestedPath.startsWith("//") || requestedPath.includes("\\")) {
    return fallback;
  }

  const pathname = extractPathname(requestedPath);
  if (hasUnsafePathNormalization(pathname)) return fallback;

  // Shared routes accessible by any authenticated role
  if (matchesAnyPrefix(pathname, SHARED_PREFIXES)) {
    return requestedPath;
  }

  if (role === "CUSTOMER") {
    if (pathname === "/") return "/";
    if (matchesAnyPrefix(pathname, CUSTOMER_PREFIXES)) {
      return requestedPath;
    }
  } else if (role === "SUPPLIER") {
    if (matchesAnyPrefix(pathname, SUPPLIER_PREFIXES)) {
      return requestedPath;
    }
  } else if (role === "ADMIN") {
    if (matchesAnyPrefix(pathname, ADMIN_PREFIXES)) {
      return requestedPath;
    }
  }

  return fallback;
}

