import { route } from "@/server/api";
import { allocationSchema } from "@/server/validation";
import { allocatePurchaseOrder, removePoAllocation } from "@/server/services/workorders";

export const POST = route(async ({ ctx, params, body }) => allocatePurchaseOrder(ctx, params.id, body), { body: allocationSchema });
export const DELETE = route(async ({ ctx, params, req }) => removePoAllocation(ctx, params.id, req.nextUrl.searchParams.get("purchaseOrderId") ?? ""));
