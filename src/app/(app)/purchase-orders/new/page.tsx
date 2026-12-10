import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { PoForm } from "@/components/po-form";
import { customerOptions, serviceOptions } from "@/server/lookups";
import { prisma } from "@/server/db";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await pageCtx("po.write");
  const sp = await searchParams;
  const projects = await prisma.project.findMany({ where: { deletedAt: null }, select: { id: true, number: true, name: true, customerId: true }, orderBy: { number: "desc" } });
  return (
    <>
      <PageHeader title="Record purchase order" crumbs={[{ label: "Purchase orders", href: "/purchase-orders" }, { label: "New" }]} />
      <Card className="max-w-5xl"><CardBody><PoForm customers={await customerOptions()} services={await serviceOptions()} projects={projects.map((p) => ({ id: p.id, label: `${p.number} · ${p.name}`, customerId: p.customerId }))} initial={sp} /></CardBody></Card>
    </>
  );
}
