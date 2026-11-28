import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const qaDir = path.join(root, 'docs', 'qa');
const base = JSON.parse(fs.readFileSync(path.join(qaDir, 'NWS_BROWSER_QA_MASTER_120.json'), 'utf8'));
if (base.scenarios.length !== 120) throw new Error(`Expected 120 existing scenarios, found ${base.scenarios.length}`);

const variants = {
  guestNavigation: [
    ['home', 'Open the public home page in a fresh guest context.', 'Home is available; no customer account tab or protected account panel appears.'],
    ['booking', 'Open the tanker booking page directly without a session.', 'Guest can select public booking options; account tabs remain hidden.'],
    ['orders', 'Open the customer orders page directly as a guest.', 'Protected order data is not shown; the app offers the existing sign-in route.'],
    ['account', 'Open the account page directly as a guest.', 'No profile data renders; login is required or a safe login prompt is shown.'],
    ['login', 'Open login and wait for session restoration to finish.', 'No account tabs flash before or after guest state is known.'],
    ['register', 'Open registration and switch between customer/supplier form options.', 'No customer account tabs appear during unauthenticated registration.'],
    ['reload', 'Open a public page and reload it with no refresh cookie.', 'Guest state remains stable and protected navigation stays hidden.'],
    ['back', 'Navigate public home → login → browser Back.', 'Browser history returns to home without exposing the account panel.'],
    ['deep-link', 'Open a protected customer route from a fresh browser tab.', 'No protected information flashes before the login guard runs.'],
    ['slow-refresh', 'Delay the session refresh response, then return 401.', 'Neutral loading state is used; account tabs do not flash for the guest.'],
    ['expired-session', 'Start with an expired refresh session and visit a customer route.', 'Session resolves to guest; no protected customer navigation is available.'],
  ],
  guestBookingGate: [
    ['no-location', 'Open booking without selecting a location, then inspect the primary action.', 'Location step explains what is needed; later steps cannot be entered.'],
    ['location-only', 'Set location, leave tanker capacity and water type unset.', 'Continue remains unavailable until both required selections exist.'],
    ['capacity-only', 'Set location and capacity, leave water type unset.', 'Continue stays disabled with a clear missing-selection state.'],
    ['water-only', 'Set location and water type, leave capacity unset.', 'Continue stays disabled with a clear missing-selection state.'],
    ['valid-pair', 'Set location, capacity and water type, then activate Continue.', 'Guest reaches login instead of a disabled quote-gated button.'],
    ['no-price', 'Choose a public capacity/type combination that has no price quote.', 'Guest can still reach login; no fabricated quote is shown.'],
    ['no-pair', 'Choose valid individual options whose combination is unavailable.', 'UI explains unavailable combination and does not claim a booking is possible.'],
    ['options-loading', 'Activate Continue while marketplace options are still loading.', 'Action is safely unavailable until required choices have loaded.'],
    ['options-error', 'Simulate marketplace options failing, then retry.', 'Error is actionable; no dead disabled action or false availability appears.'],
    ['double-click', 'Double-click the guest Continue action rapidly.', 'Only one login navigation occurs and the saved draft remains coherent.'],
    ['keyboard', 'Reach Continue by keyboard after selecting valid options and press Enter.', 'Keyboard activation reaches login and preserves the same draft.'],
  ],
  draftRestore: [
    ['location', 'Continue as guest with a selected location and no coordinates.', 'Manual address text survives login; the app does not invent coordinates.'],
    ['capacity-water', 'Continue with selected capacity and water type.', 'Both option IDs restore and remain visibly selected after login.'],
    ['quantity-min', 'Continue with quantity at the supported minimum.', 'Quantity restores unchanged after login.'],
    ['quantity-max', 'Continue with quantity at the supported maximum.', 'Quantity restores unchanged; value stays within the supported limit.'],
    ['payment', 'Continue after selecting each existing payment method in turn.', 'Selected method restores without being silently changed.'],
    ['timing', 'Continue with each currently supported delivery timing mode.', 'Timing value restores; disabled scheduling remains clearly unavailable.'],
    ['full-draft', 'Continue with location, selections, quantity, payment and timing all set.', 'All draft fields restore on the intended next step.'],
    ['reload-login', 'Reload the login page after redirecting from a populated booking.', 'Draft survives the reload and redirect target remains the booking page.'],
    ['bad-json', 'Seed malformed booking draft JSON, then open booking.', 'App recovers without crashing and clears only the malformed draft.'],
    ['stale-option', 'Seed an option ID that is absent from the current marketplace response.', 'Stale selection is not submitted; user gets a recoverable choice prompt.'],
    ['back-forward', 'Move booking → login → browser Back/Forward without authenticating.', 'Navigation is stable and draft choices remain available without data loss.'],
  ],
  recoveryHelp: [
    ['default', 'Open login and inspect the initial password recovery control.', 'Forgot password is visible, keyboard reachable and does not claim a reset was sent.'],
    ['open', 'Activate Forgot password once.', 'Honest recovery limitation is announced in an accessible status region.'],
    ['close', 'Open and close the recovery help control.', 'Expanded state and associated help content stay synchronized.'],
    ['repeat', 'Toggle the recovery help open and closed repeatedly.', 'No duplicate panel or stale aria-expanded value appears.'],
    ['keyboard', 'Tab to the recovery control and activate it with Space and Enter.', 'Control works by keyboard and focus stays visible.'],
    ['screen-reader', 'Inspect accessible name, expanded state and help association.', 'Recovery status is readable without implying email/SMS delivery.'],
    ['login-error', 'Submit invalid credentials, then open recovery help.', 'Login error and recovery guidance remain distinct and readable.'],
    ['form-values', 'Enter an identifier/password, open recovery help, then close it.', 'Form values are not cleared by toggling help.'],
    ['mobile', 'Open recovery help at a narrow phone viewport with keyboard visible.', 'Help text wraps and remains reachable without horizontal scrolling.'],
    ['slow-auth', 'Open login while session restoration is delayed.', 'Recovery control appears only when login form is ready and remains usable.'],
    ['no-fake-send', 'Inspect the complete recovery interaction and network log.', 'No reset email/code success claim or unsupported reset API request occurs.'],
  ],
  locationEdges: [
    ['granted', 'Grant browser geolocation permission and select current location.', 'Selected coordinates and capture time are shown and used for nearby options.'],
    ['denied', 'Deny geolocation and continue with manual map/address selection.', 'Permission is not repeatedly forced; manual booking path remains available.'],
    ['dismissed', 'Dismiss the browser permission prompt.', 'No false location is saved; the user can choose a location manually.'],
    ['timeout', 'Simulate location timeout, then choose a map pin.', 'Error is explained and manual location selection recovers.'],
    ['unavailable', 'Simulate position unavailable in the browser.', 'No coordinates are invented; retry/manual action remains clear.'],
    ['unsupported', 'Run with geolocation unavailable and select a manual pin.', 'Unsupported GPS does not block the booking flow.'],
    ['invalid-latitude', 'Try coordinates below -90 and above 90 degrees.', 'Invalid latitude is rejected before options are requested.'],
    ['invalid-longitude', 'Try coordinates below -180 and above 180 degrees.', 'Invalid longitude is rejected before options are requested.'],
    ['manual-landmark', 'Enter a long manual landmark without coordinates.', 'Text is preserved and not represented as verified GPS.'],
    ['saved-default', 'Sign in with an existing default address and start booking.', 'Default location is preselected without asking the user to choose again.'],
    ['location-change', 'Change location after choosing a capacity and water type.', 'Nearby options refresh and stale incompatible selections are handled safely.'],
  ],
  loginFailure: [
    ['empty', 'Submit the login form with both fields empty.', 'Required fields are identified; no auth request is sent.'],
    ['identifier-empty', 'Enter a password but leave identifier empty.', 'Identifier is reported as required and password remains available.'],
    ['password-empty', 'Enter identifier but leave password empty.', 'Password is reported as required without navigation.'],
    ['unknown-user', 'Submit a syntactically valid identifier not in the isolated fixture.', 'Generic failure is shown; no account existence detail leaks.'],
    ['wrong-password', 'Submit a known synthetic identifier with an incorrect password.', 'Generic failure is shown and no protected route loads.'],
    ['malformed-email', 'Enter malformed email text and submit.', 'Browser validation is usable and no uncaught exception occurs.'],
    ['phone-format', 'Try supported and unsupported phone identifier formats.', 'Existing API validation is surfaced without misleading success.'],
    ['server-error', 'Simulate 500 from login and retry after recovery.', 'Error remains understandable; button returns from loading state.'],
    ['offline', 'Disconnect before login submission, then reconnect and retry.', 'Network failure does not hang or clear entered values.'],
    ['double-submit', 'Double-click Sign In while the request is pending.', 'Only one login request is issued and loading state prevents duplicate submission.'],
    ['role-redirect', 'Authenticate a synthetic account and request a cross-role redirect.', 'Role policy redirects to the correct authorized workspace.'],
  ],
  routeAuthorization: [
    ['guest-customer', 'As guest, directly visit customer account, orders and booking details.', 'No protected data is visible before or after redirect.'],
    ['guest-supplier', 'As guest, directly visit supplier home, orders and tanker management.', 'Supplier APIs and private data remain inaccessible.'],
    ['guest-admin', 'As guest, directly visit admin operations, analytics and pricing.', 'Admin APIs and controls remain inaccessible.'],
    ['customer-supplier', 'As customer, request supplier routes and supplier-order IDs.', 'Customer stays in customer routes and cannot access supplier records.'],
    ['customer-admin', 'As customer, request admin operations and analytics routes.', 'Admin controls remain unavailable and APIs reject the role.'],
    ['supplier-customer', 'As supplier, request customer booking and account-order routes.', 'Supplier is sent to supplier workspace; booking actions are not exposed.'],
    ['supplier-admin', 'As supplier, request admin operations and analytics.', 'Admin data is absent and admin APIs reject the role.'],
    ['admin-customer', 'As admin, request customer booking and orders pages.', 'Admin remains in admin workspace and sees no customer booking actions.'],
    ['admin-supplier', 'As admin, request supplier operational routes.', 'Admin role boundaries remain consistent.'],
    ['open-redirect', 'Use external, protocol-relative and encoded traversal redirect values.', 'Redirect remains same-origin and role-appropriate.'],
    ['logout-tab', 'Log out in one tab while another tab is on a protected page.', 'Second tab loses protected access after session state updates.'],
  ],
  publicOptions: [
    ['valid-options', 'Load capacities, water types and compatible marketplace pairs.', 'Only API-provided options are shown and selection labels match their IDs.'],
    ['empty-capacities', 'Return an empty capacity list.', 'A clear empty state replaces blank controls; no default is fabricated.'],
    ['empty-water-types', 'Return an empty water-type list.', 'A clear empty state appears and Continue cannot bypass missing input.'],
    ['empty-pairs', 'Return valid capacity/type lists and no compatible pairs.', 'No incompatible price/availability claim is displayed.'],
    ['malformed-data', 'Return a malformed public options response.', 'Page fails safely and reports a recoverable load error.'],
    ['slow-options', 'Delay public options response and inspect loading behavior.', 'Loading is visible, controls do not submit stale selections, retry works.'],
    ['options-500', 'Return 500 once, then return valid options on retry.', 'Error is recoverable and valid options appear after retry.'],
    ['offline-options', 'Disconnect while loading marketplace choices, then reconnect.', 'Spinner terminates and user can retry without refreshing the whole app.'],
    ['pricing-absent', 'Use an option pair with no configured price.', 'App does not invent a price or mislabel the selection as quoted.'],
    ['pair-count-zero', 'Return a supported pair with zero active tankers.', 'Availability copy explains the real backend state without blocking allowed request.'],
    ['rapid-change', 'Change capacity and water type quickly while options reload.', 'Final visible selection and any quote use the same option pair.'],
  ],
  protectedAccount: [
    ['guest-profile', 'Open /account while signed out.', 'Profile information is absent and a safe login state is shown.'],
    ['customer-profile', 'Sign in as customer and open account.', 'Only that customer’s account controls are present.'],
    ['supplier-profile', 'Sign in as supplier and open account.', 'Supplier location and tanker links appear; customer booking tabs do not.'],
    ['admin-profile', 'Sign in as admin and open account.', 'Admin account and security controls appear with admin role navigation.'],
    ['expired', 'Expire session while account page is open.', 'Private values clear and user is returned to a safe sign-in state.'],
    ['reload', 'Reload account with a valid refresh session.', 'Profile is rehydrated without a logged-out flash.'],
    ['api-failure', 'Return an account API error and retry.', 'Loading ends, error is clear and no stale private profile is displayed.'],
    ['avatar-failure', 'Reject a synthetic avatar upload and inspect recovery.', 'Error is accessible and existing avatar remains intact.'],
    ['change-password', 'Try invalid current password and valid change in isolation.', 'Current-password confirmation is required; no false success is shown.'],
    ['phone-update', 'Submit duplicate and malformed phone values.', 'Validation is inline and existing phone remains unchanged.'],
    ['logout', 'Log out from account then reload and use browser Back.', 'Private account content does not reappear from cache.'],
  ],
  supplierWorkspace: [
    ['home', 'Open supplier home on mobile with pending and active work.', 'Active order/request actions are prominent and account nav is role-specific.'],
    ['orders', 'Open current and completed supplier orders.', 'Summary cards remain compact; details retain existing actions.'],
    ['analytics', 'Change existing time and tanker filters.', 'Metrics update from returned data and no unsupported filter appears.'],
    ['availability', 'Toggle existing supplier availability and reload.', 'UI reflects persisted availability or reports API failure honestly.'],
    ['location', 'Open Account → Water Supply Location and save an existing supported location.', 'Home does not show a prominent repeated location action.'],
    ['tanker', 'Open Account → My Tanker with zero, one and retired tanker states.', 'Current backend tanker state is shown without fabricated management actions.'],
    ['incoming-empty', 'Load supplier home with no incoming requests.', 'Useful empty state appears and no false request count is shown.'],
    ['incoming-error', 'Fail incoming requests call and retry.', 'Error state is clear; the page remains navigable.'],
    ['active-order', 'Open home while an active order exists.', 'Active order is surfaced first and opens its existing details/action flow.'],
    ['role-isolation', 'Inspect supplier page for customer booking or admin actions.', 'No customer booking or admin control is exposed.'],
    ['small-screen', 'Use supplier home at the smallest phone width with long addresses.', 'No horizontal overflow; action targets remain reachable.'],
  ],
  adminWorkspace: [
    ['home', 'Open admin operations overview with known synthetic activity.', 'Home prioritizes current activity and pending actions.'],
    ['operations', 'Open the operations index and each existing management route.', 'Existing supported sections remain discoverable and navigable.'],
    ['analytics', 'Change existing tanker selector and period filter.', 'Displayed metrics update from the selected API data.'],
    ['customers', 'Search and open a synthetic customer record.', 'Only existing admin-supported detail/actions appear.'],
    ['suppliers', 'Filter supplier review states and inspect a synthetic supplier.', 'Decision actions and status reflect existing workflow.'],
    ['tankers', 'Filter pending/active tanker states and open a detail record.', 'Current admin capabilities remain available from list/detail.'],
    ['orders', 'Filter and open a synthetic booking/order.', 'Summary-first list opens existing detail actions.'],
    ['pricing', 'Open current pricing management and cancel without saving.', 'No accidental mutation; existing pricing actions remain accessible.'],
    ['account', 'Open admin account from all admin pages.', 'Account and logout stay reachable; no isolated dashboard trap.'],
    ['role-isolation', 'Inspect admin pages for customer/supplier self-service actions.', 'Admin is not presented with supplier/customer workflows.'],
    ['small-screen', 'Use admin operations lists at phone and tablet widths.', 'Controls reflow; no hidden actions or horizontal overflow.'],
  ],
  responsiveResilience: [
    ['320-width', 'Inspect current route at 320 CSS px.', 'No horizontal page scroll, clipped primary action or overlapping text.'],
    ['keyboard-only', 'Complete the primary route flow using keyboard only.', 'Logical focus order and visible focus reach every action.'],
    ['text-zoom', 'Increase browser text zoom to 200 percent.', 'Controls reflow and content remains readable without overlap.'],
    ['long-address', 'Use a long synthetic delivery address and inspect cards/forms.', 'Address wraps or truncates safely with details still accessible.'],
    ['large-number', 'Show the largest supported capacity/amount values.', 'Numbers remain legible and do not overflow their cards.'],
    ['sticky-footer', 'Open mobile keyboard near a bottom action.', 'Sticky navigation/actions do not cover focused input or submit control.'],
    ['orientation', 'Rotate phone viewport portrait ↔ landscape during a form.', 'Current values remain and layout recalculates without clipping.'],
    ['slow-render', 'Throttle CPU/network while navigating a public workflow.', 'Loading feedback is clear and no unhandled client error appears.'],
    ['offline-recovery', 'Go offline during a read, then restore network and retry.', 'Failure state resolves after retry without a hard reload.'],
    ['browser-history', 'Use Back and Forward across a multi-step route.', 'Screen state and URL remain coherent; no unintended duplicate submit.'],
    ['contrast-labels', 'Inspect focus, status color, labels and accessible names.', 'Status is not color-only and interactive controls have names.'],
  ],
};

