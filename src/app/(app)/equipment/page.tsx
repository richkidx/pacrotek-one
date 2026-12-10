import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "Equipment" };
export default async function Page() {
  await pageCtx("teams.read", "workorders.assign");
  return <PhasePlaceholder title="Equipment" phase={2} summary="Register of test equipment, tools and PPE with calibration, assignments and check-in/out." planned={["Equipment register with serials and calibration due dates", "Assignment to teams/work orders with check-in/out", "Calibration and maintenance alerts"]} today={<>Equipment notes can be recorded on each work order.</>} />;
}
