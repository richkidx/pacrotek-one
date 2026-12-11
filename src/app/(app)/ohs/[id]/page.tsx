import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { can } from "@/server/auth/context";
import { getOhsDocument } from "@/server/services/ohs";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Alert, Badge, Button } from "@/components/ui";
import { DateText } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { OhsVersionForm } from "@/components/ohs-forms";
import { OhsReviewBadge } from "@/components/ohs-bits";
import { ohsTypeLabel, reviewState } from "@/lib/ohs";
import { isoDateJm } from "@/lib/dates";

export const metadata = { title: "OHS document" };
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const lk = "text-primary hover:underline";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("ohs.read");
  const { id } = await params;
  const d = await load(() => getOhsDocument(ctx, id));
  const write = can(ctx, "ohs.write") && (!d.confidential || can(ctx, "ohs.confidential"));
  const state = d.status === "ACTIVE" ? reviewState(d.reviewDate, isoDateJm()) : null;
  const current = d.versions[0];
  return (
    <>
      <PageHeader title={d.title} crumbs={[{ label: "OHS", href: "/ohs" }, { label: d.number }]}
        description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{d.number}</span><Badge tone="blue">{ohsTypeLabel(d.type)}</Badge>{d.confidential && <Badge tone="purple">Confidential</Badge>}{d.status === "ARCHIVED" && <Badge>Archived</Badge>}<OhsReviewBadge state={state} /></span>}
        actions={<>
          {current && <Button asChild><a href={`/api/ohs/documents/${d.id}/open`} target="_blank" rel="noreferrer">Open v{d.currentVersion}</a></Button>}
          {write && <Button asChild variant="outline"><Link href={`/ohs/${d.id}/edit`}>Edit details</Link></Button>}
          {write && (d.status === "ACTIVE"
            ? <ActionButton url={`/api/ohs/documents/${d.id}/archive`} body={{ archived: true }} label="Archive" variant="outline" reasonPrompt="Why is this document being archived? (e.g. superseded by OHS-PRO-0004)" />
            : <ActionButton url={`/api/ohs/documents/${d.id}/archive`} body={{ archived: false }} label="Restore" variant="outline" reasonPrompt="Reason for restoring this document" />)}
        </>} />
      {d.status === "ARCHIVED" && <Alert tone="orange" className="mb-4" title="Archived">This document is no longer in force. It is kept for the record and still searchable under “Archived”.</Alert>}
      {state === "overdue" && <Alert tone="red" className="mb-4" title="Review overdue">The review / expiry date was <DateText value={d.reviewDate} />. Review the document and upload a new version, or update the date.</Alert>}
      {d.confidential && <Alert tone="blue" className="mb-4">Confidential: only roles with OHS confidential access can see this document. Each time it is opened, that is recorded in the audit log.</Alert>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardBody className="space-y-4">
          {d.description && <p className="whitespace-pre-wrap text-sm">{d.description}</p>}
          <DescList cols={3} items={[
            ["Effective", d.effectiveDate ? <DateText value={d.effectiveDate} /> : null], ["Review / expiry", d.reviewDate ? <DateText value={d.reviewDate} /> : null], ["Owner", d.owner?.name],
            ["Site", d.site ? <Link className={lk} href={`/sites/${d.site.id}`}>{d.site.siteCode} · {d.site.name}</Link> : "General"],
            ["Project", d.project ? <Link className={lk} href={`/projects/${d.project.id}`}>{d.project.number}</Link> : null],
            ["Work order", d.workOrder ? <Link className={lk} href={`/work-orders/${d.workOrder.id}`}>{d.workOrder.number}</Link> : null],
            ["Employee", d.employee ? `${d.employee.firstName} ${d.employee.lastName}` : null],
            ["Tags", d.tags.length ? <span className="flex flex-wrap gap-1">{d.tags.map((t) => <Link key={t} href={`/ohs?q=${encodeURIComponent(t)}`}><Badge>{t}</Badge></Link>)}</span> : null],
            ["Search index", d.hasText ? "File text indexed" : "Details only (no readable text in file)"],
          ]} />
        </CardBody></Card>
        {write && d.status === "ACTIVE" && <Card><CardHeader title="Upload a new version" description="The current file stays in the history below." /><CardBody><OhsVersionForm id={d.id} /></CardBody></Card>}
      </div>
      <Card className="mt-4">
        <CardHeader title="Version history" description={`${d.versions.length} version${d.versions.length === 1 ? "" : "s"} · versions cannot be edited or deleted`} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2">Version</th><th className="px-4 py-2">File</th><th className="px-4 py-2">Notes</th><th className="px-4 py-2">Uploaded</th><th className="px-4 py-2" /></tr></thead>
            <tbody className="divide-y">
              {d.versions.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-2 font-medium">v{v.version}{v.version === d.currentVersion && <Badge tone="green" className="ml-2">Current</Badge>}</td>
                  <td className="px-4 py-2">{v.document.fileName} <span className="text-xs text-muted-foreground">· {kb(v.document.sizeBytes)}</span></td>
                  <td className="px-4 py-2 text-muted-foreground">{v.notes ?? "—"}</td>
                  <td className="px-4 py-2 text-muted-foreground"><DateText value={v.createdAt} time />{v.uploadedBy ? ` · ${v.uploadedBy}` : ""}</td>
                  <td className="px-4 py-2 text-right"><a className={lk} href={`/api/ohs/documents/${d.id}/open?v=${v.version}`} target="_blank" rel="noreferrer">Open</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
