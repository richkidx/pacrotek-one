import { route } from "@/server/api";
import { issueInvoice } from "@/server/services/invoices";
export const POST = route(async ({ ctx, params }) => issueInvoice(ctx, params.id));
