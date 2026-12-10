"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader, CardBody, Button } from "@/components/ui";
import { formatMoney } from "@/lib/money";

const S1 = "var(--series-1)", S2 = "var(--series-2)", S3 = "var(--series-3)";
const axis = { stroke: "var(--chart-grid)", tick: { fill: "var(--chart-text)", fontSize: 11 }, tickLine: false };
const compact = (cur: string) => (v: number) => formatMoney(v, cur, { compact: true });
const tipStyle = { contentStyle: { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12, color: "hsl(var(--foreground))" }, cursor: { fill: "hsl(var(--muted))", opacity: 0.6 } };
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString("en-JM", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Chart card with a table-view toggle (identity is never colour-alone; a table always exists). */
export function ChartCard({ title, description, table, children, height = 260 }: {
  title: string; description?: string; table: { columns: string[]; rows: Array<Array<string | number | null>> }; children: React.ReactNode; height?: number;
}) {
  const [showTable, setShowTable] = React.useState(false);
  return (
    <Card>
      <CardHeader title={title} description={description} actions={<Button variant="ghost" size="sm" onClick={() => setShowTable(!showTable)}>{showTable ? "Chart" : "Table"}</Button>} />
      <CardBody>
        {showTable ? (
          <div className="overflow-auto" style={{ maxHeight: height }}>
            <table className="w-full text-xs">
              <thead><tr>{table.columns.map((c) => <th key={c} className="border-b px-2 py-1 text-left font-medium text-muted-foreground">{c}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, i) => <tr key={i} className="border-b last:border-0">{r.map((v, j) => <td key={j} className={`px-2 py-1 ${j > 0 ? "num text-right" : ""}`}>{v ?? "—"}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : (
          <div style={{ height }}>{children}</div>
        )}
      </CardBody>
    </Card>
  );
}

type Series = { month: string; revenue: number; expenses: number; profit: number };

export function RevenueExpensesChart({ data, cur }: { data: Series[]; cur: string }) {
  return (
    <ChartCard title="Revenue vs expenses — last 12 months" description={`Invoiced revenue (excl. GCT) and approved expenses, ${cur}`}
      table={{ columns: ["Month", "Revenue", "Expenses"], rows: data.map((d) => [monthLabel(d.month), formatMoney(d.revenue, cur), formatMoney(d.expenses, cur)]) }}>
      <ResponsiveContainer>
        <BarChart data={data} barGap={2} margin={{ left: 8, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
          <YAxis tickFormatter={compact(cur)} {...axis} axisLine={false} width={70} />
          <Tooltip {...tipStyle} labelFormatter={(m) => monthLabel(String(m))} formatter={(v: number) => formatMoney(v, cur)} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
          <Bar dataKey="revenue" name="Revenue" fill={S1} radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Bar dataKey="expenses" name="Expenses" fill={S2} radius={[4, 4, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ProfitTrendChart({ data, cur }: { data: Series[]; cur: string }) {
  return (
    <ChartCard title="Monthly operating profit" description={`Invoiced revenue − all approved expenses, ${cur}`}
      table={{ columns: ["Month", "Profit"], rows: data.map((d) => [monthLabel(d.month), formatMoney(d.profit, cur)]) }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ left: 8, right: 16, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
          <YAxis tickFormatter={compact(cur)} {...axis} axisLine={false} width={70} />
          <Tooltip {...tipStyle} cursor={{ stroke: "var(--chart-text)", strokeDasharray: "3 3" }} labelFormatter={(m) => monthLabel(String(m))} formatter={(v: number) => formatMoney(v, cur)} />
          <Line dataKey="profit" name="Profit" stroke={S3} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Single-series horizontal bar with click-through drill-down. */
export function HBarChart({ title, description, data, valueKey, cur, hrefPrefix, pct, color = S1 }: {
  title: string; description?: string; data: Array<{ name: string; id?: string } & Record<string, unknown>>; valueKey: string; cur?: string; hrefPrefix?: string; pct?: boolean; color?: string;
}) {
  const router = useRouter();
  const fmt = (v: number) => (pct ? `${v}%` : formatMoney(v, cur ?? "JMD"));
  const height = Math.max(160, data.length * 30 + 40);
  return (
    <ChartCard title={title} description={description} height={height} table={{ columns: ["Name", pct ? "%" : "Amount"], rows: data.map((d) => [d.name, fmt(Number(d[valueKey]))]) }}>
      {data.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No data for this period.</p> : (
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
            <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
            <XAxis type="number" tickFormatter={pct ? (v) => `${v}%` : compact(cur ?? "JMD")} {...axis} domain={pct ? [0, 100] : undefined} />
            <YAxis type="category" dataKey="name" width={150} {...axis} axisLine={false} tickFormatter={(v: string) => (v.length > 22 ? v.slice(0, 21) + "…" : v)} />
            <Tooltip {...tipStyle} formatter={(v: number) => fmt(v)} />
            <Bar dataKey={valueKey} fill={color} radius={[0, 4, 4, 0]} maxBarSize={16} cursor={hrefPrefix ? "pointer" : undefined}
              onClick={(d: { id?: string }) => hrefPrefix && d?.id && router.push(`${hrefPrefix}${d.id}`)}>
              {data.map((d, i) => <Cell key={i} fill={Number(d[valueKey]) < 0 ? "#dc2626" : color} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function AgingChart({ data, cur }: { data: Array<{ bucket: string; label: string; amount: number }>; cur: string }) {
  const router = useRouter();
  return (
    <ChartCard title="Accounts receivable aging" description={`Open invoice balances by days overdue, ${cur} — click a bar for the invoices`}
      table={{ columns: ["Bucket", "Amount"], rows: data.map((d) => [d.label, formatMoney(d.amount, cur)]) }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: 8, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axis} />
          <YAxis tickFormatter={compact(cur)} {...axis} axisLine={false} width={70} />
          <Tooltip {...tipStyle} formatter={(v: number) => formatMoney(v, cur)} />
          <Bar dataKey="amount" name="Balance" fill={S1} radius={[4, 4, 0, 0]} maxBarSize={44} cursor="pointer" onClick={(d: { bucket?: string }) => d?.bucket && router.push(`/invoices?bucket=${d.bucket}`)} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function CashflowChart({ data, cur }: { data: Array<{ month: string; inflow: number; outflow: number; cumulative: number }>; cur: string }) {
  return (
    <ChartCard title="Cash flow forecast — next 6 months" description={`Forecast: expected receipts from open invoices by due date vs. 3-month average spend, ${cur}`}
      table={{ columns: ["Month", "Expected in", "Expected out", "Cumulative net"], rows: data.map((d) => [monthLabel(d.month), formatMoney(d.inflow, cur), formatMoney(d.outflow, cur), formatMoney(d.cumulative, cur)]) }}>
      <ResponsiveContainer>
        <ComposedChart data={data} barGap={2} margin={{ left: 8, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
          <YAxis tickFormatter={compact(cur)} {...axis} axisLine={false} width={70} />
          <Tooltip {...tipStyle} labelFormatter={(m) => monthLabel(String(m))} formatter={(v: number) => formatMoney(v, cur)} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
          <Bar dataKey="inflow" name="Expected in" fill={S1} radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Bar dataKey="outflow" name="Expected out" fill={S2} radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Line dataKey="cumulative" name="Cumulative net" stroke={S3} strokeWidth={2} dot={{ r: 3 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
