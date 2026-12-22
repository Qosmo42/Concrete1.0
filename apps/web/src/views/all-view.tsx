import type { Actor, BoardEvent, Item, Project } from "@agent-board/contracts";
import { Archive, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { ActivityFeed } from "@/components/activity-feed";
import { Board } from "@/components/board";
import { ActorBadge } from "@/components/ui/actor-badge";
import { Button } from "@/components/ui/button";
import { useBoardActions, useEvents } from "@/hooks/board";
import { navigate, projectPath } from "@/lib/router";
import { countStatuses } from "@/lib/tree";
import { cn, timeAgo } from "@/lib/utils";

/** Everything: one board with every task from every active project, plus who is active. */
export function AllView({
  projects,
  items,
  onNewProject,
}: {
  projects: readonly Project[];
  items: readonly Item[];
  onNewProject: () => void;
}) {
  const actions = useBoardActions();
  const [showArchived, setShowArchived] = useState(false);
  const active = useMemo(() => projects.filter((project) => !project.archivedAt), [projects]);
  const archived = useMemo(() => projects.filter((project) => project.archivedAt), [projects]);
  const projectsById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects],
  );
  const activeIds = useMemo(() => new Set(active.map((project) => project.id)), [active]);
  const visibleItems = useMemo(
    () => items.filter((item) => activeIds.has(item.projectId)),
    [items, activeIds],
  );

  if (projects.length === 0) return <EmptyState onNewProject={onNewProject} />;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-end gap-4 px-5 pt-4 pb-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Everything</h1>
            <p className="text-[12.5px] text-muted">
              Every task with a status, from every project. Open a project to plan it.
            </p>
          </div>
          <div className="flex-1" />
          {archived.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setShowArchived((value) => !value)}>
              <Archive />
              {showArchived ? "Hide archived" : `Archived (${archived.length})`}
            </Button>
          )}
          <Button size="sm" onClick={onNewProject}>
            <Plus />
            New project
          </Button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto px-5 pb-3">
          {(showArchived ? [...active, ...archived] : active).map((project) => (
            <ProjectCard key={project.id} project={project} items={items} />
          ))}
        </div>

        <div className="flex min-h-0 flex-1 px-5 pb-5">
          <Board
            items={visibleItems}
            projects={projectsById}
            showProject
            onStatusChange={(item, status) =>
              actions.updateItem.mutate({ id: item.id, input: { status } })
            }
            onOpen={(item) => {
              const project = projectsById.get(item.projectId);
              if (project) navigate(projectPath(project.key, item.id));
            }}
          />
        </div>
      </div>

      <aside className="hidden w-[300px] shrink-0 flex-col border-l border-border xl:flex">
        <section className="border-b border-border px-4 py-3.5">
          <h2 className="mb-2.5 text-[11px] font-semibold tracking-wider text-muted-2 uppercase">
            Active in the last day
          </h2>
          <RecentActors />
        </section>
        <section className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
          <h2 className="mb-2.5 text-[11px] font-semibold tracking-wider text-muted-2 uppercase">
            Activity
          </h2>
          <ActivityFeed />
        </section>
      </aside>
    </div>
  );
}

function ProjectCard({ project, items }: { project: Project; items: readonly Item[] }) {
  const counts = useMemo(
    () => countStatuses(items.filter((item) => item.projectId === project.id)),
    [items, project.id],
  );
  const total = counts.todo + counts.in_progress + counts.done;
  const pct = (n: number) => (total === 0 ? 0 : (n / total) * 100);
  return (
    <button
      type="button"
      onClick={() => navigate(projectPath(project.key))}
      className={cn(
        "flex w-[240px] shrink-0 flex-col gap-2 rounded-[10px] border border-border bg-panel px-3 py-2.5 text-left hover:border-border-strong",
        project.archivedAt && "opacity-60",
      )}
    >
      <span className="flex w-full items-center gap-2 font-medium">
        <span className="size-2 shrink-0 rounded-[2.5px]" style={{ background: project.color }} />
        <span className="truncate">{project.name}</span>
        <span className="ml-auto font-mono text-[11px] text-muted-2">
          {counts.done}/{total}
        </span>
        <ChevronRight className="size-3.5 text-muted-2" />
      </span>
      <span className="flex h-1 w-full overflow-hidden rounded-sm bg-elevated">
        <span style={{ width: `${pct(counts.done)}%` }} className="bg-status-done" />
        <span style={{ width: `${pct(counts.in_progress)}%` }} className="bg-status-progress" />
      </span>
      <span className="truncate text-[11.5px] text-muted-2">
        {project.goal || `${project.key} · no goal yet`}
      </span>
    </button>
  );
}

function RecentActors() {
  const { data: events } = useEvents();
  const actors = useMemo(() => latestActors(events ?? []), [events]);
  if (actors.length === 0) return <p className="text-[12.5px] text-muted-2">Nobody yet.</p>;
  return (
    <ul className="flex flex-col gap-2 text-[12.5px] text-foreground-soft">
      {actors.map(({ actor, at }) => (
        <li key={`${actor.kind}:${actor.name}`} className="flex items-center gap-2">
          <ActorBadge actor={actor} />
          <span className="truncate">{actor.name}</span>
          <span className="ml-auto shrink-0 text-[11.5px] text-muted-2">{timeAgo(at)}</span>
        </li>
      ))}
    </ul>
  );
}

function latestActors(events: readonly BoardEvent[]): { actor: Actor; at: string }[] {
  const dayAgo = Date.now() - 86_400_000;
  const seen = new Map<string, { actor: Actor; at: string }>();
  for (const event of events) {
    if (Date.parse(event.at) < dayAgo) continue;
    const key = `${event.actor.kind}:${event.actor.name}`;
    if (!seen.has(key)) seen.set(key, { actor: event.actor, at: event.at });
  }
  return [...seen.values()];
}

function EmptyState({ onNewProject }: { onNewProject: () => void }) {
  return (
    <div className="grid flex-1 place-items-center p-6">
      <div className="max-w-md text-center">
        <h1 className="text-lg font-semibold">No projects yet</h1>
        <p className="mt-1.5 text-muted">
          Create one here, or connect an agent (Settings → Connect an agent) and ask it to set up
          your projects.
        </p>
        <Button variant="primary" className="mt-4" onClick={onNewProject}>
          <Plus />
          New project
        </Button>
      </div>
    </div>
  );
}
