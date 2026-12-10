import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listProjects } from "@/server/services/projects";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button, Card, Badge } from "@/components/ui";
import { plain, DateText } from "@/components/format";
import { can } from "@/server/auth/context";
import { cn, titleCase } from "@/lib/utils";
import { addDays, todayJm } from "@/lib/dates";

export const metadata = { title: "Projects" };
const STATUSES = ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("projects.read");
  const sp = await searchParams;
  const view = sp.view ?? "table";
  const rows = await listProjects(ctx, { status: sp.status, customerId: sp.customerId });
  const tabs = [["table", "Table"], ["kanban", "Kanban"], ["timeline", "Timeline"]];
  // Timeline window: earliest start → latest end
  const today = todayJm();
  const starts = rows.map((r) => r.startDate ?? today), ends = rows.map((r) => r.expectedEndDate ?? addDays(r.startDate ?? today, 30));
  const min = new Date(Math.min(today.getTime(), ...starts.map((d) => d.getTime()))), max = new Date(Math.max(addDays(today, 30).getTime(), ...ends.map((d) => d.getTime())));
  const span = max.getTime() - min.getTime() || 1;
  const pct = (d: Date) => ((d.getTime() - min.getTime()) / span) * 100;
  return (
    <>
      <PageHeader title="Projects" crumbs={[{ label: "Projects" }]} description="Every project from contract to customer acceptance."
        actions={<>
          <div className="flex rounded-md border bg-card p-0.5">{tabs.map(([k, l]) => <Link key={k} href={`/projects?view=${k}${sp.status ? `&status=${sp.status}` : ""}`} className={cn("rounded px-3 py-1 text-xs", view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</Link>)}</div>
          {can(ctx, "projects.write") && <Button asChild><Link href="/projects/new">New project</Link></Button>}
        </>} />
      {view === "table" && (
        <DataTable exportName="projects" rows={plain(rows.map((r) => ({ ...r, customerName: r.customer.name, pm: r.projectManager?.name, service: r.serviceType?.name, wos: r._count.workOrders, sites: r._count.sites })))}
          filters={[{ key: "status", label: "Status", options: STATUSES.map((s) => [s, titleCase(s)]) }]}
          columns={[
            { key: "number", label: "Project", link: "/projects/{id}" }, { key: "name", label: "Name", link: "/projects/{id}" }, { key: "customerName", label: "Customer" },
            { key: "service", label: "Service", hideBelow: "lg" }, { key: "pm", label: "Manager", hideBelow: "lg" }, { key: "status", label: "Status", type: "badge" },
            { key: "expectedEndDate", label: "Due", type: "date" }, { key: "progressPercent", label: "Progress", type: "pct" }, { key: "sites", label: "Sites", type: "number", hideBelow: "md" }, { key: "wos", label: "WOs", type: "number", hideBelow: "md" },
          ]} />
      )}
      {view === "kanban" && (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {STATUSES.map((s) => (
            <div key={s} className="rounded-lg bg-muted/60 p-2">
              <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titleCase(s)}<span>{rows.filter((r) => r.status === s).length}</span></div>
              <div className="space-y-2">
                {rows.filter((r) => r.status === s).map((r) => (
                  <Link key={r.id} href={`/projects/${r.id}`}><Card className="mb-2 p-3 hover:shadow-md">
                    <p className="text-xs text-muted-foreground">{r.number}</p><p className="text-sm font-medium">{r.name}</p><p className="mt-1 text-xs text-muted-foreground">{r.customer.name}</p>
                    <div className="mt-2 h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${r.progressPercent}%` }} /></div>
                    <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{r.progressPercent}%</span><span>Due <DateText value={r.expectedEndDate} /></span></div>
                  </Card></Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {view === "timeline" && (
        <Card className="overflow-x-auto p-4">
          <div className="min-w-[720px]">
            <div className="relative mb-2 ml-56 h-5 text-[10px] text-muted-foreground">
              <span className="absolute" style={{ left: 0 }}><DateText value={min} /></span>
              <span className="absolute -translate-x-1/2 font-semibold text-red-600" style={{ left: `${pct(today)}%` }}>Today</span>
              <span className="absolute right-0"><DateText value={max} /></span>
            </div>
            {rows.map((r) => {
              const s = r.startDate ?? today, e = r.expectedEndDate ?? addDays(s, 30);
              const overdue = e < today && r.status !== "COMPLETED" && r.status !== "CANCELLED";
              return (
                <div key={r.id} className="flex items-center border-t py-1.5">
                  <Link href={`/projects/${r.id}`} className="w-56 shrink-0 truncate pr-2 text-xs hover:underline"><span className="text-muted-foreground">{r.number}</span> {r.name}</Link>
                  <div className="relative h-5 flex-1 rounded bg-muted/50">
                    <div className="absolute inset-y-0 w-px bg-red-500" style={{ left: `${pct(today)}%` }} />
                    <div className={cn("absolute inset-y-0.5 rounded", overdue ? "bg-red-200 dark:bg-red-900" : r.status === "COMPLETED" ? "bg-emerald-200 dark:bg-emerald-900" : "bg-blue-200 dark:bg-blue-900")} style={{ left: `${pct(s)}%`, width: `${Math.max(1, pct(e) - pct(s))}%` }}>
                      <div className={cn("h-full rounded", overdue ? "bg-red-500" : r.status === "COMPLETED" ? "bg-emerald-500" : "bg-blue-500")} style={{ width: `${r.progressPercent}%` }} />
                    </div>
                  </div>
                  <div className="w-20 shrink-0 pl-2 text-right">{overdue ? <Badge tone="red">Overdue</Badge> : <span className="text-[11px] text-muted-foreground">{r.progressPercent}%</span>}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </>
  );
}
