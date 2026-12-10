# Testing

| Suite | Command | What it covers |
|---|---|---|
| Type check | `npm run typecheck` | Whole codebase (strict TypeScript) |
| Unit | `npm test` (`tests/unit`) | Decimal money maths, rounding, FX conversion, margin, currency mixing guard, formatting; work-order transition rules, acceptance/close guards, PO status, billing requirements, financial status; aging buckets |
| Integration | `npm test` (`tests/integration`) | Covers sessions (idle expiry, deactivated users, hashed tokens, mandatory MFA enrolment by role). Runs against **real PostgreSQL** with migrations applied. Covers duplicate-billing prevention (service and DB index), re-billing only with a single-use exception approved by someone else, void and re-bill, immutable issued invoices, append-only audit log, duplicate PO, PO over-allocation and currency mismatch, rate-discrepancy detection (USD 9,000 vs 9,500 → USD 500 draft correction after approval, never issued automatically), payment verification with segregation of duties and overpayment blocks, row-level scoping, redaction of rates and pay, action permissions, override with reason and audit, expense approval rules, duplicate-expense flag, rate-card versioning, verification and specificity, and the **full workflow from customer to profitability with exact figures** |
| End-to-end | `npm run build && npm run test:e2e` | Playwright against the production build and the demo seed. Covers wrong-password rejection, API 401 without a session, cross-origin write rejection, all 24 navigation links rendering for the MD, the field technician's lack of finance access in both UI and API (403), and creating a customer through a form |

## Test database safety
`TEST_DATABASE_URL` must name a database ending in `_test`. The suite **truncates** it before each file.
`tests/db-guard.ts` refuses to run otherwise. Create the database once:
```bash
createdb -O pacrotek pacrotek_test
```
Migrations are applied automatically by `tests/global-setup.ts`.

## Playwright browsers
Run `npx playwright install chromium` once. To use a Chromium that is already installed, set `PLAYWRIGHT_CHROMIUM_PATH`.

## Results for this release
- `npm run typecheck`: passed
- `npm test`: 6 files, 42 tests passed (includes the session and MFA-enrolment rules)
- `npm run test:e2e`: 5 tests passed
