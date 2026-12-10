import { route } from "@/server/api";
import { contractSchema } from "@/server/validation";
import { addContract } from "@/server/services/customers";

export const POST = route(async ({ ctx, params, body }) => addContract(ctx, params.id, body), { body: contractSchema });
