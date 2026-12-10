import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getPurchaseOrder } from "@/server/services/purchase-orders";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, Alert } from "@/components/ui";
import { Money, DateText, StatusBadge } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";
import { D } from "@/lib/money";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("po.read");
  const { id } = await params;
  const po = await load(() => getPurchaseOrder(ctx, id));
  const b = po.balances;
  return (
    <>
      <PageHeader title={`PO ${po.poNumber}`} description={<><Link className="text-primary hover:underline" href={`/customers/${po.customerId}`}>{po.customer.name}</Link>{po.project && <> · <Link className="text-primary hover:underline" href={`/projects/${po.project.id}`}>{po.project.number}</Link></>}</>}
        crumbs={[{ label: "Purchase orders", href: "/purchase-orders" }, { label: po.poNumber }]}
        actions={<><StatusBadge status={po.status} />{can(ctx, "po.write") && po.status === "OPEN" && <ActionButton url={`/api/purchase-orders/${po.id}`} method="PATCH" body={{ status: "CANCELLED" }} label="Cancel PO" variant="ghost" confirm="Cancel this purchase order?" />}</>} />
      {b.underfunded && <Alert tone="red" className="mb-4" title="Underfunded">Work-order allocations exceed the PO value.</Alert>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["PO value", po.totalValue], ["Allocated", b.allocated], ["Invoiced", b.invoiced], ["Remaining to invoice", b.remaining], ["Unallocated", b.unallocated]].map(([l, v]) => <Card key={String(l)}><CardBody className="p-3"><p className="field-label">{String(l)}</p><p className="mt-1 font-semibold"><Money value={String(v)} currency={po.currency} /></p></CardBody></Card>)}
      </div>
      <div className="mb-4 h-2 rounded bg-muted"><div className="h-2 rounded bg-emerald-500" style={{ width: `${Math.min(100, b.utilisationPct)}%` }} /></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Line items" description={`Received ${new Date(po.dateReceived).toISOString().slice(0, 10)}${po.expiryDate ? ` · expires ${po.expiryDate.toISOString().slice(0, 10)}` : ""} · rate ${String(po.exchangeRate)} JMD`} /><CardBody className="p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left">#</th><th className="px-3 py-2 text-left">Description</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Unit</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Used</th></tr></thead>
            <tbody>{po.items.map((i) => { const used = i.id ? po.allocations.filter((a) => a.poItemId === i.id).length : 0; return <tr key={i.id} className="border-t"><td className="px-3 py-2">{i.lineNumber}</td><td className="px-3 py-2">{i.description}<div className="text-xs text-muted-foreground">{i.serviceType?.name}</div></td><td className="num px-3 py-2 text-right">{String(i.quantity)}</td><td className="px-3 py-2 text-right"><Money value={i.unitPrice} currency={po.currency} /></td><td className="px-3 py-2 text-right"><Money value={i.lineTotal} currency={po.currency} /></td><td className={`num px-3 py-2 text-right ${used > D(i.quantity).toNumber() ? "text-red-600" : ""}`}>{used}</td></tr>; })}</tbody></table>
        </CardBody></Card>
        <Card><CardHeader title="Allocated work orders" /><CardBody className="p-0">
          <table className="w-full text-sm"><tbody>{po.allocations.map((a) => <tr key={a.id} className="border-b last:border-0"><td className="px-3 py-2"><Link className="text-primary hover:underline" href={`/work-orders/${a.workOrderId}`}>{a.workOrder.number}</Link><div className="text-xs text-muted-foreground">{a.workOrder.site?.siteCode}</div></td><td className="px-3 py-2"><StatusBadge status={a.workOrder.financialStatus} /></td><td className="px-3 py-2 text-right"><Money value={a.amount} currency={po.currency} /></td></tr>)}
            {po.allocations.length === 0 && <tr><td className="px-3 py-4 text-muted-foreground">Nothing allocated yet. Allocate from a work order.</td></tr>}</tbody></table>
        </CardBody></Card>
        <Card className="lg:col-span-2"><CardHeader title="Invoices against this PO" /><CardBody className="p-0">
          <table className="w-full text-sm"><tbody>{po.invoices.map((i) => <tr key={i.id} className="border-b last:border-0"><td className="px-3 py-2"><Link className="text-primary hover:underline" href={`/invoices/${i.id}`}>{i.number}</Link></td><td className="px-3 py-2"><DateText value={i.invoiceDate} /></td><td className="px-3 py-2"><StatusBadge status={i.status} /></td><td className="px-3 py-2 text-right"><Money value={i.subtotal} currency={i.currency} /> <span className="text-xs text-muted-foreground">net</span></td></tr>)}
            {po.invoices.length === 0 && <tr><td className="px-3 py-4 text-muted-foreground">Not yet invoiced.</td></tr>}</tbody></table>
        </CardBody></Card>
      </div>
    </>
  );
}
