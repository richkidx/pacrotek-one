# Roadmap

| Phase | Scope |
|---|---|
| **1 (built)** | Auth/MFA/RBAC, executive dashboard, customers, projects, sites, work orders, POs, rate cards, invoices, payments, expenses, finance and profitability, reports, settings, audit, background jobs |
| 2 | Drive testing (plans, log uploads, KPIs), HR (attendance, leave, timesheets), fleet logs and maintenance, equipment and calibration, inventory, document library |
| 3 | Quotations, Outlook (Graph) email centre, Microsoft sign-in, live Refrens integration (after sandbox verification), automatic FX feed, email notifications |
| 4 | OHS (inspections, risk assessments, incidents, corrective actions), quality assurance checklists, acceptance report library |
| 5 | AI assistant (provider-independent, permission-aware, human review for financial changes, full action logging), PO/email extraction |

Before Phase 1 goes live:
1. Management verifies every rate card.
2. Set the GCT rate and the expense threshold with the accountant.
3. Configure a mail transport for password resets.
4. Replace `public/logo.svg` and `src/components/layout/logo.tsx` with the official Pacrotek logo. They are placeholders.
5. Build and test the Docker image in CI.
