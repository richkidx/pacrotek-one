import { describe, it, expect } from "vitest";
import { canTransitionOp, isFieldTransition, acceptanceGuard, closeGuard, derivePoStatus, billingRequirements, deriveFinancialStatus, displayStatus } from "@/server/services/workflow";
import { agingBucket } from "@/server/services/invoices";

const done = { operationalStatus: "QA_REVIEW", acceptanceStatus: "ACCEPTED", poStatus: "PO_ALLOCATED", agreedRate: "38000" } as const;

describe("operational transitions", () => {
  it("allows the normal path and blocks skipping steps", () => {
    expect(canTransitionOp("REQUESTED", "AWAITING_APPROVAL")).toBe(true);
    expect(canTransitionOp("ASSIGNED", "IN_PROGRESS")).toBe(true);
    expect(canTransitionOp("REQUESTED", "FIELD_WORK_COMPLETED")).toBe(false);
    expect(canTransitionOp("IN_PROGRESS", "CLOSED")).toBe(false);
    expect(canTransitionOp("CLOSED", "IN_PROGRESS")).toBe(false);
    expect(canTransitionOp("CANCELLED", "APPROVED")).toBe(false);
  });
  it("limits field users to field transitions", () => {
    expect(isFieldTransition("ASSIGNED", "IN_PROGRESS")).toBe(true);
    expect(isFieldTransition("IN_PROGRESS", "FIELD_WORK_COMPLETED")).toBe(true);
    expect(isFieldTransition("AWAITING_APPROVAL", "APPROVED")).toBe(false);
    expect(isFieldTransition("QA_REVIEW", "CLOSED")).toBe(false);
  });
  it("requires completed work before acceptance, and acceptance before closing", () => {
    expect(acceptanceGuard("IN_PROGRESS", "PENDING")).toMatch(/after field work/);
    expect(acceptanceGuard("FIELD_WORK_COMPLETED", "PENDING")).toBeNull();
    expect(closeGuard("CLOSED", "PENDING")).toMatch(/after customer acceptance/);
    expect(closeGuard("CLOSED", "ACCEPTED")).toBeNull();
  });
});

describe("purchase order track", () => {
  it("derives PO status with exact decimal comparison", () => {
    expect(derivePoStatus(false, null, "100")).toBe("NOT_REQUIRED");
    expect(derivePoStatus(true, null, "100")).toBe("AWAITING_PO");
    expect(derivePoStatus(true, "0", "100")).toBe("AWAITING_PO");
    expect(derivePoStatus(true, "99.99", "100.00")).toBe("PO_INSUFFICIENT");
    expect(derivePoStatus(true, "100.00", "100")).toBe("PO_ALLOCATED");
    expect(derivePoStatus(true, "150", "100")).toBe("PO_ALLOCATED");
  });
});

describe("financial track", () => {
  it("is ready for invoicing only when every requirement is met", () => {
    expect(billingRequirements(done)).toEqual([]);
    expect(deriveFinancialStatus(done, [])).toBe("READY_FOR_INVOICING");
    expect(billingRequirements({ ...done, acceptanceStatus: "PENDING" })).toContain("Customer acceptance not recorded");
    expect(billingRequirements({ ...done, poStatus: "AWAITING_PO" })).toContain("Purchase order not allocated");
    expect(billingRequirements({ ...done, agreedRate: null })).toContain("No agreed rate recorded");
    expect(billingRequirements({ ...done, operationalStatus: "IN_PROGRESS" })).toContain("Field work not completed");
    expect(deriveFinancialStatus({ ...done, poStatus: "PO_INSUFFICIENT" }, [])).toBe("NOT_READY");
  });
  it("ignores draft and void invoices and tracks payment", () => {
    expect(deriveFinancialStatus(done, [{ status: "DRAFT", amountPaid: 0, total: 100 }])).toBe("READY_FOR_INVOICING");
    expect(deriveFinancialStatus(done, [{ status: "VOID", amountPaid: 0, total: 100 }])).toBe("READY_FOR_INVOICING");
    expect(deriveFinancialStatus(done, [{ status: "ISSUED", amountPaid: 0, total: 100 }])).toBe("INVOICED");
    expect(deriveFinancialStatus(done, [{ status: "PARTIALLY_PAID", amountPaid: "40", total: 100 }])).toBe("PARTIALLY_PAID");
    expect(deriveFinancialStatus(done, [{ status: "PAID", amountPaid: 100, total: 100 }])).toBe("PAID");
  });
  it("keeps tracks separate: completed work without PO is not invoiceable but shows its own status", () => {
    const wo = { operationalStatus: "FIELD_WORK_COMPLETED", poStatus: "AWAITING_PO", acceptanceStatus: "NOT_STARTED", financialStatus: "NOT_READY" } as const;
    expect(displayStatus(wo).key).toBe("FIELD_WORK_COMPLETED");
    expect(displayStatus({ ...wo, operationalStatus: "APPROVED" }).key).toBe("AWAITING_PO");
    expect(displayStatus({ ...wo, financialStatus: "PAID" }).key).toBe("PAID");
  });
});

describe("receivables aging", () => {
  const due = new Date("2026-06-30T00:00:00Z");
  const at = (d: string) => agingBucket(due, new Date(`${d}T00:00:00Z`));
  it("buckets by days past due", () => {
    expect(at("2026-06-30")).toBe("CURRENT");
    expect(at("2026-07-01")).toBe("D1_30");
    expect(at("2026-07-30")).toBe("D1_30");
    expect(at("2026-07-31")).toBe("D31_60");
    expect(at("2026-08-29")).toBe("D31_60");
    expect(at("2026-08-30")).toBe("D61_90");
    expect(at("2026-09-28")).toBe("D61_90");
    expect(at("2026-09-29")).toBe("D90_PLUS");
  });
});
