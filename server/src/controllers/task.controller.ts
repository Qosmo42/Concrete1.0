import mongoose from 'mongoose';
import { z } from 'zod';
import { Task, TASK_STATUSES, PRIORITIES } from '../models/Task';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { emitToProject } from '../sockets/io';
import { enqueueNotification } from '../queues';
import { logActivity } from '../utils/activity';
import { invalidate, analyticsKey } from '../utils/cache';

const dateString = z.string().refine((d) => !isNaN(Date.parse(d)), 'Invalid date');

const taskFields = z.object({
  title: z.string().min(1, 'Title is required').max(120),
  description: z.string().max(2000).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assignee: z.string().nullable().optional(),
  dueDate: dateString.nullable().optional(),
});

const moveSchema = z.object({
  status: z.enum(TASK_STATUSES),
  order: z.number(),
});

const listQuery = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assignee: z.string().optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const STATUS_LABEL: Record<string, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
};

function assertAssigneeIsMember(req: any, assignee: string | null | undefined) {
  if (!assignee) return;
  if (!mongoose.isValidObjectId(assignee)) throw new ApiError(400, 'Invalid assignee id');
  const ok = req.workspace.members.some((m: any) => m.user.toString() === assignee);
  if (!ok) throw new ApiError(400, 'Assignee must be a member of this workspace');
}

function notifyAssigned(
  assigneeId: string | null | undefined,
  actor: { id: string; name: string },
  task: { id: string; title: string; project: any }
) {
  if (!assigneeId || assigneeId === actor.id) return; // don't notify yourself
  enqueueNotification({
    userId: assigneeId,
    type: 'ASSIGNED',
    message: `${actor.name} assigned you "${task.title}"`,
    projectId: task.project.toString(),
    taskId: task.id,
  });
}

// call BEFORE assigning task.status = newStatus
function syncCompletedAt(task: { status: string; completedAt: Date | null }, newStatus: string) {
  if (newStatus === 'done' && task.status !== 'done') task.completedAt = new Date();
  else if (newStatus !== 'done') task.completedAt = null;
}

// GET /api/projects/:projectId/tasks  (viewer+)
export const listTasks = asyncHandler(async (req, res) => {
  const { status, priority, assignee, q, page, limit } = listQuery.parse(req.query);

  const filter: Record<string, any> = { project: req.project!._id };
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (assignee) {
    if (!mongoose.isValidObjectId(assignee)) throw new ApiError(400, 'Invalid assignee id');
    filter.assignee = assignee;
  }
  if (q) filter.title = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .sort({ order: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('assignee', 'name email'),
    Task.countDocuments(filter),
  ]);

  res.json({ tasks, total, page, pages: Math.ceil(total / limit) });
});

// POST /api/projects/:projectId/tasks  (member+)
export const createTask = asyncHandler(async (req, res) => {
  const data = taskFields.parse(req.body);
  assertAssigneeIsMember(req, data.assignee);

  const status = data.status ?? 'todo';
  const last = await Task.findOne({ project: req.project!._id, status }).sort({ order: -1 });
  const order = last ? last.order + 1000 : 1000;

  const task = await Task.create({
    project: req.project!._id,
    workspace: req.workspace!._id,
    title: data.title,
    description: data.description ?? '',
    status,
    priority: data.priority ?? 'medium',
    assignee: data.assignee || null,
    dueDate: data.dueDate ? new Date(data.dueDate) : null,
    order,
    completedAt: status === 'done' ? new Date() : null,
    createdBy: req.user!._id,
  });

  notifyAssigned(task.assignee?.toString(), req.user!, task);
  logActivity({
    workspace: task.workspace,
    actor: req.user!._id as any,
    action: 'task.created',
    entityType: 'task',
    entityId: task._id as any,
    message: `${req.user!.name} created task "${task.title}"`,
  });

  await task.populate('assignee', 'name email');
  invalidate(analyticsKey(req.project!.id));
  emitToProject(req.project!.id, 'task:created', { task, by: req.user!.id });

  res.status(201).json({ task });
});

// PATCH /api/tasks/:taskId  (member+)
export const updateTask = asyncHandler(async (req, res) => {
  const data = taskFields.partial().parse(req.body);
  const task = req.task!;
  assertAssigneeIsMember(req, data.assignee);

  const prevAssignee = task.assignee?.toString() ?? null;

  if (data.title !== undefined) task.title = data.title;
  if (data.description !== undefined) task.description = data.description;
  if (data.priority !== undefined) task.priority = data.priority;
  if (data.status !== undefined) {
    syncCompletedAt(task, data.status);
    task.status = data.status;
  }
  if (data.assignee !== undefined) task.assignee = (data.assignee as any) || null;
  if (data.dueDate !== undefined) {
    task.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    task.reminderSent = false;
  }

  await task.save();

  const newAssignee = task.assignee?.toString() ?? null;
  const assigneeChanged = newAssignee !== prevAssignee;
  if (assigneeChanged) notifyAssigned(newAssignee, req.user!, task);

  await task.populate('assignee', 'name email');

  const assigneeName = (task.assignee as any)?.name;
  logActivity({
    workspace: task.workspace,
    actor: req.user!._id as any,
    action: assigneeChanged ? 'task.assigned' : 'task.updated',
    entityType: 'task',
    entityId: task._id as any,
    message:
      assigneeChanged && assigneeName
        ? `${req.user!.name} assigned "${task.title}" to ${assigneeName}`
        : `${req.user!.name} updated task "${task.title}"`,
  });

  invalidate(analyticsKey(task.project.toString()));
  emitToProject(task.project.toString(), 'task:updated', { task, by: req.user!.id });

  res.json({ task });
});

// PATCH /api/tasks/:taskId/move  (member+)
export const moveTask = asyncHandler(async (req, res) => {
  const { status, order } = moveSchema.parse(req.body);
  const task = req.task!;
  const from = task.status;

  syncCompletedAt(task, status);
  task.status = status;
  task.order = order;
  await task.save();
  await task.populate('assignee', 'name email');

  // only log real column changes, not reordering inside a column
  if (from !== status) {
    logActivity({
      workspace: task.workspace,
      actor: req.user!._id as any,
      action: 'task.moved',
      entityType: 'task',
      entityId: task._id as any,
      message: `${req.user!.name} moved "${task.title}" from ${STATUS_LABEL[from]} to ${STATUS_LABEL[status]}`,
    });
  }

  invalidate(analyticsKey(task.project.toString()));
  emitToProject(task.project.toString(), 'task:moved', { task, by: req.user!.id });

  res.json({ task });
});

// DELETE /api/tasks/:taskId  (member+)
export const deleteTask = asyncHandler(async (req, res) => {
  const task = req.task!;
  const projectId = task.project.toString();
  const taskId = task.id;

  logActivity({
    workspace: task.workspace,
    actor: req.user!._id as any,
    action: 'task.deleted',
    entityType: 'task',
    entityId: task._id as any,
    message: `${req.user!.name} deleted task "${task.title}"`,
  });

  await task.deleteOne();
  invalidate(analyticsKey(projectId));
  emitToProject(projectId, 'task:deleted', { taskId, by: req.user!.id });

  res.json({ message: 'Task deleted' });
});