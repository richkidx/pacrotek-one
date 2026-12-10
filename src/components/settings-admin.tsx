"use client";
import * as React from "react";
import { Button, Input, Label, Select, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";

export function SettingRow({ k, value, description }: { k: string; value: unknown; description: string }) {
  const { run, pending, error } = useAction();
  const [v, setV] = React.useState(String(value));
  const isBool = typeof value === "boolean";
  const save = () => run(() => api("/api/settings", "PATCH", { key: k, value: isBool ? v === "true" : typeof value === "number" ? Number(v) : v }));
  return (
    <tr className="border-t align-top">
      <td className="px-3 py-2"><code className="text-xs">{k}</code><div className="text-xs text-muted-foreground">{description}</div></td>
      <td className="w-64 px-3 py-2">{isBool ? <Select value={v} onChange={(e) => setV(e.target.value)} aria-label={k}><option value="true">On</option><option value="false">Off</option></Select> : <Input value={v} onChange={(e) => setV(e.target.value)} aria-label={k} />}
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}</td>
      <td className="w-20 px-3 py-2"><Button size="sm" variant="outline" disabled={pending || v === String(value)} onClick={save}>Save</Button></td>
    </tr>
  );
}

export function NewUserForm({ roles, customers }: { roles: Array<[string, string]>; customers: Array<[string, string]> }) {
  const { run, pending, error } = useAction();
  const [f, setF] = React.useState({ name: "", email: "", password: "", customerId: "" });
  const [sel, setSel] = React.useState<string[]>([]);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api("/api/users", "POST", { ...f, customerId: f.customerId || null, roleKeys: sel })); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>Name *</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></div>
        <div><Label>Email *</Label><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
        <div><Label>Temporary password *</Label><Input type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} /><p className="mt-1 text-xs text-muted-foreground">≥10 chars with upper, lower and a digit</p></div>
        <div><Label>Customer (portal users only)</Label><Select value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })}><option value="">—</option>{customers.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
      </div>
      <div><Label>Roles *</Label><div className="grid gap-1 sm:grid-cols-2">{roles.map(([k, n]) => <label key={k} className="flex items-center gap-2 text-sm"><input suppressHydrationWarning type="checkbox" checked={sel.includes(k)} onChange={() => setSel(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])} />{n}</label>)}</div></div>
      {error && <Alert tone="red">{error}</Alert>}
      <Button disabled={pending || sel.length === 0}>Create user</Button>
    </form>
  );
}
