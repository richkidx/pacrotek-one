import { z } from "zod";
import { route } from "@/server/api";
import { getPurchaseOrder, setPoStatus } from "@/server/services/purchase-orders";

export const GET = route(async ({ ctx, params }) => getPurchaseOrder(ctx, params.id));
export const PATCH = route(async ({ ctx, params, body }) => setPoStatus(ctx, params.id, body.status), { body: z.object({ status: z.enum(["OPEN", "CANCELLED", "FULLY_INVOICED"]) }) });
