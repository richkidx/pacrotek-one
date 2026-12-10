"use client";
import * as React from "react";
import { Button, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { formatMoney, lineTotal, sum } from "@/lib/money";
import { Trash2 } from "lucide-react";

type Line = { description: string; serviceTypeId: string; quantity: string; unitPrice: string };

export function PoForm({ customers, projects, services, initial }: { customers: Array<[string, string]>; projects: Array<{ id: string; label: string; customerId: string }>; services: Array<[string, string]>; initial: { customerId?: string; projectId?: string } }) {
  const { run, pending, error } = useAction();
  const [h, setH] = React.useState({ poNumber: "", customerId: initial.customerId ?? "", projectId: initial.projectId ?? "", dateReceived: new Date().toISOString().slice(0, 10), expiryDate: "", currency: "JMD", notes: "" });
  const [lines, setLines] = React.useState<Line[]>([{ description: "", serviceTypeId: "", quantity: "1", unitPrice: "" }]);
  const setL = (i: number, k: keyof Line, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const valid = (l: Line) => /^\d+(\.\d{1,2})?$/.test(l.quantity) && /^\d+(\.\d{1,2})?$/.test(l.unitPrice);
  const total = sum(lines.filter(valid).map((l) => lineTotal(l.quantity, l.unitPrice)));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => api<{ id: string }>("/api/purchase-orders", "POST", { ...h, projectId: h.projectId || null, expiryDate: h.expiryDate || null, items: lines.map((l) => ({ ...l, serviceTypeId: l.serviceTypeId || null })) }), { redirect: (r) => `/purchase-orders/${r.id}` });
  };
  const set = (k: keyof typeof h) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setH({ ...h, [k]: e.target.value });
  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div><Label>PO number *</Label><Input value={h.poNumber} onChange={set("poNumber")} required /></div>
        <div><Label>Customer *</Label><Select value={h.customerId} onChange={set("customerId")} required><option value="">Select…</option>{customers.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Project</Label><Select value={h.projectId} onChange={set("projectId")}><option value="">—</option>{projects.filter((p) => !h.customerId || p.customerId === h.customerId).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></div>
        <div><Label>Date received *</Label><Input type="date" value={h.dateReceived} onChange={set("dateReceived")} required /></div>
        <div><Label>Expiry date</Label><Input type="date" value={h.expiryDate} onChange={set("expiryDate")} /></div>
        <div><Label>Currency *</Label><Select value={h.currency} onChange={set("currency")}><option>JMD</option><option>USD</option><option>EUR</option></Select></div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-2 py-2 text-left">Description</th><th className="px-2 py-2 text-left">Service</th><th className="w-24 px-2 py-2 text-right">Qty</th><th className="w-36 px-2 py-2 text-right">Unit price</th><th className="w-36 px-2 py-2 text-right">Line total</th><th className="w-10" /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-t">
                <td className="p-1.5"><Input value={l.description} onChange={(e) => setL(i, "description", e.target.value)} required aria-label="Description" /></td>
                <td className="p-1.5"><Select value={l.serviceTypeId} onChange={(e) => setL(i, "serviceTypeId", e.target.value)} aria-label="Service"><option value="">—</option>{services.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></td>
                <td className="p-1.5"><Input className="text-right" inputMode="decimal" value={l.quantity} onChange={(e) => setL(i, "quantity", e.target.value)} required aria-label="Quantity" /></td>
                <td className="p-1.5"><Input className="text-right" inputMode="decimal" value={l.unitPrice} onChange={(e) => setL(i, "unitPrice", e.target.value)} required aria-label="Unit price" /></td>
                <td className="num px-2 text-right">{valid(l) ? formatMoney(lineTotal(l.quantity, l.unitPrice), h.currency) : "—"}</td>
                <td className="text-center">{lines.length > 1 && <button suppressHydrationWarning type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove line" className="text-muted-foreground hover:text-red-600"><Trash2 className="size-4" /></button>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t bg-muted/30"><td colSpan={4} className="px-2 py-2"><Button type="button" size="sm" variant="outline" onClick={() => setLines([...lines, { description: "", serviceTypeId: "", quantity: "1", unitPrice: "" }])}>Add line</Button></td><td className="num px-2 text-right font-semibold">{formatMoney(total, h.currency)}</td><td /></tr></tfoot>
        </table>
      </div>
      <div><Label>Notes</Label><Textarea value={h.notes} onChange={set("notes")} /></div>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Record purchase order"}</Button></div>
    </form>
  );
}
