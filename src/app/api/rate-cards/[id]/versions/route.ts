import { route } from "@/server/api";
import { rateVersionSchema } from "@/server/validation";
import { addRateVersion } from "@/server/services/ratecards";

export const POST = route(async ({ ctx, params, body }) => addRateVersion(ctx, params.id, body), { body: rateVersionSchema });
