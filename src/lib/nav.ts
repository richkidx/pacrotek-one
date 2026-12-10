export interface NavItem { key: string; label: string; href: string; icon: string; perms: string[]; phase?: number }

/** Main navigation (brief §5). `perms`: any one grants visibility. Phase > 1 = scheduled module. */
export const NAV: NavItem[] = [
  { key: "dashboard", label: "Dashboard", href: "/", icon: "LayoutDashboard", perms: ["dashboard.view"] },
  { key: "customers", label: "Customers", href: "/customers", icon: "Building2", perms: ["customers.read"] },
  { key: "projects", label: "Projects", href: "/projects", icon: "FolderKanban", perms: ["projects.read"] },
  { key: "work-orders", label: "Work Orders", href: "/work-orders", icon: "ClipboardList", perms: ["workorders.read_all", "workorders.read_own", "portal.view"] },
  { key: "sites", label: "Site Database", href: "/sites", icon: "RadioTower", perms: ["sites.read"] },
  { key: "drive-testing", label: "Drive Testing", href: "/drive-testing", icon: "Route", perms: ["workorders.read_all", "workorders.read_own"], phase: 2 },
  { key: "field-teams", label: "Field Teams", href: "/field-teams", icon: "Users", perms: ["teams.read", "workorders.assign"] },
  { key: "purchase-orders", label: "Purchase Orders", href: "/purchase-orders", icon: "FileCheck2", perms: ["po.read"] },
  { key: "quotations", label: "Quotations", href: "/quotations", icon: "FileSignature", perms: ["invoices.read", "projects.write"], phase: 3 },
  { key: "invoices", label: "Invoices", href: "/invoices", icon: "Receipt", perms: ["invoices.read", "portal.view"] },
  { key: "payments", label: "Payments", href: "/payments", icon: "Banknote", perms: ["payments.read"] },
  { key: "expenses", label: "Expenses", href: "/expenses", icon: "Wallet", perms: ["expenses.submit", "expenses.read_all"] },
  { key: "finance", label: "Finance", href: "/finance", icon: "Landmark", perms: ["finance.view", "fx.write"] },
  { key: "employees", label: "Employees", href: "/employees", icon: "IdCard", perms: ["employees.read"] },
  { key: "fleet", label: "Fleet", href: "/fleet", icon: "Truck", perms: ["teams.read", "workorders.assign"] },
  { key: "equipment", label: "Equipment", href: "/equipment", icon: "Wrench", perms: ["teams.read", "workorders.assign"], phase: 2 },
  { key: "inventory", label: "Inventory", href: "/inventory", icon: "Boxes", perms: ["teams.read", "workorders.assign"], phase: 2 },
  { key: "ohs", label: "OHS", href: "/ohs", icon: "HardHat", perms: ["dashboard.view"], phase: 4 },
  { key: "quality", label: "Quality Assurance", href: "/quality", icon: "BadgeCheck", perms: ["workorders.read_all"], phase: 4 },
  { key: "documents", label: "Documents", href: "/documents", icon: "Files", perms: ["dashboard.view"], phase: 2 },
  { key: "email", label: "Email Center", href: "/email", icon: "Mail", perms: ["invoices.read", "workorders.write"], phase: 3 },
  { key: "ai", label: "AI Assistant", href: "/ai", icon: "Sparkles", perms: ["dashboard.view"], phase: 5 },
  { key: "reports", label: "Reports", href: "/reports", icon: "BarChart3", perms: ["reports.read"] },
  { key: "settings", label: "Settings", href: "/settings", icon: "Settings", perms: ["dashboard.view", "portal.view"] },
];
