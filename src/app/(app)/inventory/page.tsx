import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "Inventory" };
export default async function Page() {
  await pageCtx("teams.read", "workorders.assign");
  return <PhasePlaceholder title="Inventory" phase={2} summary="Stock of consumables and materials, issued to work orders so material cost flows into job profitability." planned={["Stock items, locations and reorder levels", "Issues/returns against work orders", "Material cost in profitability"]} today={<>Material purchases are captured as <b>Materials</b> expenses linked to projects or work orders.</>} />;
}
