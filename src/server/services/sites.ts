import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";
import { notFound } from "../errors";
import { z } from "zod";
import { siteSchema } from "../validation";
import { PARISHES } from "@/lib/constants";

export async function listSites(ctx: Ctx, f: { customerId?: string; parish?: string; projectId?: string; q?: string } = {}) {
  assertCan(ctx, "sites.read");
  return prisma.site.findMany({
    where: {
      deletedAt: null,
      ...(f.customerId ? { customerId: f.customerId } : {}),
      ...(f.parish ? { parish: f.parish as never } : {}),
      ...(f.projectId ? { projects: { some: { projectId: f.projectId } } } : {}),
      ...(f.q ? { OR: [{ siteCode: { contains: f.q, mode: "insensitive" } }, { name: { contains: f.q, mode: "insensitive" } }] } : {}),
    },
    include: {
      customer: { select: { id: true, name: true } },
      workOrders: { where: { deletedAt: null }, select: { id: true, operationalStatus: true, serviceTypeId: true }, orderBy: { createdAt: "desc" } },
    },
    orderBy: { siteCode: "asc" },
  });
}

export async function getSite(ctx: Ctx, id: string) {
  assertCan(ctx, "sites.read");
  const s = await prisma.site.findFirst({
    where: { id, deletedAt: null },
    include: {
      customer: true, sectors: { orderBy: { sectorNumber: "asc" } }, projects: { include: { project: true } },
      workOrders: { where: { deletedAt: null }, include: { serviceType: true, team: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!s) throw notFound("Site");
  return s;
}

export async function createSite(ctx: Ctx, input: z.infer<typeof siteSchema>) {
  assertCan(ctx, "sites.write");
  const s = await prisma.site.create({ data: input as never });
  await audit(null, ctx, "site.create", "site", s.id, { after: s });
  return s;
}

export async function updateSite(ctx: Ctx, id: string, input: Partial<z.infer<typeof siteSchema>>) {
  assertCan(ctx, "sites.write");
  const before = await prisma.site.findFirst({ where: { id, deletedAt: null } });
  if (!before) throw notFound("Site");
  const s = await prisma.site.update({ where: { id }, data: input as never });
  await audit(null, ctx, "site.update", "site", id, { before, after: s });
  return s;
}

const PARISH_LOOKUP = new Map<string, string>(
  PARISHES.flatMap(([k, label]) => [[k, k], [label.toUpperCase(), k], [label.toUpperCase().replace(/\./g, ""), k], [k.replace("_", " "), k]]),
);

export function normaliseParish(v: unknown): string | null {
  if (!v) return null;
  const s = String(v).trim().toUpperCase().replace(/\s+/g, " ");
  return PARISH_LOOKUP.get(s) ?? PARISH_LOOKUP.get(s.replace(/\./g, "")) ?? PARISH_LOOKUP.get(s.replace(/^SAINT /, "ST ").replace(/ /g, "_")) ?? null;
}

/**
 * Bulk import rows (from CSV/XLSX). Validates every row; upserts by site code.
 * Returns per-row errors without aborting valid rows. Optionally links to a project.
 */
export async function importSites(ctx: Ctx, rows: Record<string, unknown>[], opts: { customerId?: string | null; projectId?: string | null } = {}) {
  assertCan(ctx, "sites.write");
  const results = { created: 0, updated: 0, errors: [] as { row: number; message: string }[] };
  const pick = (r: Record<string, unknown>, ...keys: string[]) => {
    for (const k of Object.keys(r)) if (keys.includes(k.trim().toLowerCase().replace(/[\s_]+/g, ""))) return r[k];
    return undefined;
  };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const parsed = siteSchema.safeParse({
      siteCode: String(pick(r, "siteid", "sitecode", "code") ?? "").trim(),
      name: String(pick(r, "sitename", "name") ?? "").trim(),
      parish: normaliseParish(pick(r, "parish")),
      latitude: pick(r, "latitude", "lat") ?? null,
      longitude: pick(r, "longitude", "lon", "lng", "long") ?? null,
      address: (pick(r, "address", "siteaddress") as string) ?? null,
      siteType: (pick(r, "sitetype", "type") as string) ?? null,
      towerType: (pick(r, "towertype") as string) ?? null,
      towerHeightM: pick(r, "towerheight", "towerheightm", "height") ?? null,
      technologies: String(pick(r, "technology", "technologies") ?? "").split(/[,;/]/).map((s) => s.trim()).filter(Boolean),
      frequencyBands: String(pick(r, "bands", "frequencybands") ?? "").split(/[,;/]/).map((s) => s.trim()).filter(Boolean),
      customerId: opts.customerId ?? null,
    });
    if (!parsed.success) {
      results.errors.push({ row: i + 2, message: parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
      continue;
    }
    const existing = await prisma.site.findUnique({ where: { siteCode: parsed.data.siteCode } });
    const site = existing
      ? await prisma.site.update({ where: { id: existing.id }, data: parsed.data as never })
      : await prisma.site.create({ data: parsed.data as never });
    existing ? results.updated++ : results.created++;
    if (opts.projectId) await prisma.projectSite.upsert({ where: { projectId_siteId: { projectId: opts.projectId, siteId: site.id } }, create: { projectId: opts.projectId, siteId: site.id }, update: {} });
  }
  await audit(null, ctx, "site.import", "site", null, { after: { created: results.created, updated: results.updated, errors: results.errors.length, projectId: opts.projectId } });
  return results;
}

export const _test = { normaliseParish, z };
