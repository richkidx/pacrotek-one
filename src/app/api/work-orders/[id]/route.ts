import { route } from "@/server/api";
import { workOrderUpdateSchema } from "@/server/validation";
import { getWorkOrder, softDeleteWorkOrder, updateWorkOrder } from "@/server/services/workorders";

export const GET = route(async ({ ctx, params }) => getWorkOrder(ctx, params.id));
export const PATCH = route(async ({ ctx, params, body }) => updateWorkOrder(ctx, params.id, body), { body: workOrderUpdateSchema });
export const DELETE = route(async ({ ctx, params }) => { await softDeleteWorkOrder(ctx, params.id); return { ok: true }; });
