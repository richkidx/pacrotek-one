import { route } from "@/server/api";
import { projectSchema } from "@/server/validation";
import { getProject, updateProject } from "@/server/services/projects";

export const GET = route(async ({ ctx, params }) => getProject(ctx, params.id));
export const PATCH = route(async ({ ctx, params, body }) => updateProject(ctx, params.id, body), { body: projectSchema.partial() });
