import { z } from "zod";
import { PARISHES, EXPENSE_CATEGORIES } from "@/lib/constants";

const money = z.union([z.string(), z.number()]).transform(String).refine((v) => /^-?\d+(\.\d{1,2})?$/.test(v), "Must be an amount with up to 2 decimals");
const posMoney = money.refine((v) => Number(v) > 0, "Must be greater than zero");
const qty = z.union([z.string(), z.number()]).transform(String).refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0, "Invalid quantity");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const optStr = z.string().trim().max(5000).optional().nullable().transform((v) => (v ? v : null));
const optId = z.string().optional().nullable().transform((v) => (v ? v : null));
export const currency = z.enum(["JMD", "USD", "EUR"]);
export const parish = z.enum(PARISHES.map((p) => p[0]) as [string, ...string[]]);

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(200),
  billingAddress: optStr, taxRegistration: optStr,
  country: z.string().trim().default("Jamaica"),
  preferredCurrency: currency.default("JMD"),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
  email: z.string().email().optional().nullable().or(z.literal("")).transform((v) => v || null),
  phone: optStr, requirements: optStr, internalNotes: optStr,
});

export const contactSchema = z.object({
  name: z.string().trim().min(2), title: optStr,
  email: z.string().email().optional().nullable().or(z.literal("")).transform((v) => v || null),
  phone: optStr, isPrimary: z.boolean().default(false),
});

export const contractSchema = z.object({
  reference: z.string().trim().min(1), title: z.string().trim().min(2),
  startDate: isoDate, endDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  value: money.optional().nullable().or(z.literal("")).transform((v) => v || null),
  currency: currency.default("JMD"), renewalNoticeDays: z.coerce.number().int().min(0).default(60), notes: optStr,
});

export const projectSchema = z.object({
  name: z.string().trim().min(2).max(200), customerId: z.string().min(1), contractId: optId,
  contractReference: optStr, projectManagerId: optId, serviceTypeId: optId,
  status: z.enum(["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"]).default("PLANNED"),
  startDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  expectedEndDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  contractValue: money.optional().nullable().or(z.literal("")).transform((v) => v || null),
  currency: currency.default("JMD"),
  estimatedBudget: money.optional().nullable().or(z.literal("")).transform((v) => v || null),
  progressPercent: z.coerce.number().int().min(0).max(100).default(0),
  acceptanceStatus: z.enum(["NOT_STARTED", "PENDING", "ACCEPTED", "REJECTED"]).default("NOT_STARTED"),
  risks: optStr, description: optStr,
});

export const taskSchema = z.object({
  title: z.string().trim().min(2), isMilestone: z.boolean().default(false),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]).default("TODO"),
  startDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  dueDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  dependsOnId: optId,
});

export const siteSchema = z.object({
  siteCode: z.string().trim().min(2).max(50), name: z.string().trim().min(2), customerId: optId, parish,
  latitude: z.coerce.number().min(17.5).max(18.7).optional().nullable(),
  longitude: z.coerce.number().min(-78.5).max(-76.1).optional().nullable(),
  address: optStr, siteType: optStr, towerType: optStr,
  towerHeightM: z.coerce.number().min(0).max(300).optional().nullable(),
  accessRequirements: optStr, siteContact: optStr,
  technologies: z.array(z.string()).default([]), frequencyBands: z.array(z.string()).default([]),
  equipmentInfo: optStr, safetyInfo: optStr,
});

export const workOrderSchema = z.object({
  customerId: z.string().min(1), projectId: optId, siteId: optId, serviceTypeId: z.string().min(1),
  scope: z.string().trim().min(3), parish: parish.optional().nullable(),
  bands: z.coerce.number().int().min(0).max(32).optional().nullable(),
  sectors: z.coerce.number().int().min(0).max(24).optional().nullable(),
  poRequired: z.boolean().default(true),
  scheduledDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  scheduledEndDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  agreedRate: money.optional().nullable().or(z.literal("")).transform((v) => v || null),
  currency: currency.default("JMD"),
  rateCardVersionId: optId,
  contractorRate: money.optional().nullable().or(z.literal("")).transform((v) => v || null),
  contractorRateCurrency: currency.optional().nullable(),
  estimatedCost: money.optional().nullable().or(z.literal("")).transform((v) => v || null),
  equipmentNotes: optStr, fieldNotes: optStr,
});
export const workOrderUpdateSchema = workOrderSchema.partial();

