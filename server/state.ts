import crypto from 'crypto';
import type {
  ActiveTask,
  ApprovalItem,
  DiscoveredApp,
  EmailPanelState,
  FileSearchResult,
  HudSnapshot,
  OrbState,
  ReminderItem,
  ScreenshotPayload,
  SystemStats,
  WsServerMessage,
} from '../src/types';
import { getAuditEntries } from './audit';
import { isPinClaimed } from './auth';
import { APP_MODE, GMAIL_APP_PASSWORD, GMAIL_USER, getConfigStatus } from './config';
import { getContacts } from './contacts';
import { getFacts, getTurns } from './memory';

type BroadcastFn = (msg: WsServerMessage) => void;
let broadcaster: BroadcastFn = () => {};

export function setBroadcaster(fn: BroadcastFn): void {
  broadcaster = fn;
}

export function broadcast(msg: WsServerMessage): void {
  broadcaster(msg);
}

let orbState: OrbState = 'idle';
let latestStats: SystemStats | null = null;
const statsHistory: Array<{ t: number; cpu: number; ram: number; net: number }> = [];
let approvals: ApprovalItem[] = [];
let reminders: ReminderItem[] =
  APP_MODE === 'DEMO'
    ? [
        {
          id: crypto.randomUUID(),
          title: 'Team standup call on Meet',
          dueAt: Date.now() + 28 * 60_000,
          dueLabel: 'In 28 min',
          done: false,
          triggered: false,
          createdAt: Date.now() - 600_000,
        },
        {
          id: crypto.randomUUID(),
          title: 'Send invoice draft to Tariq',
          dueAt: Date.now() + 95 * 60_000,
          dueLabel: 'In 1 hr 35 min',
          done: false,
          triggered: false,
          createdAt: Date.now() - 1800_000,
        },
      ]
    : [];
let tasks: ActiveTask[] = [];
let emailState: EmailPanelState = {
  unreadCount: APP_MODE === 'DEMO' ? 3 : 0,
  items:
    APP_MODE === 'DEMO'
      ? [
          {
            id: 'demo-mail-1',
            from: 'Tariq Mahmood <tariq@northstar.pk>',
            subject: 'Q4 Design Sprint Review Notes',
            date: '09:42 AM',
            snippet: 'Salam, please check the updated slides before our 3 PM sync.',
            unread: true,
          },
          {
            id: 'demo-mail-2',
            from: 'Ayesha Khan <ayesha@studioflow.io>',
            subject: 'Client feedback on prototype v2',
            date: '08:15 AM',
            snippet: 'They loved the dark HUD direction and asked for mobile refinements.',
            unread: true,
          },
          {
            id: 'demo-mail-3',
            from: 'GitHub <noreply@github.com>',
            subject: '[jarvis-pc] Build succeeded on main',
            date: 'Yesterday',
            snippet: 'All checks passed cleanly in 42 seconds.',
            unread: true,
          },
          {
            id: 'demo-mail-4',
            from: 'Billing Alert <billing@cloudhost.example>',
            subject: 'Monthly usage summary',
            date: 'Dec 18',
            snippet: 'Your December estimate is within the free tier.',
            unread: false,
          },
        ]
      : [],
  lastChecked: APP_MODE === 'DEMO' ? Date.now() - 120_000 : null,
  configured: APP_MODE === 'DEMO' ? true : Boolean(GMAIL_USER && GMAIL_APP_PASSWORD),
};
let fileResults: FileSearchResult[] = [];
let lastFileQuery = '';
let apps: DiscoveredApp[] = [];
let volume = 64;
let latestScreenshot: ScreenshotPayload | null = null;

// AbortController for cancelling active Gemini / tool loops on STOP ALL
let activeAbortController: AbortController | null = null;

export function startRunAbortController(): AbortController {
  if (activeAbortController) {
    activeAbortController.abort();
  }
  activeAbortController = new AbortController();
  return activeAbortController;
}

export function getActiveAbortSignal(): AbortSignal | undefined {
  return activeAbortController?.signal;
}

export function abortActiveRun(): void {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
}

export function setOrbState(state: OrbState): void {
  orbState = state;
  broadcast({ type: 'orb', state });
}

export function getOrbState(): OrbState {
  return orbState;
}

export function updateStats(stats: SystemStats): void {
  latestStats = stats;
  const point = {
    t: stats.timestamp,
    cpu: Math.round(stats.cpuLoad * 10) / 10,
    ram: Math.round(stats.ramPercent * 10) / 10,
    net: Math.round((stats.netDownMbps + stats.netUpMbps) * 100) / 100,
  };
  statsHistory.push(point);
  if (statsHistory.length > 36) statsHistory.shift();
  broadcast({ type: 'stats', stats, point });
}

export function getApprovals(): ApprovalItem[] {
  return [...approvals];
}

export function addApproval(item: ApprovalItem): void {
  approvals.unshift(item);
  if (approvals.length > 25) approvals.length = 25;
  broadcast({ type: 'approvals', approvals: getApprovals() });
}

