import { pageCtx } from "@/server/page";
import { listVehicles } from "@/server/services/people";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { plain } from "@/components/format";
import { todayJm, addDays } from "@/lib/dates";

export const metadata = { title: "Fleet" };
export default async function Page() {
  await pageCtx("teams.read", "workorders.assign");
  const rows = await listVehicles();
  const today = todayJm(), soon = addDays(today, 30);
  const due = (d: Date | null) => (!d ? "" : d < today ? "OVERDUE" : d < soon ? "DUE_SOON" : "OK");
  return (
    <>
      <PageHeader title="Fleet" crumbs={[{ label: "Fleet" }]} description="Vehicle register with insurance, fitness, registration and service due dates. Fuel logs and maintenance history are Phase 2; fuel and vehicle costs are captured today through Expenses." />
      <DataTable exportName="fleet" rows={plain(rows.map((v) => ({ ...v, driver: v.assignedDriver ? `${v.assignedDriver.firstName} ${v.assignedDriver.lastName}` : "", vehicle: `${v.make} ${v.model}${v.year ? ` (${v.year})` : ""}`,
        insurance: due(v.insuranceExpiry), fitness: due(v.fitnessExpiry), service: due(v.nextServiceDate) })))}
        columns={[{ key: "registration", label: "Registration" }, { key: "vehicle", label: "Vehicle" }, { key: "status", label: "Status", type: "badge" }, { key: "driver", label: "Driver", hideBelow: "md" }, { key: "currentMileageKm", label: "Km", type: "number", hideBelow: "lg" },
          { key: "insuranceExpiry", label: "Insurance", type: "date", hideBelow: "md" }, { key: "insurance", label: "", type: "badge" }, { key: "fitnessExpiry", label: "Fitness", type: "date", hideBelow: "lg" }, { key: "fitness", label: "", type: "badge", hideBelow: "lg" }, { key: "nextServiceDate", label: "Next service", type: "date", hideBelow: "lg" }, { key: "service", label: "", type: "badge" }]} />
    </>
  );
}
