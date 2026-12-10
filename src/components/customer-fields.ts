import type { FieldDef } from "@/components/forms";
export const customerFields: FieldDef[] = [
  { name: "name", label: "Company name", required: true },
  { name: "taxRegistration", label: "Tax registration (TRN / GCT no.)" },
  { name: "billingAddress", label: "Billing address", type: "textarea" },
  { name: "country", label: "Country", defaultValue: "Jamaica" },
  { name: "preferredCurrency", label: "Preferred currency", type: "select", required: true, options: [["JMD", "JMD"], ["USD", "USD"], ["EUR", "EUR"]], defaultValue: "JMD" },
  { name: "paymentTermsDays", label: "Payment terms (days)", type: "number", defaultValue: 30, min: 0, max: 365 },
  { name: "email", label: "Accounts email", type: "email" },
  { name: "phone", label: "Telephone" },
  { name: "requirements", label: "Customer-specific requirements", type: "textarea" },
  { name: "internalNotes", label: "Internal notes (not shared with customer)", type: "textarea" },
];
