// The workspace after login: conversation list (left) and the open chat (right).
import { api } from './api.js';
import { h, customerName, initials, shortTime, debounce, toast } from './dom.js';
import { createChatView } from './chat.js';

const PAGE_SIZE = 30;
const MAX_REFRESH_SIZE = 100;
const STATUS_TABS = { OPEN: 'Open', PENDING: 'Pending', RESOLVED: 'Resolved', ALL: 'All' };
const ASSIGNED_FILTERS = { any: 'Everyone', me: 'Mine', unassigned: 'Unassigned' };
const BASE_TITLE = document.title;

export function mountInbox(root, user, { onLoggedOut }) {
  // ── State ──
  const filters = { status: 'OPEN', assigned: 'any', q: '' };
  let items = [];
  let nextCursor = null;
  let selectedId = idFromHash();
  let loadToken = 0;

  // ── Elements ──
  const list = h('nav', { class: 'conv-list', 'aria-label': 'Conversations' });
  const moreButton = h('button', { class: 'link-button load-more', onclick: () => load({ append: true }) }, 'Load more');
  const statusTabs = h('div', { class: 'tabs', role: 'tablist' });
  const assignedSelect = h(
    'select',
    { 'aria-label': 'Assigned to', onchange: (e) => setFilter('assigned', e.target.value) },
    Object.entries(ASSIGNED_FILTERS).map(([value, label]) => h('option', { value }, label))
  );
  const search = h('input', {
    type: 'search',
    placeholder: 'Search name, @username, phone',
    'aria-label': 'Search conversations',
    oninput: debounce((e) => setFilter('q', e.target.value.trim()), 300),
  });

  const sidebar = h(
    'aside',
    { class: 'sidebar' },
    h(
      'header',
      { class: 'sidebar-header' },
      h('div', {}, h('strong', {}, 'Support Inbox'), h('p', { class: 'muted' }, `${user.name} · ${user.role.toLowerCase()}`)),
      h('button', { class: 'link-button', onclick: logout }, 'Log out')
    ),
    h('div', { class: 'filters' }, statusTabs, h('div', { class: 'filter-row' }, search, assignedSelect)),
    list,
    moreButton
  );

  const chat = createChatView({
    onBack: () => select(null),
    onConversationChanged: replaceItem,
  });

  const workspace = h('div', { class: 'workspace' }, sidebar, chat.el);
  root.replaceChildren(workspace);

  // ── Filters ──

  function renderTabs() {
    statusTabs.replaceChildren(
      ...Object.entries(STATUS_TABS).map(([value, label]) =>
        h('button', {
          class: `tab${filters.status === value ? ' active' : ''}`,
          role: 'tab',
          'aria-selected': String(filters.status === value),
          onclick: () => setFilter('status', value),
        }, label)
      )
    );
  }

  function setFilter(key, value) {
    if (filters[key] === value) return;
    filters[key] = value;
    items = [];
    renderTabs();
    load();
  }

  // ── Loading ──

  /** append: next page. Otherwise reloads from the top, keeping as many rows as are shown. */
  async function load({ append = false } = {}) {
    const token = ++loadToken;
    const limit = append ? PAGE_SIZE : Math.min(MAX_REFRESH_SIZE, Math.max(PAGE_SIZE, items.length));
    try {
      const page = await api.listConversations({
        ...filters,
        limit,
        cursor: append ? nextCursor : undefined,
      });
      if (token !== loadToken) return; // a newer load started meanwhile
      items = append ? [...items, ...page.items] : page.items;
      nextCursor = page.nextCursor;
      renderList();
    } catch (err) {
      if (token === loadToken) toast(`Could not load conversations: ${err.message}`, 'error');
    }
  }

  const refreshSoon = debounce(() => load(), 300);

  // ── List ──

  function renderList() {
    list.replaceChildren(...items.map(itemNode));
    if (!items.length) list.append(h('p', { class: 'muted center' }, 'No conversations here.'));
    moreButton.hidden = !nextCursor;

    const unread = items.reduce((sum, c) => sum + c.unreadCount, 0);
    document.title = unread ? `(${unread}) ${BASE_TITLE}` : BASE_TITLE;
  }

  function itemNode(c) {
    const name = customerName(c.customer);
    const meta = [
      c.assignedTo ? `→ ${c.assignedTo.name}` : 'Unassigned',
      c.botEnabled ? null : 'AI off',
      c.customer.hasBlockedBot ? 'blocked' : null,
      filters.status === 'ALL' ? c.status.toLowerCase() : null,
    ].filter(Boolean).join(' · ');

    return h(
      'button',
      {
        class: `conv-item${c.id === selectedId ? ' active' : ''}${c.unreadCount ? ' unread' : ''}`,
        onclick: () => select(c.id),
      },
      h('span', { class: 'avatar' }, initials(name)),
      h(
        'span',
        { class: 'conv-body' },
        h('span', { class: 'conv-row' }, h('span', { class: 'conv-name' }, name), h('time', { class: 'conv-time' }, shortTime(c.lastMessageAt))),
        h(
          'span',
          { class: 'conv-row' },
          h('span', { class: 'conv-preview' }, c.lastMessagePreview ?? ''),
          c.unreadCount ? h('span', { class: 'badge' }, c.unreadCount) : null
        ),
        h('span', { class: 'conv-meta' }, meta)
      )
    );
  }

  /** Updates one row in place after a change made in the chat pane. */
  function replaceItem(conversation) {
    const index = items.findIndex((c) => c.id === conversation.id);
    if (index === -1) return;
    items[index] = conversation;
    renderList();
  }

  // ── Selection (kept in the URL hash, so a reload reopens the same chat) ──

  function idFromHash() {
    return location.hash.match(/^#\/c\/([0-9a-f-]{36})$/)?.[1] ?? null;
  }

  function select(id) {
    selectedId = id;
    history.replaceState(null, '', id ? `#/c/${id}` : location.pathname);
    workspace.classList.toggle('show-chat', Boolean(id));
    renderList();
    if (id) chat.open(id);
    else chat.close();
  }

  // ── Live updates (Server-Sent Events) ──

  const events = new EventSource('/api/events');
  let connectedBefore = false;

  events.onopen = () => {
    // After a reconnect, catch up on anything missed while disconnected.
    if (connectedBefore) {
      refreshSoon();
      if (selectedId) chat.handleEvent({ type: 'message', conversationId: selectedId });
    }
    connectedBefore = true;
  };

  events.onmessage = (message) => {
    const event = JSON.parse(message.data);
    refreshSoon();
    if (event.conversationId === selectedId) chat.handleEvent(event);
  };

  events.onerror = () => {
    // The browser retries by itself; a closed stream usually means the session ended.
    if (events.readyState === EventSource.CLOSED) api.me().catch(() => onLoggedOut());
  };

  // ── Logout / teardown ──

  async function logout() {
    try {
      await api.logout();
    } finally {
      onLoggedOut();
    }
  }

  function destroy() {
    events.close();
    chat.destroy();
    document.title = BASE_TITLE;
  }

  // ── Start ──
  renderTabs();
  load();
  if (selectedId) select(selectedId);

  return { destroy };
}
