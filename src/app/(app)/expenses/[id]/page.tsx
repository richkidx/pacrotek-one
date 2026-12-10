import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getExpense } from "@/server/services/expenses";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Alert } from "@/components/ui";
import { Money, DateText, StatusBadge } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";
import { signDocumentUrl } from "@/server/storage";
import { titleCase } from "@/lib/utils";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("expenses.submit");
  const { id } = await params;
  const e = await load(() => getExpense(ctx, id));
  const mine = e.submittedById === ctx.userId;
  const canDecide = e.status === "SUBMITTED" && can(ctx, "expenses.approve") && !mine && (!e.requiresManagementApproval || can(ctx, "expenses.approve_high"));
  return (
    <>
      <PageHeader title={`Expense ${e.number}`} description={e.description} crumbs={[{ label: "Expenses", href: "/expenses" }, { label: e.number }]}
        actions={<><StatusBadge status={e.status} />
          {canDecide && <><ActionButton url={`/api/expenses/${e.id}/decision`} body={{ decision: "APPROVED" }} label="Approve" variant="success" confirm="Approve this expense?" /><ActionButton url={`/api/expenses/${e.id}/decision`} body={{ decision: "REJECTED" }} label="Reject" variant="destructive" reasonPrompt="Reason for rejection" /></>}
          {e.status === "APPROVED" && can(ctx, "payments.write") && <ActionButton url={`/api/expenses/${e.id}/paid`} label="Mark paid" variant="outline" confirm="Mark this expense as paid/reimbursed?" />}
        </>} />
      {(e.isDuplicateSuspect || e.isUnusual) && <Alert tone="orange" className="mb-4" title={e.isDuplicateSuspect ? "Possible duplicate" : "Unusual amount"}>{e.flagReason}</Alert>}
      {e.requiresManagementApproval && e.status === "SUBMITTED" && <Alert tone="blue" className="mb-4">Above the approval threshold – requires senior management approval.</Alert>}
      {mine && e.status === "SUBMITTED" && can(ctx, "expenses.approve") && <Alert tone="blue" className="mb-4">You cannot approve your own expense.</Alert>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardBody><DescList cols={3} items={[
          ["Amount", <Money key="a" value={e.amount} currency={e.currency} />], ["JMD equivalent", <Money key="b" value={e.amountBase} />], ["Rate", `${String(e.exchangeRate)} (${e.exchangeRateDate.toISOString().slice(0, 10)})`],
          ["Date", <DateText key="d" value={e.expenseDate} />], ["Category", titleCase(e.category)], ["Vendor", e.vendor], ["Payment method", e.paymentMethod],
          ["Submitted by", e.submittedBy.name], ["Project", e.project ? <Link key="p" className="text-primary hover:underline" href={`/projects/${e.project.id}`}>{e.project.number}</Link> : "Overhead"],
          ["Work order", e.workOrder ? <Link key="w" className="text-primary hover:underline" href={`/work-orders/${e.workOrder.id}`}>{e.workOrder.number}</Link> : "—"], ["Vehicle", e.vehicle?.registration],
          ["Receipt", e.receipt ? <a key="r" className="text-primary hover:underline" href={signDocumentUrl(e.receipt.id)} target="_blank" rel="noreferrer">{e.receipt.fileName}</a> : "Not attached"],
        ]} /></CardBody></Card>
        <Card><CardHeader title="Approval history" /><CardBody className="space-y-3 text-sm">
          {e.approvals.map((a) => <div key={a.id}><StatusBadge status={a.decision} /> <span className="font-medium">{a.approver.name}</span><div className="text-xs text-muted-foreground"><DateText value={a.createdAt} time /></div>{a.comment && <p className="mt-1">{a.comment}</p>}</div>)}
          {e.approvals.length === 0 && <p className="text-muted-foreground">No decisions yet.</p>}
        </CardBody></Card>
      </div>
    </>
  );
}
