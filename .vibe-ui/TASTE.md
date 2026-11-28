# Taste ledger

Last updated: 2026-11-10

Owner design feedback, written as numbered, testable rules. Read before every design task; update after every review. See the Vibe UI taste-memory module.

## Active rules

1. Notification surfaces show only a small set of the newest items by default; keep older history available on demand. Mark notifications read only when they are actually displayed.
   - Why: The owner wants a concise notification view instead of a long feed.
   - Source: Owner feedback, 2026-11-03.
   - Check: Initial view shows at most five newest notifications; expanding history is explicit and only visible items are marked read.

2. Always use the product name "Nirmala Water Supplier" across all visible headers, auth screens, modals, notices, and copy.
   - Why: "JalSeva" is incorrect legacy branding; the correct product name is Nirmala Water Supplier.
   - Source: Owner feedback, 2026-11-09.
   - Check: No customer, supplier, or admin screen displays visible "JalSeva" text or titles.

3. Strict role separation and systematic workspaces for Customer, Supplier, and Admin.
   - Why: Admins are there for platform management (suppliers, tankers, pricing, orders), not to book tankers; suppliers manage dispatches. Operations users must never see customer delivery location prompts or customer bottom navigation tabs.
   - Source: Owner feedback, 2026-11-09.
   - Check: Admins and Suppliers access their full workspace (including Account and Notifications) directly from operations nav; customer BottomNavigation is never rendered for Admin or Supplier roles; location prompt is restricted strictly to retail customers.

4. Only real current features; reject fake rewards, unbacked messaging claims, and placeholder clutter.
   - Why: The owner wants a sober, honest, uncluttered app. Fictional coins, drops, fake referral points, and unintegrated WhatsApp opt-ins confuse users and damage trust.
   - Source: Owner feedback, 2026-11-09.
   - Check: No rewards, drops, or coins screens, banners, or nav items exist; no WhatsApp checkboxes on signup; no preset popular localities list in location picker.

5. Surface craft and visual restraint.
   - Why: A calm, professional water utility app must prioritize clarity, legibility, and usability over decorative AI slop.
   - Source: Owner feedback and Vibe UI craft defaults, 2026-11-09.
   - Check: 1px hairline borders, light neutral surfaces, no `border-2 rounded-xl` card soup, tabular figures for pricing and capacities, and validation errors displayed inline beside the relevant input.

## Liked references (what exactly)

- Porter booking flow reference: Main task (requesting water) front and clear, delivery location as the first clear input, easy-to-scan choices with real capacities and upfront pricing, one clear primary action per step, and concise booking review before confirmation.

## Rejected (and why)

- Fictional rewards, drops, and coins program (unimplemented backend feature, misleading).
- WhatsApp updates checkbox during signup (backend has no WhatsApp dispatch).
- Preset "Popular Water Delivery Areas" list in location picker (unnecessary clutter; GPS and manual search are cleaner).
- Multi-step confusing auth modal that hid password entry behind a sublink and showed signup screens on login.
- Showing customer bottom navigation or delivery location onboarding to administrators or suppliers.

## Retired

6. Preserve a customer's complete booking draft across authentication, and never substitute an unrelated preset location when manual address entry has no coordinates.
   - Why: Customers should not repeat choices, and incorrect coordinates can send matching and price checks to the wrong area.
   - Source: Owner brief, 2026-11-09.
   - Check: Location, capacity, water type, quantity, payment, delivery timing, and wizard step restore after login/signup; manually entered addresses stay visible without fake coordinates.

7. Guest customer sessions see public navigation only; require sign-in at the first booking step that needs a customer account, and show an honest password recovery path.
   - Why: Guests should not be sent to a dead-ended form or a customer account panel they cannot use. Password recovery must not imply a reset code or email was sent when no verified recovery service exists.
   - Source: Owner feedback, 2026-11-09.
   - Check: The guest can advance from location and water selection to login with the full draft preserved; the mobile customer account tabs render only for authenticated customers; login explains the existing recovery limitation without pretending to send a reset.

