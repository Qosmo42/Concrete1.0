export type AppMode = 'LIVE' | 'DEMO';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface SystemStats {
  timestamp: number;
  cpuLoad: number;
  cpuTemp: number | null;
  cpuCores: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPercent: number;
  diskUsedGb: number;
  diskTotalGb: number;
  diskPercent: number;
  batteryPercent: number | null;
  batteryCharging: boolean;
  netDownMbps: number;
  netUpMbps: number;
  uptimeSeconds: number;
  hostname: string;
  platform: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  language?: string;
  timestamp: number;
  toolsUsed?: string[];
}

export interface MemoryFact {
  id: string;
  text: string;
  createdAt: number;
}

export interface ContactItem {
  id: string;
  name: string;
  email: string;
  relation?: string;
  createdAt: number;
}

export type ApprovalActionType =
  | 'send_email'
  | 'write_file'
  | 'move_file'
  | 'delete_file'
  | 'run_shell_command'
  | 'keyboard_mouse_control'
  | 'shutdown_restart';

export interface ApprovalItem {
  id: string;
  toolName: ApprovalActionType;
  title: string;
  riskLevel: 'medium' | 'high' | 'critical';
  summary: string;
  details: Record<string, string>;
  args: Record<string, unknown>;
  createdAt: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'executed' | 'failed';
  result?: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  dueAt: number;
  dueLabel: string;
  done: boolean;
  triggered: boolean;
  createdAt: number;
}

export interface ActiveTask {
  id: string;
  label: string;
  status: 'running' | 'done' | 'cancelled' | 'error';
  startedAt: number;
  endedAt?: number;
}

export interface EmailSummaryItem {
  id: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  unread: boolean;
}

export interface EmailPanelState {
  unreadCount: number;
  items: EmailSummaryItem[];
  lastChecked: number | null;
  configured: boolean;
  error?: string;
}

export interface FileSearchResult {
  name: string;
  path: string;
  folder: string;
  ext: string;
  sizeBytes: number;
  modifiedAt: number;
  summary?: string;
}

export interface DiscoveredApp {
  name: string;
  path: string;
  source: 'start_menu' | 'demo';
}

export interface AuditEntry {
  id: string;
  timestamp: number;
  tool: string;
  category: 'immediate' | 'approval' | 'blocked' | 'system';
  status: 'ok' | 'pending' | 'approved' | 'rejected' | 'blocked' | 'cancelled' | 'error';
  argsPreview: string;
  resultPreview: string;
}

export interface ScreenshotPayload {
  id: string;
  capturedAt: number;
  dataUrl: string;
  note: string;
}

export interface ServerConfigStatus {
  mode: AppMode;
  platform: string;
  host: string;
  port: number;
  geminiConfigured: boolean;
  gmailConfigured: boolean;
  pinConfiguredInEnv: boolean;
  pinClaimed: boolean;
  allowedFoldersCount: number;
  warnings: string[];
}

export interface HudSnapshot {
  config: ServerConfigStatus;
  orbState: OrbState;
  stats: SystemStats | null;
  statsHistory: Array<{ t: number; cpu: number; ram: number; net: number }>;
  transcript: ChatTurn[];
  memories: MemoryFact[];
  contacts: ContactItem[];
  approvals: ApprovalItem[];
  reminders: ReminderItem[];
  tasks: ActiveTask[];
  emails: EmailPanelState;
  fileResults: FileSearchResult[];
  lastFileQuery: string;
  apps: DiscoveredApp[];
  auditLog: AuditEntry[];
  volume: number;
  latestScreenshot: ScreenshotPayload | null;
}

export type WsClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'command'; text: string; source?: 'voice' | 'text' }
  | { type: 'approve'; id: string }
  | { type: 'reject'; id: string }
  | { type: 'stop_all' }
  | { type: 'search_files'; query: string }
  | { type: 'open_file'; filePath: string }
  | { type: 'summarize_file'; filePath: string }
  | { type: 'open_app'; appName: string }
  | { type: 'refresh_inbox' }
  | { type: 'set_volume'; level: number }
  | { type: 'lock_screen' }
  | { type: 'take_screenshot' }
  | { type: 'add_reminder'; title: string; minutesFromNow: number }
  | { type: 'toggle_reminder'; id: string }
  | { type: 'delete_reminder'; id: string }
  | { type: 'delete_memory'; id: string }
  | { type: 'add_contact'; name: string; email: string; relation?: string }
  | { type: 'delete_contact'; id: string }
  | { type: 'orb_state'; state: OrbState };

export type WsServerMessage =
  | { type: 'auth_ok'; snapshot: HudSnapshot }
  | { type: 'auth_error'; message: string }
  | { type: 'snapshot'; snapshot: HudSnapshot }
  | { type: 'stats'; stats: SystemStats; point: { t: number; cpu: number; ram: number; net: number } }
  | { type: 'orb'; state: OrbState }
  | { type: 'turn'; turn: ChatTurn; speak?: boolean; language?: string }
  | { type: 'memories'; memories: MemoryFact[] }
  | { type: 'contacts'; contacts: ContactItem[] }
  | { type: 'approvals'; approvals: ApprovalItem[] }
  | { type: 'reminders'; reminders: ReminderItem[] }
  | { type: 'reminder_alert'; reminder: ReminderItem }
  | { type: 'tasks'; tasks: ActiveTask[] }
  | { type: 'emails'; emails: EmailPanelState }
  | { type: 'files'; query: string; results: FileSearchResult[] }
  | { type: 'audit'; entry: AuditEntry }
  | { type: 'audit_reset'; entries: AuditEntry[] }
  | { type: 'volume'; level: number }
  | { type: 'screenshot'; screenshot: ScreenshotPayload }
  | { type: 'toast'; level: 'info' | 'warning' | 'error' | 'success'; message: string }
  | { type: 'stop_ack' };
