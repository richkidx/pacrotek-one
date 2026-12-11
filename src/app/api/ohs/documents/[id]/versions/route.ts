import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/auth/rate-limit";
import { addOhsVersion } from "@/server/services/ohs";

/** Upload a revised file. Multipart: file, notes. */
export const POST = route(async ({ ctx, req, params }) => {
  if (!rateLimit(`upload:${ctx.userId}`, 60, 60 * 60_000).ok) throw new AppError("RATE_LIMITED", "Upload limit reached – try later");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION", "Choose a file to upload");
  return addOhsVersion(ctx, params.id, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) }, (form.get("notes") as string) || null);
});
