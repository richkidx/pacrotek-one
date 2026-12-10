import { z } from "zod";
import { route } from "@/server/api";
import { createUser, listUsers } from "@/server/services/people";

export const GET = route(async ({ ctx }) => listUsers(ctx));
export const POST = route(async ({ ctx, body }) => createUser(ctx, body), {
  body: z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(10), roleKeys: z.array(z.string()).min(1), customerId: z.string().optional().nullable(), employeeId: z.string().optional().nullable() }),
});
