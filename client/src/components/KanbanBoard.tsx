import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { COLUMNS } from '../types';
import type { Task, TaskStatus } from '../types';

const PRIORITY_STYLE = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-amber-100 text-amber-700',
  high: 'bg-red-100 text-red-700',
};

const byOrder = (a: Task, b: Task) => a.order - b.order;

function CardBody({ task }: { task: Task }) {
  const overdue = task.dueDate && task.status !== 'done' && new Date(task.dueDate) < new Date();
  return (
    <>
      <p className="font-medium">{task.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 capitalize ${PRIORITY_STYLE[task.priority]}`}>
          {task.priority}
        </span>
        {task.dueDate && (
          <span className={overdue ? 'font-medium text-red-600' : 'text-slate-500'}>
            Due {new Date(task.dueDate).toLocaleDateString()}
          </span>
        )}
        {task.assignee && (
          <span
            title={task.assignee.name}
            className="ml-auto flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 font-semibold text-indigo-700"
          >
            {task.assignee.name.charAt(0).toUpperCase()}
          </span>
        )}
      </div>
    </>
  );
}

function TaskCard({ task, disabled, onOpen }: { task: Task; disabled: boolean; onOpen: (t: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task._id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(task)}
      className={`rounded-lg border border-slate-200 bg-white p-3 shadow-sm hover:border-indigo-300 ${
        disabled ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      <CardBody task={task} />
    </div>
  );
}

function Column({
  status,
  title,
  tasks,
  disabled,
  onOpen,
}: {
  status: TaskStatus;
  title: string;
  tasks: Task[];
  disabled: boolean;
  onOpen: (t: Task) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <div className={`flex min-h-64 flex-col rounded-xl p-3 ${isOver ? 'bg-indigo-50' : 'bg-slate-100'}`}>
      <h3 className="mb-3 flex items-center justify-between text-sm font-semibold text-slate-600">
        {title}
        <span className="rounded-full bg-white px-2 py-0.5 text-xs">{tasks.length}</span>
      </h3>
      <div ref={setNodeRef} className="flex flex-1 flex-col gap-2">
        <SortableContext items={tasks.map((t) => t._id)} strategy={verticalListSortingStrategy}>
          {tasks.map((t) => (
            <TaskCard key={t._id} task={t} disabled={disabled} onOpen={onOpen} />
          ))}
        </SortableContext>
      </div>
    </div>
  );
}

interface Props {
  tasks: Task[];
  canDrag: boolean;
  onMove: (taskId: string, status: TaskStatus, order: number) => void;
  onOpen: (task: Task) => void;
}

export default function KanbanBoard({ tasks, canDrag, onMove, onOpen }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);

  // distance: 6 means a plain click opens the modal, only a real drag moves the card
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  function handleDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;

    const task = tasks.find((t) => t._id === active.id);
    if (!task) return;

    const overId = String(over.id);
    const overTask = tasks.find((t) => t._id === overId);
    if (overTask && overTask._id === task._id) return; // dropped on itself

    const targetStatus = (overTask ? overTask.status : overId) as TaskStatus;
    if (!COLUMNS.some((c) => c.status === targetStatus)) return;

    const column = tasks.filter((t) => t.status === targetStatus).sort(byOrder);
    const without = column.filter((t) => t._id !== task._id);

    // where does the card land?
    let index = without.length; // dropped on empty column area: bottom
    if (overTask) {
      const overIndex = without.findIndex((t) => t._id === overTask._id);
      const oldIndex = column.findIndex((t) => t._id === task._id);
      const overOldIndex = column.findIndex((t) => t._id === overTask._id);
      // moving down inside the same column lands after the card we're over
      index = oldIndex !== -1 && oldIndex < overOldIndex ? overIndex + 1 : overIndex;
    }

    // float ordering: take the midpoint of the two neighbours, so only ONE task changes
    const prev = without[index - 1]?.order;
    const next = without[index]?.order;
    let order: number;
    if (prev !== undefined && next !== undefined) order = (prev + next) / 2;
    else if (prev !== undefined) order = prev + 1000;
    else if (next !== undefined) order = next / 2;
    else order = 1000;

    if (task.status === targetStatus && task.order === order) return;
    onMove(task._id, targetStatus, order);
  }

  const activeTask = tasks.find((t) => t._id === activeId);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((c) => (
          <Column
            key={c.status}
            status={c.status}
            title={c.title}
            tasks={tasks.filter((t) => t.status === c.status).sort(byOrder)}
            disabled={!canDrag}
            onOpen={onOpen}
          />
        ))}
      </div>
      <DragOverlay>
        {activeTask ? (
          <div className="rounded-lg border border-indigo-300 bg-white p-3 shadow-lg">
            <CardBody task={activeTask} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}