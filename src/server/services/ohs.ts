/**
 * OHS document library: controlled safety documents with version history,
 * review/expiry dates, links to sites/projects/work orders/employees and
 * full-text search (title, number, description, tags and the file's text).
 *
 * Access (enforced here, not only in the UI):
 *  - ohs.read          list, search and open non-confidential documents
 *  - ohs.confidential  also see confidential documents (incidents, medical, personal)
 *  - ohs.write         upload, revise, edit and archive (confidential ones also need ohs.confidential)
 * Documents are never hard-deleted; versions are append-only (DB trigger).
 */
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, can, type Ctx } from "../auth/context";
import { AppError } from "../errors";
import { audit } from "../audit";
import { nextNumber } from "./numbering";
import { storeDocument, validateUpload, signDocumentUrl } from "../storage";
import { extractText } from "../text-extract";
import { OHS_TYPE_KEYS, OHS_DUE_DAYS, ohsTypeCode } from "@/lib/ohs";
import { isoDateJm, dateOnly } from "@/lib/dates";

export const OHS_ENTITY = "ohs_document";

const optId = z.string().trim().max(64).nullish().transform((v) => v || null); // "" from empty selects = none
const optDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullish().or(z.literal("")).transform((v) => (v ? v : null));
export const ohsMetaSchema = z.object({
  title: z.string().trim().min(3).max(200),
  type: z.enum(OHS_TYPE_KEYS),
  description: z.string().trim().max(4000).nullish().transform((v) => v || null),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]),
  confidential: z.boolean().default(false),
  siteId: optId, projectId: optId, workOrderId: optId, employeeId: optId, ownerId: optId,
  effectiveDate: optDate, reviewDate: optDate,
}).refine((m) => !m.effectiveDate || !m.reviewDate || m.reviewDate >= m.effectiveDate, { message: "Review/expiry date must be on or after the effective date", path: ["reviewDate"] });
export type OhsMeta = z.infer<typeof ohsMetaSchema>;

export const ohsFiltersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.enum(OHS_TYPE_KEYS).optional().catch(undefined),
  status: z.enum(["ACTIVE", "ARCHIVED", "ALL"]).optional().catch(undefined),
  siteId: z.string().optional(), projectId: z.string().optional(),
  review: z.enum(["overdue", "due"]).optional().catch(undefined),
});
export type OhsFilters = z.infer<typeof ohsFiltersSchema>;

/** Parse "a, b; c" or an array into lower-case unique tags. */
export function parseTags(v: unknown): string[] {
  const parts = Array.isArray(v) ? v.map(String) : String(v ?? "").split(/[,;\n]/);
  return [...new Set(parts.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
}

function canSee(ctx: Ctx, doc: { confidential: boolean }) {
  return can(ctx, "ohs.read") && (!doc.confidential || can(ctx, "ohs.confidential"));
}
function assertCanWrite(ctx: Ctx, confidential: boolean) {
  assertCan(ctx, "ohs.write");
  if (confidential && !can(ctx, "ohs.confidential")) throw new AppError("FORBIDDEN", "Confidential OHS documents need the OHS confidential permission");
}

async function checkLinks(m: Pick<OhsMeta, "siteId" | "projectId" | "workOrderId" | "employeeId" | "ownerId">) {
  const checks: Array<[string | null, () => Promise<unknown>, string]> = [
    [m.siteId, () => prisma.site.findFirst({ where: { id: m.siteId!, deletedAt: null }, select: { id: true } }), "Site"],
    [m.projectId, () => prisma.project.findFirst({ where: { id: m.projectId!, deletedAt: null }, select: { id: true } }), "Project"],
    [m.workOrderId, () => prisma.workOrder.findFirst({ where: { id: m.workOrderId!, deletedAt: null }, select: { id: true } }), "Work order"],
    [m.employeeId, () => prisma.employee.findFirst({ where: { id: m.employeeId! }, select: { id: true } }), "Employee"],
    [m.ownerId, () => prisma.user.findFirst({ where: { id: m.ownerId! }, select: { id: true } }), "Owner"],
  ];
  for (const [id, find, label] of checks) if (id && !(await find())) throw new AppError("VALIDATION", `${label} not found`);
}

const metaData = (m: OhsMeta) => ({
  title: m.title, type: m.type, description: m.description, tags: m.tags, confidential: m.confidential,
  siteId: m.siteId, projectId: m.projectId, workOrderId: m.workOrderId, employeeId: m.employeeId, ownerId: m.ownerId,
  effectiveDate: m.effectiveDate ? dateOnly(m.effectiveDate) : null, reviewDate: m.reviewDate ? dateOnly(m.reviewDate) : null,
});

type UploadFile = { name: string; type: string; data: Buffer };

async function storeVersionFile(ctx: Ctx, file: UploadFile) {
  validateUpload(file.name, file.type, file.data);
  const text = await extractText(file.type, file.data);
  const doc = await storeDocument(ctx, file, { entityType: OHS_ENTITY, category: "OHS" });
  return { doc, text };
}

/** Upload a new controlled document (version 1). */
export async function createOhsDocument(ctx: Ctx, meta: OhsMeta, file: UploadFile) {
  assertCanWrite(ctx, meta.confidential);
  await checkLinks(meta);
  const { doc, text } = await storeVersionFile(ctx, file);
  try {
    return await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, `OHS-${ohsTypeCode(meta.type)}`, { pad: 4 });
      const o = await tx.ohsDocument.create({ data: { ...metaData(meta), number, contentText: text, createdById: ctx.userId, currentVersion: 1 } });
      await tx.ohsDocumentVersion.create({ data: { ohsDocumentId: o.id, version: 1, documentId: doc.id, textExtracted: !!text, uploadedById: ctx.userId, notes: "Initial version" } });
      await tx.document.update({ where: { id: doc.id }, data: { entityId: o.id } });
      await audit(tx, ctx, "ohs.document.create", OHS_ENTITY, o.id, { after: { number, title: o.title, type: o.type, confidential: o.confidential, file: doc.fileName } });
      return o;
    });
  } catch (e) {
    await prisma.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } }).catch(() => undefined);
    throw e;
  }
}