8. Keep Admin focused on one workspace page at a time; use Home for a short operational summary and keep Operations and Analytics on their own routes.
   - Why: Showing management areas or analytics together on the first screen makes the privileged workspace feel crowded and hard to scan.
   - Source: Owner feedback, 2026-11-09.
   - Check: Admin Home contains only summary activity and pending actions; supplier/customer/tanker management lives under Operations; analytics content appears only on Analytics. At phone widths the dark brand header stays on one line without horizontal overflow.

9. Match navigation and available actions to the active role and route history.
   - Why: A generic order detail route exposed customer-only controls to Admin and returned Admin to the customer order list; native Back could exit the app instead of preserving the user's current home screen.
   - Source: Owner feedback, 2026-11-09.
   - Check: Admin order details return to Admin Orders and never show customer cancel/payment/review controls; Supplier details return to Supplier Orders; native Back uses tracked routes, then Capacitor WebView history, then a role-specific fallback, and never exits the app.

10. Keep English and Hindi language choices, with simple Hindi and clean, intentional symbols.
   - Why: Broken character encodings and decorative glyphs make controls look damaged and reduce trust; English and simple Hindi should be usable across the whole application.
   - Source: Owner feedback, 2026-11-09.
   - Check: No mojibake appears in visible UI; remove decorative emoji and retain only purposeful interface icons; test each route in both languages and record untranslated copy as incomplete.

11. Do not expose customer account or order tabs to logged-out visitors; keep their mobile navigation limited to public destinations.
   - Why: Guests can browse, but protected account navigation suggests controls they cannot use.
   - Source: Owner feedback, 2026-11-10.
   - Check: Guest Home, login, and register show Home, Book, Tankers, and Login in the fixed mobile bar, with no Account or Orders; the active booking route uses its own action panel and restores the saved draft after login.

12. Keep mobile booking estimates concise, dismissible, actionable, and touch-scrollable; show a specific approximate arrival time with its range, retain a web footer in browsers, and use fixed app navigation in native shells.
   - Why: The estimate must be quickly understood and easy to confirm, edit, or cancel; native screens need the app navigation rather than a long website footer.
   - Source: Owner feedback, 2026-11-10.
   - Check: Show an approximate local arrival time and its compact window when eligible fleet data exists; keep one bounded touch-scroll region in the dialog; support Edit and Cancel booking without reopening the same dialog; hide the site footer only in Capacitor; retain fixed role navigation on mobile.

13. Admin supplier cards must shrink and wrap all names, contact details, notes, and actions on narrow screens.
   - Why: Supplier review should not require sideways scrolling or clipped controls.
   - Source: Owner feedback, 2026-11-10.
   - Check: Test All Suppliers at 320, 360, 390, 768, 1024, and 1440px with long real-shaped values; page width must stay within the viewport.

14. Guests should see only public actions, and the same role-specific mobile navigation must stay pinned across every signed-in screen, including Account.
   - Why: Links to protected account and order pages mislead guests, a different/missing operations footer feels inconsistent, and mobile Back must not close NWS at Home.
   - Source: Owner feedback, 2026-11-10.
   - Check: Guest Home shows Login and Sign Up but no Account/Orders shortcuts; Admin and Supplier Account screens reuse the exact workspace bottom navigation; browser and native Back traverse app routes and remain on Home at the root.

15. The booking action bar must be fixed and remain above map layers at every app viewport; Step 4 must scroll its delivery estimate below the header and above the action bar.
   - Why: A disappearing action bar blocks the booking flow, and a hidden estimate forces customers to search for confirmation details.
   - Source: Owner feedback, 2026-11-10.
   - Check: Verify a 768px Capacitor viewport, safe-area placement, map overlay stacking, and the Step 4 estimate card's visible bounds before and after the estimate loads.

16. Customers can add a short delivery note for the supplier and save an address even when their address book is empty; moving a map pin must not retain a stale saved-address label.
   - Why: Suppliers need delivery instructions at request and order time, and customers should not need an existing saved address to add another one.
   - Source: Owner feedback, 2026-11-10.
   - Check: Verify notes persist in the booking draft, appear on supplier requests and orders, and stay within the existing 1,000-character field; test new-address entry for empty and populated address books and confirm a moved pin clears the old address link.
