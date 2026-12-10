"use client";
import * as React from "react";
import "leaflet/dist/leaflet.css";
import { Select } from "@/components/ui";
import { PARISHES, PARISH_LABEL } from "@/lib/constants";

export interface MapSite { id: string; siteCode: string; name: string; lat: number; lng: number; customerId: string | null; customer: string; parish: string; projectIds: string[]; serviceIds: string[]; completion: "none" | "active" | "completed" }

const COLORS = { none: "#9ca3af", active: "#f59e0b", completed: "#10b981" };

/** Site map (OpenStreetMap tiles). Markers coloured by work status, always with a text legend. */
export function SiteMap({ sites, customers, projects, services }: { sites: MapSite[]; customers: Array<[string, string]>; projects: Array<[string, string]>; services: Array<[string, string]> }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<import("leaflet").Map | null>(null);
  const layerRef = React.useRef<import("leaflet").LayerGroup | null>(null);
  const [f, setF] = React.useState({ customer: "", parish: "", project: "", service: "", completion: "" });
  const visible = sites.filter((s) => (!f.customer || s.customerId === f.customer) && (!f.parish || s.parish === f.parish) && (!f.project || s.projectIds.includes(f.project)) && (!f.service || s.serviceIds.includes(f.service)) && (!f.completion || s.completion === f.completion));

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current).setView([18.15, -77.3], 9);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap contributors" }).addTo(mapRef.current);
        layerRef.current = L.layerGroup().addTo(mapRef.current);
      }
      layerRef.current!.clearLayers();
      for (const s of visible) {
        const m = L.circleMarker([s.lat, s.lng], { radius: 7, color: "#fff", weight: 2, fillColor: COLORS[s.completion], fillOpacity: 0.95 });
        const a = document.createElement("a");
        a.href = `/sites/${s.id}`; a.textContent = `${s.siteCode} – ${s.name}`; a.style.fontWeight = "600";
        const div = document.createElement("div");
        div.append(a, document.createElement("br"), `${s.customer} · ${PARISH_LABEL[s.parish] ?? s.parish} · ${s.completion === "none" ? "no work" : s.completion}`);
        m.bindPopup(div);
        m.addTo(layerRef.current!);
      }
    })();
    return () => { cancelled = true; };
  }, [visible]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Select className="w-48" value={f.customer} onChange={set("customer")} aria-label="Customer"><option value="">All customers</option>{customers.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select className="w-40" value={f.parish} onChange={set("parish")} aria-label="Parish"><option value="">All parishes</option>{PARISHES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select className="w-56" value={f.project} onChange={set("project")} aria-label="Project"><option value="">All projects</option>{projects.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select className="w-48" value={f.service} onChange={set("service")} aria-label="Service"><option value="">All services</option>{services.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select className="w-40" value={f.completion} onChange={set("completion")} aria-label="Completion status"><option value="">Any status</option><option value="completed">Work completed</option><option value="active">Work in progress</option><option value="none">No work orders</option></Select>
        <span className="ml-auto self-center text-xs text-muted-foreground">{visible.length} sites</span>
      </div>
      <div ref={ref} className="h-[560px] rounded-lg border" />
      <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
        {Object.entries(COLORS).map(([k, c]) => <span key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-full border-2 border-white" style={{ background: c }} />{k === "none" ? "No work orders" : k === "active" ? "Work in progress" : "Work completed"}</span>)}
      </div>
    </div>
  );
}
