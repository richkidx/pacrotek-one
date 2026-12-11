import { route } from "@/server/api";
import { getOhsDocument, updateOhsDocument, ohsMetaSchema, parseTags } from "@/server/services/ohs";
import { z } from "zod";

export const GET = route(async ({ ctx, params }) => getOhsDocument(ctx, params.id));

/** Edit the document's details (not its file – upload a new version for that). */
export const PATCH = route(async ({ ctx, params, body }) => {
  const meta = ohsMetaSchema.parse({ ...body, tags: parseTags(body.tags) });
  const o = await updateOhsDocument(ctx, params.id, meta);
  return { id: o.id };
}, { body: z.record(z.unknown()) });
