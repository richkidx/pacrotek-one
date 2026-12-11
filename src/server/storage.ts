/**
 * Private document storage. Files are stored outside the web root and are only
 * served through short-lived HMAC-signed URLs after a permission check.
 * Local disk driver is operational; an S3-compatible driver can implement the
 * same interface (see docs/DEPLOYMENT.md).
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "./db";
import { AppError } from "./errors";
import type { Ctx } from "./auth/context";
import { audit } from "./audit";

const MAX_BYTES = Number(process.env.UPLOAD_MAX_MB || 15) * 1024 * 1024;
const ALLOWED: Record<string, { ext: string[]; magic: (b: Buffer) => boolean }> = {
  "image/jpeg": { ext: [".jpg", ".jpeg"], magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: [".png"], magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/webp": { ext: [".webp"], magic: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
  "application/pdf": { ext: [".pdf"], magic: (b) => b.subarray(0, 5).toString() === "%PDF-" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: [".xlsx"], magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: [".docx"], magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  "text/csv": { ext: [".csv"], magic: (b) => !b.subarray(0, 512).includes(0) },
};

function dir() {
  return path.resolve(process.env.STORAGE_LOCAL_DIR || "./storage");
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not configured");
  return s;
}

export function validateUpload(fileName: string, mimeType: string, buf: Buffer) {
  if (buf.length === 0) throw new AppError("VALIDATION", "Empty file");
  if (buf.length > MAX_BYTES) throw new AppError("VALIDATION", `File exceeds ${MAX_BYTES / 1024 / 1024} MB`);
  const rule = ALLOWED[mimeType];
  const ext = path.extname(fileName).toLowerCase();
  if (!rule || !rule.ext.includes(ext)) throw new AppError("VALIDATION", "File type not allowed (JPG, PNG, WEBP, PDF, DOCX, XLSX, CSV)");
  if (!rule.magic(buf)) throw new AppError("VALIDATION", "File content does not match its type");
}

export async function storeDocument(ctx: Ctx, file: { name: string; type: string; data: Buffer }, meta: { entityType?: string; entityId?: string; category?: string }) {
  validateUpload(file.name, file.type, file.data);
  const sha256 = crypto.createHash("sha256").update(file.data).digest("hex");
  const key = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}${path.extname(file.name).toLowerCase()}`;
  const full = path.join(dir(), key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, file.data, { mode: 0o600 });
  const doc = await prisma.document.create({
    data: { fileName: path.basename(file.name).replace(/[^\w.\- ]/g, "_").slice(0, 200), mimeType: file.type, sizeBytes: file.data.length, storageKey: key, sha256, uploadedById: ctx.userId, ...meta },
  });
  await audit(null, ctx, "document.upload", "document", doc.id, { after: { fileName: doc.fileName, entityType: meta.entityType, entityId: meta.entityId } });
  return doc;
}

export function signDocumentUrl(id: string, ttlSec = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = crypto.createHmac("sha256", secret()).update(`${id}.${exp}`).digest("base64url");
  return `/api/documents/${id}/download?exp=${exp}&sig=${sig}`;
}

export function verifySignature(id: string, exp: string, sig: string): boolean {
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  const expected = crypto.createHmac("sha256", secret()).update(`${id}.${exp}`).digest("base64url");
  return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

export async function readDocument(storageKey: string): Promise<Buffer> {
  const full = path.join(dir(), storageKey);
  if (!full.startsWith(dir())) throw new AppError("FORBIDDEN", "Invalid path");
  return fs.readFile(full);
}
