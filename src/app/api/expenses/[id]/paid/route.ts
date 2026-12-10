import { route } from "@/server/api";
import { markExpensePaid } from "@/server/services/expenses";
export const POST = route(async ({ ctx, params }) => markExpensePaid(ctx, params.id));
