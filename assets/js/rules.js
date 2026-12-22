/* Rules & boundaries page.
 *
 * Same data model and API contract as before: GET /api/rules returns
 * { rules, boundaries, sha }; adding/deleting POSTs to /api/rules with the
 * sha. Delete is allowed for the item's own author or Unknown author.
 * The login guard lives in rules.html, not here.
 */

export const MAX_LENGTH = 500;

/* String-based escape (no DOM needed, so tests can import this module). */
export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isUnknownAuthor(item) {
  return !item.author || item.author === 'Unknown';
}

export function canDelete(item, currentUser) {
  return isUnknownAuthor(item) || item.author === currentUser;
}

export function emptyText(section) {
  return section === 'rules'
    ? 'No rules yet — add the first one, together.'
    : 'No boundaries yet — add the first one, together.';
}

export function countText(count, singular, plural) {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`;
}

export function charCounterText(text, max = MAX_LENGTH) {
  return `${(text || '').length} / ${max}`;
}

export function formatMeta(item) {
  const author = item.author || 'Unknown';
  return item.date ? `By ${author} • ${item.date}` : `By ${author}`;
}

/* The inner HTML for one item. `index` is its 1-based position in the list. */
export function itemHtml(item, currentUser, index) {
  const deletable = canDelete(item, currentUser);

  return `<span class="item-num" aria-hidden="true">${index}</span>
    <div class="item-body">
      <p class="item-text">${escapeHtml(item.text)}</p>
      <div class="item-footer">
        <span class="item-meta">${escapeHtml(formatMeta(item))}</span>
        ${deletable ? '<button class="delete-btn" type="button">Delete</button>' : ''}
      </div>
    </div>`;
}

export function itemClasses(highlight) {
  return highlight ? 'item is-new' : 'item';
}

/* The id in `next` that was not in `prev` (the item just added), or null. */
export function findNewId(prev, next) {
  const prevIds = new Set((prev || []).map((item) => item.id));
  const added = (next || []).find((item) => !prevIds.has(item.id));

  return added ? added.id : null;
}

function initRulesPage() {
  const currentUser = localStorage.getItem('charlotte-user') || 'Unknown';
  const state = {
    rules: [],
    boundaries: [],
  };

  let currentSha = null;
  let loadState = 'loading';
  let highlightId = null;

  const sections = ['rules', 'boundaries'];

  function setCounts() {
    const rulesCount = document.getElementById('rulesCount');
    const boundariesCount = document.getElementById('boundariesCount');
    const rulesChip = document.getElementById('rulesChip');
    const boundariesChip = document.getElementById('boundariesChip');

    if (loadState === 'loading') {
      if (rulesCount) rulesCount.textContent = '…';
      if (boundariesCount) boundariesCount.textContent = '…';
      if (rulesChip) rulesChip.textContent = '🤍 Loading…';
      if (boundariesChip) boundariesChip.textContent = '🛑 Loading…';
      return;
    }

    if (rulesCount) {
      rulesCount.textContent = countText(state.rules.length, 'rule', 'rules');
    }

    if (boundariesCount) {
      boundariesCount.textContent = countText(
        state.boundaries.length,
        'boundary',
        'boundaries'
      );
    }

    if (rulesChip) {
      rulesChip.textContent = `🤍 ${countText(state.rules.length, 'rule', 'rules')}`;
    }

    if (boundariesChip) {
      boundariesChip.textContent =
        `🛑 ${countText(state.boundaries.length, 'boundary', 'boundaries')}`;
    }
  }

  function renderSection(section) {
    const list = document.getElementById(section + 'List');
    if (!list) return;

    list.innerHTML = '';

    if (loadState === 'loading') {
      for (let i = 0; i < 3; i++) {
        const skeleton = document.createElement('div');
        skeleton.className = 'skeleton';
        skeleton.setAttribute('aria-hidden', 'true');
        list.appendChild(skeleton);
      }

      return;
    }

    if (loadState === 'error') {
      const error = document.createElement('div');

      error.className = 'load-error';
      error.innerHTML = `<p><strong>Couldn&rsquo;t load our ${section} right now.</strong></p>
        <p>Check your connection and try again — nothing was lost.</p>
        <button class="button retry-button" type="button">Try again</button>`;

      error.querySelector('.retry-button').addEventListener('click', () => {
        loadRules();
      });

      list.appendChild(error);
      return;
    }

    const items = state[section] || [];

    if (!items.length) {
      const empty = document.createElement('div');

      empty.className = 'empty-card';
      empty.innerHTML =
        `<span class="empty-icon" aria-hidden="true">${section === 'rules' ? '🤍' : '🛑'}</span><p>${emptyText(section)}</p>`;

      list.appendChild(empty);
      return;
    }

    items.forEach((item, index) => {
      const el = document.createElement('article');

      el.className = itemClasses(highlightId === item.id);
      el.innerHTML = itemHtml(item, currentUser, index + 1);

      const deleteButton = el.querySelector('.delete-btn');

      if (deleteButton) {
        deleteButton.addEventListener('click', () => {
          deleteItem(section, item);
        });
      }

      list.appendChild(el);
    });
  }

  function render() {
    setCounts();
    renderSection('rules');
    renderSection('boundaries');
  }

  async function loadRules() {
    loadState = 'loading';
    render();

    try {
      const res = await fetch('/api/rules');
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Failed to load');
      }

      state.rules = json.rules || [];
      state.boundaries = json.boundaries || [];
      currentSha = json.sha || null;
      loadState = 'ready';
    } catch (e) {
      loadState = 'error';
    }

    render();
  }

  function updateCounter(section) {
    const input = document.getElementById(section + 'Input');
    const counter = document.getElementById(section + 'Counter');

    if (input && counter) {
      counter.textContent = charCounterText(input.value);
    }
  }

  async function addItem(section, button) {
    const input = document.getElementById(section + 'Input');
    const text = input.value.trim();

    if (!text) return;

    const prevItems = [...(state[section] || [])];

    button.disabled = true;

    const originalLabel = button.textContent;
    button.textContent = 'Adding…';

    try {
      const res = await fetch('/api/rules', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          section,
          item: { text },
          currentUser,
          sha: currentSha,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Failed to save');
      }

      currentSha = json.sha || currentSha;
      state.rules = json.rules || state.rules;
      state.boundaries = json.boundaries || state.boundaries;

      highlightId = findNewId(prevItems, state[section]);

      input.value = '';
      updateCounter(section);
      input.focus();

      render();
    } catch (e) {
      siteDialog.alert(e.message);
    } finally {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }

  async function deleteItem(section, item) {
    if (!await siteDialog.confirm('Delete this item?')) return;

    try {
      const res = await fetch('/api/rules', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          section,
          id: item.id,
          currentUser,
          sha: currentSha,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Failed to delete');
      }

      currentSha = json.sha || currentSha;
      state.rules = json.rules || state.rules;
      state.boundaries = json.boundaries || state.boundaries;
      highlightId = null;

      render();
    } catch (e) {
      siteDialog.alert(e.message);
    }
  }

  document.querySelectorAll('.add-button').forEach((button) => {
    button.addEventListener('click', () => {
      addItem(button.dataset.section, button);
    });
  });

  sections.forEach((section) => {
    const input = document.getElementById(section + 'Input');
    if (!input) return;

    input.addEventListener('input', () => {
      updateCounter(section);
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();

        const button = document.querySelector(
          `.add-button[data-section="${section}"]`
        );

        if (button) {
          addItem(section, button);
        }
      }
    });

    updateCounter(section);
  });

  loadRules();
}

if (typeof document !== 'undefined') {
  initRulesPage();
}
