import type { BoardEvent } from "@agent-board/contracts";
import { Undo2 } from "lucide-react";
import { useBoardActions, useEvents } from "@/hooks/board";
import { useSetting } from "@/lib/settings";
import { cn, timeAgo } from "@/lib/utils";
import { ActorBadge } from "./ui/actor-badge";

/** Newest-first history with who did what. Any undoable change can be reverted in place. */
export function ActivityFeed({ projectId }: { projectId?: string }) {
  const { data: events, isPending, error } = useEvents(projectId);
  const { undo } = useBoardActions();
  const myName = useSetting("name");

  if (isPending) return <p className="text-muted-2">Loading…</p>;
  if (error) return <p className="text-danger">{error.message}</p>;
  if (events.length === 0) return <p className="text-muted-2">No activity yet.</p>;

  return (
    <ol className="flex flex-col gap-3">
      {events.map((event) => (
        <EventRow
          key={event.id}
          event={event}
          isMe={event.actor.kind === "human" && event.actor.name === myName}
          undoing={undo.isPending && undo.variables === event.id}
          onUndo={() => undo.mutate(event.id)}
        />
      ))}
    </ol>
  );
}

function EventRow({
  event,
  isMe,
  undoing,
  onUndo,
}: {
  event: BoardEvent;
  isMe: boolean;
  undoing: boolean;
  onUndo: () => void;
}) {
  const undone = event.undoneByEventId !== null;
  return (
    <li className="group flex gap-2.5 text-[12.5px] text-foreground-soft">
      <ActorBadge actor={event.actor} className="mt-px" />
      <div className="min-w-0 flex-1">
        <div className={cn("break-words", undone && "text-muted-2 line-through")}>
          <span className="font-medium text-foreground">{isMe ? "you" : event.actor.name}</span>{" "}
          {event.summary}
        </div>
        <div className="text-[11.5px] text-muted-2" title={event.at}>
          {timeAgo(event.at)}
          {event.actor.kind === "agent" && " · agent"}
          {undone && " · undone"}
        </div>
      </div>
      {event.undoable && (
        <button
          type="button"
          onClick={onUndo}
          disabled={undoing}
          title="Undo this change"
          className="grid size-6 shrink-0 place-items-center rounded-md text-muted-3 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-elevated hover:text-foreground focus-visible:opacity-100 disabled:opacity-50"
        >
          <Undo2 className="size-3.5" />
        </button>
      )}
    </li>
  );
}
