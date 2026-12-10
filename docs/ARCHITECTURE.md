# Architecture

## Stack
- **Next.js 15 (App Router) + React 19 + TypeScript**. Server components read data through the service layer. Client components call REST route handlers under `/api/*` with JSON.
- **Tailwind CSS** with CSS-variable theming (light and dark), shadcn-style primitives (Radix), **Recharts** charts, **Leaflet** map, PWA manifest and service worker. The service worker caches only static assets, never business data.
- **PostgreSQL + Prisma 6**. Money is stored as `numeric(18,2)` and FX rates as `numeric(18,6)`. Arithmetic uses decimal.js (`src/lib/money.ts`), never binary floats.
- **zod** validates every request body. **bcryptjs** hashes passwords. **otplib** handles TOTP MFA.
- **Background jobs**: a Postgres table (`integration_jobs`) with `FOR UPDATE SKIP LOCKED`, idempotency keys and exponential backoff (`src/server/jobs`).

## Layering
```
Browser ──fetch JSON──▶ app/api/**/route.ts ──▶ route() wrapper ──▶ services/* ──▶ Prisma ──▶ PostgreSQL
   │                    (origin check, session,     (assertCan, scoping,          (constraints,
   └──RSC render──▶ app/(app)/**/page.tsx  zod, error mapping)  redaction, audit)    triggers)
```
- `route()` in `src/server/api.ts` checks same-origin for writes, then requires a full session (MFA satisfied and enrolled where required), validates the body and maps errors to HTTP codes.
- Each service function runs `assertCan(ctx, …)` itself, so permissions do not depend on the UI. Row scoping (`workOrderScope`, `invoiceScope`, `expenseScope`) and field redaction (`redactWorkOrder`, employee pay) happen on the server.
- Critical rules are also enforced in the database (`prisma/migrations/20261210010000_billing_guards`):
  - a partial unique index allows one primary billing per work order;
  - triggers make finalised invoices immutable;
  - the audit log is append-only;
  - check constraints guard amounts.

## Folder structure
```
prisma/
  schema.prisma              data model (all tables in the brief)
  migrations/                SQL migrations (init + billing guards)
  seed.ts                    fictional demo data created through the real services
scripts/                     bootstrap (prod-safe), standalone asset copy
src/
  app/
    (app)/                   authenticated pages (24 nav modules + detail/new pages)
    api/                     REST endpoints
    login, account/security  auth pages (MFA enrolment lives outside the app shell)
  components/                UI primitives, data table, forms, charts, shell
  lib/                       money, dates, constants, navigation
  server/
    auth/                    permissions & roles, sessions, MFA, passwords, rate limiting
    services/                business logic (one file per domain)
    jobs/                    queue, handlers, worker
    integrations/            Refrens adapter (mock + untested live)
    api.ts, page.ts          HTTP and page guards
    storage.ts               private file storage + signed URLs
tests/
  unit/                      money, workflow, aging
  integration/               billing, authorisation, end-to-end workflow (real PostgreSQL)
  e2e/                       Playwright smoke tests
docs/                        this documentation
```

