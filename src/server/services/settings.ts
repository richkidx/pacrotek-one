import { prisma, type Tx } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";

/** Defaults – every value is configurable in Settings; nothing here is a hard-coded business rule. */
export const SETTING_DEFAULTS: Record<string, { value: unknown; description: string }> = {
  "tax.gct.rate": { value: "0.15", description: "Default General Consumption Tax rate applied to taxable invoice lines (verify with tax adviser)" },
  "tax.gct.enabled": { value: true, description: "Apply GCT by default on new invoice lines" },
  "expense.approval_threshold_jmd": { value: "50000", description: "Expenses at or above this JMD amount require management approval" },
  "expense.unusual_multiplier": { value: "3", description: "Flag an expense as unusual when it exceeds N × the 90-day category average" },
  "invoice.default_terms_days": { value: 30, description: "Default payment terms when customer has none" },
  "company.name": { value: "Pacrotek Limited", description: "Legal company name used on documents" },
  "company.address": { value: "Kingston, Jamaica", description: "Company address for documents" },
  "company.trn": { value: "", description: "Company Tax Registration Number" },
  "automation.notify_wo_approved": { value: true, description: "Notify operations manager when a work order is approved" },
  "automation.notify_team_assigned": { value: true, description: "Notify team members when a team is assigned" },
  "automation.notify_ready_for_invoicing": { value: true, description: "Notify finance when billing requirements are satisfied" },
  "automation.overdue_invoice_scan": { value: true, description: "Daily scan notifying finance of overdue invoices" },
  "automation.expense_threshold_notify": { value: true, description: "Notify management when an expense exceeds the threshold" },
  "automation.budget_overrun_alert": { value: true, description: "Alert management when project costs exceed budget" },
};

export async function getSetting<T = unknown>(key: string, tx: Tx = prisma): Promise<T> {
  const row = await tx.systemSetting.findUnique({ where: { key } });
  if (row) return row.value as T;
  return SETTING_DEFAULTS[key]?.value as T;
}

export async function listSettings() {
  const rows = await prisma.systemSetting.findMany({ where: { NOT: { key: { startsWith: "seq." } } } });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return Object.entries(SETTING_DEFAULTS).map(([key, d]) => ({
    key, description: d.description, value: map.has(key) ? map.get(key) : d.value, isDefault: !map.has(key),
  }));
}

export async function updateSetting(ctx: Ctx, key: string, value: unknown) {
  assertCan(ctx, "settings.manage");
  if (!(key in SETTING_DEFAULTS)) throw new Error(`Unknown setting ${key}`);
  const before = await getSetting(key);
  await prisma.systemSetting.upsert({
    where: { key }, create: { key, value: value as never, description: SETTING_DEFAULTS[key].description, updatedById: ctx.userId },
    update: { value: value as never, updatedById: ctx.userId },
  });
  await audit(null, ctx, "setting.update", "system_setting", key, { before, after: value });
}
