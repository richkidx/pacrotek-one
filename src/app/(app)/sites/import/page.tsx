import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader } from "@/components/ui";
import { SiteImport } from "@/components/site-import";
import { customerOptions, projectOptions } from "@/server/lookups";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await pageCtx("sites.write");
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Bulk site import" crumbs={[{ label: "Sites", href: "/sites" }, { label: "Import" }]} description="Upload an Excel workbook or CSV. Existing site IDs are updated; new ones are created. Invalid rows are reported and skipped." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardBody><SiteImport projects={await projectOptions()} customers={await customerOptions()} defaults={{ projectId: sp.projectId, customerId: sp.customerId }} /></CardBody></Card>
        <Card><CardHeader title="Expected columns" description="First row must be headers (case-insensitive)." /><CardBody className="text-xs">
          <ul className="list-disc space-y-1 pl-4"><li><b>Site ID</b> (required)</li><li><b>Site Name</b> (required)</li><li><b>Parish</b> (required – e.g. “St. Catherine”, “ST_CATHERINE”)</li><li>Latitude, Longitude (Jamaica bounds enforced)</li><li>Address, Site Type, Tower Type, Tower Height</li><li>Technology, Bands (comma/semicolon separated)</li></ul>
          <a href="data:text/csv;charset=utf-8,Site ID,Site Name,Parish,Latitude,Longitude,Site Type,Tower Type,Tower Height,Technology,Bands%0AJM-KGN-900,Example Site,Kingston,17.99,-76.79,Rooftop,Monopole,30,4G LTE;5G NR,B3;n78" download="site-import-template.csv" className="mt-3 inline-block text-primary hover:underline">Download CSV template</a>
        </CardBody></Card>
      </div>
    </>
  );
}
