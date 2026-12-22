import type { Item, Project } from "@agent-board/contracts";
import { History, Target, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ActivityFeed } from "@/components/activity-feed";
import { Board } from "@/components/board";
import { Outline } from "@/components/outline";
import { Button } from "@/components/ui/button";
import { useBoardActions } from "@/hooks/board";
import { navigate, projectPath } from "@/lib/router";
import { cn } from "@/lib/utils";

type Pane = "outline" | "board";

/** One project: the outline (left) and its board (right), always in sync. */
export function ProjectView({
  project,
  items,
  focusId,
}: {
  project: Project;
  items: readonly Item[];
  focusId: string | null;
}) {
  const actions = useBoardActions();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pane, setPane] = useState<Pane>("outline");
  const projectItems = useMemo(
    () => items.filter((item) => item.projectId === project.id),
    [items, project.id],
  );
  const projects = useMemo(() => new Map([[project.id, project]]), [project]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <section
        className={cn(
          "min-h-0 w-full min-w-0 flex-col border-border lg:flex lg:w-[46%] lg:min-w-[420px] lg:border-r",
          pane === "outline" ? "flex" : "hidden",
        )}
      >
        <ProjectHeader project={project} pane={pane} onPane={setPane} />
        <Outline project={project} items={projectItems} focusId={focusId} />
      </section>

      <section
        className={cn(
          "min-h-0 min-w-0 flex-1 flex-col lg:flex",
          pane === "board" ? "flex" : "hidden",
        )}
      >
        <div className="flex items-end gap-3 px-4 pt-4 pb-2.5">
          <div>
            <h2 className="text-[15px] font-semibold">Board</h2>
            <p className="text-[12.5px] text-muted">Items with a status. Drag to change it.</p>
          </div>
          <div className="flex-1" />
          <PaneSwitch pane={pane} onPane={setPane} className="lg:hidden" />
          <Button
            size="sm"
            variant={historyOpen ? "outline" : "ghost"}
            onClick={() => setHistoryOpen((open) => !open)}
          >
            <History />
            History
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 px-4 pb-4">
          <Board
            items={projectItems}
            projects={projects}
            highlightId={focusId}
            onStatusChange={(item, status) =>
              actions.updateItem.mutate({ id: item.id, input: { status } })
            }
            onOpen={(item) => {
              setPane("outline");
              navigate(projectPath(project.key, item.id));
            }}
            onAdd={(status, title) =>
              actions.createItem.mutate({ projectId: project.id, title, status })
            }
          />
        </div>
      </section>

      {historyOpen && (
        <aside className="absolute inset-y-0 right-0 z-10 flex w-[min(360px,100%)] flex-col border-l border-border bg-panel shadow-[-20px_0_40px_rgb(0_0_0/0.35)]">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <History className="size-3.5 text-muted" />
            <span className="font-medium">History</span>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto"
              onClick={() => setHistoryOpen(false)}
              aria-label="Close history"
            >
              <X />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <ActivityFeed projectId={project.id} />
          </div>
        </aside>
      )}
    </div>
  );
}

function ProjectHeader({
  project,
  pane,
  onPane,
}: {
  project: Project;
  pane: Pane;
  onPane: (pane: Pane) => void;
}) {
  const { updateProject } = useBoardActions();
  const save = (field: "name" | "goal", value: string) => {
    const next = value.trim();
    if (next !== project[field] && (field === "goal" || next)) {
      updateProject.mutate({ ref: project.id, input: { [field]: next } });
    }
  };

  return (
    <div className="flex items-start gap-3 px-[22px] pt-4 pb-2">
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-1.5 text-[11.5px] text-muted-2">
          <span className="size-2 rounded-[2px]" style={{ background: project.color }} />
          {project.key} · plan
        </div>
        <EditableText
          key={`name-${project.name}`}
          value={project.name}
          onSave={(value) => save("name", value)}
          className="text-[17px] font-semibold"
          label="Project name"
        />
        <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
          <Target className="size-3.5 shrink-0" />
          <EditableText
            key={`goal-${project.goal}`}
            value={project.goal}
            placeholder="Add a goal"
            onSave={(value) => save("goal", value)}
            className="text-[12.5px] text-muted"
            label="Project goal"
          />
        </div>
      </div>
      <PaneSwitch pane={pane} onPane={onPane} className="lg:hidden" />
    </div>
  );
}

function EditableText({
  value,
  placeholder,
  onSave,
  className,
  label,
}: {
  value: string;
  placeholder?: string;
  onSave: (value: string) => void;
  className?: string;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      value={draft}
      placeholder={placeholder}
      aria-label={label}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => onSave(draft)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
      className={cn(
        "w-full min-w-0 rounded bg-transparent outline-none placeholder:text-muted-3 focus:bg-elevated",
        className,
      )}
    />
  );
}

function PaneSwitch({
  pane,
  onPane,
  className,
}: {
  pane: Pane;
  onPane: (pane: Pane) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex rounded-lg border border-border bg-panel p-0.5", className)}>
      {(["outline", "board"] as const).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onPane(value)}
          className={cn(
            "h-6 rounded-md px-2.5 text-xs font-medium capitalize",
            pane === value ? "bg-elevated text-foreground" : "text-muted",
          )}
        >
          {value}
        </button>
      ))}
    </div>
  );
}
