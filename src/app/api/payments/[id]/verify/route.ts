import { z } from "zod";
import { route } from "@/server/api";
import { verifyPayment } from "@/server/services/payments";
export const POST = route(async ({ ctx, params, body }) => verifyPayment(ctx, params.id, body.decision, body.comment), { body: z.object({ decision: z.enum(["VERIFIED", "REJECTED"]), comment: z.string().optional().nullable() }) });
