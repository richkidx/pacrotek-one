import { z } from "zod";
import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { decryptSecret, verifyTotp } from "@/server/auth/mfa";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";

export const POST = route(async ({ ctx, body }) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!user.mfaSecret) throw new AppError("BAD_REQUEST", "Start MFA setup first");
  if (!verifyTotp(body.code, decryptSecret(user.mfaSecret))) throw new AppError("VALIDATION", "Invalid code – check your authenticator app's time");
  await prisma.user.update({ where: { id: ctx.userId }, data: { mfaEnabled: true } });
  await prisma.session.updateMany({ where: { userId: ctx.userId }, data: { mfaVerified: true } });
  await audit(null, ctx, "auth.mfa_enabled", "user", ctx.userId);
  return { ok: true };
}, { body: z.object({ code: z.string().regex(/^\d{6}$/) }), allowMfaEnrollment: true });
