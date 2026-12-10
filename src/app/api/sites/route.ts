import { route } from "@/server/api";
import { siteSchema } from "@/server/validation";
import { createSite, listSites } from "@/server/services/sites";

export const GET = route(async ({ ctx, req }) => listSites(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => createSite(ctx, body), { body: siteSchema });
