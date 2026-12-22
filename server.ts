import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import type { WsClientMessage, WsServerMessage } from './src/types';
import { loadInitialAuditFromDisk, onAuditEntry, recordAudit } from './server/audit';
import {
  createSession,
  extractBearerToken,
  isPinClaimed,
  needsFirstRunSetup,
  revokeToken,
  setupInitialPin,
  verifyPin,
  verifyToken,
} from './server/auth';
import { handleUserCommand } from './server/brain';
import { APP_MODE, BIND_HOST, PORT, getConfigStatus } from './server/config';
import { addOrUpdateContact, deleteContact, getContacts, loadContacts } from './server/contacts';
import { readInboxSummary } from './server/email';
import { readFileTextForSummary, searchFiles } from './server/files';
import { appendTurn, deleteFact, getFacts, loadMemory } from './server/memory';
import { synthesizeHumanSpeech } from './server/tts';
import {
  abortActiveRun,
  addReminder,
  broadcast,
  cancelRunningTasks,
  checkDueReminders,
  clearPendingApprovals,
  deleteReminder,
  finishTask,
  getApprovals,
  getApps,
  getHudSnapshot,
  setApps,
  setBroadcaster,
  setEmailState,
  setFileResults,
  setLatestScreenshot,
  setOrbState,
  setVolumeState,
  startTask,
  toggleReminder,
  updateStats,
} from './server/state';
import { collectSystemStats } from './server/system';
import { executeApprovedItem, rejectApprovalItem } from './server/tools';
import {
  discoverStartMenuApps,
  lockScreen,
  openApp,
  openFileOnOs,
  setVolume,
  takeScreenshot,
} from './server/windows';

// Bootstrap local state
loadInitialAuditFromDisk();
loadMemory();
loadContacts();
setApps(discoverStartMenuApps());

if (APP_MODE === 'DEMO') {
  const initialFiles = searchFiles('');
  setFileResults('', initialFiles.results);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Public auth status endpoint (never reveals secrets or PIN values)
app.get('/api/auth/status', (_req, res) => {
  res.json({
    needsSetup: needsFirstRunSetup(),
    config: getConfigStatus(isPinClaimed()),
  });
});

// One-time setup endpoint used ONLY when JARVIS_PIN is unset in .env
app.post('/api/auth/setup', (req, res) => {
  const pin = String(req.body?.pin || '');
  const result = setupInitialPin(pin);
  if (!result.ok || !result.token) {
    res.status(400).json({ ok: false, error: result.error || 'Setup failed.' });
    return;
  }
  recordAudit({
    tool: 'auth_setup',
    category: 'system',
    status: 'ok',
    argsPreview: 'Initial session PIN configured',
    resultPreview: 'Dashboard unlocked',
  });
  res.json({ ok: true, token: result.token, config: getConfigStatus(isPinClaimed()) });
});

app.post('/api/auth/login', (req, res) => {
  if (needsFirstRunSetup()) {
    res.status(409).json({
      ok: false,
      needsSetup: true,
      error: 'No JARVIS_PIN configured yet. Create a PIN to unlock.',
    });
    return;
  }
  const pin = String(req.body?.pin || '');
  if (!verifyPin(pin)) {
    recordAudit({
      tool: 'auth_login',
      category: 'system',
      status: 'error',
      argsPreview: 'Invalid PIN attempt',
      resultPreview: 'Denied',
    });
    res.status(401).json({ ok: false, error: 'Incorrect PIN.' });
    return;
  }
  const token = createSession();
  recordAudit({
    tool: 'auth_login',
    category: 'system',
    status: 'ok',
    argsPreview: 'PIN verified',
    resultPreview: 'Session started',
  });
  res.json({ ok: true, token, config: getConfigStatus(isPinClaimed()) });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  revokeToken(token);
  res.json({ ok: true });
});

// Protected human-like Gemini TTS endpoint
app.post('/api/tts', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!verifyToken(token)) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }
  const text = String(req.body?.text || '');
  const language = req.body?.language ? String(req.body.language) : undefined;
  const result = await synthesizeHumanSpeech(text, language);
  if (!result.ok) {
    res.status(503).json(result);
    return;
  }
  res.json(result);
});

// Protected snapshot endpoint for diagnostics / initial HTTP check
app.get('/api/snapshot', (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!verifyToken(token)) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }
  res.json(getHudSnapshot());
});

// Health endpoint (non-sensitive)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: APP_MODE, platform: process.platform });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface AuthedSocket extends WebSocket {
  isAuthenticated?: boolean;
}

