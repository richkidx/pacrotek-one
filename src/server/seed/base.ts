import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS, ROLES } from "../auth/permissions";

export const SERVICE_TYPES: Array<[string, string, string]> = [
  ["RF_OPT", "RF engineering & optimization", "RF_ENGINEERING"],
  ["SST", "Single Site Testing (SST)", "DRIVE_TESTING"],
  ["SSV", "Single Site Verification (SSV)", "DRIVE_TESTING"],
  ["CLUSTER_DT", "Cluster drive testing", "DRIVE_TESTING"],
  ["BENCHMARK", "Network benchmarking", "DRIVE_TESTING"],
  ["SITE_SURVEY", "Site survey & audit", "SURVEY"],
  ["RAN_INSTALL", "RAN equipment installation", "INSTALLATION"],
  ["ANTENNA_RRU", "Antenna & RRU installation", "INSTALLATION"],
  ["RIGGING", "Tower rigging", "INSTALLATION"],
  ["MICROWAVE", "Microwave installation", "INSTALLATION"],
  ["INDOOR", "Indoor telecommunications solutions", "INSTALLATION"],
  ["FIBER_POWER", "Fiber & power installation", "INSTALLATION"],
  ["COMMISSIONING", "Equipment commissioning support", "COMMISSIONING"],
  ["MAINTENANCE", "Site maintenance", "MAINTENANCE"],
  ["QA_ACCEPT", "Quality assurance & acceptance reporting", "QUALITY"],
];

/** Idempotent: roles, permissions, role matrix and service types. Safe for production bootstrap. */
export async function seedBase(prisma: PrismaClient) {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
  }
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  for (const [key, def] of Object.entries(ROLES)) {
    const role = await prisma.role.upsert({ where: { key }, create: { key, name: def.name }, update: { name: def.name } });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({ data: def.permissions.map((p) => ({ roleId: role.id, permissionId: perms.get(p)! })) });
  }
  for (const [code, name, category] of SERVICE_TYPES) {
    await prisma.serviceType.upsert({ where: { code }, create: { code, name, category }, update: { name, category } });
  }
}
