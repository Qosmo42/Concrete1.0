/**
 * Admin SPA HTTP client, token management, media upload & high-risk confirmation helper.
 */

export const ADMIN_TOKEN_KEY = 'lz_admin_token';

let unauthorizedHandler = null;
let confirmPromptHandler = null;

export function getAdminToken() {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminToken(token) {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, String(token));
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export function clearAdminToken() {
  setAdminToken('');
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

export function setConfirmPromptHandler(fn) {
  confirmPromptHandler = typeof fn === 'function' ? fn : null;
}

export class AdminApiError extends Error {
  constructor(message, { status = 0, code = '', data = null } = {}) {
    super(message || '请求失败');
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    qs.set(k, String(v));
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function apiRequest(path, {
  method = 'GET',
  body = undefined,
  params = null,
  headers = {},
  skipAuth = false,
  autoConfirmTitle = '',
  autoConfirmDesc = '',
} = {}) {
  const url = params ? `${path}${buildQuery(params)}` : path;
  const reqHeaders = { ...headers };
  const token = getAdminToken();
  if (!skipAuth && token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  let reqBody = body;
  if (body !== undefined && body !== null && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && typeof body !== 'string') {
    if (!reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json; charset=utf-8';
    }
    reqBody = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, {
      method,
      headers: reqHeaders,
      body: method === 'GET' || method === 'HEAD' ? undefined : reqBody,
    });
  } catch (err) {
    throw new AdminApiError(`网络连接失败：${err?.message || '无法连接服务器'}`, { status: 0, code: 'network_error' });
  }

  let data = null;
  const ctype = res.headers.get('content-type') || '';
  if (ctype.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    const txt = await res.text().catch(() => '');
    try {
      data = txt ? JSON.parse(txt) : null;
    } catch {
      data = { raw: txt };
    }
  }

  if (res.status === 401 && !skipAuth) {
    clearAdminToken();
    unauthorizedHandler?.();
    throw new AdminApiError(data?.error || '登录已过期，请重新登录', { status: 401, code: 'unauthorized', data });
  }

  if (!res.ok || (data && data.ok === false)) {
    // Auto-handle confirm_required if caller didn't pre-prompt
    if (res.status === 400 && data?.code === 'confirm_required' && confirmPromptHandler && body && typeof body === 'object' && !body._confirmRetried) {
      const creds = await confirmPromptHandler({
        title: autoConfirmTitle || '高危操作二次确认',
        description: autoConfirmDesc || data?.error || '此操作将立即生效并影响生产环境，请确认后继续。',
        requiredPhrase: data?.requiredPhrase || 'CONFIRM',
      });
      if (!creds) {
        throw new AdminApiError('已取消操作', { status: 0, code: 'cancelled' });
      }
      return apiRequest(path, {
        method,
        params,
        headers,
        skipAuth,
        body: { ...body, ...creds, _confirmRetried: true },
      });
    }
    const msg = data?.error || data?.message || `请求失败 (HTTP ${res.status})`;
    throw new AdminApiError(msg, { status: res.status, code: data?.code || '', data });
  }

  return data ?? { ok: true };
}

export const api = {
  get: (path, params, opts) => apiRequest(path, { ...opts, method: 'GET', params }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: 'POST', body }),
  put: (path, body, opts) => apiRequest(path, { ...opts, method: 'PUT', body }),
  patch: (path, body, opts) => apiRequest(path, { ...opts, method: 'PATCH', body }),
  del: (path, body, opts) => apiRequest(path, { ...opts, method: 'DELETE', body }),
};

/**
 * High-risk action helper: prompts modal FIRST, then passes { confirmPhrase, confirmPassword }.
 */
export async function withHighRiskConfirm({ title, description, dangerText = '', confirmLabel = '确认执行' }, actionFn) {
  if (!confirmPromptHandler) {
    throw new Error('Confirm handler not initialized');
  }
  const creds = await confirmPromptHandler({ title, description, dangerText, confirmLabel, requiredPhrase: 'CONFIRM' });
  if (!creds) return null;
  return actionFn(creds);
}

/**
 * Upload image/video binary directly to POST /api/admin/media/upload.
 * Supports png, jpeg, webp, gif, mp4, webm (max 25MB).
 */
export async function uploadMediaFile(file) {
  if (!file) throw new AdminApiError('请选择需要上传的文件');
  const maxBytes = 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new AdminApiError('文件体积超过 25MB 限制');
  }
  const token = getAdminToken();
  const headers = {
    'Content-Type': file.type || 'application/octet-stream',
    'X-File-Name': encodeURIComponent(file.name || 'upload.bin'),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch('/api/admin/media/upload', {
    method: 'POST',
    headers,
    body: file,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    clearAdminToken();
    unauthorizedHandler?.();
    throw new AdminApiError('登录已过期', { status: 401, code: 'unauthorized' });
  }
  if (!res.ok || !data?.ok) {
    throw new AdminApiError(data?.error || `上传失败 (HTTP ${res.status})`, { status: res.status, data });
  }
  return data; // { ok: true, url, filename, mime, size }
}
