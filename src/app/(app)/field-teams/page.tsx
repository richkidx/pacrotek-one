import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listTeams } from "@/server/services/people";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, Badge } from "@/components/ui";
import { DateText, StatusBadge } from "@/components/format";
import { PARISH_LABEL } from "@/lib/constants";
import { todayJm } from "@/lib/dates";

export const metadata = { title: "Field teams" };
export default async function Page() {
  const ctx = await pageCtx("teams.read", "workorders.assign");
  const teams = await listTeams(ctx);
  const today = todayJm();
  return (
    <>
      <PageHeader title="Field teams" crumbs={[{ label: "Field teams" }]} description="Availability, members, certifications and upcoming assignments. Double-booking is blocked when assigning work orders unless a manager overrides with a reason." />
      <div className="grid gap-4 lg:grid-cols-2">
        {teams.map((t) => (
          <Card key={t.id}>
            <CardHeader title={t.name} description={`${t.specialty ?? ""}${t.baseParish ? ` · based in ${PARISH_LABEL[t.baseParish]}` : ""}`} actions={t.busyToday ? <Badge tone="orange">On assignment today</Badge> : <Badge tone="green">Available today</Badge>} />
            <CardBody className="space-y-3 text-sm">
              <div><p className="field-label mb-1">Members</p><ul className="space-y-1">{t.members.map((m) => {
                const expired = m.employee.certifications.filter((c) => c.expiryDate && c.expiryDate < today);
                const soon = m.employee.certifications.filter((c) => c.expiryDate && c.expiryDate >= today && (c.expiryDate.getTime() - today.getTime()) < 30 * 86400_000);
                return <li key={m.employeeId} className="flex flex-wrap items-center gap-2"><span>{m.employee.firstName} {m.employee.lastName}</span>{t.leaderId === m.employeeId && <Badge tone="blue">Leader</Badge>}{m.role && <span className="text-xs text-muted-foreground">{m.role}</span>}
                  {expired.length > 0 && <Badge tone="red">{expired.length} cert expired</Badge>}{soon.length > 0 && <Badge tone="orange">{soon.length} cert expiring</Badge>}</li>;
              })}</ul></div>
              <div><p className="field-label mb-1">Assignments</p>
                {t.assignments.length === 0 ? <p className="text-muted-foreground">None scheduled.</p> : <ul className="space-y-1">{t.assignments.slice(0, 6).map((a) => <li key={a.id} className="flex flex-wrap items-center gap-2"><DateText value={a.startDate} /> → <DateText value={a.endDate} />{a.workOrder && <><Link className="text-primary hover:underline" href={`/work-orders/${a.workOrder.id}`}>{a.workOrder.number}</Link><StatusBadge status={a.workOrder.operationalStatus} /></>}</li>)}</ul>}
              </div>
              {t.pendingReports > 0 && <p className="text-xs text-orange-700 dark:text-orange-400">{t.pendingReports} work order(s) awaiting report submission</p>}
            </CardBody>
          </Card>
        ))}
      </div>
    </>
  );
}
