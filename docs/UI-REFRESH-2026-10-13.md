# JalConnect UI Refresh and Audit Fixes — 2026-10-13

## What changed

- Rebuilt the home page around the primary task: requesting water delivery. It now has a stronger hero, clearer search panel, service highlights, a three-step explainer, and role-aware next actions.
- Removed the public account-creation CTA for signed-in users. The footer also switches links based on the current session.
- Improved mobile navigation, sticky header behavior, buttons, cards, focus states, input sizing, address selection, booking and request forms.
- Enforced a maximum of three saved addresses in the API and reflected that limit in the booking and nearby-request screens. The current-location flow gives a clear message rather than trying to create a fourth address.
- Fixed the full-workflow Playwright address helper. The old regular expression read the `2` from `E2E` instead of the final number in `E2E Home 1`, causing the test to expect the wrong address. Evidence showed the nearby offer was present and correctly displayed the address the test had actually submitted.

## Validation

- TypeScript syntax transpilation passed for all modified `.ts`/`.tsx` files.
- A full `npm run typecheck`, production build, and Playwright rerun were **not completed in this environment** because dependency installation did not finish. Run these checks after rebuilding the Docker stack locally.
- No database was reset, and existing records were not deleted. Existing accounts that already have more than three addresses are not automatically cleaned up; the API will prevent additional addresses from being created.

## Run on Windows

From the project root:

```powershell
docker compose up -d --build
docker compose ps
Invoke-RestMethod http://localhost:4000/api/health
```

Then in a separate PowerShell window:

```powershell
cd .\e2e-playwright
npm test
```

Use the same `.env` files and database setup already configured for your local project. Do not run `docker compose down -v` or `prisma migrate reset` just to apply these UI/service changes.
