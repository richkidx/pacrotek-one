import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { AuthCard } from "@/components/auth-card";
import { MfaForm } from "@/components/auth-forms";

export default async function MfaPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.mfaPending) redirect("/");
  return <AuthCard title="Two-step verification" subtitle="Enter the 6-digit code from your authenticator app."><MfaForm /></AuthCard>;
}
