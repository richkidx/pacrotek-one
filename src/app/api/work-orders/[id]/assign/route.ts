import { route } from "@/server/api";
import { assignSchema } from "@/server/validation";
import { assignTeam } from "@/server/services/workorders";

export const POST = route(async ({ ctx, params, body }) => assignTeam(ctx, params.id, body), { body: assignSchema });
