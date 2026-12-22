// Open when… — sealed letters for the moments Alex can't be right there.
// The letter text lives here so tests can check it without a DOM; the page
// (open-when.html) renders the envelopes and the letter view from this data.
// Opened state is per user in localStorage, so each of us sees our own
// opened letters. Alex writes his own letters from the site.

// Letter shells for Alex to fill in from the site: id/emoji/title only,
// empty body, nothing written yet — so the page is usable from the
// start instead of showing an empty grid. Alex edits each one in his
// own words; Chloe only ever sees what he saves.
export const OPEN_WHEN_LETTERS = [
  { id: 'miss-me', emoji: '💌', title: 'Open when you miss me', body: [], written: '' },
  { id: 'cant-sleep', emoji: '🌙', title: "Open when you can't sleep", body: [], written: '' },
  { id: 'sad', emoji: '💛', title: "Open when you're sad", body: [], written: '' },
  { id: 'stressed', emoji: '😤', title: "Open when you're stressed", body: [], written: '' },
  { id: 'need-a-laugh', emoji: '😂', title: 'Open when you need a laugh', body: [], written: '' },
  { id: 'birthday', emoji: '🎂', title: "Open when it's your birthday", body: [], written: '' },
  { id: 'celebrating', emoji: '🎉', title: "Open when you're celebrating", body: [], written: '' },
  { id: 'need-me', emoji: '🤍', title: 'Open when you need me', body: [], written: '' },
];

export function storageKeyFor(user) {
  return 'open-when-opened:' + (user || 'guest');
}

// Opened letters: { [letterId]: ISO date string }. Tolerates missing or
// corrupt stored data by starting fresh.
export function loadOpened(storage, user) {
  try {
    const raw = storage.getItem(storageKeyFor(user));
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const opened = {};
    Object.keys(parsed).forEach((id) => {
      if (typeof parsed[id] === 'string') {
        opened[id] = parsed[id];
      }
    });

    return opened;
  } catch (e) {
    return {};
  }
}

export function saveOpened(storage, user, opened) {
  try {
    storage.setItem(storageKeyFor(user), JSON.stringify(opened || {}));
  } catch (e) {
    // Storage full or unavailable (private mode): opened marks are
    // best-effort and the letters still open fine.
  }
}

// Pure: returns a new opened map with `id` marked opened at `now`.
export function markOpened(opened, id, now) {
  const next = Object.assign({}, opened || {});
  next[id] = (now instanceof Date ? now : new Date()).toISOString();
  return next;
}

// Pure: returns a new opened map with `id` removed, so the letter looks
// sealed again. An id that was never opened leaves the map unchanged.
export function unmarkOpened(opened, id) {
  const next = Object.assign({}, opened || {});
  delete next[id];
  return next;
}

// Who breaks the seal by opening a letter? Alex only ever opens his own
// words to read or edit them, so his opens never mark a letter opened.
export function shouldMarkOpened(user) {
  return user !== 'Alex';
}

export function openedCount(opened) {
  return Object.keys(opened || {}).length;
}

// '2026-11-27T…' -> '27 Nov 2026' (en-AU, short). Falls back to the raw
// value when it cannot be parsed.
export function formatOpenedDate(iso) {
  const date = new Date(iso || '');
  if (isNaN(date.getTime())) return String(iso || '');

  return date.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
