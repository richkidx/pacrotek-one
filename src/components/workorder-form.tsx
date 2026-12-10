"use client";
import * as React from "react";
import { Button, Input, Label, Select, Textarea, Alert, Badge } from "@/components/ui";
import { api, useAction } from "@/components/forms";
import { PARISHES } from "@/lib/constants";
import { formatMoney } from "@/lib/money";

type Opt = Array<[string, string]>;
function F({ k, label, children, req }: { k: string; label: string; children?: React.ReactNode; req?: boolean }) {
  return <div><Label htmlFor={k}>{label}{req && <span className="text-red-600"> *</span>}</Label>{children}</div>;
}

interface Rate { amount: string; currency: string; versionId: string; rateCardName: string; version: number; verified: boolean; warning: string | null; unit: string }

export function WorkOrderForm({ customers, projects, sites, services, initial, showRates }: {
  customers: Opt; projects: Array<{ id: string; label: string; customerId: string }>; sites: Array<{ id: string; label: string; parish: string; customerId: string | null }>; services: Opt;
  initial: Record<string, string | undefined>; showRates: boolean;
}) {
  const { run, pending, error } = useAction();
  const [v, setV] = React.useState<Record<string, string>>({
    customerId: initial.customerId ?? "", projectId: initial.projectId ?? "", siteId: initial.siteId ?? "", serviceTypeId: "", scope: "", parish: "", bands: "", sectors: "3",
    scheduledDate: "", scheduledEndDate: "", agreedRate: "", currency: "JMD", rateCardVersionId: "", contractorRate: "", contractorRateCurrency: "JMD", estimatedCost: "", equipmentNotes: "", poRequired: "true",
  });
  const [rate, setRate] = React.useState<Rate | null>(null);
  const [cRate, setCRate] = React.useState<Rate | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  React.useEffect(() => {
    const s = sites.find((x) => x.id === v.siteId);
    if (s) setV((o) => ({ ...o, parish: s.parish, customerId: o.customerId || s.customerId || "" }));
  }, [v.siteId, sites]);

  React.useEffect(() => {
    if (!showRates || !v.serviceTypeId) return;
    const q = new URLSearchParams({ serviceTypeId: v.serviceTypeId, customerId: v.customerId, parish: v.parish, bands: v.bands, sectors: v.sectors });
    fetch(`/api/rate-cards/resolve?${q}&rateType=CUSTOMER_BILLING`).then((r) => r.json()).then((j) => setRate(j.data ?? null)).catch(() => setRate(null));
    fetch(`/api/rate-cards/resolve?${q}&rateType=CONTRACTOR_PAYMENT`).then((r) => r.json()).then((j) => setCRate(j.data ?? null)).catch(() => setCRate(null));
  }, [v.serviceTypeId, v.customerId, v.parish, v.bands, v.sectors, showRates]);

  const applyRate = () => rate && setV((o) => ({ ...o, agreedRate: rate.amount, currency: rate.currency, rateCardVersionId: rate.versionId }));
  const applyCRate = () => cRate && setV((o) => ({ ...o, contractorRate: cRate.amount, contractorRateCurrency: cRate.currency }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...v, poRequired: v.poRequired === "true", bands: v.bands ? Number(v.bands) : null, sectors: v.sectors ? Number(v.sectors) : null, parish: v.parish || null };
    if (!showRates) Object.assign(body, { agreedRate: null, contractorRate: null, estimatedCost: null, rateCardVersionId: null });
    run(() => api<{ id: string }>("/api/work-orders", "POST", body), { redirect: (r) => `/work-orders/${r.id}` });
  };
  const projOpts = projects.filter((p) => !v.customerId || p.customerId === v.customerId);
  const siteOpts = sites.filter((s) => !v.customerId || !s.customerId || s.customerId === v.customerId);

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <F k="customerId" label="Customer" req><Select id="customerId" value={v.customerId} onChange={set("customerId")} required><option value="">Select…</option>{customers.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></F>
        <F k="projectId" label="Project"><Select id="projectId" value={v.projectId} onChange={set("projectId")}><option value="">—</option>{projOpts.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></F>
        <F k="siteId" label="Site"><Select id="siteId" value={v.siteId} onChange={set("siteId")}><option value="">—</option>{siteOpts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></F>
        <F k="serviceTypeId" label="Service type" req><Select id="serviceTypeId" value={v.serviceTypeId} onChange={set("serviceTypeId")} required><option value="">Select…</option>{services.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></F>
        <F k="parish" label="Parish"><Select id="parish" value={v.parish} onChange={set("parish")}><option value="">—</option>{PARISHES.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></F>
        <div className="grid grid-cols-2 gap-2"><F k="bands" label="Bands"><Input id="bands" type="number" min={0} value={v.bands} onChange={set("bands")} /></F><F k="sectors" label="Sectors"><Input id="sectors" type="number" min={0} value={v.sectors} onChange={set("sectors")} /></F></div>
        <div className="sm:col-span-2 lg:col-span-3"><F k="scope" label="Scope of work" req><Textarea id="scope" value={v.scope} onChange={set("scope")} required /></F></div>
        <F k="scheduledDate" label="Scheduled start"><Input id="scheduledDate" type="date" value={v.scheduledDate} onChange={set("scheduledDate")} /></F>
        <F k="scheduledEndDate" label="Scheduled end"><Input id="scheduledEndDate" type="date" value={v.scheduledEndDate} onChange={set("scheduledEndDate")} /></F>
        <F k="poRequired" label="Purchase order required?"><Select id="poRequired" value={v.poRequired} onChange={set("poRequired")}><option value="true">Yes – PO required before billing</option><option value="false">No PO required</option></Select></F>
      </div>
      {showRates && (
        <div className="rounded-lg border bg-muted/30 p-4">
          <h3 className="mb-3 text-sm font-semibold">Rates</h3>
          <div className="mb-3 grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded border bg-card p-2">
              <span className="field-label">Rate card – customer billing</span>
              {rate ? <div className="mt-1 flex flex-wrap items-center gap-2"><b className="num">{formatMoney(rate.amount, rate.currency)}</b> <span className="text-muted-foreground">{rate.rateCardName} v{rate.version} · {rate.unit.replace("_", " ").toLowerCase()}</span>{rate.verified ? <Badge tone="green">Verified</Badge> : <Badge tone="orange">Pending verification</Badge>}<Button type="button" size="sm" variant="outline" onClick={applyRate}>Use</Button></div> : <p className="mt-1 text-muted-foreground">{v.serviceTypeId ? "No matching rate card." : "Select a service to look up the rate."}</p>}
              {rate?.warning && <p className="mt-1 text-amber-700">{rate.warning}</p>}
            </div>
            <div className="rounded border bg-card p-2">
              <span className="field-label">Rate card – contractor payment</span>
              {cRate ? <div className="mt-1 flex flex-wrap items-center gap-2"><b className="num">{formatMoney(cRate.amount, cRate.currency)}</b><span className="text-muted-foreground">{cRate.rateCardName}</span><Button type="button" size="sm" variant="outline" onClick={applyCRate}>Use</Button></div> : <p className="mt-1 text-muted-foreground">No contractor rate found.</p>}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <F k="agreedRate" label="Agreed customer rate"><Input id="agreedRate" inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={v.agreedRate} onChange={(e) => setV((o) => ({ ...o, agreedRate: e.target.value, rateCardVersionId: rate && e.target.value === rate.amount ? rate.versionId : "" }))} /></F>
            <F k="currency" label="Currency"><Select id="currency" value={v.currency} onChange={set("currency")}><option>JMD</option><option>USD</option><option>EUR</option></Select></F>
            <F k="contractorRate" label="Contractor payment rate"><Input id="contractorRate" inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={v.contractorRate} onChange={set("contractorRate")} /></F>
            <F k="estimatedCost" label="Estimated cost (JMD)"><Input id="estimatedCost" inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={v.estimatedCost} onChange={set("estimatedCost")} /></F>
          </div>
        </div>
      )}
      <F k="equipmentNotes" label="Equipment / vehicle notes"><Textarea id="equipmentNotes" value={v.equipmentNotes} onChange={set("equipmentNotes")} /></F>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create work order"}</Button></div>
    </form>
  );
}
