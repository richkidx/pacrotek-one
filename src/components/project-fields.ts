import type { FieldDef } from "@/components/forms";
export function projectFields(o: { customers: Array<[string, string]>; managers: Array<[string, string]>; services: Array<[string, string]> }): FieldDef[] {
  return [
    { name: "name", label: "Project name", required: true, span: 2 },
    { name: "customerId", label: "Customer", type: "select", required: true, options: o.customers },
    { name: "contractReference", label: "Contract reference" },
    { name: "projectManagerId", label: "Project manager", type: "select", options: o.managers },
    { name: "serviceTypeId", label: "Service category", type: "select", options: o.services },
    { name: "status", label: "Status", type: "select", required: true, options: [["PLANNED", "Planned"], ["ACTIVE", "Active"], ["ON_HOLD", "On hold"], ["COMPLETED", "Completed"], ["CANCELLED", "Cancelled"]], defaultValue: "PLANNED" },
    { name: "acceptanceStatus", label: "Customer acceptance", type: "select", required: true, options: [["NOT_STARTED", "Not started"], ["PENDING", "Pending"], ["ACCEPTED", "Accepted"], ["REJECTED", "Rejected"]], defaultValue: "NOT_STARTED" },
    { name: "startDate", label: "Start date", type: "date" },
    { name: "expectedEndDate", label: "Expected completion", type: "date" },
    { name: "currency", label: "Currency", type: "select", required: true, options: [["JMD", "JMD"], ["USD", "USD"], ["EUR", "EUR"]], defaultValue: "JMD" },
    { name: "contractValue", label: "Contract value", type: "money" },
    { name: "estimatedBudget", label: "Estimated budget (cost)", type: "money" },
    { name: "progressPercent", label: "Progress %", type: "number", min: 0, max: 100, defaultValue: 0 },
    { name: "description", label: "Description", type: "textarea" },
    { name: "risks", label: "Risks & issues", type: "textarea" },
  ];
}
