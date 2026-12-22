const TOKEN_KEY = 'huddleup_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore json parse failure
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export const api = {
  // Auth
  register: (payload) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  updatePublicKey: (ecdhPublicKey) =>
    request('/auth/me/public-key', {
      method: 'PATCH',
      body: JSON.stringify({ ecdhPublicKey }),
    }),
  getContacts: () => request('/auth/contacts'),

  // Rooms & Analytics
  getAnalytics: () => request('/rooms/analytics'),
  getRooms: () => request('/rooms'),
  createRoom: (payload) =>
    request('/rooms', { method: 'POST', body: JSON.stringify(payload) }),
  getRoom: (code) => request(`/rooms/${encodeURIComponent(code)}`),
  updateRoomSettings: (code, settings) =>
    request(`/rooms/${encodeURIComponent(code)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  updateRoomSummary: (code, points) =>
    request(`/rooms/${encodeURIComponent(code)}/summary`, {
      method: 'POST',
      body: JSON.stringify({ points }),
    }),

  // Messages
  getMessages: (roomCode) => request(`/messages/${encodeURIComponent(roomCode)}`),

  // Files
  getRoomFiles: (roomCode) => request(`/files/room/${encodeURIComponent(roomCode)}`),
  getAllFiles: () => request('/files/all'),
  uploadFile: (formData) =>
    request('/files/upload', { method: 'POST', body: formData }),
  deleteFile: (id) => request(`/files/${id}`, { method: 'DELETE' }),
  async downloadFileRaw(id) {
    const token = getStoredToken();
    const res = await fetch(`/api/files/download/${id}`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error('Failed to download file');
    }
    const buffer = await res.arrayBuffer();
    return {
      buffer,
      isEncrypted: res.headers.get('X-File-Encrypted') === 'true',
      iv: res.headers.get('X-File-IV') || '',
      keyFingerprint: res.headers.get('X-File-Fingerprint') || '',
      fileName: decodeURIComponent(res.headers.get('X-File-Name') || 'download'),
    };
  },

  // Whiteboard
  getWhiteboard: (roomCode) => request(`/whiteboard/${encodeURIComponent(roomCode)}`),
  saveWhiteboard: (roomCode, elements) =>
    request(`/whiteboard/${encodeURIComponent(roomCode)}`, {
      method: 'PUT',
      body: JSON.stringify({ elements }),
    }),
};
