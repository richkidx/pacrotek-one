import { route } from "@/server/api";
import { approvalDecisionSchema } from "@/server/validation";
import { decideExpense } from "@/server/services/expenses";
export const POST = route(async ({ ctx, params, body }) => decideExpense(ctx, params.id, body.decision, body.comment), { body: approvalDecisionSchema });
