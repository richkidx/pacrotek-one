# PACROTEK ONE
**One Platform. Total Business Control.**

Business management system for Pacrotek's telecommunications field services in Jamaica: customers, projects,
sites, work orders, purchase orders, rate cards, invoicing, payments, expenses and profitability. It is built
in phases. **Phase 1 is implemented and tested.** The other modules are reachable from the navigation, are
labelled with their phase, and say plainly that they are not built yet.

> **Demonstration data:** every customer, person, site, PO and amount in the seed is invented and marked
> "(DEMO)". The example rates from the brief (JMD 38,000 / 60,000, USD 2,750 / 9,500) are seeded as
> **pending verification**. Management must confirm them before production use.

## What Phase 1 includes

| Area | Capabilities |
|---|---|
| Auth & security | Email + password (bcrypt), TOTP MFA (required by role), DB sessions with idle timeout, lockout, rate limits, CSRF origin check, RBAC with 13 roles, row-level scoping, server-side redaction, audit log (append-only at DB level) |
| Executive dashboard | 12 KPIs with drill-down, revenue vs expenses, operating profit trend, revenue/profit by customer, profit by service, AR aging, cash-flow forecast, team utilisation, project completion, deadlines; each chart has a table view; filters for month, customer, project and display currency |
| Customers | CRM record, contacts, contracts, rate cards, projects, invoices, payments, outstanding balance |
| Projects | List, Kanban, timeline, tasks with dependencies, sites, work orders, POs, budget vs actual, profitability, activity log |
| Site database | Sites in all 14 parishes, map (Leaflet/OpenStreetMap) with filters, Excel/CSV import with parish normalisation |
| Work orders | 4 independent tracks (operational, PO, acceptance, financial), the brief's 20 statuses, rate lookup from rate cards, team/vehicle assignment with double-booking checks, PO allocation, evidence-based acceptance, management override with mandatory reason and audit |
| Purchase orders | Line items, partial invoicing, balances, duplicate-PO block, over-allocation block, exceptions (completed without PO, rate mismatch, underfunded, expiring, uninvoiced, possible duplicates) |
| Rate cards | Customer billing and contractor rates; versioned with effective dates; customer/parish/band/sector/site specificity; verification by a second manager |
| Invoices | Drafts from accepted work orders, GCT from settings, credit/debit notes, issue/void with reasons, aging buckets, duplicate-billing prevention (service + DB unique index), rate-discrepancy detection that *proposes* an adjustment for approval and never issues one automatically |
| Payments | Recorded as pending; a different user must verify them before balances change; overpayment and duplicate-reference blocks |
| Expenses | Mobile-friendly capture with receipt upload, approval workflow with threshold escalation, no self-approval, duplicate and unusual-amount flags, budget overrun alerts |
| Finance | Multi-currency (JMD base; USD, EUR) with stored rate and rate date on every transaction; exchange-rate table; profitability by project, customer, service and month |
| OHS document library | Controlled OHS documents (policies, procedures, risk assessments, method statements, permits, inspections, incident reports, toolbox talks, training records, certificates, SDS, emergency plans); automatic numbering (OHS-PRO-0001); version history kept forever; review/expiry dates with reminders; links to site, project, work order and employee; full-text search including the text inside PDF, Word, Excel and CSV files; confidential documents limited to OHS/HR/MD with every opening audited; archive instead of delete |
| Reports | 10 reports with filters; PDF, Excel and CSV export (exports are audited) |
| Admin | Users and roles, system settings (GCT, thresholds, automation switches), integration status, background jobs, audit log |
| Background jobs | Postgres-backed queue with idempotency keys, retries and backoff; daily overdue, certification, fleet and summary scans |

## Quick start (local)

Requirements: Node.js 20+ (22 recommended) and PostgreSQL 14+ (16 recommended).

```bash
cp .env.example .env          # then edit DATABASE_URL, TEST_DATABASE_URL and SESSION_SECRET
```
```bash
npm ci
```
```bash
npm run db:migrate            # apply migrations
```
```bash
npm run db:seed               # roles + fictional demo data
npm run db:seed:ohs           # (existing demo databases) add the demo OHS documents
```
```bash
npm run dev                   # http://localhost:3000
```
```bash
npm run worker                # optional, in a second terminal: background jobs
```

The demo accounts all use the password `Pacrotek!Demo2026`, or `DEMO_PASSWORD` if you set it:

| Email | Role |
|---|---|
| md@demo.pacrotek.local | Managing Director |
| admin@demo.pacrotek.local | System Administrator |
| ops@demo.pacrotek.local | Operations Manager |
| pm@demo.pacrotek.local | Project Manager |
| finance@demo.pacrotek.local | Finance Officer |
| hr@demo.pacrotek.local | HR Officer |
| ohs@demo.pacrotek.local | OHS Officer |
| qa@demo.pacrotek.local | QA Inspector |
| lead@demo.pacrotek.local | Team Leader |
| tester@demo.pacrotek.local | Drive Tester |
| tech@demo.pacrotek.local | Field Technician |
| contractor@demo.pacrotek.local | Contractor |

To rebuild the demo database, run `npm run db:reset`. **It deletes all data**, so use it only on a demo database.

## Tests

```bash
npm test                      # unit + database integration tests (Vitest)
```
```bash
npm run build && npm run test:e2e   # browser/API smoke tests (Playwright) against the demo seed
```

The integration tests **empty** the database in `TEST_DATABASE_URL`. They refuse to run unless the database
name ends in `_test`. See [docs/TESTING.md](docs/TESTING.md).

## Deployment

```bash
docker compose up --build     # PostgreSQL + migrations/bootstrap + web + worker
```

For dev, staging and production environments, secrets, backups and TLS, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, folder structure, data model (ERD), workflow and profitability rules
- [docs/SECURITY.md](docs/SECURITY.md): authentication, authorisation, data protection, audit
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): Refrens, Microsoft 365, AI, storage, and what is mocked
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): environments, Docker, migrations, backups
- [docs/TESTING.md](docs/TESTING.md): test suites and what they cover
- [docs/ROADMAP.md](docs/ROADMAP.md): Phases 2–5

## Integration status

| Integration | Status |
|---|---|
| Refrens invoicing | **Mock adapter** (invoices get `MOCK-REFRENS-…` references). The live adapter is written but **untested**; it stays disabled until it is verified against a Refrens sandbox. |
| Microsoft sign-in / Outlook | Not configured (Phase 3). The login button is shown as disabled. |
| AI assistant | Not configured (Phase 5). No AI calls are made. |
| Document storage | Local private disk with HMAC-signed, expiring URLs (operational). S3 is an extension point. |
| Map tiles | OpenStreetMap tile servers. The client browser needs internet access. |
| Password-reset email | No mail transport yet. Reset links are written to the server log. |
