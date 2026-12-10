import type { FieldDef } from "@/components/forms";
import { PARISHES } from "@/lib/constants";
export function rateCardFields(o: { customers: Array<[string, string]>; services: Array<[string, string]> }): FieldDef[] {
  return [
    { name: "name", label: "Name", required: true, span: 2 },
    { name: "rateType", label: "Rate type", type: "select", required: true, options: [["CUSTOMER_BILLING", "Customer billing rate"], ["CONTRACTOR_PAYMENT", "Contractor / tester payment rate"]] },
    { name: "serviceTypeId", label: "Service", type: "select", required: true, options: o.services },
    { name: "customerId", label: "Customer (blank = default for all)", type: "select", options: o.customers },
    { name: "parish", label: "Parish (blank = all)", type: "select", options: PARISHES.map(([k, v]) => [k, v]) },
    { name: "unit", label: "Unit", type: "select", required: true, options: [["PER_SITE", "Per site"], ["PER_SECTOR", "Per sector"], ["PER_DAY", "Daily"], ["PER_WEEK", "Weekly"], ["PER_MONTH", "Monthly"], ["PER_CLUSTER", "Per cluster"], ["FIXED", "Fixed project amount"]] },
    { name: "minBands", label: "Min bands", type: "number" }, { name: "maxBands", label: "Max bands", type: "number" },
    { name: "minSectors", label: "Min sectors", type: "number" }, { name: "maxSectors", label: "Max sectors", type: "number" },
    { name: "minSites", label: "Min sites", type: "number" }, { name: "maxSites", label: "Max sites", type: "number" },
    { name: "amount", label: "Rate", type: "money", required: true }, { name: "currency", label: "Currency", type: "select", required: true, options: [["JMD", "JMD"], ["USD", "USD"], ["EUR", "EUR"]], defaultValue: "JMD" },
    { name: "effectiveFrom", label: "Effective from", type: "date", required: true, defaultValue: new Date().toISOString().slice(0, 10) },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
}
