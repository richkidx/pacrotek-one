import { route } from "@/server/api";
import { siteSchema } from "@/server/validation";
import { getSite, updateSite } from "@/server/services/sites";

export const GET = route(async ({ ctx, params }) => getSite(ctx, params.id));
export const PATCH = route(async ({ ctx, params, body }) => updateSite(ctx, params.id, body), { body: siteSchema.partial() });