const extraScenarios = [];
for (const [key, cases] of Object.entries(variants)) {
  if (cases.length !== 11) throw new Error(`${key} must contain 11 unique scenarios.`);
  for (const [suffix, action, expected] of cases) {
    extraScenarios.push({
      id: '',
      area: key === 'guestNavigation' || key === 'recoveryHelp' || key === 'loginFailure' || key === 'routeAuthorization' ? 'AUTH'
        : key === 'guestBookingGate' || key === 'draftRestore' || key === 'publicOptions' ? 'BOOKING'
          : key === 'locationEdges' ? 'ADDRESS'
            : key === 'protectedAccount' ? 'PROFILE'
              : key === 'supplierWorkspace' ? 'SUPPLIER'
                : key === 'adminWorkspace' ? 'ADMIN' : 'PLATFORM',
      persona: key === 'guestNavigation' || key === 'guestBookingGate' || key === 'recoveryHelp' || key === 'locationEdges' || key === 'loginFailure' || key === 'publicOptions' ? 'Guest'
        : key === 'supplierWorkspace' ? 'Supplier'
          : key === 'adminWorkspace' ? 'Admin'
            : key === 'protectedAccount' ? 'All roles'
              : 'Customer',
      title: `${key.replaceAll(/([a-z])([A-Z])/g, '$1 $2')} — ${suffix}`,
      steps: `${action} Use a fresh isolated browser context and synthetic data.`,
      uiAssertions: `${expected} Also inspect focus, labels, page errors, responsive fit and action availability.`,
      apiDatabaseAssertions: 'Use read-only verification for public/guest cases. For authenticated cases, verify only run-scoped synthetic records and the current API contract; do not mutate shared or production data.',
      cleanup: 'No writes unless the case explicitly requires an isolated synthetic account; remove only records created by this case and verify cleanup.',
    });
  }
}

