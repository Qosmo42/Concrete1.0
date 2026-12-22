import { Types } from 'mongoose';
import { ActivityLog } from '../models/ActivityLog';

type Id = Types.ObjectId | string;

interface ActivityInput {
  workspace: Id;
  actor: Id;
  action: string;
  entityType: 'task' | 'project' | 'member' | 'comment';
  entityId?: Id;
  message: string;
}

// Fire and forget: a logging failure must never break the user's request
export function logActivity(input: ActivityInput) {
  ActivityLog.create(input).catch((err) => console.error('Activity log failed:', err.message));
}