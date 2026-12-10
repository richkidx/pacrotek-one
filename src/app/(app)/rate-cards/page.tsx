import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listRateCards } from "@/server/services/ratecards";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button, Alert } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";

export const metadata = { title: "Rate cards" };
export default async function Page() {
  const ctx = await pageCtx("ratecards.read");
  const rows = await listRateCards(ctx);
  const pending = rows.filter((r) => r.versions[0]?.verification === "PENDING_VERIFICATION").length;
  const range = (a: number | null, b: number | null) => (a === null && b === null ? "" : `${a ?? "…"}–${b ?? "…"}`);
  return (
    <>
      <PageHeader title="Rate cards" crumbs={[{ label: "Finance", href: "/finance" }, { label: "Rate cards" }]} description="Customer billing and contractor payment rates. Prices are versioned with effective dates; history is never overwritten."
        actions={can(ctx, "ratecards.write") && <Button asChild><Link href="/rate-cards/new">New rate card</Link></Button>} />
      {pending > 0 && <Alert tone="orange" className="mb-4" title={`${pending} rate(s) pending management verification`}>Example rates from the development brief (e.g. 1–4 bands JMD 38,000; cluster USD 9,500) are seeded as unverified and must be confirmed before production use.</Alert>}
      <DataTable exportName="rate-cards" rows={plain(rows.map((r) => ({ ...r, service: r.serviceType.name, customerName: r.customer?.name ?? "All customers", bands: range(r.minBands, r.maxBands), sectors: range(r.minSectors, r.maxSectors), amount: r.versions[0]?.amount, currency: r.versions[0]?.currency, verification: r.versions[0]?.verification, from: r.versions[0]?.effectiveFrom, version: r.versions[0]?.version })))}
        filters={[{ key: "rateType", label: "Type", options: [["CUSTOMER_BILLING", "Customer billing"], ["CONTRACTOR_PAYMENT", "Contractor payment"]] }]}
        columns={[
          { key: "name", label: "Rate card", link: "/rate-cards/{id}" }, { key: "rateType", label: "Type", type: "badge" }, { key: "service", label: "Service" }, { key: "customerName", label: "Customer" },
          { key: "parish", label: "Parish", hideBelow: "lg" }, { key: "bands", label: "Bands", hideBelow: "md" }, { key: "unit", label: "Unit", type: "badge", hideBelow: "md" },
          { key: "amount", label: "Current rate", type: "money" }, { key: "from", label: "Effective", type: "date", hideBelow: "lg" }, { key: "verification", label: "Verification", type: "badge" },
        ]} />
    </>
  );
}
