import { route } from "@/server/api";
import { transitionSchema } from "@/server/validation";
import { transitionWorkOrder } from "@/server/services/workorders";

export const POST = route(async ({ ctx, params, body }) => transitionWorkOrder(ctx, params.id, body), { body: transitionSchema });
