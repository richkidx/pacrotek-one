import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listExpenses } from "@/server/services/expenses";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { titleCase, cn } from "@/lib/utils";

export const metadata = { title: "Expenses" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("expenses.submit");
  const sp = await searchParams;
  const rows = await listExpenses(ctx, sp);
  const views: Array<[string, string]> = [["", "All"], ["status=SUBMITTED", "Awaiting approval"], ["flagged=1", "Flagged"], ["status=APPROVED", "Approved – unpaid"]];
  const cur = sp.status ? `status=${sp.status}` : sp.flagged ? "flagged=1" : "";
  return (
    <>
      <PageHeader title={can(ctx, "expenses.read_all") ? "Expenses" : "My expenses"} crumbs={[{ label: "Expenses" }]} description="Submit, approve and track project and overhead costs. Approved and paid expenses feed profitability."
        actions={<Button asChild><Link href="/expenses/new">Submit expense</Link></Button>} />
      <div className="mb-3 flex flex-wrap gap-2">{views.map(([q, l]) => <Link key={q} href={q ? `/expenses?${q}` : "/expenses"} className={cn("rounded-full border px-3 py-1 text-xs", cur === q ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</Link>)}</div>
      <DataTable exportName="expenses" rows={plain(rows.map((e) => ({ ...e, who: e.submittedBy.name, projectNumber: e.project?.number ?? "Overhead", woNumber: e.workOrder?.number, flag: e.isDuplicateSuspect ? "POSSIBLE_DUPLICATE" : e.isUnusual ? "UNUSUAL" : e.requiresManagementApproval ? "ABOVE_THRESHOLD" : "" })))}
        filters={[{ key: "category", label: "Category", options: EXPENSE_CATEGORIES.map((c) => [c, titleCase(c)]) }, { key: "status", label: "Status", options: [["SUBMITTED", "Submitted"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["PAID", "Paid"]] }]}
        columns={[{ key: "number", label: "Number", link: "/expenses/{id}" }, { key: "expenseDate", label: "Date", type: "date" }, { key: "category", label: "Category", type: "badge" }, { key: "description", label: "Description", hideBelow: "md" },
          { key: "who", label: "Submitted by", hideBelow: "lg" }, { key: "projectNumber", label: "Project", hideBelow: "md" }, { key: "status", label: "Status", type: "badge" }, { key: "flag", label: "Flag", type: "badge", hideBelow: "lg" },
          { key: "amount", label: "Amount", type: "money", currencyKey: "currency" }, { key: "amountBase", label: "JMD", type: "money", hideBelow: "lg" }]} />
    </>
  );
}
