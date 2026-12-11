import { Badge } from "@/components/ui";
import type { ReviewState } from "@/lib/ohs";

export function OhsReviewBadge({ state }: { state: ReviewState }) {
  if (state === "overdue") return <Badge tone="red">Review overdue</Badge>;
  if (state === "due") return <Badge tone="orange">Review due soon</Badge>;
  return null;
}

/** Renders a search snippet with ⟦matches⟧ highlighted – as text, never as HTML. */
export function Highlight({ text }: { text: string }) {
  const parts = text.split(/(⟦[^⟧]*⟧)/g);
  return <>{parts.map((p, i) => (p.startsWith("⟦") ? <mark key={i} className="rounded bg-amber-200/70 px-0.5 text-foreground dark:bg-amber-500/30">{p.slice(1, -1)}</mark> : <span key={i}>{p}</span>))}</>;
}