export function updateApproval(id: string, patch: Partial<ApprovalItem>): ApprovalItem | null {
  const idx = approvals.findIndex((a) => a.id === id);
  if (idx === -1) return null;
  approvals[idx] = { ...approvals[idx], ...patch };
  broadcast({ type: 'approvals', approvals: getApprovals() });
  return approvals[idx];
}

export function getPendingApprovals(): ApprovalItem[] {
  return approvals.filter((a) => a.status === 'pending');
}

export function clearPendingApprovals(): number {
  let count = 0;
  approvals = approvals.map((a) => {
    if (a.status === 'pending') {
      count += 1;
      return { ...a, status: 'cancelled', result: 'Cancelled via STOP ALL' };
    }
    return a;
  });
  broadcast({ type: 'approvals', approvals: getApprovals() });
  return count;
}

export function addReminder(title: string, minutesFromNow: number): ReminderItem {
  const mins = Math.max(0.1, Math.min(minutesFromNow || 10, 60 * 24 * 30));
  const dueAt = Date.now() + Math.round(mins * 60_000);
  const dueLabel = new Date(dueAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const item: ReminderItem = {
    id: crypto.randomUUID(),
    title: title.trim().slice(0, 140),
    dueAt,
    dueLabel,
    done: false,
    triggered: false,
    createdAt: Date.now(),
  };
  reminders.unshift(item);
  reminders.sort((a, b) => Number(a.done) - Number(b.done) || a.dueAt - b.dueAt);
  broadcast({ type: 'reminders', reminders: [...reminders] });
  return item;
}

export function toggleReminder(id: string): void {
  reminders = reminders.map((r) => (r.id === id ? { ...r, done: !r.done } : r));
  reminders.sort((a, b) => Number(a.done) - Number(b.done) || a.dueAt - b.dueAt);
  broadcast({ type: 'reminders', reminders: [...reminders] });
}

export function deleteReminder(id: string): void {
  reminders = reminders.filter((r) => r.id !== id);
  broadcast({ type: 'reminders', reminders: [...reminders] });
}

export function getReminders(): ReminderItem[] {
  return [...reminders];
}

export function checkDueReminders(): void {
  const now = Date.now();
  let changed = false;
  for (const r of reminders) {
    if (!r.done && !r.triggered && r.dueAt <= now) {
      r.triggered = true;
      changed = true;
      broadcast({ type: 'reminder_alert', reminder: { ...r } });
    }
  }
  if (changed) {
    broadcast({ type: 'reminders', reminders: [...reminders] });
  }
}

export function startTask(label: string): ActiveTask {
  const task: ActiveTask = {
    id: crypto.randomUUID(),
    label,
    status: 'running',
    startedAt: Date.now(),
  };
  tasks.unshift(task);
  if (tasks.length > 20) tasks.length = 20;
  broadcast({ type: 'tasks', tasks: [...tasks] });
  return task;
}

export function finishTask(id: string, status: ActiveTask['status']): void {
  tasks = tasks.map((t) =>
    t.id === id ? { ...t, status, endedAt: Date.now() } : t
  );
  broadcast({ type: 'tasks', tasks: [...tasks] });
}

export function cancelRunningTasks(): number {
  let count = 0;
  tasks = tasks.map((t) => {
    if (t.status === 'running') {
      count += 1;
      return { ...t, status: 'cancelled', endedAt: Date.now() };
    }
    return t;
  });
  broadcast({ type: 'tasks', tasks: [...tasks] });
  return count;
}

export function setEmailState(next: EmailPanelState): void {
  emailState = next;
  broadcast({ type: 'emails', emails: emailState });
}

export function getEmailState(): EmailPanelState {
  return emailState;
}

export function setFileResults(query: string, results: FileSearchResult[]): void {
  lastFileQuery = query;
  fileResults = results;
  broadcast({ type: 'files', query, results });
}

export function setApps(next: DiscoveredApp[]): void {
  apps = next;
}

export function getApps(): DiscoveredApp[] {
  return [...apps];
}

export function setVolumeState(level: number): void {
  volume = Math.max(0, Math.min(100, Math.round(level)));
  broadcast({ type: 'volume', level: volume });
}

export function getVolumeState(): number {
  return volume;
}

export function setLatestScreenshot(screenshot: ScreenshotPayload): void {
  latestScreenshot = screenshot;
  broadcast({ type: 'screenshot', screenshot });
}

export function getHudSnapshot(): HudSnapshot {
  return {
    config: getConfigStatus(isPinClaimed()),
    orbState,
    stats: latestStats,
    statsHistory: [...statsHistory],
    transcript: getTurns(),
    memories: getFacts(),
    contacts: getContacts(),
    approvals: getApprovals(),
    reminders: getReminders(),
    tasks: [...tasks],
    emails: emailState,
    fileResults: [...fileResults],
    lastFileQuery,
    apps: [...apps],
    auditLog: getAuditEntries(),
    volume,
    latestScreenshot,
  };
}
