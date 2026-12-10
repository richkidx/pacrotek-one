import { route } from "@/server/api";
import { poExceptions } from "@/server/services/purchase-orders";
export const GET = route(async ({ ctx }) => poExceptions(ctx));
