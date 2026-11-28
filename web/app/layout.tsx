import type { Metadata } from "next";
import { AuthProvider } from "./providers";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BottomNavigation } from "@/components/layout/BottomNavigation";
import { ToastViewport } from "@/components/ui/ToastViewport";
import { NativeBackHandler } from "@/components/layout/NativeBackHandler";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nirmala Water Supplier | Water Delivery & Tanker Logistics",
  description: "Book nearby water tankers, manage your fleet, and track live water deliveries with Nirmala Water Supplier.",
  icons: { icon: "/nws-mark.svg", shortcut: "/nws-mark.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="font-body scroll-smooth">
      <body className="flex min-h-screen flex-col bg-[#F4F6F9] text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-md focus:outline-none focus:ring-2 focus:ring-white"
        >
          Skip to main content
        </a>
        <LocaleProvider>
          <AuthProvider>
            <NativeBackHandler />
            <Header />
            <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none pb-20 sm:pb-0">
              {children}
            </main>
            <Footer />
            <BottomNavigation />
            <ToastViewport />
          </AuthProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
