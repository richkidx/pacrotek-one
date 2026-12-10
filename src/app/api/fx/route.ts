import { z } from "zod";
import { route } from "@/server/api";
import { listRates, upsertRate } from "@/server/services/fx";

export const GET = route(async () => listRates());
export const POST = route(async ({ ctx, body }) => upsertRate(ctx, body), { body: z.object({ fromCurrency: z.enum(["USD", "EUR"]), rate: z.string().regex(/^\d+(\.\d{1,6})?$/), effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), source: z.string().optional() }) });
