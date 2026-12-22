import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertOctagon, LogOut } from 'lucide-react';
import type {
  ActiveTask,
  ApprovalItem,
  AuditEntry,
  ChatTurn,
  ContactItem,
  DiscoveredApp,
  EmailPanelState,
  FileSearchResult,
  HudSnapshot,
  MemoryFact,
  OrbState,
  ReminderItem,
  ScreenshotPayload,
  ServerConfigStatus,
  SystemStats,
  WsServerMessage,
} from './types';
import { ApprovalQueue } from './components/ApprovalQueue';
import { ArcReactorOrb } from './components/ArcReactorOrb';
import { AuditLogPanel } from './components/AuditLogPanel';
import { EmailPanel } from './components/EmailPanel';
import { FilesPanel } from './components/FilesPanel';
import { LiveSetupModal } from './components/LiveSetupModal';
import { LoginGate } from './components/LoginGate';
import { QuickActionsPanel } from './components/QuickActionsPanel';
import { ScreenshotModal } from './components/ScreenshotModal';
import { TasksRemindersPanel } from './components/TasksRemindersPanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { TranscriptPanel } from './components/TranscriptPanel';
import { VoiceEngine, speakReply, stopSpeaking, type MicStatus } from './lib/voice';
import { JarvisWsClient, type WsConnectionStatus } from './lib/ws';

interface ToastNotice {
  id: number;
  level: 'info' | 'warning' | 'error' | 'success';
  message: string;
}

type MobileTab = 'system' | 'actions' | 'tasks' | 'mail' | 'files' | 'audit';

