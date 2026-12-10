import { AppError } from "../errors";
import type { PermissionKey } from "./permissions";
import { PERMISSIONS } from "./permissions";

export interface Ctx {
  userId: string;
  name: string;
  email: string;
  roles: string[];
  permissions: Set<string>;
  customerId: string | null;
  employeeId: string | null;
  ip?: string | null;
  isSystem?: boolean;
}

export function can(ctx: Ctx, p: PermissionKey): boolean {
  return ctx.isSystem === true || ctx.permissions.has(p);
}

export function canAny(ctx: Ctx, ...ps: PermissionKey[]): boolean {
  return ps.some((p) => can(ctx, p));
}

export function assertCan(ctx: Ctx, ...ps: PermissionKey[]): void {
  if (!canAny(ctx, ...ps)) {
    throw new AppError("FORBIDDEN", `You do not have permission to perform this action (${ps.join(" or ")})`);
  }
}

/** Privileged internal context for background jobs and seeding (never exposed to HTTP). */
export function systemCtx(userId: string): Ctx {
  return {
    userId, name: "System", email: "system@pacrotek.local", roles: ["SYSTEM"],
    permissions: new Set(Object.keys(PERMISSIONS)), customerId: null, employeeId: null, isSystem: true,
  };
}
