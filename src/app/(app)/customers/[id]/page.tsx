import { pageCtx, load } from "@/server/page";
import { getCustomer } from "@/server/services/customers";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, CardHeader, DescList, Tabs, TabsList, TabsTrigger, TabsContent, Badge, Dialog, DialogTrigger, DialogContent, Button } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { EntityForm, ActionButton } from "@/components/forms";
import { Money, DateText, plain } from "@/components/format";
import { customerFields } from "@/components/customer-fields";
import { can } from "@/server/auth/context";
import { daysBetween, todayJm } from "@/lib/dates";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await pageCtx("customers.read");
  const { id } = await params;
  const c = await load(() => getCustomer(ctx, id));
  const write = can(ctx, "customers.write");
  const today = todayJm();
  return (
    <>
      <PageHeader title={c.name} description={`${c.code} · ${c.country} · ${c.preferredCurrency} · ${c.paymentTermsDays}-day terms`} crumbs={[{ label: "Customers", href: "/customers" }, { label: c.name }]}
        actions={write && (
          <Dialog><DialogTrigger asChild><Button variant="outline">Edit</Button></DialogTrigger>
            <DialogContent title="Edit customer" className="max-w-2xl"><EntityForm action={`/api/customers/${c.id}`} method="PATCH" fields={customerFields} initial={plain(c) as never} /></DialogContent></Dialog>
        )} />
      {c.outstandingBase !== null && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Card><CardBody><p className="field-label">Outstanding balance</p><p className="mt-1 text-lg font-semibold"><Money value={c.outstandingBase} /></p></CardBody></Card>
          <Card><CardBody><p className="field-label">Active projects</p><p className="mt-1 text-lg font-semibold">{c.projects.filter((p) => p.status === "ACTIVE").length}</p></CardBody></Card>
          <Card><CardBody><p className="field-label">Invoices</p><p className="mt-1 text-lg font-semibold">{c.invoices.length}</p></CardBody></Card>
          <Card><CardBody><p className="field-label">Payments received</p><p className="mt-1 text-lg font-semibold">{c.payments.filter((p) => p.status === "VERIFIED").length}</p></CardBody></Card>
        </div>
      )}
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="contacts">Contacts ({c.contacts.length})</TabsTrigger>
          <TabsTrigger value="contracts">Contracts &amp; rates</TabsTrigger><TabsTrigger value="projects">Projects ({c.projects.length})</TabsTrigger>
          {c.outstandingBase !== null && <><TabsTrigger value="invoices">Invoices</TabsTrigger><TabsTrigger value="payments">Payments</TabsTrigger></>}
        </TabsList>
        <TabsContent value="overview">
          <Card><CardBody>
            <DescList items={[["Customer ID", c.code], ["Tax registration", c.taxRegistration], ["Billing address", c.billingAddress], ["Accounts email", c.email], ["Telephone", c.phone], ["Preferred currency", c.preferredCurrency], ["Customer-specific requirements", c.requirements], ["Internal notes", c.internalNotes]]} />
          </CardBody></Card>
        </TabsContent>
        <TabsContent value="contacts">
          <Card>
            <CardHeader title="Contact persons" actions={write && (
              <Dialog><DialogTrigger asChild><Button size="sm">Add contact</Button></DialogTrigger>
                <DialogContent title="Add contact"><EntityForm action={`/api/customers/${c.id}/contacts`} cols={1} fields={[{ name: "name", label: "Name", required: true }, { name: "title", label: "Title" }, { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Telephone" }, { name: "isPrimary", label: "Primary contact", type: "checkbox" }]} /></DialogContent></Dialog>
            )} />
            <CardBody className="p-0">
              <table className="w-full text-sm"><tbody>
                {c.contacts.map((k) => (
                  <tr key={k.id} className="border-b last:border-0"><td className="px-4 py-2 font-medium">{k.name} {k.isPrimary && <Badge tone="blue">Primary</Badge>}</td><td className="px-4 py-2">{k.title}</td><td className="px-4 py-2">{k.email}</td><td className="px-4 py-2">{k.phone}</td>
                    <td className="px-4 py-2 text-right">{write && <ActionButton url={`/api/customers/${c.id}/contacts?contactId=${k.id}`} method="DELETE" label="Remove" variant="ghost" confirm={`Remove ${k.name}?`} />}</td></tr>
                ))}
                {c.contacts.length === 0 && <tr><td className="px-4 py-6 text-center text-muted-foreground">No contacts yet.</td></tr>}
              </tbody></table>
            </CardBody>
          </Card>
        </TabsContent>
        <TabsContent value="contracts" className="space-y-4">
          <Card>
            <CardHeader title="Contracts" description="Renewal reminders appear when a contract is inside its notice window." actions={write && (
              <Dialog><DialogTrigger asChild><Button size="sm">Add contract</Button></DialogTrigger>
                <DialogContent title="Add contract"><EntityForm action={`/api/customers/${c.id}/contracts`} fields={[{ name: "reference", label: "Reference", required: true }, { name: "title", label: "Title", required: true }, { name: "startDate", label: "Start date", type: "date", required: true }, { name: "endDate", label: "End date", type: "date" }, { name: "value", label: "Contract value", type: "money" }, { name: "currency", label: "Currency", type: "select", options: [["JMD", "JMD"], ["USD", "USD"], ["EUR", "EUR"]], defaultValue: "JMD" }, { name: "renewalNoticeDays", label: "Renewal notice (days)", type: "number", defaultValue: 60 }, { name: "notes", label: "Notes", type: "textarea" }]} /></DialogContent></Dialog>
            )} />
            <CardBody className="p-0">
              <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left">Reference</th><th className="px-4 py-2 text-left">Title</th><th className="px-4 py-2 text-left">Start</th><th className="px-4 py-2 text-left">End</th><th className="px-4 py-2 text-left">Status</th></tr></thead><tbody>
                {c.contracts.map((k) => {
                  const left = k.endDate ? daysBetween(today, k.endDate) : null;
                  return <tr key={k.id} className="border-t"><td className="px-4 py-2 font-medium">{k.reference}</td><td className="px-4 py-2">{k.title}</td><td className="px-4 py-2"><DateText value={k.startDate} /></td><td className="px-4 py-2"><DateText value={k.endDate} /></td>
                    <td className="px-4 py-2">{left === null ? <Badge>Open-ended</Badge> : left < 0 ? <Badge tone="red">Expired</Badge> : left <= k.renewalNoticeDays ? <Badge tone="orange">Renewal due – {left} days left</Badge> : <Badge tone="green">Active</Badge>}</td></tr>;
                })}
              </tbody></table>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Agreed service rates" description="Customer-specific rate cards. Manage under Rate cards." />
            <CardBody className="p-0"><table className="w-full text-sm"><tbody>
              {c.rateCards.map((r) => <tr key={r.id} className="border-b last:border-0"><td className="px-4 py-2 font-medium"><a className="text-primary hover:underline" href={`/rate-cards/${r.id}`}>{r.name}</a></td><td className="px-4 py-2">{r.serviceType.name}</td><td className="px-4 py-2 text-right">{r.versions[0] && <Money value={r.versions[0].amount} currency={r.versions[0].currency} />}</td></tr>)}
              {c.rateCards.length === 0 && <tr><td className="px-4 py-4 text-muted-foreground">No customer-specific rates – default rate cards apply.</td></tr>}
            </tbody></table></CardBody>
          </Card>
        </TabsContent>
        <TabsContent value="projects">
          <DataTable rows={plain(c.projects)} columns={[{ key: "number", label: "Project", link: "/projects/{id}" }, { key: "name", label: "Name" }, { key: "status", label: "Status", type: "badge" }, { key: "expectedEndDate", label: "Due", type: "date" }, { key: "progressPercent", label: "Progress", type: "pct" }]} />
        </TabsContent>
        <TabsContent value="invoices">
          <DataTable rows={plain(c.invoices)} columns={[{ key: "number", label: "Invoice", link: "/invoices/{id}" }, { key: "invoiceDate", label: "Date", type: "date" }, { key: "dueDate", label: "Due", type: "date" }, { key: "status", label: "Status", type: "badge" }, { key: "total", label: "Total", type: "money" }, { key: "balance", label: "Balance", type: "money" }]} />
        </TabsContent>
        <TabsContent value="payments">
          <DataTable rows={plain(c.payments)} columns={[{ key: "reference", label: "Reference", link: "/payments?customerId=" + c.id }, { key: "paymentDate", label: "Date", type: "date" }, { key: "method", label: "Method", type: "badge" }, { key: "status", label: "Status", type: "badge" }, { key: "amount", label: "Amount", type: "money" }]} />
        </TabsContent>
      </Tabs>
    </>
  );
}
