import type { Actor } from "@agent-board/contracts";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";

/** Round avatar: blue initial for people, violet bot for agents. */
export function ActorBadge({ actor, className }: { actor: Actor; className?: string }) {
  const isAgent = actor.kind === "agent";
  return (
    <span
      title={`${isAgent ? "Agent" : "Person"}: ${actor.name}`}
      className={cn(
        "inline-grid size-[18px] shrink-0 place-items-center rounded-full text-[9px] font-semibold uppercase ring-1 ring-inset",
        isAgent ? "bg-agent/12 text-agent ring-agent/35" : "bg-human/12 text-human ring-human/35",
        className,
      )}
    >
      {isAgent ? <Bot className="size-[11px]" /> : (actor.name[0] ?? "?")}
    </span>
  );
}
