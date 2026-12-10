import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { EntityForm } from "@/components/forms";
import { rateCardFields } from "@/components/ratecard-fields";
import { customerOptions, serviceOptions } from "@/server/lookups";

export default async function Page() {
  await pageCtx("ratecards.write");
  return (
    <>
      <PageHeader title="New rate card" crumbs={[{ label: "Rate cards", href: "/rate-cards" }, { label: "New" }]} description="New rates start as pending verification; a different manager must verify them." />
      <Card className="max-w-4xl"><CardBody><EntityForm action="/api/rate-cards" cols={3} fields={rateCardFields({ customers: await customerOptions(), services: await serviceOptions() })} redirectTo="/rate-cards/{id}" /></CardBody></Card>
    </>
  );
}
