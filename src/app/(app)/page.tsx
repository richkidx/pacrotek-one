import Link from "next/link";
import { pageCtx } from "@/server/page";
import { executiveDashboard } from "@/server/services/dashboard";
import { prisma } from "@/server/db";
import { PageHeader } from "@/components/layout/shell";
import { Kpi } from "@/components/kpi";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDateJm } from "@/lib/dates";
import { Card, CardHeader, CardBody, Badge, Button, Select } from "@/components/ui";
import { RevenueExpensesChart, ProfitTrendChart, HBarChart, AgingChart, CashflowChart } from "@/components/dashboard/charts";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("dashboard.view");
  const sp = await searchParams;
  const cur = (["JMD", "USD", "EUR"].includes(sp.currency) ? sp.currency : "JMD") as "JMD";
  const d = await executiveDashboard(ctx, { month: sp.month || undefined, customerId: sp.customerId || undefined, projectId: sp.projectId || undefined, currency: cur });
  const [customers, projects] = can(ctx, "customers.read")
    ? await Promise.all([prisma.customer.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }), prisma.project.findMany({ where: { deletedAt: null }, select: { id: true, number: true }, orderBy: { number: "asc" } })])
    : [[], []];
  const f = d.finance;
  const m = (v: string) => formatMoney(v, cur, { whole: true });
  const monthName = new Date(`${d.month}-01T00:00:00Z`).toLocaleString("en-JM", { month: "long", year: "numeric", timeZone: "UTC" });
  const qs = new URLSearchParams({ ...(sp.customerId ? { customerId: sp.customerId } : {}), ...(sp.projectId ? { projectId: sp.projectId } : {}) }).toString();

  return (
    <div className="space-y-5">
      <PageHeader title="Executive dashboard" description={`Good ${new Date().getUTCHours() - 5 < 12 ? "morning" : "afternoon"}, ${ctx.name.split(" ")[0]}. Figures as of ${formatDate(isoDateJm())}${cur !== "JMD" ? ` — shown in ${cur} at latest rate (JMD is the reporting currency)` : ""}.`} />

      {customers.length > 0 && (
        <form className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3" method="get">
          <label className="text-xs"><span className="field-label block">Month</span><input suppressHydrationWarning type="month" name="month" defaultValue={d.month} className="h-9 rounded-md border border-input bg-card px-2 text-sm" /></label>
          <label className="text-xs"><span className="field-label block">Customer</span><Select name="customerId" defaultValue={sp.customerId ?? ""} className="w-52"><option value="">All customers</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
          <label className="text-xs"><span className="field-label block">Project</span><Select name="projectId" defaultValue={sp.projectId ?? ""} className="w-44"><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.number}</option>)}</Select></label>
          <label className="text-xs"><span className="field-label block">Currency</span><Select name="currency" defaultValue={cur} className="w-24"><option>JMD</option><option>USD</option><option>EUR</option></Select></label>
          <Button type="submit" size="sm">Apply</Button>
          <Link href="/" className="text-xs text-muted-foreground hover:underline">Reset</Link>
        </form>
      )}

      {f && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label={`Revenue – ${monthName}`} value={m(f.monthlyRevenue)} sub="Invoiced, excl. GCT" href={`/reports/monthly-revenue?${qs}`} />
            <Kpi label="Revenue – year to date" value={m(f.annualRevenue)} href={`/reports/monthly-revenue?${qs}`} />
            <Kpi label={`Expenses – ${monthName}`} value={m(f.monthlyExpenses)} href={`/expenses?status=APPROVED`} tone="orange" />
            <Kpi label="Gross profit (month)" value={m(f.grossProfit)} sub={f.grossMarginPct !== null ? `${f.grossMarginPct}% margin` : "No revenue this month"} href={`/reports/project-profitability`} tone={Number(f.grossProfit) >= 0 ? "green" : "red"} />
            <Kpi label="Net operating profit (month)" value={m(f.netOperatingProfit)} sub={f.netMarginPct !== null ? `${f.netMarginPct}% margin` : "After overheads"} href={`/reports/monthly-revenue`} tone={Number(f.netOperatingProfit) >= 0 ? "green" : "red"} />
            <Kpi label="Outstanding receivables" value={m(f.receivables)} href="/invoices?view=outstanding" />
            <Kpi label="Overdue invoices" value={m(f.overdueAmount)} sub={`${f.overdueCount} invoice${f.overdueCount === 1 ? "" : "s"}`} href="/invoices?view=overdue" tone="red" />
            <Kpi label="Completed but unbilled" value={m(f.unbilled)} sub={`${f.unbilledCount} work orders`} href="/work-orders?view=unbilled" tone="orange" />
            <Kpi label="Outstanding PO balances" value={m(f.poOutstanding)} sub={`${f.poOpenCount} open POs`} href="/purchase-orders?view=outstanding" />
            <Kpi label="Active / completed projects" value={`${d.ops.activeProjects} / ${d.ops.completedProjects}`} href="/projects?status=ACTIVE" />
            <Kpi label="Field teams available today" value={`${d.ops.availableTeams} of ${d.ops.totalTeams}`} href="/field-teams" tone="green" />
            <Kpi label="Critical safety issues" value={d.ops.criticalSafetyIssues} sub="Open high/critical incidents" href="/ohs" tone={d.ops.criticalSafetyIssues ? "red" : "green"} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <RevenueExpensesChart data={f.series} cur={cur} />
            <ProfitTrendChart data={f.series} cur={cur} />
            <HBarChart title="Revenue by customer — year to date" description="Invoiced + completed-unbilled; click a bar to open the customer" data={plain(f.revenueByCustomer)} valueKey="revenue" cur={cur} hrefPrefix="/customers/" />
            <HBarChart title="Gross profit by customer — year to date" description="Revenue − direct costs" data={plain(f.revenueByCustomer)} valueKey="profit" cur={cur} hrefPrefix="/customers/" color="var(--series-3)" />
            <HBarChart title="Gross profit by service — year to date" data={plain(f.profitByService)} valueKey="profit" cur={cur} color="var(--series-3)" />
            <AgingChart data={f.aging} cur={cur} />
            <CashflowChart data={f.cashflow} cur={cur} />
            <HBarChart title="Project completion" description="Progress of open projects; click to open" data={plain(d.ops.projectCompletion)} valueKey="progress" pct hrefPrefix="/projects/" />
          </div>
        </>
      )}

      {!f && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Active projects" value={d.ops.activeProjects} href={can(ctx, "projects.read") ? "/projects" : undefined} />
          <Kpi label="Active work orders" value={d.ops.activeWorkOrders} href="/work-orders" />
          <Kpi label="Teams available today" value={`${d.ops.availableTeams} of ${d.ops.totalTeams}`} />
          <Kpi label="Vehicles available" value={`${d.ops.vehiclesAvailable} of ${d.ops.totalVehicles}`} />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <HBarChart title="Field team utilisation — last 30 days" description="Share of days with an active assignment" data={d.ops.utilisation.map((u) => ({ name: u.team, value: u.utilisationPct }))} valueKey="value" pct />
        <Card>
          <CardHeader title="Upcoming deadlines — next 14–30 days" />
          <CardBody className="p-0">
            {d.ops.upcoming.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nothing scheduled.</p>}
            <ul className="divide-y">
              {d.ops.upcoming.map((u) => (
                <li key={u.kind + u.id}><Link href={u.href} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-muted/50"><Badge tone={u.kind === "Project due" ? "orange" : "blue"}>{u.kind}</Badge><span className="flex-1 truncate">{u.label}</span><span className="num text-xs text-muted-foreground">{formatDate(u.date)}</span></Link></li>
              ))}
            </ul>
            {f && <div className="border-t px-4 py-2 text-xs text-muted-foreground">Vehicles available: {d.ops.vehiclesAvailable} of {d.ops.totalVehicles} · Active work orders: {d.ops.activeWorkOrders}</div>}
          </CardBody>
        </Card>
      </div>
      <p className="text-[11px] text-muted-foreground">Management information computed from PACROTEK ONE records — not audited financial statements. Foreign-currency amounts are converted at the rate stored on each transaction.</p>
    </div>
  );
}