function sendJson(ws: WebSocket, msg: WsServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

setBroadcaster((msg) => {
  for (const client of wss.clients) {
    const authed = client as AuthedSocket;
    if (authed.isAuthenticated && authed.readyState === WebSocket.OPEN) {
      authed.send(JSON.stringify(msg));
    }
  }
});

onAuditEntry((entry) => {
  broadcast({ type: 'audit', entry });
});

async function handleWsMessage(ws: AuthedSocket, msg: WsClientMessage): Promise<void> {
  if (msg.type === 'auth') {
    if (verifyToken(msg.token)) {
      ws.isAuthenticated = true;
      sendJson(ws, { type: 'auth_ok', snapshot: getHudSnapshot() });
    } else {
      sendJson(ws, { type: 'auth_error', message: 'Session expired or invalid PIN token.' });
      ws.close(4001, 'Unauthorized');
    }
    return;
  }

  if (!ws.isAuthenticated) {
    sendJson(ws, { type: 'auth_error', message: 'Authentication required.' });
    return;
  }

  switch (msg.type) {
    case 'command': {
      void handleUserCommand(msg.text);
      break;
    }
    case 'orb_state': {
      if (msg.state === 'idle' || msg.state === 'listening' || msg.state === 'thinking' || msg.state === 'speaking') {
        setOrbState(msg.state);
      }
      break;
    }
    case 'approve': {
      const target = getApprovals().find((a) => a.id === msg.id && a.status === 'pending');
      if (!target) {
        sendJson(ws, { type: 'toast', level: 'warning', message: 'Approval item is no longer pending.' });
        return;
      }
      const task = startTask(`Approved: ${target.title}`);
      setOrbState('thinking');
      const res = await executeApprovedItem(target);
      finishTask(task.id, res.ok ? 'done' : 'error');
      const turn = appendTurn({
        role: 'assistant',
        text: res.ok ? `Approved & completed: ${res.message}` : `Execution failed: ${res.message}`,
      });
      broadcast({ type: 'turn', turn, speak: true, language: 'en-US' });
      broadcast({ type: 'toast', level: res.ok ? 'success' : 'error', message: res.message });
      setOrbState('speaking');
      break;
    }
    case 'reject': {
      const target = getApprovals().find((a) => a.id === msg.id && a.status === 'pending');
      if (!target) return;
      rejectApprovalItem(target);
      broadcast({ type: 'toast', level: 'info', message: `Rejected: ${target.title}` });
      break;
    }
    case 'stop_all': {
      abortActiveRun();
      const cancelledTasks = cancelRunningTasks();
      const clearedApprovals = clearPendingApprovals();
      setOrbState('idle');
      recordAudit({
        tool: 'stop_all',
        category: 'system',
        status: 'cancelled',
        argsPreview: 'Emergency stop triggered',
        resultPreview: `Cancelled ${cancelledTasks} task(s), cleared ${clearedApprovals} pending approval(s).`,
      });
      broadcast({ type: 'stop_ack' });
      broadcast({
        type: 'toast',
        level: 'warning',
        message: `STOP ALL active: ${cancelledTasks} task(s) cancelled, ${clearedApprovals} approval(s) cleared.`,
      });
      break;
    }
    case 'search_files': {
      const res = searchFiles(msg.query);
      setFileResults(msg.query, res.results);
      recordAudit({
        tool: 'search_files',
        category: 'immediate',
        status: res.ok ? 'ok' : 'error',
        argsPreview: msg.query || '*',
        resultPreview: res.ok ? `Found ${res.results.length} file(s)` : res.error || 'Error',
      });
      if (!res.ok && res.error) {
        broadcast({ type: 'toast', level: 'warning', message: res.error });
      }
      break;
    }
    case 'open_file': {
      const res = await openFileOnOs(msg.filePath);
      recordAudit({
        tool: 'open_file',
        category: 'immediate',
        status: res.ok ? 'ok' : 'error',
        argsPreview: msg.filePath,
        resultPreview: res.message,
      });
      broadcast({ type: 'toast', level: res.ok ? 'info' : 'error', message: res.message });
      break;
    }
    case 'summarize_file': {
      const file = await readFileTextForSummary(msg.filePath);
      if (!file.ok) {
        broadcast({ type: 'toast', level: 'error', message: file.text });
        return;
      }
      void handleUserCommand(`Summarize this file concisely: ${file.name} (${msg.filePath})`);
      break;
    }
    case 'open_app': {
      const res = await openApp(msg.appName, getApps());
      recordAudit({
        tool: 'open_app',
        category: 'immediate',
        status: res.ok ? 'ok' : 'error',
        argsPreview: msg.appName,
        resultPreview: res.message,
      });
      broadcast({ type: 'toast', level: res.ok ? 'success' : 'error', message: res.message });
      break;
    }
    case 'refresh_inbox': {
      const inbox = await readInboxSummary(8);
      setEmailState(inbox);
      recordAudit({
        tool: 'read_inbox',
        category: 'immediate',
        status: inbox.error ? 'error' : 'ok',
        argsPreview: 'Manual inbox refresh',
        resultPreview: inbox.error || `${inbox.unreadCount} unread`,
      });
      if (inbox.error) {
        broadcast({ type: 'toast', level: 'warning', message: inbox.error });
      }
      break;
    }
    case 'set_volume': {
      const res = await setVolume(msg.level);
      if (res.ok) setVolumeState(res.level);
      recordAudit({
        tool: 'set_volume',
        category: 'immediate',
        status: res.ok ? 'ok' : 'error',
        argsPreview: `${msg.level}%`,
        resultPreview: res.message,
      });
      break;
    }
    case 'lock_screen': {
      const res = await lockScreen();
      recordAudit({
        tool: 'lock_screen',
        category: 'immediate',
        status: res.ok ? 'ok' : 'error',
        argsPreview: 'Quick action',
        resultPreview: res.message,
      });
      broadcast({ type: 'toast', level: res.ok ? 'info' : 'error', message: res.message });
      break;
    }
    case 'take_screenshot': {
      const shot = await takeScreenshot();
      setLatestScreenshot(shot);
      recordAudit({
        tool: 'take_screenshot',
        category: 'immediate',
        status: 'ok',
        argsPreview: 'Quick action',
        resultPreview: shot.note,
      });
      broadcast({ type: 'toast', level: 'success', message: shot.note });
      break;
    }
    case 'add_reminder': {
      const item = addReminder(msg.title, msg.minutesFromNow);
      recordAudit({
        tool: 'set_reminder',
        category: 'immediate',
        status: 'ok',
        argsPreview: `${msg.title} (${msg.minutesFromNow}m)`,
        resultPreview: `Due ${item.dueLabel}`,
      });
      break;
    }
    case 'toggle_reminder': {
      toggleReminder(msg.id);
      break;
    }
    case 'delete_reminder': {
      deleteReminder(msg.id);
      break;
    }
    case 'delete_memory': {
      if (deleteFact(msg.id)) {
        broadcast({ type: 'memories', memories: getFacts() });
      }
      break;
    }
    case 'add_contact': {
      const res = addOrUpdateContact(msg.name, msg.email, msg.relation);
      if (res.ok) {
        broadcast({ type: 'contacts', contacts: getContacts() });
        broadcast({ type: 'toast', level: 'success', message: `Saved contact: ${res.contact?.name}` });
      } else {
        broadcast({ type: 'toast', level: 'error', message: res.error || 'Invalid contact.' });
      }
      break;
    }
    case 'delete_contact': {
      if (deleteContact(msg.id)) {
        broadcast({ type: 'contacts', contacts: getContacts() });
      }
      break;
    }
  }
}

wss.on('connection', (ws: AuthedSocket) => {
  ws.isAuthenticated = false;
  ws.on('message', (raw) => {
    try {
      const parsed = JSON.parse(raw.toString('utf8')) as WsClientMessage;
      void handleWsMessage(ws, parsed);
    } catch {
      sendJson(ws, { type: 'toast', level: 'error', message: 'Malformed WebSocket message.' });
    }
  });
});

// Live telemetry & reminder loops
async function tickTelemetry(): Promise<void> {
  const stats = await collectSystemStats();
  updateStats(stats);
}

void tickTelemetry();
setInterval(() => {
  void tickTelemetry();
}, 2500);

setInterval(() => {
  checkDueReminders();
}, 5000);

// Mount Vite in dev or serve built dist/ in production
async function startServer(): Promise<void> {
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProd = process.env.NODE_ENV === 'production' || (APP_MODE === 'LIVE' && hasDist);

  if (isProd && hasDist) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, BIND_HOST, () => {
    const status = getConfigStatus(isPinClaimed());
    console.log('');
    console.log(`  JARVIS HUD Server ready [${status.mode} MODE]`);
    console.log(`  URL: http://${BIND_HOST}:${PORT}`);
    console.log(`  Gemini API: ${status.geminiConfigured ? 'Configured' : 'MISSING (GEMINI_API_KEY)'}`);
    console.log(`  Gmail SMTP/IMAP: ${status.gmailConfigured ? 'Configured' : 'Not configured'}`);
    for (const w of status.warnings) {
      console.log(`  [!] ${w}`);
    }
    console.log('');
  });
}

void startServer();
