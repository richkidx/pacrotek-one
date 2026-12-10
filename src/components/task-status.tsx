"use client";
import { useAction, api } from "@/components/forms";
import { Select } from "@/components/ui";

export function TaskStatus({ projectId, taskId, status, disabled }: { projectId: string; taskId: string; status: string; disabled?: boolean }) {
  const { run, error, pending } = useAction();
  return (
    <span className="inline-flex flex-col items-end">
      <Select className="h-7 w-32 text-xs" value={status} disabled={disabled || pending} onChange={(e) => run(() => api(`/api/projects/${projectId}/tasks/${taskId}`, "PATCH", { status: e.target.value }))}>
        <option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="DONE">Done</option><option value="BLOCKED">Blocked</option>
      </Select>
      {error && <span className="mt-1 max-w-[220px] text-right text-[11px] text-red-600">{error}</span>}
    </span>
  );
}
