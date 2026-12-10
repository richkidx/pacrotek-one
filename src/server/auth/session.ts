import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { prisma } from "../db";
import type { Ctx } from "./context";
import { AppError } from "../errors";

export const SESSION_COOKIE = "p1_session";
const TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || 12);
const IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES || 120);

export function hashToken(t: string): string {
  return crypto.createHash("sha256").update(t).digest("hex");
}

export async function createSession(userId: string, mfaVerified: boolean, meta: { ip?: string | null; userAgent?: string | null }) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_HOURS * 3600_000);
  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId, mfaVerified, ip: meta.ip ?? null, userAgent: meta.userAgent ?? null, expiresAt },
  });
  return { token, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/", expires: expiresAt,
  });
}

export async function clearSession() {
  const jar = await cookies();
  const t = jar.get(SESSION_COOKIE)?.value;
  if (t) await prisma.session.deleteMany({ where: { tokenHash: hashToken(t) } });
  jar.delete(SESSION_COOKIE);
}

type SessionLookup = { ctx: Ctx; mfaPending: boolean; mfaEnrollRequired: boolean; sessionId: string };

const MFA_REQUIRED_ROLES = (process.env.MFA_REQUIRED_ROLES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
/** True when any of the roles is configured (MFA_REQUIRED_ROLES) to require MFA. */
export function mfaRequiredFor(roles: string[]) {
  return roles.some((r) => MFA_REQUIRED_ROLES.includes(r));
}

export async function loadSessionByToken(token: string | undefined, ip?: string | null): Promise<SessionLookup | null> {
  if (!token) return null;
  const s = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } },
    },
  });
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() < now || now - s.lastSeenAt.getTime() > IDLE_MINUTES * 60_000 || !s.user.isActive) {
    await prisma.session.delete({ where: { id: s.id } }).catch(() => {});
    return null;
  }
  // Touch at most once a minute to limit writes.
  if (now - s.lastSeenAt.getTime() > 60_000) {
    await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  const roles = s.user.roles.map((r) => r.role.key);
  const permissions = new Set(s.user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)));
  const ctx: Ctx = {
    userId: s.user.id, name: s.user.name, email: s.user.email, roles, permissions,
    customerId: s.user.customerId, employeeId: s.user.employeeId, ip,
  };
  const mfaPending = s.user.mfaEnabled && !s.mfaVerified;
  const mfaEnrollRequired = !s.user.mfaEnabled && roles.some((r) => MFA_REQUIRED_ROLES.includes(r));
  return { ctx, mfaPending, mfaEnrollRequired, sessionId: s.id };
}

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** For server components / route handlers. Returns null when not fully authenticated. */
export async function getSession(): Promise<SessionLookup | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return loadSessionByToken(token, await clientIp());
}

/** Fully-authenticated context (MFA satisfied) or throws. */
export async function requireCtx(opts: { allowMfaEnrollment?: boolean } = {}): Promise<Ctx> {
  const s = await getSession();
  if (!s) throw new AppError("UNAUTHENTICATED", "Please sign in");
  if (s.mfaPending) throw new AppError("MFA_REQUIRED", "Multi-factor verification required");
  // Roles that must use MFA cannot use the API until they have enrolled.
  if (s.mfaEnrollRequired && !opts.allowMfaEnrollment) throw new AppError("MFA_REQUIRED", "Your role requires multi-factor authentication – enrol under Account security first");
  return s.ctx;
}

export { clientIp };
