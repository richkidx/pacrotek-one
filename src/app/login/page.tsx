import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "@/components/auth-forms";
import { Alert } from "@/components/ui";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  const s = await getSession();
  if (s && !s.mfaPending) redirect("/");
  const demo = process.env.DEMO_MODE === "true";
  return (
    <AuthCard title="Sign in to PACROTEK ONE" subtitle="One Platform. Total Business Control.">
      {demo && <Alert tone="orange" className="mb-4" title="Demonstration environment">Demo users: md@, finance@, ops@, pm@, lead@, tech@, admin@ … @demo.pacrotek.local — password <code>Pacrotek!Demo2026</code></Alert>}
      <LoginForm demo={demo} />
    </AuthCard>
  );
}