export const transitionSchema = z.object({
  track: z.enum(["OPERATIONAL", "ACCEPTANCE"]),
  toStatus: z.string().min(2),
  reason: optStr,
  override: z.boolean().default(false),
  evidence: optStr,
});

export const assignSchema = z.object({
  teamId: z.string().min(1), vehicleId: optId, startDate: isoDate, endDate: isoDate,
  force: z.boolean().default(false), reason: optStr,
});

export const poSchema = z.object({
  poNumber: z.string().trim().min(1).max(60), customerId: z.string().min(1), projectId: optId,
  dateReceived: isoDate, expiryDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  currency, notes: optStr,
  items: z.array(z.object({ description: z.string().trim().min(2), serviceTypeId: optId, quantity: qty, unitPrice: money })).min(1),
});

export const allocationSchema = z.object({
  purchaseOrderId: z.string().min(1), poItemId: optId,
  amount: posMoney.optional(), exceptionApprovalId: optId,
});

export const rateCardSchema = z.object({
  name: z.string().trim().min(2), rateType: z.enum(["CUSTOMER_BILLING", "CONTRACTOR_PAYMENT"]),
  serviceTypeId: z.string().min(1), customerId: optId, contractId: optId, parish: parish.optional().nullable(),
  unit: z.enum(["PER_SITE", "PER_SECTOR", "PER_DAY", "PER_WEEK", "PER_MONTH", "PER_CLUSTER", "FIXED"]),
  minBands: z.coerce.number().int().optional().nullable(), maxBands: z.coerce.number().int().optional().nullable(),
  minSectors: z.coerce.number().int().optional().nullable(), maxSectors: z.coerce.number().int().optional().nullable(),
  minSites: z.coerce.number().int().optional().nullable(), maxSites: z.coerce.number().int().optional().nullable(),
  notes: optStr,
  amount: money, currency, effectiveFrom: isoDate,
});

export const rateVersionSchema = z.object({
  amount: money, currency, effectiveFrom: isoDate, changeReason: z.string().trim().min(3),
});

export const invoiceSchema = z.object({
  customerId: z.string().min(1), projectId: optId, purchaseOrderId: optId,
  type: z.enum(["INVOICE", "CREDIT_NOTE", "DEBIT_NOTE", "RATE_CORRECTION"]).default("INVOICE"),
  relatedInvoiceId: optId,
  invoiceDate: isoDate, dueDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  currency, notes: optStr, externalId: optStr,
  lines: z.array(z.object({
    workOrderId: optId, description: z.string().trim().min(2), quantity: qty, unitPrice: money,
    taxRate: z.union([z.string(), z.number()]).transform(String).refine((v) => Number(v) >= 0 && Number(v) < 1, "Tax rate as a fraction, e.g. 0.15").optional(),
  })).min(1),
  exceptionApprovalIds: z.record(z.string()).optional(),
  poExceptionApprovalId: optId,
});

export const paymentSchema = z.object({
  customerId: z.string().min(1), reference: z.string().trim().min(2), paymentDate: isoDate,
  amount: posMoney, currency, method: z.enum(["BANK_TRANSFER", "CHEQUE", "CASH", "CARD", "WIRE", "OTHER"]).default("BANK_TRANSFER"),
  bankAccount: optStr, notes: optStr,
  allocations: z.array(z.object({ invoiceId: z.string().min(1), amount: posMoney })).default([]),
});

export const expenseSchema = z.object({
  expenseDate: isoDate, category: z.enum(EXPENSE_CATEGORIES), description: z.string().trim().min(3),
  amount: posMoney, currency, paymentMethod: optStr, vendor: optStr,
  employeeId: optId, projectId: optId, workOrderId: optId, vehicleId: optId, receiptDocumentId: optId,
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]), comment: optStr,
});

export const approvalRequestSchema = z.object({
  type: z.enum(["WORK_ORDER_STATUS_OVERRIDE", "DUPLICATE_BILLING_EXCEPTION", "PO_OVER_ALLOCATION_EXCEPTION", "RATE_ADJUSTMENT", "INVOICE_VOID"]),
  entityType: z.string().min(2), entityId: z.string().min(1), reason: z.string().trim().min(10, "Give a reason of at least 10 characters"),
  payload: z.record(z.unknown()).optional(),
});
