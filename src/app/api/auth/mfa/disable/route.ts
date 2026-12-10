import { z } from "zod";
import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { decryptSecret, verifyTotp } from "@/server/auth/mfa";
import { verifyPassword } from "@/server/auth/password";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { mfaRequiredFor } from "@/server/auth/session";

export const POST = route(async ({ ctx, body }) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!user.mfaEnabled || !user.mfaSecret) throw new AppError("BAD_REQUEST", "MFA is not enabled");
  if (mfaRequiredFor(ctx.roles)) throw new AppError("FORBIDDEN", "Your role requires multi-factor authentication; it cannot be turned off");
  if (!(await verifyPassword(body.password, user.passwordHash)) || !verifyTotp(body.code, decryptSecret(user.mfaSecret))) throw new AppError("UNAUTHENTICATED", "Password or code is incorrect");
  await prisma.user.update({ where: { id: ctx.userId }, data: { mfaEnabled: false, mfaSecret: null } });
  await audit(null, ctx, "auth.mfa_disabled", "user", ctx.userId);
  return { ok: true };
}, { body: z.object({ password: z.string().min(1), code: z.string().regex(/^\d{6}$/) }) });
