import { Logo } from "@/components/layout/logo";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-1/2 flex-col justify-between bg-navy p-10 text-white lg:flex">
        <Logo variant="full" />
        <div>
          <h2 className="text-3xl font-semibold leading-tight">Every job tracked<br />from request to payment.</h2>
          <p className="mt-3 max-w-md text-sm text-blue-200/80">Projects, work orders, purchase orders, invoicing, expenses and profitability for telecommunications field operations across all 14 parishes of Jamaica.</p>
        </div>
        <p className="text-xs text-blue-200/60">© Pacrotek · PACROTEK ONE</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-6 lg:hidden"><Logo light={false} /></div>
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
