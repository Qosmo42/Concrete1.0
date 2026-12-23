const defaultOrigin =
  typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? window.location.origin
    : 'http://localhost:8787';

export const API_ORIGIN = (
  import.meta.env.VITE_SADAKSAATHI_API_URL || defaultOrigin
).replace(/\/api\/?$/, '');

export const API_BASE = `${API_ORIGIN}/api`;
export const TOKEN_KEY = 'sadaksaathi_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'content-type': 'application/json' }),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const err = new Error(errBody.message || errBody.error || `API ${res.status}`);
    err.status = res.status;
    err.data = errBody;
    throw err;
  }
  return res.json();
}

function toQuery(params = {}) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') {
      q.set(k, String(v));
    }
  });
  const s = q.toString();
  return s ? `?${s}` : '';
}

function makeEntity(endpoint) {
  return {
    list: (_sort, limit) =>
      apiRequest(`/${endpoint}`).then((rows) =>
        limit && Array.isArray(rows) ? rows.slice(0, limit) : rows
      ),
    filter: (filters = {}) => apiRequest(`/${endpoint}${toQuery(filters)}`),
    get: (id) => apiRequest(`/${endpoint}/${id}`),
    create: (data) =>
      apiRequest(`/${endpoint}`, { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) =>
      apiRequest(`/${endpoint}/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  };
}

export const api = {
  auth: {
    async login(email, password) {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(res.token);
      return res;
    },
    async googleLogin(payload) {
      const res = await apiRequest('/auth/google', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(res.token);
      return res;
    },
    async register(payload) {
      const res = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToken(res.token);
      return res;
    },
    forgotPassword: (email) =>
      apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    resetPassword: (token, password) =>
      apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      }),
    me: () => apiRequest('/auth/me'),
    logout(redirectUrl = '/login') {
      setToken(null);
      if (redirectUrl) window.location.href = redirectUrl;
    },
    redirectToLogin(next) {
      const target = next ? `/login?next=${encodeURIComponent(next)}` : '/login';
      window.location.href = target;
    },
  },

  entities: {
    Complaint: {
      ...makeEntity('complaints'),
      upvote: (id) => apiRequest(`/complaints/${id}/upvote`, { method: 'POST' }),
      verify: (id) => apiRequest(`/complaints/${id}/verify`, { method: 'POST' }),
    },
    Road: makeEntity('roads'),
    Ward: {
      ...makeEntity('wards'),
      rankings: (filters = {}) => apiRequest(`/wards/rankings${toQuery(filters)}`),
    },
    Contractor: makeEntity('contractors'),
    Authority: makeEntity('authorities'),
    Forum: {
      ...makeEntity('forums'),
      vote: (id, direction) =>
        apiRequest(`/forums/${id}/vote`, {
          method: 'POST',
          body: JSON.stringify({ direction }),
        }),
      addComment: (id, content) =>
        apiRequest(`/forums/${id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content }),
        }),
      upvoteComment: (id, commentId) =>
        apiRequest(`/forums/${id}/comments/${commentId}/upvote`, {
          method: 'POST',
        }),
    },
    ForumPost: {
      ...makeEntity('forums'),
      vote: (id, direction) =>
        apiRequest(`/forums/${id}/vote`, {
          method: 'POST',
          body: JSON.stringify({ direction }),
        }),
      addComment: (id, content) =>
        apiRequest(`/forums/${id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content }),
        }),
    },
    Notification: {
      ...makeEntity('notifications'),
      markRead: (id) => apiRequest(`/notifications/${id}`, { method: 'PATCH' }),
      markAllRead: () => apiRequest('/notifications/read-all', { method: 'POST' }),
    },
    UserProfile: makeEntity('users'),
    RoadTimeline: makeEntity('repairs'),
    Dataset: {
      list: () => apiRequest('/datasets'),
      upload: (payload) =>
        apiRequest('/datasets/upload', { method: 'POST', body: JSON.stringify(payload) }),
      demoIngest: () => apiRequest('/datasets/demo-ingest', { method: 'POST' }),
    },
  },

  integrations: {
    Core: {
      async UploadFile({ file }) {
        const form = new FormData();
        form.append('file', file);
        const res = await apiRequest('/upload', { method: 'POST', body: form });
        return { file_url: res.url, ...res };
      },
    },
  },

  ai: {
    async analyze({ file, image_url, category, severity, lat, lng }) {
      if (file) {
        const form = new FormData();
        form.append('file', file);
        if (category) form.append('category', category);
        if (severity) form.append('severity', severity);
        if (lat !== undefined) form.append('lat', String(lat));
        if (lng !== undefined) form.append('lng', String(lng));
        return apiRequest('/ai/analyze', { method: 'POST', body: form });
      }
      return apiRequest('/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ image_url, category, severity, lat, lng }),
      });
    },
  },

  analytics: {
    get: (filters = {}) => apiRequest(`/analytics${toQuery(filters)}`),
  },

  geo: {
    hierarchy: () => apiRequest('/geo/hierarchy'),
  },

  leaderboard: {
    list: () => apiRequest('/leaderboard'),
  },

  xpEvents: {
    list: () => apiRequest('/xp-events'),
  },

  auditLogs: {
    list: () => apiRequest('/audit-logs'),
  },

  sync: {
    offline: (reports) =>
      apiRequest('/sync/offline', {
        method: 'POST',
        body: JSON.stringify({ reports }),
      }),
  },
};

export default api;