## Data model (core entities)
```mermaid
erDiagram
  CUSTOMER ||--o{ CUSTOMER_CONTACT : has
  CUSTOMER ||--o{ CONTRACT : signs
  CUSTOMER ||--o{ PROJECT : owns
  CUSTOMER ||--o{ SITE : operates
  CUSTOMER ||--o{ PURCHASE_ORDER : issues
  CUSTOMER ||--o{ INVOICE : billed
  CUSTOMER ||--o{ PAYMENT : pays
  CONTRACT ||--o{ RATE_CARD : prices
  SERVICE_TYPE ||--o{ RATE_CARD : for
  RATE_CARD ||--o{ RATE_CARD_VERSION : "versioned (effective dates, verification)"
  PROJECT ||--o{ PROJECT_TASK : plans
  PROJECT ||--o{ PROJECT_SITE : covers
  SITE ||--o{ PROJECT_SITE : in
  PROJECT ||--o{ WORK_ORDER : contains
  SITE ||--o{ WORK_ORDER : at
  SERVICE_TYPE ||--o{ WORK_ORDER : of
  RATE_CARD_VERSION ||--o{ WORK_ORDER : "agreed rate from"
  TEAM ||--o{ WORK_ORDER : assigned
  TEAM ||--o{ TEAM_MEMBER : has
  EMPLOYEE ||--o{ TEAM_MEMBER : is
  EMPLOYEE ||--o{ CERTIFICATION : holds
  TEAM ||--o{ TEAM_ASSIGNMENT : booked
  VEHICLE ||--o{ WORK_ORDER : uses
  WORK_ORDER ||--o{ WORK_ORDER_STATUS_HISTORY : "4-track history"
  PURCHASE_ORDER ||--o{ PURCHASE_ORDER_ITEM : lines
  WORK_ORDER ||--o{ WORK_ORDER_PO_ALLOCATION : funded
  PURCHASE_ORDER ||--o{ WORK_ORDER_PO_ALLOCATION : allocates
  INVOICE ||--o{ INVOICE_ITEM : lines
  INVOICE ||--o{ INVOICE_WORK_ORDER_ALLOCATION : bills
  WORK_ORDER ||--o{ INVOICE_WORK_ORDER_ALLOCATION : "billed once (unique primary)"
  INVOICE ||--o{ INVOICE : "credit/debit/correction"
  PAYMENT ||--o{ PAYMENT_ALLOCATION : applied
  INVOICE ||--o{ PAYMENT_ALLOCATION : settles
  PROJECT ||--o{ EXPENSE : costs
  WORK_ORDER ||--o{ EXPENSE : costs
  EXPENSE ||--o{ EXPENSE_APPROVAL : decided
  USER }o--o{ ROLE : user_roles
  ROLE }o--o{ PERMISSION : role_permissions
  USER ||--o{ AUDIT_LOG : acts
  USER ||--o{ APPROVAL_REQUEST : "requests / decides"
```
The schema also holds the tables for later phases (drive tests, OHS, QA, fleet logs, equipment, inventory,
documents, email, AI action logs), so those modules do not need disruptive migrations.

## Work-order workflow
A work order has four **independent** tracks. The brief's 20 statuses are a *display* derived from them (`displayStatus`):

| Track | States | Driven by |
|---|---|---|
| Operational | Requested → Awaiting quotation/approval → Approved → Scheduled → Assigned → In progress → Field work completed → Report submitted → QA review → Closed (+ On hold, Cancelled) | users (field users only for field steps) |
| Purchase order | Not required / Awaiting PO / PO allocated / PO insufficient | derived from allocations versus agreed rate (exact decimal comparison) |
| Acceptance | Not started → Pending → Accepted / Rejected | users; *Accepted* needs evidence, and *Pending* needs work completed |
| Financial | Not ready → Ready for invoicing → Invoiced → Partially paid → Paid | derived from billing requirements and invoice/payment state |

So a job can be *operationally complete* while it waits for a PO, or *accepted* while it is unpaid. A
management override (`workorders.override`) allows a non-standard move but needs a reason of at least 10
characters. The override is flagged in history and written to the audit log.

## Profitability rules (`src/server/services/profitability.ts`)
- **Revenue** = issued invoice lines excluding GCT, at each invoice's stored rate (credit notes count negative), **plus** completed-but-unbilled work at the agreed rate's JMD value.
- **Direct cost** = approved or paid expenses linked to a project or work order.
- **Gross profit** = revenue − direct cost. **Margin** = gross profit ÷ revenue.
- **Overheads** are expenses not linked to a project or work order. They are excluded from gross profit and deducted in *net operating profit* on the dashboard.
- **Received** = verified payment allocations only.
- These are management figures, not audited financial statements. Pages and exports say so.

## Multi-currency
Each financial record stores the original amount, its currency, the rate to JMD, the rate date and the JMD amount.
Rates come from `exchange_rates`: the latest rate on or before the transaction date. A missing rate blocks the
transaction instead of guessing one. Amounts in different currencies are never added without conversion
(`sumSameCurrency` throws).

## Path to SQL Server
The data access goes only through Prisma, and Prisma supports SQL Server. A move would mean changing the
datasource and re-creating the PostgreSQL-specific guards (partial unique index, PL/pgSQL triggers) as
SQL Server filtered indexes and triggers.
