// Secrets page — whispers, riddle, starlight, and the Grand Journey.
// Progress is saved in localStorage first (so it survives previews and
// offline), and mirrored to the server best-effort via the question-room
// 'discover' action so it stays shared between both phones when online.

import {
  JOURNEY_KEY,
  JOURNEY_REWARD_ID,
  JOURNEY_STOPS,
  FINAL_MESSAGE,
  loadJourney,
  saveJourney,
  isJourneyComplete,
  solvedCount,
  collectedWords,
} from './journey.js';

export const SECRETS_KEY = 'charlotte-secrets-v1';
export const WHISPERS = ['w1', 'w2', 'w3'];
export const STARS = ['1', '2', '3', '4', '5'];

export const RIDDLE_LINES = {
  w1: 'I have no voice, yet I keep every “I love you” ever whispered here.',
  w2: 'I grow each time you look back.',
  w3: 'You cannot hold me, but you carry me everywhere.',
};

export const RIDDLE_ANSWERS = ['memory', 'memories'];

export function normalizeGuess(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

export function isRiddleAnswer(guess) {
  const normalized = normalizeGuess(guess);

  return (
    normalized.length > 0 &&
    RIDDLE_ANSWERS.some((answer) => normalizeGuess(answer) === normalized)
  );
}

export function createSecretsState() {
  return { found: [] };
}

export function loadSecretsState(storage) {
  const fallback = createSecretsState();
  if (!storage) return fallback;

  try {
    const raw = storage.getItem(SECRETS_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.found)) return fallback;

    return {
      found: parsed.found.filter((id) => typeof id === 'string'),
    };
  } catch (e) {
    return fallback;
  }
}

export function saveSecretsState(storage, state) {
  if (!storage) return;

  try {
    storage.setItem(SECRETS_KEY, JSON.stringify({ found: state.found }));
  } catch (e) {
    // Storage full or unavailable — progress just won't persist.
  }
}

// Adds ids to the state (deduped); returns true when something new arrived.
export function mergeFound(state, ids) {
  let changed = false;

  for (const id of ids || []) {
    const clean = String(id);

    if (clean && !state.found.includes(clean)) {
      state.found.push(clean);
      changed = true;
    }
  }

  return changed;
}

// Stage 1: finding whispers. Stage 2: solving the riddle.
// Stage 3: catching the starlight. Complete: every whisper + every star.
export function secretsProgress(state) {
  const found = new Set(state.found);
  const whispers = WHISPERS.filter((id) => found.has(id)).length;
  const stars = STARS.filter((id) => found.has(id)).length;
  const riddleSolved = found.has('riddle');
  const stage = whispers < 3 ? 1 : !riddleSolved ? 2 : 3;

  return {
    whispers,
    stars,
    riddleSolved,
    stage,
    complete: whispers >= 3 && stars >= 5,
  };
}

export function stageLabel(progress) {
  if (progress.complete) return 'All secrets found! 🎉';
  if (progress.stage === 1) return 'Stage 1 of 3 · Find the three hidden whispers';
  if (progress.stage === 2) return 'Stage 2 of 3 · Solve the riddle';

  return 'Stage 3 of 3 · Catch the five glimmers of starlight';
}

/* ------------------------------------------------------------------ */
/* Browser wiring — only runs on a real page, never in tests.          */
/* ------------------------------------------------------------------ */

function reportDiscovery(id, user) {
  try {
    fetch('/api/question-room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'discover', user, id }),
    }).catch(() => {});
  } catch (e) {
    // Best-effort only.
  }
}

function reportRareFind(user, emoji) {
  try {
    fetch('/api/question-room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'playful-find', user, emoji, rare: true }),
    }).catch(() => {});
  } catch (e) {
    // Best-effort only.
  }
}

