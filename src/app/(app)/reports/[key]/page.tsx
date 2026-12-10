import { pageCtx, load } from "@/server/page";
import { runReport, REPORTS } from "@/server/services/reports";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button, Card, CardBody } from "@/components/ui";
import { plain } from "@/components/format";
import { customerOptions, projectOptions } from "@/server/lookups";
import { notFound } from "next/navigation";

export default async function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("reports.read");
  const { key } = await params;
  if (!REPORTS[key]) notFound();
  const sp = await searchParams;
  const f = { from: sp.from, to: sp.to, customerId: sp.customerId, projectId: sp.projectId };
  const r = await load(() => runReport(ctx, key, f));
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as Array<[string, string]>);
  const exp = (fmt: string) => `/api/reports/${key}?${new URLSearchParams([...qs.entries(), ["format", fmt]])}`;
  const [customers, projects] = await Promise.all([customerOptions(), projectOptions()]);
  const sel = "h-9 rounded-md border bg-background px-2 text-sm";
  return (
    <>
      <PageHeader title={r.title} description={r.description} crumbs={[{ label: "Reports", href: "/reports" }, { label: r.title }]}
        actions={<>{["pdf", "xlsx", "csv"].map((fmt) => <Button key={fmt} asChild variant="outline" size="sm"><a href={exp(fmt)}>{fmt.toUpperCase()}</a></Button>)}</>} />
      <Card className="mb-4"><CardBody>
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col text-xs">From<input suppressHydrationWarning className={sel} type="date" name="from" defaultValue={sp.from} /></label>
          <label className="flex flex-col text-xs">To<input suppressHydrationWarning className={sel} type="date" name="to" defaultValue={sp.to} /></label>
          <label className="flex flex-col text-xs">Customer<select suppressHydrationWarning className={sel} name="customerId" defaultValue={sp.customerId ?? ""}><option value="">All</option>{customers.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>
          <label className="flex flex-col text-xs">Project<select suppressHydrationWarning className={sel} name="projectId" defaultValue={sp.projectId ?? ""}><option value="">All</option>{projects.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>
          <Button size="sm">Apply filters</Button>
        </form>
      </CardBody></Card>
      <DataTable rows={plain(r.rows as Record<string, unknown>[])} exportName={key} columns={r.columns.map((c) => ({ key: c.key, label: c.label, type: c.type === "pct" ? "pct" : c.type === "money" ? "money" : c.type === "date" ? "date" : c.type === "number" ? "number" : "text" }))} />
      {r.note && <p className="mt-3 text-xs text-muted-foreground">{r.note}</p>}
    </>
  );
}
