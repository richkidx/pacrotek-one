import Link from "next/link";
import { cn } from "@/lib/utils";

export function Kpi({ label, value, sub, href, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; tone?: "green" | "orange" | "red" | "blue" }) {
  const bar = { green: "bg-emerald-500", orange: "bg-amber-500", red: "bg-red-500", blue: "bg-blue-500" }[tone ?? "blue"];
  const body = (
    <div className="relative h-full overflow-hidden rounded-lg border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
      <span className={cn("absolute inset-y-0 left-0 w-1", bar)} />
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="num mt-1 whitespace-nowrap text-lg font-semibold tracking-tight 2xl:text-xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full" aria-label={`${label} – view records`}>{body}</Link> : body;
}
