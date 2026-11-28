import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const qaDir = path.join(root, "docs", "qa");
const source = JSON.parse(fs.readFileSync(path.join(qaDir, "NWS_BROWSER_QA_MASTER_252.json"), "utf8"));
if (source.scenarios.length !== 252) throw new Error(`Expected 252 base scenarios; found ${source.scenarios.length}`);
const viewports = source.viewportMatrix;

const regressionFlows = [
  ["NAV-ADMIN-ORDER", "Admin", "Open /admin/orders, choose Inspect order, then use the visible back control and device/browser Back.", "Both return to /admin/orders with the prior order filter and page intact. Admin-only detail shows no customer cancel, payment-method, or review action."],
  ["NAV-CUSTOMER-ORDER", "Customer", "Open /orders, inspect an order, then use the detail back control and browser/device Back.", "Both return to /orders and preserve valid list state. Customer cancellation appears only when the current order status permits it."],
  ["NAV-SUPPLIER-ORDER", "Supplier", "Open /supplier/orders, inspect an order, then use browser/device Back.", "Return to /supplier/orders, never customer /orders. Supplier actions match the existing order state and API permissions."],
  ["NAV-APP-ROOT", "Customer", "Open a nested customer page in the installed Android app and press the system Back button; repeat at the customer home route.", "Nested routes return to the previous in-app route; at role home the existing platform exit behavior is used. The WebView does not close from an ordinary nested page."],
  ["AUTH-DRAFT-RESUME", "Guest", "As a guest, start a tanker request, select location, capacity and water type, proceed to login, authenticate a synthetic customer, then use Back and reload.", "The booking draft is preserved through authentication and navigation; no selected value is silently reset or replaced."],
  ["AUTH-ROLE-ROUTE", "Guest", "Open customer, supplier, and admin deep links directly, then use browser Back after each safe login redirect.", "Each route enforces the current role and returns to the correct role workspace without exposing protected data or customer tabs to other roles."],
  ["ADMIN-ACTION-GUARD", "Admin", "Open an order detail from Admin Operations and inspect every available action; attempt only actions displayed by the UI.", "No customer-only cancellation, payment-method, or review control is shown to Admin. Existing admin delivery override remains available only in its supported list/action flow."],
  ["ADMIN-PREMIUM-TERM", "Admin", "On Admin Customers, set a synthetic customer to Standard, 7-day, then 30-day payment terms; reload and inspect a new eligible order.", "The selected value persists through the admin API and is snapshotted only according to existing order rules. UI describes days as business payment terms, not a paid subscription."],
  ["ADMIN-CUSTOMER-PAGING", "Admin", "On Admin Customers, search/filter customers, page forward/back, reload, then update a customer term on a non-first page.", "Only one API page of records is rendered at a time; counts, search/filter semantics, selected page, and mutation target remain correct."],
  ["ADMIN-ORDER-PAGING", "Admin", "On Admin Orders, page through the unfiltered list, apply each existing status filter, then inspect and return from a detail.", "The page makes a bounded paginated request, count and controls match API metadata, and return preserves the chosen filter/page."],
  ["NOTIFICATION-STATE", "Customer", "In Account, inspect notifications in browser permission states default, granted, denied, unsupported; inspect server push status with and without delivery credentials.", "Copy distinguishes browser permission from server delivery setup and in-app notifications. It never implies that a paid plan enables push."],
  ["LANGUAGE-EN-HI", "Customer", "Switch English to Hindi and back from Account; visit Home, booking, orders, details, auth, and shared navigation; reload each route.", "Only English and simple Hindi are offered. The selected language persists, updates page language metadata, and translated controls/messages remain complete and usable across routes."],
  ["GST-UI-REMOVAL", "Customer", "Inspect Customer and Supplier account, booking, order and payment screens for tax/GST fields or charges.", "No unsupported GST entry, tax selector, or invented tax amount is presented; existing backend pricing totals remain accurate."],
  ["UTF8-ALL-ROUTES", "Guest", "Visit all current routes and inspect text, symbols, arrows, Hindi copy, browser console and HTML source rendering.", "No mojibake/replacement characters appear; currency, punctuation and icons render correctly in the selected locale."],
  ["LIST-BOUNDED", "Admin", "Inspect Customers, Suppliers, Tankers, Orders, Analytics, Reviews/Notifications where present; monitor list API query parameters and loaded records.", "Large record lists use existing server pagination or a bounded supported query. No UI fetches and renders an unbounded table when backend pagination is available."],
  ["LATENCY-RESILIENCE", "Customer", "Measure cold and warm navigation for home, booking options, customer orders and detail on the isolated QA environment; inject a delayed/failing read and retry.", "Record route/API timings, request count, console/page errors and long tasks. Loading, timeout and retry states are usable; do not assert a performance target absent from project requirements."],
  ["API-ROLE-ENFORCEMENT", "Admin", "For Customer, Supplier and Admin, inspect UI actions and directly request the matching write API with that role on synthetic data.", "The UI shows only supported role actions and the server independently enforces its current role/ownership rules. Unauthorized attempts do not mutate records."],
  ["BROWSER-HISTORY", "Guest", "Traverse public home, login/register, booking and account-protected redirects using links, browser Back/Forward, refresh, and direct URLs.", "URL, screen, auth state and draft state stay synchronized; Back never lands on an unrelated role page."],
  ["SMALL-SCREEN-CONTROLS", "Customer", "At 320x568 and 360x800, operate the primary flow with touch and keyboard; open/close dialogs, dropdowns and mobile navigation.", "No horizontal overflow or clipped controls; overlays fit above the keyboard and bottom navigation; focus remains visible and primary actions are reachable."],
  ["ADMIN-WORKSPACE-ROUTES", "Admin", "Navigate Home, Operations, Analytics, Account, Customers, Suppliers, Tankers, Orders, pricing/lookup management and existing notification route.", "One selected workspace page is shown at a time; every existing admin capability is reachable, role protected and returns to its correct parent route."],
];

