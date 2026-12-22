// background.js - service worker: pegang 1 koneksi WebSocket ke bridge lokal.
// Token & URL disimpan di chrome.storage, tak pernah masuk ke halaman chat.

let ws = null;
let connected = false;
let reqId = 0;
const pending = new Map();        // id -> {resolve, reject, timer}
let reconnectTimer = null;

const DEFAULTS = { url: 'ws://127.0.0.1:8765', token: '', autoSubmit: false };

async function cfg() {
  const c = await chrome.storage.local.get(DEFAULTS);
  return { ...DEFAULTS, ...c };
}

function setBadge(ok) {
  chrome.action.setBadgeText({ text: ok ? 'ON' : '' });
  chrome.action.setBadgeBackgroundColor({ color: ok ? '#3fb950' : '#f85149' });
}

async function connect() {
  const { url, token } = await cfg();
  if (!token) return { ok: false, error: 'token kosong, set dulu di popup' };
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return { ok: connected };
  }
  return new Promise((resolve) => {
    try {
      ws = new WebSocket(`${url}/?token=${encodeURIComponent(token)}`);
    } catch (e) {
      resolve({ ok: false, error: String(e) });
      return;
    }
    ws.onopen = () => { connected = true; setBadge(true); resolve({ ok: true }); };
    ws.onclose = () => {
      connected = false; setBadge(false);
      for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new Error('koneksi putus')); }
      pending.clear();
      scheduleReconnect();
    };
    ws.onerror = () => { /* onclose akan jalan setelah ini */ };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      const p = pending.get(msg.id);
      if (p) { clearTimeout(p.timer); pending.delete(msg.id); p.resolve(msg); }
    };
  });
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    const { token } = await cfg();
    if (token && (!ws || ws.readyState === WebSocket.CLOSED)) connect();
  }, 3000);
}

function send(command, params) {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) { reject(new Error('belum tersambung')); return; }
    const id = ++reqId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('timeout bridge')); }, 1800000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, command, params: params || {} }));
  });
}

chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
  (async () => {
    try {
      if (req.type === 'connect') sendResponse(await connect());
      else if (req.type === 'disconnect') {
        if (ws) ws.close();
        connected = false; setBadge(false); sendResponse({ ok: true });
      }
      else if (req.type === 'status') sendResponse({ ok: true, connected });
      else if (req.type === 'bridge') {
        const res = await send(req.command, req.params);
        sendResponse({ ok: true, res });
      }
      else sendResponse({ ok: false, error: 'type tak dikenal' });
    } catch (e) {
      sendResponse({ ok: false, error: String(e.message || e) });
    }
  })();
  return true;  // async
});

chrome.runtime.onStartup.addListener(() => connect());
chrome.runtime.onInstalled.addListener(() => setBadge(false));