export default function App() {
  // Auth state (token lives strictly in React memory)
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [config, setConfig] = useState<ServerConfigStatus | null>(null);

  // Live HUD state
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('disconnected');
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [statsHistory, setStatsHistory] = useState<
    Array<{ t: number; cpu: number; ram: number; net: number }>
  >([]);
  const [transcript, setTranscript] = useState<ChatTurn[]>([]);
  const [memories, setMemories] = useState<MemoryFact[]>([]);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [tasks, setTasks] = useState<ActiveTask[]>([]);
  const [emails, setEmails] = useState<EmailPanelState>({
    unreadCount: 0,
    items: [],
    lastChecked: null,
    configured: false,
  });
  const [fileResults, setFileResults] = useState<FileSearchResult[]>([]);
  const [lastFileQuery, setLastFileQuery] = useState('');
  const [apps, setApps] = useState<DiscoveredApp[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [volume, setVolume] = useState(64);
  const [latestScreenshot, setLatestScreenshot] = useState<ScreenshotPayload | null>(null);
  const [showScreenshot, setShowScreenshot] = useState(false);
  const [showLiveGuide, setShowLiveGuide] = useState(false);

  // Voice & UI state
  const [micStatus, setMicStatus] = useState<MicStatus>('off');
  const [micDetail, setMicDetail] = useState<string>('');
  const [interimText, setInterimText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [ttsMuted, setTtsMuted] = useState(false);
  const [micLang, setMicLang] = useState<'ur-PK' | 'en-US'>('ur-PK');
  const [now, setNow] = useState(() => new Date());
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [mobileTab, setMobileTab] = useState<MobileTab>('system');

  const wsRef = useRef<JarvisWsClient | null>(null);
  const voiceRef = useRef<VoiceEngine | null>(null);
  const ttsMutedRef = useRef(ttsMuted);
  ttsMutedRef.current = ttsMuted;
  const toastIdRef = useRef(1);

  const pushToast = useCallback(
    (level: ToastNotice['level'], message: string) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, level, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  // Live clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Check server auth status on load
  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data: { needsSetup?: boolean; config?: ServerConfigStatus }) => {
        if (!active) return;
        setNeedsSetup(Boolean(data.needsSetup));
        if (data.config) setConfig(data.config);
        setAuthReady(true);
      })
      .catch(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const applySnapshot = useCallback((snap: HudSnapshot) => {
    setConfig(snap.config);
    setOrbState(snap.orbState);
    setStats(snap.stats);
    setStatsHistory(snap.statsHistory);
    setTranscript(snap.transcript);
    setMemories(snap.memories);
    setContacts(snap.contacts || []);
    setApprovals(snap.approvals);
    setReminders(snap.reminders);
    setTasks(snap.tasks);
    setEmails(snap.emails);
    setFileResults(snap.fileResults);
    setLastFileQuery(snap.lastFileQuery);
    setApps(snap.apps);
    setAuditLog(snap.auditLog);
    setVolume(snap.volume);
    setLatestScreenshot(snap.latestScreenshot);
  }, []);

  // Connect WebSocket once unlocked
  useEffect(() => {
    if (!token) return;

    const client = new JarvisWsClient(
      (msg: WsServerMessage) => {
        switch (msg.type) {
          case 'auth_ok':
          case 'snapshot':
            applySnapshot(msg.snapshot);
            break;
          case 'auth_error':
            setToken(null);
            pushToast('error', msg.message);
            break;
          case 'stats':
            setStats(msg.stats);
            setStatsHistory((prev) => [...prev.slice(-35), msg.point]);
            break;
          case 'orb':
            setOrbState(msg.state);
            break;
          case 'turn':
            setTranscript((prev) => {
              if (prev.some((t) => t.id === msg.turn.id)) return prev;
              return [...prev.slice(-19), msg.turn];
            });
            if (msg.speak && !ttsMutedRef.current) {
              void speakReply(
                msg.turn.text,
                msg.language,
                () => setOrbState('speaking'),
                () => {
                  setOrbState('idle');
                  wsRef.current?.send({ type: 'orb_state', state: 'idle' });
                },
                token
              );
            } else if (msg.speak && ttsMutedRef.current) {
              setOrbState('idle');
              wsRef.current?.send({ type: 'orb_state', state: 'idle' });
            }
            break;
          case 'memories':
            setMemories(msg.memories);
            break;
          case 'contacts':
            setContacts(msg.contacts);
            break;
          case 'approvals':
            setApprovals(msg.approvals);
            break;
          case 'reminders':
            setReminders(msg.reminders);
            break;
          case 'reminder_alert':
            pushToast('warning', `Reminder due: ${msg.reminder.title}`);
            if (!ttsMutedRef.current) {
              void speakReply(`Reminder: ${msg.reminder.title}`, 'en-US', () => {}, () => {}, token);
            }
            break;
          case 'tasks':
            setTasks(msg.tasks);
            break;
          case 'emails':
            setEmails(msg.emails);
            break;
          case 'files':
            setLastFileQuery(msg.query);
            setFileResults(msg.results);
            break;
          case 'audit':
            setAuditLog((prev) => {
              if (prev.some((e) => e.id === msg.entry.id)) return prev;
              return [msg.entry, ...prev.slice(0, 119)];
            });
            break;
          case 'audit_reset':
            setAuditLog(msg.entries);
            break;
          case 'volume':
            setVolume(msg.level);
            break;
          case 'screenshot':
            setLatestScreenshot(msg.screenshot);
            setShowScreenshot(true);
            break;
          case 'toast':
            pushToast(msg.level, msg.message);
            break;
          case 'stop_ack':
            stopSpeaking();
            voiceRef.current?.stop();
            setWakeWordEnabled(false);
            setOrbState('idle');
            break;
        }
      },
      (status) => setWsStatus(status)
    );

    wsRef.current = client;
    client.connect(token);

    return () => {
      client.disconnect();
      wsRef.current = null;
    };
  }, [token, applySnapshot, pushToast]);

  // Voice engine lifecycle
  useEffect(() => {
    const engine = new VoiceEngine({
      onCommand: (text) => {
        wsRef.current?.send({ type: 'command', text, source: 'voice' });
      },
      onInterim: (text) => setInterimText(text),
      onMicStatus: (status, detail) => {
        setMicStatus(status);
        if (detail !== undefined) setMicDetail(detail);
      },
      onAwakeChange: (awake) => {
        setOrbState(awake ? 'listening' : 'idle');
        wsRef.current?.send({ type: 'orb_state', state: awake ? 'listening' : 'idle' });
      },
      onAudioLevel: (level) => setAudioLevel(level),
    });

    voiceRef.current = engine;
    if (!engine.isSupported()) {
      setMicStatus('unsupported');
    }

    return () => {
      engine.stop();
      stopSpeaking();
      voiceRef.current = null;
    };
  }, []);

  const handleToggleWakeWord = () => {
    const engine = voiceRef.current;
    if (!engine) return;
    if (wakeWordEnabled) {
      engine.stop();
      setWakeWordEnabled(false);
    } else {
      setWakeWordEnabled(true);
      void engine.startWakeWord();
    }
  };

  const handlePushToTalk = () => {
    const engine = voiceRef.current;
    if (!engine) return;
    stopSpeaking();
    void engine.startPushToTalk();
  };

  const handleToggleLang = () => {
    const next = micLang === 'ur-PK' ? 'en-US' : 'ur-PK';
    setMicLang(next);
    voiceRef.current?.setLanguage(next);
  };

  const handleStopAll = () => {
    stopSpeaking();
    voiceRef.current?.stop();
    setWakeWordEnabled(false);
    setOrbState('idle');
    wsRef.current?.send({ type: 'stop_all' });
  };

  const handleLogout = async () => {
    stopSpeaking();
    voiceRef.current?.stop();
    setWakeWordEnabled(false);
    if (token) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    setToken(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#030812] text-cyan-300 font-mono text-xs tracking-[0.2em]">
        INITIALIZING HUD…
      </div>
    );
  }

  if (!token) {
    return (
      <LoginGate
        needsSetup={needsSetup}
        config={config}
        onAuthenticated={(newToken, serverCfg) => {
          setNeedsSetup(false);
          setConfig(serverCfg);
          setToken(newToken);
        }}
      />
    );
  }

  const pendingApprovalsCount = approvals.filter((a) => a.status === 'pending').length;

  return (
    <div className="relative min-h-screen flex flex-col text-slate-100">
      {/* Moving hex grid + subtle scanlines backdrop */}
      <div className="pointer-events-none fixed inset-0 hud-hex-grid opacity-80" />
      <div className="pointer-events-none fixed inset-0 hud-scanlines" />

      {/* Top HUD Bar */}
      <header className="sticky top-0 z-30 border-b border-cyan-500/25 bg-[#030914]/90 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex items-center justify-between gap-4">
          {/* Brand + Mode */}
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-[var(--font-display)] text-lg sm:text-xl font-bold tracking-[0.24em] text-cyan-200 whitespace-nowrap shrink-0">
              JARVIS
            </h1>
            <span className="hidden sm:inline-block text-slate-600">|</span>
            <span
              className={`hidden sm:inline-block font-mono text-[11px] font-semibold tracking-[0.14em] whitespace-nowrap shrink-0 ${
                config?.mode === 'LIVE' ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {config?.mode === 'LIVE' ? 'LIVE MODE' : 'DEMO MODE'}
            </span>
          </div>

          {/* Live Clock & Date */}
          <div className="hidden md:flex flex-col items-center leading-tight">
            <span className="font-[var(--font-display)] text-base font-semibold tracking-[0.18em] text-cyan-100 tabular-nums">
              {now.toLocaleTimeString([], { hour12: false })}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
              {now.toLocaleDateString([], {
                weekday: 'short',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </span>
          </div>

          {/* Emergency STOP ALL + Lock */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStopAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-[var(--font-display)] font-bold tracking-[0.14em] uppercase bg-rose-600/85 hover:bg-rose-500 text-white border border-rose-300/70 rounded-[2px] shadow-[0_0_16px_rgba(239,68,68,0.4)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              STOP ALL
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Lock dashboard"
              title="Lock dashboard (return to PIN login)"
              className="p-2 text-slate-300 hover:text-cyan-200 border border-cyan-500/30 rounded-[2px] bg-slate-900/70 hover:bg-cyan-500/15 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status Line */}
        <div className="border-t border-cyan-500/15 bg-[#02060f]/80">
          <div className="max-w-[1600px] mx-auto px-4 py-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 font-mono text-[10.5px] tracking-[0.08em] text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span>
                MODE:{' '}
                <strong className={config?.mode === 'LIVE' ? 'text-emerald-300' : 'text-amber-300'}>
                  {config?.mode || 'DEMO'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                GEMINI:{' '}
                <strong className={config?.geminiConfigured ? 'text-emerald-300' : 'text-rose-400'}>
                  {config?.geminiConfigured ? 'CONNECTED' : 'KEY MISSING'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                MIC:{' '}
                <strong
                  className={
                    micStatus === 'listening'
                      ? 'text-cyan-300'
                      : micStatus === 'standby'
                      ? 'text-emerald-300'
                      : micStatus === 'error'
                      ? 'text-rose-400'
                      : 'text-slate-300'
                  }
                >
                  {micStatus.toUpperCase()}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                LINK:{' '}
                <strong className={wsStatus === 'connected' ? 'text-cyan-300' : 'text-amber-300'}>
                  {wsStatus.toUpperCase()}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-3">
              {config?.mode === 'DEMO' && (
                <button
                  type="button"
                  onClick={() => setShowLiveGuide(true)}
                  className="text-[10.5px] font-mono uppercase tracking-wider text-amber-300 hover:text-amber-100 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Go Live on Windows 11
                </button>
              )}
              <div className="md:hidden text-cyan-200 tabular-nums">
                {now.toLocaleTimeString([], { hour12: false })}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Responsive HUD Grid */}
      <main className="relative z-10 flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Desktop Left Column */}
          <div className="hidden lg:flex lg:col-span-3 flex-col gap-4">
            <TelemetryPanel stats={stats} history={statsHistory} delayMs={40} />
            <QuickActionsPanel
              apps={apps}
              volume={volume}
              latestScreenshot={latestScreenshot}
              onOpenApp={(appName) => wsRef.current?.send({ type: 'open_app', appName })}
              onLockScreen={() => wsRef.current?.send({ type: 'lock_screen' })}
              onTakeScreenshot={() => wsRef.current?.send({ type: 'take_screenshot' })}
              onViewScreenshot={() => setShowScreenshot(true)}
              onVolumeChange={(level) => {
                setVolume(level);
                wsRef.current?.send({ type: 'set_volume', level });
              }}
              delayMs={90}
            />
            <TasksRemindersPanel
              tasks={tasks}
              reminders={reminders}
              contacts={contacts}
              memories={memories}
              onAddReminder={(title, minutesFromNow) =>
                wsRef.current?.send({ type: 'add_reminder', title, minutesFromNow })
              }
              onToggleReminder={(id) => wsRef.current?.send({ type: 'toggle_reminder', id })}
              onDeleteReminder={(id) => wsRef.current?.send({ type: 'delete_reminder', id })}
              onAddContact={(name, email, relation) =>
                wsRef.current?.send({ type: 'add_contact', name, email, relation })
              }
              onDeleteContact={(id) => wsRef.current?.send({ type: 'delete_contact', id })}
              onDeleteMemory={(id) => wsRef.current?.send({ type: 'delete_memory', id })}
              delayMs={140}
            />
          </div>

          {/* Center Column (Always visible on Desktop & Mobile) */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <ArcReactorOrb
              orbState={orbState}
              audioLevel={audioLevel}
              micStatus={micStatus}
              micDetail={micDetail}
              interimText={interimText}
              wakeWordEnabled={wakeWordEnabled}
              ttsMuted={ttsMuted}
              micLang={micLang}
              onToggleWakeWord={handleToggleWakeWord}
              onPushToTalk={handlePushToTalk}
              onToggleMute={() => {
                setTtsMuted((m) => {
                  if (!m) stopSpeaking();
                  return !m;
                });
              }}
              onToggleLang={handleToggleLang}
            />

            {/* Approval Queue sits right under the Orb so pending confirmations stand out */}
            <ApprovalQueue
              approvals={approvals}
              onApprove={(id) => wsRef.current?.send({ type: 'approve', id })}
              onReject={(id) => wsRef.current?.send({ type: 'reject', id })}
              delayMs={pendingApprovalsCount > 0 ? 0 : 80}
            />

            <TranscriptPanel
              turns={transcript}
              onSendCommand={(text) =>
                wsRef.current?.send({ type: 'command', text, source: 'text' })
              }
              delayMs={120}
            />
          </div>

          {/* Desktop Right Column */}
          <div className="hidden lg:flex lg:col-span-3 flex-col gap-4">
            <EmailPanel
              emails={emails}
              onRefresh={() => wsRef.current?.send({ type: 'refresh_inbox' })}
              delayMs={60}
            />
            <FilesPanel
              query={lastFileQuery}
              results={fileResults}
              onSearch={(query) => wsRef.current?.send({ type: 'search_files', query })}
              onOpenFile={(filePath) => wsRef.current?.send({ type: 'open_file', filePath })}
              onSummarizeFile={(filePath) =>
                wsRef.current?.send({ type: 'summarize_file', filePath })
              }
              delayMs={110}
            />
            <AuditLogPanel entries={auditLog} delayMs={160} />
          </div>

          {/* Mobile Compact Switcher (< lg) */}
          <div className="lg:hidden space-y-3">
            <div className="flex overflow-x-auto gap-1.5 pb-1">
              {(
                [
                  ['system', 'System'],
                  ['actions', 'Actions'],
                  ['mail', `Mail (${emails.unreadCount})`],
                  ['files', 'Files'],
                  ['tasks', 'Tasks'],
                  ['audit', 'Audit'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMobileTab(id)}
                  className={`px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider rounded-[2px] border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    mobileTab === id
                      ? 'bg-cyan-500/22 border-cyan-400/70 text-cyan-100'
                      : 'bg-slate-900/70 border-cyan-500/20 text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mobileTab === 'system' && <TelemetryPanel stats={stats} history={statsHistory} delayMs={0} />}
            {mobileTab === 'actions' && (
              <QuickActionsPanel
                apps={apps}
                volume={volume}
                latestScreenshot={latestScreenshot}
                onOpenApp={(appName) => wsRef.current?.send({ type: 'open_app', appName })}
                onLockScreen={() => wsRef.current?.send({ type: 'lock_screen' })}
                onTakeScreenshot={() => wsRef.current?.send({ type: 'take_screenshot' })}
                onViewScreenshot={() => setShowScreenshot(true)}
                onVolumeChange={(level) => {
                  setVolume(level);
                  wsRef.current?.send({ type: 'set_volume', level });
                }}
                delayMs={0}
              />
            )}
            {mobileTab === 'mail' && (
              <EmailPanel
                emails={emails}
                onRefresh={() => wsRef.current?.send({ type: 'refresh_inbox' })}
                delayMs={0}
              />
            )}
            {mobileTab === 'files' && (
              <FilesPanel
                query={lastFileQuery}
                results={fileResults}
                onSearch={(query) => wsRef.current?.send({ type: 'search_files', query })}
                onOpenFile={(filePath) => wsRef.current?.send({ type: 'open_file', filePath })}
                onSummarizeFile={(filePath) =>
                  wsRef.current?.send({ type: 'summarize_file', filePath })
                }
                delayMs={0}
              />
            )}
            {mobileTab === 'tasks' && (
              <TasksRemindersPanel
                tasks={tasks}
                reminders={reminders}
                contacts={contacts}
                memories={memories}
                onAddReminder={(title, minutesFromNow) =>
                  wsRef.current?.send({ type: 'add_reminder', title, minutesFromNow })
                }
                onToggleReminder={(id) => wsRef.current?.send({ type: 'toggle_reminder', id })}
                onDeleteReminder={(id) => wsRef.current?.send({ type: 'delete_reminder', id })}
                onAddContact={(name, email, relation) =>
                  wsRef.current?.send({ type: 'add_contact', name, email, relation })
                }
                onDeleteContact={(id) => wsRef.current?.send({ type: 'delete_contact', id })}
                onDeleteMemory={(id) => wsRef.current?.send({ type: 'delete_memory', id })}
                delayMs={0}
              />
            )}
            {mobileTab === 'audit' && <AuditLogPanel entries={auditLog} delayMs={0} />}
          </div>
        </div>
      </main>

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-3.5 py-2.5 text-xs rounded-[2px] border backdrop-blur-md shadow-lg hud-enter ${
                t.level === 'error'
                  ? 'bg-rose-950/90 border-rose-400/60 text-rose-100'
                  : t.level === 'warning'
                  ? 'bg-amber-950/90 border-amber-400/60 text-amber-100'
                  : t.level === 'success'
                  ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-100'
                  : 'bg-slate-950/90 border-cyan-400/50 text-cyan-100'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}

      {showScreenshot && latestScreenshot && (
        <ScreenshotModal
          screenshot={latestScreenshot}
          onClose={() => setShowScreenshot(false)}
        />
      )}

      {showLiveGuide && <LiveSetupModal onClose={() => setShowLiveGuide(false)} />}
    </div>
  );
}
