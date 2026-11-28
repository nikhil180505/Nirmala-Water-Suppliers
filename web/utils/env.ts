// NEXT_PUBLIC_ vars are baked in at build time. Fail a production build when
// the API origin is missing: a localhost fallback would point real visitors
// at their own machines and make the deployment appear broken.
const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;

if (process.env.NODE_ENV === "production" && !configuredApiUrl) {
  throw new Error("NEXT_PUBLIC_API_URL must be set to the backend origin for production builds.");
}

export const env = {
  apiUrl: configuredApiUrl || "http://localhost:4000",
};
