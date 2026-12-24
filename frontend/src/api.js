// Copy to frontend: src/api.js
const BASE = '/api';
export async function api(path, method = 'GET', body) {
  const token = localStorage.getItem('hh_token');
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || (res.status >= 500 ? 'Backend is not running. Start it on port 8080.' : 'Request failed'));
  return data;
}
// const { token, user } = await api('/auth/login', 'POST', { email, password });
// localStorage.setItem('hh_token', token);
