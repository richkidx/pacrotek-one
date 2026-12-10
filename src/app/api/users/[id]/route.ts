import { z } from "zod";
import { route } from "@/server/api";
import { updateUser } from "@/server/services/people";

export const PATCH = route(async ({ ctx, params, body }) => { await updateUser(ctx, params.id, body); return { ok: true }; }, {
  body: z.object({ isActive: z.boolean().optional(), roleKeys: z.array(z.string()).optional(), resetMfa: z.boolean().optional() }),
});
