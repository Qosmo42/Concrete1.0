// Send a hug — a little hug button Alex & Chloe share.
// Tap the button and the other person sees a hug waiting for them.
// Pure helpers are exported so tests can check the counting and the
// streak without a DOM.
//
// Sending a hug also sends a site-wide notification to the other
// person (see assets/js/notifications.js) so they see it even when
// they are not on this page.
//
// Hugs are unlimited and always free: they never cost tokens, and
// there is no once-a-day limit. A hug is a hello, not a chore.

import { sendNotification } from './notifications.js?v=1';

export const LOCAL_KEY = 'our-hugs-local';
export const LAST_SEEN_KEY = 'our-hugs-last-seen';
export const MAX_LOG_ENTRIES = 200;

// Today's date in Perth, as YYYY-MM-DD.
export function perthToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

// The Perth date (YYYY-MM-DD) an ISO timestamp falls on.
export function perthDateOf(iso) {
  const time = Date.parse(iso || '');
  if (Number.isNaN(time)) return '';
  return perthToday(new Date(time));
}

export function defaultState() {
  return { totalHugs: 0, log: [] };
}

export function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (Number.isFinite(raw.totalHugs) && raw.totalHugs >= 0) {
    state.totalHugs = Math.floor(raw.totalHugs);
  }
  if (Array.isArray(raw.log)) {
    state.log = raw.log
      .filter(e => e && typeof e.by === 'string' && typeof e.at === 'string')
      .slice(-MAX_LOG_ENTRIES);
  }
  return state;
}

// How many hugs were sent on a Perth date.
export function hugsOnDay(state, day) {
  if (!state || !Array.isArray(state.log)) return 0;
  return state.log.filter(e => perthDateOf(e.at) === day).length;
}

// How many hugs one person sent on a Perth date.
export function hugsFromOnDay(state, person, day) {
  if (!state || !Array.isArray(state.log)) return 0;
  return state.log.filter(e => e.by === person && perthDateOf(e.at) === day).length;
}

// The most recent hug from anyone, or null.
export function lastHug(state) {
  if (!state || !Array.isArray(state.log) || state.log.length === 0) return null;
  return state.log[state.log.length - 1];
}

// The most recent hug from one person, or null.
export function lastHugFrom(state, person) {
  if (!state || !Array.isArray(state.log)) return null;
  for (let i = state.log.length - 1; i >= 0; i--) {
    if (state.log[i].by === person) return state.log[i];
  }
  return null;
}

// Days in a row (Perth dates) with at least one hug, counting back
// from today — or from yesterday if nobody has hugged yet today.
// A gap breaks the streak; missing a day is fine, it just restarts.
export function hugStreak(state, today) {
  if (!state || !Array.isArray(state.log)) return 0;
  const days = new Set(state.log.map(e => perthDateOf(e.at)).filter(Boolean));
  if (days.size === 0) return 0;
  const stepBack = day => {
    const time = Date.parse(day + 'T00:00:00+08:00') - 86400000;
    return perthToday(new Date(time));
  };
  let cursor = today;
  if (!days.has(cursor)) cursor = stepBack(cursor);
  if (!days.has(cursor)) return 0;
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = stepBack(cursor);
  }
  return streak;
}

// Hugs from the other person sent after the viewer last looked
// (ISO timestamp), oldest first. With no last-seen time there is
// nothing to call "waiting" — the latest hug line covers it.
export function waitingHugs(state, user, lastSeenIso) {
  if (!state || !Array.isArray(state.log) || !lastSeenIso) return [];
  const seen = Date.parse(lastSeenIso);
  if (Number.isNaN(seen)) return [];
  const other = user === 'Alex' ? 'Chloe' : 'Alex';
  return state.log.filter(e => e.by === other && Date.parse(e.at) > seen);
}

// Friendly "how long ago" for a hug: just now, minutes, hours,
// yesterday, or a number of days.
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

