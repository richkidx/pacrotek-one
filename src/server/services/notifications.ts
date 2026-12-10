import { prisma, type Tx } from "../db";
import type { Severity } from "@prisma/client";

/** Create notifications for all active users holding a role. Dedupe keys make this idempotent. */
export async function notifyRoles(
  roleKeys: string[],
  n: { type: string; title: string; body?: string; link?: string; severity?: Severity; dedupeKey?: string },
  tx: Tx = prisma,
) {
  const users = await tx.user.findMany({
    where: { isActive: true, roles: { some: { role: { key: { in: roleKeys } } } } }, select: { id: true },
  });
  return notifyUsers(users.map((u) => u.id), n, tx);
}

export async function notifyUsers(
  userIds: string[],
  n: { type: string; title: string; body?: string; link?: string; severity?: Severity; dedupeKey?: string },
  tx: Tx = prisma,
) {
  let created = 0;
  for (const userId of [...new Set(userIds)]) {
    const dedupeKey = n.dedupeKey ? `${n.dedupeKey}:${userId}` : undefined;
    if (dedupeKey && (await tx.notification.findUnique({ where: { dedupeKey } }))) continue;
    await tx.notification.create({
      data: { userId, type: n.type, title: n.title, body: n.body, link: n.link, severity: n.severity ?? "LOW", dedupeKey },
    });
    created++;
  }
  return created;
}

export async function listNotifications(userId: string, limit = 30) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: limit }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unread };
}

export async function markRead(userId: string, id?: string) {
  await prisma.notification.updateMany({ where: { userId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
}
