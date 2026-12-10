import { z } from "zod";
import { route } from "@/server/api";
import { voidInvoice } from "@/server/services/invoices";
export const POST = route(async ({ ctx, params, body }) => voidInvoice(ctx, params.id, body.reason), { body: z.object({ reason: z.string().min(10, "Give a reason of at least 10 characters") }) });
