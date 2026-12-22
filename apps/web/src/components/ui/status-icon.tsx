import { type ItemStatus, STATUS_LABELS } from "@agent-board/contracts";
import { cn } from "@/lib/utils";

/** Linear-style status glyph: dashed = no status, ring = todo, half = in progress, check = done. */
export function StatusIcon({ status, className }: { status: ItemStatus; className?: string }) {
  return (
    <svg
      viewBox="0 0 14 14"
      className={cn("size-[13px] shrink-0", className)}
      role="img"
      aria-label={STATUS_LABELS[status]}
    >
      {status === "none" && (
        <circle
          cx="7"
          cy="7"
          r="5.75"
          fill="none"
          stroke="var(--color-muted-2)"
          strokeWidth="1.5"
          strokeDasharray="2.2 2"
        />
      )}
      {status === "todo" && (
        <circle
          cx="7"
          cy="7"
          r="5.75"
          fill="none"
          stroke="var(--color-status-todo)"
          strokeWidth="1.5"
        />
      )}
      {status === "in_progress" && (
        <>
          <circle
            cx="7"
            cy="7"
            r="5.75"
            fill="none"
            stroke="var(--color-status-progress)"
            strokeWidth="1.5"
          />
          <path d="M7 3.25a3.75 3.75 0 0 1 0 7.5z" fill="var(--color-status-progress)" />
        </>
      )}
      {status === "done" && (
        <>
          <circle cx="7" cy="7" r="6.5" fill="var(--color-status-done)" />
          <path
            d="m4.4 7.2 1.8 1.8 3.5-3.7"
            fill="none"
            stroke="#09090b"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

const CYCLE: readonly ItemStatus[] = ["none", "todo", "in_progress", "done"];

export const nextStatus = (status: ItemStatus): ItemStatus =>
  CYCLE[(CYCLE.indexOf(status) + 1) % CYCLE.length] ?? "none";
