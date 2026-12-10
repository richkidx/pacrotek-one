import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody, Badge } from "@/components/ui";

/** Honest placeholder for modules scheduled after Phase 1, so every navigation link resolves. */
export function PhasePlaceholder({ title, phase, summary, planned, today }: { title: string; phase: number; summary: string; planned: string[]; today?: React.ReactNode }) {
  return (
    <>
      <PageHeader title={title} crumbs={[{ label: title }]} actions={<Badge tone="purple">Phase {phase}</Badge>} />
      <Card className="max-w-3xl"><CardBody className="space-y-4 text-sm">
        <p>{summary}</p>
        <div><p className="field-label mb-1">Planned scope</p><ul className="list-disc space-y-1 pl-5">{planned.map((p) => <li key={p}>{p}</li>)}</ul></div>
        {today && <div className="rounded-md bg-muted/60 p-3"><p className="field-label mb-1">Available now</p>{today}</div>}
        <p className="text-xs text-muted-foreground">This module is not yet built. No data is captured here and nothing on this page is simulated.</p>
      </CardBody></Card>
    </>
  );
}
