import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { findAssignmentConflicts } from "@/server/services/workorders";
import { assertCan } from "@/server/auth/context";
import { dateOnly } from "@/lib/dates";

/** Pre-check assignment conflicts before submitting (UI convenience; the server re-checks on assign). */
export const GET = route(async ({ ctx, req }) => {
  assertCan(ctx, "workorders.assign");
  const p = req.nextUrl.searchParams;
  if (!p.get("teamId") || !p.get("start") || !p.get("end")) return [];
  return findAssignmentConflicts(prisma, { teamId: p.get("teamId")!, vehicleId: p.get("vehicleId"), start: dateOnly(p.get("start")!), end: dateOnly(p.get("end")!), excludeWorkOrderId: p.get("workOrderId") ?? undefined });
});
