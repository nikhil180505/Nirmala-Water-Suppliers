# Vibe UI Project Context

Last verified: 2026-11-09

## Audience and jobs

- Customer: choose a delivery location and submit a water tanker request, then track orders.
- Supplier: review incoming requests, manage active orders and availability, and maintain tanker and supply-location records.
- Admin: monitor platform activity and manage customers, suppliers, tankers, bookings, pricing, and analytics.

## Supported platforms and viewports

- Next.js 15 App Router frontend with responsive web and Capacitor mobile shells.
- Tailwind breakpoints are used alongside CSS breakpoints at 900px, 760px, and 640px.
- Key viewport checks: 360, 390, 430, 768, 1024, 1280, 1440, and 1920 CSS pixels.

## Design system and conventions

- React 18, TypeScript, Tailwind CSS 3.4, CSS variables in `web/app/globals.css`.
- No component library; shared primitives are in `web/components/ui`.
- Tokens include `--surface`, `--surface-raised`, `--border-line`, `--ink-primary`, `--blue-action`, focus-ring variables, 6–8px radii, and compact shadows.
- Existing maps use Leaflet; icons are inline SVG. No icon or animation package is installed.
- Role routes: customer `/`, `/request-tanker`, `/orders`, `/account`; supplier `/supplier`, `/supplier/orders`, `/supplier/analytics`, `/account`; admin `/admin`, `/admin/operations`, `/admin/analytics`, `/account`. Existing detail and management subroutes remain in place.

## Research and analytics

- Analytics use the existing `FleetPerformancePanel`, supplier/admin services, tanker selection for admins, and period filters Today/Week/Month/Year.
- No user research or product analytics supplied in this engagement.
- Browser screenshots captured for the public customer home at 360, 390, 430, 768, and 1440 widths; role dashboards were source-checked but not rendered with authenticated data.
