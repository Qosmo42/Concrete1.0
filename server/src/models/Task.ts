import { Schema, model, Document, Types } from 'mongoose';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export interface ITask extends Document {
   id:string;
  project: Types.ObjectId;
  workspace: Types.ObjectId;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assignee: Types.ObjectId | null;
  dueDate: Date | null;
  order: number;
  reminderSent: boolean;
  completedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueDate: { type: Date, default: null },
    order: { type: Number, default: 0 },
    reminderSent: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

taskSchema.index({ project: 1, status: 1, order: 1 });
taskSchema.index({ assignee: 1, dueDate: 1 });

export const Task = model<ITask>('Task', taskSchema);