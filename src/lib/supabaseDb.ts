import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from '../data/initialData';
import { supabase } from '../supabaseClient.js';
import {
  AppSettings,
  AuditLogEntry,
  BudgetCategory,
  CalendarEvent,
  FinancialAccount,
  GoalItem,
  HabitItem,
  LifeOSState,
  NotificationItem,
  ProjectItem,
  TaskItem,
  TransactionItem,
  UserProfile,
  WorkspaceSuggestionItem,
} from '../types';

type DbRow = Record<string, any>;

// ============================================================================
// Row Mappers (Supabase snake_case <-> TypeScript camelCase)
// ============================================================================

function mapEvent(r: DbRow): CalendarEvent {
  return {
    id: r.id,
    title: r.title,
    date: r.date,
    dayLabel: r.day_label,
    dayNum: Number(r.day_num ?? 1),
    startTime: r.start_time,
    endTime: r.end_time,
    durationLabel: r.duration_label,
    category: r.category,
    location: r.location ?? '',
    description: r.description ?? '',
    reminder: r.reminder ?? '10 minutes before',
    recurrence: r.recurrence ?? 'Does not repeat',
    hasConflict: Boolean(r.has_conflict),
    attendeesCount: Number(r.attendees_count ?? 1),
    completed: Boolean(r.completed),
  };
}

function toEventRow(userId: string, e: Partial<CalendarEvent>): DbRow {
  const row: DbRow = { user_id: userId };
  if (e.title !== undefined) row.title = e.title;
  if (e.date !== undefined) row.date = e.date;
  if (e.dayLabel !== undefined) row.day_label = e.dayLabel;
  if (e.dayNum !== undefined) row.day_num = e.dayNum;
  if (e.startTime !== undefined) row.start_time = e.startTime;
  if (e.endTime !== undefined) row.end_time = e.endTime;
  if (e.durationLabel !== undefined) row.duration_label = e.durationLabel;
  if (e.category !== undefined) row.category = e.category;
  if (e.location !== undefined) row.location = e.location;
  if (e.description !== undefined) row.description = e.description;
  if (e.reminder !== undefined) row.reminder = e.reminder;
  if (e.recurrence !== undefined) row.recurrence = e.recurrence;
  if (e.hasConflict !== undefined) row.has_conflict = e.hasConflict;
  if (e.attendeesCount !== undefined) row.attendees_count = e.attendeesCount;
  if (e.completed !== undefined) row.completed = e.completed;
  return row;
}

function mapTask(r: DbRow): TaskItem {
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? '',
    category: r.category,
    priority: r.priority,
    status: r.status,
    project: r.project ?? '',
    dueLabel: r.due_label ?? '',
    dueDateTime: r.due_date_time ?? '',
    estimatedDuration: r.estimated_duration ?? '30m',
    scheduledBlock: r.scheduled_block ?? undefined,
    subtasks: Array.isArray(r.subtasks) ? r.subtasks : [],
    comments: Array.isArray(r.comments) ? r.comments : [],
    isTodayPriority: Boolean(r.is_today_priority),
  };
}

function toTaskRow(userId: string, t: Partial<TaskItem>): DbRow {
  const row: DbRow = { user_id: userId };
  if (t.title !== undefined) row.title = t.title;
  if (t.description !== undefined) row.description = t.description;
  if (t.category !== undefined) row.category = t.category;
  if (t.priority !== undefined) row.priority = t.priority;
  if (t.status !== undefined) row.status = t.status;
  if (t.project !== undefined) row.project = t.project;
  if (t.dueLabel !== undefined) row.due_label = t.dueLabel;
  if (t.dueDateTime !== undefined) row.due_date_time = t.dueDateTime;
  if (t.estimatedDuration !== undefined) row.estimated_duration = t.estimatedDuration;
  if (t.scheduledBlock !== undefined) row.scheduled_block = t.scheduledBlock;
  if (t.subtasks !== undefined) row.subtasks = t.subtasks;
  if (t.comments !== undefined) row.comments = t.comments;
  if (t.isTodayPriority !== undefined) row.is_today_priority = t.isTodayPriority;
  return row;
}

function mapProject(r: DbRow): ProjectItem {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    category: r.category,
    status: r.status,
    deadline: r.deadline,
    totalTasks: Number(r.total_tasks ?? 0),
    completedTasks: Number(r.completed_tasks ?? 0),
    resourceName: r.resource_name ?? '',
    tasks: Array.isArray(r.tasks) ? r.tasks : [],
  };
}

