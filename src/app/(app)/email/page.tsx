import { pageCtx } from "@/server/page";
import { PhasePlaceholder } from "@/components/phase-placeholder";
export const metadata = { title: "Email center" };
export default async function Page() {
  await pageCtx("invoices.read", "workorders.write");
  return <PhasePlaceholder title="Email center" phase={3} summary="Microsoft Outlook integration (Graph API) to link customer emails, POs and acceptance mails to records." planned={["Read-only mailbox sync with least-privilege Graph permissions", "Link emails/attachments to customers, POs and work orders", "Draft replies that require human approval before sending", "Attachments and email content treated as untrusted input"]} today={<>Not connected. See <b>Settings → Integrations</b> for status; no emails are read or sent.</>} />;
}
