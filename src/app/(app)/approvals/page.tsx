import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listApprovals } from "@/server/services/approvals";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, EmptyState } from "@/components/ui";
import { DateText, StatusBadge } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";
import { titleCase, cn } from "@/lib/utils";

const LINK: Record<string, string> = { work_order: "/work-orders/", invoice: "/invoices/", purchase_order: "/purchase-orders/", expense: "/expenses/" };
export const metadata = { title: "Approvals" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("approvals.decide", "invoices.write", "po.write", "workorders.write");
  const sp = await searchParams;
  const status = sp.status ?? "PENDING";
  const rows = await listApprovals(ctx, status === "ALL" ? undefined : status);
  return (
    <>
      <PageHeader title="Approvals" crumbs={[{ label: "Approvals" }]} description="Management exceptions: status overrides, duplicate-billing exceptions, PO over-allocations and rate adjustments. Each approval is single-use and you cannot approve your own request." />
      <div className="mb-3 flex gap-2">{["PENDING", "APPROVED", "REJECTED", "ALL"].map((s) => <Link key={s} href={`/approvals?status=${s}`} className={cn("rounded-full border px-3 py-1 text-xs", status === s ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{titleCase(s)}</Link>)}</div>
      {rows.length === 0 ? <EmptyState title="Nothing here">No {status.toLowerCase()} requests.</EmptyState> : (
        <div className="space-y-3">{rows.map((r) => (
          <Card key={r.id}><CardBody className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><StatusBadge status={r.type} label={titleCase(r.type)} /><StatusBadge status={r.status} />{r.consumedAt && <span className="text-xs text-muted-foreground">used</span>}</div>
              <p className="mt-1 font-medium">{LINK[r.entityType] ? <Link className="text-primary hover:underline" href={`${LINK[r.entityType]}${r.entityId}`}>{r.summary}</Link> : r.summary}</p>
              <p className="mt-1 text-sm">{r.reason}</p>
              <p className="mt-1 text-xs text-muted-foreground">Requested by {r.requestedBy.name} · <DateText value={r.createdAt} time />{r.decidedBy && <> · {titleCase(r.status)} by {r.decidedBy.name}{r.decisionNote ? `: ${r.decisionNote}` : ""}</>}</p>
            </div>
            {r.status === "PENDING" && can(ctx, "approvals.decide") && r.requestedById !== ctx.userId && <div className="flex gap-2">
              <ActionButton url={`/api/approvals/${r.id}/decision`} body={{ decision: "APPROVED" }} label="Approve" variant="success" confirm={`Approve: ${r.summary}?`} />
              <ActionButton url={`/api/approvals/${r.id}/decision`} body={{ decision: "REJECTED" }} label="Reject" variant="ghost" reasonPrompt="Reason for rejection" />
            </div>}
          </CardBody></Card>
        ))}</div>
      )}
    </>
  );
}
