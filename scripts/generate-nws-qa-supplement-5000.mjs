import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const qaDir = path.join(root, "docs", "qa");
const workflow = [
  ["GUEST-BOOKING", "Guest", "/request-tanker", "Start a water request, choose a supported location, water type and capacity, then continue to authentication.", "The guest can proceed to sign-in with the full valid draft retained; protected order data stays hidden."],
  ["CUSTOMER-BOOK", "Customer", "/request-tanker", "Complete a supported tanker request using a synthetic customer account and inspect its confirmation.", "The order/request is created once with the selected options and backend-calculated total."],
  ["CUSTOMER-ORDERS", "Customer", "/orders", "Open bookings, inspect a booking detail, then return to the list.", "Customer returns to customer orders with the same page; only valid customer controls are present."],
  ["CUSTOMER-CANCEL", "Customer", "/orders", "Inspect a synthetic pending or accepted order and use its cancellation control once.", "Cancellation succeeds only for eligible customer-owned orders and is persisted by the API."],
  ["CUSTOMER-ACCOUNT", "Customer", "/account", "Open account, profile, saved address, password and language settings.", "Only existing supported account fields/actions appear; profile and address edits persist for this customer."],
  ["CUSTOMER-NOTIFY", "Customer", "/account", "Open notification settings and inspect browser permission and server delivery status.", "Browser permission, in-app notices and server push setup are explained separately; no paid-plan claim appears."],
  ["SUPPLIER-HOME", "Supplier", "/supplier", "Inspect availability, incoming requests, active work and recent activity.", "Supplier actions and statuses match the current backend; customer booking controls do not appear."],
  ["SUPPLIER-REQUEST", "Supplier", "/supplier", "Accept or reject a unique synthetic incoming request using an allowed response.", "Exactly one supported supplier action is persisted and other suppliers cannot act on it."],
  ["SUPPLIER-ORDERS", "Supplier", "/supplier/orders", "Filter and page through supplier orders, inspect an order, then return.", "Supplier returns to supplier order history; actions follow order status and supplier ownership."],
  ["SUPPLIER-DELIVERY", "Supplier", "/supplier/orders", "Advance an eligible synthetic order through existing dispatch, arrival and completion steps.", "Only valid next-state actions are offered; backend transition and payment state agree with UI."],
  ["SUPPLIER-TANKER", "Supplier", "/supplier/tankers", "Open My Tanker, inspect details/photos and edit supported tanker information.", "Existing tanker details save correctly; supplier cannot modify another supplier's tanker."],
  ["SUPPLIER-LOCATION", "Supplier", "/account", "Open Water Supply Location, set/update a synthetic point and revisit supplier home.", "Location updates only through Account and persists; no repeated home-screen location prompt appears."],
  ["SUPPLIER-ANALYTICS", "Supplier", "/supplier/analytics", "Choose existing time/tanker filters and inspect analytics results.", "Existing filters and backend metrics remain correct; unsupported filters/metrics are absent."],
  ["ADMIN-HOME", "Admin", "/admin", "Open Admin Home and navigate to Operations, Analytics and Account.", "Each route shows one focused workspace; no customer/supplier controls leak into admin navigation."],
  ["ADMIN-ORDERS", "Admin", "/admin/orders", "Filter/page orders, inspect a synthetic order, then use detail arrow and browser Back.", "Both return to Admin Orders with appropriate filter/page; customer cancellation/payment/review controls are hidden."],
  ["ADMIN-CUSTOMERS", "Admin", "/admin/customers", "Search/filter/page synthetic customers and suspend/reactivate only when needed.", "Server pagination, displayed states, targeted user IDs and API authorization agree."],
  ["ADMIN-PAYMENT-TERMS", "Admin", "/admin/customers", "Set a synthetic customer's terms to Standard, 7 days, and 30 days; reload and inspect API state.", "The customer profile payment term changes and persists for the exact selected profile. This is not a paid membership upgrade."],
  ["ADMIN-SUPPLIERS", "Admin", "/admin/suppliers", "Filter/page suppliers and approve/reject only run-owned pending fixtures.", "The backend records the exact supplier decision and role boundaries remain intact."],
  ["ADMIN-TANKERS", "Admin", "/admin/tankers", "Filter/page tanker records and approve/reject a run-owned fixture where supported.", "Only supported tanker states/actions are offered and persisted by the existing API."],
  ["ADMIN-ANALYTICS", "Admin", "/admin/analytics", "Select supported time and tanker filters, then inspect results and reload.", "Displayed metrics correspond to the selected backend query; filter values persist only where supported."],
];

