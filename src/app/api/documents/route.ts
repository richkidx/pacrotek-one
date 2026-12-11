import { route } from "@/server/api";
import { storeDocument, signDocumentUrl } from "@/server/storage";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/auth/rate-limit";

/** Upload (multipart: file, entityType?, entityId?, category?). Returns document id and a short-lived URL. */
export const POST = route(async ({ ctx, req }) => {
  if (!rateLimit(`upload:${ctx.userId}`, 60, 60 * 60_000).ok) throw new AppError("RATE_LIMITED", "Upload limit reached – try later");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION", "No file attached");
  // OHS files go through /api/ohs/documents, which enforces the OHS permissions.
  if (form.get("entityType") === "ohs_document") throw new AppError("VALIDATION", "Upload OHS documents from the OHS library");
  const doc = await storeDocument(ctx, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) }, {
    entityType: (form.get("entityType") as string) || undefined, entityId: (form.get("entityId") as string) || undefined, category: (form.get("category") as string) || undefined,
  });
  return { id: doc.id, fileName: doc.fileName, url: signDocumentUrl(doc.id) };
});
