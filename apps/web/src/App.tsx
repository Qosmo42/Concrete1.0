import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { NewProjectDialog, NewTaskDialog, SettingsDialog } from "@/components/dialogs";
import { TopBar } from "@/components/top-bar";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/dialog";
import { useBoard, useBoardActions, useLiveUpdates } from "@/hooks/board";
import { ApiError, api } from "@/lib/api";
import { navigate, useRoute } from "@/lib/router";
import { getSetting, setSetting } from "@/lib/settings";
import { AllView } from "@/views/all-view";
import { ProjectView } from "@/views/project-view";

type DialogName = "task" | "project" | "settings" | null;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export function App() {
  const route = useRoute();
  const live = useLiveUpdates();
  const board = useBoard();
  const { undo } = useBoardActions();
  const [dialog, setDialog] = useState<DialogName>(null);

  const projects = board.data?.projects ?? [];
  const project =
    route.name === "project"
      ? projects.find(
          (candidate) => candidate.key === route.key.toUpperCase() || candidate.id === route.key,
        )
      : undefined;

  // Global shortcuts: N = new task, ⌘Z = undo my last change (outside text fields).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || dialog) return;
      if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setDialog("task");
      }
      if (event.key.toLowerCase() === "z" && (event.metaKey || event.ctrlKey) && !event.shiftKey) {
        event.preventDefault();
        void api.events(undefined, 50).then((events) => {
          const mine = events.find(
            (e) => e.undoable && e.actor.kind === "human" && e.actor.name === getSetting("name"),
          );
          if (mine) undo.mutate(mine.id);
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, undo]);

  if (board.error instanceof ApiError && board.error.status === 401) return <TokenGate />;

  let content;
  if (board.isPending) {
    content = <p className="p-6 text-muted-2">Loading…</p>;
  } else if (board.error) {
    content = (
      <div className="p-6">
        <p className="text-danger">Could not load the board: {board.error.message}</p>
        <Button className="mt-3" onClick={() => void board.refetch()}>
          Try again
        </Button>
      </div>
    );
  } else if (route.name === "project" && !project) {
    content = (
      <div className="p-6">
        <p className="text-muted">No project "{route.key}".</p>
        <Button className="mt-3" onClick={() => navigate("/")}>
          All projects
        </Button>
      </div>
    );
  } else if (project && route.name === "project") {
    content = <ProjectView project={project} items={board.data.items} focusId={route.focusId} />;
  } else {
    content = (
      <AllView
        projects={projects}
        items={board.data.items}
        onNewProject={() => setDialog("project")}
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar
        project={project}
        live={live}
        onNewTask={() => setDialog("task")}
        onSettings={() => setDialog("settings")}
      />
      <main className="flex min-h-0 min-w-0 flex-1">{content}</main>
      <NewTaskDialog
        open={dialog === "task"}
        onClose={() => setDialog(null)}
        projects={projects.filter((candidate) => !candidate.archivedAt)}
        defaultProjectId={project?.id}
      />
      <NewProjectDialog open={dialog === "project"} onClose={() => setDialog(null)} />
      <SettingsDialog open={dialog === "settings"} onClose={() => setDialog(null)} />
    </div>
  );
}

function TokenGate() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(getSetting("token"));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSetting("token", token.trim());
    void queryClient.invalidateQueries();
  };
  return (
    <div className="grid h-full place-items-center p-6">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-3 rounded-xl border border-border bg-panel p-5"
      >
        <div className="flex items-center gap-2 font-semibold">
          <KeyRound className="size-4" />
          Access token needed
        </div>
        <p className="text-[12.5px] text-muted">
          This board was started with AGENT_BOARD_TOKEN. Paste the token to continue.
        </p>
        <input
          type="password"
          autoFocus
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className={`${inputClass} font-mono`}
        />
        <Button type="submit" variant="primary" disabled={!token.trim()}>
          Continue
        </Button>
      </form>
    </div>
  );
}
