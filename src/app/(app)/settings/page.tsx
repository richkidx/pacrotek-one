import Link from "next/link";
import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, Badge, Dialog, DialogTrigger, DialogContent, Button, DescList } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { DateText, plain } from "@/components/format";
import { ActionButton } from "@/components/forms";
import { SettingRow, NewUserForm } from "@/components/settings-admin";
import { can } from "@/server/auth/context";
import { listUsers, listRoles } from "@/server/services/people";
import { listSettings } from "@/server/services/settings";
import { integrationStatus } from "@/server/integrations/refrens";
import { customerOptions } from "@/server/lookups";
import { prisma } from "@/server/db";
import { cn } from "@/lib/utils";

export const metadata = { title: "Settings" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx();
  const sp = await searchParams;
  const tabs = ([["profile", "My profile", true], ["users", "Users", can(ctx, "users.manage")], ["roles", "Roles & permissions", can(ctx, "users.manage")], ["system", "System settings", can(ctx, "settings.manage")], ["integrations", "Integrations", can(ctx, "settings.manage")], ["jobs", "Background jobs", can(ctx, "settings.manage")], ["audit", "Audit log", can(ctx, "audit.read")]] as Array<[string, string, boolean]>).filter((t) => t[2]);
  const tab = tabs.find((t) => t[0] === sp.tab)?.[0] ?? "profile";
  return (
    <>
      <PageHeader title="Settings" crumbs={[{ label: "Settings" }]} />
      <div className="mb-4 flex flex-wrap gap-1 border-b">{tabs.map(([k, l]) => <Link key={k} href={`/settings?tab=${k}`} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === k ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</Link>)}</div>
      {tab === "profile" && <Card className="max-w-2xl"><CardBody><DescList cols={2} items={[["Name", ctx.name], ["Email", ctx.email], ["Roles", ctx.roles.join(", ")], ["Security", <Link key="s" className="text-primary hover:underline" href="/account/security">Multi-factor authentication →</Link>]]} /></CardBody></Card>}
      {tab === "users" && <Users />}
      {tab === "roles" && <Roles />}
      {tab === "system" && <System />}
      {tab === "integrations" && <Integrations />}
      {tab === "jobs" && <Jobs />}
      {tab === "audit" && <Audit q={sp.q} />}
    </>
  );

  async function Users() {
    const [users, roles, customers] = await Promise.all([listUsers(ctx), listRoles(), customerOptions()]);
    return (
      <Card><CardHeader title={`${users.length} users`} actions={<Dialog><DialogTrigger asChild><Button size="sm">New user</Button></DialogTrigger><DialogContent title="New user" description="Least privilege: assign only the roles the person needs."><NewUserForm roles={roles.map((r) => [r.key, r.name])} customers={customers} /></DialogContent></Dialog>} />
        <CardBody className="p-0 overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left">User</th><th className="px-3 py-2 text-left">Roles</th><th className="px-3 py-2 text-left">MFA</th><th className="px-3 py-2 text-left">Last login</th><th className="px-3 py-2 text-left">Status</th><th /></tr></thead>
          <tbody>{users.map((u) => <tr key={u.id} className="border-t"><td className="px-3 py-2"><div className="font-medium">{u.name}</div><div className="text-xs text-muted-foreground">{u.email}{u.customer ? ` · ${u.customer.name}` : ""}</div></td>
            <td className="px-3 py-2 text-xs">{u.roles.map((r) => r.role.name).join(", ")}</td><td className="px-3 py-2">{u.mfaEnabled ? <Badge tone="green">On</Badge> : <Badge tone="gray">Off</Badge>}</td>
            <td className="px-3 py-2 text-xs"><DateText value={u.lastLoginAt} time /></td><td className="px-3 py-2">{u.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}{u.lockedUntil && u.lockedUntil > new Date() && <Badge tone="orange" className="ml-1">Locked</Badge>}</td>
            <td className="px-3 py-2 text-right">{u.id !== ctx.userId && <span className="flex justify-end gap-1">
              <ActionButton url={`/api/users/${u.id}`} method="PATCH" body={{ isActive: !u.isActive }} label={u.isActive ? "Disable" : "Enable"} variant="ghost" confirm={`${u.isActive ? "Disable" : "Enable"} ${u.name}? Active sessions are revoked.`} />
              {u.mfaEnabled && <ActionButton url={`/api/users/${u.id}`} method="PATCH" body={{ resetMfa: true }} label="Reset MFA" variant="ghost" confirm={`Reset MFA for ${u.name}? They will need to enrol again.`} />}
            </span>}</td></tr>)}</tbody></table></CardBody></Card>
    );
  }
  async function Roles() {
    const roles = await listRoles();
    return <div className="grid gap-3 md:grid-cols-2">{roles.map((r) => <Card key={r.id}><CardHeader title={r.name} description={`${r._count.users} user(s) · ${r.description ?? ""}`} /><CardBody className="flex flex-wrap gap-1">{r.permissions.map((p) => <Badge key={p.permissionId} tone="gray">{p.permission.key}</Badge>)}</CardBody></Card>)}</div>;
  }
  async function System() {
    const rows = await listSettings();
    return <Card><CardHeader title="System settings" description="Changes are audited. Verify tax settings with the company's tax adviser." /><CardBody className="p-0"><table className="w-full text-sm"><tbody>{rows.map((r) => <SettingRow key={r.key} k={r.key} value={r.value} description={r.description} />)}</tbody></table></CardBody></Card>;
  }
  function Integrations() {
    return <div className="space-y-3">{integrationStatus().map((i) => <Card key={i.name}><CardBody className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{i.name}</p><p className="mt-1 text-sm text-muted-foreground">{i.note}</p></div><div className="flex gap-1"><Badge tone={i.mode === "live" ? "green" : i.mode === "mock" || i.mode === "local" ? "orange" : "gray"}>{i.mode}</Badge><Badge tone="gray">{i.tested ? "tested" : "not verified"}</Badge></div></CardBody></Card>)}</div>;
  }
  async function Jobs() {
    const jobs = await prisma.integrationJob.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return <DataTable exportName="jobs" rows={plain(jobs.map((j) => ({ ...j })))} columns={[{ key: "type", label: "Job" }, { key: "status", label: "Status", type: "badge" }, { key: "attempts", label: "Attempts", type: "number" }, { key: "lastError", label: "Last error" }, { key: "runAfter", label: "Run after", type: "date" }, { key: "createdAt", label: "Created", type: "date" }]} emptyText="No background jobs yet. Start the worker with npm run worker." />;
  }
  async function Audit({ q }: { q?: string }) {
    const logs = await prisma.auditLog.findMany({ where: q ? { OR: [{ action: { contains: q } }, { entityType: { contains: q } }, { entityId: q }] } : {}, include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 300 });
    return <DataTable exportName="audit-log" rows={plain(logs.map((l) => ({ ...l, who: l.user?.name ?? "system", when: l.createdAt.toISOString().replace("T", " ").slice(0, 19) + "Z", changes: JSON.stringify({ before: l.before, after: l.after }).slice(0, 160) })))}
      columns={[{ key: "when", label: "When (UTC)" }, { key: "who", label: "User" }, { key: "action", label: "Action" }, { key: "entityType", label: "Entity" }, { key: "entityId", label: "ID", hideBelow: "lg" }, { key: "reason", label: "Reason" }, { key: "changes", label: "Changes", hideBelow: "lg" }]} />;
  }
}
