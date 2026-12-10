import { route } from "@/server/api";
import { projectSchema } from "@/server/validation";
import { createProject, listProjects } from "@/server/services/projects";

export const GET = route(async ({ ctx, req }) => listProjects(ctx, Object.fromEntries(req.nextUrl.searchParams)));
export const POST = route(async ({ ctx, body }) => createProject(ctx, body), { body: projectSchema });
