export type Role = 'owner' | 'admin' | 'member' | 'viewer';

export interface WorkspaceSummary {
  id: string;
  name: string;
  memberCount: number;
  myRole: Role;
}

export interface Member {
  user: { _id: string; name: string; email: string };
  role: Role;
}

export interface WorkspaceDetail {
  _id: string;
  name: string;
  members: Member[];
}

export interface Project {
  _id: string;
  name: string;
  description: string;
  workspace: string;
  createdAt: string;
}

export interface ActivityItem {
  _id: string;
  message: string;
  createdAt: string;
  actor?: { name: string };
}

export const isAdmin = (role?: Role) => role === 'owner' || role === 'admin';
export const canEdit = (role?: Role) => role === 'owner' || role === 'admin' || role === 'member';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type Priority = 'low' | 'medium' | 'high';

export const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: 'todo', title: 'To Do' },
  { status: 'in_progress', title: 'In Progress' },
  { status: 'done', title: 'Done' },
];

export interface UserRef {
  _id: string;
  name: string;
  email: string;
}

export interface Task {
  _id: string;
  project: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assignee: UserRef | null;
  dueDate: string | null;
  order: number;
}

export interface TaskComment {
  _id: string;
  task: string;
  text: string;
  author: UserRef;
  createdAt: string;
}

export interface NotificationItem {
  _id: string;
  type: 'ASSIGNED' | 'MENTION' | 'DEADLINE' | 'ADDED';
  message: string;
  projectId?: string;
  taskId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsData {
  total: number;
  completionRate: number;
  overdue: number;
  dueSoon: number;
  byStatus: { status: TaskStatus; count: number }[];
  byPriority: { priority: Priority; count: number }[];
  perMember: { userId: string | null; name: string; assigned: number; completed: number }[];
  trend: { date: string; created: number; completed: number; remaining: number }[];
}