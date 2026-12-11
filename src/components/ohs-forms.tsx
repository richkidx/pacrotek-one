"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { OHS_TYPES, OHS_ACCEPT, OHS_CONFIDENTIAL_BY_DEFAULT } from "@/lib/ohs";

type Opt = Array<[string, string]>;
export type OhsFormValues = {
  title: string; type: string; description: string; tags: string; confidential: boolean;
  siteId: string; projectId: string; workOrderId: string; employeeId: string; ownerId: string; effectiveDate: string; reviewDate: string;
};
export type OhsFormOptions = { sites: Opt; projects: Opt; workOrders: Array<{ id: string; label: string; projectId: string | null }>; employees: Opt; owners: Opt };

const EMPTY: OhsFormValues = { title: "", type: "PROCEDURE", description: "", tags: "", confidential: false, siteId: "", projectId: "", workOrderId: "", employeeId: "", ownerId: "", effectiveDate: "", reviewDate: "" };

async function postForm<T>(url: string, fd: FormData): Promise<T> {
  const res = await fetch(url, { method: "POST", body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error?.message ?? `Upload failed (${res.status})`);
  return j.data as T;
}

/** Create (with file) or edit (details only) an OHS document. */
export function OhsDocumentForm({ id, initial, options, canConfidential, defaultOwnerId }: { id?: string; initial?: OhsFormValues; options: OhsFormOptions; canConfidential: boolean; defaultOwnerId?: string }) {
  const editing = !!id;
  const { run, pending, error } = useAction();
  const [v, setV] = React.useState<OhsFormValues>(initial ?? { ...EMPTY, ownerId: defaultOwnerId ?? "" });
  const [file, setFile] = React.useState<File | null>(null);
  const set = (k: keyof OhsFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const setType = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const type = e.target.value;
    setV({ ...v, type, confidential: canConfidential && OHS_CONFIDENTIAL_BY_DEFAULT.includes(type) ? true : v.confidential });
  };
  const onFile = (f: File | undefined) => {
    setFile(f ?? null);
    if (f && !v.title) setV((cur) => ({ ...cur, title: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() }));
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = { ...v, tags: v.tags };
    if (editing) {
      run(() => api<{ id: string }>(`/api/ohs/documents/${id}`, "PATCH", meta), { redirect: () => `/ohs/${id}` });
    } else {
      if (!file) return;
      const fd = new FormData(); fd.append("file", file); fd.append("meta", JSON.stringify(meta));
      run(() => postForm<{ id: string }>("/api/ohs/documents", fd), { redirect: (r) => `/ohs/${r.id}` });
    }
  };
  const wos = options.workOrders.filter((w) => !v.projectId || w.projectId === v.projectId);
  return (
    <form onSubmit={submit} className="space-y-4">
      {!editing && (
        <div><Label>File *</Label><Input type="file" accept={OHS_ACCEPT} required onChange={(e) => onFile(e.target.files?.[0])} />
          <p className="mt-1 text-xs text-muted-foreground">PDF, Word (.docx), Excel (.xlsx), CSV or a photo · max 15 MB. Text inside PDF, Word, Excel and CSV files is indexed so you can search it; photos are searchable by their details only.</p></div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Label>Title *</Label><Input value={v.title} onChange={set("title")} required minLength={3} maxLength={200} /></div>
        <div><Label>Document type *</Label><Select value={v.type} onChange={setType}>{OHS_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        <div><Label>Tags</Label><Input value={v.tags} onChange={set("tags")} placeholder="e.g. work at height, harness, rescue" /><p className="mt-1 text-xs text-muted-foreground">Separate with commas.</p></div>
        <div className="sm:col-span-2"><Label>Description / scope</Label><Textarea value={v.description} onChange={set("description")} maxLength={4000} /></div>
        <div><Label>Effective date</Label><Input type="date" value={v.effectiveDate} onChange={set("effectiveDate")} /></div>
        <div><Label>Review / expiry date</Label><Input type="date" value={v.reviewDate} onChange={set("reviewDate")} min={v.effectiveDate || undefined} /><p className="mt-1 text-xs text-muted-foreground">The OHS officer is reminded 30 days before.</p></div>
        <div><Label>Document owner</Label><Select value={v.ownerId} onChange={set("ownerId")}><option value="">—</option>{options.owners.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Site</Label><Select value={v.siteId} onChange={set("siteId")}><option value="">— all sites / general —</option>{options.sites.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Project</Label><Select value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value, workOrderId: "" })}><option value="">—</option>{options.projects.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Work order</Label><Select value={v.workOrderId} onChange={set("workOrderId")}><option value="">—</option>{wos.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</Select></div>
        <div><Label>Employee</Label><Select value={v.employeeId} onChange={set("employeeId")}><option value="">—</option>{options.employees.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select><p className="mt-1 text-xs text-muted-foreground">For training records, certificates and incident reports.</p></div>
      </div>
      {canConfidential ? (
        <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={v.confidential} onChange={(e) => setV({ ...v, confidential: e.target.checked })} />
          <span><span className="font-medium">Confidential</span><span className="block text-xs text-muted-foreground">Contains medical or personal information. Only roles with OHS confidential access (OHS officer, HR, managing director) can find or open it, and every opening is logged.</span></span>
        </label>
      ) : null}
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending || (!editing && !file)}>{pending ? (editing ? "Saving…" : "Uploading…") : editing ? "Save details" : "Upload document"}</Button></div>
    </form>
  );
}

export function OhsVersionForm({ id }: { id: string }) {
  const router = useRouter();
  const [file, setFile] = React.useState<File | null>(null);
  const [notes, setNotes] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [key, setKey] = React.useState(0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setPending(true); setError(null);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("notes", notes);
      await postForm(`/api/ohs/documents/${id}/versions`, fd);
      setFile(null); setNotes(""); setKey((k) => k + 1); router.refresh();
    } catch (err) { setError((err as Error).message); } finally { setPending(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div><Label>Revised file *</Label><Input key={key} type="file" accept={OHS_ACCEPT} required onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      <div><Label>What changed</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="e.g. Annual review – updated rescue contacts" /></div>
      {error && <Alert tone="red">{error}</Alert>}
      <Button type="submit" size="sm" disabled={pending || !file}>{pending ? "Uploading…" : "Upload new version"}</Button>
    </form>
  );
}
