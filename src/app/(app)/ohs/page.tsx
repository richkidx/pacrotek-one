import Link from "next/link";
import { pageCtx } from "@/server/page";
import { can } from "@/server/auth/context";
import { searchOhsDocuments, ohsSummary, ohsFiltersSchema } from "@/server/services/ohs";
import { siteOptions, projectOptions } from "@/server/lookups";
import { PageHeader } from "@/components/layout/shell";
import { Button, Card, Input, Select, Badge, EmptyState } from "@/components/ui";
import { Kpi } from "@/components/kpi";
import { DateText } from "@/components/format";
import { OhsReviewBadge, Highlight } from "@/components/ohs-bits";
import { OHS_TYPES, ohsTypeLabel, reviewState } from "@/lib/ohs";

export const metadata = { title: "OHS documents" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("ohs.read");
  const sp = await searchParams;
  const f = ohsFiltersSchema.parse({ ...sp, q: sp.q || undefined, siteId: sp.siteId || undefined, projectId: sp.projectId || undefined, type: sp.type || undefined, status: sp.status || undefined, review: sp.review || undefined });
  const [{ rows, today }, summary, sites, projects] = await Promise.all([searchOhsDocuments(ctx, f), ohsSummary(ctx), siteOptions(), projectOptions()]);
  const filtered = !!(f.q || f.type || f.siteId || f.projectId || f.review || (f.status && f.status !== "ACTIVE"));
  return (
    <>
      <PageHeader title="OHS documents" crumbs={[{ label: "OHS" }]}
        description="Policies, procedures, risk assessments, permits, inspections, certificates and safety data sheets. Search looks inside PDF, Word and Excel files too."
        actions={can(ctx, "ohs.write") ? <Button asChild><Link href="/ohs/new">Upload document</Link></Button> : undefined} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Kpi label="Active documents" value={summary.active} href="/ohs" tone="blue" />
        <Kpi label="Review overdue" value={summary.overdue} sub="Past review or expiry date" href="/ohs?review=overdue" tone={summary.overdue ? "red" : "green"} />
        <Kpi label="Due in 30 days" value={summary.dueSoon} sub="Review or renew soon" href="/ohs?review=due" tone={summary.dueSoon ? "orange" : "green"} />
      </div>
      <Card className="mb-4 p-3">
        <form method="get" action="/ohs" className="grid gap-2 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]">
          <Input name="q" defaultValue={f.q ?? ""} placeholder="Search title, number, tags or text inside the file…" aria-label="Search OHS documents" autoFocus={!filtered} />
          <Select name="type" defaultValue={f.type ?? ""} aria-label="Type"><option value="">All types</option>{OHS_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Select name="siteId" defaultValue={f.siteId ?? ""} aria-label="Site"><option value="">All sites</option>{sites.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select>
          <Select name="projectId" defaultValue={f.projectId ?? ""} aria-label="Project"><option value="">All projects</option>{projects.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select>
          <Select name="status" defaultValue={f.status ?? "ACTIVE"} aria-label="Status"><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option><option value="ALL">Active + archived</option></Select>
          <div className="flex gap-2">
            {f.review && <input type="hidden" name="review" value={f.review} />}
            <Button type="submit">Search</Button>
            {filtered && <Button asChild variant="ghost"><Link href="/ohs">Clear</Link></Button>}
          </div>
        </form>
        {f.review && <p className="mt-2 text-xs text-muted-foreground">Showing documents {f.review === "overdue" ? "past their review / expiry date" : "due for review within 30 days"}. <Link className="text-primary hover:underline" href="/ohs">Show all</Link></p>}
      </Card>
      {rows.length === 0 ? (
        <EmptyState title={filtered ? "No OHS documents match" : "No OHS documents yet"}>{filtered ? "Try fewer words or clear the filters." : can(ctx, "ohs.write") ? <Link className="text-primary hover:underline" href="/ohs/new">Upload the first document</Link> : "Documents uploaded by the OHS officer will appear here."}</EmptyState>
      ) : (
        <Card className="divide-y">
          <div className="px-4 py-2 text-xs text-muted-foreground">{rows.length}{rows.length >= 200 ? "+" : ""} document{rows.length === 1 ? "" : "s"}{f.q ? ` matching “${f.q}”, best match first` : ""}</div>
          {rows.map((d) => (
            <Link key={d.id} href={`/ohs/${d.id}`} className="block px-4 py-3 hover:bg-muted/50">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{d.number}</span>
                <span className="font-medium">{d.title}</span>
                <Badge tone="blue">{ohsTypeLabel(d.type)}</Badge>
                {d.confidential && <Badge tone="purple">Confidential</Badge>}
                {d.status === "ARCHIVED" && <Badge>Archived</Badge>}
                {d.status === "ACTIVE" && <OhsReviewBadge state={reviewState(d.reviewDate, today)} />}
              </div>
              {d.snippet ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground"><Highlight text={d.snippet} /></p> : d.description ? <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{d.description}</p> : null}
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                <span>v{d.currentVersion}</span>
                {d.site && <span>Site {d.site.siteCode}</span>}
                {d.project && <span>{d.project.number}</span>}
                {d.reviewDate && <span>Review <DateText value={d.reviewDate} /></span>}
                {d.owner && <span>Owner {d.owner.name}</span>}
                {d.tags.length > 0 && <span>#{d.tags.join(" #")}</span>}
              </div>
            </Link>
          ))}
        </Card>
      )}
      <p className="mt-4 text-xs text-muted-foreground">Inspections, incident workflows, toolbox-talk sign-off and certification enforcement on team assignment are planned for Phase 4. Certificate expiry is already tracked on employees.</p>
    </>
  );
}
