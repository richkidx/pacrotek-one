"use client";
import * as React from "react";
import { Button, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { titleCase } from "@/lib/utils";

export function ExpenseForm({ projects, workOrders, vehicles, threshold }: { projects: Array<[string, string]>; workOrders: Array<{ id: string; label: string; projectId: string | null }>; vehicles: Array<[string, string]>; threshold: string }) {
  const { run, pending, error, setError } = useAction();
  const [h, setH] = React.useState({ expenseDate: new Date().toISOString().slice(0, 10), category: "FUEL", description: "", amount: "", currency: "JMD", paymentMethod: "", vendor: "", projectId: "", workOrderId: "", vehicleId: "" });
  const [receipt, setReceipt] = React.useState<{ id: string; fileName: string } | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const set = (k: keyof typeof h) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setH({ ...h, [k]: e.target.value });
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true); setError(null);
    try {
      const fd = new FormData(); fd.append("file", f); fd.append("category", "RECEIPT");
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "Upload failed");
      setReceipt({ id: j.data.id, fileName: j.data.fileName });
    } catch (e) { setError((e as Error).message); } finally { setUploading(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = (v: string) => v || null;
    run(() => api<{ id: string }>("/api/expenses", "POST", { ...h, projectId: n(h.projectId), workOrderId: n(h.workOrderId), vehicleId: n(h.vehicleId), paymentMethod: n(h.paymentMethod), vendor: n(h.vendor), receiptDocumentId: receipt?.id ?? null }), { redirect: (r) => `/expenses/${r.id}` });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label>Date *</Label><Input type="date" value={h.expenseDate} onChange={set("expenseDate")} required /></div>
        <div><Label>Category *</Label><Select value={h.category} onChange={set("category")}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select></div>
        <div className="sm:col-span-2"><Label>Description *</Label><Input value={h.description} onChange={set("description")} required minLength={3} /></div>
        <div><Label>Amount *</Label><Input inputMode="decimal" value={h.amount} onChange={set("amount")} required pattern="\d+(\.\d{1,2})?" title="Amount, up to 2 decimals" /></div>
        <div><Label>Currency *</Label><Select value={h.currency} onChange={set("currency")}><option>JMD</option><option>USD</option><option>EUR</option></Select></div>
        <div><Label>Vendor</Label><Input value={h.vendor} onChange={set("vendor")} /></div>
        <div><Label>Payment method</Label><Select value={h.paymentMethod} onChange={set("paymentMethod")}><option value="">—</option><option>Company card</option><option>Cash (reimbursable)</option><option>Bank transfer</option><option>Fuel card</option></Select></div>
        <div><Label>Project</Label><Select value={h.projectId} onChange={(e) => setH({ ...h, projectId: e.target.value, workOrderId: "" })}><option value="">— overhead / none —</option>{projects.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Work order</Label><Select value={h.workOrderId} onChange={set("workOrderId")}><option value="">—</option>{workOrders.filter((w) => !h.projectId || w.projectId === h.projectId).map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</Select></div>
        <div><Label>Vehicle</Label><Select value={h.vehicleId} onChange={set("vehicleId")}><option value="">—</option>{vehicles.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Receipt (photo or PDF)</Label><Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" onChange={(e) => upload(e.target.files?.[0])} />
          <p className="mt-1 text-xs text-muted-foreground">{uploading ? "Uploading…" : receipt ? `Attached: ${receipt.fileName}` : "Max 15 MB"}</p></div>
      </div>
      <p className="text-xs text-muted-foreground">Expenses above JMD {Number(threshold).toLocaleString()} (or equivalent) need senior management approval. Possible duplicates and unusual amounts are flagged automatically.</p>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending || uploading}>{pending ? "Submitting…" : "Submit expense"}</Button></div>
    </form>
  );
}
