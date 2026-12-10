import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { hashPassword, passwordPolicyError } from "../auth/password";
import { addDays, rangesOverlap, todayJm } from "@/lib/dates";

export async function listEmployees(ctx: Ctx) {
  assertCan(ctx, "employees.read");
  const rows = await prisma.employee.findMany({
    where: { deletedAt: null }, orderBy: [{ lastName: "asc" }],
    include: { certifications: true, teamMembers: { include: { team: true } }, supervisor: { select: { firstName: true, lastName: true } } },
  });
  // Confidential compensation fields are removed server-side unless permitted.
  return rows.map((e) => (can(ctx, "employees.confidential") ? e : { ...e, salary: null, payRate: null, emergencyContact: null }));
}

export async function listTeams(ctx: Ctx) {
  assertCan(ctx, "teams.read", "workorders.assign");
  const today = todayJm();
  const teams = await prisma.team.findMany({
    where: { isActive: true }, orderBy: { name: "asc" },
    include: {
      leader: true, members: { include: { employee: { include: { certifications: true } } } },
      assignments: { where: { isActive: true, endDate: { gte: addDays(today, -1) } }, include: { workOrder: { select: { id: true, number: true, scope: true, operationalStatus: true } } }, orderBy: { startDate: "asc" } },
      workOrders: { where: { deletedAt: null, operationalStatus: { in: ["FIELD_WORK_COMPLETED"] } }, select: { id: true, number: true } },
    },
  });
  return teams.map((t) => ({
    ...t,
    busyToday: t.assignments.some((a) => rangesOverlap(a.startDate, a.endDate, today, today) && !["FIELD_WORK_COMPLETED", "REPORT_SUBMITTED", "QA_REVIEW", "CLOSED", "CANCELLED"].includes(a.workOrder?.operationalStatus ?? "")),
    pendingReports: t.workOrders.length,
  }));
}

export async function listVehicles() {
  return prisma.vehicle.findMany({ orderBy: { registration: "asc" }, include: { assignedDriver: { select: { firstName: true, lastName: true } } } });
}

export async function listUsers(ctx: Ctx) {
  assertCan(ctx, "users.manage");
  return prisma.user.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, isActive: true, mfaEnabled: true, lastLoginAt: true, lockedUntil: true, customer: { select: { name: true } }, roles: { include: { role: true } } },
  });
}

export async function createUser(ctx: Ctx, input: { name: string; email: string; password: string; roleKeys: string[]; customerId?: string | null; employeeId?: string | null }) {
  assertCan(ctx, "users.manage");
  const err = passwordPolicyError(input.password);
  if (err) throw new AppError("VALIDATION", err);
  const roles = await prisma.role.findMany({ where: { key: { in: input.roleKeys } } });
  if (roles.length !== input.roleKeys.length) throw new AppError("VALIDATION", "Unknown role");
  if (input.roleKeys.includes("CUSTOMER_PORTAL") && !input.customerId) throw new AppError("VALIDATION", "Customer portal users must be linked to a customer");
  const u = await prisma.user.create({
    data: { name: input.name, email: input.email.toLowerCase(), passwordHash: await hashPassword(input.password), customerId: input.customerId, employeeId: input.employeeId, roles: { create: roles.map((r) => ({ roleId: r.id })) } },
  });
  await audit(null, ctx, "user.create", "user", u.id, { after: { email: u.email, roles: input.roleKeys } });
  return { id: u.id, email: u.email };
}

export async function updateUser(ctx: Ctx, id: string, input: { isActive?: boolean; roleKeys?: string[]; resetMfa?: boolean }) {
  assertCan(ctx, "users.manage");
  const before = await prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } });
  if (!before) throw notFound("User");
  if (id === ctx.userId && input.isActive === false) throw new AppError("VALIDATION", "You cannot deactivate your own account");
  await prisma.$transaction(async (tx) => {
    if (input.roleKeys) {
      const roles = await tx.role.findMany({ where: { key: { in: input.roleKeys } } });
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id })) });
    }
    await tx.user.update({ where: { id }, data: { ...(input.isActive !== undefined ? { isActive: input.isActive } : {}), ...(input.resetMfa ? { mfaEnabled: false, mfaSecret: null } : {}) } });
    if (input.isActive === false || input.roleKeys || input.resetMfa) await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, ctx, "user.update", "user", id, { before: { isActive: before.isActive, roles: before.roles.map((r) => r.role.key) }, after: input });
  });
}

export async function listRoles() {
  return prisma.role.findMany({ include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } }, orderBy: { name: "asc" } });
}
