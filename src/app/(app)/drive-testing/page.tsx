import Link from "next/link";
import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "Drive testing" };
export default async function Page() {
  await pageCtx("workorders.read_all", "workorders.read_own");
  return <PhasePlaceholder title="Drive testing" phase={2} summary="Planning and tracking of drive-test campaigns: routes, clusters, testers, vehicles, log files, KPI results and reports."
    planned={["Drive-test plans per cluster/route linked to work orders", "Upload of log files (TEMS/Nemo exports) to private storage with signed links", "Daily/weekly/cluster rate billing via rate cards", "Tester productivity and campaign progress dashboards"]}
    today={<>Drive-test jobs can already be raised as <Link className="text-primary hover:underline" href="/work-orders?q=drive">work orders</Link> using the Drive Testing service types, priced from weekly/daily/cluster rate cards, billed and costed end-to-end.</>} />;
}
