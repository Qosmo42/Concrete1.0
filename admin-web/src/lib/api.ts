import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
});

// Global loading progress listeners (for top progress bar)
let activeRequests = 0;
const listeners = new Set<(count: number) => void>();
export function onApiLoadingChange(cb: (count: number) => void) {
  listeners.add(cb);
  cb(activeRequests);
  return () => {
    listeners.delete(cb);
  };
}
function notifyLoading() {
  listeners.forEach((cb) => cb(activeRequests));
}

// ---------------------------------------------------------------------------
// Saving / submit tracking — drives the mid-page progress overlay so users
// always see feedback while anything is being saved, submitted or uploaded.
// ---------------------------------------------------------------------------
export interface SavingState {
  /** Number of in-flight write requests (POST/PUT/PATCH/DELETE). */
  count: number;
  /** Human label for the dominant action in flight. */
  label: string;
  /** Upload percentage (0-100) when a file upload reports progress, else null. */
  progress: number | null;
}

interface SavingMeta {
  label: string;
  progress: number | null;
}

const savingMeta = new Map<number, SavingMeta>();
let savingReqSeq = 0;
const savingListeners = new Set<(s: SavingState) => void>();

export function onSavingChange(cb: (s: SavingState) => void) {
  savingListeners.add(cb);
  cb(getSavingState());
  return () => {
    savingListeners.delete(cb);
  };
}

function getSavingState(): SavingState {
  let progress: number | null = null;
  let hasUpload = false;
  let hasLogin = false;
  savingMeta.forEach((m) => {
    if (m.progress !== null) {
      hasUpload = true;
      progress = Math.max(progress ?? 0, m.progress);
    }
    if (m.label === 'Signing in...') hasLogin = true;
  });
  let label = 'Saving...';
  if (hasUpload) label = 'Uploading...';
  else if (hasLogin) label = 'Signing in...';
  return { count: savingMeta.size, label, progress };
}

function notifySaving() {
  const state = getSavingState();
  savingListeners.forEach((cb) => cb(state));
}

function labelForRequest(config: { url?: string; data?: unknown }): string {
  const url = config.url || '';
  if (url.includes('/auth/login')) return 'Signing in...';
  if (config.data instanceof FormData) return 'Uploading...';
  return 'Saving...';
}

function trackMutationEnd(config: unknown) {
  const rid = (config as { __savingRid?: number })?.__savingRid;
  if (rid !== undefined && savingMeta.delete(rid)) {
    notifySaving();
  }
}

api.interceptors.request.use((config) => {
  activeRequests++;
  notifyLoading();

  const method = (config.method || 'get').toLowerCase();
  if (method !== 'get' && method !== 'head') {
    const rid = ++savingReqSeq;
    (config as unknown as { __savingRid: number }).__savingRid = rid;
    savingMeta.set(rid, { label: labelForRequest(config), progress: null });
    notifySaving();

    // Report real upload progress for file uploads automatically.
    if (config.data instanceof FormData && !config.onUploadProgress) {
      config.onUploadProgress = (e: { loaded: number; total?: number }) => {
        if (e.total) {
          const meta = savingMeta.get(rid);
          if (meta) {
            meta.progress = Math.min(99, Math.round((e.loaded / e.total) * 100));
            notifySaving();
          }
        }
      };
    }
  }

  const token = localStorage.getItem('lms_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => {
    activeRequests = Math.max(0, activeRequests - 1);
    notifyLoading();
    trackMutationEnd(res.config);
    return res;
  },
  (err) => {
    activeRequests = Math.max(0, activeRequests - 1);
    notifyLoading();
    trackMutationEnd(err.config);
    if (err.response?.status === 401) {
      localStorage.removeItem('lms_admin_token');
      localStorage.removeItem('lms_admin_user');
    }
    return Promise.reject(err);
  }
);

// ---------------------------------------------------------------------------
// Keep-alive: the backend runs on Render's free plan which sleeps after 15
// minutes of inactivity (30-60s cold start). While the portal is open we ping
// the health endpoint every few minutes so the first click is never slow.
// ---------------------------------------------------------------------------
export function startBackendKeepAlive(intervalMs = 4 * 60 * 1000) {
  const ping = () => {
    axios.get(`${API_BASE}/health`, { timeout: 150000 }).catch(() => {
      // Ignore errors — the ping is best-effort.
    });
  };
  ping();
  const id = setInterval(ping, intervalMs);
  return () => clearInterval(id);
}

export interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: string;
  department?: string;
}