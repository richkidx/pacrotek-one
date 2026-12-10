import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { PaymentForm } from "@/components/payment-form";
import { customerOptions } from "@/server/lookups";
import { prisma } from "@/server/db";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await pageCtx("payments.write");
  const inv = await prisma.invoice.findMany({ where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, balance: { gt: 0 } }, select: { id: true, number: true, customerId: true, currency: true, balance: true, dueDate: true }, orderBy: { dueDate: "asc" } });
  return (
    <>
      <PageHeader title="Record payment" crumbs={[{ label: "Payments", href: "/payments" }, { label: "New" }]} />
      <Card className="max-w-4xl"><CardBody><PaymentForm customers={await customerOptions()} initial={await searchParams} invoices={inv.map((i) => ({ ...i, balance: String(i.balance), currency: i.currency, dueDate: i.dueDate.toISOString().slice(0, 10) }))} /></CardBody></Card>
    </>
  );
}
