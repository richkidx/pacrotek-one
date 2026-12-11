import { NextResponse } from "next/server";
import { route } from "@/server/api";
import { openOhsVersion } from "@/server/services/ohs";

/** Opens a version (?v=N, default current) through a short-lived signed link. */
export const GET = route(async ({ ctx, req, params }) => {
  const v = req.nextUrl.searchParams.get("v");
  const url = await openOhsVersion(ctx, params.id, v ? Number(v) || undefined : undefined);
  return NextResponse.redirect(new URL(url, req.url), 303);
});
