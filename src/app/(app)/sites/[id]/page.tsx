import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getSite } from "@/server/services/sites";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Dialog, DialogTrigger, DialogContent, Button } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { EntityForm } from "@/components/forms";
import { plain } from "@/components/format";
import { siteFields } from "@/components/site-fields";
import { customerOptions } from "@/server/lookups";
import { can } from "@/server/auth/context";
import { PARISH_LABEL } from "@/lib/constants";
import { displayStatus } from "@/server/services/workflow";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("sites.read");
  const { id } = await params;
  const s = await load(() => getSite(ctx, id));
  const write = can(ctx, "sites.write");
  return (
    <>
      <PageHeader title={`${s.siteCode} · ${s.name}`} description={`${PARISH_LABEL[s.parish]} · ${s.customer?.name ?? "No operator"}`} crumbs={[{ label: "Sites", href: "/sites" }, { label: s.siteCode }]}
        actions={<>
          {can(ctx, "workorders.write") && <Button asChild variant="outline"><Link href={`/work-orders/new?siteId=${s.id}${s.customerId ? `&customerId=${s.customerId}` : ""}`}>New work order</Link></Button>}
          {write && <Dialog><DialogTrigger asChild><Button>Edit</Button></DialogTrigger><DialogContent title="Edit site" className="max-w-3xl"><EntityForm action={`/api/sites/${s.id}`} method="PATCH" fields={siteFields(await customerOptions())} initial={plain(s) as never} /></DialogContent></Dialog>}
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader title="Site details" /><CardBody>
          <DescList items={[["Latitude / longitude", s.latitude ? `${s.latitude}, ${s.longitude}` : "—"], ["Address", s.address], ["Site type", s.siteType], ["Tower type", s.towerType], ["Tower height", s.towerHeightM ? `${s.towerHeightM} m` : "—"], ["Site contact", s.siteContact], ["Technology", s.technologies.join(", ")], ["Frequency bands", s.frequencyBands.join(", ")], ["Access requirements", s.accessRequirements], ["Equipment", s.equipmentInfo], ["Safety information", s.safetyInfo], ["Projects", s.projects.map((p) => p.project.number).join(", ") || "—"]]} />
          {s.latitude && <a className="mt-3 inline-block text-xs text-primary hover:underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=15/${s.latitude}/${s.longitude}`}>Open in map ↗</a>}
        </CardBody></Card>
        <Card><CardHeader title="Sectors" description="Azimuth / mechanical / electrical tilt" /><CardBody className="p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-1.5 text-left">Sector</th><th className="px-3 py-1.5 text-right">Azimuth</th><th className="px-3 py-1.5 text-right">M-tilt</th><th className="px-3 py-1.5 text-right">E-tilt</th></tr></thead>
            <tbody>{s.sectors.map((x) => <tr key={x.id} className="border-t"><td className="px-3 py-1.5">S{x.sectorNumber}</td><td className="num px-3 py-1.5 text-right">{String(x.azimuthDeg ?? "—")}°</td><td className="num px-3 py-1.5 text-right">{String(x.mechanicalTilt ?? "—")}°</td><td className="num px-3 py-1.5 text-right">{String(x.electricalTilt ?? "—")}°</td></tr>)}</tbody></table>
        </CardBody></Card>
      </div>
      <h2 className="mb-2 mt-6 text-sm font-semibold">Work order history</h2>
      <DataTable rows={plain(s.workOrders.map((w) => ({ ...w, service: w.serviceType.name, teamName: w.team?.name, d: displayStatus(w) })))} columns={[{ key: "number", label: "WO", link: "/work-orders/{id}" }, { key: "service", label: "Service" }, { key: "teamName", label: "Team" }, { key: "d.key", label: "Status", type: "badge", labelKey: "d.label" }, { key: "actualCompletion", label: "Completed", type: "date" }]} />
      <p className="mt-4 text-xs text-muted-foreground">Site photographs and survey reports: document uploads per site arrive with the Documents module (Phase 2).</p>
    </>
  );
}
