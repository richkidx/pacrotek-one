import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getSession } from "@/server/auth/session";
import { decryptSecret, verifyTotp } from "@/server/auth/mfa";
import { rateLimit } from "@/server/auth/rate-limit";
import { errorResponse, assertSameOrigin } from "@/server/api";
import { AppError } from "@/server/errors";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }).parse(await req.json());
    const s = await getSession();
    if (!s) throw new AppError("UNAUTHENTICATED", "Session expired – sign in again");
    if (!rateLimit(`mfa:${s.ctx.userId}`, 6, 5 * 60_000).ok) throw new AppError("RATE_LIMITED", "Too many attempts – wait a few minutes");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: s.ctx.userId } });
    if (!user.mfaEnabled || !user.mfaSecret) throw new AppError("BAD_REQUEST", "MFA is not enabled");
    if (!verifyTotp(code, decryptSecret(user.mfaSecret))) throw new AppError("UNAUTHENTICATED", "Invalid code");
    await prisma.session.update({ where: { id: s.sessionId }, data: { mfaVerified: true } });
    await prisma.auditLog.create({ data: { userId: user.id, action: "auth.mfa_verified", entityType: "user", entityId: user.id } });
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    return errorResponse(e);
  }
}
