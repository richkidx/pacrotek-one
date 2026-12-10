"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Alert } from "@/components/ui";
import { api } from "@/components/forms";

export function MfaSettings({ enabled, required }: { enabled: boolean; required: boolean }) {
  const router = useRouter();
  const [setup, setSetup] = React.useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [msg, setMsg] = React.useState<{ tone: "red" | "green"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const go = async (fn: () => Promise<void>) => { setBusy(true); setMsg(null); try { await fn(); } catch (e) { setMsg({ tone: "red", text: (e as Error).message }); } finally { setBusy(false); } };
  if (enabled) return (
    <div className="space-y-4">
      <Alert tone="green" title="Multi-factor authentication is on">Sign-in requires a code from your authenticator app.</Alert>
      {!required && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); go(async () => { await api("/api/auth/mfa/disable", "POST", { password, code }); router.refresh(); }); }}>
          <p className="text-sm font-medium">Turn off MFA</p>
          <div><Label>Password</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></div>
          <div><Label>Current 6-digit code</Label><Input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required pattern="\d{6}" /></div>
          <Button variant="destructive" disabled={busy}>Disable MFA</Button>
        </form>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
  return (
    <div className="space-y-4">
      {required && <Alert tone="orange" title="Enrolment required">Your role requires multi-factor authentication before you can continue.</Alert>}
      {!setup ? <Button disabled={busy} onClick={() => go(async () => setSetup(await api<{ qr: string; secret: string }>("/api/auth/mfa/setup", "POST")))}>Set up authenticator app</Button> : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); go(async () => { await api("/api/auth/mfa/enable", "POST", { code }); setMsg({ tone: "green", text: "MFA enabled." }); router.push("/"); router.refresh(); }); }}>
          <p className="text-sm">Scan this QR code with Microsoft Authenticator, Google Authenticator or similar, then enter the 6-digit code.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="MFA QR code" className="size-48 rounded border bg-white p-2" />
          <p className="break-all text-xs text-muted-foreground">Manual key: <code>{setup.secret}</code></p>
          <div><Label>6-digit code</Label><Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required pattern="\d{6}" /></div>
          <Button disabled={busy}>Verify and enable</Button>
        </form>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}
