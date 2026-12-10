import { z } from "zod";
import { route } from "@/server/api";
import { proposeRateAdjustment } from "@/server/services/invoices";
export const POST = route(async ({ ctx, params, body }) => proposeRateAdjustment(ctx, params.id, body.workOrderId, body.reason), { body: z.object({ workOrderId: z.string(), reason: z.string().min(10, "Give a reason of at least 10 characters") }) });
