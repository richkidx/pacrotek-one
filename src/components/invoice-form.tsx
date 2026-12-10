"use client";
import * as React from "react";
import { Button, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { formatMoney, lineTotal, sum, D } from "@/lib/money";
import { Trash2 } from "lucide-react";

export type ReadyWo = { id: string; number: string; customerId: string; projectId: string | null; scope: string; site: string | null; agreedRate: string; currency: string; poId: string | null };
type Line = { workOrderId: string | null; description: string; quantity: string; unitPrice: string };

export function InvoiceForm({ customers, readyWos, pos, invoices, taxRate, initial }: {
  customers: Array<[string, string]>; readyWos: ReadyWo[]; taxRate: string;
  pos: Array<{ id: string; label: string; customerId: string; currency: string }>;
  invoices: Array<{ id: string; label: string; customerId: string; currency: string }>;
  initial: { workOrderId?: string; customerId?: string; type?: string; relatedInvoiceId?: string };
}) {
  const pre = readyWos.find((w) => w.id === initial.workOrderId);
  const { run, pending, error } = useAction();
  const today = new Date().toISOString().slice(0, 10);
  const [h, setH] = React.useState({ type: initial.type ?? "INVOICE", customerId: pre?.customerId ?? initial.customerId ?? "", currency: pre?.currency ?? "JMD", purchaseOrderId: pre?.poId ?? "", relatedInvoiceId: initial.relatedInvoiceId ?? "", invoiceDate: today, dueDate: "", notes: "" });
  const [lines, setLines] = React.useState<Line[]>(pre ? [woLine(pre)] : []);
  const set = (k: keyof typeof h) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setH({ ...h, [k]: e.target.value });
  const custWos = readyWos.filter((w) => w.customerId === h.customerId && w.currency === h.currency);
  const toggle = (w: ReadyWo) => setLines(lines.some((l) => l.workOrderId === w.id) ? lines.filter((l) => l.workOrderId !== w.id) : [...lines, woLine(w)]);
  const setL = (i: number, k: keyof Line, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const ok = (l: Line) => /^\d+(\.\d{1,2})?$/.test(l.quantity) && /^\d+(\.\d{1,2})?$/.test(l.unitPrice);
  const subtotal = sum(lines.filter(ok).map((l) => lineTotal(l.quantity, l.unitPrice)));
  const tax = subtotal.times(D(taxRate)).toDecimalPlaces(2);
  const needsRelated = h.type === "CREDIT_NOTE" || h.type === "DEBIT_NOTE";
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => api<{ id: string }>("/api/invoices", "POST", { ...h, purchaseOrderId: h.purchaseOrderId || null, relatedInvoiceId: h.relatedInvoiceId || null, dueDate: h.dueDate || null, lines }), { redirect: (r) => `/invoices/${r.id}` });
  };
  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><Label>Type</Label><Select value={h.type} onChange={set("type")}><option value="INVOICE">Invoice</option><option value="CREDIT_NOTE">Credit note</option><option value="DEBIT_NOTE">Debit note</option></Select></div>
        <div><Label>Customer *</Label><Select value={h.customerId} onChange={(e) => { setH({ ...h, customerId: e.target.value, purchaseOrderId: "", relatedInvoiceId: "" }); setLines([]); }} required><option value="">Select…</option>{customers.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Currency *</Label><Select value={h.currency} onChange={(e) => { setH({ ...h, currency: e.target.value, purchaseOrderId: "" }); setLines(lines.filter((l) => !l.workOrderId)); }}><option>JMD</option><option>USD</option><option>EUR</option></Select></div>
        <div><Label>Purchase order</Label><Select value={h.purchaseOrderId} onChange={set("purchaseOrderId")}><option value="">Auto-detect from work orders</option>{pos.filter((p) => p.customerId === h.customerId && p.currency === h.currency).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></div>
        <div><Label>Invoice date *</Label><Input type="date" value={h.invoiceDate} onChange={set("invoiceDate")} required /></div>
        <div><Label>Due date</Label><Input type="date" value={h.dueDate} onChange={set("dueDate")} /><p className="mt-1 text-xs text-muted-foreground">Blank = customer payment terms</p></div>
        {needsRelated && <div className="lg:col-span-2"><Label>Original invoice *</Label><Select value={h.relatedInvoiceId} onChange={set("relatedInvoiceId")} required><option value="">Select…</option>{invoices.filter((i) => i.customerId === h.customerId && i.currency === h.currency).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</Select></div>}
      </div>
      {h.type === "INVOICE" && h.customerId && (
        <div>
          <p className="field-label mb-2">Work orders ready for invoicing ({custWos.length})</p>
          {custWos.length === 0 ? <p className="text-sm text-muted-foreground">No accepted, unbilled work orders for this customer in {h.currency}.</p> : (
            <div className="grid gap-2 md:grid-cols-2">{custWos.map((w) => (
              <label key={w.id} className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted/40">
                <input suppressHydrationWarning type="checkbox" className="mt-1" checked={lines.some((l) => l.workOrderId === w.id)} onChange={() => toggle(w)} />
                <span className="flex-1"><b>{w.number}</b> {w.site && <span className="text-muted-foreground">· {w.site}</span>}<br /><span className="text-xs text-muted-foreground">{w.scope}</span></span>
                <span className="num">{formatMoney(w.agreedRate, w.currency)}</span>
              </label>
            ))}</div>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-2 py-2 text-left">Description</th><th className="w-24 px-2 py-2 text-right">Qty</th><th className="w-36 px-2 py-2 text-right">Unit price</th><th className="w-36 px-2 py-2 text-right">Total</th><th className="w-10" /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-t">
                <td className="p-1.5"><Input value={l.description} onChange={(e) => setL(i, "description", e.target.value)} required aria-label="Description" />{l.workOrderId && <span className="text-xs text-muted-foreground">Linked work order</span>}</td>
                <td className="p-1.5"><Input className="text-right" value={l.quantity} onChange={(e) => setL(i, "quantity", e.target.value)} aria-label="Quantity" /></td>
                <td className="p-1.5"><Input className="text-right" value={l.unitPrice} onChange={(e) => setL(i, "unitPrice", e.target.value)} aria-label="Unit price" /></td>
                <td className="num px-2 text-right">{ok(l) ? formatMoney(lineTotal(l.quantity, l.unitPrice), h.currency) : "—"}</td>
                <td className="text-center"><button suppressHydrationWarning type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove line" className="text-muted-foreground hover:text-red-600"><Trash2 className="size-4" /></button></td>
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Select work orders above or add a manual line.</td></tr>}
          </tbody>
          <tfoot className="bg-muted/30 text-sm">
            <tr className="border-t"><td colSpan={3} className="px-2 py-2"><Button type="button" size="sm" variant="outline" onClick={() => setLines([...lines, { workOrderId: null, description: "", quantity: "1", unitPrice: "" }])}>Add manual line</Button></td><td className="num px-2 text-right">{formatMoney(subtotal, h.currency)}</td><td /></tr>
            <tr><td colSpan={3} className="px-2 text-right text-muted-foreground">GCT ({(Number(taxRate) * 100).toFixed(0)}%, from settings)</td><td className="num px-2 text-right">{formatMoney(tax, h.currency)}</td><td /></tr>
            <tr><td colSpan={3} className="px-2 pb-2 text-right font-semibold">{h.type === "CREDIT_NOTE" ? "Credit total" : "Total"}</td><td className="num px-2 pb-2 text-right font-semibold">{formatMoney(subtotal.plus(tax), h.currency)}</td><td /></tr>
          </tfoot>
        </table>
      </div>
      <div><Label>Notes</Label><Textarea value={h.notes} onChange={set("notes")} /></div>
      <Alert tone="blue">The invoice is saved as a <b>draft</b>. Work orders are reserved against it immediately so they cannot be billed twice. Issuing requires a separate, explicit action.</Alert>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending || lines.length === 0}>{pending ? "Saving…" : "Save draft"}</Button></div>
    </form>
  );
}
function woLine(w: ReadyWo): Line {
  return { workOrderId: w.id, description: `${w.number}${w.site ? ` – ${w.site}` : ""}: ${w.scope}`.slice(0, 300), quantity: "1", unitPrice: w.agreedRate };
}