if (extraScenarios.length !== 132) throw new Error(`Expected 132 new scenarios; found ${extraScenarios.length}`);
const scenarios = [...base.scenarios, ...extraScenarios].map((scenario, index) => ({
  ...scenario,
  id: `NWS-QA-${String(index + 1).padStart(3, '0')}`,
}));
const viewports = base.viewportMatrix;
const fields = ['case_id', 'master_scenario', 'area', 'persona', 'title', 'viewport', 'viewport_px', 'browser', 'preconditions', 'steps', 'ui_assertions', 'api_database_assertions', 'cleanup', 'result', 'evidence', 'defect_id'];
const rows = [];
for (const scenario of scenarios) {
  for (const viewport of viewports) {
    rows.push({
      case_id: `${scenario.id}-${viewport.id.replace('x', 'W')}H`,
      master_scenario: scenario.id,
      area: scenario.area,
      persona: scenario.persona,
      title: `${scenario.title} - ${viewport.device}`,
      viewport: viewport.id,
      viewport_px: `${viewport.width}x${viewport.height}`,
      browser: 'Chromium browser; independently record real Android/iOS WebView runs when available',
      preconditions: 'Local/isolated QA only. Confirm browser, API and disposable database identity before any writes. Use unique run IDs and synthetic identities.',
      steps: scenario.steps,
      ui_assertions: `${scenario.uiAssertions} At this exact viewport, perform the interaction; check document width <= viewport + 1px, no clipped primary controls, readable text, keyboard focus and 44x44px touch targets on touch-sized devices.`,
      api_database_assertions: scenario.apiDatabaseAssertions,
      cleanup: scenario.cleanup,
      result: 'NOT RUN',
      evidence: '',
      defect_id: '',
    });
  }
}
if (rows.length !== 2016) throw new Error(`Expected 2016 cases; found ${rows.length}`);
const csvEscape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const csv = [fields.join(','), ...rows.map((row) => fields.map((field) => csvEscape(row[field])).join(','))].join('\r\n') + '\r\n';
fs.writeFileSync(path.join(qaDir, 'NWS_BROWSER_QA_2016_CASES.csv'), csv, 'utf8');
fs.writeFileSync(path.join(qaDir, 'NWS_BROWSER_QA_MASTER_252.json'), JSON.stringify({
  note: '252 behavioral scenarios expanded to eight viewport variants each. All 2,016 rows are unrun plans until an independent browser executor records evidence.',
  viewportMatrix: viewports,
  scenarioFields: ['area', 'persona', 'title', 'steps', 'uiAssertions', 'apiDatabaseAssertions', 'cleanup'],
  scenarios,
  expandedCaseCount: rows.length,
}, null, 2) + '\n', 'utf8');
console.log(`Generated ${rows.length} browser cases from ${scenarios.length} scenarios x ${viewports.length} viewports.`);
