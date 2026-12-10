import { route } from "@/server/api";
import { invoiceSchema } from "@/server/validation";
import { createInvoice, listInvoices } from "@/server/services/invoices";

export const GET = route(async ({ ctx, req }) => listInvoices(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => createInvoice(ctx, body), { body: invoiceSchema });
