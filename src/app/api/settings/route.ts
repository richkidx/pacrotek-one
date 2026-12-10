import { z } from "zod";
import { route } from "@/server/api";
import { listSettings, updateSetting } from "@/server/services/settings";
import { assertCan } from "@/server/auth/context";

export const GET = route(async ({ ctx }) => { assertCan(ctx, "settings.manage"); return listSettings(); });
export const PATCH = route(async ({ ctx, body }) => { await updateSetting(ctx, body.key, body.value); return { ok: true }; }, { body: z.object({ key: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) }) });
