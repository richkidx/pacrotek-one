import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { EntityForm } from "@/components/forms";
import { Card, CardBody } from "@/components/ui";
import { projectFields } from "@/components/project-fields";
import { customerOptions, managerOptions, serviceOptions } from "@/server/lookups";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await pageCtx("projects.write");
  const sp = await searchParams;
  const [customers, managers, services] = await Promise.all([customerOptions(), managerOptions(), serviceOptions()]);
  return (
    <>
      <PageHeader title="New project" crumbs={[{ label: "Projects", href: "/projects" }, { label: "New" }]} />
      <Card className="max-w-4xl"><CardBody><EntityForm action="/api/projects" fields={projectFields({ customers, managers, services })} initial={{ customerId: sp.customerId }} redirectTo="/projects/{id}" submitLabel="Create project" /></CardBody></Card>
    </>
  );
}
