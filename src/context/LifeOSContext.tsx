import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  EMPTY_LIFEOS_STATE,
} from '../data/initialData';
import {
  clearAllUserTables,
  deleteAccountDb,
  deleteBudgetDb,
  deleteEventDb,
  deleteGoalDb,
  deleteHabitDb,
  deleteNotificationDb,
  deleteProjectDb,
  deleteTaskDb,
  deleteTransactionDb,
  insertAccountDb,
  insertAuditLogDb,
  insertBudgetDb,
  insertEventDb,
  insertGoalDb,
  insertHabitDb,
  insertProjectDb,
  insertTaskDb,
  insertTransactionDb,
  loadUserWorkspace,
  markAllNotificationsReadDb,
  markNotificationReadDb,
  clearReadNotificationsDb,
  saveProfileAndSettings,
  updateAccountDb,
  updateBudgetDb,
  updateEventDb,
  updateGoalDb,
  updateHabitDb,
  updateProjectDb,
  updateSuggestionStatusDb,
  updateTaskDb,
  updateTransactionDb,
} from '../lib/supabaseDb';
import {
  acquireAuthLock,
  checkServerEmailThrottle,
  classifySupabaseAuthError,
  DEFAULT_EMAIL_COOLDOWN_SECONDS,
  isValidEmail,
  normalizeEmail,
  releaseAuthLock,
  setEmailCooldown,
} from '../lib/authEmailGuard';
import { deleteUserFile, isStorageFilePath } from '../lib/supabaseStorage';
import { supabase } from '../supabaseClient.js';
import {
  AppSettings,
  BudgetCategory,
  CalendarEvent,
  FinancialAccount,
  GoalItem,
  HabitItem,
  LifeOSState,
  ProjectItem,
  RouteId,
  TaskItem,
  TransactionItem,
  UserProfile,
  WorkspaceSuggestionItem,
} from '../types';

export interface ToastMessage {
  type: 'success' | 'error';
  message: string;
}

export interface ActionResult {
  error?: string;
}

