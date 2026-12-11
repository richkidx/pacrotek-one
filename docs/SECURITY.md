# Security

## Authentication
- Passwords are hashed with bcrypt (cost 12). The policy is at least 10 characters with upper case, lower case and a digit.
- After 5 failed logins an account locks for 15 minutes. Login, MFA and password-reset endpoints are rate-limited by IP and account. Error messages are generic.
- **MFA**: TOTP (RFC 6238). Secrets are encrypted with AES-256-GCM (key from `MFA_ENCRYPTION_KEY` or `SESSION_SECRET`). Roles listed in `MFA_REQUIRED_ROLES` must enrol before they can use **any** page or API. Those roles cannot switch MFA off.
- Sessions are random 256-bit tokens. Only their SHA-256 hash is stored in the database. The cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` in production. Sessions have an absolute lifetime (`SESSION_TTL_HOURS`) and an idle timeout (`SESSION_IDLE_MINUTES`). Deactivating a user, changing their roles or resetting their MFA revokes their sessions.
- Password-reset tokens are single-use, hashed and expire after 30 minutes. **There is no mail transport yet**, so links are logged on the server only.

## Authorisation
- There are 13 roles with least-privilege permission sets (`src/server/auth/permissions.ts`). The Settings → Roles page shows them.
- **Enforced in the service layer**, which the API and the pages share. Hidden UI is a convenience, not a control.
- **Row-level scoping**:
  - field staff see only their own team's work orders and their own expenses;
  - customer-portal users see only their own company's non-draft invoices and work orders.
- **Field redaction**: rates and costs are stripped server-side for roles without `rates.view`. Employee pay and emergency contacts are stripped for roles without `employees.confidential`.
- **Segregation of duties** (enforced, and covered by tests):
  - no self-approval of expenses, rate versions or approval requests;
  - the person who recorded a payment cannot verify it;
  - expenses above the threshold need senior approval.
- **Human approval** is required before invoices are issued, payments are applied, expenses are approved, exceptions (duplicate billing, PO over-allocation, status overrides) are granted, or rate adjustments are made. A rate adjustment produces a *draft* correction that still has to be issued manually.

## Data protection
- No API keys or credentials reach the frontend. All integration secrets come from server-side environment variables.
- Uploads are checked by size, extension, MIME type **and magic bytes**. Files are stored outside the web root with mode 0600 and served only through HMAC-signed, expiring URLs. Downloads are served with `nosniff` and a sandboxed `default-src 'none'` CSP, so uploaded content cannot run scripts.
- CSV exports neutralise spreadsheet formula injection.
- Headers: CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and HSTS in production.
- CSRF: state-changing API calls must come from the same origin (Origin/Referer check) and use SameSite cookies.
- The demo seed contains only fictional data and is clearly labelled.

## OHS documents

- `ohs.read` (all staff roles and contractors) lists, searches and opens non-confidential OHS documents; `ohs.write` (MD, OHS officer, operations and project managers) uploads, revises, edits and archives; `ohs.confidential` (MD, OHS officer, HR) is needed to see confidential documents such as incident reports. All checks are in `src/server/services/ohs.ts`, so the API, the pages, global search and file links enforce them alike; a document the caller may not see answers "not found".
- Files are opened through `/api/ohs/documents/:id/open`, which checks permission, writes an audit entry and redirects to a 2-minute signed link. The generic upload endpoint refuses OHS files and the general Documents page does not list them.
- Text extracted from files is used only for search: it is never rendered as HTML, executed or sent to an AI model. Search terms are reduced to letters and digits before they reach the full-text query.
- Versions are append-only (database trigger); documents are archived with a reason, never deleted. Review reminders do not include the titles of confidential documents.

## Integrity and audit
- `audit_logs` records who did what and when, with before/after values and the reason. A database trigger makes it **append-only**.
- Issued invoices are **immutable** at the database level. Corrections are made with credit/debit notes or rate-correction documents.
- A work order can have only one primary billing, enforced by a partial unique index. A deliberate re-bill needs an approved, single-use exception.
- Status changes on all four work-order tracks are kept in `work_order_status_history`.

## Future AI and email features (Phases 3 and 5)
Email bodies and attachments will be treated as untrusted input. AI-extracted data will always need human review
before it creates or changes financial records. Every AI action will be logged in `ai_action_logs`.

## Operational recommendations
- Set a strong `SESSION_SECRET` (`openssl rand -hex 32`) for each environment, and rotate it to sign out all sessions.
- Use TLS in front of the app (reverse proxy or platform load balancer).
- Back up PostgreSQL and the document volume (see DEPLOYMENT.md).
- Review the GCT rate and the expense threshold in Settings with the company's accountant.
