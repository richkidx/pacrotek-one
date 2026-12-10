import { pageCtx } from "@/server/page";
import { NAV } from "@/lib/nav";
import { can } from "@/server/auth/context";
import type { PermissionKey } from "@/server/auth/permissions";
import { AppShell } from "@/components/layout/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx();
  const nav = NAV.filter((n) => n.perms.some((p) => can(ctx, p as PermissionKey)));
  const qc: Array<{ label: string; href: string; perm: PermissionKey }> = [
    { label: "Work order", href: "/work-orders/new", perm: "workorders.write" },
    { label: "Project", href: "/projects/new", perm: "projects.write" },
    { label: "Customer", href: "/customers/new", perm: "customers.write" },
    { label: "Site", href: "/sites/new", perm: "sites.write" },
    { label: "Purchase order", href: "/purchase-orders/new", perm: "po.write" },
    { label: "Invoice", href: "/invoices/new", perm: "invoices.write" },
    { label: "Payment", href: "/payments/new", perm: "payments.write" },
    { label: "Expense", href: "/expenses/new", perm: "expenses.submit" },
  ];
  return (
    <AppShell nav={nav} user={{ name: ctx.name, email: ctx.email, roles: ctx.roles }} quickCreate={qc.filter((q) => can(ctx, q.perm)).map(({ label, href }) => ({ label, href }))} demo={process.env.DEMO_MODE === "true"} showApprovals={["approvals.decide", "invoices.write", "po.write", "workorders.write"].some((p) => can(ctx, p as PermissionKey))}>
      {children}
    </AppShell>
  );
}
