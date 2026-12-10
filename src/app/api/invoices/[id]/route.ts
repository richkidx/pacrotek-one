import { route } from "@/server/api";
import { deleteDraftInvoice, getInvoice } from "@/server/services/invoices";

export const GET = route(async ({ ctx, params }) => getInvoice(ctx, params.id));
export const DELETE = route(async ({ ctx, params }) => { await deleteDraftInvoice(ctx, params.id); return { ok: true }; });
