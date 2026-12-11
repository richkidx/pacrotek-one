# Roadmap

| Phase | Scope |
|---|---|
| **1 (built)** | OHS document library (search, versions, review dates, confidential access); Auth/MFA/RBAC, executive dashboard, customers, projects, sites, work orders, POs, rate cards, invoices, payments, expenses, finance and profitability, reports, settings, audit, background jobs |
| 2 | Drive testing (plans, log uploads, KPIs), HR (attendance, leave, timesheets), fleet logs and maintenance, equipment and calibration, inventory, document library |
| 3 | Quotations, Outlook (Graph) email centre, Microsoft sign-in, live Refrens integration (after sandbox verification), automatic FX feed, email notifications |
| 4 | OHS workflows (inspection checklists, incident reporting and corrective actions, toolbox-talk sign-off, certification enforcement on team assignment; the document library is already built), quality assurance checklists, acceptance report library |
| 5 | AI assistant (provider-independent, permission-aware, human review for financial changes, full action logging), PO/email extraction |

Before Phase 1 goes live:
1. Management verifies every rate card.
2. Set the GCT rate and the expense threshold with the accountant.
3. Configure a mail transport for password resets.
4. ~~Official Pacrotek logo~~ — done (`public/brand/`, `src/components/layout/logo.tsx`).
5. Build and test the Docker image in CI.
