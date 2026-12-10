import Link from "next/link";
import { pageCtx } from "@/server/page";
import { profitability, type GroupBy } from "@/server/services/profitability";
import { listRates } from "@/server/services/fx";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Card, CardBody, CardHeader, Dialog, DialogTrigger, DialogContent, Button, Alert } from "@/components/ui";
import { EntityForm } from "@/components/forms";
import { Money, plain } from "@/components/format";
import { Kpi } from "@/components/kpi";
import { can } from "@/server/auth/context";
import { sum, marginPct } from "@/lib/money";
import { dateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata = { title: "Finance" };
const GROUPS: Array<[GroupBy, string]> = [["project", "By project"], ["customer", "By customer"], ["service", "By service"], ["month", "By month"]];
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("finance.view", "fx.write");
  const sp = await searchParams;
  const group = (GROUPS.find(([g]) => g === sp.group)?.[0] ?? "project") as GroupBy;
  const finance = can(ctx, "finance.view");
  const rows = finance ? await profitability(group, { from: sp.from ? dateOnly(sp.from) : undefined, to: sp.to ? dateOnly(sp.to) : undefined }) : [];
  const rates = await listRates();
  const tot = { rev: sum(rows.map((r) => r.revenue)), cost: sum(rows.map((r) => r.directCost)), gp: sum(rows.map((r) => r.grossProfit)), unb: sum(rows.map((r) => r.unbilledRevenue)) };
  const latest = (c: string) => rates.find((r) => r.fromCurrency === c);
  return (
    <>
      <PageHeader title="Finance" crumbs={[{ label: "Finance" }]} description="Management profitability and currency. All figures are in JMD at the rate stored on each transaction. This is management information, not an audited financial statement." />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {[["Rate cards", "/rate-cards", "ratecards.read"], ["Invoices", "/invoices", "invoices.read"], ["Payments", "/payments", "payments.read"], ["Expenses", "/expenses", "expenses.read_all"], ["Purchase orders", "/purchase-orders", "po.read"], ["Approvals", "/approvals", "approvals.decide"], ["Reports", "/reports", "reports.read"]]
          .filter(([, , p]) => can(ctx, p as never)).map(([l, h]) => <Link key={h} href={h} className="rounded-md border bg-card px-3 py-1.5 hover:bg-muted">{l}</Link>)}
      </div>
      {finance && <>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Revenue (invoiced + unbilled)" value={<Money value={tot.rev} />} />
          <Kpi label="Of which unbilled" value={<Money value={tot.unb} />} tone="orange" href="/reports/unbilled-work" />
          <Kpi label="Direct costs" value={<Money value={tot.cost} />} />
          <Kpi label="Gross profit" value={<Money value={tot.gp} />} sub={`${marginPct(tot.gp, tot.rev)?.toFixed(1) ?? "—"}% margin`} tone={tot.gp.lt(0) ? "red" : "green"} />
        </div>
        <Card className="mb-4">
          <CardHeader title="Profitability" description="Revenue = invoiced (net of GCT; credit notes deducted) + completed work not yet invoiced at the agreed rate. Direct cost = approved and paid expenses linked to projects/work orders. Overheads are excluded." />
          <CardBody>
            <form className="mb-3 flex flex-wrap items-end gap-2 text-sm">
              <div className="flex gap-1">{GROUPS.map(([g, l]) => <Link key={g} href={`/finance?group=${g}${sp.from ? `&from=${sp.from}` : ""}${sp.to ? `&to=${sp.to}` : ""}`} className={cn("rounded-full border px-3 py-1 text-xs", group === g ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</Link>)}</div>
              <input suppressHydrationWarning type="hidden" name="group" value={group} />
              <label className="ml-auto text-xs">From <input suppressHydrationWarning type="date" name="from" defaultValue={sp.from} className="ml-1 h-8 rounded border bg-background px-2" /></label>
              <label className="text-xs">To <input suppressHydrationWarning type="date" name="to" defaultValue={sp.to} className="ml-1 h-8 rounded border bg-background px-2" /></label>
              <Button size="sm" variant="outline">Apply</Button>
            </form>
            <DataTable exportName={`profitability-${group}`} rows={plain(rows.map((r) => ({ ...r })))} initialSort={{ key: "revenue", dir: -1 }} columns={[
              { key: "label", label: group === "month" ? "Month" : titleFor(group), link: group === "project" ? "/projects/{key}" : group === "customer" ? "/customers/{key}" : undefined }, { key: "sublabel", label: "", hideBelow: "lg" },
              { key: "invoicedRevenue", label: "Invoiced", type: "money" }, { key: "unbilledRevenue", label: "Unbilled", type: "money", hideBelow: "md" }, { key: "directCost", label: "Direct cost", type: "money" },
              { key: "grossProfit", label: "Gross profit", type: "money" }, { key: "marginPct", label: "Margin", type: "pct" }, { key: "received", label: "Received", type: "money", hideBelow: "lg" },
            ]} />
          </CardBody>
        </Card>
      </>}
      <Card>
        <CardHeader title="Exchange rates (to JMD)" description="Each transaction stores the rate and rate date used. Rates here are applied to new transactions dated on/after the effective date."
          actions={can(ctx, "fx.write") && <Dialog><DialogTrigger asChild><Button size="sm">Add rate</Button></DialogTrigger><DialogContent title="Add exchange rate" description="Enter the rate as JMD per 1 unit of foreign currency (e.g. Bank of Jamaica weighted average selling rate).">
            <EntityForm action="/api/fx" fields={[{ name: "fromCurrency", label: "Currency", type: "select", required: true, options: [["USD", "USD"], ["EUR", "EUR"]] }, { name: "rate", label: "JMD per unit", required: true, placeholder: "157.25" }, { name: "effectiveDate", label: "Effective date", type: "date", required: true }, { name: "source", label: "Source", placeholder: "BOJ" }]} />
          </DialogContent></Dialog>} />
        <CardBody>
          <div className="mb-3 flex gap-6 text-sm">{["USD", "EUR"].map((c) => { const r = latest(c); return <div key={c}><span className="field-label">{c} → JMD</span><div className="text-lg font-semibold num">{r ? Number(r.rate).toFixed(4) : "—"}</div><div className="text-xs text-muted-foreground">{r ? `${r.effectiveDate.toISOString().slice(0, 10)} · ${r.source ?? ""}` : "No rate"}</div></div>; })}</div>
          {rates.length === 0 && <Alert tone="orange">No exchange rates – foreign-currency transactions will be rejected until a rate is entered.</Alert>}
          <DataTable exportName="exchange-rates" pageSize={10} rows={plain(rates.map((r) => ({ ...r })))} columns={[{ key: "fromCurrency", label: "From" }, { key: "toCurrency", label: "To" }, { key: "rate", label: "Rate", type: "number" }, { key: "effectiveDate", label: "Effective", type: "date" }, { key: "source", label: "Source" }]} />
        </CardBody>
      </Card>
    </>
  );
}
function titleFor(g: GroupBy) { return g === "project" ? "Project" : g === "customer" ? "Customer" : "Service"; }
