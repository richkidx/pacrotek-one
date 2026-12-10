export const APP_NAME = "PACROTEK ONE";
export const TAGLINE = "One Platform. Total Business Control.";

export const PARISHES = [
  ["KINGSTON", "Kingston"], ["ST_ANDREW", "St. Andrew"], ["ST_THOMAS", "St. Thomas"], ["PORTLAND", "Portland"],
  ["ST_MARY", "St. Mary"], ["ST_ANN", "St. Ann"], ["TRELAWNY", "Trelawny"], ["ST_JAMES", "St. James"],
  ["HANOVER", "Hanover"], ["WESTMORELAND", "Westmoreland"], ["ST_ELIZABETH", "St. Elizabeth"],
  ["MANCHESTER", "Manchester"], ["CLARENDON", "Clarendon"], ["ST_CATHERINE", "St. Catherine"],
] as const;
export const PARISH_LABEL: Record<string, string> = Object.fromEntries(PARISHES);

export const EXPENSE_CATEGORIES = [
  "FUEL", "ACCOMMODATION", "MEALS", "PER_DIEM", "TRANSPORTATION", "VEHICLE_MAINTENANCE", "EQUIPMENT", "TOOLS",
  "MATERIALS", "CONTRACTOR_PAYMENTS", "EMPLOYEE_WAGES", "OFFICE_EXPENSES", "INSURANCE", "BANK_CHARGES", "OTHER",
] as const;

/** Categories treated as overhead (not direct project cost) when not linked to a project. */
export const OVERHEAD_CATEGORIES = ["OFFICE_EXPENSES", "INSURANCE", "BANK_CHARGES"];

export type Tone = "green" | "orange" | "red" | "blue" | "gray" | "purple";

/** Colour language from the brief: green = done/paid, orange = pending, red = overdue/critical. */
export const STATUS_TONE: Record<string, Tone> = {
  // generic
  ACTIVE: "blue", INACTIVE: "gray", PLANNED: "gray", COMPLETED: "green", CANCELLED: "gray", ON_HOLD: "orange",
  // work order operational
  REQUESTED: "gray", AWAITING_QUOTATION: "orange", AWAITING_APPROVAL: "orange", APPROVED: "blue", SCHEDULED: "blue",
  ASSIGNED: "blue", IN_PROGRESS: "purple", FIELD_WORK_COMPLETED: "green", REPORT_SUBMITTED: "green", QA_REVIEW: "orange",
  CLOSED: "green",
  // PO
  NOT_REQUIRED: "gray", AWAITING_PO: "orange", PO_ALLOCATED: "green", PO_INSUFFICIENT: "red",
  OPEN: "blue", FULLY_INVOICED: "green", EXPIRED: "red",
  // acceptance
  NOT_STARTED: "gray", PENDING: "orange", ACCEPTED: "green", REJECTED: "red",
  // finance
  NOT_READY: "gray", READY_FOR_INVOICING: "orange", INVOICED: "blue", PARTIALLY_PAID: "orange", PAID: "green",
  DRAFT: "gray", ISSUED: "blue", VOID: "gray", OVERDUE: "red",
  PENDING_VERIFICATION: "orange", VERIFIED: "green",
  SUBMITTED: "orange",
  // severity
  LOW: "gray", MEDIUM: "orange", HIGH: "red", CRITICAL: "red",
  // misc
  DUE_SOON: "orange", OK: "green", VALID: "green", NONE: "gray", AVAILABLE: "green", IN_USE: "blue", MAINTENANCE: "orange", OUT_OF_SERVICE: "red",
  POSSIBLE_DUPLICATE: "red", UNUSUAL: "orange", ABOVE_THRESHOLD: "purple", NOT_PROPOSED: "gray", CONTRACTOR: "purple",
  CUSTOMER_BILLING: "blue", CONTRACTOR_PAYMENT: "purple", FAILED: "red", SUCCEEDED: "green", RUNNING: "blue", DEAD: "red",
};
