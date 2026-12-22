// Thin client for the /api routes. Every call returns parsed JSON or throws ApiError.

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message ?? body?.error ?? `Request failed (${status})`);
    this.status = status;
    this.body = body;
  }
}

let onUnauthorized = () => {};

/** Called when the session has expired or was revoked. */
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

// 401 is an expected answer for these two: not a "session expired" signal.
const AUTH_PROBES = new Set(['/auth/login', '/auth/me']);

async function request(method, path, { body, query } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, value);
  }
  const url = `/api${path}${params.size ? `?${params}` : ''}`;

  const res = await fetch(url, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (res.status === 401 && !AUTH_PROBES.has(path)) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  me: () => request('GET', '/auth/me'),
  login: (email, password) => request('POST', '/auth/login', { body: { email, password } }),
  logout: () => request('POST', '/auth/logout'),

  listConversations: (query) => request('GET', '/conversations', { query }),
  getConversation: (id) => request('GET', `/conversations/${id}`),
  updateConversation: (id, body) => request('PATCH', `/conversations/${id}`, { body }),
  markRead: (id) => request('POST', `/conversations/${id}/read`, { body: {} }),

  listMessages: (id, query) => request('GET', `/conversations/${id}/messages`, { query }),
  // Throws ApiError 502 with Telegram's reason when the message could not be delivered.
  sendMessage: (id, body) => request('POST', `/conversations/${id}/messages`, { body }),

  updateCustomer: (id, body) => request('PATCH', `/customers/${id}`, { body }),
  listAgents: () => request('GET', '/agents'),
};
