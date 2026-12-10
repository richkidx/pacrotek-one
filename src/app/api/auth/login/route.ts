import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { verifyPassword, hashPassword } from "@/server/auth/password";

let dummyHash: Promise<string> | null = null;
import { createSession, setSessionCookie } from "@/server/auth/session";
import { rateLimit } from "@/server/auth/rate-limit";
import { errorResponse, assertSameOrigin } from "@/server/api";
import { AppError } from "@/server/errors";

const schema = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });
const MAX_FAILS = 5, LOCK_MIN = 15;

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const { email, password } = schema.parse(await req.json());
    const e = email.toLowerCase();
    if (!rateLimit(`login-ip:${ip}`, 30, 15 * 60_000).ok || !rateLimit(`login-email:${e}`, 10, 15 * 60_000).ok) {
      throw new AppError("RATE_LIMITED", "Too many sign-in attempts. Try again in a few minutes.");
    }
    const user = await prisma.user.findUnique({ where: { email: e } });
    const generic = new AppError("UNAUTHENTICATED", "Invalid email or password");
    if (!user || !user.isActive) {
      await verifyPassword(password, await (dummyHash ??= hashPassword("timing-equaliser"))); // equalise timing
      throw generic;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new AppError("RATE_LIMITED", "Account temporarily locked after repeated failed sign-ins. Try again later or reset your password.");
    if (!(await verifyPassword(password, user.passwordHash))) {
      const fails = user.failedLogins + 1;
      await prisma.user.update({ where: { id: user.id }, data: { failedLogins: fails, lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 60_000) : null } });
      await prisma.auditLog.create({ data: { userId: user.id, action: "auth.login_failed", entityType: "user", entityId: user.id, ip } });
      throw generic;
    }
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const { token, expiresAt } = await createSession(user.id, !user.mfaEnabled, { ip, userAgent: req.headers.get("user-agent") });
    await setSessionCookie(token, expiresAt);
    await prisma.auditLog.create({ data: { userId: user.id, action: "auth.login", entityType: "user", entityId: user.id, ip } });
    return NextResponse.json({ data: { mfaRequired: user.mfaEnabled } });
  } catch (e) {
    return errorResponse(e);
  }
}