function toProjectRow(userId: string, p: Partial<ProjectItem>): DbRow {
  const row: DbRow = { user_id: userId };
  if (p.name !== undefined) row.name = p.name;
  if (p.description !== undefined) row.description = p.description;
  if (p.category !== undefined) row.category = p.category;
  if (p.status !== undefined) row.status = p.status;
  if (p.deadline !== undefined) row.deadline = p.deadline;
  if (p.totalTasks !== undefined) row.total_tasks = p.totalTasks;
  if (p.completedTasks !== undefined) row.completed_tasks = p.completedTasks;
  if (p.resourceName !== undefined) row.resource_name = p.resourceName;
  if (p.tasks !== undefined) row.tasks = p.tasks;
  return row;
}

function mapTransaction(r: DbRow): TransactionItem {
  return {
    id: r.id,
    title: r.title,
    subtitle: r.subtitle ?? '',
    category: r.category,
    account: r.account,
    date: r.date,
    time: r.time ?? '',
    type: r.type,
    amount: Number(r.amount ?? 0),
    paymentMethod: r.payment_method ?? undefined,
  };
}

function toTransactionRow(userId: string, tx: Partial<TransactionItem>): DbRow {
  const row: DbRow = { user_id: userId };
  if (tx.title !== undefined) row.title = tx.title;
  if (tx.subtitle !== undefined) row.subtitle = tx.subtitle;
  if (tx.category !== undefined) row.category = tx.category;
  if (tx.account !== undefined) row.account = tx.account;
  if (tx.date !== undefined) row.date = tx.date;
  if (tx.time !== undefined) row.time = tx.time;
  if (tx.type !== undefined) row.type = tx.type;
  if (tx.amount !== undefined) row.amount = tx.amount;
  if (tx.paymentMethod !== undefined) row.payment_method = tx.paymentMethod;
  return row;
}

function mapBudget(r: DbRow): BudgetCategory {
  return {
    id: r.id,
    name: r.name,
    subtitle: r.subtitle ?? '',
    icon: r.icon ?? 'payments',
    spent: Number(r.spent ?? 0),
    limit: Number(r.limit_amount ?? 0),
    alertThreshold: Number(r.alert_threshold ?? 80),
    tone: r.tone ?? 'primary',
  };
}

function toBudgetRow(userId: string, b: Partial<BudgetCategory>): DbRow {
  const row: DbRow = { user_id: userId };
  if (b.name !== undefined) row.name = b.name;
  if (b.subtitle !== undefined) row.subtitle = b.subtitle;
  if (b.icon !== undefined) row.icon = b.icon;
  if (b.spent !== undefined) row.spent = b.spent;
  if (b.limit !== undefined) row.limit_amount = b.limit;
  if (b.alertThreshold !== undefined) row.alert_threshold = b.alertThreshold;
  if (b.tone !== undefined) row.tone = b.tone;
  return row;
}

function mapAccount(r: DbRow): FinancialAccount {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    identifier: r.identifier ?? '',
    balance: Number(r.balance ?? 0),
    limit: r.limit_amount !== null && r.limit_amount !== undefined ? Number(r.limit_amount) : undefined,
    currency: r.currency ?? 'INR',
    lastActivity: r.last_activity ?? 'Just now',
    icon: r.icon ?? 'account_balance',
  };
}

function toAccountRow(userId: string, a: Partial<FinancialAccount>): DbRow {
  const row: DbRow = { user_id: userId };
  if (a.name !== undefined) row.name = a.name;
  if (a.type !== undefined) row.type = a.type;
  if (a.identifier !== undefined) row.identifier = a.identifier;
  if (a.balance !== undefined) row.balance = a.balance;
  if (a.limit !== undefined) row.limit_amount = a.limit;
  if (a.currency !== undefined) row.currency = a.currency;
  if (a.lastActivity !== undefined) row.last_activity = a.lastActivity;
  if (a.icon !== undefined) row.icon = a.icon;
  return row;
}

function mapHabit(r: DbRow): HabitItem {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    frequency: r.frequency,
    targetLabel: r.target_label,
    streakDays: Number(r.streak_days ?? 0),
    completedToday: Boolean(r.completed_today),
    recentDots: Array.isArray(r.recent_dots) ? r.recent_dots : [false, false, false],
  };
}

