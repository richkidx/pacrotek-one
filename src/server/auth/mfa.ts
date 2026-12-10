import { authenticator } from "otplib";
import QRCode from "qrcode";
import crypto from "node:crypto";

authenticator.options = { window: 1 };

/** MFA secrets are encrypted at rest with AES-256-GCM using SESSION_SECRET-derived key. */
function key(): Buffer {
  const s = process.env.MFA_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not configured");
  return crypto.createHash("sha256").update(s).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decryptSecret(blob: string): string {
  const [iv, tag, enc] = blob.split(".").map((p) => Buffer.from(p, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export function generateMfaSecret(): string {
  return authenticator.generateSecret();
}

export function verifyTotp(token: string, secret: string): boolean {
  return authenticator.check(token.replace(/\s/g, ""), secret);
}

export async function mfaQrDataUrl(email: string, secret: string): Promise<string> {
  return QRCode.toDataURL(authenticator.keyuri(email, "PACROTEK ONE", secret));
}
