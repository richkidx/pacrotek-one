import { pageCtx, load } from "@/server/page";
import { getRateCard } from "@/server/services/ratecards";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Dialog, DialogTrigger, DialogContent, Button } from "@/components/ui";
import { Money, DateText, StatusBadge } from "@/components/format";
import { EntityForm, ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";
import { PARISH_LABEL } from "@/lib/constants";
import { titleCase } from "@/lib/utils";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("ratecards.read");
  const { id } = await params;
  const r = await load(() => getRateCard(ctx, id));
  const range = (a: number | null, b: number | null) => (a === null && b === null ? "Any" : `${a ?? "…"} – ${b ?? "…"}`);
  return (
    <>
      <PageHeader title={r.name} description={`${titleCase(r.rateType)} · ${r.serviceType.name}`} crumbs={[{ label: "Rate cards", href: "/rate-cards" }, { label: r.name }]}
        actions={can(ctx, "ratecards.write") && <Dialog><DialogTrigger asChild><Button>New price version</Button></DialogTrigger><DialogContent title="New price version" description="The current version will be end-dated the day before the new effective date.">
          <EntityForm action={`/api/rate-cards/${r.id}/versions`} fields={[{ name: "amount", label: "Rate", type: "money", required: true }, { name: "currency", label: "Currency", type: "select", required: true, options: [["JMD", "JMD"], ["USD", "USD"], ["EUR", "EUR"]], defaultValue: r.versions[0]?.currency }, { name: "effectiveFrom", label: "Effective from", type: "date", required: true }, { name: "changeReason", label: "Reason for change", type: "textarea", required: true }]} />
        </DialogContent></Dialog>} />
      <Card className="mb-4"><CardBody><DescList cols={4} items={[["Customer", r.customer?.name ?? "All customers (default)"], ["Contract", r.contract?.reference], ["Parish", r.parish ? PARISH_LABEL[r.parish] : "All parishes"], ["Unit", titleCase(r.unit)], ["Bands", range(r.minBands, r.maxBands)], ["Sectors", range(r.minSectors, r.maxSectors)], ["Sites", range(r.minSites, r.maxSites)], ["Notes", r.notes]]} /></CardBody></Card>
      <Card><CardHeader title="Version history" description="Effective-dated; the version in force on a work order's date is used." /><CardBody className="p-0">
        <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left">Version</th><th className="px-4 py-2 text-right">Rate</th><th className="px-4 py-2 text-left">Effective</th><th className="px-4 py-2 text-left">Reason</th><th className="px-4 py-2 text-left">Verification</th><th /></tr></thead>
          <tbody>{r.versions.map((v) => (
            <tr key={v.id} className="border-t"><td className="px-4 py-2">v{v.version}</td><td className="px-4 py-2 text-right"><Money value={v.amount} currency={v.currency} /></td><td className="px-4 py-2"><DateText value={v.effectiveFrom} /> → {v.effectiveTo ? <DateText value={v.effectiveTo} /> : "open"}</td><td className="px-4 py-2 text-xs">{v.changeReason}</td><td className="px-4 py-2"><StatusBadge status={v.verification} /></td>
              <td className="px-4 py-2 text-right">{can(ctx, "ratecards.verify") && v.verification === "PENDING_VERIFICATION" && <span className="flex justify-end gap-2"><ActionButton url={`/api/rate-cards/versions/${v.id}/verify`} body={{ decision: "VERIFIED" }} label="Verify" variant="success" confirm="Confirm this rate has been verified against the signed contract/PO?" /><ActionButton url={`/api/rate-cards/versions/${v.id}/verify`} body={{ decision: "REJECTED" }} label="Reject" variant="ghost" confirm="Reject this rate version?" /></span>}</td></tr>
          ))}</tbody></table>
      </CardBody></Card>
    </>
  );
}