function toHabitRow(userId: string, h: Partial<HabitItem>): DbRow {
  const row: DbRow = { user_id: userId };
  if (h.title !== undefined) row.title = h.title;
  if (h.category !== undefined) row.category = h.category;
  if (h.frequency !== undefined) row.frequency = h.frequency;
  if (h.targetLabel !== undefined) row.target_label = h.targetLabel;
  if (h.streakDays !== undefined) row.streak_days = h.streakDays;
  if (h.completedToday !== undefined) row.completed_today = h.completedToday;
  if (h.recentDots !== undefined) row.recent_dots = h.recentDots;
  return row;
}

function mapGoal(r: DbRow): GoalItem {
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? '',
    category: r.category,
    dueDate: r.due_date,
    accent: r.accent ?? 'primary',
    milestones: Array.isArray(r.milestones) ? r.milestones : [],
  };
}

function toGoalRow(userId: string, g: Partial<GoalItem>): DbRow {
  const row: DbRow = { user_id: userId };
  if (g.title !== undefined) row.title = g.title;
  if (g.description !== undefined) row.description = g.description;
  if (g.category !== undefined) row.category = g.category;
  if (g.dueDate !== undefined) row.due_date = g.dueDate;
  if (g.accent !== undefined) row.accent = g.accent;
  if (g.milestones !== undefined) row.milestones = g.milestones;
  return row;
}

function mapSuggestion(r: DbRow): WorkspaceSuggestionItem {
  return {
    id: r.id,
    moduleTag: r.module_tag,
    title: r.title,
    description: r.description ?? '',
    sourceData: r.source_data ?? '',
    expectedBenefit: r.expected_benefit ?? '',
    impactBadge: r.impact_badge ?? '',
    timeAgo: r.time_ago ?? 'Just now',
    accent: r.accent ?? 'primary',
    icon: r.icon ?? 'lightbulb',
    actionType: r.action_type,
    status: r.status ?? 'pending',
  };
}

function mapNotification(r: DbRow): NotificationItem {
  return {
    id: r.id,
    category: r.category,
    title: r.title,
    description: r.description ?? '',
    timeAgo: r.time_ago ?? 'Just now',
    unread: Boolean(r.unread),
    linkLabel: r.link_label ?? 'Open',
    targetRoute: r.target_route ?? 'overview',
  };
}

function mapAuditLog(r: DbRow): AuditLogEntry {
  return {
    id: r.id,
    timestamp: r.timestamp_label ?? 'Just now',
    action: r.action,
    module: r.module,
    outcome: r.outcome,
  };
}

// ============================================================================
// Profile & Full Workspace Load / Seed / Clear
// ============================================================================

