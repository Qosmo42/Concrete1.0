export type RouteId =
  | 'overview'
  | 'calendar'
  | 'tasks'
  | 'projects'
  | 'finance'
  | 'insights'
  | 'habits-and-goals'
  | 'notifications'
  | 'settings';

export type CategoryDomain = 'Personal' | 'Professional';
export type PriorityLevel = 'Urgent' | 'High' | 'Medium' | 'Low';
export type TaskStatus = 'To do' | 'In progress' | 'Completed';
export type ProjectStatus = 'Active' | 'Completed' | 'Archived';
export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  dayLabel: string; // Mon..Sun
  dayNum: number;
  startTime: string; // e.g., '09:00'
  endTime: string; // e.g., '10:00'
  durationLabel: string;
  category: CategoryDomain;
  location: string;
  description: string;
  reminder: string;
  recurrence: string;
  hasConflict?: boolean;
  attendeesCount?: number;
  completed?: boolean;
}

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface TaskComment {
  id: string;
  author: string;
  initials: string;
  timeAgo: string;
  text: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  category: CategoryDomain;
  priority: PriorityLevel;
  status: TaskStatus;
  project: string;
  dueLabel: string;
  dueDateTime: string;
  estimatedDuration: string;
  scheduledBlock?: string;
  subtasks: SubtaskItem[];
  comments: TaskComment[];
  isTodayPriority?: boolean;
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  category: CategoryDomain;
  status: ProjectStatus;
  deadline: string;
  totalTasks: number;
  completedTasks: number;
  resourceName: string;
  tasks: { id: string; title: string; completed: boolean }[];
}

export interface TransactionItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  account: string;
  date: string;
  time: string;
  type: 'Income' | 'Expense' | 'Transfer';
  amount: number;
  paymentMethod?: string;
}

export interface BudgetCategory {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  spent: number;
  limit: number;
  alertThreshold: number;
  tone: 'primary' | 'secondary' | 'tertiary' | 'error';
}

export interface FinancialAccount {
  id: string;
  name: string;
  type: 'Bank Account' | 'Credit Card' | 'Digital Wallet' | 'Cash' | 'Investment';
  identifier: string;
  balance: number;
  limit?: number;
  currency: CurrencyCode;
  lastActivity: string;
  icon: string;
}

export interface HabitItem {
  id: string;
  title: string;
  category: string;
  frequency: 'Daily' | 'Weekdays' | 'Weekly';
  targetLabel: string;
  streakDays: number;
  completedToday: boolean;
  recentDots: boolean[];
}

export interface GoalItem {
  id: string;
  title: string;
  description: string;
  category: string;
  dueDate: string;
  accent: 'primary' | 'secondary' | 'tertiary';
  milestones: { id: string; title: string; completed: boolean }[];
}

export interface WorkspaceSuggestionItem {
  id: string;
  moduleTag: string;
  title: string;
  description: string;
  sourceData: string;
  expectedBenefit: string;
  impactBadge: string;
  timeAgo: string;
  accent: 'error' | 'secondary' | 'tertiary' | 'primary';
  icon: string;
  actionType: 'budget_cap' | 'reschedule_tasks' | 'resolve_conflict' | 'add_habit';
  status: 'pending' | 'accepted' | 'modified' | 'rejected';
}

export interface NotificationItem {
  id: string;
  category: 'Budget Alert' | 'Tasks' | 'Events' | 'Habits' | 'System';
  title: string;
  description: string;
  timeAgo: string;
  unread: boolean;
  linkLabel: string;
  targetRoute: RouteId;
}

export interface UserProfile {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: string;
  bio: string;
  avatarUrl: string;
  location: string;
  userId: string;
}

export interface AppSettings {
  timezone: string;
  currency: CurrencyCode;
  language: string;
  dateFormat: string;
  startOfWeek: 'Monday' | 'Sunday';
  theme: 'light' | 'dark' | 'system';
  notifications: {
    dailyDigest: boolean;
    taskReminders: boolean;
    habitStreaks: boolean;
    budgetAlerts: boolean;
    weeklySummary: boolean;
    quietStart: string;
    quietEnd: string;
  };
  integrations: {
    googleCalendar: boolean;
    github: boolean;
    plaid: boolean;
    notion: boolean;
    slack: boolean;
  };
  localEnclaveActive: boolean;
  twoFactorEnabled: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  module: string;
  outcome: 'Accepted' | 'Modified' | 'Rejected';
}

export interface LifeOSState {
  isAuthenticated: boolean;
  authInitialTab: 'login' | 'signup' | 'forgot' | 'onboarding';
  profile: UserProfile;
  settings: AppSettings;
  events: CalendarEvent[];
  tasks: TaskItem[];
  projects: ProjectItem[];
  transactions: TransactionItem[];
  budgets: BudgetCategory[];
  accounts: FinancialAccount[];
  habits: HabitItem[];
  goals: GoalItem[];
  approvals: WorkspaceSuggestionItem[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
}
