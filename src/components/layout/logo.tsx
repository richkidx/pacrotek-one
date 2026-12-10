/** Placeholder PACROTEK ONE mark. Replace /public/logo.svg with the official Pacrotek logo. */
export function Logo({ collapsed, light = true }: { collapsed?: boolean; light?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <svg viewBox="0 0 40 40" className="size-8 shrink-0" aria-hidden>
        <rect width="40" height="40" rx="9" fill="#1E6FE0" />
        <path d="M12 30V10h9a6.5 6.5 0 0 1 0 13h-4" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="28.5" cy="29" r="3" fill="#22C55E" />
      </svg>
      {!collapsed && (
        <div className="leading-tight">
          <div className={`text-sm font-bold tracking-wide ${light ? "text-white" : "text-navy dark:text-white"}`}>PACROTEK <span className="text-[#4D9BFF]">ONE</span></div>
          <div className={`text-[10px] ${light ? "text-blue-200/80" : "text-muted-foreground"}`}>One Platform. Total Business Control.</div>
        </div>
      )}
    </div>
  );
}
