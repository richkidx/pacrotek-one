"use client";
import * as React from "react";
import { Button, Alert, Label, Select } from "@/components/ui";

export function SiteImport({ projects, customers, defaults }: { projects: Array<[string, string]>; customers: Array<[string, string]>; defaults: { projectId?: string; customerId?: string } }) {
  const [res, setRes] = React.useState<{ created: number; updated: number; errors: { row: number; message: string }[] } | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr(null); setRes(null);
    const r = await fetch("/api/sites/import", { method: "POST", body: new FormData(e.currentTarget) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) setErr(j.error?.message ?? "Import failed"); else setRes(j.data);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label>Customer / operator for these sites</Label><Select name="customerId" defaultValue={defaults.customerId ?? ""}><option value="">—</option>{customers.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
        <div><Label>Link to project (optional)</Label><Select name="projectId" defaultValue={defaults.projectId ?? ""}><option value="">—</option>{projects.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
      </div>
      <div><Label>File (.xlsx or .csv)</Label><input suppressHydrationWarning name="file" type="file" accept=".xlsx,.csv" required className="block text-sm" /></div>
      <Button type="submit" disabled={busy}>{busy ? "Importing…" : "Import sites"}</Button>
      {err && <Alert tone="red">{err}</Alert>}
      {res && (
        <Alert tone={res.errors.length ? "orange" : "green"} title={`${res.created} created, ${res.updated} updated, ${res.errors.length} rejected`}>
          {res.errors.slice(0, 20).map((e) => <div key={e.row}>Row {e.row}: {e.message}</div>)}
        </Alert>
      )}
    </form>
  );
}