const checks = [
  ["back", "Use browser/device Back after the named flow.", "Return to the correct parent route and retain relevant list/booking state."],
  ["forward", "Use Forward after Back, then reload the resulting route.", "URL and visible page agree; no unrelated customer route, blank page, or lost authorized state."],
  ["direct", "Open the route directly in a fresh context and wait for auth restoration.", "Role guard and safe fallback are correct; no protected data flashes."],
  ["action", "Inspect and activate each action that is rendered for this persona using synthetic records.", "Only supported role/status actions appear; successful action persists and forbidden action is absent or safely rejected without mutation."],
  ["failure", "Repeat the flow with its read request delayed, offline once, and returned as a recoverable server error.", "A clear loading/error/retry state appears; no stale success, stuck button, or destructive duplicate request."],
  ["state", "Repeat after reload and after switching persona in a clean session.", "Only intended state persists; no cross-user draft/data leakage and no stale role navigation."],
  ["accessibility", "Operate with keyboard and touch; inspect accessible names, focus, text wrapping and page width.", "All actions remain named, keyboard reachable, adequately sized, and free from horizontal overflow."],
];

const regressions = [];
for (const [id, persona, steps, expected] of regressionFlows) {
  for (const [checkId, checkSteps, checkExpected] of checks) {
    regressions.push({
      id: `NWS-QA-R-${id}-${checkId}`,
      area: id.split("-")[0], persona,
      title: `${id.replaceAll("-", " ")} — ${checkId}`,
      steps: `${steps} ${checkSteps}`,
      uiAssertions: `${expected} ${checkExpected}`,
      apiDatabaseAssertions: "Inspect the existing route/API and persisted state. Use only isolated synthetic records for writes; verify no unauthorized mutation.",
      cleanup: "Delete only this case's tagged synthetic records and verify baseline counts; otherwise no writes.",
    });
  }
}
if (regressions.length !== 140) throw new Error(`Expected 140 supplemental cases; found ${regressions.length}`);
const scenarios = [...source.scenarios, ...regressions];
const locales = ["en", "hi"];
const header = ["case_id", "scenario_id", "area", "persona", "locale", "title", "viewport", "viewport_px", "browser", "preconditions", "steps", "ui_assertions", "api_database_assertions", "cleanup", "result", "evidence", "defect_id"];
const csv = [header.join(",")];
const escaped = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
let number = 0;
for (const scenario of scenarios) {
  for (const locale of locales) {
    for (const viewport of viewports) {
      number += 1;
      const context = locale === "hi" ? "Hindi (simple Hindi)" : "English";
      csv.push([
        `NWS-QA-6272-${String(number).padStart(4, "0")}`, scenario.id, scenario.area, scenario.persona, locale,
        `${scenario.title} — ${context} — ${viewport.device}`,
        viewport.id, `${viewport.width}x${viewport.height}`,
        "Chromium; separately record native Android Back validation when available",
        "Disposable local/staging QA only. Never use production or real personal data. Wait for auth restoration. Tag every fixture by run and case.",
        scenario.steps,
        `${scenario.uiAssertions} Verify expected meaning in ${context}; check page width, visible focus, touch targets and console/page errors at the exact viewport.`,
        scenario.apiDatabaseAssertions,
        scenario.cleanup,
        "NOT RUN", "", "",
      ].map(escaped).join(","));
    }
  }
}
if (number !== 6272) throw new Error(`Expected 6,272 cases; generated ${number}`);
const master = {
  note: "6,272 independent planned browser cases (392 behavioral scenarios × 2 locales × 8 viewports). Every case is NOT RUN until executed with browser evidence.",
  sourceMatrix: "NWS_BROWSER_QA_MASTER_252.json",
  addedFocusedRegressionScenarios: regressions,
  locales,
  viewportMatrix: viewports,
  scenarioCount: scenarios.length,
  expandedCaseCount: number,
};
fs.writeFileSync(path.join(qaDir, "NWS_BROWSER_QA_MASTER_6272.json"), `${JSON.stringify(master, null, 2)}\n`, "utf8");
fs.writeFileSync(path.join(qaDir, "NWS_BROWSER_QA_6272_CASES.csv"), `${csv.join("\n")}\n`, "utf8");
console.log(`Generated ${number} NOT RUN cases from ${scenarios.length} scenarios, ${locales.length} locales, and ${viewports.length} viewports.`);
