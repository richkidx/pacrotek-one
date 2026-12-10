import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { hashToken } from "@/server/auth/session";
import { hashPassword, passwordPolicyError } from "@/server/auth/password";
import { errorResponse, assertSameOrigin } from "@/server/api";
import { AppError } from "@/server/errors";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { token, password } = z.object({ token: z.string().min(20), password: z.string().min(1).max(200) }).parse(await req.json());
    const policy = passwordPolicyError(password);
    if (policy) throw new AppError("VALIDATION", policy);
    const t = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!t || t.usedAt || t.expiresAt < new Date()) throw new AppError("VALIDATION", "This reset link is invalid or has expired");
    await prisma.$transaction([
      prisma.user.update({ where: { id: t.userId }, data: { passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null } }),
      prisma.passwordResetToken.update({ where: { id: t.id }, data: { usedAt: new Date() } }),
      prisma.session.deleteMany({ where: { userId: t.userId } }),
      prisma.auditLog.create({ data: { userId: t.userId, action: "auth.password_reset", entityType: "user", entityId: t.userId } }),
    ]);
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    return errorResponse(e);
  }
}
