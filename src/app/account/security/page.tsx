import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, mfaRequiredFor } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { AuthCard } from "@/components/auth-card";
import { MfaSettings } from "@/components/mfa-settings";

export const metadata = { title: "Account security" };
// Deliberately outside the (app) layout so users who must enrol in MFA can reach it.
export default async function Page() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mfaPending) redirect("/login/mfa");
  const u = await prisma.user.findUniqueOrThrow({ where: { id: s.ctx.userId }, select: { email: true, mfaEnabled: true, lastLoginAt: true } });
  return (
    <AuthCard title="Account security" subtitle={u.email}>
      <MfaSettings enabled={u.mfaEnabled} required={mfaRequiredFor(s.ctx.roles)} />
      <div className="mt-6 flex justify-between text-sm">
        {!s.mfaEnrollRequired ? <Link className="text-primary hover:underline" href="/">← Back to dashboard</Link> : <span />}
        <Link className="text-muted-foreground hover:underline" href="/forgot-password">Change password</Link>
      </div>
    </AuthCard>
  );
}
