import { route } from "@/server/api";
import { rateCardSchema } from "@/server/validation";
import { createRateCard, listRateCards } from "@/server/services/ratecards";

export const GET = route(async ({ ctx, req }) => listRateCards(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => createRateCard(ctx, body), { body: rateCardSchema });
