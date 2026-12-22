import {
  BOARD_STATUSES,
  type BoardStatus,
  type Item,
  type ItemStatus,
  type Project,
  STATUS_LABELS,
} from "@agent-board/contracts";
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Plus } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { childProgress } from "@/lib/tree";
import { cn } from "@/lib/utils";
import { ItemCard } from "./item-card";
import { StatusIcon } from "./ui/status-icon";

export interface BoardProps {
  /** Every item in scope, including outline-only ones (used for parents and progress). */
  items: readonly Item[];
  projects: ReadonlyMap<string, Project>;
  showProject?: boolean;
  highlightId?: string | null;
  onStatusChange: (item: Item, status: ItemStatus) => void;
  onOpen: (item: Item) => void;
  /** When set, each column gets an inline "Add task" input. */
  onAdd?: (status: BoardStatus, title: string) => void;
}

const isBoardStatus = (value: unknown): value is BoardStatus =>
  typeof value === "string" && (BOARD_STATUSES as readonly string[]).includes(value);

/** Kanban columns for every item that has a status. Drag a card to change its status. */
export function Board({
  items,
  projects,
  showProject,
  highlightId,
  onStatusChange,
  onOpen,
  onAdd,
}: BoardProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  );
  const [activeId, setActiveId] = useState<string | null>(null);

  const { byId, progress, columns } = useMemo(() => {
    const lookup = new Map(items.map((item) => [item.id, item]));
    const grouped = new Map<BoardStatus, Item[]>(BOARD_STATUSES.map((status) => [status, []]));
    for (const item of items) if (isBoardStatus(item.status)) grouped.get(item.status)?.push(item);
    return { byId: lookup, progress: childProgress(items), columns: grouped };
  }, [items]);

  const active = activeId ? byId.get(activeId) : undefined;
  const cardProps = (item: Item) => ({
    item,
    parent: item.parentId ? byId.get(item.parentId) : undefined,
    project: showProject ? projects.get(item.projectId) : undefined,
    progress: progress.get(item.id),
  });

  const onDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const item = byId.get(String(event.active.id));
    const target = event.over?.id;
    if (item && isBoardStatus(target) && target !== item.status) onStatusChange(item, target);
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto">
        {BOARD_STATUSES.map((status) => (
          <Column
            key={status}
            status={status}
            count={columns.get(status)?.length ?? 0}
            onAdd={onAdd}
          >
            {(columns.get(status) ?? []).map((item) => (
              <DraggableCard key={item.id} id={item.id} onOpen={() => onOpen(item)}>
                <ItemCard
                  {...cardProps(item)}
                  highlighted={item.id === highlightId}
                  dragging={item.id === activeId}
                />
              </DraggableCard>
            ))}
          </Column>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {active ? <ItemCard {...cardProps(active)} overlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  status,
  count,
  onAdd,
  children,
}: {
  status: BoardStatus;
  count: number;
  onAdd?: ((status: BoardStatus, title: string) => void) | undefined;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section className="flex min-h-0 min-w-[200px] flex-1 flex-col rounded-[10px] border border-border bg-panel">
      <header className="flex items-center gap-2 px-3 py-2.5 font-medium">
        <StatusIcon status={status} />
        {STATUS_LABELS[status]}
        <span className="font-mono text-[11.5px] text-muted-2">{count}</span>
      </header>
      <div
        ref={setNodeRef}
        className={cn(
          "flex min-h-10 flex-1 flex-col gap-2 overflow-y-auto px-2 pt-0.5 pb-2",
          isOver &&
            "rounded-lg bg-white/[0.025] outline-1 -outline-offset-4 outline-border-strong outline-dashed",
        )}
      >
        {children}
        {onAdd && <InlineAdd onSubmit={(title) => onAdd(status, title)} />}
      </div>
    </section>
  );
}

function DraggableCard({
  id,
  onOpen,
  children,
}: {
  id: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  const { setNodeRef, attributes, listeners } = useDraggable({ id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen();
        listeners?.onKeyDown?.(event);
      }}
      className="rounded-[9px]"
    >
      {children}
    </div>
  );
}

function InlineAdd({ onSubmit }: { onSubmit: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex w-full items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-left text-[12.5px] text-muted-2 hover:bg-elevated hover:text-foreground-soft"
      >
        <Plus className="size-3.5" />
        Add task
      </button>
    );
  }
  return (
    <input
      autoFocus
      value={title}
      placeholder="Task name, then Enter"
      onChange={(event) => setTitle(event.target.value)}
      onBlur={() => {
        setEditing(false);
        setTitle("");
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.blur();
        if (event.key === "Enter" && title.trim()) {
          onSubmit(title.trim());
          setTitle("");
        }
      }}
      className="h-8 w-full rounded-lg border border-border-strong bg-card px-2.5 outline-none focus:ring-3 focus:ring-white/6"
    />
  );
}
