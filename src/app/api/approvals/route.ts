import { route } from "@/server/api";
import { approvalRequestSchema } from "@/server/validation";
import { listApprovals, requestApproval } from "@/server/services/approvals";
import { assertCan } from "@/server/auth/context";

export const GET = route(async ({ ctx, req }) => listApprovals(ctx, req.nextUrl.searchParams.get("status") ?? undefined));
export const POST = route(async ({ ctx, body }) => {
  assertCan(ctx, "invoices.write", "po.write", "workorders.write");
  return requestApproval(ctx, body);
}, { body: approvalRequestSchema });
