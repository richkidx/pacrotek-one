import { z } from "zod";
import { route } from "@/server/api";
import { verifyRateVersion } from "@/server/services/ratecards";

export const POST = route(async ({ ctx, params, body }) => verifyRateVersion(ctx, params.id, body.decision), { body: z.object({ decision: z.enum(["VERIFIED", "REJECTED"]) }) });
