// Working on — the board of things currently being tested.
// Pure helpers are exported so tests can check them without a DOM.

// Testing entries first, so Chloe sees what she can try
// before the finished work; newest first within each group, and
// entries with no usable date go last, in their stored order.
// Returns a new array, never mutates.
export function sortEntries(entries) {
  const list = Array.isArray(entries) ? [...entries] : [];
  return list.sort((a, b) => {
    const aDone = a && a.status === 'done' ? 1 : 0;
    const bDone = b && b.status === 'done' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const aTime = a && a.addedAt ? Date.parse(a.addedAt) : NaN;
    const bTime = b && b.addedAt ? Date.parse(b.addedAt) : NaN;
    if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
    if (Number.isNaN(aTime)) return 1;
    if (Number.isNaN(bTime)) return -1;
    return bTime - aTime;
  });
}

const STATUS_LABELS = { testing: 'Testing', done: 'Done' };

export function statusLabel(status) {
  return STATUS_LABELS[status] || 'Testing';
}

// Day-first, Perth time — the same way dates are shown everywhere
// else on the site. The timezone is pinned so the date never shifts
// with the viewer's clock.
export function formatAddedDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-AU', {
    timeZone: 'Australia/Perth',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// A test link has to be a real http(s) link. The server checks this
// too — this is the client-side copy, so a bad link committed by
// hand never renders as a clickable link.
export function isSafeTestUrl(value) {
  if (typeof value !== 'string') return false;
  const url = value.trim();
  if (!url) return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:';
}

export function entryRow(entry, isAlex) {
  const added = formatAddedDate(entry.addedAt);
  const done = entry.status === 'done';
  const controls = isAlex
    ? `<div class="working-on-actions">
          <button class="button secondary small" type="button" data-status="${escapeHtml(entry.id)}">${done ? 'Back to testing' : 'Mark done'}</button>
          <button class="button danger small" type="button" data-remove="${escapeHtml(entry.id)}">Remove</button>
        </div>`
    : '';
  const tryIt = isSafeTestUrl(entry.testUrl)
    ? `<p><a class="button small" href="${escapeHtml(entry.testUrl)}" target="_blank" rel="noopener" aria-label="Try ${escapeHtml(entry.title)} (opens in a new tab)">Try it ↗</a></p>`
    : '';
  return `<article class="working-on-entry${done ? ' done' : ''}">
          <div class="working-on-head">
            <strong>${escapeHtml(entry.title)}</strong>
            <span class="working-on-pill${done ? ' done' : ''}">${escapeHtml(statusLabel(entry.status))}</span>
          </div>
          ${entry.description ? `<p>${escapeHtml(entry.description)}</p>` : ''}
          ${tryIt}
          ${added ? `<p class="muted">Added ${escapeHtml(added)}</p>` : ''}
          ${controls}
        </article>`;
}

