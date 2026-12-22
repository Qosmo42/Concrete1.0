// Our songs — songs we dedicate to each other: a title, an artist,
// and a line about why the song sounds like us. Newest dedications
// first; only the person who dedicated a song can remove it.
// Pure helpers are exported so tests can check them without a DOM.

export const MAX_SONGS = 100;
export const MAX_TITLE = 120;
export const MAX_ARTIST = 120;
export const MAX_NOTE = 200;

export function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev' ? value : 'Unknown';
}

// Slice by code point, so an emoji at the limit is dropped whole
// instead of being cut in half into a replacement character.
function truncate(value, max) {
  const chars = [...String(value || '')];
  return chars.length <= max ? chars.join('') : chars.slice(0, max).join('');
}

function cleanText(value, max) {
  return truncate(String(value || '').trim(), max || 200);
}

// Is this dedication valid to add — a title and an artist, from a
// known person? The note is optional.
export function isValidSong(title, artist, by) {
  if (normalizePerson(by) === 'Unknown') return false;
  if (typeof title !== 'string' || title.trim() === '') return false;
  if (typeof artist !== 'string' || artist.trim() === '') return false;
  return true;
}

// Normalise one stored song the way the server does, so a damaged
// entry is dropped from the list instead of breaking the page.
export function normalizeSong(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  const from = normalizePerson(value.from);
  if (from === 'Unknown') return null;
  if (typeof value.title !== 'string') return null;
  const title = cleanText(value.title, MAX_TITLE);
  if (!title) return null;
  if (typeof value.artist !== 'string') return null;
  const artist = cleanText(value.artist, MAX_ARTIST);
  if (!artist) return null;
  const note = typeof value.note === 'string' ? cleanText(value.note, MAX_NOTE) : '';
  return {
    id: value.id,
    title,
    artist,
    note,
    from,
    at: typeof value.at === 'string' ? value.at : ''
  };
}

// Newest dedications first, by the time they were added. Songs with
// no usable date keep their stored order at the end.
export function sortSongsNewest(songs) {
  const list = (Array.isArray(songs) ? songs : []).map(normalizeSong).filter(Boolean);
  const dated = [];
  const undated = [];
  for (const song of list) {
    const time = Date.parse(song.at);
    if (Number.isFinite(time)) dated.push({ song, time });
    else undated.push(song);
  }
  dated.sort((a, b) => b.time - a.time);
  return [...dated.map(entry => entry.song), ...undated];
}

