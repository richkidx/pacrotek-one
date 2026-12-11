import { pageCtx, load } from "@/server/page";
import { can } from "@/server/auth/context";
import { getOhsDocument } from "@/server/services/ohs";
import { ohsFormOptions } from "@/server/lookups";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { OhsDocumentForm } from "@/components/ohs-forms";

export const metadata = { title: "Edit OHS document" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("ohs.write");
  const { id } = await params;
  const [d, options] = await Promise.all([load(() => getOhsDocument(ctx, id)), ohsFormOptions()]);
  const iso = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  return (
    <>
      <PageHeader title={`Edit ${d.number}`} crumbs={[{ label: "OHS", href: "/ohs" }, { label: d.number, href: `/ohs/${d.id}` }, { label: "Edit" }]} description="Change the details. To replace the file, upload a new version from the document page." />
      <Card className="max-w-3xl"><CardBody>
        <OhsDocumentForm id={d.id} options={options} canConfidential={can(ctx, "ohs.confidential")} initial={{
          title: d.title, type: d.type, description: d.description ?? "", tags: d.tags.join(", "), confidential: d.confidential,
          siteId: d.siteId ?? "", projectId: d.projectId ?? "", workOrderId: d.workOrderId ?? "", employeeId: d.employeeId ?? "", ownerId: d.ownerId ?? "",
          effectiveDate: iso(d.effectiveDate), reviewDate: iso(d.reviewDate),
        }} />
      </CardBody></Card>
    </>
  );
}
