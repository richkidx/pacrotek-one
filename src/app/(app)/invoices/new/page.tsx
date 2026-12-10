import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { InvoiceForm } from "@/components/invoice-form";
import { customerOptions } from "@/server/lookups";
import { prisma } from "@/server/db";
import { getSetting } from "@/server/services/settings";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await pageCtx("invoices.write");
  const sp = await searchParams;
  const [wos, pos, invs] = await Promise.all([
    prisma.workOrder.findMany({ where: { financialStatus: "READY_FOR_INVOICING", deletedAt: null }, include: { site: { select: { siteCode: true } }, poAllocations: { select: { purchaseOrderId: true }, take: 1 } }, orderBy: { number: "asc" } }),
    prisma.purchaseOrder.findMany({ where: { status: "OPEN" }, select: { id: true, poNumber: true, customerId: true, currency: true }, orderBy: { poNumber: "asc" } }),
    prisma.invoice.findMany({ where: { type: "INVOICE", status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] } }, select: { id: true, number: true, customerId: true, currency: true, total: true }, orderBy: { number: "desc" } }),
  ]);
  const gct = (await getSetting<boolean>("tax.gct.enabled")) ? String(await getSetting<string>("tax.gct.rate")) : "0";
  return (
    <>
      <PageHeader title="New invoice" crumbs={[{ label: "Invoices", href: "/invoices" }, { label: "New" }]} description="Only accepted work orders that have not already been billed can be selected." />
      <Card className="max-w-5xl"><CardBody>
        <InvoiceForm customers={await customerOptions()} taxRate={gct} initial={sp}
          readyWos={wos.map((w) => ({ id: w.id, number: w.number, customerId: w.customerId, projectId: w.projectId, scope: w.scope, site: w.site?.siteCode ?? null, agreedRate: String(w.agreedRate ?? "0"), currency: w.currency, poId: w.poAllocations[0]?.purchaseOrderId ?? null }))}
          pos={pos.map((p) => ({ id: p.id, label: p.poNumber, customerId: p.customerId, currency: p.currency }))}
          invoices={invs.map((i) => ({ id: i.id, label: `${i.number} (${i.currency} ${String(i.total)})`, customerId: i.customerId, currency: i.currency }))} />
      </CardBody></Card>
    </>
  );
}
