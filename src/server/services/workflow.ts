/**
 * Work order workflow — pure functions (no DB) so they can be unit tested.
 * Four independent tracks: operational, purchase order, acceptance, financial.
 */
import type { WorkOrderOpStatus, WorkOrderPoStatus, AcceptanceStatus, WorkOrderFinStatus } from "@prisma/client";
import { D, type DecLike } from "@/lib/money";

export const OP_TRANSITIONS: Record<WorkOrderOpStatus, WorkOrderOpStatus[]> = {
  REQUESTED: ["AWAITING_QUOTATION", "AWAITING_APPROVAL", "APPROVED", "ON_HOLD", "CANCELLED"],
  AWAITING_QUOTATION: ["AWAITING_APPROVAL", "ON_HOLD", "CANCELLED"],
  AWAITING_APPROVAL: ["APPROVED", "ON_HOLD", "CANCELLED"],
  APPROVED: ["SCHEDULED", "ASSIGNED", "ON_HOLD", "CANCELLED"],
  SCHEDULED: ["ASSIGNED", "ON_HOLD", "CANCELLED"],
  ASSIGNED: ["IN_PROGRESS", "SCHEDULED", "ON_HOLD", "CANCELLED"],
  IN_PROGRESS: ["FIELD_WORK_COMPLETED", "ON_HOLD"],
  ON_HOLD: ["APPROVED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS", "CANCELLED"],
  FIELD_WORK_COMPLETED: ["REPORT_SUBMITTED", "IN_PROGRESS"],
  REPORT_SUBMITTED: ["QA_REVIEW", "IN_PROGRESS"],
  QA_REVIEW: ["CLOSED", "IN_PROGRESS", "REPORT_SUBMITTED"],
  CLOSED: [],
  CANCELLED: [],
};

/** Transitions a field user (own team) may perform. Everything else needs workorders.write. */
export const FIELD_TRANSITIONS: Array<[WorkOrderOpStatus, WorkOrderOpStatus]> = [
  ["ASSIGNED", "IN_PROGRESS"], ["IN_PROGRESS", "FIELD_WORK_COMPLETED"], ["FIELD_WORK_COMPLETED", "REPORT_SUBMITTED"],
  ["IN_PROGRESS", "ON_HOLD"], ["ON_HOLD", "IN_PROGRESS"],
];

/** Operational states at which field work is complete (work is "earned"). */
export const WORK_DONE: WorkOrderOpStatus[] = ["FIELD_WORK_COMPLETED", "REPORT_SUBMITTED", "QA_REVIEW", "CLOSED"];
export const PRE_EXECUTION: WorkOrderOpStatus[] = ["REQUESTED", "AWAITING_QUOTATION", "AWAITING_APPROVAL", "APPROVED", "SCHEDULED", "ASSIGNED"];
export const ACTIVE_WORK: WorkOrderOpStatus[] = ["APPROVED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"];

