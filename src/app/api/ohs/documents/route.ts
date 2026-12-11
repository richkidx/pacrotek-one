import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/auth/rate-limit";
import { createOhsDocument, searchOhsDocuments, ohsFiltersSchema, ohsMetaSchema, parseTags } from "@/server/services/ohs";

/** Search: ?q=&type=&status=ACTIVE|ARCHIVED|ALL&siteId=&projectId=&review=overdue|due */
export const GET = route(async ({ ctx, req }) => {
  const f = ohsFiltersSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return (await searchOhsDocuments(ctx, f, 100)).rows;
});

/** Upload a new OHS document. Multipart: file + meta (JSON of the document details). */
export const POST = route(async ({ ctx, req }) => {
  if (!rateLimit(`upload:${ctx.userId}`, 60, 60 * 60_000).ok) throw new AppError("RATE_LIMITED", "Upload limit reached – try later");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION", "Choose a file to upload");
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(String(form.get("meta") ?? "{}")); } catch { throw new AppError("BAD_REQUEST", "Invalid document details"); }
  const meta = ohsMetaSchema.parse({ ...raw, tags: parseTags(raw.tags) });
  const doc = await createOhsDocument(ctx, meta, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) });
  return { id: doc.id, number: doc.number };
});
