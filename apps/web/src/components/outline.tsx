import type { Item, Project } from "@agent-board/contracts";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useBoardActions } from "@/hooks/board";
import { indentTarget, lastChild, outdentTarget, outlineRows, type OutlineRow } from "@/lib/tree";
import { cn } from "@/lib/utils";
import { ActorBadge } from "./ui/actor-badge";
import { StatusIcon, nextStatus } from "./ui/status-icon";

/** A not-yet-saved row. It becomes a real item once it has a title. */
interface Draft {
  parentId: string | null;
  /** Sibling to insert after. `null` = first child, `undefined` = last child. */
  afterId: string | null | undefined;
  title: string;
}

type Row = { kind: "item"; row: OutlineRow } | { kind: "draft"; depth: number };

export interface OutlineProps {
  project: Project;
  items: readonly Item[];
  focusId: string | null;
}

/**
 * Doc-style editor for a project's item tree. Enter adds a line, Tab / Shift+Tab nest,
 * Backspace on an empty line removes it, and the status icon cycles status.
 */
export function Outline({ project, items, focusId }: OutlineProps) {
  const actions = useBoardActions();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const draftRef = useRef<Draft | null>(null);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const focusItem = focusId
    ? (byId.get(focusId) ?? items.find((candidate) => candidate.shortId === focusId))
    : undefined;

  // Arriving from a board card: reveal the item by expanding its ancestors once per focus.
  // (State adjusted during render, as React recommends, instead of in an effect.)
  const [revealed, setRevealed] = useState<string | null>(null);
  if (focusItem && focusItem.id !== revealed) {
    setRevealed(focusItem.id);
    setCollapsed(expandAncestors(collapsed, focusItem, byId));
  }

  const itemRows = useMemo(() => outlineRows(items, collapsed), [items, collapsed]);
  const rows = useMemo(() => withDraft(itemRows, draft), [itemRows, draft]);

  useEffect(() => {
    if (!focusItem) return;
    const id = focusItem.id;
    requestAnimationFrame(() =>
      inputs.current.get(id)?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  }, [focusItem]);

  // Keyboard focus target that may not have rendered yet (a new draft, a moved row).
  const pendingFocus = useRef<string | null>(null);
  const flushFocus = () => {
    const key = pendingFocus.current;
    const input = key ? inputs.current.get(key) : undefined;
    if (!input) return;
    pendingFocus.current = null;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  };
  const setPendingFocus = (key: string) => {
    pendingFocus.current = key;
    requestAnimationFrame(flushFocus);
  };
  useEffect(flushFocus, [rows]);

  const focusRelative = (key: string, delta: -1 | 1) => {
    const keys = rows.map((row) => (row.kind === "draft" ? "draft" : row.row.item.id));
    const target = keys[keys.indexOf(key) + delta];
    if (target) setPendingFocus(target);
  };

  const openDraft = (next: Draft) => {
    if (next.parentId) setCollapsed((current) => without(current, next.parentId));
    setDraft(next);
    setPendingFocus("draft");
  };

  const saveDraft = async (current: Draft, keepGoing: boolean) => {
    const title = current.title.trim();
    if (!title) {
      setDraft(null);
      return;
    }
    setDraft(keepGoing ? { ...current, title: "" } : null);
    const created = await actions.createItem.mutateAsync({
      projectId: project.id,
      parentId: current.parentId,
      afterId: current.afterId,
      title,
    });
    if (keepGoing) {
      setDraft((latest) => (latest ? { ...latest, afterId: created.id } : latest));
      setPendingFocus("draft");
    }
  };

  const commitTitle = (item: Item, title: string) => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== item.title)
      actions.updateItem.mutate({ id: item.id, input: { title: trimmed } });
  };

  const onItemKeyDown = (event: KeyboardEvent<HTMLInputElement>, row: OutlineRow) => {
    const { item } = row;
    const value = event.currentTarget.value;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      actions.updateItem.mutate({ id: item.id, input: { status: nextStatus(item.status) } });
    } else if (event.key === "Enter") {
      event.preventDefault();
      commitTitle(item, value);
      const hasOpenChildren = row.childCount > 0 && !collapsed.has(item.id);
      openDraft(
        hasOpenChildren
          ? { parentId: item.id, afterId: null, title: "" }
          : { parentId: item.parentId, afterId: item.id, title: "" },
      );
    } else if (event.key === "Tab") {
      event.preventDefault();
      commitTitle(item, value);
      if (event.shiftKey) {
        const target = outdentTarget(items, item);
        if (target) actions.moveItem.mutate({ id: item.id, input: target });
      } else {
        const target = indentTarget(items, item);
        if (target) {
          setCollapsed((current) => without(current, target.id));
          actions.moveItem.mutate({ id: item.id, input: { parentId: target.id } });
        }
      }
      setPendingFocus(item.id);
    } else if (event.key === "Backspace" && value === "" && row.childCount === 0) {
      event.preventDefault();
      focusRelative(item.id, -1);
      actions.deleteItem.mutate(item.id);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      focusRelative(item.id, event.key === "ArrowUp" ? -1 : 1);
    } else if (event.key === "Escape") {
      event.currentTarget.blur();
    }
  };

  const onDraftKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!draft) return;
    if (event.key === "Enter") {
      event.preventDefault();
      void saveDraft(draft, true);
    } else if (event.key === "Escape") {
      setDraft(null);
    } else if (event.key === "Backspace" && draft.title === "") {
      event.preventDefault();
      focusRelative("draft", -1);
      setDraft(null);
    } else if (event.key === "Tab") {
      event.preventDefault();
      if (event.shiftKey) {
        const parent = draft.parentId ? byId.get(draft.parentId) : undefined;
        if (parent) openDraft({ ...draft, parentId: parent.parentId, afterId: parent.id });
      } else {
        const previous =
          typeof draft.afterId === "string"
            ? byId.get(draft.afterId)
            : draft.afterId === undefined
              ? lastChildOf(items, draft.parentId)
              : undefined;
        if (previous) openDraft({ ...draft, parentId: previous.id, afterId: undefined });
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusRelative("draft", -1);
    }
  };

  const register = (key: string) => (element: HTMLInputElement | null) => {
    if (element) inputs.current.set(key, element);
    else inputs.current.delete(key);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pt-1 pb-4">
        {rows.length === 0 && (
          <p className="px-2 py-6 text-muted-2">
            Nothing here yet. Click "Add item" or let an agent plan it.
          </p>
        )}
        {rows.map((entry) =>
          entry.kind === "draft" ? (
            <RowShell key="draft" depth={entry.depth}>
              <span className="w-4" />
              <span className="w-9 font-mono text-[11px] text-muted-3">+</span>
              <StatusIcon status="none" />
              <input
                ref={register("draft")}
                value={draft?.title ?? ""}
                placeholder="New item"
                onChange={(event) =>
                  setDraft((current) => current && { ...current, title: event.target.value })
                }
                onKeyDown={onDraftKeyDown}
                onBlur={(event) => {
                  // Tab re-parents the draft, which moves (and briefly blurs) this input.
                  // Only save once focus has really left it.
                  const input = event.currentTarget;
                  window.setTimeout(() => {
                    const current = draftRef.current;
                    if (current && document.activeElement !== input) void saveDraft(current, false);
                  }, 0);
                }}
                className="min-w-0 flex-1 bg-transparent py-0.5 outline-none placeholder:text-muted-3"
              />
            </RowShell>
          ) : (
            <ItemRow
              key={entry.row.item.id}
              row={entry.row}
              collapsed={collapsed.has(entry.row.item.id)}
              highlighted={focusItem?.id === entry.row.item.id}
              inputRef={register(entry.row.item.id)}
              onToggle={() =>
                setCollapsed((current) =>
                  current.has(entry.row.item.id)
                    ? without(current, entry.row.item.id)
                    : new Set([...current, entry.row.item.id]),
                )
              }
              onCycleStatus={() =>
                actions.updateItem.mutate({
                  id: entry.row.item.id,
                  input: { status: nextStatus(entry.row.item.status) },
                })
              }
              onCommit={(title) => commitTitle(entry.row.item, title)}
              onDelete={() => actions.deleteItem.mutate(entry.row.item.id)}
              onKeyDown={(event) => onItemKeyDown(event, entry.row)}
            />
          ),
        )}
        <button
          type="button"
          onClick={() => openDraft({ parentId: null, afterId: undefined, title: "" })}
          className="mt-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] text-muted-2 hover:bg-panel hover:text-foreground-soft"
        >
          <Plus className="size-3.5" />
          Add item
        </button>
      </div>
      <footer className="flex flex-wrap gap-x-3.5 gap-y-1 border-t border-border px-5 py-2.5 text-[11.5px] text-muted-2">
        <Hint keys="Enter">new line</Hint>
        <Hint keys="Tab">indent</Hint>
        <Hint keys="⇧Tab">outdent</Hint>
        <Hint keys="⌘Enter">next status</Hint>
        <Hint keys="⌫">delete empty line</Hint>
      </footer>
    </div>
  );
}