// A short Perth date for a dedication, or '' when there is none.
export function formatSongDate(at) {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return '';
  try {
    return new Date(time).toLocaleDateString('en-AU', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Australia/Perth'
    });
  } catch (e) {
    return '';
  }
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Browser wiring: dedicate a song, list them, remove your own. ---
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initOurSongs() {
    let storedUser = null;
    try { storedUser = localStorage.getItem('charlotte-user'); } catch (e) { storedUser = null; }
    // Normalise: a stale or mistyped value in localStorage is not a
    // person, so it must not pass as one — otherwise adding fails
    // with the wrong message and your own songs lose their Remove
    // button.
    const user = normalizePerson(storedUser);

    const listEl = document.getElementById('songsList');
    const listStatusEl = document.getElementById('songsListStatus');
    const addForm = document.getElementById('songsAddForm');
    const addStatusEl = document.getElementById('songsAddStatus');
    const countEl = document.getElementById('songsCount');
    if (!listEl || !addForm) return;

    let songs = [];

    // One place for status lines: errors get the error colour,
    // successes clear themselves after a few seconds so they do
    // not sit there until the next action.
    function setStatus(el, message, isError) {
      if (!el) return;
      el.textContent = message;
      el.classList.toggle('error', !!isError);
      if (el._statusTimer) clearTimeout(el._statusTimer);
      if (message && !isError) {
        el._statusTimer = setTimeout(function () {
          if (el.textContent === message) { el.textContent = ''; el.classList.remove('error'); }
        }, 5000);
      }
    }

    function focusStatus(el) {
      if (!el) return;
      try { el.focus(); } catch (e) {}
    }

    function render() {
      const ordered = sortSongsNewest(songs);
      if (countEl) countEl.textContent = ordered.length === 1 ? '1 song' : `${ordered.length} songs`;
      if (!ordered.length) {
        listEl.innerHTML = '<p class="muted">No songs yet — dedicate the first one above.</p>';
        return;
      }
      listEl.innerHTML = ordered.map(function (song) {
        const date = formatSongDate(song.at);
        const when = date ? ` · ${escapeHtml(date)}` : '';
        const who = song.from === user ? `${escapeHtml(song.from)} (you)` : escapeHtml(song.from);
        const note = song.note
          ? `<p class="song-note">“${escapeHtml(song.note)}”</p>`
          : '';
        const remove = song.from === user
          ? `<button class="button secondary small" type="button" data-remove="${escapeHtml(song.id)}" aria-label="Remove ${escapeHtml(song.title)}">Remove</button>`
          : '';
        return `<article class="song-card"><p class="song-title">🎵 ${escapeHtml(song.title)}</p>` +
          `<p class="song-artist">${escapeHtml(song.artist)}</p>${note}` +
          `<p class="song-meta">Dedicated by ${who}${when}</p>${remove}</article>`;
      }).join('');
      listEl.querySelectorAll('button[data-remove]').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          const id = btn.getAttribute('data-remove');
          const song = songs.find(s => s && s.id === id);
          // Removing a song and its note is one click, so ask first
          // — the same confirm the bucket list uses.
          const dialog = (typeof window !== 'undefined' && window.siteDialog) || null;
          const confirmed = dialog
            ? await dialog.confirm(`Remove “${song ? song.title : 'this song'}” from our songs?`, {
              title: 'Remove this song?',
              confirmText: 'Remove it',
              cancelText: 'Keep it',
              danger: true
            })
            : true;
          if (!confirmed) return;
          btn.disabled = true;
          setStatus(listStatusEl, 'Removing it…');
          try {
            await post({ action: 'remove', by: user, id });
            setStatus(listStatusEl, 'Removed.');
            // render() replaced the button that was tapped, so move
            // focus to the status line instead of leaving it nowhere.
            focusStatus(listStatusEl);
          } catch (e) {
            setStatus(listStatusEl, e.message || 'Could not remove it', true);
            // A 404 or 400 means the list on screen is out of date
            // (the other person already removed it, or the list is
            // full) — refresh instead of leaving a dead card.
            if (e.status === 404 || e.status === 400) load();
            else btn.disabled = false;
          }
        });
      });
    }

    function loadError(message) {
      // Never show raw fetch text ("Unexpected token '<'…" or
      // "Failed to fetch") — if the message is not the server's own
      // friendly one, use the friendly one.
      const text = message && message.indexOf('The songs could not load') === 0
        ? message
        : 'The songs could not load right now — it may need the live site, not this preview.';
      listEl.innerHTML = `<p class="muted">${escapeHtml(text)}</p>` +
        '<button class="button secondary" type="button" data-songs-retry>Try again</button>';
      document.querySelectorAll('[data-songs-retry]').forEach(function (btn) {
        btn.addEventListener('click', function () { load(); });
      });
    }

    async function load() {
      try {
        const res = await fetch('/api/our-songs', { cache: 'no-store' });
        let json;
        try {
          json = await res.json();
        } catch (e) {
          // An HTML error page (the preview, a 404) is not JSON.
          throw new Error('The songs could not load right now');
        }
        if (!res.ok) throw new Error(json.error || 'The songs could not load right now');
        songs = Array.isArray(json.songs) ? json.songs : [];
      } catch (e) {
        loadError(e.message);
        return false;
      }
      render();
      return true;
    }

    async function post(payload) {
      const res = await fetch('/api/our-songs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const error = new Error(json.error || 'Could not save');
        error.status = res.status;
        throw error;
      }
      if (Array.isArray(json.songs)) songs = json.songs;
      render();
      return json;
    }

    addForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const title = document.getElementById('songsAddTitle').value.trim();
      const artist = document.getElementById('songsAddArtist').value.trim();
      const note = document.getElementById('songsAddNote').value.trim();
      if (!isValidSong(title, artist, user)) {
        setStatus(addStatusEl, user === 'Unknown'
          ? 'Sign in first, then dedicate a song.'
          : 'A song needs a title and an artist first.', true);
        return;
      }
      const submit = addForm.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      setStatus(addStatusEl, 'Dedicating it…');
      try {
        await post({ action: 'add', by: user, title, artist, note });
        addForm.reset();
        setStatus(addStatusEl, 'Dedicated — it is on the list now.');
        // The new song is at the top of the list, so move focus
        // there instead of leaving it on the cleared form.
        focusStatus(listStatusEl);
      } catch (e) {
        setStatus(addStatusEl, e.message || 'Could not dedicate it', true);
        // A 400 means the list on screen is out of date (it filled
        // up while the page was open) — refresh it.
        if (e.status === 404 || e.status === 400) load();
      } finally {
        if (submit) submit.disabled = false;
      }
    });

    // Typing again clears the last status, so a stale "Dedicated"
    // does not sit under a fresh attempt.
    addForm.addEventListener('input', function () {
      setStatus(addStatusEl, '');
    });

    // The other person may dedicate a song while this page is open
    // — pick it up when the tab is looked at again.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) load();
    });

    load();
  })();
}
