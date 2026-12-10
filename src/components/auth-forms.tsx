"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Input, Label, Alert } from "@/components/ui";
import { api } from "@/components/forms";

export function LoginForm({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [email, setEmail] = React.useState(demo ? "md@demo.pacrotek.local" : "");
  const [password, setPassword] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await api<{ mfaRequired: boolean }>("/api/auth/login", "POST", { email, password });
      router.push(r.mfaRequired ? "/login/mfa" : "/");
      router.refresh();
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
      {err && <Alert tone="red">{err}</Alert>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      <Button type="button" variant="outline" className="w-full" disabled title="Requires Microsoft Entra ID configuration – see docs/INTEGRATIONS.md">Sign in with Microsoft (not configured)</Button>
      <div className="text-center text-xs"><Link href="/forgot-password" className="text-primary hover:underline">Forgot password?</Link></div>
    </form>
  );
}

export function MfaForm() {
  const router = useRouter();
  const [code, setCode] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await api("/api/auth/mfa/verify", "POST", { code }); router.push("/"); router.refresh(); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><Label htmlFor="code">Authentication code</Label><Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required autoFocus /></div>
      {err && <Alert tone="red">{err}</Alert>}
      <Button type="submit" className="w-full">Verify</Button>
      <button suppressHydrationWarning type="button" className="w-full text-center text-xs text-muted-foreground hover:underline" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}>Cancel and sign out</button>
    </form>
  );
}

export function ForgotForm() {
  const [email, setEmail] = React.useState("");
  const [done, setDone] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await api("/api/auth/forgot", "POST", { email }); setDone(true); } catch (x) { setErr((x as Error).message); }
  };
  if (done) return <Alert tone="green" title="Check your email">If an account exists for that address, a reset link has been issued. (Email delivery is not yet configured – administrators can find the link in the server log.)</Alert>;
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><Label htmlFor="email">Email</Label><Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      {err && <Alert tone="red">{err}</Alert>}
      <Button type="submit" className="w-full">Send reset link</Button>
    </form>
  );
}

export function ResetForm() {
  const sp = useSearchParams();
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await api("/api/auth/reset", "POST", { token: sp.get("token"), password }); router.push("/login"); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><Label htmlFor="pw">New password</Label><Input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /><p className="mt-1 text-xs text-muted-foreground">At least 10 characters with upper-case, lower-case and a digit.</p></div>
      {err && <Alert tone="red">{err}</Alert>}
      <Button type="submit" className="w-full">Set password</Button>
    </form>
  );
}
