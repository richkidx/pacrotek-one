import { route } from "@/server/api";
import { rateDiscrepancies } from "@/server/services/invoices";
export const GET = route(async ({ ctx }) => rateDiscrepancies(ctx));
