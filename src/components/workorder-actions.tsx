"use client";
import * as React from "react";
import { Button, Dialog, DialogContent, DialogTrigger, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { OP_TRANSITIONS, OP_LABEL, ACCEPTANCE_TRANSITIONS, isFieldTransition } from "@/server/services/workflow";
import type { WorkOrderOpStatus, AcceptanceStatus } from "@prisma/client";
import { formatMoney } from "@/lib/money";

interface Perms { write: boolean; status: boolean; override: boolean; assign: boolean; po: boolean; approvals: boolean }

export function StatusActions({ id, op, acceptance, perms }: { id: string; op: WorkOrderOpStatus; acceptance: AcceptanceStatus; perms: Perms }) {
  const { run, pending, error } = useAction();
  const go = (track: "OPERATIONAL" | "ACCEPTANCE", toStatus: string, extra: Record<string, unknown> = {}) => run(() => api(`/api/work-orders/${id}/transition`, "POST", { track, toStatus, ...extra }));
  const next = OP_TRANSITIONS[op].filter((t) => perms.write || isFieldTransition(op, t));
  const accNext = perms.write ? ACCEPTANCE_TRANSITIONS[acceptance] : [];
  const variant = (t: string) => (t === "CANCELLED" ? "destructive" : t === "ON_HOLD" ? "warning" : ["FIELD_WORK_COMPLETED", "CLOSED", "ACCEPTED"].includes(t) ? "success" : "default") as "default";
  return (
    <div className="space-y-3">
      {next.length > 0 && (
        <div>
          <p className="field-label mb-1.5">Operational – next step</p>
          <div className="flex flex-wrap gap-2">
            {next.map((t) => (
              <Button key={t} size="sm" variant={variant(t)} disabled={pending} onClick={() => {
                if (t === "CANCELLED" && !confirm("Cancel this work order?")) return;
                const evidence = t === "FIELD_WORK_COMPLETED" ? prompt("Completion notes (optional)") ?? undefined : undefined;
                go("OPERATIONAL", t, { evidence });
              }}>{OP_LABEL[t]}</Button>
            ))}
          </div>
        </div>
      )}
      {accNext.length > 0 && (
        <div>
          <p className="field-label mb-1.5">Customer acceptance</p>
          <div className="flex flex-wrap gap-2">
            {accNext.map((t) => (
              <Button key={t} size="sm" variant={t === "ACCEPTED" ? "success" : t === "REJECTED" ? "destructive" : "outline"} disabled={pending} onClick={() => {
                if (t === "ACCEPTED") { const ev = prompt("Acceptance evidence (e.g. email reference, certificate no.)"); if (!ev) return; go("ACCEPTANCE", t, { evidence: ev }); }
                else if (t === "REJECTED") { const r = prompt("Rejection reason"); if (!r) return; go("ACCEPTANCE", t, { reason: r }); }
                else go("ACCEPTANCE", t);
              }}>{t === "PENDING" ? "Request customer acceptance" : t === "ACCEPTED" ? "Record acceptance" : "Record rejection"}</Button>
            ))}
          </div>
        </div>
      )}
      {perms.override && <OverrideDialog id={id} current={op} />}
      {error && <Alert tone="red">{error}</Alert>}
    </div>
  );
}

function OverrideDialog({ id, current }: { id: string; current: string }) {
  const { run, pending, error } = useAction();
  const [track, setTrack] = React.useState<"OPERATIONAL" | "ACCEPTANCE">("OPERATIONAL");
  const [to, setTo] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const opts = track === "OPERATIONAL" ? Object.keys(OP_LABEL).filter((s) => s !== current) : ["NOT_STARTED", "PENDING", "ACCEPTED", "REJECTED"];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="ghost" className="text-amber-700">Management override…</Button></DialogTrigger>
      <DialogContent title="Management status override" description="Overrides bypass the normal workflow. A reason is mandatory and the change is permanently recorded in the audit trail.">
        <div className="space-y-3">
          <div><Label>Track</Label><Select value={track} onChange={(e) => { setTrack(e.target.value as "OPERATIONAL"); setTo(""); }}><option value="OPERATIONAL">Operational</option><option value="ACCEPTANCE">Acceptance</option></Select></div>
          <div><Label>New status</Label><Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">Select…</option>{opts.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ").toLowerCase()}</option>)}</Select></div>
          <div><Label>Reason (min. 10 characters)</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          {error && <Alert tone="red">{error}</Alert>}
          <Button variant="warning" disabled={pending || !to || reason.length < 10} onClick={async () => { const r = await run(() => api(`/api/work-orders/${id}/transition`, "POST", { track, toStatus: to, reason, override: true })); if (r) setOpen(false); }}>Apply override</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ id, teams, vehicles, defaults, canOverride }: { id: string; teams: Array<[string, string]>; vehicles: Array<[string, string]>; defaults: { teamId?: string; vehicleId?: string; start?: string; end?: string }; canOverride: boolean }) {
  const { run, pending, error, setError } = useAction();
  const [v, setV] = React.useState({ teamId: defaults.teamId ?? "", vehicleId: defaults.vehicleId ?? "", startDate: defaults.start ?? "", endDate: defaults.end ?? defaults.start ?? "", reason: "" });
  const [conflicts, setConflicts] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!v.teamId || !v.startDate || !v.endDate) return setConflicts([]);
    const q = new URLSearchParams({ teamId: v.teamId, vehicleId: v.vehicleId, start: v.startDate, end: v.endDate, workOrderId: id });
    fetch(`/api/teams/conflicts?${q}`).then((r) => r.json()).then((j) => setConflicts(j.data ?? [])).catch(() => {});
  }, [v.teamId, v.vehicleId, v.startDate, v.endDate, id]);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { setError(null); setV({ ...v, [k]: e.target.value }); };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Assign team &amp; vehicle</Button></DialogTrigger>
      <DialogContent title="Assign team" description="Conflicting team or vehicle bookings are blocked.">
        <div className="space-y-3">
          <div><Label>Team</Label><Select value={v.teamId} onChange={set("teamId")}><option value="">Select…</option>{teams.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
          <div><Label>Vehicle</Label><Select value={v.vehicleId} onChange={set("vehicleId")}><option value="">None</option>{vehicles.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-2"><div><Label>Start</Label><Input type="date" value={v.startDate} onChange={set("startDate")} /></div><div><Label>End</Label><Input type="date" value={v.endDate} onChange={set("endDate")} /></div></div>
          {conflicts.length > 0 && <Alert tone="orange" title="Conflicts">{conflicts.map((c) => <div key={c}>{c}</div>)}</Alert>}
          {conflicts.length > 0 && canOverride && <div><Label>Override reason (management only)</Label><Textarea value={v.reason} onChange={set("reason")} /></div>}
          {error && <Alert tone="red">{error}</Alert>}
          <Button disabled={pending || !v.teamId || !v.startDate || !v.endDate || (conflicts.length > 0 && (!canOverride || v.reason.length < 10))}
            onClick={async () => { const r = await run(() => api(`/api/work-orders/${id}/assign`, "POST", { ...v, vehicleId: v.vehicleId || null, force: conflicts.length > 0, reason: v.reason || null })); if (r) setOpen(false); }}>
            {conflicts.length > 0 ? "Override and assign" : "Assign"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AllocatePoDialog({ id, pos, agreedRate, currency }: { id: string; pos: Array<{ id: string; poNumber: string; unallocated: string; currency: string; items: Array<{ id: string; label: string }> }>; agreedRate: string | null; currency: string }) {
  const { run, pending, error } = useAction();
  const [open, setOpen] = React.useState(false);
  const [v, setV] = React.useState({ purchaseOrderId: "", poItemId: "", amount: agreedRate ?? "", exceptionApprovalId: "" });
  const [msg, setMsg] = React.useState<string | null>(null);
  const po = pos.find((p) => p.id === v.purchaseOrderId);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const requestException = async () => {
    const reason = prompt("Why should this PO be over-allocated? (min. 10 characters)");
    if (!reason) return;
    await run(() => api("/api/approvals", "POST", { type: "PO_OVER_ALLOCATION_EXCEPTION", entityType: "work_order", entityId: id, reason, payload: { purchaseOrderId: v.purchaseOrderId, amount: v.amount } }));
    setMsg("Exception requested. Once a manager approves it, paste the approval ID here.");
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Allocate purchase order</Button></DialogTrigger>
      <DialogContent title="Allocate purchase order" description={`Only open, unexpired ${currency} POs for this customer are listed.`}>
        <div className="space-y-3">
          <div><Label>Purchase order</Label><Select value={v.purchaseOrderId} onChange={set("purchaseOrderId")}><option value="">Select…</option>{pos.map((p) => <option key={p.id} value={p.id}>{p.poNumber} — unallocated {formatMoney(p.unallocated, p.currency)}</option>)}</Select></div>
          {po && <div><Label>PO line</Label><Select value={v.poItemId} onChange={set("poItemId")}><option value="">—</option>{po.items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</Select></div>}
          <div><Label>Amount ({currency})</Label><Input inputMode="decimal" value={v.amount} onChange={set("amount")} /></div>
          <div><Label>Approved exception ID (only if over-allocating)</Label><Input value={v.exceptionApprovalId} onChange={set("exceptionApprovalId")} placeholder="optional" /></div>
          {msg && <Alert tone="blue">{msg}</Alert>}
          {error && <Alert tone="red">{error}{error.includes("exception") && <div className="mt-2"><Button size="sm" variant="warning" onClick={requestException}>Request management exception</Button></div>}</Alert>}
          <Button disabled={pending || !v.purchaseOrderId} onClick={async () => {
            const r = await run(() => api<{ warnings: string[] }>(`/api/work-orders/${id}/allocations`, "POST", { purchaseOrderId: v.purchaseOrderId, poItemId: v.poItemId || null, amount: v.amount || undefined, exceptionApprovalId: v.exceptionApprovalId || null }));
            if (r) { if (r.warnings?.length) alert(r.warnings.join("\n")); setOpen(false); }
          }}>Allocate</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