interface LifeOSContextValue {
  state: LifeOSState;
  authChecking: boolean;
  toast: ToastMessage | null;
  showToast: (type: 'success' | 'error', message: string) => void;
  clearToast: () => void;
  activeRoute: RouteId;
  setActiveRoute: (route: RouteId) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  // Auth
  signIn: (
    email: string,
    password: string,
    firstName?: string,
    lastName?: string,
    userId?: string
  ) => Promise<ActionResult>;
  signUp: (
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    userId?: string,
    needsConfirmation?: boolean
  ) => Promise<{ error?: string; needsConfirmation?: boolean }>;
  resetPassword: (email: string) => Promise<ActionResult>;
  updatePassword: (newPassword: string) => Promise<ActionResult>;
  passwordRecoveryMode: boolean;
  clearRecoveryMode: () => void;
  signOut: (tab?: 'login' | 'signup' | 'forgot' | 'onboarding') => Promise<void>;
  completeOnboarding: (
    updates: Partial<AppSettings>,
    firstName?: string,
    lastName?: string
  ) => Promise<ActionResult>;
  // Profile & Settings
  updateProfile: (updates: Partial<UserProfile>) => Promise<ActionResult>;
  updateSettings: (updates: Partial<AppSettings>) => Promise<ActionResult>;
  clearWorkspaceData: () => Promise<ActionResult>;
  deleteUserAccount: () => Promise<ActionResult>;
  // Calendar
  addEvent: (event: Omit<CalendarEvent, 'id'>) => Promise<ActionResult>;
  updateEvent: (id: string, updates: Partial<CalendarEvent>) => Promise<ActionResult>;
  deleteEvent: (id: string) => Promise<ActionResult>;
  resolveScheduleConflicts: () => Promise<ActionResult>;
  // Tasks
  addTask: (task: Omit<TaskItem, 'id'>) => Promise<ActionResult>;
  updateTask: (id: string, updates: Partial<TaskItem>) => Promise<ActionResult>;
  toggleTaskComplete: (id: string) => Promise<ActionResult>;
  toggleSubtask: (taskId: string, subtaskId: string) => Promise<ActionResult>;
  addSubtask: (taskId: string, title: string) => Promise<ActionResult>;
  addTaskComment: (taskId: string, text: string) => Promise<ActionResult>;
  deleteTask: (id: string) => Promise<ActionResult>;
  // Projects
  addProject: (project: Omit<ProjectItem, 'id'>) => Promise<ActionResult>;
  updateProject: (id: string, updates: Partial<ProjectItem>) => Promise<ActionResult>;
  toggleProjectTask: (projectId: string, taskId: string) => Promise<ActionResult>;
  addProjectTask: (projectId: string, title: string) => Promise<ActionResult>;
  archiveProject: (projectId: string) => Promise<ActionResult>;
  deleteProject: (projectId: string) => Promise<ActionResult>;
  // Finance
  addTransaction: (tx: Omit<TransactionItem, 'id'>) => Promise<ActionResult>;
  updateTransaction: (id: string, updates: Partial<TransactionItem>) => Promise<ActionResult>;
  deleteTransaction: (id: string) => Promise<ActionResult>;
  addBudget: (budget: Omit<BudgetCategory, 'id'>) => Promise<ActionResult>;
  updateBudget: (id: string, updates: Partial<BudgetCategory>) => Promise<ActionResult>;
  deleteBudget: (id: string) => Promise<ActionResult>;
  addAccount: (account: Omit<FinancialAccount, 'id'>) => Promise<ActionResult>;
  updateAccount: (id: string, updates: Partial<FinancialAccount>) => Promise<ActionResult>;
  deleteAccount: (id: string) => Promise<ActionResult>;
  payCreditCardBill: (accountId: string) => Promise<ActionResult>;
  // Habits & Goals
  toggleHabitToday: (habitId: string) => Promise<ActionResult>;
  addHabit: (habit: Omit<HabitItem, 'id'>) => Promise<ActionResult>;
  updateHabit: (id: string, updates: Partial<HabitItem>) => Promise<ActionResult>;
  deleteHabit: (id: string) => Promise<ActionResult>;
  toggleGoalMilestone: (goalId: string, milestoneId: string) => Promise<ActionResult>;
  addGoal: (goal: Omit<GoalItem, 'id'>) => Promise<ActionResult>;
  updateGoal: (id: string, updates: Partial<GoalItem>) => Promise<ActionResult>;
  deleteGoal: (id: string) => Promise<ActionResult>;
  // Suggestions & Notifications
  resolveApproval: (id: string, outcome: 'accepted' | 'modified' | 'rejected') => Promise<ActionResult>;
  markNotificationRead: (id: string) => Promise<ActionResult>;
  markAllNotificationsRead: () => Promise<ActionResult>;
  dismissNotification: (id: string) => Promise<ActionResult>;
  clearReadNotifications: () => Promise<ActionResult>;
}

const LifeOSContext = createContext<LifeOSContextValue | null>(null);

