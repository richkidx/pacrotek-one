import { route } from "@/server/api";
import { resolveRate } from "@/server/services/ratecards";
import { assertCan } from "@/server/auth/context";
import { dateOnly, isoDateJm } from "@/lib/dates";

export const GET = route(async ({ ctx, req }) => {
  assertCan(ctx, "ratecards.read");
  const p = req.nextUrl.searchParams;
  const num = (k: string) => (p.get(k) ? Number(p.get(k)) : null);
  if (!p.get("serviceTypeId")) return null;
  return resolveRate({
    rateType: (p.get("rateType") as "CUSTOMER_BILLING" | "CONTRACTOR_PAYMENT") ?? "CUSTOMER_BILLING", serviceTypeId: p.get("serviceTypeId")!,
    customerId: p.get("customerId"), contractId: p.get("contractId"), parish: p.get("parish"), bands: num("bands"), sectors: num("sectors"), sites: num("sites"),
    onDate: dateOnly(p.get("date") ?? isoDateJm()),
  });
});
