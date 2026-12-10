import { route } from "@/server/api";
import { customerSchema } from "@/server/validation";
import { deleteCustomer, getCustomer, updateCustomer } from "@/server/services/customers";

export const GET = route(async ({ ctx, params }) => getCustomer(ctx, params.id));
export const PATCH = route(async ({ ctx, params, body }) => updateCustomer(ctx, params.id, body), { body: customerSchema.partial() });
export const DELETE = route(async ({ ctx, params }) => { await deleteCustomer(ctx, params.id); return { ok: true }; });