export async function saveProfileAndSettings(
  userId: string,
  profile: UserProfile,
  settings: AppSettings
): Promise<{ error?: string }> {
  const { error } = await supabase.from('profiles').upsert(
    {
      id: userId,
      first_name: profile.firstName,
      last_name: profile.lastName,
      email: profile.email,
      phone: profile.phone,
      role: profile.role,
      bio: profile.bio,
      avatar_url: profile.avatarUrl,
      location: profile.location,
      user_code: profile.userId,
      settings,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function clearAllUserTables(userId: string): Promise<{ error?: string }> {
  const tables = [
    'calendar_events',
    'tasks',
    'projects',
    'transactions',
    'budgets',
    'financial_accounts',
    'habits',
    'goals',
    'workspace_suggestions',
    'notifications',
    'audit_logs',
  ];
  const results = await Promise.all(tables.map((t) => supabase.from(t).delete().eq('user_id', userId)));
  const firstErr = results.find((r) => r.error)?.error;
  return firstErr ? { error: firstErr.message } : {};
}

export async function loadUserWorkspace(
  userId: string,
  userEmail: string,
  metaFirstName = '',
  metaLastName = ''
): Promise<{ data?: Partial<LifeOSState>; error?: string }> {
  const profileQuery = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (profileQuery.error) {
    return { error: profileQuery.error.message };
  }

  // First-time authenticated user: initialize a clean empty workspace in Supabase
  if (!profileQuery.data) {
    const cleanProfile: UserProfile = {
      ...DEFAULT_PROFILE,
      email: userEmail || '',
      firstName: metaFirstName || userEmail.split('@')[0] || '',
      lastName: metaLastName || '',
      userId,
    };
    const cleanSettings: AppSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as AppSettings;
    const profRes = await saveProfileAndSettings(userId, cleanProfile, cleanSettings);
    if (profRes.error) return { error: profRes.error };

    return {
      data: {
        profile: cleanProfile,
        settings: cleanSettings,
        events: [],
        tasks: [],
        projects: [],
        transactions: [],
        budgets: [],
        accounts: [],
        habits: [],
        goals: [],
        approvals: [],
        notifications: [],
        auditLogs: [],
      },
    };
  }

  const [evRes, tRes, pRes, txRes, bRes, aRes, hRes, gRes, sRes, nRes, alRes] = await Promise.all([
    supabase.from('calendar_events').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('tasks').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('projects').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('budgets').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('financial_accounts').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('habits').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('workspace_suggestions').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('audit_logs').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
  ]);

  const anyErr =
    evRes.error ||
    tRes.error ||
    pRes.error ||
    txRes.error ||
    bRes.error ||
    aRes.error ||
    hRes.error ||
    gRes.error ||
    sRes.error ||
    nRes.error ||
    alRes.error;

  if (anyErr) return { error: anyErr.message };

  const prof = profileQuery.data;
  const savedSettings = (prof.settings || {}) as Partial<AppSettings>;

  return {
    data: {
      profile: {
        firstName: prof.first_name || metaFirstName || DEFAULT_PROFILE.firstName,
        lastName: prof.last_name || metaLastName || DEFAULT_PROFILE.lastName,
        email: prof.email || userEmail || DEFAULT_PROFILE.email,
        phone: prof.phone || DEFAULT_PROFILE.phone,
        role: prof.role || DEFAULT_PROFILE.role,
        bio: prof.bio || DEFAULT_PROFILE.bio,
        avatarUrl: prof.avatar_url ?? DEFAULT_PROFILE.avatarUrl,
        location: prof.location || DEFAULT_PROFILE.location,
        userId: prof.user_code || userId,
      },
      settings: {
        ...DEFAULT_SETTINGS,
        ...savedSettings,
        notifications: {
          ...DEFAULT_SETTINGS.notifications,
          ...(savedSettings.notifications ?? {}),
        },
        integrations: {
          ...DEFAULT_SETTINGS.integrations,
          ...(savedSettings.integrations ?? {}),
        },
      },
      events: (evRes.data || []).map(mapEvent),
      tasks: (tRes.data || []).map(mapTask),
      projects: (pRes.data || []).map(mapProject),
      transactions: (txRes.data || []).map(mapTransaction),
      budgets: (bRes.data || []).map(mapBudget),
      accounts: (aRes.data || []).map(mapAccount),
      habits: (hRes.data || []).map(mapHabit),
      goals: (gRes.data || []).map(mapGoal),
      approvals: (sRes.data || []).map(mapSuggestion),
      notifications: (nRes.data || []).map(mapNotification),
      auditLogs: (alRes.data || []).map(mapAuditLog),
    },
  };
}

// ============================================================================
// CRUD Operations (Create, Update, Delete)
// ============================================================================

export async function insertEventDb(userId: string, event: Omit<CalendarEvent, 'id'>) {
  const { data, error } = await supabase.from('calendar_events').insert(toEventRow(userId, event)).select().single();
  return error ? { error: error.message } : { data: mapEvent(data) };
}

export async function updateEventDb(userId: string, id: string, updates: Partial<CalendarEvent>) {
  const { error } = await supabase
    .from('calendar_events')
    .update(toEventRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteEventDb(userId: string, id: string) {
  const { error } = await supabase.from('calendar_events').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertTaskDb(userId: string, task: Omit<TaskItem, 'id'>) {
  const { data, error } = await supabase.from('tasks').insert(toTaskRow(userId, task)).select().single();
  return error ? { error: error.message } : { data: mapTask(data) };
}

export async function updateTaskDb(userId: string, id: string, updates: Partial<TaskItem>) {
  const { error } = await supabase
    .from('tasks')
    .update(toTaskRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteTaskDb(userId: string, id: string) {
  const { error } = await supabase.from('tasks').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertProjectDb(userId: string, project: Omit<ProjectItem, 'id'>) {
  const { data, error } = await supabase.from('projects').insert(toProjectRow(userId, project)).select().single();
  return error ? { error: error.message } : { data: mapProject(data) };
}

export async function updateProjectDb(userId: string, id: string, updates: Partial<ProjectItem>) {
  const { error } = await supabase
    .from('projects')
    .update(toProjectRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteProjectDb(userId: string, id: string) {
  const { error } = await supabase.from('projects').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertTransactionDb(userId: string, tx: Omit<TransactionItem, 'id'>) {
  const { data, error } = await supabase.from('transactions').insert(toTransactionRow(userId, tx)).select().single();
  return error ? { error: error.message } : { data: mapTransaction(data) };
}

export async function updateTransactionDb(userId: string, id: string, updates: Partial<TransactionItem>) {
  const { error } = await supabase
    .from('transactions')
    .update(toTransactionRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteTransactionDb(userId: string, id: string) {
  const { error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertBudgetDb(userId: string, budget: Omit<BudgetCategory, 'id'>) {
  const { data, error } = await supabase.from('budgets').insert(toBudgetRow(userId, budget)).select().single();
  return error ? { error: error.message } : { data: mapBudget(data) };
}

export async function updateBudgetDb(userId: string, id: string, updates: Partial<BudgetCategory>) {
  const { error } = await supabase
    .from('budgets')
    .update(toBudgetRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteBudgetDb(userId: string, id: string) {
  const { error } = await supabase.from('budgets').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertAccountDb(userId: string, account: Omit<FinancialAccount, 'id'>) {
  const { data, error } = await supabase
    .from('financial_accounts')
    .insert(toAccountRow(userId, account))
    .select()
    .single();
  return error ? { error: error.message } : { data: mapAccount(data) };
}

export async function updateAccountDb(userId: string, id: string, updates: Partial<FinancialAccount>) {
  const { error } = await supabase
    .from('financial_accounts')
    .update(toAccountRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteAccountDb(userId: string, id: string) {
  const { error } = await supabase.from('financial_accounts').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertHabitDb(userId: string, habit: Omit<HabitItem, 'id'>) {
  const { data, error } = await supabase.from('habits').insert(toHabitRow(userId, habit)).select().single();
  return error ? { error: error.message } : { data: mapHabit(data) };
}

export async function updateHabitDb(userId: string, id: string, updates: Partial<HabitItem>) {
  const { error } = await supabase
    .from('habits')
    .update(toHabitRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteHabitDb(userId: string, id: string) {
  const { error } = await supabase.from('habits').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertGoalDb(userId: string, goal: Omit<GoalItem, 'id'>) {
  const { data, error } = await supabase.from('goals').insert(toGoalRow(userId, goal)).select().single();
  return error ? { error: error.message } : { data: mapGoal(data) };
}

export async function updateGoalDb(userId: string, id: string, updates: Partial<GoalItem>) {
  const { error } = await supabase
    .from('goals')
    .update(toGoalRow(userId, updates))
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteGoalDb(userId: string, id: string) {
  const { error } = await supabase.from('goals').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function insertAuditLogDb(userId: string, entry: Omit<AuditLogEntry, 'id'>) {
  const { data, error } = await supabase
    .from('audit_logs')
    .insert({
      user_id: userId,
      timestamp_label: entry.timestamp,
      action: entry.action,
      module: entry.module,
      outcome: entry.outcome,
    })
    .select()
    .single();
  return error ? { error: error.message } : { data: mapAuditLog(data) };
}

export async function updateSuggestionStatusDb(
  userId: string,
  id: string,
  status: WorkspaceSuggestionItem['status']
) {
  const { error } = await supabase
    .from('workspace_suggestions')
    .update({ status })
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function markNotificationReadDb(userId: string, id: string) {
  const { error } = await supabase
    .from('notifications')
    .update({ unread: false })
    .eq('id', id)
    .eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function markAllNotificationsReadDb(userId: string) {
  const { error } = await supabase.from('notifications').update({ unread: false }).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function deleteNotificationDb(userId: string, id: string) {
  const { error } = await supabase.from('notifications').delete().eq('id', id).eq('user_id', userId);
  return error ? { error: error.message } : {};
}

export async function clearReadNotificationsDb(userId: string) {
  const { error } = await supabase.from('notifications').delete().eq('user_id', userId).eq('unread', false);
  return error ? { error: error.message } : {};
}
