import type { Project } from "@agent-board/contracts";
import { Plus, Settings } from "lucide-react";
import type { LiveStatus } from "@/hooks/board";
import { navigate } from "@/lib/router";
import { useSetting } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

const LIVE_LABEL: Record<LiveStatus, string> = {
  live: "Live",
  connecting: "Connecting…",
  offline: "Offline",
};

export function TopBar({
  project,
  live,
  onNewTask,
  onSettings,
}: {
  project: Project | undefined;
  live: LiveStatus;
  onNewTask: () => void;
  onSettings: () => void;
}) {
  const name = useSetting("name");
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4">
      <img src="/favicon.svg" alt="" className="size-[22px]" />
      <nav className="flex min-w-0 items-center gap-1.5 font-medium whitespace-nowrap text-muted">
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate("/");
          }}
          className="rounded-md px-1.5 py-0.5 hover:bg-elevated hover:text-foreground"
        >
          All projects
        </a>
        {project && (
          <>
            <span className="text-muted-3">/</span>
            <span className="flex min-w-0 items-center gap-2 truncate text-foreground">
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: project.color }}
              />
              <span className="truncate">{project.name}</span>
            </span>
          </>
        )}
      </nav>
      <div className="flex-1" />
      <span
        className="hidden items-center gap-1.5 text-xs text-muted sm:flex"
        title="Changes from people and agents appear here instantly"
      >
        <span
          className={cn(
            "size-1.5 rounded-full",
            live === "live" && "bg-status-done shadow-[0_0_0_3px_rgb(74_222_128/0.15)]",
            live === "connecting" && "bg-status-progress",
            live === "offline" && "bg-danger",
          )}
        />
        {LIVE_LABEL[live]}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onClick={onSettings}
        title="Your name, access token and agent setup"
      >
        <Settings />
        <span className="hidden sm:inline">{name}</span>
      </Button>
      <Button variant="primary" size="sm" onClick={onNewTask}>
        <Plus />
        <span className="hidden sm:inline">New task</span>
        <kbd className="ml-0.5 hidden rounded sm:inline border border-zinc-400 px-1 font-mono text-[10.5px] leading-4 text-zinc-600">
          N
        </kbd>
      </Button>
    </header>
  );
}
