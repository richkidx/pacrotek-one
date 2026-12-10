import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getProject } from "@/server/services/projects";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Tabs, TabsList, TabsTrigger, TabsContent, Badge, Dialog, DialogTrigger, DialogContent, Button, Alert } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { EntityForm } from "@/components/forms";
import { Money, DateText, StatusBadge, plain } from "@/components/format";
import { projectFields } from "@/components/project-fields";
import { TaskStatus } from "@/components/task-status";
import { can } from "@/server/auth/context";
import { customerOptions, managerOptions, serviceOptions } from "@/server/lookups";
import { displayStatus } from "@/server/services/workflow";
import { formatDateTime } from "@/lib/dates";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("projects.read");
  const { id } = await params;
  const p = await load(() => getProject(ctx, id));
  const write = can(ctx, "projects.write");
  const [customers, managers, services] = write ? await Promise.all([customerOptions(), managerOptions(), serviceOptions()]) : [[], [], []];
  const pr = p.profitability;
  return (
    <>
      <PageHeader title={p.name} description={<>{p.number} · <Link className="text-primary hover:underline" href={`/customers/${p.customer.id}`}>{p.customer.name}</Link> · {p.serviceType?.name ?? "—"}</>}
        crumbs={[{ label: "Projects", href: "/projects" }, { label: p.number }]}
        actions={<>
          <StatusBadge status={p.status} />
          {can(ctx, "workorders.write") && <Button asChild variant="outline"><Link href={`/work-orders/new?projectId=${p.id}&customerId=${p.customerId}`}>New work order</Link></Button>}
          {can(ctx, "sites.write") && <Button asChild variant="outline"><Link href={`/sites/import?projectId=${p.id}&customerId=${p.customerId}`}>Import sites (Excel)</Link></Button>}
          {write && <Dialog><DialogTrigger asChild><Button>Edit</Button></DialogTrigger><DialogContent title="Edit project" className="max-w-3xl"><EntityForm action={`/api/projects/${p.id}`} method="PATCH" fields={projectFields({ customers, managers, services })} initial={plain(p) as never} /></DialogContent></Dialog>}
        </>} />
      {pr?.overBudget && <Alert tone="red" className="mb-4" title="Over budget">Approved costs exceed the estimated budget ({pr.budgetUsedPct}% used).</Alert>}
      {pr && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {[["Contract value", pr.contractValueBase], ["Revenue earned", pr.revenue], ["Revenue invoiced", pr.invoicedRevenue], ["Revenue received", pr.received], ["Actual expenses", pr.directCost], ["Gross profit", pr.grossProfit]].map(([l, v]) => (
            <Card key={l}><CardBody className="p-3"><p className="field-label">{l} (JMD)</p><p className="num mt-1 font-semibold"><Money value={v} /></p></CardBody></Card>
          ))}
        </div>
      )}
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="workorders">Work orders ({p.workOrders.length})</TabsTrigger>
          <TabsTrigger value="sites">Sites ({p.sites.length})</TabsTrigger><TabsTrigger value="tasks">Milestones &amp; tasks</TabsTrigger>
          {pr && <TabsTrigger value="finance">Finance</TabsTrigger>}<TabsTrigger value="activity">Activity log</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <Card><CardBody>
            <DescList items={[["Project manager", p.projectManager?.name], ["Contract reference", p.contractReference ?? p.contract?.reference], ["Start", <DateText key="s" value={p.startDate} />], ["Expected completion", <DateText key="e" value={p.expectedEndDate} />], ["Currency", p.currency], ["Progress", `${p.progressPercent}%`], ["Customer acceptance", <StatusBadge key="a" status={p.acceptanceStatus} />], ["Margin", pr?.marginPct !== null && pr?.marginPct !== undefined ? `${pr.marginPct}%` : "—"], ["Budget used", pr?.budgetUsedPct !== null && pr?.budgetUsedPct !== undefined ? `${pr.budgetUsedPct}%` : "—"], ["Teams assigned", [...new Set(p.teamAssignments.map((a) => a.team.name))].join(", ") || "—"], ["Description", p.description], ["Risks & issues", p.risks]]} />
          </CardBody></Card>
        </TabsContent>
        <TabsContent value="workorders">
          <DataTable exportName={`${p.number}-work-orders`} rows={plain(p.workOrders.map((w) => ({ ...w, siteCode: w.site?.siteCode, teamName: w.team?.name, service: w.serviceType.name, d: displayStatus(w) })))} columns={[
            { key: "number", label: "WO", link: "/work-orders/{id}" }, { key: "siteCode", label: "Site" }, { key: "service", label: "Service" }, { key: "teamName", label: "Team" },
            { key: "d.key", label: "Status", type: "badge", labelKey: "d.label" }, { key: "scheduledDate", label: "Scheduled", type: "date" },
            ...(can(ctx, "rates.view") ? [{ key: "agreedRate", label: "Agreed rate", type: "money" as const }] : []),
          ]} />
        </TabsContent>
        <TabsContent value="sites">
          <DataTable rows={plain(p.sites.map((s) => s.site))} columns={[{ key: "siteCode", label: "Site ID", link: "/sites/{id}" }, { key: "name", label: "Name" }, { key: "parish", label: "Parish", type: "badge" }, { key: "siteType", label: "Type" }, { key: "towerType", label: "Tower" }]} />
        </TabsContent>
        <TabsContent value="tasks">
          <Card>
            <CardHeader title="Milestones & tasks" description="Tasks with a dependency cannot be completed before the task they depend on." actions={write && (
              <Dialog><DialogTrigger asChild><Button size="sm">Add task</Button></DialogTrigger><DialogContent title="Add task / milestone">
                <EntityForm action={`/api/projects/${p.id}/tasks`} fields={[{ name: "title", label: "Title", required: true, span: 2 }, { name: "startDate", label: "Start", type: "date" }, { name: "dueDate", label: "Due", type: "date" }, { name: "dependsOnId", label: "Depends on", type: "select", options: p.tasks.map((t) => [t.id, t.title]) }, { name: "isMilestone", label: "Milestone", type: "checkbox" }]} />
              </DialogContent></Dialog>
            )} />
            <CardBody className="p-0"><table className="w-full text-sm"><tbody>
              {p.tasks.map((t) => (
                <tr key={t.id} className="border-b last:border-0">
                  <td className="px-4 py-2">{t.isMilestone && <Badge tone="purple">Milestone</Badge>} <span className="font-medium">{t.title}</span>{t.dependsOnId && <span className="ml-2 text-xs text-muted-foreground">↳ after “{p.tasks.find((x) => x.id === t.dependsOnId)?.title}”</span>}</td>
                  <td className="px-4 py-2 text-xs text-muted-foreground"><DateText value={t.startDate} /> → <DateText value={t.dueDate} /></td>
                  <td className="px-4 py-2 text-right"><TaskStatus projectId={p.id} taskId={t.id} status={t.status} disabled={!write} /></td>
                </tr>
              ))}
              {p.tasks.length === 0 && <tr><td className="px-4 py-6 text-center text-muted-foreground">No tasks yet.</td></tr>}
            </tbody></table></CardBody>
          </Card>
        </TabsContent>
        {pr && (
          <TabsContent value="finance" className="space-y-4">
            <Card><CardHeader title="Purchase orders" /><CardBody className="p-0"><table className="w-full text-sm"><tbody>{p.purchaseOrders.map((po) => <tr key={po.id} className="border-b last:border-0"><td className="px-4 py-2"><Link className="text-primary hover:underline" href={`/purchase-orders/${po.id}`}>{po.poNumber}</Link></td><td className="px-4 py-2"><DateText value={po.dateReceived} /></td><td className="px-4 py-2 text-right"><Money value={po.totalValue} currency={po.currency} /></td></tr>)}{p.purchaseOrders.length === 0 && <tr><td className="px-4 py-4 text-muted-foreground">No POs.</td></tr>}</tbody></table></CardBody></Card>
            <DataTable rows={plain(p.invoices)} columns={[{ key: "number", label: "Invoice", link: "/invoices/{id}" }, { key: "invoiceDate", label: "Date", type: "date" }, { key: "status", label: "Status", type: "badge" }, { key: "total", label: "Total", type: "money" }, { key: "balance", label: "Balance", type: "money" }]} />
            <DataTable rows={plain(p.expenses.map((e) => ({ ...e, by: e.submittedBy.name })))} columns={[{ key: "number", label: "Expense", link: "/expenses/{id}" }, { key: "expenseDate", label: "Date", type: "date" }, { key: "category", label: "Category", type: "badge" }, { key: "by", label: "By" }, { key: "status", label: "Status", type: "badge" }, { key: "amountBase", label: "JMD", type: "money", currency: "JMD" }]} />
          </TabsContent>
        )}
        <TabsContent value="activity">
          <Card><CardBody className="p-0"><ul className="divide-y text-sm">
            {p.activity.map((a) => <li key={a.id} className="flex gap-3 px-4 py-2"><span className="num w-36 shrink-0 text-xs text-muted-foreground">{formatDateTime(a.createdAt)}</span><span className="font-medium">{a.user?.name ?? "System"}</span><span className="text-muted-foreground">{a.action.replace(/\./g, " › ")}</span></li>)}
            {p.activity.length === 0 && <li className="px-4 py-6 text-center text-muted-foreground">No activity recorded.</li>}
          </ul></CardBody></Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
