import { describe, it, expect, beforeAll, vi } from "vitest";
import { authenticator } from "otplib";
import { prisma, resetDb, userCtx } from "../helpers";

// Configure before the session module is loaded (it reads MFA_REQUIRED_ROLES at import time).
process.env.MFA_REQUIRED_ROLES = "FINANCE_OFFICER";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Map() }));

beforeAll(resetDb);

describe("sessions and MFA", () => {
  it("requires enrolment for configured roles, and challenges enrolled users", async () => {
    const { createSession, loadSessionByToken, mfaRequiredFor } = await import("@/server/auth/session");
    const { encryptSecret, generateMfaSecret } = await import("@/server/auth/mfa");
    expect(mfaRequiredFor(["FINANCE_OFFICER"])).toBe(true);
    expect(mfaRequiredFor(["OPERATIONS_MANAGER"])).toBe(false);

    const fin = await userCtx("FINANCE_OFFICER");
    const s1 = await createSession(fin.userId, true, {});
    expect((await loadSessionByToken(s1.token))?.mfaEnrollRequired).toBe(true);

    const ops = await userCtx("OPERATIONS_MANAGER");
    const s2 = await createSession(ops.userId, true, {});
    const l2 = await loadSessionByToken(s2.token);
    expect(l2?.mfaEnrollRequired).toBe(false);
    expect(l2?.ctx.permissions.has("workorders.override")).toBe(true);
    expect(l2?.ctx.permissions.has("invoices.write")).toBe(false);

    // Enrolled user: a fresh login session is MFA-pending until the code is verified.
    const secret = generateMfaSecret();
    await prisma.user.update({ where: { id: fin.userId }, data: { mfaEnabled: true, mfaSecret: encryptSecret(secret) } });
    const s3 = await createSession(fin.userId, false, {});
    const l3 = await loadSessionByToken(s3.token);
    expect(l3).toMatchObject({ mfaPending: true, mfaEnrollRequired: false });
    expect(authenticator.check(authenticator.generate(secret), secret)).toBe(true);
  });

  it("expires idle sessions and sessions of deactivated users; stores only token hashes", async () => {
    const { createSession, loadSessionByToken } = await import("@/server/auth/session");
    const u = await userCtx("PROJECT_MANAGER");
    const s = await createSession(u.userId, true, {});
    expect(await prisma.session.count({ where: { tokenHash: s.token } })).toBe(0);
    await prisma.session.updateMany({ where: { userId: u.userId }, data: { lastSeenAt: new Date(Date.now() - 1000 * 60 * 60 * 24) } });
    expect(await loadSessionByToken(s.token)).toBeNull();

    const s2 = await createSession(u.userId, true, {});
    await prisma.user.update({ where: { id: u.userId }, data: { isActive: false } });
    expect(await loadSessionByToken(s2.token)).toBeNull();
  });
});
