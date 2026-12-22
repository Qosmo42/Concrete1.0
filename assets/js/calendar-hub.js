// This week ahead — a live side panel on the hub showing the next seven
// days of calendar plans, the same way the plant panel shows the plant.
// Pure helpers are exported so tests can check the week maths without a DOM.

// A calendar event is one entry of the /api/calendar events map:
// { title, startTime, endTime, time, quietDay, kind, for }.

const WEEK_LENGTH_DAYS = 7;
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

}

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function dateKeyOf(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + dayOfMonth;
}

function applyTime(day, hhmm) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  if (!match) return null;

  const at = new Date(day.getTime());
  at.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return at;
}

function formatClock(at) {
  // 12-hour with AM/PM ("3:00 PM"), never the device's 24-hour setting.
  // formatTime12h comes from assets/js/format-time.js, loaded before this
  // module on every page; fall back to the locale call if it is missing.
  if (typeof formatTime12h === 'function') return formatTime12h(at);
  return at
    .toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
    .replace(/[\u202f\u00a0]/g, ' ');
}

// The week panel is an agenda, not the "together" countdown: job shifts,
// kisses and quiet days all belong in it. Logged WhatsApp calls are
// history, not plans, so they stay out.
export function isWeekEvent(ev) {
  if (!ev || typeof ev !== 'object') return false;
  if (ev.kind === 'whatsapp-call') return false;
  return true;
}

// "3:00 PM – 9:00 PM", "3:00 PM", or "All day" for an all-day event.
// The clock times win when they exist: the roster scanner stores a shift's
// break note in `time`, and the panel must still show the shift's hours
// (the calendar page shows the note as a detail under the clock). A
// free-text `time` with no start time is shown as-is.
export function formatEventTime(ev, day) {
  const start = applyTime(day, ev.startTime);
  if (start) {

    const end = applyTime(day, ev.endTime);
    return end ? formatClock(start) + ' – ' + formatClock(end) : formatClock(start);
  }
  if (ev.time) return String(ev.time);
  return 'All day';
}

function dayLabel(day, offset) {
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  // en-AU gives "Fri, 4 Dec" — drop the comma for a cleaner panel line.
  return day
    .toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(',', '');
}


// Group the next seven days (today + 6) into
// [{ dateKey, label, items: [{ title, time }] }].
// `events` is the /api/calendar map keyed by 'YYYY-MM-DD'.
// Days with nothing upcoming are left out; returns [] when the week
// is empty. An event that has already ended today is behind us.
export function weekDays(events, now) {
  const current = now || new Date();
  const today = startOfDay(current);
  const days = [];

  for (let offset = 0; offset < WEEK_LENGTH_DAYS; offset += 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const list = (events || {})[dateKeyOf(day)] || [];
    const items = [];

    list.forEach(function (ev) {

      if (!isWeekEvent(ev)) return;
      const start = applyTime(day, ev.startTime);
      const end = applyTime(day, ev.endTime);
      // An event that has already ended is behind us; an all-day event
      // counts for the whole day, and a timed event with no end time
      // counts until its start passes.
      if (end && end <= current) return;
      if (!end && start && start <= current) return;
      items.push({
        title: String(ev.title || 'Something').trim() || 'Something',
        time: formatEventTime(ev, day),
        allDay: !start,
        at: start ? start.getTime() : 0
      });
    });


    if (!items.length) continue;

    // All-day events first, then by start time.
    items.sort(function (a, b) {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.at - b.at;
    });

    days.push({
      dateKey: dateKeyOf(day),
      label: dayLabel(day, offset),
      items: items.map(function (item) {
        return { title: item.title, time: item.time };
      })
    });
  }

  return days;
}

// Fill the panel list element. Works with a plain { innerHTML } stub in tests.
export function renderWeek(el, days) {
  if (!el) return;
  if (!days || !days.length) {
    el.innerHTML = '<p class="week-empty">Nothing on this week — add a date on the calendar, or spin the date spinner for an idea.</p>';
    return;
  }
  el.innerHTML = days.map(function (day) {
    const rows = day.items.map(function (item) {
      return '<div class="week-event">' +
        '<span class="week-event-title">' + escapeHtml(item.title) + '</span>' +
        '<span class="week-event-time">' + escapeHtml(item.time) + '</span>' +
        '</div>';

    }).join('');
    return '<div class="week-day"><p class="week-day-title">' + escapeHtml(day.label) + '</p>' + rows + '</div>';
  }).join('');
}

// --- Browser wiring: fetch the shared calendar, refetch every 5 minutes. ---
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initWeekPanel() {
    const el = document.getElementById('weekList');
    if (!el) return;

    // Last-known first: the saved week paints immediately, then the
    // live fetch refreshes it. Next-up shares the same cached fetch,
    // so the two panels cost one network call between them.
    const LK = (typeof window !== 'undefined' && window.ChloeLastKnown) || null;
    const noteEl = document.getElementById('weekOfflineNote');


    function showNote(show) {
      if (noteEl) noteEl.hidden = !show;
    }

    function paintWeek(json) {
      renderWeek(el, weekDays((json && json.events) || {}, new Date()));
    }

    function load() {
      if (LK) {
        LK.loadJson('/api/calendar', 'calendar-events', {
          onData: function (json) {
            showNote(false);
            paintWeek(json);
          },

          onOffline: function (hasCached) {
            showNote(hasCached);
            if (!hasCached) renderWeek(el, []);
          }
        });
        return;
      }
      fetch('/api/calendar', { cache: 'no-store' })
        .then(function (res) { return res.json(); })
        .then(paintWeek)
        .catch(function () {
          // Preview builds have no live calendar: show the gentle
          // empty state, the same way the countdown does.
          renderWeek(el, []);
        });
    }


    load();
    setInterval(load, REFRESH_INTERVAL_MS);
  })();
}