/** Upload a revised file. Earlier versions stay available. */
export async function addOhsVersion(ctx: Ctx, id: string, file: UploadFile, notes: string | null) {
  const cur = await prisma.ohsDocument.findUnique({ where: { id } });
  if (!cur || !canSee(ctx, cur)) throw new AppError("NOT_FOUND", "OHS document not found");
  assertCanWrite(ctx, cur.confidential);
  if (cur.status === "ARCHIVED") throw new AppError("CONFLICT", "Restore the document before uploading a new version");
  const { doc, text } = await storeVersionFile(ctx, file);
  try {
    return await prisma.$transaction(async (tx) => {
      const version = cur.currentVersion + 1;
      // Optimistic guard against two simultaneous uploads.
      const n = await tx.ohsDocument.updateMany({ where: { id, currentVersion: cur.currentVersion }, data: { currentVersion: version, contentText: text } });
      if (n.count !== 1) throw new AppError("CONFLICT", "Another version was uploaded at the same time – reload and try again");
      await tx.ohsDocumentVersion.create({ data: { ohsDocumentId: id, version, documentId: doc.id, textExtracted: !!text, uploadedById: ctx.userId, notes: notes?.trim().slice(0, 1000) || null } });
      await tx.document.update({ where: { id: doc.id }, data: { entityId: id } });
      await audit(tx, ctx, "ohs.document.version", OHS_ENTITY, id, { before: { version: cur.currentVersion }, after: { version, file: doc.fileName, notes } });
      return { version };
    });
  } catch (e) {
    await prisma.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } }).catch(() => undefined);
    throw e;
  }
}

export async function updateOhsDocument(ctx: Ctx, id: string, meta: OhsMeta) {
  const cur = await prisma.ohsDocument.findUnique({ where: { id }, select: { id: true, number: true, title: true, type: true, description: true, tags: true, confidential: true, siteId: true, projectId: true, workOrderId: true, employeeId: true, ownerId: true, effectiveDate: true, reviewDate: true } });
  if (!cur || !canSee(ctx, cur)) throw new AppError("NOT_FOUND", "OHS document not found");
  assertCanWrite(ctx, cur.confidential || meta.confidential);
  await checkLinks(meta);
  const updated = await prisma.ohsDocument.update({ where: { id }, data: metaData(meta) });
  await audit(null, ctx, "ohs.document.update", OHS_ENTITY, id, { before: cur, after: metaData(meta) });
  return updated;
}

