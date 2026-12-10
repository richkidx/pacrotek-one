import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getInvoice } from "@/server/services/invoices";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Alert } from "@/components/ui";
import { Money, DateText, StatusBadge } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";
import { titleCase } from "@/lib/utils";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("invoices.read", "portal.view");
  const { id } = await params;
  const inv = await load(() => getInvoice(ctx, id));
  const w = can(ctx, "invoices.write");
  const open = inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID";
  return (
    <>
      <PageHeader title={`${titleCase(inv.type)} ${inv.number}`} description={<Link className="text-primary hover:underline" href={`/customers/${inv.customerId}`}>{inv.customer.name}</Link>}
        crumbs={[{ label: "Invoices", href: "/invoices" }, { label: inv.number }]}
        actions={<>
          <StatusBadge status={inv.status} />
          {inv.status === "DRAFT" && can(ctx, "invoices.finalize") && <ActionButton url={`/api/invoices/${inv.id}/issue`} label="Issue invoice" variant="success" confirm={`Issue ${inv.number}? Once issued its amounts are locked and it is queued for the invoicing system (mock adapter).`} />}
          {inv.status === "DRAFT" && w && <ActionButton url={`/api/invoices/${inv.id}`} method="DELETE" label="Delete draft" variant="ghost" confirm="Delete this draft and release its work orders?" redirectTo="/invoices" />}
          {open && can(ctx, "invoices.finalize") && <ActionButton url={`/api/invoices/${inv.id}/void`} label="Void" variant="destructive" reasonPrompt="Reason for voiding (min 10 characters). Invoices with verified payments cannot be voided." />}
          {open && w && inv.type === "INVOICE" && <Link className="inline-flex h-8 items-center rounded-md border px-3 text-sm hover:bg-muted" href={`/invoices/new?type=CREDIT_NOTE&customerId=${inv.customerId}&relatedInvoiceId=${inv.id}`}>Credit note</Link>}
        </>} />
      {inv.discrepancies.length > 0 && (
        <Alert tone="orange" className="mb-4" title="Rate discrepancy detected">
          {inv.discrepancies.map((d) => (
            <div key={d.workOrderId} className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span><Link className="underline" href={`/work-orders/${d.workOrderId}`}>{d.workOrderNumber}</Link> invoiced at <Money value={d.invoiced} currency={d.currency} /> but the agreed rate is <Money value={d.agreed} currency={d.currency} /> (difference <Money value={d.difference} currency={d.currency} />).</span>
              {w && inv.status !== "DRAFT" && inv.status !== "VOID" && <ActionButton url={`/api/invoices/${inv.id}/propose-adjustment`} body={{ workOrderId: d.workOrderId }} label="Propose adjustment" variant="warning" reasonPrompt="Explain the adjustment (min 10 characters). A manager must approve before a draft correction is created; nothing is issued automatically." />}
            </div>
          ))}
        </Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader title="Lines" /><CardBody className="p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left">Description</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Unit</th><th className="px-3 py-2 text-right">Tax</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
            <tbody>{inv.items.map((i) => <tr key={i.id} className="border-t"><td className="px-3 py-2">{i.description}{i.workOrder && <div className="text-xs"><Link className="text-primary hover:underline" href={`/work-orders/${i.workOrder.id}`}>{i.workOrder.number}</Link></div>}</td><td className="num px-3 py-2 text-right">{String(i.quantity)}</td><td className="px-3 py-2 text-right"><Money value={i.unitPrice} currency={inv.currency} /></td><td className="px-3 py-2 text-right"><Money value={i.taxAmount} currency={inv.currency} /></td><td className="px-3 py-2 text-right"><Money value={i.lineTotal} currency={inv.currency} /></td></tr>)}</tbody>
            <tfoot className="border-t bg-muted/30">
              {[["Subtotal", inv.subtotal], ["GCT", inv.taxAmount], ["Total", inv.total], ["Paid / credited", inv.amountPaid], ["Balance", inv.balance]].map(([l, v]) => <tr key={String(l)}><td colSpan={4} className="px-3 py-1 text-right text-muted-foreground">{String(l)}</td><td className="px-3 py-1 text-right font-medium"><Money value={String(v)} currency={inv.currency} /></td></tr>)}
            </tfoot></table>
        </CardBody></Card>
        <div className="space-y-4">
          <Card><CardBody><DescList cols={2} items={[["Invoice date", <DateText key="d" value={inv.invoiceDate} />], ["Due", <DateText key="u" value={inv.dueDate} />], ["Currency", inv.currency], ["Rate to JMD", `${String(inv.exchangeRate)} (${inv.exchangeRateDate.toISOString().slice(0, 10)})`], ["Total (JMD)", <Money key="b" value={inv.totalBase} />], ["PO", inv.purchaseOrder ? <Link key="p" className="text-primary hover:underline" href={`/purchase-orders/${inv.purchaseOrder.id}`}>{inv.purchaseOrder.poNumber}</Link> : "—"], ["Project", inv.project ? <Link key="pr" className="text-primary hover:underline" href={`/projects/${inv.project.id}`}>{inv.project.number}</Link> : "—"], ["External ref", inv.externalId ?? "—"], ["Related", inv.relatedInvoice ? <Link key="r" className="text-primary hover:underline" href={`/invoices/${inv.relatedInvoice.id}`}>{inv.relatedInvoice.number}</Link> : inv.relatedInvoices.map((r) => r.number).join(", ") || "—"]]} />
            {inv.voidReason && <p className="mt-3 text-xs text-red-600">Void reason: {inv.voidReason}</p>}
          </CardBody></Card>
          <Card><CardHeader title="Payments" />
            <CardBody className="p-0"><table className="w-full text-sm"><tbody>{inv.paymentAllocations.map((a) => <tr key={a.id} className="border-b last:border-0"><td className="px-3 py-2">{can(ctx, "payments.read") ? <Link className="text-primary hover:underline" href={`/payments/${a.payment.id}`}>{a.payment.reference}</Link> : a.payment.reference}</td><td className="px-3 py-2"><StatusBadge status={a.payment.status} /></td><td className="px-3 py-2 text-right"><Money value={a.amount} currency={inv.currency} /></td></tr>)}
              {inv.paymentAllocations.length === 0 && <tr><td className="px-3 py-3 text-muted-foreground">No payments recorded.</td></tr>}</tbody></table>
              {open && can(ctx, "payments.write") && <div className="border-t p-3"><Link className="text-sm text-primary hover:underline" href={`/payments/new?customerId=${inv.customerId}&invoiceId=${inv.id}`}>Record payment →</Link></div>}
            </CardBody></Card>
        </div>
      </div>
    </>
  );
}
