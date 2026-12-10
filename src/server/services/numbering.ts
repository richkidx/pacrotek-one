import type { Tx } from "../db";

/**
 * Atomic, gap-tolerant document numbering backed by system_settings rows.
 * Uses a single INSERT … ON CONFLICT DO UPDATE … RETURNING, safe under concurrency.
 */
export async function nextNumber(tx: Tx, prefix: string, opts: { year?: number; pad?: number } = {}): Promise<string> {
  const year = opts.year;
  const key = `seq.${prefix}${year ? "." + year : ""}`;
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO system_settings (key, value, description, updated_at)
    VALUES (${key}, '1'::jsonb, 'Document number sequence', now())
    ON CONFLICT (key) DO UPDATE SET value = to_jsonb((system_settings.value #>> '{}')::int + 1), updated_at = now()
    RETURNING (value #>> '{}')::int AS value`;
  const n = rows[0].value;
  const padded = String(n).padStart(opts.pad ?? 5, "0");
  return year ? `${prefix}-${year}-${padded}` : `${prefix}-${padded}`;
}
