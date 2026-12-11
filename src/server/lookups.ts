import { prisma } from "./db";
import { PARISHES } from "@/lib/constants";

export const parishOptions: Array<[string, string]> = PARISHES.map(([k, v]) => [k, v]);
export const currencyOptions: Array<[string, string]> = [["JMD", "JMD – Jamaican dollar"], ["USD", "USD – US dollar"], ["EUR", "EUR – Euro"]];

export async function customerOptions(): Promise<Array<[string, string]>> {
  return (await prisma.customer.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } })).map((c) => [c.id, c.name]);
}
export async function projectOptions(customerId?: string): Promise<Array<[string, string]>> {
  return (await prisma.project.findMany({ where: { deletedAt: null, ...(customerId ? { customerId } : {}) }, select: { id: true, number: true, name: true }, orderBy: { number: "desc" } })).map((p) => [p.id, `${p.number} · ${p.name}`]);
}
export async function serviceOptions(): Promise<Array<[string, string]>> {
  return (await prisma.serviceType.findMany({ where: { isActive: true }, orderBy: { name: "asc" } })).map((s) => [s.id, s.name]);
}
export async function managerOptions(): Promise<Array<[string, string]>> {
  return (await prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { key: { in: ["PROJECT_MANAGER", "OPERATIONS_MANAGER", "MANAGING_DIRECTOR"] } } } } }, orderBy: { name: "asc" } })).map((u) => [u.id, u.name]);
}
export async function teamOptions(): Promise<Array<[string, string]>> {
  return (await prisma.team.findMany({ where: { isActive: true }, orderBy: { name: "asc" } })).map((t) => [t.id, t.name]);
}
export async function vehicleOptions(): Promise<Array<[string, string]>> {
  return (await prisma.vehicle.findMany({ orderBy: { registration: "asc" } })).map((v) => [v.id, `${v.registration} – ${v.make} ${v.model}${v.status !== "AVAILABLE" ? ` (${v.status.toLowerCase().replace("_", " ")})` : ""}`]);
}
export async function siteOptions(): Promise<Array<[string, string]>> {
  return (await prisma.site.findMany({ where: { deletedAt: null }, orderBy: { siteCode: "asc" }, select: { id: true, siteCode: true, name: true } })).map((s) => [s.id, `${s.siteCode} · ${s.name}`]);
}

/** Choices for the OHS document form. */
export async function ohsFormOptions() {
  const [sites, projects, wos, employees, owners] = await Promise.all([
    siteOptions(), projectOptions(),
    prisma.workOrder.findMany({ where: { deletedAt: null }, orderBy: { number: "desc" }, take: 500, select: { id: true, number: true, scope: true, projectId: true } }),
    prisma.employee.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
    prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { key: { not: "CUSTOMER_PORTAL" } } } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return {
    sites, projects,
    workOrders: wos.map((w) => ({ id: w.id, label: `${w.number} · ${w.scope}`.slice(0, 90), projectId: w.projectId })),
    employees: employees.map((e): [string, string] => [e.id, `${e.lastName}, ${e.firstName}`]),
    owners: owners.map((u): [string, string] => [u.id, u.name]),
  };
}
