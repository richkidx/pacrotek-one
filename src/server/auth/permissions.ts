/**
 * Permission catalogue and default role matrix. Roles/permissions are stored in
 * the database (roles, permissions, role_permissions) and seeded from here; the
 * database is the source of truth at runtime.
 */
export const PERMISSIONS = {
  "dashboard.view": "View operational dashboard",
  "finance.view": "View financial figures (revenue, profit, receivables)",
  "rates.view": "View agreed/billing rates on work orders",
  "customers.read": "View customers", "customers.write": "Create/edit customers",
  "projects.read": "View all projects", "projects.write": "Create/edit projects",
  "sites.read": "View sites", "sites.write": "Create/edit/import sites",
  "workorders.read_all": "View all work orders", "workorders.read_own": "View work orders assigned to own team",
  "workorders.write": "Create/edit work orders", "workorders.status": "Update work order status",
  "workorders.assign": "Assign teams and vehicles", "workorders.override": "Override status transitions (management)",
  "po.read": "View purchase orders", "po.write": "Create purchase orders / allocate",
  "ratecards.read": "View rate cards", "ratecards.write": "Edit rate cards", "ratecards.verify": "Verify rate card versions",
  "invoices.read": "View invoices", "invoices.write": "Prepare draft invoices", "invoices.finalize": "Issue/void invoices",
  "payments.read": "View payments", "payments.write": "Record payments", "payments.verify": "Verify payments",
  "expenses.submit": "Submit own expenses", "expenses.read_all": "View all expenses", "expenses.approve": "Approve expenses",
  "expenses.approve_high": "Approve expenses above threshold",
  "approvals.decide": "Decide management approval requests",
  "reports.read": "View and export reports",
  "employees.read": "View employee directory", "employees.confidential": "View salaries and confidential HR data",
  "teams.read": "View field teams", "teams.write": "Manage field teams",
  "fx.write": "Maintain exchange rates",
  "users.manage": "Manage users and roles", "settings.manage": "Manage system settings", "audit.read": "View audit logs",
  "ohs.read": "View the OHS document library", "ohs.write": "Upload, revise and archive OHS documents",
  "ohs.confidential": "View confidential OHS documents (incidents, medical, personal)",
  "portal.view": "Customer portal access (own company only)",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
const ALL = Object.keys(PERMISSIONS) as PermissionKey[];
const except = (...x: PermissionKey[]) => ALL.filter((p) => !x.includes(p) && p !== "portal.view");

export const ROLES: Record<string, { name: string; permissions: PermissionKey[] }> = {
  MANAGING_DIRECTOR: { name: "Managing Director", permissions: except() },
  SYSTEM_ADMIN: {
    name: "System Administrator",
    permissions: ["dashboard.view", "users.manage", "settings.manage", "audit.read", "customers.read", "projects.read",
      "sites.read", "workorders.read_all", "teams.read", "employees.read", "fx.write", "ratecards.read", "ohs.read"],
  },
  OPERATIONS_MANAGER: {
    name: "Operations Manager",
    permissions: ["dashboard.view", "finance.view", "rates.view", "customers.read", "projects.read", "projects.write",
      "sites.read", "sites.write", "workorders.read_all", "workorders.write", "workorders.status", "workorders.assign",
      "workorders.override", "po.read", "ratecards.read", "invoices.read", "expenses.submit", "expenses.read_all",
      "expenses.approve", "approvals.decide", "reports.read", "employees.read", "teams.read", "teams.write", "ohs.read", "ohs.write"],
  },
  PROJECT_MANAGER: {
    name: "Project Manager",
    permissions: ["dashboard.view", "rates.view", "customers.read", "projects.read", "projects.write", "sites.read",
      "sites.write", "workorders.read_all", "workorders.write", "workorders.status", "workorders.assign", "po.read",
      "ratecards.read", "expenses.submit", "expenses.read_all", "expenses.approve", "reports.read", "employees.read", "teams.read", "ohs.read", "ohs.write"],
  },
  FINANCE_OFFICER: {
    name: "Finance Officer",
    permissions: ["dashboard.view", "finance.view", "rates.view", "customers.read", "customers.write", "projects.read",
      "sites.read", "workorders.read_all", "po.read", "po.write", "ratecards.read", "ratecards.write", "invoices.read",
      "invoices.write", "invoices.finalize", "payments.read", "payments.write", "payments.verify", "expenses.submit",
      "expenses.read_all", "expenses.approve", "reports.read", "fx.write", "employees.read", "ohs.read"],
  },
  HR_OFFICER: {
    name: "Human Resources Officer",
    permissions: ["dashboard.view", "employees.read", "employees.confidential", "teams.read", "expenses.submit", "ohs.read", "ohs.confidential"],
  },
  OHS_OFFICER: {
    name: "OHS Officer",
    permissions: ["dashboard.view", "sites.read", "workorders.read_all", "employees.read", "teams.read", "expenses.submit", "projects.read", "ohs.read", "ohs.write", "ohs.confidential"],
  },
  QA_INSPECTOR: {
    name: "QA Inspector",
    permissions: ["dashboard.view", "sites.read", "workorders.read_all", "workorders.status", "projects.read", "expenses.submit", "ohs.read"],
  },
  TEAM_LEADER: {
    name: "Team Leader",
    permissions: ["dashboard.view", "sites.read", "workorders.read_own", "workorders.status", "expenses.submit", "teams.read", "ohs.read"],
  },
  FIELD_TECHNICIAN: { name: "Field Technician", permissions: ["dashboard.view", "sites.read", "workorders.read_own", "workorders.status", "expenses.submit", "ohs.read"] },
  DRIVE_TESTER: { name: "Drive Tester", permissions: ["dashboard.view", "sites.read", "workorders.read_own", "workorders.status", "expenses.submit", "ohs.read"] },
  CONTRACTOR: { name: "Contractor", permissions: ["dashboard.view", "workorders.read_own", "workorders.status", "expenses.submit", "ohs.read"] },
  CUSTOMER_PORTAL: { name: "Customer Portal User", permissions: ["portal.view"] },
};