function journeyConfetti() {
  if (typeof document === 'undefined') return;

  if (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  const pieces = ['✨', '💛', '🗝️', '⭐', '💖'];

  for (let i = 0; i < 20; i++) {
    const el = document.createElement('span');
    el.className = 'journey-confetti';
    el.textContent = pieces[i % pieces.length];
    el.style.left = 10 + Math.random() * 80 + 'vw';
    el.style.top = 8 + Math.random() * 20 + 'vh';

    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }
}

function renderJourneySection() {
  const list = document.getElementById('journeyStops');
  const wordsEl = document.getElementById('journeyWords');
  const reveal = document.getElementById('journeyReveal');
  const finalWords = document.getElementById('journeyFinalWords');
  const start = document.getElementById('journeyStart');

  if (!list || !wordsEl || !reveal) return;

  const state = loadJourney(localStorage);
  const user = localStorage.getItem('charlotte-user') || 'Unknown';

  list.innerHTML = '';

  for (const [index, stop] of JOURNEY_STOPS.entries()) {
    const li = document.createElement('li');
    li.className = 'journey-stop' + (state.solved[stop.id] ? ' found' : '');

    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = state.solved[stop.id] ? '✓' : String(index + 1);

    const body = document.createElement('span');
    body.className = 'journey-stop-body';

    const name = document.createElement('strong');
    name.textContent = stop.pageName;

    body.appendChild(name);
    body.appendChild(
      document.createTextNode(
        state.solved[stop.id]
          ? ' — key word: ' + stop.word
          : ' — a little gold key is hiding here.'
      )
    );

    li.appendChild(num);
    li.appendChild(body);
    list.appendChild(li);
  }

  const words = collectedWords(state);
  wordsEl.innerHTML = '';

  for (const word of words) {
    const tile = document.createElement('span');
    tile.className = 'journey-word-tile' + (word ? '' : ' empty');
    tile.textContent = word || '?';
    wordsEl.appendChild(tile);
  }

  if (isJourneyComplete(state)) {
    if (finalWords) finalWords.textContent = FINAL_MESSAGE;

    if (reveal.hidden) {
      reveal.hidden = false;
      journeyConfetti();

      if (!state.completed) {
        const next = {
          ...state,
          completed: true,
          completedAt: new Date().toISOString(),
        };

        saveJourney(localStorage, next);
        reportDiscovery(JOURNEY_REWARD_ID, user);
        reportRareFind(user, '🗝️');
      }
    }

    if (start) {
      start.textContent = 'The trail is complete — every key word found. ✨';
    }
  } else {
    reveal.hidden = true;

    if (start) {
      const next = JOURNEY_STOPS.find((stop) => !state.solved[stop.id]);

      start.innerHTML =
        solvedCount(state) === 0
          ? 'First clue: look for the little gold key on the <strong>Hub</strong>.'
          : 'Next clue: look for the little gold key on the <strong>' +
            (next ? next.pageName : '') +
            '</strong>.';
    }
  }
}

function initSecretsPage() {
  const user = localStorage.getItem('charlotte-user') || 'Unknown';
  const foundCount = document.getElementById('foundCount');
  const huntStatus = document.getElementById('huntStatus');
  const secretBox = document.getElementById('secretBox');
  const riddleCard = document.getElementById('riddleCard');
  const riddleAnswer = document.getElementById('riddleAnswer');
  const stageBanner = document.getElementById('stageBanner');

  if (!foundCount || !huntStatus) return;

  const state = loadSecretsState(localStorage);
  const found = new Set(state.found);

  function progress() {
    return secretsProgress({ found: [...found] });
  }

  function persist() {
    saveSecretsState(localStorage, { found: [...found] });
  }

  function renderCounts() {
    const current = progress();

    if (stageBanner) {
      stageBanner.textContent = stageLabel(current);
    }

    foundCount.textContent = !current.riddleSolved
      ? `Whispers: ${current.whispers}/3`
      : `Starlight: ${current.stars}/5`;

    if (current.complete) {
      secretBox.style.display = 'block';
    }
  }

  function revealStage3() {
    document.querySelectorAll('.hotspot.glimmer').forEach((el) => {
      el.style.display = '';
    });

    riddleCard.style.display = 'none';
    renderCounts();
  }

  function markFound(id) {
    const hotspot = document.querySelector(`.hotspot[data-id="${id}"]`);

    if (hotspot) {
      hotspot.classList.add('found');
      hotspot.textContent = hotspot.dataset.emoji || hotspot.textContent;
    }

    const clue = document.getElementById('clue-' + id);

    if (clue) {
      clue.classList.remove('locked');

      const num = clue.querySelector('.num');
      clue.innerHTML = '';

      if (num) {
        clue.appendChild(num);
      }

      clue.appendChild(document.createTextNode(' ' + (RIDDLE_LINES[id] || '')));
    }
  }

  async function saveFound(id) {
    persist();
    reportDiscovery(id, user);
  }

  function activateHotspot(hotspot, onFound) {
    const run = async () => {
      const id = hotspot.dataset.id;
      if (found.has(id)) return;

      found.add(id);
      markFound(id);

      await saveFound(id);
      onFound(id);
      renderCounts();
    };

    hotspot.addEventListener('click', run);

    hotspot.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        run();
      }
    });
  }

  document.querySelectorAll('.hotspot.whisper').forEach((hotspot) => {
    activateHotspot(hotspot, () => {
      const current = progress();

      if (current.whispers >= 3) {
        riddleCard.style.display = 'block';
        huntStatus.textContent = 'All three whispers found. The riddle is waiting…';
      } else {
        huntStatus.textContent =
          `A whisper found — ${3 - current.whispers} more hiding in the shimmer.`;
      }
    });
  });

  document.querySelectorAll('.hotspot.glimmer').forEach((hotspot) => {
    activateHotspot(hotspot, () => {
      const current = progress();

      if (current.stars >= 5) {
        secretBox.style.display = 'block';
        huntStatus.textContent = 'All secrets found! 🎉';
      } else {
        huntStatus.textContent =
          `Starlight caught — ${5 - current.stars} more glimmers.`;
      }
    });
  });

  // Restore what this phone already found, then merge the shared record.
  state.found.forEach((id) => {
    if (WHISPERS.includes(id) || STARS.includes(id)) {
      markFound(id);
    }
  });

  renderCounts();

  if (progress().whispers >= 3) {
    riddleCard.style.display = 'block';
  }

  if (progress().riddleSolved) {
    revealStage3();
  }

  fetch(
    '/api/question-room?view=discoveries&user=' + encodeURIComponent(user),
    { cache: 'no-store' }
  )
    .then((res) => res.json())
    .then((json) => {
      const fresh = [];

      (json.found || []).forEach((id) => {
        const clean = String(id);

        if (!found.has(clean)) {
          found.add(clean);
          fresh.push(clean);

          if (WHISPERS.includes(clean) || STARS.includes(clean)) {
            markFound(clean);
          }
        }
      });

      if (fresh.length) {
        persist();
      }

      if (progress().whispers >= 3) {
        riddleCard.style.display = 'block';
      }

      if (progress().riddleSolved) {
        revealStage3();
      }

      renderCounts();
    })
    .catch(() => {
      // Offline or preview — the local copy is the fallback.
    });

  document.getElementById('riddleHintBtn').addEventListener('click', () => {
    document.getElementById('riddleHint').hidden = false;
  });

  async function tryRiddle() {
    const guess = (riddleAnswer.value || '').trim();
    if (!guess) return;

    if (isRiddleAnswer(guess)) {
      found.add('riddle');
      await saveFound('riddle');

      huntStatus.textContent = 'The riddle opens… the starlight wakes. ✨';
      revealStage3();
    } else {
      huntStatus.textContent = 'Not quite — listen to the whispers again.';
      riddleAnswer.select();
    }
  }

  document.getElementById('riddleSubmit').addEventListener('click', tryRiddle);

  riddleAnswer.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      tryRiddle();
    }
  });

  renderJourneySection();

  window.addEventListener('storage', (event) => {
    if (event.key === JOURNEY_KEY) {
      renderJourneySection();
    }
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSecretsPage);
  } else {
    initSecretsPage();
  }
}
