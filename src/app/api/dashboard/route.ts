import { route } from "@/server/api";
import { executiveDashboard } from "@/server/services/dashboard";
export const GET = route(async ({ ctx, req }) => executiveDashboard(ctx, Object.fromEntries(req.nextUrl.searchParams) as never));
