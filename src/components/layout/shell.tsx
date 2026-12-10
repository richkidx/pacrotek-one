"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Icons from "lucide-react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme";
import { Badge, Button, Input } from "@/components/ui";
import type { NavItem } from "@/lib/nav";
import { formatDateTime } from "@/lib/dates";

type IconName = keyof typeof Icons;
function Icon({ name, className }: { name: string; className?: string }) {
  const C = (Icons[name as IconName] ?? Icons.Circle) as React.ComponentType<{ className?: string }>;
  return <C className={className} />;
}

interface ShellProps {
  nav: NavItem[];
  user: { name: string; email: string; roles: string[] };
  quickCreate: Array<{ label: string; href: string }>;
  showApprovals?: boolean;
  demo: boolean;
  children: React.ReactNode;
}

export function AppShell({ nav, user, quickCreate, demo, showApprovals = false, children }: ShellProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => { setCollapsed(localStorage.getItem("p1.sidebar") === "1"); }, []);
  React.useEffect(() => setMobileOpen(false), [pathname]);
  const toggle = () => { localStorage.setItem("p1.sidebar", collapsed ? "0" : "1"); setCollapsed(!collapsed); };
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const sidebar = (
    <nav className="flex h-full flex-col bg-navy text-blue-100">
      <div className="flex h-14 items-center justify-between border-b border-white/10 px-3">
        <Link href="/" aria-label="Dashboard"><Logo collapsed={collapsed} /></Link>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
        {nav.map((n) => (
          <li key={n.key}>
            <Link href={n.href} title={collapsed ? n.label : undefined}
              className={cn("group flex items-center gap-3 rounded-md px-2.5 py-1.5 text-[13px] transition-colors", active(n.href) ? "bg-navy-600 text-white" : "text-blue-100/80 hover:bg-white/5 hover:text-white")}>
              <Icon name={n.icon} className="size-4 shrink-0" />
              {!collapsed && <span className="flex-1 truncate">{n.label}</span>}
              {!collapsed && n.phase && <span className="rounded bg-white/10 px-1.5 text-[9px] uppercase tracking-wide text-blue-200/70">P{n.phase}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <button suppressHydrationWarning onClick={toggle} className="hidden items-center gap-2 border-t border-white/10 px-4 py-2.5 text-xs text-blue-200/70 hover:text-white lg:flex" aria-label="Collapse sidebar">
        {collapsed ? <Icons.ChevronsRight className="size-4" /> : <><Icons.ChevronsLeft className="size-4" /> Collapse</>}
      </button>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 lg:block", collapsed ? "w-16" : "w-60")}>{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {demo && <div className="bg-amber-400 px-4 py-1 text-center text-[11px] font-semibold text-amber-950">DEMONSTRATION ENVIRONMENT — all customers, people and amounts are fictional demo data</div>}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur sm:px-4">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Icons.Menu /></Button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1">
            <QuickCreate items={quickCreate} />
            <Notifications />
            <ThemeToggle />
            <UserMenu user={user} showApprovals={showApprovals} />
          </div>
        </header>
        <main className="flex-1 p-3 sm:p-5">{children}</main>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<Array<{ type: string; label: string; sub?: string; href: string }>>([]);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`).then((x) => x.json()).catch(() => ({ data: [] }));
      setResults(r.data ?? []);
      setOpen(true);
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative w-full max-w-md">
      <Icons.Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
      <Input placeholder="Search work orders, sites, customers, invoices, POs…" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} aria-label="Global search"
        onKeyDown={(e) => { if (e.key === "Enter" && results[0]) router.push(results[0].href); }} />
      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 top-11 z-50 max-h-96 overflow-y-auto rounded-md border bg-card p-1 shadow-lg">
          {results.map((r) => (
            <Link key={r.href} href={r.href} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
              <Badge tone="blue">{r.type}</Badge><span className="truncate">{r.label}</span>{r.sub && <span className="ml-auto truncate text-xs text-muted-foreground">{r.sub}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function QuickCreate({ items }: { items: Array<{ label: string; href: string }> }) {
  if (!items.length) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild><Button size="sm" className="hidden sm:inline-flex"><Icons.Plus /> New</Button></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" className="z-50 min-w-[180px] rounded-md border bg-card p-1 shadow-lg">
          {items.map((i) => <DropdownMenu.Item key={i.href} asChild><Link href={i.href} className="block rounded px-2 py-1.5 text-sm outline-none hover:bg-muted focus:bg-muted">{i.label}</Link></DropdownMenu.Item>)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Notifications() {
  const [data, setData] = React.useState<{ items: Array<{ id: string; title: string; body?: string; link?: string; readAt?: string; createdAt: string; severity: string }>; unread: number }>({ items: [], unread: 0 });
  const load = React.useCallback(() => fetch("/api/notifications").then((r) => r.json()).then((j) => j.data && setData(j.data)).catch(() => {}), []);
  React.useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  const markAll = async () => { await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); load(); };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Notifications" className="relative">
          <Icons.Bell />
          {data.unread > 0 && <span className="absolute right-1 top-1 min-w-[16px] rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">{data.unread > 99 ? "99+" : data.unread}</span>}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" className="z-50 w-[360px] rounded-md border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b px-3 py-2"><span className="text-sm font-semibold">Notifications</span><button suppressHydrationWarning className="text-xs text-primary" onClick={markAll}>Mark all read</button></div>
          <div className="max-h-[420px] overflow-y-auto">
            {data.items.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>}
            {data.items.map((n) => (
              <DropdownMenu.Item key={n.id} asChild>
                <Link href={n.link ?? "#"} className={cn("block border-b px-3 py-2 text-sm outline-none hover:bg-muted focus:bg-muted", !n.readAt && "bg-blue-50/60 dark:bg-blue-950/30")}>
                  <div className="flex items-center gap-2">
                    {(n.severity === "HIGH" || n.severity === "CRITICAL") && <span className="size-2 rounded-full bg-red-500" />}
                    <span className="font-medium">{n.title}</span>
                  </div>
                  {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                  <p className="mt-0.5 text-[10px] text-muted-foreground">{formatDateTime(n.createdAt)}</p>
                </Link>
              </DropdownMenu.Item>
            ))}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function UserMenu({ user, showApprovals }: { user: { name: string; email: string; roles: string[] }; showApprovals: boolean }) {
  const logout = async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; };
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button suppressHydrationWarning className="ml-1 flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted" aria-label="User menu">
          <span className="flex size-8 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white">{initials}</span>
          <span className="hidden text-left leading-tight md:block"><span className="block text-xs font-medium">{user.name}</span><span className="block text-[10px] text-muted-foreground">{user.roles.map((r) => r.replace(/_/g, " ").toLowerCase()).join(", ")}</span></span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" className="z-50 min-w-[200px] rounded-md border bg-card p-1 shadow-lg">
          <div className="px-2 py-1.5 text-xs text-muted-foreground">{user.email}</div>
          {showApprovals && <DropdownMenu.Item asChild><Link href="/approvals" className="block rounded px-2 py-1.5 text-sm outline-none hover:bg-muted">Approvals</Link></DropdownMenu.Item>}
          <DropdownMenu.Item asChild><Link href="/settings" className="block rounded px-2 py-1.5 text-sm outline-none hover:bg-muted">Settings</Link></DropdownMenu.Item>
          <DropdownMenu.Item asChild><Link href="/account/security" className="block rounded px-2 py-1.5 text-sm outline-none hover:bg-muted">Security &amp; MFA</Link></DropdownMenu.Item>
          <DropdownMenu.Item onSelect={logout} className="cursor-pointer rounded px-2 py-1.5 text-sm text-red-600 outline-none hover:bg-muted">Sign out</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function PageHeader({ title, description, crumbs, actions }: { title: string; description?: React.ReactNode; crumbs?: Array<{ label: string; href?: string }>; actions?: React.ReactNode }) {
  return (
    <div className="mb-5">
      {crumbs && (
        <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">Home</Link>
          {crumbs.map((c, i) => (
            <React.Fragment key={i}>
              <Icons.ChevronRight className="size-3" />
              {c.href ? <Link href={c.href} className="hover:text-foreground">{c.label}</Link> : <span className="text-foreground">{c.label}</span>}
            </React.Fragment>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
