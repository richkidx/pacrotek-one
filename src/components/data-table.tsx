"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Download, Search } from "lucide-react";
import { Button, Input, Select, Badge } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { STATUS_TONE } from "@/lib/constants";
import { titleCase, cn } from "@/lib/utils";

export interface Col {
  key: string;            // dot path supported: "customer.name"
  label: string;
  type?: "text" | "money" | "date" | "badge" | "pct" | "number";
  currencyKey?: string;   // for money: row field holding the currency (default "currency"); or fixed "JMD"
  currency?: string;
  link?: string;          // template e.g. "/work-orders/{id}"
  labelKey?: string;      // for badge: optional display label path
  align?: "right";
  hideBelow?: "md" | "lg";
}

export interface Filter { key: string; label: string; options: Array<[string, string]> }

const get = (o: Record<string, unknown>, path: string): unknown => path.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o);
const fill = (tpl: string, row: Record<string, unknown>) => tpl.replace(/\{([\w.]+)\}/g, (_, k) => String(get(row, k) ?? ""));

function render(c: Col, row: Record<string, unknown>) {
  const v = get(row, c.key);
  switch (c.type) {
    case "money": {
      const cur = c.currency ?? String(get(row, c.currencyKey ?? "currency") ?? "JMD");
      return v === null || v === undefined ? "—" : <span className={cn("num", Number(v) < 0 && "text-red-600")}>{formatMoney(String(v), cur)}</span>;
    }
    case "date": return <span className="num">{formatDate(v as string)}</span>;
    case "pct": return v === null || v === undefined ? "—" : <span className="num">{String(v)}%</span>;
    case "number": return <span className="num">{v === null || v === undefined ? "—" : String(v)}</span>;
    case "badge": {
      if (!v) return "—";
      const label = c.labelKey ? String(get(row, c.labelKey)) : titleCase(String(v));
      return <Badge tone={STATUS_TONE[String(v)] ?? "gray"}>{label}</Badge>;
    }
    default: return v === null || v === undefined || v === "" ? <span className="text-muted-foreground">—</span> : String(Array.isArray(v) ? v.join(", ") : v);
  }
}

function csvValue(c: Col, row: Record<string, unknown>) {
  const v = get(row, c.key);
  if (v === null || v === undefined) return "";
  const s = c.type === "badge" && c.labelKey ? String(get(row, c.labelKey)) : String(Array.isArray(v) ? v.join("; ") : v);
  const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function DataTable({ rows, columns, filters = [], exportName, pageSize = 50, searchKeys, emptyText = "No records found.", initialSort }: {
  rows: Record<string, unknown>[]; columns: Col[]; filters?: Filter[]; exportName?: string; pageSize?: number; searchKeys?: string[]; emptyText?: string; initialSort?: { key: string; dir: 1 | -1 };
}) {
  const [q, setQ] = React.useState("");
  const [fv, setFv] = React.useState<Record<string, string>>({});
  const [sort, setSort] = React.useState<{ key: string; dir: 1 | -1 } | null>(initialSort ?? null);
  const [page, setPage] = React.useState(0);
  const keys = searchKeys ?? columns.filter((c) => !c.type || c.type === "text" || c.type === "badge").map((c) => c.key);

  const filtered = React.useMemo(() => {
    let r = rows;
    if (q) {
      const needle = q.toLowerCase();
      r = r.filter((row) => keys.some((k) => String(get(row, k) ?? "").toLowerCase().includes(needle)));
    }
    for (const [k, v] of Object.entries(fv)) if (v) r = r.filter((row) => String(get(row, k) ?? "") === v);
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const numeric = col && ["money", "pct", "number"].includes(col.type ?? "");
      r = [...r].sort((a, b) => {
        const x = get(a, sort.key), y = get(b, sort.key);
        if (numeric) return (Number(x ?? -Infinity) - Number(y ?? -Infinity)) * sort.dir;
        return String(x ?? "").localeCompare(String(y ?? "")) * sort.dir;
      });
    }
    return r;
  }, [rows, q, fv, sort, columns, keys]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice(page * pageSize, page * pageSize + pageSize);

  const exportCsv = () => {
    const lines = [columns.map((c) => c.label).join(","), ...filtered.map((r) => columns.map((c) => csvValue(c, r)).join(","))];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${exportName ?? "export"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Filter…" className="pl-8" aria-label="Filter rows" />
        </div>
        {filters.map((f) => (
          <Select key={f.key} value={fv[f.key] ?? ""} onChange={(e) => { setFv({ ...fv, [f.key]: e.target.value }); setPage(0); }} className="w-auto min-w-[140px]" aria-label={f.label}>
            <option value="">{f.label}: all</option>
            {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        ))}
        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span className="num">{filtered.length} record{filtered.length === 1 ? "" : "s"}</span>
          <Button variant="outline" size="sm" onClick={exportCsv}><Download /> CSV</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={cn("whitespace-nowrap px-3 py-2 text-left font-medium", (c.type === "money" || c.type === "pct" || c.type === "number" || c.align === "right") && "text-right", c.hideBelow === "md" && "hidden md:table-cell", c.hideBelow === "lg" && "hidden lg:table-cell")}>
                  <button suppressHydrationWarning className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort(sort?.key === c.key ? { key: c.key, dir: (sort.dir * -1) as 1 | -1 } : { key: c.key, dir: 1 })}>
                    {c.label}
                    {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">{emptyText}</td></tr>}
            {visible.map((row, i) => (
              <tr key={String(row.id ?? i)} className="border-t hover:bg-muted/40">
                {columns.map((c, ci) => {
                  const content = render(c, row);
                  return (
                    <td key={c.key} className={cn("px-3 py-2 align-middle", (c.type === "money" || c.type === "pct" || c.type === "number" || c.align === "right") && "text-right", c.hideBelow === "md" && "hidden md:table-cell", c.hideBelow === "lg" && "hidden lg:table-cell", ci === 0 && "font-medium")}>
                      {c.link ? <Link href={fill(c.link, row)} className="text-primary hover:underline">{content}</Link> : content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-end gap-2 text-xs">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="num">Page {page + 1} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
