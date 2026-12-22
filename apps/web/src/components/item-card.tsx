import type { Item, Project } from "@agent-board/contracts";
import { cn, timeAgo } from "@/lib/utils";
import { ActorBadge } from "./ui/actor-badge";
import { StatusIcon } from "./ui/status-icon";

export interface ItemCardProps {
  item: Item;
  parent?: Item | undefined;
  project?: Project | undefined;
  progress?: { done: number; total: number } | undefined;
  highlighted?: boolean;
  dragging?: boolean;
  overlay?: boolean;
}

export function ItemCard({
  item,
  parent,
  project,
  progress,
  highlighted,
  dragging,
  overlay,
}: ItemCardProps) {
  return (
    <div
      className={cn(
        "flex cursor-grab flex-col gap-1.5 rounded-[9px] border border-border bg-card px-[11px] py-2.5 transition-colors select-none hover:border-border-strong hover:bg-card-hover",
        highlighted && "animate-flash",
        dragging && "opacity-40",
        overlay && "cursor-grabbing border-border-strong shadow-2xl shadow-black/50",
      )}
    >
      <div className="flex items-start gap-2 font-medium text-foreground">
        <StatusIcon status={item.status} className="mt-[2.5px]" />
        <span className="min-w-0 flex-1 break-words">{item.title}</span>
        <span className="font-mono text-[10.5px] text-muted-2">{item.shortId}</span>
      </div>
      {parent && (
        <div className="truncate pl-[21px] text-[11px] text-muted-2">in {parent.title}</div>
      )}
      <div className="flex items-center gap-2 pl-[21px]">
        {project && (
          <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-border px-1.5 py-px text-[11px] text-muted">
            <span className="size-[7px] rounded-[2px]" style={{ background: project.color }} />
            {project.name}
          </span>
        )}
        {progress && progress.total > 0 && (
          <span className="rounded-[5px] border border-border px-1.5 py-px font-mono text-[10.5px] text-muted">
            {progress.done}/{progress.total}
          </span>
        )}
        <span
          className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted-2"
          title={item.updatedAt}
        >
          <ActorBadge actor={item.updatedBy} className="size-4" />
          {timeAgo(item.updatedAt)}
        </span>
      </div>
    </div>
  );
}
