import { formatMoney, type DecLike } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { STATUS_TONE } from "@/lib/constants";
import { titleCase } from "@/lib/utils";
import { Badge } from "@/components/ui";

export function Money({ value, currency = "JMD", className }: { value: DecLike | null | undefined; currency?: string; className?: string }) {
  const neg = value !== null && value !== undefined && Number(value) < 0;
  return <span className={`num whitespace-nowrap ${neg ? "text-red-600" : ""} ${className ?? ""}`}>{formatMoney(value, currency)}</span>;
}

export function StatusBadge({ status, label }: { status: string | null | undefined; label?: string }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  return <Badge tone={STATUS_TONE[status] ?? "gray"}>{label ?? titleCase(status)}</Badge>;
}

export function DateText({ value, time }: { value: Date | string | null | undefined; time?: boolean }) {
  return <span className="num">{time ? formatDateTime(value) : formatDate(value)}</span>;
}

/** Make Prisma results (Decimal, Date) safe to pass into client components. */
export function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}
