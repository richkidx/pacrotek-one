import { route } from "@/server/api";
import { poSchema } from "@/server/validation";
import { createPurchaseOrder, listPurchaseOrders } from "@/server/services/purchase-orders";

export const GET = route(async ({ ctx, req }) => listPurchaseOrders(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => createPurchaseOrder(ctx, body), { body: poSchema });
