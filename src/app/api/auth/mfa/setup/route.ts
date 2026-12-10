import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { encryptSecret, generateMfaSecret, mfaQrDataUrl } from "@/server/auth/mfa";
import { AppError } from "@/server/errors";

/** Starts enrolment: stores a new (not yet active) secret and returns a QR code. */
export const POST = route(async ({ ctx }) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (user.mfaEnabled) throw new AppError("CONFLICT", "MFA is already enabled");
  const secret = generateMfaSecret();
  await prisma.user.update({ where: { id: ctx.userId }, data: { mfaSecret: encryptSecret(secret) } });
  return { qr: await mfaQrDataUrl(user.email, secret), secret };
}, { allowMfaEnrollment: true });
