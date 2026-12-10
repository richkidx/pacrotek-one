import type { Prisma, RateType } from "@prisma/client";
import { prisma, type Tx } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { rateCardSchema, rateVersionSchema } from "../validation";
import { D } from "@/lib/money";
import { addDays, dateOnly } from "@/lib/dates";

export async function listRateCards(ctx: Ctx, f: { rateType?: string; customerId?: string; serviceTypeId?: string } = {}) {
  assertCan(ctx, "ratecards.read");
  return prisma.rateCard.findMany({
    where: {
      ...(f.rateType ? { rateType: f.rateType as RateType } : {}),
      ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.serviceTypeId ? { serviceTypeId: f.serviceTypeId } : {}),
    },
    include: { serviceType: true, customer: { select: { id: true, name: true } }, contract: true, versions: { orderBy: { version: "desc" } } },
    orderBy: [{ rateType: "asc" }, { name: "asc" }],
  });
}

export async function getRateCard(ctx: Ctx, id: string) {
  assertCan(ctx, "ratecards.read");
  const r = await prisma.rateCard.findUnique({ where: { id }, include: { serviceType: true, customer: true, contract: true, versions: { orderBy: { version: "desc" } } } });
  if (!r) throw notFound("Rate card");
  return r;
}

export async function createRateCard(ctx: Ctx, input: z.infer<typeof rateCardSchema>) {
  assertCan(ctx, "ratecards.write");
  const { amount, currency, effectiveFrom, ...card } = input;
  return prisma.$transaction(async (tx) => {
    const rc = await tx.rateCard.create({
      data: {
        ...(card as object),
        versions: { create: { version: 1, amount: D(amount), currency, effectiveFrom: dateOnly(effectiveFrom), changeReason: "Initial rate", createdById: ctx.userId } },
      } as Prisma.RateCardUncheckedCreateInput,
      include: { versions: true },
    });
    await audit(tx, ctx, "ratecard.create", "rate_card", rc.id, { after: rc });
    return rc;
  });
}

/** Add a new price version. The previous open version is end-dated the day before — history is never overwritten. */
export async function addRateVersion(ctx: Ctx, rateCardId: string, input: z.infer<typeof rateVersionSchema>) {
  assertCan(ctx, "ratecards.write");
  return prisma.$transaction(async (tx) => {
    const rc = await tx.rateCard.findUnique({ where: { id: rateCardId }, include: { versions: { orderBy: { version: "desc" } } } });
    if (!rc) throw notFound("Rate card");
    const from = dateOnly(input.effectiveFrom);
    const latest = rc.versions[0];
    if (latest && from <= latest.effectiveFrom) throw new AppError("VALIDATION", "New version must take effect after the current version's effective date");
    if (latest && !latest.effectiveTo) await tx.rateCardVersion.update({ where: { id: latest.id }, data: { effectiveTo: addDays(from, -1) } });
    const v = await tx.rateCardVersion.create({
      data: { rateCardId, version: (latest?.version ?? 0) + 1, amount: D(input.amount), currency: input.currency, effectiveFrom: from, changeReason: input.changeReason, createdById: ctx.userId },
    });
    await audit(tx, ctx, "ratecard.version.create", "rate_card", rateCardId, { before: latest, after: v, reason: input.changeReason });
    return v;
  });
}

export async function verifyRateVersion(ctx: Ctx, versionId: string, decision: "VERIFIED" | "REJECTED") {
  assertCan(ctx, "ratecards.verify");
  const v = await prisma.rateCardVersion.findUnique({ where: { id: versionId } });
  if (!v) throw notFound("Rate version");
  if (v.createdById === ctx.userId) throw new AppError("SELF_APPROVAL", "A different manager must verify a rate you entered");
  const u = await prisma.rateCardVersion.update({ where: { id: versionId }, data: { verification: decision, verifiedById: ctx.userId, verifiedAt: new Date() } });
  await audit(null, ctx, `ratecard.version.${decision.toLowerCase()}`, "rate_card", v.rateCardId, { before: v, after: u });
  return u;
}

export interface RateQuery {
  rateType: RateType; serviceTypeId: string; customerId?: string | null; contractId?: string | null; parish?: string | null;
  bands?: number | null; sectors?: number | null; sites?: number | null; onDate: Date;
}

function inRange(v: number | null | undefined, min: number | null, max: number | null) {
  if (min === null && max === null) return true;
  if (v === null || v === undefined) return false;
  return (min === null || v >= min) && (max === null || v <= max);
}

/**
 * Resolve the applicable rate. Most specific rule wins: contract > customer > default,
 * then parish-specific > any parish, then narrower band/sector ranges. Only the
 * version effective on `onDate` is used. Unverified rates are returned but flagged.
 */
export async function resolveRate(q: RateQuery, tx: Tx = prisma) {
  const cards = await tx.rateCard.findMany({
    where: {
      isActive: true, rateType: q.rateType, serviceTypeId: q.serviceTypeId,
      OR: [{ customerId: null }, ...(q.customerId ? [{ customerId: q.customerId }] : [])],
    },
    include: { versions: { where: { effectiveFrom: { lte: q.onDate }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: q.onDate } }], verification: { not: "REJECTED" } }, orderBy: { version: "desc" }, take: 1 } },
  });
  const candidates = cards
    .filter((c) => c.versions.length > 0)
    .filter((c) => !c.contractId || c.contractId === q.contractId)
    .filter((c) => !c.parish || c.parish === q.parish)
    .filter((c) => inRange(q.bands, c.minBands, c.maxBands) && inRange(q.sectors, c.minSectors, c.maxSectors) && inRange(q.sites, c.minSites, c.maxSites))
    .map((c) => {
      let score = 0;
      if (c.contractId) score += 1000;
      if (c.customerId) score += 100;
      if (c.parish) score += 10;
      if (c.minBands !== null || c.maxBands !== null) score += 2;
      if (c.minSectors !== null || c.maxSectors !== null) score += 2;
      if (c.minSites !== null || c.maxSites !== null) score += 1;
      return { card: c, version: c.versions[0], score };
    })
    .sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best) return null;
  return {
    rateCardId: best.card.id, rateCardName: best.card.name, versionId: best.version.id, version: best.version.version,
    amount: best.version.amount.toFixed(2), currency: best.version.currency, unit: best.card.unit,
    verified: best.version.verification === "VERIFIED",
    warning: best.version.verification === "VERIFIED" ? null : "This rate is pending management verification — confirm before use.",
  };
}
