import { pageCtx } from "@/server/page";
import { listEmployees } from "@/server/services/people";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Alert } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";
import { todayJm } from "@/lib/dates";

export const metadata = { title: "Employees" };
export default async function Page() {
  const ctx = await pageCtx("employees.read");
  const rows = await listEmployees(ctx);
  const conf = can(ctx, "employees.confidential");
  const today = todayJm();
  return (
    <>
      <PageHeader title="Employees & contractors" crumbs={[{ label: "Employees" }]} description="Directory with skills, teams and certification status. Full HR records (attendance, leave, timesheets) are Phase 2." />
      {!conf && <Alert tone="blue" className="mb-4">Compensation and emergency-contact fields are hidden for your role.</Alert>}
      <DataTable exportName="employees" rows={plain(rows.map((e) => ({
        ...e, name: `${e.firstName} ${e.lastName}`, team: e.teamMembers.map((m) => m.team.name).join(", "), skillsList: e.skills.join(", "), type: e.isContractor ? "CONTRACTOR" : e.employmentType,
        certs: e.certifications.some((c) => c.expiryDate && c.expiryDate < today) ? "EXPIRED" : e.certifications.length ? "VALID" : "NONE",
      })))} filters={[{ key: "type", label: "Type", options: [["FULL_TIME", "Full time"], ["PART_TIME", "Part time"], ["CONTRACTOR", "Contractor"], ["TEMPORARY", "Temporary"]] }]}
        columns={[{ key: "employeeNumber", label: "No." }, { key: "name", label: "Name" }, { key: "jobTitle", label: "Title" }, { key: "type", label: "Type", type: "badge", hideBelow: "md" }, { key: "team", label: "Team", hideBelow: "md" },
          { key: "skillsList", label: "Skills", hideBelow: "lg" }, { key: "certs", label: "Certifications", type: "badge" }, { key: "phone", label: "Phone", hideBelow: "lg" },
          ...(conf ? [{ key: "payRate", label: "Pay rate", type: "money" as const, currencyKey: "payCurrency" }] : [])]} />
    </>
  );
}
