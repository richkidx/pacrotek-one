import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "Quality assurance" };
export default async function Page() {
  await pageCtx("workorders.read_all");
  return <PhasePlaceholder title="Quality assurance" phase={4} summary="QA review of field reports, checklists and customer acceptance packs." planned={["QA checklists per service type", "Rework tracking and first-time-right KPIs", "Acceptance report library"]} today={<>Work orders already move through <b>Report submitted → QA review</b> and record customer acceptance with evidence before invoicing.</>} />;
}
