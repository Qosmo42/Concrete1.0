// Site-wide notifications — one shared system any feature can use.
//
// HOW ANOTHER FEATURE USES IT (client side):
//   import { sendNotification } from './notifications.js?v=1';
//   await sendNotification({
//     kind: 'wish',            // a short slug naming your feature
//     from: user,              // 'Alex' or 'Chloe'
//     to: other,               // 'Alex' or 'Chloe'
//     title: 'Chloe granted your wish ⭐',
//     body: 'Tap to see which wish turned gold.',
//     link: 'wishes.html'     // same-site page to open (optional)
//   });
//
// The bell below shows the notifications to the recipient: it mounts
// itself into an element with id="notificationBell" when one exists,
// otherwise into the page's .top-bar, otherwise as a floating bell
// below the profile picture. Load this module on any page that should
// show the bell — the hub loads it, and any feature script can import
// sendNotification from it.
//
// Pure helpers are exported so tests can check them without a DOM.

export function unreadCount(items, user) {
  if (!Array.isArray(items)) return 0;
  return items.filter(item => item && item.to === user && !item.read).length;
}

// Newest first. Returns a new array, never mutates.
export function sortNotifications(items) {
  const list = Array.isArray(items) ? [...items] : [];
  return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

// Unread notifications in `next` that were not in `previous` (by id).
// Used to toast only about arrivals, never about old unread items.
export function newNotifications(previous, next) {
  const seen = new Set((Array.isArray(previous) ? previous : []).map(item => item && item.id));
  return (Array.isArray(next) ? next : []).filter(item => item && !item.read && !seen.has(item.id));
}

const KIND_ICONS = {
  hug: '🤗',
  wish: '⭐',
  event: '📅',
  message: '💌',
  general: '🔔'
};

export function kindIcon(kind) {
  return KIND_ICONS[kind] || '🔔';
}

// What the bell and the toast show for one notification.
export function notificationSummary(item) {
  if (!item || typeof item !== 'object') return { icon: '🔔', title: '', body: '' };
  return {
    icon: kindIcon(item.kind),
    title: String(item.title || ''),
    body: String(item.body || '')
  };
}

// Friendly "how long ago": just now, minutes, hours, yesterday, days.
export function friendlyAgo(iso, now = new Date()) {
  const time = Date.parse(iso || '');
  if (Number.isNaN(time)) return '';
  const seconds = Math.max(0, Math.floor((now.getTime() - time) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes === 1 ? 'a minute ago' : minutes + ' minutes ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : hours + ' hours ago';
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  return days + ' days ago';
}

async function apiJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Notifications request failed (${res.status})`);
  return data;
}

// All notifications for one person, newest first.
export async function fetchNotifications(user) {
  const data = await apiJson(`/api/notifications?user=${encodeURIComponent(user)}`);
  return { items: sortNotifications(Array.isArray(data.items) ? data.items : []), unread: data.unread || 0 };
}

// Send a notification to the other person. Throws when the send fails —
// the calling feature decides what that means (a hug already sent stays
// sent even if its notification is lost).
export async function sendNotification(input) {
  const data = await apiJson('/api/notifications', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'create', ...input })
  });
  return data.item;
}

export async function markNotificationRead(id, user) {
  await apiJson('/api/notifications', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'read', id, user })
  });
}

export async function markAllNotificationsRead(user) {
  const data = await apiJson('/api/notifications', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'read-all', user })
  });
  return data.read || 0;
}

// --- Browser wiring: the bell, the panel, the toast. ---
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initNotifications() {
    let user = 'Unknown';
    try { user = (localStorage.getItem('charlotte-user') || 'Unknown').trim() || 'Unknown'; } catch (e) {}
    if (user === 'Unknown') return;

    const POLL_MS = 60000;
    let items = [];
    let firstLoad = true;
    let wrap = null;
    let badge = null;
    let panel = null;
    let listEl = null;
    let timer = null;

    const STYLE_ID = 'notification-bell-style';
    const CSS = [
      '.notification-bell-wrap{position:relative;display:inline-flex}',
      '.notification-bell-wrap.notification-bell-floating{position:fixed;top:72px;right:16px;z-index:60}',
      '.notification-bell{position:relative;padding:8px 12px;border-radius:999px;background:#fff;border:1px solid #d5e3ec;color:#123a58;font:inherit;font-weight:700;font-size:1rem;cursor:pointer;box-shadow:0 4px 14px rgba(18,58,88,.15)}',
      '.notification-badge{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#c0392b;color:#fff;font-size:.75rem;font-weight:700;line-height:20px;text-align:center;box-sizing:border-box}',
      '.notification-panel{position:absolute;top:calc(100% + 8px);right:0;width:min(320px,calc(100vw - 32px));max-height:60vh;overflow:auto;border-radius:16px;background:#fff;border:1px solid #d5e3ec;box-shadow:0 12px 32px rgba(18,58,88,.2);color:#123a58;text-align:left;z-index:70}',
      '.notification-bell-wrap:not(.notification-bell-floating) .notification-panel{left:0;right:auto}',
      '.notification-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid #e6eef3}',
      '.notification-panel-head h2{margin:0;font-size:1rem}',
      '.notification-mark-all{padding:6px 10px;border-radius:999px;background:#edf4f8;color:#123a58;border:0;font:inherit;font-weight:700;font-size:.8rem;cursor:pointer}',
      '.notification-item{display:block;width:100%;padding:12px 14px;border:0;border-bottom:1px solid #eef4f8;background:#fff;color:#123a58;font:inherit;text-align:left;cursor:pointer}',
      '.notification-item:last-child{border-bottom:0}',
      '.notification-item.unread{background:#fdf6e3}',
      '.notification-item-title{font-weight:700;line-height:1.4}',
      '.notification-item-body{color:#5c7c93;font-size:.9rem;line-height:1.4;margin-top:2px}',
      '.notification-item-time{color:#8a9aa8;font-size:.8rem;margin-top:4px}',
      '.notification-empty{padding:18px 14px;color:#5c7c93;line-height:1.5}',
      '.notification-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:80;width:min(420px,calc(100vw - 32px));padding:12px 14px;border-radius:14px;background:#123a58;color:#fff;box-shadow:0 10px 28px rgba(18,58,88,.35);font-weight:700;line-height:1.4}',
      '.notification-toast a{color:#ffe9a8}'
    ].join('\n');

    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    function mountBell() {
      const host = document.getElementById('notificationBell');
      wrap = document.createElement('span');
      wrap.className = 'notification-bell-wrap';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'notification-bell';
      button.setAttribute('aria-label', 'Notifications');
      button.textContent = '🔔';
      badge = document.createElement('span');
      badge.className = 'notification-badge';
      badge.hidden = true;
      button.appendChild(badge);
      panel = document.createElement('span');
      panel.className = 'notification-panel';
      panel.hidden = true;
      const head = document.createElement('span');
      head.className = 'notification-panel-head';
      const title = document.createElement('h2');
      title.textContent = 'Notifications';
      const markAll = document.createElement('button');
      markAll.type = 'button';
      markAll.className = 'notification-mark-all';
      markAll.textContent = 'Mark all read';
      markAll.addEventListener('click', async event => {
        event.stopPropagation();
        try { await markAllNotificationsRead(user); } catch (e) {}
        await refresh(false);
      });
      head.appendChild(title);
      head.appendChild(markAll);
      panel.appendChild(head);
      listEl = document.createElement('span');
      panel.appendChild(listEl);
      wrap.appendChild(button);
      wrap.appendChild(panel);
      button.addEventListener('click', event => {
        event.stopPropagation();
        panel.hidden = !panel.hidden;
        if (!panel.hidden) renderPanel();
      });
      document.addEventListener('click', event => {
        if (panel && !panel.hidden && !wrap.contains(event.target)) panel.hidden = true;
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && panel) panel.hidden = true;
      });
      if (host) {
        host.replaceChildren(wrap);
      } else {
        const topBar = document.querySelector('.top-bar');
        if (topBar) {
          topBar.appendChild(wrap);
        } else {
          wrap.classList.add('notification-bell-floating');
          document.body.appendChild(wrap);
        }
      }
    }

    function renderPanel() {
      if (!listEl) return;
      listEl.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('span');
        empty.className = 'notification-empty';
        empty.textContent = 'No notifications yet — hugs, wishes and more will land here. 🔔';
        listEl.appendChild(empty);
        return;
      }
      for (const item of items) {
        const summary = notificationSummary(item);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `notification-item${item.read ? '' : ' unread'}`;
        const titleEl = document.createElement('span');
        titleEl.className = 'notification-item-title';
        titleEl.textContent = `${summary.icon} ${summary.title}`;
        button.appendChild(titleEl);
        if (summary.body) {
          const bodyEl = document.createElement('span');
          bodyEl.className = 'notification-item-body';
          bodyEl.textContent = summary.body;
          button.appendChild(bodyEl);
        }
        const timeEl = document.createElement('span');
        timeEl.className = 'notification-item-time';
        timeEl.textContent = friendlyAgo(item.createdAt);
        button.appendChild(timeEl);
        button.addEventListener('click', async () => {
          if (!item.read) {
            try { await markNotificationRead(item.id, user); } catch (e) {}
            item.read = true;
            renderBadge();
            renderPanel();
          }
          if (panel) panel.hidden = true;
          if (item.link) location.href = item.link;
        });
        listEl.appendChild(button);
      }
    }

    function renderBadge() {
      if (!badge) return;
      const unread = unreadCount(items, user);
      badge.hidden = unread === 0;
      badge.textContent = String(unread > 99 ? '99+' : unread);
    }

    function toast(item) {
      const summary = notificationSummary(item);
      const toastEl = document.createElement('div');
      toastEl.className = 'notification-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.textContent = `${summary.icon} ${summary.title} `;
      if (item.link) {
        const view = document.createElement('a');
        view.href = item.link;
        view.textContent = 'View';
        view.addEventListener('click', async () => {
          if (!item.read) {
            try { await markNotificationRead(item.id, user); } catch (e) {}
          }
        });
        toastEl.appendChild(view);
      }
      document.body.appendChild(toastEl);
      setTimeout(() => toastEl.remove(), 8000);
      toastEl.addEventListener('click', () => toastEl.remove());
    }

    async function refresh(showToasts) {
      let next;
      try {
        next = await fetchNotifications(user);
      } catch (e) {
        // Previews have no GitHub token, so notifications cannot load
        // there: hide the bell instead of showing an error.
        if (wrap) wrap.style.display = 'none';
        return;
      }
      if (wrap) wrap.style.display = '';
      const arrivals = showToasts && !firstLoad ? newNotifications(items, next.items) : [];
      items = next.items;
      firstLoad = false;
      renderBadge();
      if (panel && !panel.hidden) renderPanel();
      for (const item of arrivals.slice(0, 3)) toast(item);
    }

    ensureStyle();
    mountBell();
    refresh(false);
    timer = setInterval(() => refresh(true), POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh(true);
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => { if (timer) clearInterval(timer); });
    }
  })();
}
