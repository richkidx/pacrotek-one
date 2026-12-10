import { route } from "@/server/api";
import { approvalDecisionSchema } from "@/server/validation";
import { decideApproval } from "@/server/services/approvals";
export const POST = route(async ({ ctx, params, body }) => decideApproval(ctx, params.id, body.decision, body.comment), { body: approvalDecisionSchema });
