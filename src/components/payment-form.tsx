"use client";
import * as React from "react";
import { Button, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { formatMoney, sum, D } from "@/lib/money";

type OpenInv = { id: string; number: string; customerId: string; currency: string; balance: string; dueDate: string };
export function PaymentForm({ customers, invoices, initial }: { customers: Array<[string, string]>; invoices: OpenInv[]; initial: { customerId?: string; invoiceId?: string } }) {
  const pre = invoices.find((i) => i.id === initial.invoiceId);
  const { run, pending, error } = useAction();
  const [h, setH] = React.useState({ customerId: pre?.customerId ?? initial.customerId ?? "", reference: "", paymentDate: new Date().toISOString().slice(0, 10), amount: pre?.balance ?? "", currency: pre?.currency ?? "JMD", method: "BANK_TRANSFER", bankAccount: "", notes: "" });
  const [alloc, setAlloc] = React.useState<Record<string, string>>(pre ? { [pre.id]: pre.balance } : {});
  const set = (k: keyof typeof h) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setH({ ...h, [k]: e.target.value });
  const list = invoices.filter((i) => i.customerId === h.customerId && i.currency === h.currency);
  const allocations = Object.entries(alloc).filter(([id, a]) => list.some((i) => i.id === id) && /^\d+(\.\d{1,2})?$/.test(a) && Number(a) > 0).map(([invoiceId, amount]) => ({ invoiceId, amount }));
  const allocated = sum(allocations.map((a) => a.amount));
  const over = h.amount && /^\d+(\.\d{1,2})?$/.test(h.amount) ? allocated.gt(D(h.amount)) : false;
  const submit = (e: React.FormEvent) => { e.preventDefault(); run(() => api<{ id: string }>("/api/payments", "POST", { ...h, allocations }), { redirect: (r) => `/payments/${r.id}` }); };
  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><Label>Customer *</Label><Select value={h.customerId} onChange={(e) => { setH({ ...h, customerId: e.target.value }); setAlloc({}); }} required><option value="">Select…</option>{customers.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
        <div><Label>Reference *</Label><Input value={h.reference} onChange={set("reference")} required placeholder="Bank ref / cheque no." /></div>
        <div><Label>Payment date *</Label><Input type="date" value={h.paymentDate} onChange={set("paymentDate")} required /></div>
        <div><Label>Method</Label><Select value={h.method} onChange={set("method")}>{["BANK_TRANSFER", "WIRE", "CHEQUE", "CASH", "CARD", "OTHER"].map((m) => <option key={m} value={m}>{m.replace("_", " ").toLowerCase()}</option>)}</Select></div>
        <div><Label>Amount *</Label><Input inputMode="decimal" value={h.amount} onChange={set("amount")} required /></div>
        <div><Label>Currency *</Label><Select value={h.currency} onChange={set("currency")}><option>JMD</option><option>USD</option><option>EUR</option></Select></div>
        <div className="lg:col-span-2"><Label>Bank account</Label><Input value={h.bankAccount} onChange={set("bankAccount")} /></div>
      </div>
      <div>
        <p className="field-label mb-2">Apply to open invoices ({h.currency})</p>
        {list.length === 0 ? <p className="text-sm text-muted-foreground">No open invoices for this customer in {h.currency}.</p> : (
          <table className="w-full text-sm"><thead className="text-xs text-muted-foreground"><tr><th className="py-1 text-left">Invoice</th><th className="text-left">Due</th><th className="text-right">Balance</th><th className="w-40 text-right">Apply</th></tr></thead>
            <tbody>{list.map((i) => <tr key={i.id} className="border-t"><td className="py-1.5">{i.number}</td><td>{i.dueDate}</td><td className="num text-right">{formatMoney(i.balance, i.currency)}</td><td className="pl-2"><Input className="h-8 text-right" inputMode="decimal" aria-label={`Apply to ${i.number}`} value={alloc[i.id] ?? ""} onChange={(e) => setAlloc({ ...alloc, [i.id]: e.target.value })} /></td></tr>)}</tbody>
            <tfoot><tr className="border-t"><td colSpan={3} className="py-1.5 text-right text-muted-foreground">Allocated</td><td className={`num text-right font-semibold ${over ? "text-red-600" : ""}`}>{formatMoney(allocated, h.currency)}</td></tr></tfoot></table>
        )}
      </div>
      <div><Label>Notes</Label><Textarea value={h.notes} onChange={set("notes")} /></div>
      <Alert tone="blue">Recorded payments stay <b>pending verification</b> and do not change invoice balances until a different authorised user verifies them against the bank.</Alert>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending || over}>{pending ? "Saving…" : "Record payment"}</Button></div>
    </form>
  );
}
