import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "OHS" };
export default async function Page() {
  await pageCtx("dashboard.view");
  return <PhasePlaceholder title="Occupational health & safety" phase={4} summary="Safety inspections, risk assessments, incidents and corrective actions for field work, especially work at height." planned={["Pre-climb checklists and toolbox talks (mobile)", "Incident reporting with photos and corrective actions", "Risk assessments per site", "Certification enforcement on team assignment"]} today={<>Certification expiry is tracked on employees and flagged on Field Teams; a daily background job notifies HR/OHS of expiring certificates.</>} />;
}
