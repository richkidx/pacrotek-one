import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { ExpenseForm } from "@/components/expense-form";
import { prisma } from "@/server/db";
import { workOrderScope } from "@/server/services/workorders";
import { vehicleOptions } from "@/server/lookups";
import { getSetting } from "@/server/services/settings";
import { can } from "@/server/auth/context";

export default async function Page() {
  const ctx = await pageCtx("expenses.submit");
  const wos = can(ctx, "workorders.read_all") || can(ctx, "workorders.read_own")
    ? await prisma.workOrder.findMany({ where: { AND: [workOrderScope(ctx), { operationalStatus: { notIn: ["CLOSED", "CANCELLED"] } }] }, select: { id: true, number: true, scope: true, projectId: true }, orderBy: { number: "desc" }, take: 300 }) : [];
  const projIds = [...new Set(wos.map((w) => w.projectId).filter(Boolean) as string[])];
  const projects = await prisma.project.findMany({ where: can(ctx, "projects.read") ? { deletedAt: null, status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] as const } } : { id: { in: projIds } }, select: { id: true, number: true, name: true }, orderBy: { number: "desc" } });
  return (
    <>
      <PageHeader title="Submit expense" crumbs={[{ label: "Expenses", href: "/expenses" }, { label: "New" }]} />
      <Card className="max-w-3xl"><CardBody><ExpenseForm threshold={String(await getSetting("expense.approval_threshold_jmd"))} vehicles={await vehicleOptions()}
        projects={projects.map((p) => [p.id, `${p.number} · ${p.name}`])} workOrders={wos.map((w) => ({ id: w.id, label: `${w.number} · ${w.scope.slice(0, 50)}`, projectId: w.projectId }))} /></CardBody></Card>
    </>
  );
}
