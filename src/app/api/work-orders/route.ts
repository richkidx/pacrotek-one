import { route } from "@/server/api";
import { workOrderSchema } from "@/server/validation";
import { createWorkOrder, listWorkOrders } from "@/server/services/workorders";

export const GET = route(async ({ ctx, req }) => listWorkOrders(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => createWorkOrder(ctx, body), { body: workOrderSchema });
