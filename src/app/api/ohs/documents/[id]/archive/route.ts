import { z } from "zod";
import { route } from "@/server/api";
import { setOhsArchived } from "@/server/services/ohs";

export const POST = route(async ({ ctx, params, body }) => {
  const o = await setOhsArchived(ctx, params.id, body.archived, body.reason);
  return { id: o.id, status: o.status };
}, { body: z.object({ archived: z.boolean(), reason: z.string().trim().min(3).max(500) }) });
