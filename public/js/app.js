// Entry point: shows the login screen or the inbox, depending on the session.
import { api, setUnauthorizedHandler } from './api.js';
import { renderLogin } from './login.js';
import { mountInbox } from './inbox.js';

const root = document.getElementById('app');
let inbox = null;

function showLogin() {
  inbox?.destroy();
  inbox = null;
  root.replaceChildren(renderLogin({ onLoggedIn: showInbox }));
}

function showInbox(user) {
  inbox?.destroy();
  inbox = mountInbox(root, user, { onLoggedOut: showLogin });
}

// Session expired or revoked while working: back to the login screen.
setUnauthorizedHandler(() => {
  if (inbox) showLogin(); // several requests may fail at once: switch only once
});

try {
  const { user } = await api.me();
  showInbox(user);
} catch {
  showLogin();
}
