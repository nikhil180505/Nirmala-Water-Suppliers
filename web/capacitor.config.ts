import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL ?? "https://web-five-amber-51.vercel.app";
const isHttp = serverUrl.startsWith("http://");

const config: CapacitorConfig = {
  appId: "com.nirmalawatersupplier.app",
  appName: "Nirmala Water Supplier",
  // The Next.js frontend is server-rendered and deployed separately, so the
  // installed shell loads its HTTPS production origin. Keep this configurable
  // for local device testing and future branded environments.
  webDir: "mobile-shell",
  server: {
    url: serverUrl,
    cleartext: isHttp,
    allowNavigation: [
      "web-five-amber-51.vercel.app",
      "backend-xi-two-99.vercel.app",
      "localhost",
      "10.0.2.2",
    ],
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
