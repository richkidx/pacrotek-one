import { redirect, notFound as nextNotFound } from "next/navigation";
import { getSession } from "./auth/session";
import type { Ctx } from "./auth/context";
import { can } from "./auth/context";
import { AppError } from "./errors";
import type { PermissionKey } from "./auth/permissions";

/** Server-component guard: returns a fully authenticated context or redirects. */
export async function pageCtx(...perms: PermissionKey[]): Promise<Ctx> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mfaPending) redirect("/login/mfa");
  if (s.mfaEnrollRequired) redirect("/account/security?enroll=1");
  if (perms.length && !perms.some((p) => can(s.ctx, p))) redirect("/forbidden");
  return s.ctx;
}

/** Run a service call from a page; maps NOT_FOUND / FORBIDDEN to the proper screens. */
export async function load<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") nextNotFound();
    if (e instanceof AppError && e.code === "FORBIDDEN") redirect("/forbidden");
    throw e;
  }
}
