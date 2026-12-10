"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Select, Textarea, Alert } from "@/components/ui";
import { cn } from "@/lib/utils";

export async function api<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body !== undefined ? { "Content-Type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message ?? `Request failed (${res.status})`) as Error & { code?: string; details?: unknown };
    err.code = json?.error?.code;
    err.details = json?.error?.details;
    throw err;
  }
  return json.data as T;
}

/** Hook for an action button: handles pending state, errors and refresh. */
export function useAction() {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>, opts: { redirect?: (r: T) => string | null; refresh?: boolean } = {}) => {
    setPending(true);
    setError(null);
    try {
      const r = await fn();
      const to = opts.redirect?.(r);
      if (to) router.push(to);
      else if (opts.refresh !== false) router.refresh();
      return r;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setPending(false);
    }
  };
  return { pending, error, setError, run };
}

export type FieldDef = {
  name: string; label: string; required?: boolean; help?: string; span?: 1 | 2 | 3; placeholder?: string;
  type?: "text" | "email" | "number" | "money" | "date" | "textarea" | "select" | "checkbox" | "tags" | "password";
  options?: Array<[string, string]>; defaultValue?: unknown; min?: number; max?: number; step?: string;
};

function toInitial(f: FieldDef, v: unknown) {
  if (f.type === "checkbox") return Boolean(v ?? f.defaultValue ?? false);
  if (f.type === "tags") return Array.isArray(v) ? v.join(", ") : (v as string) ?? "";
  if (f.type === "date" && typeof v === "string") return v.slice(0, 10);
  return v === null || v === undefined ? (f.defaultValue ?? "") : String(v);
}

/** Generic form that submits JSON to an API endpoint. */
export function EntityForm({ fields, action, method = "POST", initial = {}, submitLabel = "Save", redirectTo, onDone, cols = 2, extra }: {
  fields: FieldDef[]; action: string; method?: "POST" | "PATCH"; initial?: Record<string, unknown>; submitLabel?: string;
  redirectTo?: string; onDone?: () => void; cols?: 1 | 2 | 3; extra?: Record<string, unknown>;
}) {
  const { pending, error, run } = useAction();
  const [values, setValues] = React.useState<Record<string, unknown>>(() => Object.fromEntries(fields.map((f) => [f.name, toInitial(f, initial[f.name])])));
  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, unknown> = { ...extra };
    for (const f of fields) {
      let v = values[f.name];
      if (f.type === "tags") v = String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      else if (f.type === "number") v = v === "" ? null : Number(v);
      else if (f.type !== "checkbox" && v === "") v = null;
      body[f.name] = v;
    }
    await run(() => api<{ id?: string }>(action, method, body), {
      redirect: (r) => (redirectTo ? redirectTo.replace("{id}", (r as { id?: string })?.id ?? "") : null),
    });
    onDone?.();
  };

  const grid = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3" }[cols];
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className={cn("grid grid-cols-1 gap-4", grid)}>
        {fields.map((f) => (
          <div key={f.name} className={cn(f.span === 2 && "sm:col-span-2", f.span === 3 && "sm:col-span-2 lg:col-span-3", f.type === "textarea" && cols > 1 && !f.span && "sm:col-span-2")}>
            {f.type === "checkbox" ? (
              <label className="mt-5 flex items-center gap-2 text-sm">
                <input suppressHydrationWarning type="checkbox" checked={Boolean(values[f.name])} onChange={(e) => set(f.name, e.target.checked)} className="size-4 rounded border-input" />
                {f.label}
              </label>
            ) : (
              <>
                <Label htmlFor={f.name}>{f.label}{f.required && <span className="text-red-600"> *</span>}</Label>
                {f.type === "textarea" ? (
                  <Textarea id={f.name} value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} required={f.required} placeholder={f.placeholder} />
                ) : f.type === "select" ? (
                  <Select id={f.name} value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} required={f.required}>
                    {!f.required && <option value="">—</option>}
                    {f.required && !values[f.name] && <option value="">Select…</option>}
                    {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                ) : (
                  <Input id={f.name} type={f.type === "money" ? "text" : f.type === "tags" ? "text" : f.type ?? "text"} inputMode={f.type === "money" ? "decimal" : undefined}
                    pattern={f.type === "money" ? "-?\\d+(\\.\\d{1,2})?" : undefined} title={f.type === "money" ? "Amount, up to 2 decimals" : undefined}
                    value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} required={f.required} placeholder={f.placeholder ?? (f.type === "tags" ? "Comma separated" : undefined)}
                    min={f.min} max={f.max} step={f.step} />
                )}
                {f.help && <p className="mt-1 text-xs text-muted-foreground">{f.help}</p>}
              </>
            )}
          </div>
        ))}
      </div>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}

/** A button that performs an API call, with optional confirmation and reason prompt. */
export function ActionButton({ url, method = "POST", body, label, variant = "default", confirm, reasonPrompt, redirectTo, size = "sm", className }: {
  url: string; method?: string; body?: Record<string, unknown>; label: string; variant?: "default" | "outline" | "destructive" | "success" | "warning" | "ghost";
  confirm?: string; reasonPrompt?: string; redirectTo?: string; size?: "sm" | "default"; className?: string;
}) {
  const { pending, error, run } = useAction();
  const click = async () => {
    let payload = body ?? {};
    if (reasonPrompt) {
      const reason = window.prompt(reasonPrompt);
      if (!reason) return;
      payload = { ...payload, reason, comment: reason };
    } else if (confirm && !window.confirm(confirm)) return;
    await run(() => api(url, method, payload), { redirect: () => redirectTo ?? null });
  };
  return (
    <span className={cn("inline-flex flex-col items-end", className)}>
      <Button variant={variant} size={size} onClick={click} disabled={pending}>{pending ? "Working…" : label}</Button>
      {error && <span className="mt-1 max-w-xs text-right text-xs text-red-600">{error}</span>}
    </span>
  );
}
