import { z } from "zod";
import { route } from "@/server/api";
import { linkSites } from "@/server/services/projects";

export const POST = route(async ({ ctx, params, body }) => { await linkSites(ctx, params.id, body.siteIds); return { ok: true }; }, { body: z.object({ siteIds: z.array(z.string()).min(1) }) });
