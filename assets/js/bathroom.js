// Bathroom check-ins: who is away, today's counts, the leaderboard
// and the break history, kept live over the question-room socket.
(function () {
  // Who is signed in, the two people tracked, and the loaded data.
  // The test login gets its own card too, so dev can check in and
  // out like anyone else — Alex and Chloe only ever see each other.
  const user = localStorage.getItem('charlotte-user') || '';
  const names = user === 'dev' ? ['Chloe', 'Alex', 'dev'] : ['Chloe', 'Alex'];
  const data = { status: {}, events: [], stats: { allTime: {}, daily: {}, baselineLimited: true } };
  // Which history break is showing its fix-the-times form, if any.
  let editingKey = null;
  const photos = {};
  const statusEl = document.getElementById('bathroomStatus');
  const escape = value => {
    const node = document.createElement('span');
    node.textContent = value || '';
    return node.innerHTML;
  };
  const fallbackPhoto = name =>
    `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=e8f6ff&color=2873a6&size=128`;

  // Profile photos, cached per person, with an initials fallback.
  async function loadPhotos() {
    await Promise.all(names.map(async name => {
      const key = `charlotte-avatar-${name}`;
      photos[name] = localStorage.getItem(key) || fallbackPhoto(name);
      try {
        const response = await fetch('/api/profile?user=' + encodeURIComponent(name));
        const json = await response.json();
        if (json.url) { photos[name] = json.url; localStorage.setItem(key, json.url); }
      } catch { /* Keep the cached or initials avatar. */ }
    }));
  }

  // Perth dates and times.
  function dateKey(value) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Australia/Perth', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date(value));
    const get = type => parts.find(part => part.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  }
  function formatDate(value, options = {}) {
    const date = new Date(value);
    // 12-hour with AM/PM — never the device's 24-hour setting.
    return Number.isNaN(date.getTime()) ? '' : formatDateTime12h(date, { timeZone: 'Australia/Perth', ...options });
  }
  function dayLabel(key) {
    if (key === dateKey(new Date())) return 'Today';
    const yesterday = new Date(Date.now() - 86400000);
    if (key === dateKey(yesterday)) return 'Yesterday';
    return new Date(`${key}T12:00:00+08:00`).toLocaleDateString([], {
      timeZone: 'Australia/Perth', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  // Pair each start/return event into breaks, newest first. A start
  // with no return after it is flagged returnMissing.
  function buildBreaks() {
    const perUser = Object.fromEntries(names.map(name => [name, []]));
    for (const name of names) {
      let open = null;
      const seen = new Set();
      const events = data.events
        .filter(item => item.user === name)
        .slice()
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
        .filter(event => {
          if (!event.addedLater) return true;
          const signature = `${event.action}:${Math.floor(Date.parse(event.at) / 60000)}`;
          if (seen.has(signature)) return false;
          seen.add(signature);
          return true;
        });
      for (const event of events) {
        if (event.action === 'start') {
          if (open) open.returnMissing = true;
          open = { user: name, start: event, end: null, returnMissing: false };
          perUser[name].push(open);
        } else if (event.action === 'return') {
          if (open) { open.end = event; open = null; }
          else perUser[name].push({ user: name, start: null, end: event, returnMissing: false });
        }
      }
      if (open) open.returnMissing = true;
    }
    return names
      .flatMap(name => perUser[name])
      .sort((a, b) =>
        Date.parse(b.start?.at || b.end?.at || 0) - Date.parse(a.start?.at || a.end?.at || 0));
  }

  // The two person cards: away/back state and your own toggle button.
  function renderPeople() {
    const breaks = buildBreaks();
    document.getElementById('bathroomPeople').innerHTML = names.map(name => {
      const current = data.status[name] || { active: false };
      const active = Boolean(current.active);
      const openBreak = breaks.find(item => item.user === name && item.start && !item.end && item.returnMissing);
      const detail = active
        ? `Away since ${formatDate(current.startedAt, { dateStyle: 'medium', timeStyle: 'short' })}.`
        : openBreak
          ? `We haven’t recorded when ${name} got back from the ${formatDate(openBreak.start.at, { dateStyle: 'medium', timeStyle: 'short' })} break.`
          : current.returnedAt
            ? `Back since ${formatDate(current.returnedAt, { dateStyle: 'medium', timeStyle: 'short' })}.`
            : 'Here with us. No break in progress.';
      const controls = name !== user ? `<span class="meta">${escape(name)} updates this check-in</span>` : active
        ? `<button class="button" type="button" data-action="return">I’m back</button>`
        : `<div class="bathroom-actions">${openBreak ? '<button class="button secondary" type="button" data-action="return">I’m back now</button>' : ''}<button class="button" type="button" data-action="start">I’m going now</button></div>`;
      return `<article class="person"><img src="${escape(photos[name] || fallbackPhoto(name))}" alt="${escape(name)}’s profile photo"><h2>${escape(name)}</h2><p>${escape(detail)}</p>${controls}</article>`;
    }).join('');
  }

  // Leaderboard for the selected period (day / month / year / all).
  function renderLeaderboard() {
    const period =
      document.querySelector('[data-leaderboard-period][aria-pressed="true"]')?.dataset.leaderboardPeriod || 'month';
    const now = new Date();
    const today = dateKey(now);
    const month = today.slice(0, 7);
    const year = today.slice(0, 4);
    const counts = { Chloe: 0, Alex: 0 };
    if (period === 'all') {
      for (const name of names) counts[name] = Number(data.stats.allTime?.[name]) || 0;
    } else {
      for (const [day, users] of Object.entries(data.stats.daily || {})) {
        const include =
          (period === 'day' && day === today) ||
          (period === 'month' && day.startsWith(month)) ||
          (period === 'year' && day.startsWith(year));
        if (include) for (const name of names) counts[name] += Number(users?.[name]) || 0;
      }
    }
    const ranking = names
      .map(name => ({ name, count: counts[name] }))
      .sort((a, b) => b.count - a.count || names.indexOf(a.name) - names.indexOf(b.name));
    const max = Math.max(...Object.values(counts));
    const tied = counts.Chloe === counts.Alex;
    document.getElementById('bathroomLeaderboard').innerHTML = ranking.map(({ name, count }, index) => {
      const pct = max ? Math.round(count / max * 100) : 0;
      const rank = tied ? '↔' : String(index + 1);
      return `<div class="leader-row${!tied && index === 0 && count > 0 ? ' is-leading' : ''}"><span class="leader-rank" aria-label="${tied ? 'Tied' : `Place ${index + 1}`}" title="${tied ? 'Tied' : `Place ${index + 1}`}">${rank}</span><img src="${escape(photos[name] || fallbackPhoto(name))}" alt=""><div class="leader-content"><div class="leader-label"><strong>${escape(name)}</strong><span>${count} ${count === 1 ? 'break' : 'breaks'}</span></div><div class="leader-track"><span style="width:${pct}%"></span></div></div></div>`;
    }).join('');
    const label = { day: 'Today', month: 'This month', year: 'This year', all: 'All time' }[period];
    const leadName = ranking[0].name;
    const leadBy = Math.abs(counts.Chloe - counts.Alex);
    document.getElementById('leaderboardCaption').textContent = tied
      ? `We’re tied${max ? '' : ' so far'} · ${label}`
      : `${leadName} is ahead by ${leadBy} ${leadBy === 1 ? 'break' : 'breaks'} · ${label}`;
    document.getElementById('leaderboardNote').hidden = period !== 'all' || !data.stats.baselineLimited;
  }

  // Break history grouped by Perth day, with the fix-the-times form
  // swapped in for whichever break is being edited.
  function renderHistory() {
    const target = document.getElementById('bathroomEvents');
    const breaks = buildBreaks();
    if (!breaks.length) {
      target.innerHTML = '<div class="empty">Our check-in log is ready whenever we need it.</div>';
      return;
    }
    const groups = new Map();
    breaks.forEach(item => {
      const stamp = item.start?.at || item.end?.at;
      const key = dateKey(stamp);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    target.innerHTML = [...groups.entries()].map(([day, items]) =>
      `<section class="day-group"><h3>${escape(dayLabel(day))}<span>${items.length} ${items.length === 1 ? 'break' : 'breaks'}</span></h3>${items.map(item => {
      const name = item.user;
      const starting = item.start ? formatDate(item.start.at, { timeStyle: 'short' }) : '';
      const ending = item.end ? formatDate(item.end.at, { timeStyle: 'short' }) : '';
      const summary = item.start ? `Stepped away at ${starting}` : `Return at ${ending} · start wasn’t logged`;
      const result = item.end
        ? `Back at ${ending}`
        : (data.status[name]?.active &&
            item.start?.id === data.events.find(event => event.user === name && event.action === 'start')?.id)
          ? 'Break in progress'
          : item.returnMissing ? 'Return not recorded' : '';
      const later = item.start?.addedLater || item.end?.addedLater;
      const key = `${item.start?.id || ''}:${item.end?.id || ''}`;
      if (editingKey === key) {
        return `<article class="event"><img src="${escape(photos[name] || fallbackPhoto(name))}" alt=""><div class="event-copy"><form class="edit-break-form" data-start-id="${escape(item.start?.id || '')}" data-end-id="${escape(item.end?.id || '')}"><p><strong>${escape(name)}</strong> · fix the times</p><label>Stepped away<input type="datetime-local" name="startAt" value="${item.start ? localDateTimeValue(new Date(item.start.at)) : ''}" ${item.start ? '' : 'disabled'}></label>${item.start ? '' : '<span>Start wasn’t logged for this break.</span>'}<label>Got back<input type="datetime-local" name="returnAt" value="${item.end ? localDateTimeValue(new Date(item.end.at)) : ''}" ${item.end ? '' : 'disabled'}></label>${item.end ? '' : '<span>No return recorded yet — tap “I’m back now” above to record it.</span>'}<div class="bathroom-actions"><button class="button" type="submit">Save times</button><button class="button secondary" type="button" data-action="cancel-edit">Cancel</button></div><p class="later-status" role="status"></p></form></div></article>`;
      }
      const canEdit = item.user === user && (item.start || item.end);
      return `<article class="event"><img src="${escape(photos[name] || fallbackPhoto(name))}" alt=""><div class="event-copy"><p><strong>${escape(name)}</strong> · ${escape(summary)}</p><span>${escape(result)}${later ? ' · added later' : ''}</span>${canEdit ? `<button class="button secondary" type="button" data-action="edit-break" data-edit-key="${escape(key)}">Edit times</button>` : ''}</div></article>`;
    }).join('')}</section>`).join('');
  }

  function render() {
    renderPeople();
    renderLeaderboard();
    renderHistory();
  }

  // Load the current check-ins from the question room.
  async function load() {
    const response = await fetch('/api/question-room?view=bathroom', { cache: 'no-store' });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error || 'Could not load our check-ins');
    data.status = json.status || {};
    data.events = json.events || [];
    data.stats = json.stats || data.stats;
    render();
  }

  // Save a check-in (start = stepping away, return = back). Used by both the
  // page buttons and the ?toggle= link the Mac widget taps.
  async function saveCheckIn(active, button) {
    const at = new Date().toISOString();
    const previousStatus = JSON.parse(JSON.stringify(data.status[user] || { active: false }));
    const previousEvents = data.events.slice();
    const previousStats = JSON.parse(JSON.stringify(data.stats || {}));
    const stateChanged = Boolean(previousStatus.active) !== active;
    // Optimistic update for the common case (start/return toggle) so it feels instant.
    if (stateChanged) {
      data.status[user] = active ? { active: true, startedAt: at } : { active: false, startedAt: null, returnedAt: at };
      data.events = [{ id: 'pending', user, action: active ? 'start' : 'return', at }, ...data.events];
      render();
      statusEl.textContent = active ? 'Our bathroom check-in is saved.' : 'We’re back together. Return recorded.';
    }
    try {
      const response = await fetch('/api/question-room', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'bathroom', user, active })
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Could not save our check-in');
      // Reconcile with server (supports both old full-bathroom and new lightweight responses).
      if (json.bathroom) {
        data.status = json.bathroom.status || data.status;
        data.stats = json.bathroom.stats || data.stats;
        if (Array.isArray(json.bathroom.events)) {
          for (const ev of json.bathroom.events) {
            if (ev && ev.id && !data.events.some(x => x.id === ev.id)) data.events = [ev, ...data.events];
          }
        }
      }
      if (json.event) {
        const ev = json.event;
        if (ev && ev.id && !data.events.some(e => e.id === ev.id)) {
          data.events = data.events.filter(e => e.id !== 'pending');
          data.events = [ev, ...data.events];
        }
      }
      if (Array.isArray(json.events)) {
        for (const ev of json.events) {
          if (ev && ev.id && !data.events.some(x => x.id === ev.id)) data.events = [ev, ...data.events];
        }
      }
      data.events = data.events.filter(e => e.id !== 'pending');
      render();
      if (!stateChanged)
        statusEl.textContent = active ? 'Our bathroom check-in is saved.' : 'We’re back together. Return recorded.';
    } catch (error) {
      if (stateChanged) {
        data.status[user] = previousStatus;
        data.events = previousEvents;
        data.stats = previousStats;
        render();
      }
      statusEl.textContent = error.message;
      if (button) button.disabled = false;
    }
  }

  // Mac widget tap: ?toggle=Chloe or ?toggle=Alex flips that person's
  // check-in (away, then back again). Only the logged-in user can toggle
  // their own check-in, so a tap can never flip the other person's.
  async function toggleFromLink() {
    const name = new URLSearchParams(location.search).get('toggle');
    if (!names.includes(name)) return;
    // Strip the param first so refreshing the page can't toggle twice.
    const url = new URL(location.href);
    url.searchParams.delete('toggle');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (name !== user) {
      statusEl.textContent = `Only ${name} can update their own check-in.`;
      return;
    }
    const active = !(data.status[name] && data.status[name].active);
    await saveCheckIn(active, null);
  }

  // Page clicks: leaderboard period, edit/cancel, and the toggle buttons.
  document.addEventListener('click', async event => {
    const periodButton = event.target.closest('[data-leaderboard-period]');
    if (periodButton) {
      document.querySelectorAll('[data-leaderboard-period]').forEach(button =>
        button.setAttribute('aria-pressed', String(button === periodButton)));
      renderLeaderboard();
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    if (button.dataset.action === 'edit-break') {
      editingKey = button.dataset.editKey || null;
      render();
      return;
    }
    if (button.dataset.action === 'cancel-edit') {
      editingKey = null;
      render();
      return;
    }
    button.disabled = true;
    await saveCheckIn(button.dataset.action === 'start', button);
  });

  // Fix the times of one break already in our history.
  async function saveBreakEdit(form) {
    const startId = form.dataset.startId || '';
    const endId = form.dataset.endId || '';
    const startInput = form.elements.namedItem('startAt');
    const returnInput = form.elements.namedItem('returnAt');
    const message = form.querySelector('.later-status');
    const startAt = startInput && !startInput.disabled && startInput.value ? new Date(startInput.value) : null;
    const returnAt = returnInput && !returnInput.disabled && returnInput.value ? new Date(returnInput.value) : null;
    const now = Date.now();
    if (startId && (!startAt || Number.isNaN(startAt.getTime()))) {
      message.textContent = 'Choose when we stepped away.';
      return;
    }
    if (endId && (!returnAt || Number.isNaN(returnAt.getTime()))) {
      message.textContent = 'Choose when we got back.';
      return;
    }
    if (startAt && startAt.getTime() > now + 5 * 60 * 1000) {
      message.textContent = 'That time is still in the future.';
      return;
    }
    if (returnAt && returnAt.getTime() > now + 5 * 60 * 1000) {
      message.textContent = 'That time is still in the future.';
      return;
    }
    if (startAt && returnAt && returnAt.getTime() <= startAt.getTime()) {
      message.textContent = 'The return time needs to be after the leaving time.';
      return;
    }
    const saveButton = form.querySelector('button[type="submit"]');
    saveButton.disabled = true;
    message.textContent = 'Saving the new times…';
    try {
      const response = await fetch('/api/question-room', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'bathroom-edit-session', user,
          startEventId: startId, endEventId: endId,
          startAt: startAt?.toISOString() || '',
          returnAt: returnAt?.toISOString() || ''
        })
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Could not save the new times.');
      if (json.bathroom) {
        data.status = json.bathroom.status || data.status;
        data.stats = json.bathroom.stats || data.stats;
      }
      if (Array.isArray(json.events)) {
        for (const ev of json.events) {
          const existing = data.events.find(entry => entry.id === ev.id);
          if (existing) existing.at = ev.at;
          else data.events = [ev, ...data.events];
        }
      }
      editingKey = null;
      render();
      statusEl.textContent = 'Break times updated.';
    } catch (error) {
      message.textContent = error.message;
      saveButton.disabled = false;
    }
  }

  document.addEventListener('submit', event => {
    const form = event.target.closest('.edit-break-form');
    if (!form) return;
    event.preventDefault();
    saveBreakEdit(form);
  });

  // The add-an-earlier-check-in form at the bottom of the page.
  const laterForm = document.getElementById('bathroomLaterForm');
  const laterStatus = document.getElementById('bathroomLaterStatus');
  const startTime = laterForm.elements.namedItem('startAt');
  const returnTime = laterForm.elements.namedItem('returnAt');
  function localDateTimeValue(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  startTime.value = localDateTimeValue(new Date());
  startTime.max = startTime.value;
  returnTime.max = startTime.value;
  laterForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!names.includes(user)) {
      laterStatus.textContent = 'Choose your own profile before saving a check-in.';
      return;
    }
    const leftAt = new Date(startTime.value);
    const returnedAt = returnTime.value ? new Date(returnTime.value) : null;
    if (!startTime.value || Number.isNaN(leftAt.getTime())) {
      laterStatus.textContent = 'Choose when we stepped away.';
      return;
    }
    if (returnedAt && (Number.isNaN(returnedAt.getTime()) || returnedAt.getTime() <= leftAt.getTime())) {
      laterStatus.textContent = 'The return time needs to be after the leaving time.';
      return;
    }
    const button = laterForm.querySelector('button[type="submit"]');
    button.disabled = true;
    laterStatus.textContent = 'Saving our earlier check-in…';
    try {
      const response = await fetch('/api/question-room', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'bathroom-history-session', user,
          startAt: leftAt.toISOString(),
          returnAt: returnedAt?.toISOString() || ''
        })
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Could not save our check-in.');
      if (json.bathroom) {
        data.status = json.bathroom.status || data.status;
        data.stats = json.bathroom.stats || data.stats;
      }
      if (Array.isArray(json.events)) {
        for (const ev of json.events) {
          if (ev && ev.id && !data.events.some(x => x.id === ev.id)) data.events = [ev, ...data.events];
        }
      }
      data.events = data.events.filter(e => e.id !== 'pending');
      render();
      laterStatus.textContent = json.duplicate
        ? 'A check-in at that time is already in our history, so nothing was duplicated.'
        : returnedAt
          ? 'Both times were added to our break history.'
          : 'Leaving time added. We can record the return later.';
    } catch (error) {
      laterStatus.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  // First load, then honour a ?toggle= link if one brought us here.
  Promise.all([loadPhotos(), load()])
    .then(() => { render(); return toggleFromLink(); })
    .catch(error => { statusEl.textContent = error.message; });

  // Live updates over the question-room WebSocket, with reconnect.
  let socket = null, pingTimer = null, reconnectTimer = null;
  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${protocol}//${location.host}/api/question-room?user=${encodeURIComponent(user)}&sessionDate=2000-01-01`);
    socket.onmessage = event => {
      let message; try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === 'bathroom') {
        if (message.status) data.status = message.status;
        if (message.stats) data.stats = message.stats;
        const newEvents = Array.isArray(message.event) ? message.event : (message.event ? [message.event] : []);
        for (const ev of newEvents) {
          if (!ev || !ev.id) continue;
          // An edit keeps the same id with a new time, so update the
          // saved entry instead of ignoring it as a duplicate.
          const existing = data.events.find(entry => entry.id === ev.id);
          if (existing) { existing.at = ev.at; if (ev.addedLater !== undefined) existing.addedLater = ev.addedLater; }
          else data.events = [ev, ...data.events];
        }
        data.events = data.events.filter(e => e.id !== 'pending');
        render();
      }
    };
    socket.onopen = () => {
      clearTimeout(reconnectTimer);
      statusEl.textContent = 'Our check-ins are live.';
      pingTimer = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN)
          socket.send(JSON.stringify({ type: 'ping' }));
      }, 25000);
    };
    socket.onclose = () => {
      clearInterval(pingTimer);
      statusEl.textContent = 'Reconnecting to our live check-ins…';
      reconnectTimer = setTimeout(connect, 2500);
    };
  }
  connect();
})();
