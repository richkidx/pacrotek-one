import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { EntityForm } from "@/components/forms";
import { Card, CardBody } from "@/components/ui";
import { customerFields } from "@/components/customer-fields";

export default async function Page() {
  await pageCtx("customers.write");
  return (
    <>
      <PageHeader title="New customer" crumbs={[{ label: "Customers", href: "/customers" }, { label: "New" }]} />
      <Card className="max-w-3xl"><CardBody><EntityForm action="/api/customers" fields={customerFields} redirectTo="/customers/{id}" submitLabel="Create customer" /></CardBody></Card>
    </>
  );
}
