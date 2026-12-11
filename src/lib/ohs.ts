/** OHS document library constants (shared by server and client). */
export const OHS_TYPES = [
  ["POLICY", "Policy", "POL"],
  ["PROCEDURE", "Procedure / SOP", "PRO"],
  ["RISK_ASSESSMENT", "Risk assessment", "RA"],
  ["METHOD_STATEMENT", "Method statement", "MS"],
  ["PERMIT_TO_WORK", "Permit to work", "PTW"],
  ["INSPECTION", "Inspection / checklist", "INS"],
  ["INCIDENT_REPORT", "Incident report", "INC"],
  ["TOOLBOX_TALK", "Toolbox talk", "TBT"],
  ["TRAINING_RECORD", "Training record", "TRN"],
  ["CERTIFICATE", "Certificate", "CRT"],
  ["SAFETY_DATA_SHEET", "Safety data sheet (SDS)", "SDS"],
  ["EMERGENCY_PLAN", "Emergency / rescue plan", "ERP"],
  ["LEGAL_REGISTER", "Legal & regulatory", "LEG"],
  ["OTHER", "Other", "OTH"],
] as const;
export type OhsType = (typeof OHS_TYPES)[number][0];
export const OHS_TYPE_KEYS = OHS_TYPES.map((t) => t[0]) as [OhsType, ...OhsType[]];
export const ohsTypeLabel = (t: string) => OHS_TYPES.find((x) => x[0] === t)?.[1] ?? t;
export const ohsTypeCode = (t: string) => OHS_TYPES.find((x) => x[0] === t)?.[2] ?? "OTH";
/** Types that default to confidential (personal / medical information). */
export const OHS_CONFIDENTIAL_BY_DEFAULT: string[] = ["INCIDENT_REPORT"];
export const OHS_ACCEPT = ".pdf,.docx,.xlsx,.csv,.jpg,.jpeg,.png,.webp";
/** Days ahead that a review/expiry date counts as "due soon". */
export const OHS_DUE_DAYS = 30;

export type ReviewState = "overdue" | "due" | "ok" | null;
export function reviewState(reviewDate: Date | string | null | undefined, todayIso: string): ReviewState {
  if (!reviewDate) return null;
  const d = (typeof reviewDate === "string" ? reviewDate : reviewDate.toISOString()).slice(0, 10);
  if (d < todayIso) return "overdue";
  const due = new Date(todayIso + "T00:00:00Z"); due.setUTCDate(due.getUTCDate() + OHS_DUE_DAYS);
  return d <= due.toISOString().slice(0, 10) ? "due" : "ok";
}
