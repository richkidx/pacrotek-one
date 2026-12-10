import Link from "next/link";
import { pageCtx } from "@/server/page";
import { REPORTS } from "@/server/services/reports";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { FileBarChart } from "lucide-react";

export const metadata = { title: "Reports" };
export default async function Page() {
  await pageCtx("reports.read");
  return (
    <>
      <PageHeader title="Reports" crumbs={[{ label: "Reports" }]} description="Filter on screen and export to PDF, Excel or CSV. Exports are logged in the audit trail." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Object.entries(REPORTS).map(([k, r]) => (
          <Link key={k} href={`/reports/${k}`}><Card className="h-full transition hover:border-primary"><CardBody className="flex gap-3"><FileBarChart className="mt-0.5 size-5 shrink-0 text-primary" /><div><p className="font-medium">{r.title}</p><p className="mt-1 text-sm text-muted-foreground">{r.description}</p></div></CardBody></Card></Link>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted-foreground">Phase 2–4 reports (technician productivity, drive test, OHS, QA, fleet) are listed in the roadmap in the README.</p>
    </>
  );
}
