import { z } from "zod";
import { route } from "@/server/api";
import { listNotifications, markRead } from "@/server/services/notifications";

export const GET = route(async ({ ctx }) => listNotifications(ctx.userId));
export const POST = route(async ({ ctx, body }) => { await markRead(ctx.userId, body.id ?? undefined); return { ok: true }; }, { body: z.object({ id: z.string().optional().nullable() }) });