if (typeof document !== 'undefined') {
  (function () {
    var user = (localStorage.getItem('charlotte-user') || 'Unknown').trim() || 'Unknown';
    var other = user === 'Alex' ? 'Chloe' : user === 'Chloe' ? 'Alex' : 'Unknown';
    var today = perthToday();

    var hugEmojiEl = document.getElementById('hugEmoji');
    var waitingEl = document.getElementById('waitingBanner');
    var lastHugEl = document.getElementById('lastHugLine');
    var hugBtn = document.getElementById('hugBtn');
    var statsEl = document.getElementById('hugStats');
    var statusEl = document.getElementById('hugStatus');
    var noteEl = document.getElementById('previewNote');
    var burstEl = document.getElementById('heartBurst');

    var state = defaultState();
    var demoMode = false;

    function saveLocal() {
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (e) {}
    }

    function loadLocal() {
      try {
        var raw = localStorage.getItem(LOCAL_KEY);
        return raw ? normalizeState(JSON.parse(raw)) : null;
      } catch (e) {
        return null;
      }
    }

    function loadLastSeen() {
      try { return localStorage.getItem(LAST_SEEN_KEY) || ''; } catch (e) { return ''; }
    }

    function saveLastSeen() {
      try { localStorage.setItem(LAST_SEEN_KEY, new Date().toISOString()); } catch (e) {}
    }

    function burst() {
      if (!burstEl || !hugBtn) return;
      var hearts = ['💗', '💖', '🤗', '💕', '💗', '🤗'];
      hearts.forEach(function (heart, i) {
        var span = document.createElement('span');
        span.className = 'burst-heart';
        span.textContent = heart;
        span.style.left = (18 + Math.random() * 64) + '%';
        span.style.animationDelay = (i * 0.07) + 's';
        burstEl.appendChild(span);
        setTimeout(function () { span.remove(); }, 1600);
      });
    }

    function render(waiting) {
      var mineToday = user === 'Unknown' ? 0 : hugsFromOnDay(state, user, today);
      var theirsToday = other === 'Unknown' ? 0 : hugsFromOnDay(state, other, today);
      var streak = hugStreak(state, today);
      var last = lastHug(state);

      if (waiting && waiting.length > 0) {
        var latest = waiting[waiting.length - 1];
        waitingEl.textContent = waiting.length === 1
          ? '💌 ' + other + ' sent you a hug ' + friendlyAgo(latest.at) + ' — tap the button to hug them back!'
          : '💌 ' + other + ' sent you ' + waiting.length + ' hugs since you last looked — the latest was ' + friendlyAgo(latest.at) + '! Tap the button to hug them back!';
        waitingEl.style.display = 'block';
      } else {
        waitingEl.style.display = 'none';
      }

      if (lastHugEl) {
        // The line follows the most recent hug from either of you, so
        // it never still says "no hugs yet" after one has been sent.
        lastHugEl.textContent = !last
          ? 'No hugs yet — send the first one! 🤗'
          : last.by === user
            ? 'You hugged ' + other + ' ' + friendlyAgo(last.at) + ' 🤗'
            : 'Last hug: ' + other + ' hugged you ' + friendlyAgo(last.at) + ' 🤗';
      }
      if (statsEl) {
        var total = state.totalHugs + (state.totalHugs === 1 ? ' hug' : ' hugs') + ' in total';
        var todayLine = ' · ' + hugsOnDay(state, today) + ' today (you ' + mineToday + ' · ' + other + ' ' + theirsToday + ')';
        var streakLine = streak > 0 ? ' · 🔥 ' + streak + '-day hug streak' : '';
        statsEl.textContent = total + todayLine + streakLine;
      }
      if (hugBtn) {
        hugBtn.disabled = user === 'Unknown';
        hugBtn.textContent = user === 'Unknown' ? 'Sign in to send a hug' : '🤗 Send a hug';
      }
      if (hugEmojiEl) hugEmojiEl.textContent = '🤗';
    }

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    }

    async function loadState() {
      var lastSeen = loadLastSeen();
      try {
        var res = await fetch('/api/hugs', { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Hugs API unavailable (' + res.status + ')');
        var data = await res.json();
        if (data.error) throw new Error(data.error);
        state = normalizeState(data);
        demoMode = false;
        if (noteEl) noteEl.style.display = 'none';
      } catch (e) {
        // Previews have no GitHub token, so the shared hugs cannot
        // load there: fall back to per-device hugs so the page still
        // works to try out, and say so plainly.
        demoMode = true;
        state = loadLocal() || defaultState();
        if (noteEl) noteEl.style.display = 'block';
      }
      var waiting = waitingHugs(state, user, lastSeen);
      render(waiting);
      saveLastSeen();
    }

    async function sendHug() {
      if (user === 'Unknown') return;
      hugBtn.disabled = true;
      setStatus('Sending your hug… 🤗');
      burst();
      if (demoMode) {
        state.totalHugs += 1;
        state.log = state.log.concat([{ by: user, at: new Date().toISOString() }]).slice(-MAX_LOG_ENTRIES);
        saveLocal();
        render([]);
        setStatus('Hug sent! ' + other + ' will see it when they open this page. (Saved on this device only — shared hugs live on the live site.)');
        hugBtn.disabled = false;
        return;
      }
      try {
        var res = await fetch('/api/hugs', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'hug', user: user })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Could not send the hug');
        state = normalizeState(data);
        render([]);
        setStatus('Hug sent! ' + other + ' will see it waiting for them. 🤗');
        // Tell the other person through the site-wide notifications, so
        // they see the hug even when they are not on this page. A hug
        // already sent stays sent even if its notification is lost.
        // The test login never notifies anyone: its hugs are for
        // testing, not for pinging Alex.
        if (user !== 'dev') {
          try {
            await sendNotification({
              kind: 'hug',
              from: user,
              to: other,
              title: user + ' sent you a hug 🤗',
              body: 'Tap to open hugs and hug them back.',
              link: 'hugs.html'
            });
          } catch (e) {}
        }
      } catch (e) {
        setStatus('That hug got lost on the way — try again? (' + (e.message || 'network error') + ')');
      } finally {
        hugBtn.disabled = false;
      }
    }

    if (hugBtn) hugBtn.addEventListener('click', sendHug);
    loadState();
  })();
}