export async function setOhsArchived(ctx: Ctx, id: string, archived: boolean, reason: string) {
  const cur = await prisma.ohsDocument.findUnique({ where: { id } });
  if (!cur || !canSee(ctx, cur)) throw new AppError("NOT_FOUND", "OHS document not found");
  assertCanWrite(ctx, cur.confidential);
  if (reason.trim().length < 3) throw new AppError("VALIDATION", "Give a reason");
  const o = await prisma.ohsDocument.update({ where: { id }, data: archived ? { status: "ARCHIVED", archivedAt: new Date() } : { status: "ACTIVE", archivedAt: null } });
  await audit(null, ctx, archived ? "ohs.document.archive" : "ohs.document.restore", OHS_ENTITY, id, { before: { status: cur.status }, after: { status: o.status }, reason });
  return o;
}

export async function getOhsDocument(ctx: Ctx, id: string) {
  assertCan(ctx, "ohs.read");
  const o = await prisma.ohsDocument.findUnique({
    where: { id },
    include: {
      site: { select: { id: true, siteCode: true, name: true } }, project: { select: { id: true, number: true, name: true } },
      workOrder: { select: { id: true, number: true } }, employee: { select: { id: true, firstName: true, lastName: true } },
      owner: { select: { id: true, name: true } },
      versions: { orderBy: { version: "desc" }, include: { document: { select: { fileName: true, mimeType: true, sizeBytes: true } } } },
    },
  });
  if (!o || !canSee(ctx, o)) throw new AppError("NOT_FOUND", "OHS document not found");
  const uploaders = await prisma.user.findMany({ where: { id: { in: o.versions.map((v) => v.uploadedById).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const names = new Map(uploaders.map((u) => [u.id, u.name]));
  const { contentText, ...rest } = o;
  return { ...rest, hasText: !!contentText, versions: o.versions.map((v) => ({ ...v, uploadedBy: v.uploadedById ? names.get(v.uploadedById) ?? null : null })) };
}

/**
 * Returns a short-lived signed URL for one version after the permission check.
 * Opening a confidential document is written to the audit log.
 */
export async function openOhsVersion(ctx: Ctx, id: string, version?: number) {
  const o = await prisma.ohsDocument.findUnique({ where: { id }, select: { id: true, confidential: true, currentVersion: true } });
  if (!o || !canSee(ctx, o)) throw new AppError("NOT_FOUND", "OHS document not found");
  const v = await prisma.ohsDocumentVersion.findUnique({ where: { ohsDocumentId_version: { ohsDocumentId: id, version: version ?? o.currentVersion } } });
  if (!v) throw new AppError("NOT_FOUND", "Version not found");
  await audit(null, ctx, "ohs.document.open", OHS_ENTITY, id, { after: { version: v.version, confidential: o.confidential } });
  return signDocumentUrl(v.documentId, 120);
}

/** True if the caller may open this stored file as an OHS document (used by the generic document URL route). */
export async function canOpenOhsFile(ctx: Ctx, documentId: string) {
  const v = await prisma.ohsDocumentVersion.findUnique({ where: { documentId }, include: { ohsDocument: { select: { confidential: true } } } });
  return !!v && canSee(ctx, v.ohsDocument);
}

export type OhsSearchHit = Awaited<ReturnType<typeof searchOhsDocuments>>["rows"][number];

/** Turn free text into a safe prefix-matching tsquery: "harness insp" → "harness:* & insp:*". */
export function toPrefixQuery(q: string): string | null {
  const tokens = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
  return tokens.length ? tokens.map((t) => `${t}:*`).join(" & ") : null;
}

export async function searchOhsDocuments(ctx: Ctx, f: OhsFilters, limit = 200) {
  assertCan(ctx, "ohs.read");
  const today = isoDateJm();
  const conds: Prisma.Sql[] = [];
  if (!can(ctx, "ohs.confidential")) conds.push(Prisma.sql`d.confidential = false`);
  const status = f.status ?? "ACTIVE";
  if (status !== "ALL") conds.push(Prisma.sql`d.status = ${status}::"OhsDocStatus"`);
  if (f.type) conds.push(Prisma.sql`d.type = ${f.type}::"OhsDocType"`);
  if (f.siteId) conds.push(Prisma.sql`d.site_id = ${f.siteId}`);
  if (f.projectId) conds.push(Prisma.sql`d.project_id = ${f.projectId}`);
  if (f.review === "overdue") conds.push(Prisma.sql`d.review_date < ${today}::date`);
  if (f.review === "due") conds.push(Prisma.sql`d.review_date >= ${today}::date AND d.review_date <= ${today}::date + ${OHS_DUE_DAYS}::int`);

  const q = f.q?.trim() || "";
  const tsq = q ? toPrefixQuery(q) : null;
  let hits: Array<{ id: string; snippet: string | null }>;
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    // Whole-word prefixes OR English stems (see the search_vector trigger).
    const tsQuery = Prisma.sql`(to_tsquery('simple', ${tsq}) || to_tsquery('english', ${tsq}))`;
    const match = tsq
      ? Prisma.sql`(d.search_vector @@ ${tsQuery} OR d.number ILIKE ${like} OR d.title ILIKE ${like})`
      : Prisma.sql`(d.number ILIKE ${like} OR d.title ILIKE ${like})`;
    const where = Prisma.join([...conds, match], " AND ");
    const rank = tsq ? Prisma.sql`ts_rank(d.search_vector, ${tsQuery})` : Prisma.sql`0`;
    // Rank and limit first; build highlighted snippets only for the rows returned.
    hits = await prisma.$queryRaw<Array<{ id: string; snippet: string | null }>>`
      SELECT r.id,
        CASE WHEN ${tsq}::text IS NULL THEN NULL ELSE ts_headline('simple', left(coalesce(o.content_text, o.description, ''), 200000),
          to_tsquery('simple', coalesce(${tsq}::text, '')) || to_tsquery('english', coalesce(${tsq}::text, '')),
          'MaxWords=28, MinWords=10, MaxFragments=2, FragmentDelimiter=" … ", StartSel=⟦, StopSel=⟧') END AS snippet
      FROM (
        SELECT d.id, ${rank} + CASE WHEN d.number ILIKE ${like} OR d.title ILIKE ${like} THEN 1 ELSE 0 END AS score, d.updated_at
        FROM ohs_documents d WHERE ${where}
        ORDER BY score DESC, d.updated_at DESC LIMIT ${limit}
      ) r JOIN ohs_documents o ON o.id = r.id
      ORDER BY r.score DESC, r.updated_at DESC`;
  } else {
    const where = conds.length ? Prisma.join(conds, " AND ") : Prisma.sql`true`;
    hits = await prisma.$queryRaw<Array<{ id: string; snippet: string | null }>>`
      SELECT d.id, NULL::text AS snippet FROM ohs_documents d WHERE ${where} ORDER BY d.updated_at DESC LIMIT ${limit}`;
  }
  const docs = await prisma.ohsDocument.findMany({
    where: { id: { in: hits.map((h) => h.id) } },
    select: {
      id: true, number: true, title: true, type: true, description: true, tags: true, status: true, confidential: true, currentVersion: true,
      reviewDate: true, effectiveDate: true, updatedAt: true,
      site: { select: { id: true, siteCode: true } }, project: { select: { id: true, number: true } }, owner: { select: { name: true } },
    },
  });
  const byId = new Map(docs.map((d) => [d.id, d]));
  const rows = hits.flatMap((h) => {
    const d = byId.get(h.id);
    // Keep only snippets that actually contain a highlighted match.
    return d ? [{ ...d, snippet: h.snippet && h.snippet.includes("⟦") ? h.snippet : null }] : [];
  });
  return { rows, today };
}

/** Headline numbers for the library page (respecting confidentiality). */
export async function ohsSummary(ctx: Ctx) {
  assertCan(ctx, "ohs.read");
  const today = dateOnly(isoDateJm());
  const due = new Date(today); due.setUTCDate(due.getUTCDate() + OHS_DUE_DAYS);
  const base: Prisma.OhsDocumentWhereInput = { status: "ACTIVE", ...(can(ctx, "ohs.confidential") ? {} : { confidential: false }) };
  const [active, overdue, dueSoon] = await Promise.all([
    prisma.ohsDocument.count({ where: base }),
    prisma.ohsDocument.count({ where: { ...base, reviewDate: { lt: today } } }),
    prisma.ohsDocument.count({ where: { ...base, reviewDate: { gte: today, lte: due } } }),
  ]);
  return { active, overdue, dueSoon };
}