export function canTransitionOp(from: WorkOrderOpStatus, to: WorkOrderOpStatus): boolean {
  return OP_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isFieldTransition(from: WorkOrderOpStatus, to: WorkOrderOpStatus): boolean {
  return FIELD_TRANSITIONS.some(([f, t]) => f === from && t === to);
}

export const ACCEPTANCE_TRANSITIONS: Record<AcceptanceStatus, AcceptanceStatus[]> = {
  NOT_STARTED: ["PENDING"],
  PENDING: ["ACCEPTED", "REJECTED"],
  REJECTED: ["PENDING"],
  ACCEPTED: [],
};

/** Acceptance may start only once field work is complete. */
export function acceptanceGuard(op: WorkOrderOpStatus, to: AcceptanceStatus): string | null {
  if (to === "PENDING" && !WORK_DONE.includes(op)) return "Customer acceptance can only start after field work is completed";
  return null;
}

/** Closing requires customer acceptance. */
export function closeGuard(to: WorkOrderOpStatus, acceptance: AcceptanceStatus): string | null {
  if (to === "CLOSED" && acceptance !== "ACCEPTED") return "A work order can only be closed after customer acceptance";
  return null;
}

/** Exact decimal comparison: an allocation one cent short of the agreed rate is insufficient. */
export function derivePoStatus(poRequired: boolean, allocatedTotal: DecLike | null, agreedRate: DecLike | null): WorkOrderPoStatus {
  if (!poRequired) return "NOT_REQUIRED";
  if (allocatedTotal === null || D(allocatedTotal).lte(0)) return "AWAITING_PO";
  if (agreedRate !== null && D(allocatedTotal).lt(D(agreedRate))) return "PO_INSUFFICIENT";
  return "PO_ALLOCATED";
}

/** Billing requirements: work done, customer accepted, PO satisfied (if required), rate agreed. */
export function billingRequirements(wo: {
  operationalStatus: WorkOrderOpStatus; acceptanceStatus: AcceptanceStatus; poStatus: WorkOrderPoStatus; agreedRate: unknown;
}): string[] {
  const missing: string[] = [];
  if (!WORK_DONE.includes(wo.operationalStatus)) missing.push("Field work not completed");
  if (wo.acceptanceStatus !== "ACCEPTED") missing.push("Customer acceptance not recorded");
  if (wo.poStatus === "AWAITING_PO") missing.push("Purchase order not allocated");
  if (wo.poStatus === "PO_INSUFFICIENT") missing.push("Purchase order allocation is less than the agreed rate");
  if (wo.agreedRate === null || wo.agreedRate === undefined) missing.push("No agreed rate recorded");
  return missing;
}

export function deriveFinancialStatus(
  wo: Parameters<typeof billingRequirements>[0],
  invoiceStates: Array<{ status: string; amountPaid: DecLike; total: DecLike }>,
): WorkOrderFinStatus {
  const live = invoiceStates.filter((i) => i.status !== "VOID" && i.status !== "DRAFT");
  if (live.length > 0) {
    if (live.every((i) => i.status === "PAID")) return "PAID";
    if (live.some((i) => i.status === "PARTIALLY_PAID" || i.status === "PAID" || D(i.amountPaid).gt(0))) return "PARTIALLY_PAID";
    return "INVOICED";
  }
  return billingRequirements(wo).length === 0 ? "READY_FOR_INVOICING" : "NOT_READY";
}

const OP_LABEL: Record<WorkOrderOpStatus, string> = {
  REQUESTED: "Requested", AWAITING_QUOTATION: "Awaiting quotation", AWAITING_APPROVAL: "Awaiting approval", APPROVED: "Approved",
  SCHEDULED: "Scheduled", ASSIGNED: "Assigned", IN_PROGRESS: "In progress", ON_HOLD: "On hold",
  FIELD_WORK_COMPLETED: "Field work completed", REPORT_SUBMITTED: "Report submitted", QA_REVIEW: "QA review",
  CLOSED: "Closed", CANCELLED: "Cancelled",
};

/** Single headline status (the 20 statuses in the brief), derived from the four tracks. */
export function displayStatus(wo: {
  operationalStatus: WorkOrderOpStatus; poStatus: WorkOrderPoStatus; acceptanceStatus: AcceptanceStatus; financialStatus: WorkOrderFinStatus;
}): { label: string; key: string } {
  const op = wo.operationalStatus;
  if (op === "CANCELLED") return { label: "Cancelled", key: "CANCELLED" };
  if (op === "CLOSED") return { label: "Closed", key: "CLOSED" };
  switch (wo.financialStatus) {
    case "PAID": return { label: "Paid", key: "PAID" };
    case "PARTIALLY_PAID": return { label: "Partially paid", key: "PARTIALLY_PAID" };
    case "INVOICED": return { label: "Invoiced", key: "INVOICED" };
    case "READY_FOR_INVOICING": return { label: "Ready for invoicing", key: "READY_FOR_INVOICING" };
  }
  if (wo.acceptanceStatus === "ACCEPTED") return { label: "Accepted", key: "ACCEPTED" };
  if (wo.acceptanceStatus === "PENDING") return { label: "Customer acceptance pending", key: "PENDING" };
  if (wo.poStatus === "AWAITING_PO" && PRE_EXECUTION.includes(op) && op !== "REQUESTED" && op !== "AWAITING_QUOTATION" && op !== "AWAITING_APPROVAL")
    return { label: "Awaiting purchase order", key: "AWAITING_PO" };
  return { label: OP_LABEL[op], key: op };
}

export { OP_LABEL };
