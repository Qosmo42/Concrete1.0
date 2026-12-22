// Login screen.
import { api } from './api.js';
import { h } from './dom.js';

function errorText(err) {
  if (err.status === 401) return 'Email or password is incorrect.';
  if (err.status === 429) return 'Too many failed attempts. Try again in a few minutes.';
  return err.message || 'Could not log in. Check your connection and try again.';
}

export function renderLogin({ onLoggedIn }) {
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true });
  const password = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'primary', type: 'submit' }, 'Log in');

  async function onSubmit(event) {
    event.preventDefault();
    submit.disabled = true;
    error.hidden = true;
    try {
      const { user } = await api.login(email.value, password.value);
      onLoggedIn(user);
    } catch (err) {
      error.textContent = errorText(err);
      error.hidden = false;
      password.select();
    } finally {
      submit.disabled = false;
    }
  }

  const form = h(
    'form',
    { class: 'login-card', onsubmit: onSubmit },
    h('h1', {}, 'Support Inbox'),
    h('p', { class: 'muted' }, 'Log in to reply to customers on Telegram.'),
    h('label', { for: 'email' }, 'Email'),
    email,
    h('label', { for: 'password' }, 'Password'),
    password,
    error,
    submit
  );

  queueMicrotask(() => email.focus());
  return h('main', { class: 'login-page' }, form);
}
