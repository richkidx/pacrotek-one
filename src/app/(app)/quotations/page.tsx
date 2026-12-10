import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "Quotations" };
export default async function Page() {
  await pageCtx("invoices.read", "projects.write");
  return <PhasePlaceholder title="Quotations" phase={3} summary="Prepare customer quotations from rate cards, track approval and convert accepted quotations into projects and work orders."
    planned={["Quotation builder using verified rate-card prices", "Versioning, PDF output and customer approval tracking", "Convert to project / work orders / expected PO", "Win-rate and pipeline reporting"]}
    today={<>Work orders support the <b>Awaiting quotation</b> status, and the database already contains the quotation tables.</>} />;
}
