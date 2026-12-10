import { route } from "@/server/api";
import { taskSchema } from "@/server/validation";
import { addTask } from "@/server/services/projects";

export const POST = route(async ({ ctx, params, body }) => addTask(ctx, params.id, body), { body: taskSchema });
