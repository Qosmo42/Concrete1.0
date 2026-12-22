/* Login page. POST /api/auth/login, remember the user, then go to ?next= or the hub. */

(function () {
  'use strict';

  const form = document.getElementById('loginForm');
  const loginBtn = document.getElementById('loginBtn');
  const username = document.getElementById('username');
  const password = document.getElementById('password');
  const error = document.getElementById('error');

  // Only a same-site relative path is accepted as a redirect. Absolute URLs,
  // protocol-relative URLs, backslashes and control characters are rejected,
  // so ?next=//evil.com and ?next=/\evil.com both land on the hub.
  function safeNext(value) {
    if (!value) return 'index.html';
    if (value.includes(':') || value.includes('\\') || value.startsWith('//') || value.startsWith('/') && value[1] === '\\') return 'index.html';
    if (/[\x00-\x1f\x7f]/.test(value)) return 'index.html';
    return value;
  }

  async function login(event) {
    event.preventDefault();
    loginBtn.disabled = true;
    error.textContent = '';
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ user: username.value.trim(), password: password.value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not log in.');
      localStorage.setItem('charlotte-user', result.user);
      // Go back to the page that sent us here (e.g. a widget toggle link),
      // but only to a same-site relative destination.
      const nextParam = new URLSearchParams(location.search).get('next') || '';
      window.location.href = safeNext(nextParam);
    } catch (e) {
      error.textContent = e.message;
    } finally {
      loginBtn.disabled = false;
    }
  }

  loginBtn.addEventListener('click', login);
  password.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') login(event);
  });
})();
