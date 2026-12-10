import { Prisma } from "@prisma/client";

/**
 * All monetary arithmetic uses arbitrary-precision decimals (decimal.js via
 * Prisma.Decimal). Never use JavaScript floating point for money.
 */
export const Dec = Prisma.Decimal;
export type Dec = Prisma.Decimal;
export type DecLike = Prisma.Decimal | number | string;

export const CURRENCIES = ["JMD", "USD", "EUR"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];
export const BASE_CURRENCY: CurrencyCode = "JMD";

export function D(v: DecLike | null | undefined): Prisma.Decimal {
  if (v === null || v === undefined || v === "") return new Dec(0);
  return new Dec(v);
}

/** Round half-up to 2 decimal places (cents). */
export function round2(v: DecLike): Prisma.Decimal {
  return D(v).toDecimalPlaces(2, Dec.ROUND_HALF_UP);
}

export function sum(values: Array<DecLike | null | undefined>): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, v) => acc.plus(D(v)), new Dec(0));
}

/** Convert an amount in `currency` to JMD using a rate quoted as JMD per 1 unit. */
export function toBase(amount: DecLike, rateToBase: DecLike): Prisma.Decimal {
  return round2(D(amount).times(D(rateToBase)));
}

/** Convert a JMD base amount into a display currency. */
export function fromBase(baseAmount: DecLike, rateToBase: DecLike): Prisma.Decimal {
  const r = D(rateToBase);
  if (r.lte(0)) throw new Error("Exchange rate must be positive");
  return round2(D(baseAmount).div(r));
}

/** Line total = qty × unit price, rounded to cents. */
export function lineTotal(qty: DecLike, unitPrice: DecLike): Prisma.Decimal {
  return round2(D(qty).times(D(unitPrice)));
}

/** Tax for a line, rounded per line (configurable rate, e.g. GCT 0.15). */
export function lineTax(net: DecLike, taxRate: DecLike): Prisma.Decimal {
  return round2(D(net).times(D(taxRate)));
}

/** Margin as a percentage (0–100) with 1 dp; null when revenue is zero. */
export function marginPct(profit: DecLike, revenue: DecLike): number | null {
  const r = D(revenue);
  if (r.isZero()) return null;
  return D(profit).div(r).times(100).toDecimalPlaces(1, Dec.ROUND_HALF_UP).toNumber();
}

/** Guard: refuse to add amounts in different currencies. */
export function sumSameCurrency(rows: Array<{ amount: DecLike; currency: string }>): {
  amount: Prisma.Decimal;
  currency: string | null;
} {
  if (rows.length === 0) return { amount: new Dec(0), currency: null };
  const c = rows[0].currency;
  for (const r of rows) {
    if (r.currency !== c) throw new Error(`Cannot add ${r.currency} to ${c} without conversion`);
  }
  return { amount: sum(rows.map((r) => r.amount)), currency: c };
}

const SYMBOL: Record<string, string> = { JMD: "J$", USD: "US$", EUR: "€" };

export function formatMoney(v: DecLike | null | undefined, currency: string = "JMD", opts?: { compact?: boolean; whole?: boolean }): string {
  if (v === null || v === undefined) return "—";
  const n = D(v);
  if (opts?.compact) {
    const abs = n.abs();
    const sign = n.isNeg() ? "-" : "";
    if (abs.gte(1_000_000)) return `${sign}${SYMBOL[currency] ?? currency}${abs.div(1_000_000).toFixed(2)}M`;
    if (abs.gte(1_000)) return `${sign}${SYMBOL[currency] ?? currency}${abs.div(1_000).toFixed(1)}K`;
  }
  const fixed = n.toFixed(opts?.whole ? 0 : 2);
  const [int, frac] = fixed.replace("-", "").split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const neg = n.isNeg() && !/^-?0(\.0+)?$/.test(fixed);
  return `${neg ? "-" : ""}${SYMBOL[currency] ?? currency + " "}${grouped}${frac ? `.${frac}` : ""}`;
}

/** Serialize Decimals to strings for JSON responses. */
export function money(v: DecLike | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  return D(v).toFixed(2);
}
