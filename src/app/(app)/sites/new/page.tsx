import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { EntityForm } from "@/components/forms";
import { Card, CardBody } from "@/components/ui";
import { siteFields } from "@/components/site-fields";
import { customerOptions } from "@/server/lookups";

export default async function Page() {
  await pageCtx("sites.write");
  return (
    <>
      <PageHeader title="Register site" crumbs={[{ label: "Sites", href: "/sites" }, { label: "New" }]} />
      <Card className="max-w-4xl"><CardBody><EntityForm action="/api/sites" fields={siteFields(await customerOptions())} redirectTo="/sites/{id}" submitLabel="Register site" /></CardBody></Card>
    </>
  );
}