// --- Browser wiring: list UI, mark done, remove. ---
// Entries are added by Muse, not from this page — there is no add
// form here on purpose. Alex can remove an entry or mark it done;
// Chloe only views the list and taps the test links.
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initWorkingOn() {
    const user = localStorage.getItem('charlotte-user') || 'Unknown';
    const isAlex = user === 'Alex';
    const listEl = document.getElementById('workingOnList');
    const statusEl = document.getElementById('workingOnStatus');
    if (!listEl) return;

    let entries = [];
    let saving = false;

    function setSavingUI() {
      listEl.querySelectorAll('button').forEach(btn => { btn.disabled = saving; });
      if (statusEl && saving) statusEl.textContent = 'Saving…';
    }

    function render() {
      // Remember where focus was, so it can go back to the same
      // entry's button after the list is rebuilt — otherwise
      // keyboard users drop back to the top of the page.
      const active = document.activeElement;
      const focusKey = active && listEl.contains(active)
        ? (active.dataset.status
          ? { attr: 'data-status', id: active.dataset.status }
          : active.dataset.remove
            ? { attr: 'data-remove', id: active.dataset.remove }
            : null)
        : null;
      if (!entries.length) {
        listEl.innerHTML = '<p class="muted">Nothing being tested right now — check back soon.</p>';
      } else {
        listEl.innerHTML = sortEntries(entries).map(entry => entryRow(entry, isAlex)).join('');
        if (isAlex) {
          listEl.querySelectorAll('[data-status]').forEach(btn => btn.addEventListener('click', () => setStatus(btn.dataset.status)));
          listEl.querySelectorAll('[data-remove]').forEach(btn => btn.addEventListener('click', () => removeEntry(btn.dataset.remove)));
        }
      }
      setSavingUI();
      if (focusKey) {
        const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(focusKey.id) : focusKey.id;
        const next = listEl.querySelector(`[${focusKey.attr}="${escaped}"]`);
        if (next) {
          next.focus();
        } else if (statusEl) {
          statusEl.focus();
        }
      }
    }

    async function load() {
      listEl.setAttribute('aria-busy', 'true');
      try {
        const res = await fetch('/api/working-on', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not load the list');
        entries = Array.isArray(json.entries) ? json.entries : [];
      } catch (e) {
        listEl.innerHTML = `<p class="working-on-error">The list could not load — ${escapeHtml(e.message || 'it may need the live site, not this preview.')}</p>`;
        return;
      } finally {
        listEl.removeAttribute('aria-busy');
      }
      render();
    }

    async function post(payload) {
      saving = true;
      setSavingUI();
      try {
        const res = await fetch('/api/working-on', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not save');
        if (Array.isArray(json.entries)) entries = json.entries;
        render();
        return json;
      } finally {
        saving = false;
        setSavingUI();
      }
    }

    async function setStatus(id) {
      const entry = entries.find(v => v && v.id === id);
      if (!entry) return;
      const next = entry.status === 'done' ? 'testing' : 'done';
      try {
        await post({ action: 'set-status', id, status: next, by: user });
        if (statusEl) statusEl.textContent = next === 'done' ? 'Marked done.' : 'Back to testing.';
      } catch (e) {
        await load();
        if (statusEl) statusEl.textContent = e.message || 'Could not update it';
      }
    }

    // The site dialog (window.siteDialog) is the only confirm on the
    // site — the browser's own confirm is swallowed in some web
    // views, which is how deletes broke before. If dialog.js failed
    // to load, load it on demand instead of deleting blind.
    let siteDialogPromise = null;
    function ensureSiteDialog() {
      if (window.siteDialog && typeof window.siteDialog.confirm === 'function') return Promise.resolve(window.siteDialog);
      if (!siteDialogPromise) {
        siteDialogPromise = new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/assets/js/dialog.js?v=2';
          script.onload = () => resolve(window.siteDialog);
          script.onerror = () => { siteDialogPromise = null; reject(new Error('Could not load the site dialog')); };
          document.head.appendChild(script);
        });
      }
      return siteDialogPromise;
    }

    async function removeEntry(id) {
      const entry = entries.find(v => v && v.id === id);
      if (!entry) return;
      const message = `Remove “${entry.title}” from the testing board?`;
      const dialogOptions = {
        title: 'Remove from the testing board?',
        confirmText: 'Remove it',
        cancelText: 'Keep it',
        danger: true
      };
      let confirmed;
      try {
        const dialog = await ensureSiteDialog();
        confirmed = await dialog.confirm(message, dialogOptions);
      } catch (e) {
        // No confirmation without the site's dialog: never remove
        // blind, and say so instead of silently doing nothing.
        if (statusEl) statusEl.textContent = 'Could not ask — please reload the page and try again.';
        return;
      }
      if (!confirmed) return;
      try {
        await post({ action: 'remove', id, by: user });
        if (statusEl) statusEl.textContent = 'Removed.';
      } catch (e) {
        await load();
        if (statusEl) statusEl.textContent = e.message || 'Could not remove it';
      }
    }

    // New entries land when Muse commits them, so reload the list
    // whenever the tab comes back into view.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) load();
    });

    load();
  })();
}
