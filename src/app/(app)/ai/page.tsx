import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "AI assistant" };
export default async function Page() {
  await pageCtx("dashboard.view");
  return <PhasePlaceholder title="AI assistant" phase={5} summary="A provider-independent assistant (Claude, OpenAI or a local model) that answers questions over PACROTEK ONE data within the user's permissions." planned={["Questions such as “which completed jobs are not invoiced?” answered from permitted data only", "PO and email extraction that always requires human review before creating or changing financial records", "All AI actions logged (ai_action_logs)", "Prompt-injection protections for emails and attachments"]} today={<>No AI provider is configured and no AI calls are made.</>} />;
}