function ItemRow({
  row,
  collapsed,
  highlighted,
  inputRef,
  onToggle,
  onCycleStatus,
  onCommit,
  onDelete,
  onKeyDown,
}: {
  row: OutlineRow;
  collapsed: boolean;
  highlighted: boolean;
  inputRef: (element: HTMLInputElement | null) => void;
  onToggle: () => void;
  onCycleStatus: () => void;
  onCommit: (title: string) => void;
  onDelete: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const { item, depth, number, childCount } = row;
  // Local text only while typing; otherwise show the live title, so edits made elsewhere
  // (another tab, an agent) appear at once.
  const [typed, setTyped] = useState<string | null>(null);
  const title = typed ?? item.title;

  return (
    <RowShell depth={depth} highlighted={highlighted}>
      {childCount > 0 ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expand" : "Collapse"}
          className="grid size-4 place-items-center rounded text-muted-3 hover:text-foreground"
        >
          <ChevronRight
            className={cn("size-3.5 transition-transform", !collapsed && "rotate-90")}
          />
        </button>
      ) : (
        <span className="w-4" />
      )}
      <span className="min-w-9 shrink-0 font-mono text-[11px] text-muted-2">{number}</span>
      <button
        type="button"
        onClick={onCycleStatus}
        title="Change status"
        className="grid size-[18px] place-items-center rounded-[5px] hover:bg-card-hover"
      >
        <StatusIcon status={item.status} />
      </button>
      <input
        ref={inputRef}
        value={title}
        onFocus={() => setTyped(item.title)}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => {
          onCommit(title);
          setTyped(null);
        }}
        onKeyDown={onKeyDown}
        aria-label={`Title of ${item.shortId}`}
        className={cn(
          "min-w-0 flex-1 bg-transparent py-0.5 outline-none",
          depth > 1 ? "text-foreground-soft" : "text-foreground",
          item.status === "done" && "text-muted",
        )}
      />
      {collapsed && childCount > 0 && (
        <span className="text-[11px] text-muted-3">{childCount} hidden</span>
      )}
      <span className="flex items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <span className="font-mono text-[10.5px] text-muted-2">{item.shortId}</span>
        <ActorBadge actor={item.updatedBy} className="size-4" />
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${item.shortId}`}
          className="grid size-5 place-items-center rounded text-muted-3 hover:text-danger"
        >
          <Trash2 className="size-3.5" />
        </button>
      </span>
    </RowShell>
  );
}

function RowShell({
  depth,
  highlighted,
  children,
}: {
  depth: number;
  highlighted?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "group flex min-h-[30px] items-center gap-2 rounded-[7px] pr-2 hover:bg-panel focus-within:bg-elevated",
        highlighted && "bg-elevated ring-1 ring-border-strong",
      )}
      style={{ paddingLeft: 4 + depth * 24 }}
    >
      {children}
    </div>
  );
}

function Hint({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <kbd className="rounded border border-border-strong bg-elevated px-1.5 font-mono text-[10.5px] leading-4 text-muted">
        {keys}
      </kbd>
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ helpers

function without(set: ReadonlySet<string>, id: string | null): ReadonlySet<string> {
  if (!id || !set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

function expandAncestors(
  set: ReadonlySet<string>,
  item: Item,
  byId: ReadonlyMap<string, Item>,
): ReadonlySet<string> {
  let next = set;
  let parentId = item.parentId;
  while (parentId) {
    next = without(next, parentId);
    parentId = byId.get(parentId)?.parentId ?? null;
  }
  return next;
}

function lastChildOf(items: readonly Item[], parentId: string | null): Item | undefined {
  if (parentId) return lastChild(items, parentId) ?? undefined;
  const roots = items
    .filter((item) => item.parentId === null)
    .toSorted((a, b) => a.position - b.position);
  return roots.at(-1);
}

/** Inserts the draft row where it will land once saved. */
function withDraft(rows: readonly OutlineRow[], draft: Draft | null): Row[] {
  const result: Row[] = rows.map((row) => ({ kind: "item", row }));
  if (!draft) return result;

  const parentIndex = draft.parentId ? rows.findIndex((row) => row.item.id === draft.parentId) : -1;
  const depth = parentIndex >= 0 ? (rows[parentIndex]?.depth ?? 0) + 1 : 0;
  const endOfSubtree = (index: number) => {
    const baseDepth = rows[index]?.depth ?? 0;
    let end = index + 1;
    while (end < rows.length && (rows[end]?.depth ?? 0) > baseDepth) end++;
    return end;
  };

  let insertAt: number;
  if (typeof draft.afterId === "string") {
    const anchor = rows.findIndex((row) => row.item.id === draft.afterId);
    insertAt = anchor >= 0 ? endOfSubtree(anchor) : rows.length;
  } else if (draft.afterId === null) {
    insertAt = parentIndex + 1;
  } else {
    insertAt = parentIndex >= 0 ? endOfSubtree(parentIndex) : rows.length;
  }
  result.splice(insertAt, 0, { kind: "draft", depth });
  return result;
}
