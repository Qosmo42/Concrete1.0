import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/studio.css';

// Capture last 5 runtime errors (non-PII) for the Beta Feedback & Diagnostics modal
const RUNTIME_ERROR_BUFFER_KEY = '__voltcraftRuntimeErrors';
type RuntimeErrorEntry = { time: string; message: string };
const winAny = window as unknown as Record<string, unknown>;
if (!Array.isArray(winAny[RUNTIME_ERROR_BUFFER_KEY])) {
  winAny[RUNTIME_ERROR_BUFFER_KEY] = [] as RuntimeErrorEntry[];
}
const pushRuntimeError = (rawMessage: string) => {
  const buf = (winAny[RUNTIME_ERROR_BUFFER_KEY] as RuntimeErrorEntry[] | undefined) ?? [];
  const cleanMsg = String(rawMessage || 'Unknown error').slice(0, 240);
  buf.push({ time: new Date().toISOString(), message: cleanMsg });
  if (buf.length > 5) buf.splice(0, buf.length - 5);
  winAny[RUNTIME_ERROR_BUFFER_KEY] = buf;
};
window.addEventListener('error', (ev) => {
  pushRuntimeError(ev.error?.message || ev.message || 'Window error');
});
window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason;
  pushRuntimeError(
    reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection'
  );
});

// Recover gracefully from stale hashed lazy chunks after a new deployment (once-per-60s guard)
const PRELOAD_RELOAD_KEY = 'voltcraft_preload_reload_ts';
window.addEventListener('vite:preloadError', (event) => {
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) || '0');
    if (!Number.isFinite(last) || now - last > 60_000) {
      event.preventDefault();
      window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now));
      window.location.reload();
    }
  } catch {
    // Ignore storage restriction errors in sandboxed iframes
  }
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found in index.html');
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
