import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";
import { Prisma } from "@prisma/client";
import { AppError } from "./errors";
import { requireCtx } from "./auth/session";
import type { Ctx } from "./auth/context";

/** Convert Decimal/Date/BigInt values to JSON-safe primitives. */
export function serialize<T>(v: T): unknown {
  return JSON.parse(
    JSON.stringify(v, (_k, val) => {
      if (typeof val === "bigint") return val.toString();
      return val;
    }),
  );
}

export function errorResponse(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "VALIDATION", message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), details: err.issues } },
      { status: 400 },
    );
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return NextResponse.json({ error: { code: "CONFLICT", message: `A record with the same ${(err.meta?.target as string[] | undefined)?.join(", ") ?? "key"} already exists` } }, { status: 409 });
    }
    if (err.code === "P2025") return NextResponse.json({ error: { code: "NOT_FOUND", message: "Record not found" } }, { status: 404 });
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("FINALIZED_INVOICE_IMMUTABLE")) {
    return NextResponse.json({ error: { code: "FINALIZED", message: "Finalized invoices cannot be modified" } }, { status: 409 });
  }
  console.error("[api] unhandled error", err);
  return NextResponse.json({ error: { code: "INTERNAL", message: "An unexpected error occurred" } }, { status: 500 });
}

type RouteParams = { params: Promise<Record<string, string>> };

/**
 * Wraps an authenticated route: resolves the session (incl. MFA), validates the
 * body with zod, enforces same-origin for mutations (CSRF defence) and maps errors.
 * Authorisation is enforced inside services via assertCan().
 */
export function route<B = undefined>(
  handler: (args: { ctx: Ctx; req: NextRequest; body: B; params: Record<string, string> }) => Promise<unknown>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  opts: { body?: ZodType<B, ZodTypeDef, any>; allowMfaEnrollment?: boolean } = {},
) {
  return async (req: NextRequest, { params }: RouteParams) => {
    try {
      assertSameOrigin(req);
      const ctx = await requireCtx({ allowMfaEnrollment: opts.allowMfaEnrollment });
      let body = undefined as B;
      if (opts.body) {
        const json = await req.json().catch(() => {
          throw new AppError("BAD_REQUEST", "Invalid JSON body");
        });
        body = opts.body.parse(json);
      }
      const result = await handler({ ctx, req, body, params: await params });
      if (result instanceof Response) return result;
      return NextResponse.json(serialize({ data: result }));
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function assertSameOrigin(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients (no ambient cookies are sent cross-site with SameSite=Lax)
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw new AppError("FORBIDDEN", "Cross-origin request rejected");
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("FORBIDDEN", "Invalid origin");
  }
}
