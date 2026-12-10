import { prisma, type Tx } from "../db";
import { AppError } from "../errors";
import { D, round2, toBase, type CurrencyCode } from "@/lib/money";
import type { Prisma } from "@prisma/client";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";
import { dateOnly } from "@/lib/dates";

/**
 * Exchange rates are stored as JMD per 1 unit of foreign currency, effective by
 * date. The rate used for any transaction is the latest rate on or before the
 * transaction date. JMD is the base/reporting currency.
 */
export async function getRateToBase(currency: CurrencyCode, onDate: Date, tx: Tx = prisma): Promise<{ rate: Prisma.Decimal; date: Date }> {
  if (currency === "JMD") return { rate: D(1), date: onDate };
  const r = await tx.exchangeRate.findFirst({
    where: { fromCurrency: currency, toCurrency: "JMD", effectiveDate: { lte: onDate } },
    orderBy: { effectiveDate: "desc" },
  });
  if (!r) throw new AppError("FX_RATE_MISSING", `No ${currency}→JMD exchange rate on or before ${onDate.toISOString().slice(0, 10)}. Add one under Finance › Exchange rates.`);
  return { rate: r.rate, date: r.effectiveDate };
}

/** Returns the fields every monetary record stores: rate, rate date and base equivalent. */
export async function fxFields(amount: Prisma.Decimal | string | number, currency: CurrencyCode, onDate: Date, tx: Tx = prisma) {
  const { rate, date } = await getRateToBase(currency, onDate, tx);
  return { exchangeRate: rate, exchangeRateDate: date, base: toBase(amount, rate) };
}

/** Convert an amount between any two currencies via JMD, using latest rates. */
export async function convert(amount: Prisma.Decimal | string | number, from: CurrencyCode, to: CurrencyCode, onDate: Date = new Date(), tx: Tx = prisma) {
  if (from === to) return round2(amount);
  const a = await getRateToBase(from, onDate, tx);
  const b = await getRateToBase(to, onDate, tx);
  return round2(D(amount).times(a.rate).div(b.rate));
}

export async function listRates() {
  return prisma.exchangeRate.findMany({ orderBy: [{ effectiveDate: "desc" }, { fromCurrency: "asc" }], take: 200 });
}

export async function upsertRate(ctx: Ctx, input: { fromCurrency: CurrencyCode; rate: string; effectiveDate: string; source?: string }) {
  assertCan(ctx, "fx.write");
  if (input.fromCurrency === "JMD") throw new AppError("VALIDATION", "JMD is the base currency");
  if (D(input.rate).lte(0)) throw new AppError("VALIDATION", "Rate must be positive");
  const effectiveDate = dateOnly(input.effectiveDate);
  const row = await prisma.exchangeRate.upsert({
    where: { fromCurrency_toCurrency_effectiveDate: { fromCurrency: input.fromCurrency, toCurrency: "JMD", effectiveDate } },
    create: { fromCurrency: input.fromCurrency, toCurrency: "JMD", rate: D(input.rate), effectiveDate, source: input.source ?? "MANUAL" },
    update: { rate: D(input.rate), source: input.source ?? "MANUAL" },
  });
  await audit(null, ctx, "fx.upsert", "exchange_rate", row.id, { after: row });
  return row;
}
