const AUTH_URL = 'https://dummyjson.com/auth';
const ACCESS_KEY = 'accessToken';
const REFRESH_KEY = 'refreshToken';

export const AuthService = {
  async login(username: string, password: string) {
    const res = await fetch(`${AUTH_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, expiresInMins: 60 }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Invalid username or password');

    localStorage.setItem(ACCESS_KEY, data.accessToken);
    localStorage.setItem(REFRESH_KEY, data.refreshToken);
    return data;
  },

  logout() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },

  isLoggedIn() {
    return Boolean(localStorage.getItem(ACCESS_KEY));
  },
};