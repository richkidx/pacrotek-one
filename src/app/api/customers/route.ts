import { route } from "@/server/api";
import { customerSchema } from "@/server/validation";
import { createCustomer, listCustomers } from "@/server/services/customers";

export const GET = route(async ({ ctx, req }) => listCustomers(ctx, req.nextUrl.searchParams.get("q") ?? undefined));
export const POST = route(async ({ ctx, body }) => createCustomer(ctx, body), { body: customerSchema });
