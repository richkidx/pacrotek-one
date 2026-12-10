export type ErrorCode =
  | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "VALIDATION" | "CONFLICT"
  | "DUPLICATE_BILLING" | "DUPLICATE_PO" | "PO_OVER_ALLOCATION" | "PO_CURRENCY_MISMATCH"
  | "INVALID_TRANSITION" | "ASSIGNMENT_CONFLICT" | "FINALIZED" | "FX_RATE_MISSING"
  | "RATE_LIMITED" | "SELF_APPROVAL" | "OVERPAYMENT" | "MFA_REQUIRED" | "BAD_REQUEST";

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 400, BAD_REQUEST: 400, CONFLICT: 409,
  DUPLICATE_BILLING: 409, DUPLICATE_PO: 409, PO_OVER_ALLOCATION: 409, PO_CURRENCY_MISMATCH: 400,
  INVALID_TRANSITION: 409, ASSIGNMENT_CONFLICT: 409, FINALIZED: 409, FX_RATE_MISSING: 422,
  RATE_LIMITED: 429, SELF_APPROVAL: 403, OVERPAYMENT: 409, MFA_REQUIRED: 401,
};

export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) {
    super(message);
    this.name = "AppError";
  }
  get status() {
    return STATUS[this.code] ?? 400;
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} not found`);
