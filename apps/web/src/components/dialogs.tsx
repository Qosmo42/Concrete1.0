import { BOARD_STATUSES, ItemStatus, type Project, STATUS_LABELS } from "@agent-board/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useBoardActions } from "@/hooks/board";
import { navigate, projectPath } from "@/lib/router";
import { getSetting, setSetting } from "@/lib/settings";
import { Button } from "./ui/button";
import { Dialog, Field, inputClass } from "./ui/dialog";

interface DialogProps {
  open: boolean;
  onClose: () => void;
}

/** Forms mount only while open, so each opening starts with fresh state. */
export function NewProjectDialog({ open, onClose }: DialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title="New project">
      {open && <NewProjectForm onClose={onClose} />}
    </Dialog>
  );
}

function NewProjectForm({ onClose }: { onClose: () => void }) {
  const { createProject } = useBoardActions();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [goal, setGoal] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    createProject.mutate(
      { name, goal, key: key.trim() ? key.trim().toUpperCase() : undefined },
      {
        onSuccess: (project) => {
          onClose();
          navigate(projectPath(project.key));
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5">
      <Field label="Name">
        <input
          autoFocus
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          placeholder="e.g. Video channel"
        />
      </Field>
      <Field label="Goal" hint="Optional. Shown at the top of the project.">
        <input
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          className={inputClass}
          placeholder="e.g. Publish 10 videos"
        />
      </Field>
      <Field
        label="Key"
        hint="Optional. 2-6 capital letters used in task ids like VC-12. Made from the name if empty."
      >
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className={`${inputClass} font-mono uppercase`}
          maxLength={6}
          placeholder="VC"
        />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!name.trim() || createProject.isPending}>
          Create project
        </Button>
      </div>
    </form>
  );
}

interface NewTaskProps {
  projects: readonly Project[];
  defaultProjectId: string | undefined;
}

export function NewTaskDialog({ open, onClose, ...props }: DialogProps & NewTaskProps) {
  return (
    <Dialog open={open} onClose={onClose} title="New task">
      {open &&
        (props.projects.length === 0 ? (
          <p className="text-muted">Create a project first.</p>
        ) : (
          <NewTaskForm onClose={onClose} {...props} />
        ))}
    </Dialog>
  );
}

function NewTaskForm({
  onClose,
  projects,
  defaultProjectId,
}: NewTaskProps & { onClose: () => void }) {
  const { createItem } = useBoardActions();
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(defaultProjectId ?? projects[0]?.id ?? "");
  const [status, setStatus] = useState<ItemStatus>("todo");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    createItem.mutate({ projectId, title, status }, { onSuccess: onClose });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5">
      <Field label="Title">
        <input
          autoFocus
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Project">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={inputClass}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select
            value={status}
            onChange={(e) => {
              const parsed = ItemStatus.safeParse(e.target.value);
              if (parsed.success) setStatus(parsed.data);
            }}
            className={inputClass}
          >
            {[...BOARD_STATUSES, "none" as const].map((value) => (
              <option key={value} value={value}>
                {STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!title.trim() || !projectId || createItem.isPending}
        >
          Add task
        </Button>
      </div>
    </form>
  );
}

export function SettingsDialog({ open, onClose }: DialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Settings">
      {open && <SettingsForm onClose={onClose} />}
    </Dialog>
  );
}

function SettingsForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(() => getSetting("name"));
  const [token, setToken] = useState(() => getSetting("token"));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSetting("name", name.trim());
    setSetting("token", token.trim());
    void queryClient.invalidateQueries();
    onClose();
  };

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const tokenFlag = token.trim() ? ` \\\n  --header "Authorization: Bearer ${token.trim()}"` : "";
  const command = `claude mcp add --transport http agent-board ${origin}/mcp \\\n  --header "x-actor-name: claude-code@$(hostname -s)"${tokenFlag}`;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5">
      <Field label="Your name" hint="Shown in the history for changes made from this browser.">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          maxLength={80}
        />
      </Field>
      <Field
        label="Access token"
        hint="Only needed if the server was started with AGENT_BOARD_TOKEN."
      >
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className={`${inputClass} font-mono`}
          autoComplete="off"
        />
      </Field>
      <div className="flex flex-col gap-1.5 text-[12.5px]">
        <span className="text-muted">Connect an agent (Claude Code)</span>
        <CopyBlock text={command} />
        <span className="text-[11.5px] text-muted-2">
          Any MCP client that supports Streamable HTTP works with the same URL.
        </span>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary">
          Save
        </Button>
      </div>
    </form>
  );
}

function CopyBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg border border-border bg-background p-2.5 pr-9 font-mono text-[11.5px] whitespace-pre text-muted">
        {text}
      </pre>
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-1.5 right-1.5"
        aria-label="Copy"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}
