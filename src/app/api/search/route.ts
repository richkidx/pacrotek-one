import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { can } from "@/server/auth/context";
import { workOrderScope } from "@/server/services/workorders";

/** Global search across the records the caller may see. */
export const GET = route(async ({ ctx, req }) => {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return [];
  const c = { contains: q, mode: "insensitive" as const };
  const out: Array<{ type: string; label: string; sub?: string; href: string }> = [];
  const tasks: Promise<void>[] = [];
  if (can(ctx, "workorders.read_all") || can(ctx, "workorders.read_own") || can(ctx, "portal.view")) {
    tasks.push(prisma.workOrder.findMany({ where: { AND: [workOrderScope(ctx), { deletedAt: null }, { OR: [{ number: c }, { scope: c }, { site: { siteCode: c } }] }] }, take: 6, include: { site: true } })
      .then((r) => { out.push(...r.map((w) => ({ type: "WO", label: `${w.number} · ${w.scope}`, sub: w.site?.siteCode, href: `/work-orders/${w.id}` }))); }));
  }
  if (can(ctx, "customers.read")) tasks.push(prisma.customer.findMany({ where: { deletedAt: null, OR: [{ name: c }, { code: c }] }, take: 5 }).then((r) => { out.push(...r.map((x) => ({ type: "Customer", label: x.name, sub: x.code, href: `/customers/${x.id}` }))); }));
  if (can(ctx, "projects.read")) tasks.push(prisma.project.findMany({ where: { deletedAt: null, OR: [{ name: c }, { number: c }] }, take: 5 }).then((r) => { out.push(...r.map((x) => ({ type: "Project", label: `${x.number} · ${x.name}`, href: `/projects/${x.id}` }))); }));
  if (can(ctx, "sites.read")) tasks.push(prisma.site.findMany({ where: { deletedAt: null, OR: [{ siteCode: c }, { name: c }] }, take: 5 }).then((r) => { out.push(...r.map((x) => ({ type: "Site", label: `${x.siteCode} · ${x.name}`, href: `/sites/${x.id}` }))); }));
  if (can(ctx, "invoices.read")) tasks.push(prisma.invoice.findMany({ where: { OR: [{ number: c }, { externalId: c }] }, take: 5, include: { customer: true } }).then((r) => { out.push(...r.map((x) => ({ type: "Invoice", label: x.number, sub: x.customer.name, href: `/invoices/${x.id}` }))); }));
  if (can(ctx, "po.read")) tasks.push(prisma.purchaseOrder.findMany({ where: { deletedAt: null, poNumber: c }, take: 5, include: { customer: true } }).then((r) => { out.push(...r.map((x) => ({ type: "PO", label: x.poNumber, sub: x.customer.name, href: `/purchase-orders/${x.id}` }))); }));
  if (can(ctx, "ohs.read")) {
    tasks.push(prisma.ohsDocument.findMany({ where: { status: "ACTIVE", ...(can(ctx, "ohs.confidential") ? {} : { confidential: false }), OR: [{ number: c }, { title: c }, { tags: { has: q.toLowerCase() } }] }, take: 5, orderBy: { updatedAt: "desc" } })
      .then((r) => { out.push(...r.map((x) => ({ type: "OHS", label: `${x.number} · ${x.title}`, href: `/ohs/${x.id}` }))); }));
  }
  await Promise.all(tasks);
  return out;
});
