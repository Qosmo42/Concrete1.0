import test from 'node:test';
import assert from 'node:assert/strict';
import {
  unreadCount,
  sortNotifications,
  newNotifications,
  kindIcon,
  notificationSummary,
  friendlyAgo,
  fetchNotifications,
  sendNotification,
  markNotificationRead,
  markAllNotificationsRead
} from '../assets/js/notifications.js';

// The client module talks to /api/notifications; here fetch is stubbed.
function stubFetch(handler) {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  return {
    calls,
    restore: () => { globalThis.fetch = realFetch; }
  };
}

const hugItem = (id, createdAt, read = false) => ({
  id,
  kind: 'hug',
  from: 'Alex',
  to: 'Chloe',
  title: 'Alex sent you a hug 🤗',
  body: 'Tap to open hugs and hug them back.',
  link: 'hugs.html',
  createdAt,
  read,
  readAt: read ? '2026-12-15T05:00:00.000Z' : null
});

test('unreadCount counts only unread items for that person', () => {
  const items = [
    hugItem('a', '2026-12-15T01:00:00.000Z', false),
    hugItem('b', '2026-12-15T02:00:00.000Z', true),
    { ...hugItem('c', '2026-12-15T03:00:00.000Z', false), to: 'Alex' }
  ];
  assert.equal(unreadCount(items, 'Chloe'), 1);
  assert.equal(unreadCount(items, 'Alex'), 1);
  assert.equal(unreadCount([], 'Chloe'), 0);
  assert.equal(unreadCount(null, 'Chloe'), 0);
});

test('sortNotifications is newest first and never mutates', () => {
  const list = [
    hugItem('a', '2026-12-15T01:00:00.000Z'),
    hugItem('b', '2026-12-15T03:00:00.000Z'),
    hugItem('c', '2026-12-15T02:00:00.000Z')
  ];
  assert.deepEqual(sortNotifications(list).map(item => item.id), ['b', 'c', 'a']);
  assert.deepEqual(list.map(item => item.id), ['a', 'b', 'c']);
});

test('newNotifications finds only unread arrivals', () => {
  const before = [hugItem('a', '2026-12-15T01:00:00.000Z')];
  const after = [
    hugItem('a', '2026-12-15T01:00:00.000Z'),
    hugItem('b', '2026-12-15T02:00:00.000Z'),
    hugItem('c', '2026-12-15T03:00:00.000Z', true)
  ];
  assert.deepEqual(newNotifications(before, after).map(item => item.id), ['b']);
  assert.deepEqual(newNotifications([], after).map(item => item.id), ['a', 'b']);
  assert.deepEqual(newNotifications(after, after), []);
});

test('kindIcon and notificationSummary describe any kind', () => {
  assert.equal(kindIcon('hug'), '🤗');
  assert.equal(kindIcon('wish'), '⭐');
  assert.equal(kindIcon('something-new'), '🔔');
  const summary = notificationSummary(hugItem('a', '2026-12-15T01:00:00.000Z'));
  assert.equal(summary.icon, '🤗');
  assert.equal(summary.title, 'Alex sent you a hug 🤗');
  assert.equal(summary.body, 'Tap to open hugs and hug them back.');
  assert.deepEqual(notificationSummary(null), { icon: '🔔', title: '', body: '' });
});

test('friendlyAgo reads like a person would say it', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  assert.equal(friendlyAgo('2026-12-15T11:59:30.000Z', now), 'just now');
  assert.equal(friendlyAgo('2026-12-15T11:58:00.000Z', now), '2 minutes ago');
  assert.equal(friendlyAgo('2026-12-15T11:00:00.000Z', now), 'an hour ago');
  assert.equal(friendlyAgo('2026-12-14T12:00:00.000Z', now), 'yesterday');
  assert.equal(friendlyAgo('2026-12-12T12:00:00.000Z', now), '3 days ago');
  assert.equal(friendlyAgo('not a date', now), '');
});

test('fetchNotifications returns sorted items and the unread count', async () => {
  const stub = stubFetch(async url => {
    assert.match(url, /\/api\/notifications\?user=Chloe/);
    return new Response(JSON.stringify({
      items: [
        hugItem('a', '2026-12-15T01:00:00.000Z'),
        hugItem('b', '2026-12-15T03:00:00.000Z')
      ],
      unread: 2
    }), { status: 200 });
  });
  try {
    const data = await fetchNotifications('Chloe');
    assert.deepEqual(data.items.map(item => item.id), ['b', 'a']);
    assert.equal(data.unread, 2);
  } finally {
    stub.restore();
  }
});

test('fetchNotifications throws a clear error when the API fails', async () => {
  const stub = stubFetch(async () => new Response(JSON.stringify({ error: 'Missing GitHub configuration' }), { status: 500 }));
  try {
    await assert.rejects(fetchNotifications('Alex'), /Missing GitHub/);
  } finally {
    stub.restore();
  }
});

test('sendNotification posts a create and returns the item', async () => {
  const stub = stubFetch(async (url, options) => {
    assert.equal(url, '/api/notifications');
    const body = JSON.parse(options.body);
    assert.equal(body.action, 'create');
    assert.equal(body.kind, 'hug');
    assert.equal(body.to, 'Chloe');
    return new Response(JSON.stringify({ ok: true, item: { ...body, id: 'n1' } }), { status: 200 });
  });
  try {
    const item = await sendNotification({
      kind: 'hug', from: 'Alex', to: 'Chloe',
      title: 'Alex sent you a hug 🤗', body: 'Tap to open hugs.', link: 'hugs.html'
    });
    assert.equal(item.id, 'n1');
    assert.equal(stub.calls.length, 1);
  } finally {
    stub.restore();
  }
});

test('sendNotification throws when the send fails', async () => {
  const stub = stubFetch(async () => new Response(JSON.stringify({ error: 'A notification needs a kind' }), { status: 400 }));
  try {
    await assert.rejects(
      sendNotification({ kind: '', from: 'Alex', to: 'Chloe', title: '' }),
      /A notification needs a kind/
    );
  } finally {
    stub.restore();
  }
});

test('mark read and mark all read post the right actions', async () => {
  const stub = stubFetch(async (url, options) => {
    return new Response(JSON.stringify({ ok: true, read: 2 }), { status: 200 });
  });
  try {
    await markNotificationRead('n1', 'Chloe');
    await markAllNotificationsRead('Chloe');
    assert.equal(stub.calls.length, 2);
    assert.equal(JSON.parse(stub.calls[0].options.body).action, 'read');
    assert.equal(JSON.parse(stub.calls[0].options.body).id, 'n1');
    assert.equal(JSON.parse(stub.calls[1].options.body).action, 'read-all');
  } finally {
    stub.restore();
  }
});
