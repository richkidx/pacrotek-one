import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getPayment } from "@/server/services/payments";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Alert } from "@/components/ui";
import { Money, DateText, StatusBadge } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("payments.read");
  const { id } = await params;
  const p = await load(() => getPayment(ctx, id));
  const pending = p.status === "PENDING_VERIFICATION";
  const own = p.createdById === ctx.userId;
  return (
    <>
      <PageHeader title={`Payment ${p.reference}`} description={<Link className="text-primary hover:underline" href={`/customers/${p.customerId}`}>{p.customer.name}</Link>} crumbs={[{ label: "Payments", href: "/payments" }, { label: p.reference }]}
        actions={<><StatusBadge status={p.status} />{pending && can(ctx, "payments.verify") && !own && <><ActionButton url={`/api/payments/${p.id}/verify`} body={{ decision: "VERIFIED" }} label="Verify against bank" variant="success" confirm="Confirm the funds have been received in the bank account?" /><ActionButton url={`/api/payments/${p.id}/verify`} body={{ decision: "REJECTED" }} label="Reject" variant="ghost" reasonPrompt="Why is this payment being rejected?" /></>}</>} />
      {pending && own && <Alert tone="orange" className="mb-4">You recorded this payment, so a different authorised user must verify it.</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardBody><DescList cols={2} items={[["Amount", <Money key="a" value={p.amount} currency={p.currency} />], ["JMD equivalent", <Money key="b" value={p.amountBase} />], ["Rate", `${String(p.exchangeRate)} (${p.exchangeRateDate.toISOString().slice(0, 10)})`], ["Date", <DateText key="d" value={p.paymentDate} />], ["Method", p.method], ["Bank account", p.bankAccount], ["Verified", p.verifiedAt ? <DateText key="v" value={p.verifiedAt} time /> : "—"], ["Notes", p.notes]]} /></CardBody></Card>
        <Card><CardHeader title="Applied to" /><CardBody className="p-0"><table className="w-full text-sm"><tbody>{p.allocations.map((a) => <tr key={a.id} className="border-b last:border-0"><td className="px-3 py-2"><Link className="text-primary hover:underline" href={`/invoices/${a.invoice.id}`}>{a.invoice.number}</Link></td><td className="px-3 py-2"><StatusBadge status={a.invoice.status} /></td><td className="px-3 py-2 text-right"><Money value={a.amount} currency={p.currency} /></td></tr>)}
          {p.allocations.length === 0 && <tr><td className="px-3 py-3 text-muted-foreground">Unapplied (on account).</td></tr>}</tbody></table></CardBody></Card>
      </div>
    </>
  );
}
