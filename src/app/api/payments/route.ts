import { route } from "@/server/api";
import { paymentSchema } from "@/server/validation";
import { listPayments, recordPayment } from "@/server/services/payments";

export const GET = route(async ({ ctx, req }) => listPayments(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => recordPayment(ctx, body), { body: paymentSchema });