const actions = [
  ["OPEN", "Open the route directly in a fresh browser context.", "Route, role guard, page title and API state are correct."],
  ["RELOAD", "Navigate to the route through the app, then reload it once.", "The page restores only intended session/draft/filter state and does not duplicate a write."],
  ["BACK", "Navigate to the next detail/action screen, then use browser or device Back.", "Return to the correct parent route and role without exiting the app or landing on a different role's history."],
  ["KEYBOARD", "Perform the main interaction with keyboard only, including Enter/Space where appropriate.", "Focus order and accessible names are clear; keyboard activation performs one action."],
  ["REPEAT", "Activate the primary action twice rapidly, then wait for completion.", "No duplicate write occurs; busy state and final backend result are accurate."],
];

const faults = [
  ["NORMAL", "Use the normal isolated environment with stable network.", "The supported workflow completes and the final UI agrees with server state."],
  ["SLOW-READ", "Delay the first relevant read response by 3 seconds, then release it.", "A loading state stays usable; no duplicate reads/actions or layout break occurs."],
  ["OFFLINE-ONCE", "Fail the first relevant request as a network error, restore the network and use the visible retry path.", "An honest recoverable error appears; retry loads current server state without duplicate writes."],
  ["SESSION-401", "Expire the synthetic session before the next protected request and observe refresh/reauth behavior.", "The app refreshes once or routes to sign-in safely; no unauthorized data or false success appears."],
  ["SERVER-500", "Return one controlled 500 for the relevant read/action, then restore the normal handler.", "A clear error state appears; retry or resubmission produces one correct result and no stale success."],
];

const environments = [
  ["CHROMIUM-SMALL", "Chromium", "320x568"],
  ["CHROMIUM-DESKTOP", "Chromium", "1440x900"],
  ["FIREFOX-MOBILE", "Firefox", "390x844"],
  ["WEBKIT-MOBILE", "WebKit/Safari", "390x844"],
  ["ANDROID-WEBVIEW", "Android WebView", "390x844"],
];
const locales = ["en", "hi"];
const columns = ["case_id", "workflow", "area", "persona", "locale", "browser", "viewport", "title", "preconditions", "steps", "ui_assertions", "api_database_assertions", "cleanup", "result", "evidence", "defect_id"];
const quote = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
const lines = [columns.join(",")];
let index = 0;
for (const [flow, persona, route, steps, uiExpected] of workflow) {
  for (const [action, actionSteps, actionExpected] of actions) {
    for (const [fault, faultSteps, faultExpected] of faults) {
      for (const [envId, browser, viewport] of environments) {
        for (const locale of locales) {
          index += 1;
          const area = flow.startsWith("ADMIN") ? "ADMIN" : flow.startsWith("SUPPLIER") ? "SUPPLIER" : flow.startsWith("CUSTOMER") ? "CUSTOMER" : "BOOKING";
          lines.push([
            `NWS-QA-X5000-${String(index).padStart(4, "0")}`, `${flow}-${action}-${fault}-${envId}-${locale}`, area, persona, locale, browser, viewport,
            `${flow}: ${action} × ${fault} (${locale})`,
            `Start in isolated local/staging only. Persona ${persona}; route ${route}; language ${locale}; scenario ${fault}. Use synthetic, case-tagged records only.`,
            `${steps} ${actionSteps} ${faultSteps}`,
            `${uiExpected} ${actionExpected} ${faultExpected} Check URL, visible role, focus, overflow, console/page errors and locale at the listed viewport.`,
            "Verify the actual request, authorization, response and persisted before/after state through existing APIs/database. Unauthorized or failed attempts must not mutate data.",
            "Remove only this case's uniquely tagged fixtures and verify cleanup; otherwise no writes.",
            "NOT RUN", "", "",
          ].map(quote).join(","));
        }
      }
    }
  }
}
if (index !== 5000) throw new Error(`Expected exactly 5,000 additional cases; generated ${index}`);
fs.writeFileSync(path.join(qaDir, "NWS_BROWSER_QA_5000_SUPPLEMENT.csv"), `${lines.join("\n")}\n`, "utf8");
fs.writeFileSync(path.join(qaDir, "NWS_BROWSER_QA_5000_SUPPLEMENT.json"), `${JSON.stringify({
  note: "5,000 additional NOT RUN cases, distinct IDs from the 6,272-case matrix: 20 workflows × 5 interactions × 5 network/session conditions × 5 browser targets × 2 locales.",
  workflows: workflow.length, interactions: actions.length, networkSessionConditions: faults.length, browserTargets: environments.length, locales: locales.length, caseCount: index,
}, null, 2)}\n`, "utf8");
console.log(`Generated ${index} additional NOT RUN cases; combined planned total is ${6272 + index}.`);
