import { route } from "@/server/api";
import { expenseSchema } from "@/server/validation";
import { listExpenses, submitExpense } from "@/server/services/expenses";

export const GET = route(async ({ ctx, req }) => listExpenses(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => submitExpense(ctx, body), { body: expenseSchema });
