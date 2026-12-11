import { pageCtx } from "@/server/page";
import { can } from "@/server/auth/context";
import { ohsFormOptions } from "@/server/lookups";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { OhsDocumentForm } from "@/components/ohs-forms";

export const metadata = { title: "Upload OHS document" };
export default async function Page() {
  const ctx = await pageCtx("ohs.write");
  const options = await ohsFormOptions();
  return (
    <>
      <PageHeader title="Upload OHS document" crumbs={[{ label: "OHS", href: "/ohs" }, { label: "Upload" }]} description="The document gets a number (e.g. OHS-PRO-0001). Later revisions are uploaded as new versions; earlier versions are kept." />
      <Card className="max-w-3xl"><CardBody><OhsDocumentForm options={options} canConfidential={can(ctx, "ohs.confidential")} defaultOwnerId={ctx.userId} /></CardBody></Card>
    </>
  );
}
