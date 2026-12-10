import { z } from "zod";
import { route } from "@/server/api";
import { updateTaskStatus } from "@/server/services/projects";

export const PATCH = route(async ({ ctx, params, body }) => updateTaskStatus(ctx, params.id, params.taskId, body.status), { body: z.object({ status: z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]) }) });
