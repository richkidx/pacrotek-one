/* eslint-disable @next/next/no-img-element */
/**
 * Official Pacrotek logo (public/brand). White artwork for dark surfaces
 * (sidebar, auth panel); brand-blue artwork for light surfaces.
 *  - default: the round "p" mark beside "PACROTEK ONE" and the tagline
 *  - variant="full": the stacked logo (mark above the PACROTEK wordmark) plus "ONE"
 */
export function Logo({ collapsed, light = true, variant = "inline" }: { collapsed?: boolean; light?: boolean; variant?: "inline" | "full" }) {
  if (variant === "full") {
    return (
      <div className="flex flex-col items-start gap-2">
        <img src={light ? "/brand/pacrotek-logo-white.png" : "/brand/pacrotek-logo.png"} alt="Pacrotek" width={160} height={121} className="h-auto w-40" />
        <div className={`text-xs font-semibold tracking-[0.3em] ${light ? "text-blue-200" : "text-[#579ADD]"}`}>ONE</div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {light ? (
        <img src="/brand/pacrotek-mark-white.png" alt="Pacrotek" width={32} height={32} className="size-8 shrink-0" />
      ) : (
        <>
          <img src="/brand/pacrotek-mark.png" alt="Pacrotek" width={32} height={32} className="size-8 shrink-0 dark:hidden" />
          <img src="/brand/pacrotek-mark-white.png" alt="" width={32} height={32} className="hidden size-8 shrink-0 dark:block" />
        </>
      )}
      {!collapsed && (
        <div className="leading-tight">
          <div className={`text-sm font-bold tracking-wide ${light ? "text-white" : "text-navy dark:text-white"}`}>PACROTEK <span className="text-[#579ADD]">ONE</span></div>
          <div className={`text-[10px] ${light ? "text-blue-200/80" : "text-muted-foreground"}`}>One Platform. Total Business Control.</div>
        </div>
      )}
    </div>
  );
}
