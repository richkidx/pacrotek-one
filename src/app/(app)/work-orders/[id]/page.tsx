import Link from "next/link";
import { pageCtx, load } from "@/server/page";
import { getWorkOrder } from "@/server/services/workorders";
import { prisma } from "@/server/db";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Badge, Alert, Button } from "@/components/ui";
import { Money, DateText, StatusBadge } from "@/components/format";
import { StatusActions, AssignDialog, AllocatePoDialog } from "@/components/workorder-actions";
import { ActionButton } from "@/components/forms";
import { can } from "@/server/auth/context";
import { teamOptions, vehicleOptions } from "@/server/lookups";
import { PARISH_LABEL } from "@/lib/constants";
import { formatDateTime, todayJm, toIsoDate } from "@/lib/dates";
import { poBalances } from "@/server/services/purchase-orders";
import { D } from "@/lib/money";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("workorders.read_all", "workorders.read_own", "portal.view");
  const { id } = await params;
  const w = await load(() => getWorkOrder(ctx, id));
  const perms = { write: can(ctx, "workorders.write"), status: can(ctx, "workorders.status"), override: can(ctx, "workorders.override"), assign: can(ctx, "workorders.assign"), po: can(ctx, "po.write"), approvals: can(ctx, "approvals.decide") };
  const rates = can(ctx, "rates.view");
  const [teams, vehicles] = perms.assign ? await Promise.all([teamOptions(), vehicleOptions()]) : [[], []];
  const openPos = perms.po ? (await prisma.purchaseOrder.findMany({ where: { customerId: w.customerId, currency: w.currency, status: "OPEN", deletedAt: null, OR: [{ expiryDate: null }, { expiryDate: { gte: todayJm() } }] }, include: { allocations: true, invoices: true, items: true } }))
    .map((p) => ({ id: p.id, poNumber: p.poNumber, currency: p.currency, unallocated: poBalances(p).unallocated, items: p.items.map((i) => ({ id: i.id, label: `#${i.lineNumber} ${i.description} @ ${D(i.unitPrice).toFixed(2)}` })) })) : [];
  const tracks: Array<[string, string]> = [["Operational", w.operationalStatus], ["Purchase order", w.poStatus], ["Acceptance", w.acceptanceStatus], ["Financial", w.financialStatus]];
  const done = ["CLOSED", "CANCELLED"].includes(w.operationalStatus);
  return (
    <>
      <PageHeader title={`${w.number}`} description={w.scope} crumbs={[{ label: "Work orders", href: "/work-orders" }, { label: w.number }]}
        actions={<>
          <StatusBadge status={w.display.key} label={w.display.label} />
          {w.financialStatus === "READY_FOR_INVOICING" && can(ctx, "invoices.write") && <Button asChild variant="success" size="sm"><Link href={`/invoices/new?customerId=${w.customerId}&workOrderId=${w.id}`}>Prepare invoice</Link></Button>}
          {can(ctx, "expenses.submit") && <Button asChild variant="outline" size="sm"><Link href={`/expenses/new?workOrderId=${w.id}${w.projectId ? `&projectId=${w.projectId}` : ""}`}>Add expense</Link></Button>}
          {perms.write && w.invoiceAllocations.length === 0 && <ActionButton url={`/api/work-orders/${w.id}`} method="DELETE" label="Delete" variant="ghost" confirm="Delete this work order? It will be soft-deleted and kept in the audit trail." redirectTo="/work-orders" />}
        </>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tracks.map(([k, s]) => <Card key={k}><CardBody className="p-3"><p className="field-label">{k} status</p><div className="mt-1"><StatusBadge status={s} /></div></CardBody></Card>)}
      </div>
      {w.billingMissing.length > 0 && !done && w.financialStatus === "NOT_READY" && <Alert tone="orange" className="mb-4" title="Not yet billable">{w.billingMissing.join(" · ")}</Alert>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card><CardHeader title="Details" /><CardBody>
            <DescList items={[
              ["Customer", <Link key="c" className="text-primary hover:underline" href={`/customers/${w.customer.id}`}>{w.customer.name}</Link>],
              ["Project", w.project ? <Link key="p" className="text-primary hover:underline" href={`/projects/${w.project.id}`}>{w.project.number}</Link> : "—"],
              ["Site", w.site ? <Link key="s" className="text-primary hover:underline" href={`/sites/${w.site.id}`}>{w.site.siteCode} · {w.site.name}</Link> : "—"],
              ["Parish", w.parish ? PARISH_LABEL[w.parish] : "—"], ["GPS", w.latitude ? `${w.latitude}, ${w.longitude}` : "—"], ["Service", w.serviceType.name],
              ["Bands / sectors", `${w.bands ?? "—"} / ${w.sectors ?? "—"}`], ["Team", w.team?.name], ["Vehicle", w.vehicle?.registration],
              ["Scheduled", <span key="sch"><DateText value={w.scheduledDate} /> – <DateText value={w.scheduledEndDate} /></span>],
              ["Actual start", <DateText key="as" value={w.actualStart} time />], ["Actual completion", <DateText key="ac" value={w.actualCompletion} time />],
              ["Equipment", w.equipmentNotes], ["Field notes", w.fieldNotes], ["Acceptance evidence", w.acceptanceEvidence],
            ]} />
          </CardBody></Card>
          {rates && (
            <Card><CardHeader title="Rates & cost" /><CardBody>
              <DescList cols={4} items={[
                ["Agreed rate", <Money key="a" value={w.agreedRate} currency={w.currency} />], ["JMD equivalent", <span key="b"><Money value={w.agreedRateBase} /> {w.exchangeRate && w.currency !== "JMD" && <span className="text-xs text-muted-foreground">@ {String(w.exchangeRate)}</span>}</span>],
                ["Rate card", w.rateCardVersion ? <span key="r">{w.rateCardVersion.rateCard.name} v{w.rateCardVersion.version} {w.rateCardVersion.verification !== "VERIFIED" && <Badge tone="orange">Unverified</Badge>}</span> : "Manual"],
                ["Contractor rate", <Money key="cr" value={w.contractorRate} currency={w.contractorRateCurrency ?? "JMD"} />], ["Estimated cost", <Money key="ec" value={w.estimatedCost} />], ["Actual cost (approved)", <Money key="ac" value={w.actualCostBase} />],
                ["Margin on agreed rate", w.agreedRateBase && w.actualCostBase ? <Money key="m" value={D(w.agreedRateBase).minus(D(w.actualCostBase)).toFixed(2)} /> : "—"],
              ]} />
            </CardBody></Card>
          )}
          {w.poAllocations.length > 0 || perms.po ? (
            <Card><CardHeader title="Purchase order allocation" actions={perms.po && !done && <AllocatePoDialog id={w.id} pos={openPos} agreedRate={w.agreedRate ? String(w.agreedRate) : null} currency={w.currency} />} />
              <CardBody className="p-0"><table className="w-full text-sm"><tbody>
                {w.poAllocations.map((a) => (
                  <tr key={a.id} className="border-b last:border-0"><td className="px-4 py-2"><Link className="text-primary hover:underline" href={`/purchase-orders/${a.purchaseOrderId}`}>{a.purchaseOrder.poNumber}</Link>{a.poItem && <span className="ml-2 text-xs text-muted-foreground">line #{a.poItem.lineNumber}</span>}{a.approvalRequestId && <Badge tone="orange" className="ml-2">Exception</Badge>}</td>
                    <td className="px-4 py-2 text-right">{a.amount !== null && <Money value={a.amount} currency={a.purchaseOrder.currency} />}</td>
                    <td className="px-4 py-2 text-right">{perms.po && w.invoiceAllocations.length === 0 && <ActionButton url={`/api/work-orders/${w.id}/allocations?purchaseOrderId=${a.purchaseOrderId}`} method="DELETE" label="Remove" variant="ghost" confirm="Remove this PO allocation?" />}</td></tr>
                ))}
                {w.poAllocations.length === 0 && <tr><td className="px-4 py-4 text-muted-foreground">{w.poRequired ? "No PO allocated yet." : "No PO required for this work order."}</td></tr>}
              </tbody></table></CardBody></Card>
          ) : null}
          {w.invoiceAllocations.length > 0 && (
            <Card><CardHeader title="Invoices" /><CardBody className="p-0"><table className="w-full text-sm"><tbody>
              {w.invoiceAllocations.map((a) => <tr key={a.id} className="border-b last:border-0"><td className="px-4 py-2"><Link className="text-primary hover:underline" href={`/invoices/${a.invoiceId}`}>{a.invoice.number}</Link> {!a.isPrimaryBilling && <Badge tone="orange">Adjustment / exception</Badge>} {a.isVoided && <Badge>Void</Badge>}</td><td className="px-4 py-2"><StatusBadge status={a.invoice.status} /></td><td className="px-4 py-2 text-right"><Money value={a.amount} currency={a.invoice.currency} /></td></tr>)}
            </tbody></table></CardBody></Card>
          )}
          {w.expenses.length > 0 && (
            <Card><CardHeader title="Expenses" /><CardBody className="p-0"><table className="w-full text-sm"><tbody>
              {w.expenses.map((e) => <tr key={e.id} className="border-b last:border-0"><td className="px-4 py-2"><Link className="text-primary hover:underline" href={`/expenses/${e.id}`}>{e.number}</Link></td><td className="px-4 py-2">{e.category.replace(/_/g, " ").toLowerCase()}</td><td className="px-4 py-2"><StatusBadge status={e.status} /></td><td className="px-4 py-2 text-right"><Money value={e.amount} currency={e.currency} /></td></tr>)}
            </tbody></table></CardBody></Card>
          )}
        </div>
        <div className="space-y-4">
          {!done && (perms.status || perms.write) && (
            <Card><CardHeader title="Actions" /><CardBody className="space-y-3">
              {perms.assign && <AssignDialog id={w.id} teams={teams} vehicles={vehicles} canOverride={perms.override} defaults={{ teamId: w.teamId ?? undefined, vehicleId: w.vehicleId ?? undefined, start: toIsoDate(w.scheduledDate) ?? undefined, end: toIsoDate(w.scheduledEndDate) ?? undefined }} />}
              <StatusActions id={w.id} op={w.operationalStatus} acceptance={w.acceptanceStatus} perms={perms} />
            </CardBody></Card>
          )}
          {w.team && (
            <Card><CardHeader title={`Team: ${w.team.name}`} /><CardBody className="text-sm">
              <ul className="space-y-1">{w.team.members.map((m) => <li key={m.employeeId}>{m.employee.firstName} {m.employee.lastName} {m.role === "Leader" && <Badge tone="blue">Leader</Badge>}</li>)}</ul>
            </CardBody></Card>
          )}
          <Card><CardHeader title="Status history" description="All four tracks, newest first" /><CardBody className="p-0">
            <ul className="max-h-[480px] divide-y overflow-y-auto text-xs">
              {w.statusHistory.map((h) => (
                <li key={h.id} className="px-4 py-2">
                  <div className="flex items-center justify-between"><span className="font-medium">{h.track.replace("_", " ").toLowerCase()}</span><span className="num text-muted-foreground">{formatDateTime(h.createdAt)}</span></div>
                  <div className="mt-0.5">{h.fromStatus ? `${h.fromStatus.replace(/_/g, " ").toLowerCase()} → ` : ""}<b>{h.toStatus.replace(/_/g, " ").toLowerCase()}</b> {h.isOverride && <Badge tone="red">Override</Badge>}</div>
                  <div className="text-muted-foreground">{h.changedBy?.name ?? "System"}{h.reason ? ` — ${h.reason}` : ""}</div>
                </li>
              ))}
            </ul>
          </CardBody></Card>
        </div>
      </div>
      {!rates && <p className="mt-4 text-xs text-muted-foreground">Rates and costs are hidden for your role.</p>}
    </>
  );
}
