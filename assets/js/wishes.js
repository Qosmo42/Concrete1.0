// Wish upon a star — a shared night sky of wishes.
// Pure helpers are exported so tests can check them without a DOM.

// Deterministic star position for a wish id, so a star never jumps
// between loads. Same hash as functions/api/wishes.js — keep them in
// sync. x: 4–96%, y: 6–88% of the sky.
export function starPosition(id) {
  let hash = 2166136261;
  const text = String(id || '');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash >>>= 0;
  const x = Math.round((4 + (hash % 9200) / 100) * 10) / 10;
  const y = Math.round((6 + ((hash >>> 8) % 8200) / 100) * 10) / 10;
  return { x, y };
}

// Ungranted wishes first, in the order they were made; granted wishes
// after, most recently granted first. Returns a new array, never mutates.
export function sortWishes(items) {
  const list = Array.isArray(items) ? [...items] : [];
  const ungranted = list.filter(item => item && !item.granted);
  const granted = list
    .filter(item => item && item.granted)
    .sort((a, b) => String(b.grantedAt || b.addedAt || '').localeCompare(String(a.grantedAt || a.addedAt || '')));
  return [...ungranted, ...granted];
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatWishDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// --- Browser wiring: night sky, add a wish, read a wish, grant, remove. ---
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initWishes() {
    const user = localStorage.getItem('charlotte-user') || 'Unknown';
    const skyEl = document.getElementById('wishSky');
    const countEl = document.getElementById('wishCount');
    const detailEl = document.getElementById('wishDetail');
    const addInput = document.getElementById('wishAddInput');
    const addButton = document.getElementById('wishAddButton');
    const addStatus = document.getElementById('wishAddStatus');
    if (!skyEl) return;

    let items = [];
    let selectedId = null;

    function starButton(item, index) {
      const pos = starPosition(item.id);
      const x = typeof item.x === 'number' ? item.x : pos.x;
      const y = typeof item.y === 'number' ? item.y : pos.y;
      const star = document.createElement('button');
      star.type = 'button';
      star.className = `wish-star${item.granted ? ' granted' : ''}`;
      star.style.left = `${x}%`;
      star.style.top = `${y}%`;
      star.style.animationDelay = `${(index % 7) * 0.45}s`;
      star.textContent = item.granted ? '🌟' : '✨';
      star.setAttribute('aria-label', `Wish: ${item.text}${item.granted ? ' (granted)' : ''}`);
      star.dataset.wish = item.id;
      star.addEventListener('click', () => selectWish(item.id));
      return star;
    }

    function renderSky() {
      skyEl.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('span');
        empty.className = 'sky-empty';
        empty.textContent = 'No wishes yet — make the first one and watch it twinkle.';
        skyEl.appendChild(empty);
        return;
      }
      sortWishes(items).forEach((item, index) => {
        skyEl.appendChild(starButton(item, index));
      });
    }

    function renderDetail() {
      const item = items.find(v => v && v.id === selectedId);
      if (!item) {
        detailEl.innerHTML = '<p class="wish-hint">Tap a star to read the wish behind it.</p>';
        return;
      }
      const mine = item.addedBy === user;
      const addedOn = item.addedAt ? ` · wished ${escapeHtml(formatWishDate(item.addedAt))}` : '';
      const addedBy = item.addedBy && item.addedBy !== 'Unknown' ? escapeHtml(item.addedBy) : 'Someone';
      const grantedLine = item.granted
        ? `<p class="wish-granted">🌟 Granted${item.grantedBy && item.grantedBy !== 'Unknown' ? ` by ${escapeHtml(item.grantedBy)}` : ''}${item.grantedAt ? ` · ${escapeHtml(formatWishDate(item.grantedAt))}` : ''}</p>`
        : '';
      detailEl.innerHTML = `<div class="wish-card${item.granted ? ' granted' : ''}">
          <p class="wish-text">${escapeHtml(item.text)}</p>
          <p class="wish-meta">Wished by ${addedBy}${addedOn}</p>
          ${grantedLine}
          <div class="wish-actions">
            ${!mine && !item.granted ? `<button class="button" type="button" data-grant="${escapeHtml(item.id)}">Grant this wish ✨</button>` : ''}
            ${!mine && item.granted ? `<button class="button secondary" type="button" data-ungrant="${escapeHtml(item.id)}">Undo granted</button>` : ''}
            ${mine ? `<button class="button danger small" type="button" data-remove="${escapeHtml(item.id)}">Remove my wish</button>` : ''}
          </div>
        </div>`;
      const grantBtn = detailEl.querySelector('[data-grant]');
      if (grantBtn) grantBtn.addEventListener('click', () => grantWish(grantBtn.dataset.grant));
      const ungrantBtn = detailEl.querySelector('[data-ungrant]');
      if (ungrantBtn) ungrantBtn.addEventListener('click', () => ungrantWish(ungrantBtn.dataset.ungrant));
      const removeBtn = detailEl.querySelector('[data-remove]');
      if (removeBtn) removeBtn.addEventListener('click', () => removeWish(removeBtn.dataset.remove));
    }

    function render() {
      const granted = items.filter(item => item && item.granted).length;
      const total = items.length;
      if (countEl) {
        countEl.textContent = total
          ? `${total} wish${total === 1 ? '' : 'es'} in our sky · ${granted} granted`
          : 'No wishes in our sky yet';
      }
      renderSky();
      renderDetail();
    }

    function selectWish(id) {
      selectedId = id;
      renderDetail();
      detailEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    async function load() {
      try {
        const res = await fetch('/api/wishes', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Could not load the wishes');
        items = Array.isArray(json.items) ? json.items : [];
      } catch (e) {
        skyEl.innerHTML = `<span class="sky-empty">The night sky could not load — ${escapeHtml(e.message || 'it may need the live site, not this preview.')}</span>`;
        return;
      }
      render();
    }

    async function post(payload) {
      const res = await fetch('/api/wishes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save');
      if (Array.isArray(json.items)) items = json.items;
      render();
      return json;
    }

    async function addWish() {
      const text = addInput.value.trim();
      if (!text) {
        addStatus.textContent = 'Write your wish first.';
        return;
      }
      addButton.disabled = true;
      addStatus.textContent = 'Sending your wish to the sky…';
      try {
        await post({ action: 'add', text, addedBy: user });
        addInput.value = '';
        addStatus.textContent = 'Your wish is twinkling in the sky.';
      } catch (e) {
        addStatus.textContent = e.message || 'Could not add it';
      } finally {
        addButton.disabled = false;
      }
    }

    async function grantWish(id) {
      const item = items.find(v => v && v.id === id);
      if (!item) return;
      try {
        await post({ action: 'grant', id, grantedBy: user });
        addStatus.textContent = 'Wish granted — its star turned gold.';
      } catch (e) {
        addStatus.textContent = e.message || 'Could not grant it';
      }
    }

    async function ungrantWish(id) {
      const item = items.find(v => v && v.id === id);
      if (!item) return;
      try {
        await post({ action: 'ungrant', id, by: user });
        addStatus.textContent = 'Wish is waiting again.';
      } catch (e) {
        addStatus.textContent = e.message || 'Could not update it';
      }
    }

    async function removeWish(id) {
      const item = items.find(v => v && v.id === id);
      if (!item) return;
      const confirmed = await window.siteDialog.confirm(`Remove your wish “${item.text}” from the sky?`, {
        title: 'Remove this wish?',
        confirmText: 'Remove it',
        cancelText: 'Keep it',
        danger: true
      });
      if (!confirmed) return;
      try {
        await post({ action: 'remove', id, by: user });
        if (selectedId === id) selectedId = null;
        addStatus.textContent = 'Wish removed from the sky.';
      } catch (e) {
        addStatus.textContent = e.message || 'Could not remove it';
      }
    }

    addButton.addEventListener('click', addWish);
    addInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') addWish();
    });
    load();
  })();
}