function makeLocalItemId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function LifeOSProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LifeOSState>(() => ({ ...EMPTY_LIFEOS_STATE }));
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [activeRoute, setActiveRoute] = useState<RouteId>('overview');
  const [globalSearch, setGlobalSearch] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const loadedUserRef = useRef<string | null>(null);

  const clearRecoveryMode = useCallback(() => {
    setPasswordRecoveryMode(false);
  }, []);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const clearToast = useCallback(() => {
    setToast(null);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = (theme: 'light' | 'dark' | 'system') => {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark = theme === 'dark' || (theme === 'system' && prefersDark);
      if (shouldDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };
    applyTheme(state.settings.theme);

    if (state.settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme('system');
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, [state.settings.theme]);

  const hydrateWorkspaceFromSupabase = useCallback(
    async (userId: string, userEmail: string, firstName = '', lastName = '') => {
      setAuthUserId(userId);
      const res = await loadUserWorkspace(userId, userEmail, firstName, lastName);
      if (res.error) {
        showToast('error', `Supabase sync error: ${res.error}`);
        setState((prev) => ({
          ...prev,
          isAuthenticated: true,
          profile: {
            ...prev.profile,
            userId,
            email: userEmail || prev.profile.email,
            firstName: firstName || prev.profile.firstName || userEmail.split('@')[0] || 'User',
            lastName: lastName || prev.profile.lastName,
          },
        }));
        return;
      }

      if (res.data) {
        loadedUserRef.current = userId;
        setState((prev) => ({
          ...prev,
          ...res.data,
          isAuthenticated: true,
          profile: res.data?.profile || prev.profile,
          settings: res.data?.settings || prev.settings,
        }));
      }
    },
    [showToast]
  );

  const getActiveUserId = useCallback(async (): Promise<string | null> => {
    if (authUserId) return authUserId;
    const { data } = await supabase.auth.getSession();
    const uid = data?.session?.user?.id ?? null;
    if (uid) setAuthUserId(uid);
    return uid;
  }, [authUserId]);

  // Sync active Supabase Auth session & load user data on mount / auth changes
  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!isMounted) return;
      const user = data?.session?.user;
      if (user) {
        const meta = (user.user_metadata || {}) as Record<string, string | undefined>;
        await hydrateWorkspaceFromSupabase(
          user.id,
          user.email || '',
          meta.first_name || '',
          meta.last_name || ''
        );
      } else {
        loadedUserRef.current = null;
        setAuthUserId(null);
        setState({ ...EMPTY_LIFEOS_STATE });
      }
      if (isMounted) setAuthChecking(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isMounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
      }
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
        const user = session.user;
        const meta = (user.user_metadata || {}) as Record<string, string | undefined>;
        if (loadedUserRef.current !== user.id) {
          await hydrateWorkspaceFromSupabase(
            user.id,
            user.email || '',
            meta.first_name || '',
            meta.last_name || ''
          );
        }
      } else if (event === 'SIGNED_OUT') {
        loadedUserRef.current = null;
        setAuthUserId(null);
        setPasswordRecoveryMode(false);
        setState({ ...EMPTY_LIFEOS_STATE, authInitialTab: 'login' });
      }
    });

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [hydrateWorkspaceFromSupabase]);

  // =========================================================================
  // Auth (Supabase Session + Database Load)
  // =========================================================================

  const signIn = async (
    email: string,
    _password: string,
    firstName?: string,
    lastName?: string,
    userId?: string
  ): Promise<ActionResult> => {
    const cleaned = email.trim();
    if (!cleaned) return { error: 'Please enter your email address.' };

    const uid = userId || (await getActiveUserId());
    if (uid) {
      await hydrateWorkspaceFromSupabase(uid, cleaned, firstName || '', lastName || '');
    } else {
      setState((prev) => ({
        ...prev,
        isAuthenticated: true,
        profile: {
          ...prev.profile,
          email: cleaned,
          firstName: firstName?.trim() || prev.profile.firstName || cleaned.split('@')[0] || 'User',
          lastName: lastName?.trim() || prev.profile.lastName,
        },
      }));
    }

    setActiveRoute('overview');
    showToast('success', 'Signed in to LifeOS.');
    return {};
  };

  const signUp = async (
    email: string,
    _password: string,
    firstName: string,
    lastName: string,
    userId?: string,
    needsConfirmation = false
  ): Promise<{ error?: string; needsConfirmation?: boolean }> => {
    const cleaned = email.trim();
    if (!cleaned) return { error: 'Please enter a valid email address.' };
    if (!needsConfirmation && userId) {
      await hydrateWorkspaceFromSupabase(userId, cleaned, firstName, lastName);
      setActiveRoute('overview');
      showToast('success', 'Account created! Welcome to LifeOS.');
    }
    return { needsConfirmation };
  };

  const resetPassword = async (email: string): Promise<ActionResult> => {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      return { error: 'Please enter a valid email address.' };
    }

    const lockKey = `reset:${normalized}`;
    if (!acquireAuthLock(lockKey)) {
      return { error: 'A password reset request is already in progress. Please wait.' };
    }

    try {
      const throttle = await checkServerEmailThrottle('reset', normalized);
      if (!throttle.allowed) {
        return { error: throttle.message || 'Please wait before requesting another password reset email.' };
      }

      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;

      const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
        redirectTo,
      });

      if (error) {
        const classified = classifySupabaseAuthError(error, 'reset');
        if (classified.retryAfterSeconds) {
          setEmailCooldown('reset', normalized, classified.retryAfterSeconds);
        }
        return { error: classified.message };
      }

      setEmailCooldown('reset', normalized, DEFAULT_EMAIL_COOLDOWN_SECONDS);
      showToast('success', `Password reset instructions sent to ${normalized}.`);
      return {};
    } finally {
      releaseAuthLock(lockKey);
    }
  };

  const updatePassword = async (newPassword: string): Promise<ActionResult> => {
    if (newPassword.length < 8) {
      return { error: 'New password must be at least 8 characters.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      const classified = classifySupabaseAuthError(error, 'reset');
      showToast('error', classified.message);
      return { error: classified.message };
    }
    setPasswordRecoveryMode(false);
    showToast('success', 'Account password updated.');
    return {};
  };

  const signOut = async (tab: 'login' | 'signup' | 'forgot' | 'onboarding' = 'login') => {
    await supabase.auth.signOut().catch(() => {});
    loadedUserRef.current = null;
    setAuthUserId(null);
    setState({ ...EMPTY_LIFEOS_STATE, authInitialTab: tab });
    if (tab !== 'onboarding') {
      setActiveRoute('overview');
      showToast('success', 'Signed out of workspace.');
    }
  };

  const completeOnboarding = async (
    updates: Partial<AppSettings>,
    firstName?: string,
    lastName?: string
  ): Promise<ActionResult> => {
    const { data } = await supabase.auth.getSession();
    if (!data?.session?.user) {
      return { error: 'Please sign in with a confirmed account first.' };
    }
    const uid = data.session.user.id;
    const nextProfile: UserProfile = {
      ...state.profile,
      firstName: firstName?.trim() || state.profile.firstName,
      lastName: lastName?.trim() || state.profile.lastName,
    };
    const nextSettings: AppSettings = { ...state.settings, ...updates };
    const res = await saveProfileAndSettings(uid, nextProfile, nextSettings);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      isAuthenticated: true,
      profile: nextProfile,
      settings: nextSettings,
    }));
    showToast('success', 'Workspace preferences saved.');
    return {};
  };

  // =========================================================================
  // Profile & Settings
  // =========================================================================

  const updateProfile = async (updates: Partial<UserProfile>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    const nextProfile = { ...state.profile, ...updates };
    if (uid) {
      const res = await saveProfileAndSettings(uid, nextProfile, state.settings);
      if (res.error) {
        showToast('error', res.error);
        return { error: res.error };
      }
    }
    setState((prev) => ({ ...prev, profile: nextProfile }));
    showToast('success', 'Profile updated.');
    return {};
  };

  const updateSettings = async (updates: Partial<AppSettings>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    const nextSettings = { ...state.settings, ...updates };
    if (uid) {
      const res = await saveProfileAndSettings(uid, state.profile, nextSettings);
      if (res.error) {
        showToast('error', res.error);
        return { error: res.error };
      }
    }
    setState((prev) => ({ ...prev, settings: nextSettings }));
    showToast('success', 'Workspace settings saved.');
    return {};
  };

  const clearWorkspaceData = async (): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (uid) {
      const projectFiles = state.projects
        .map((p) => p.resourceName)
        .filter((r) => isStorageFilePath(r));
      await Promise.all(projectFiles.map((path) => deleteUserFile(path)));
      const res = await clearAllUserTables(uid);
      if (res.error) {
        showToast('error', res.error);
        return { error: res.error };
      }
    }
    setState((prev) => ({
      ...EMPTY_LIFEOS_STATE,
      isAuthenticated: true,
      profile: prev.profile,
      settings: prev.settings,
    }));
    showToast('success', 'Workspace records cleared.');
    return {};
  };

  const deleteUserAccount = async (): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (uid) {
      const storagePaths = [
        state.profile.avatarUrl,
        ...state.projects.map((p) => p.resourceName),
      ].filter((p) => isStorageFilePath(p));
      await Promise.all(storagePaths.map((path) => deleteUserFile(path)));
      await clearAllUserTables(uid);
      await supabase.from('profiles').delete().eq('id', uid);
      await supabase.auth.signOut().catch(() => {});
    }
    loadedUserRef.current = null;
    setAuthUserId(null);
    setState({ ...EMPTY_LIFEOS_STATE, authInitialTab: 'signup' });
    setActiveRoute('overview');
    showToast('success', 'Workspace account data cleared.');
    return {};
  };

  // =========================================================================
  // Calendar Events CRUD
  // =========================================================================

  const addEvent = async (event: Omit<CalendarEvent, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertEventDb(uid, event);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save calendar event.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, events: [...prev.events, res.data!] }));
    showToast('success', 'Calendar event created.');
    return {};
  };

  const updateEvent = async (id: string, updates: Partial<CalendarEvent>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateEventDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, ...updates } : e)),
    }));
    showToast('success', 'Calendar event updated.');
    return {};
  };

  const deleteEvent = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteEventDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      events: prev.events.filter((e) => e.id !== id),
    }));
    showToast('success', 'Calendar event deleted.');
    return {};
  };

  const resolveScheduleConflicts = async (): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const conflicting = state.events.filter((e) => e.hasConflict);
    await Promise.all(conflicting.map((e) => updateEventDb(uid, e.id, { hasConflict: false })));

    const conflictSuggestion = state.approvals.find((a) => a.actionType === 'resolve_conflict');
    if (conflictSuggestion) {
      await updateSuggestionStatusDb(uid, conflictSuggestion.id, 'accepted');
    }

    const auditRes = await insertAuditLogDb(uid, {
      timestamp: 'Just now',
      action: `Resolved ${conflicting.length} schedule conflict(s)`,
      module: 'Calendar',
      outcome: 'Accepted',
    });

    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.hasConflict ? { ...e, hasConflict: false } : e)),
      approvals: prev.approvals.map((a) =>
        a.actionType === 'resolve_conflict' ? { ...a, status: 'accepted' } : a
      ),
      auditLogs: auditRes.data ? [auditRes.data, ...prev.auditLogs] : prev.auditLogs,
    }));
    showToast('success', 'Schedule conflicts resolved.');
    return {};
  };

  // =========================================================================
  // Tasks CRUD
  // =========================================================================

  const addTask = async (task: Omit<TaskItem, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertTaskDb(uid, task);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save task.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, tasks: [res.data!, ...prev.tasks] }));
    showToast('success', 'Task created.');
    return {};
  };

  const updateTask = async (id: string, updates: Partial<TaskItem>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateTaskDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...updates } : t)),
    }));
    showToast('success', 'Task updated.');
    return {};
  };

  const toggleTaskComplete = async (id: string): Promise<ActionResult> => {
    const existing = state.tasks.find((t) => t.id === id);
    if (!existing) return { error: 'Task not found.' };
    const nextStatus = existing.status === 'Completed' ? 'In progress' : 'Completed';
    return updateTask(id, { status: nextStatus });
  };

  const toggleSubtask = async (taskId: string, subtaskId: string): Promise<ActionResult> => {
    const existing = state.tasks.find((t) => t.id === taskId);
    if (!existing) return { error: 'Task not found.' };
    const nextSubtasks = existing.subtasks.map((s) =>
      s.id === subtaskId ? { ...s, completed: !s.completed } : s
    );
    return updateTask(taskId, { subtasks: nextSubtasks });
  };

  const addSubtask = async (taskId: string, title: string): Promise<ActionResult> => {
    if (!title.trim()) return {};
    const existing = state.tasks.find((t) => t.id === taskId);
    if (!existing) return { error: 'Task not found.' };
    const nextSubtasks = [
      ...existing.subtasks,
      { id: makeLocalItemId('st'), title: title.trim(), completed: false },
    ];
    return updateTask(taskId, { subtasks: nextSubtasks });
  };

  const addTaskComment = async (taskId: string, text: string): Promise<ActionResult> => {
    if (!text.trim()) return {};
    const existing = state.tasks.find((t) => t.id === taskId);
    if (!existing) return { error: 'Task not found.' };
    const initials = `${state.profile.firstName[0] || 'U'}${state.profile.lastName[0] || ''}`.toUpperCase();
    const nextComments = [
      ...existing.comments,
      {
        id: makeLocalItemId('c'),
        author: `${state.profile.firstName} ${state.profile.lastName}`.trim() || state.profile.email,
        initials,
        timeAgo: 'Just now',
        text: text.trim(),
      },
    ];
    return updateTask(taskId, { comments: nextComments });
  };

  const deleteTask = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteTaskDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
    showToast('success', 'Task deleted.');
    return {};
  };

  // =========================================================================
  // Projects CRUD
  // =========================================================================

  const addProject = async (project: Omit<ProjectItem, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertProjectDb(uid, project);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save project.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, projects: [res.data!, ...prev.projects] }));
    showToast('success', 'Project created.');
    return {};
  };

  const updateProject = async (id: string, updates: Partial<ProjectItem>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateProjectDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    }));
    showToast('success', 'Project updated.');
    return {};
  };

  const toggleProjectTask = async (projectId: string, taskId: string): Promise<ActionResult> => {
    const existing = state.projects.find((p) => p.id === projectId);
    if (!existing) return { error: 'Project not found.' };
    const nextTasks = existing.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t));
    const completedCount = nextTasks.filter((t) => t.completed).length;
    const totalTasks = Math.max(existing.totalTasks, nextTasks.length);
    return updateProject(projectId, {
      tasks: nextTasks,
      completedTasks: Math.min(totalTasks, completedCount),
      totalTasks,
    });
  };

  const addProjectTask = async (projectId: string, title: string): Promise<ActionResult> => {
    if (!title.trim()) return {};
    const existing = state.projects.find((p) => p.id === projectId);
    if (!existing) return { error: 'Project not found.' };
    const nextTasks = [...existing.tasks, { id: makeLocalItemId('pt'), title: title.trim(), completed: false }];
    return updateProject(projectId, {
      tasks: nextTasks,
      totalTasks: existing.totalTasks + 1,
    });
  };

  const archiveProject = async (projectId: string): Promise<ActionResult> => {
    return updateProject(projectId, { status: 'Archived' });
  };

  const deleteProject = async (projectId: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const existing = state.projects.find((p) => p.id === projectId);
    const res = await deleteProjectDb(uid, projectId);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    if (existing && isStorageFilePath(existing.resourceName)) {
      await deleteUserFile(existing.resourceName);
    }
    setState((prev) => ({
      ...prev,
      projects: prev.projects.filter((p) => p.id !== projectId),
    }));
    showToast('success', 'Project deleted.');
    return {};
  };

  // =========================================================================
  // Finance CRUD
  // =========================================================================

  const addTransaction = async (tx: Omit<TransactionItem, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertTransactionDb(uid, tx);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save transaction.');
      return { error: res.error };
    }

    let nextBudgets = state.budgets;
    if (tx.type === 'Expense') {
      const updates: { id: string; spent: number }[] = [];
      nextBudgets = state.budgets.map((b) => {
        const matches =
          b.name.toLowerCase() === tx.category.toLowerCase() ||
          (tx.category.includes('Food') && b.name.includes('Food')) ||
          (tx.category.includes('Utilities') && b.name.includes('Utilities'));
        if (matches) {
          const nextSpent = b.spent + tx.amount;
          updates.push({ id: b.id, spent: nextSpent });
          return { ...b, spent: nextSpent };
        }
        return b;
      });
      await Promise.all(updates.map((u) => updateBudgetDb(uid, u.id, { spent: u.spent })));
    }

    setState((prev) => ({
      ...prev,
      transactions: [res.data!, ...prev.transactions],
      budgets: nextBudgets,
    }));
    showToast('success', 'Transaction saved.');
    return {};
  };

  const updateTransaction = async (id: string, updates: Partial<TransactionItem>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateTransactionDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) => (tx.id === id ? { ...tx, ...updates } : tx)),
    }));
    showToast('success', 'Transaction updated.');
    return {};
  };

  const deleteTransaction = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteTransactionDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((tx) => tx.id !== id),
    }));
    showToast('success', 'Transaction deleted.');
    return {};
  };

  const addBudget = async (budget: Omit<BudgetCategory, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertBudgetDb(uid, budget);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save budget.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, budgets: [...prev.budgets, res.data!] }));
    showToast('success', 'Budget created.');
    return {};
  };

  const updateBudget = async (id: string, updates: Partial<BudgetCategory>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateBudgetDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      budgets: prev.budgets.map((b) => (b.id === id ? { ...b, ...updates } : b)),
    }));
    showToast('success', 'Budget updated.');
    return {};
  };

  const deleteBudget = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteBudgetDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, budgets: prev.budgets.filter((b) => b.id !== id) }));
    showToast('success', 'Budget deleted.');
    return {};
  };

  const addAccount = async (account: Omit<FinancialAccount, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertAccountDb(uid, account);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to add account.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, accounts: [...prev.accounts, res.data!] }));
    showToast('success', 'Account added.');
    return {};
  };

  const updateAccount = async (id: string, updates: Partial<FinancialAccount>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateAccountDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === id ? { ...a, ...updates } : a)),
    }));
    showToast('success', 'Account updated.');
    return {};
  };

  const deleteAccount = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteAccountDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.id !== id) }));
    showToast('success', 'Account deleted.');
    return {};
  };

  const payCreditCardBill = async (accountId: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const target = state.accounts.find((a) => a.id === accountId);
    if (!target || target.balance >= 0) return {};
    const owed = Math.abs(target.balance);
    const fundingAccount = state.accounts.find((a) => a.id !== accountId && a.balance >= owed) ?? state.accounts[0];

    const txRes = await insertTransactionDb(uid, {
      title: `${target.name} Bill Payment`,
      subtitle: 'Credit Card Settlement',
      category: 'Utilities & Bills',
      account: fundingAccount?.name || target.name,
      date: new Date().toISOString().slice(0, 10),
      time: 'Just now',
      type: 'Transfer',
      amount: owed,
      paymentMethod: 'NetBanking',
    });

    if (txRes.error || !txRes.data) {
      showToast('error', txRes.error || 'Failed to settle bill.');
      return { error: txRes.error };
    }

    await updateAccountDb(uid, accountId, { balance: 0, lastActivity: 'Paid just now' });
    if (fundingAccount && fundingAccount.id !== accountId) {
      await updateAccountDb(uid, fundingAccount.id, {
        balance: Math.max(0, fundingAccount.balance - owed),
        lastActivity: 'Just now',
      });
    }

    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => {
        if (a.id === accountId) return { ...a, balance: 0, lastActivity: 'Paid just now' };
        if (fundingAccount && a.id === fundingAccount.id && a.id !== accountId) {
          return { ...a, balance: Math.max(0, a.balance - owed), lastActivity: 'Just now' };
        }
        return a;
      }),
      transactions: [txRes.data!, ...prev.transactions],
    }));
    showToast('success', `Settled ${target.name} bill.`);
    return {};
  };

  // =========================================================================
  // Habits & Goals CRUD
  // =========================================================================

  const toggleHabitToday = async (habitId: string): Promise<ActionResult> => {
    const existing = state.habits.find((h) => h.id === habitId);
    if (!existing) return { error: 'Habit not found.' };
    const nextDone = !existing.completedToday;
    const nextStreak = nextDone ? existing.streakDays + 1 : Math.max(0, existing.streakDays - 1);
    const nextDots = [...existing.recentDots.slice(1), nextDone];
    return updateHabit(habitId, {
      completedToday: nextDone,
      streakDays: nextStreak,
      recentDots: nextDots,
    });
  };

  const addHabit = async (habit: Omit<HabitItem, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertHabitDb(uid, habit);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save habit.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, habits: [res.data!, ...prev.habits] }));
    showToast('success', 'Habit created.');
    return {};
  };

  const updateHabit = async (id: string, updates: Partial<HabitItem>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateHabitDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === id ? { ...h, ...updates } : h)),
    }));
    return {};
  };

  const deleteHabit = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteHabitDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, habits: prev.habits.filter((h) => h.id !== id) }));
    showToast('success', 'Habit deleted.');
    return {};
  };

  const toggleGoalMilestone = async (goalId: string, milestoneId: string): Promise<ActionResult> => {
    const existing = state.goals.find((g) => g.id === goalId);
    if (!existing) return { error: 'Goal not found.' };
    const nextMilestones = existing.milestones.map((m) =>
      m.id === milestoneId ? { ...m, completed: !m.completed } : m
    );
    return updateGoal(goalId, { milestones: nextMilestones });
  };

  const addGoal = async (goal: Omit<GoalItem, 'id'>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await insertGoalDb(uid, goal);
    if (res.error || !res.data) {
      showToast('error', res.error || 'Failed to save goal.');
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, goals: [res.data!, ...prev.goals] }));
    showToast('success', 'Goal created.');
    return {};
  };

  const updateGoal = async (id: string, updates: Partial<GoalItem>): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await updateGoalDb(uid, id, updates);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === id ? { ...g, ...updates } : g)),
    }));
    return {};
  };

  const deleteGoal = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const res = await deleteGoalDb(uid, id);
    if (res.error) {
      showToast('error', res.error);
      return { error: res.error };
    }
    setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
    showToast('success', 'Goal deleted.');
    return {};
  };

  // =========================================================================
  // Suggestions, Notifications & Audit Logs
  // =========================================================================

  const resolveApproval = async (
    id: string,
    outcome: 'accepted' | 'modified' | 'rejected'
  ): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (!uid) return { error: 'Not authenticated.' };
    const target: WorkspaceSuggestionItem | undefined = state.approvals.find((a) => a.id === id);
    if (!target) return { error: 'Suggestion item not found.' };

    if (outcome !== 'rejected') {
      if (target.actionType === 'resolve_conflict') {
        await resolveScheduleConflicts();
      } else if (target.actionType === 'add_habit') {
        await addHabit({
          title: '15-Min Evening Stretch',
          category: 'Mindfulness',
          frequency: 'Daily',
          targetLabel: '15 mins',
          streakDays: 1,
          completedToday: false,
          recentDots: [true, true, true],
        });
      }
    }

    await updateSuggestionStatusDb(uid, id, outcome);

    const outcomeLabel = outcome === 'accepted' ? 'Accepted' : outcome === 'modified' ? 'Modified' : 'Rejected';
    const auditRes = await insertAuditLogDb(uid, {
      timestamp: 'Just now',
      action: target.title,
      module: target.moduleTag,
      outcome: outcomeLabel,
    });

    setState((prev) => ({
      ...prev,
      approvals: prev.approvals.map((a) => (a.id === id ? { ...a, status: outcome } : a)),
      auditLogs: auditRes.data ? [auditRes.data, ...prev.auditLogs] : prev.auditLogs,
    }));
    showToast('success', `Recommendation ${outcome}.`);
    return {};
  };

  const markNotificationRead = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (uid) await markNotificationReadDb(uid, id);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, unread: false } : n)),
    }));
    return {};
  };

  const markAllNotificationsRead = async (): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (uid) await markAllNotificationsReadDb(uid);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, unread: false })),
    }));
    showToast('success', 'All notifications marked read.');
    return {};
  };

  const dismissNotification = async (id: string): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (uid) await deleteNotificationDb(uid, id);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
    return {};
  };

  const clearReadNotifications = async (): Promise<ActionResult> => {
    const uid = await getActiveUserId();
    if (uid) await clearReadNotificationsDb(uid);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.unread),
    }));
    showToast('success', 'Cleared read notifications.');
    return {};
  };

  return (
    <LifeOSContext.Provider
      value={{
        state,
        authChecking,
        toast,
        showToast,
        clearToast,
        activeRoute,
        setActiveRoute,
        globalSearch,
        setGlobalSearch,
        signIn,
        signUp,
        resetPassword,
        updatePassword,
        passwordRecoveryMode,
        clearRecoveryMode,
        signOut,
        completeOnboarding,
        updateProfile,
        updateSettings,
        clearWorkspaceData,
        deleteUserAccount,
        addEvent,
        updateEvent,
        deleteEvent,
        resolveScheduleConflicts,
        addTask,
        updateTask,
        toggleTaskComplete,
        toggleSubtask,
        addSubtask,
        addTaskComment,
        deleteTask,
        addProject,
        updateProject,
        toggleProjectTask,
        addProjectTask,
        archiveProject,
        deleteProject,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        addBudget,
        updateBudget,
        deleteBudget,
        addAccount,
        updateAccount,
        deleteAccount,
        payCreditCardBill,
        toggleHabitToday,
        addHabit,
        updateHabit,
        deleteHabit,
        toggleGoalMilestone,
        addGoal,
        updateGoal,
        deleteGoal,
        resolveApproval,
        markNotificationRead,
        markAllNotificationsRead,
        dismissNotification,
        clearReadNotifications,
      }}
    >
      {children}
    </LifeOSContext.Provider>
  );
}

export function useLifeOS() {
  const ctx = useContext(LifeOSContext);
  if (!ctx) throw new Error('useLifeOS must be used inside LifeOSProvider');
  return ctx;
}
