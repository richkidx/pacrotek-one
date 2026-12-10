import { route } from "@/server/api";
import { contactSchema } from "@/server/validation";
import { addContact, deleteContact } from "@/server/services/customers";

export const POST = route(async ({ ctx, params, body }) => addContact(ctx, params.id, body), { body: contactSchema });
export const DELETE = route(async ({ ctx, params, req }) => { await deleteContact(ctx, params.id, req.nextUrl.searchParams.get("contactId") ?? ""); return { ok: true }; });
