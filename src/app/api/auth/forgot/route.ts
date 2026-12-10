import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { hashToken } from "@/server/auth/session";
import { rateLimit } from "@/server/auth/rate-limit";
import { errorResponse, assertSameOrigin } from "@/server/api";
import { AppError } from "@/server/errors";

/**
 * Account recovery. Always answers the same way (no account enumeration).
 * Outbound email is not configured in Phase 1: the reset link is written to the
 * server log (see docs/SECURITY.md) until SMTP / Microsoft Graph mail is enabled.
 */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    if (!rateLimit(`forgot:${ip}`, 5, 15 * 60_000).ok) throw new AppError("RATE_LIMITED", "Too many requests");
    const { email } = z.object({ email: z.string().email() }).parse(await req.json());
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user?.isActive) {
      const token = crypto.randomBytes(32).toString("base64url");
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60_000) } });
      const url = `${process.env.APP_URL ?? "http://localhost:3000"}/reset-password?token=${token}`;
      console.info(`[auth] Password reset requested for ${user.email}. Delivery: email not configured – link: ${url}`);
      await prisma.auditLog.create({ data: { userId: user.id, action: "auth.reset_requested", entityType: "user", entityId: user.id, ip } });
    }
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    return errorResponse(e);
  }
}
