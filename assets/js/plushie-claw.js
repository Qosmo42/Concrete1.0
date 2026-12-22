// Plushie claw machine — move the claw, drop it, and try to grab a plushie
// for your shelf. Free plays, no timer. Your collection saves on this
// device (per user); catches earn tokens through the same playful-award
// route the other games use, and that call just fails quietly on preview.
// Rebuilt by Claude 2026-12-15 (fresh chat, bot account): pile/drop/refill
// flaws fixed, keyboard + drag-to-aim added. Head adapted to the rebuilt
// site pattern; tokens use the local playful-award pattern (there is no
// shared tokens.js module).

export const PLUSHIES = [
  { id: 'teddy', name: 'Teddy', emoji: '🧸', rare: false },
  { id: 'bunny', name: 'Bunny', emoji: '🐰', rare: false },
  { id: 'frog', name: 'Frog', emoji: '🐸', rare: false },
  { id: 'panda', name: 'Panda', emoji: '🐼', rare: false },
  { id: 'cat', name: 'Cat', emoji: '🐱', rare: false },
  { id: 'fox', name: 'Fox', emoji: '🦊', rare: false },
  { id: 'penguin', name: 'Penguin', emoji: '🐧', rare: false },
  { id: 'koala', name: 'Koala', emoji: '🐨', rare: false },
  { id: 'duck', name: 'Duck', emoji: '🦆', rare: false },
  { id: 'dino', name: 'Dino', emoji: '🦕', rare: false },
  { id: 'unicorn', name: 'Unicorn', emoji: '🦄', rare: true },
  { id: 'golden-teddy', name: 'Golden Teddy', emoji: '🧸', rare: true },
];

export const RARE_IDS = PLUSHIES.filter((p) => p.rare).map((p) => p.id);
export const PLUSHIE_IDS = PLUSHIES.map((p) => p.id);

const COMMON_PLUSHIES = PLUSHIES.filter((p) => !p.rare);

export const STORAGE_KEY = 'charlotte-plushies';
export const SHELF_KEY = 'charlotte-plushie-shelf';
export const SHELF_VERSION_KEY = 'charlotte-plushie-shelf-version';
export const CURRENT_SHELF_VERSION = 1;
export const RARE_TOKEN_REWARD = 5;
export const TOKEN_REWARD = 1;
export const IDLE_MS = 12000;
export const MAX_PLUSHIES_ON_PILE = 8;
export const MIN_PLUSHIES_ON_PILE = 5;
export const REFILL_MESSAGE = 'Fresh pile!';
export const CLAW_Y = 62;
export const HINT_MESSAGE = 'Hold ◀ or ▶ to move the claw — or tap the glass — then hit DROP!';

const MIN_GAP = 13;
const CABLE_HOME = '34px';
const CABLE_DROPPED = '210px';

function findSpot(taken, random) {
  for (let guard = 0; guard < 300; guard += 1) {
    const x = 6 + random() * 80;
    const y = 36 + random() * 52;
    if (taken.every((p) => Math.hypot(p.x - x, p.y - y) > MIN_GAP)) return { x, y };
  }
  return null;
}

function makeItem(spot, index, random) {
  return { id: `${index}-${Math.floor(random() * 1e9)}`, plushie: randomPlushie(random), x: spot.x, y: spot.y };
}

export function createPile(random = Math.random) {
  const count = MIN_PLUSHIES_ON_PILE + Math.floor(random() * 4);
  const pile = [];
  while (pile.length < count) {
    const spot = findSpot(pile, random);
    if (!spot) break;
    pile.push(makeItem(spot, pile.length, random));
  }
  return pile;
}

/** Adds new plushies (never overlapping) until the pile has `min` items; never exceeds the maximum. */
export function topUpPile(pile, random = Math.random, min = MIN_PLUSHIES_ON_PILE) {
  const next = [...pile];
  const target = Math.min(min, MAX_PLUSHIES_ON_PILE);
  while (next.length < target) {
    const spot = findSpot(next, random);
    if (!spot) break;
    next.push(makeItem(spot, next.length, random));
  }
  return next;
}

export function randomPlushie(random = Math.random) {
  if (random() < 0.03) return getPlushieById('unicorn');
  if (random() < 0.03) return getPlushieById('golden-teddy');
  return COMMON_PLUSHIES[Math.floor(random() * COMMON_PLUSHIES.length)];
}

export function tokenRewardFor(plushie) {
  return plushie.rare ? RARE_TOKEN_REWARD : TOKEN_REWARD;
}

export function gripChanceFor(distance) {
  if (distance <= 6) return 1;
  if (distance <= 12) return 0.75;
  if (distance <= 18) return 0.45;
  if (distance <= 24) return 0.2;
  return 0;
}

/** Finds the pile item nearest the claw. `item` is the pile entry, `plushie` its catalogue entry. */
export function pickPlushie(pile, clawX, clawY) {
  let best = null;
  let bestDistance = Infinity;
  for (const item of pile) {
    const distance = Math.hypot(item.x - clawX, item.y - clawY);
    if (distance < bestDistance) { bestDistance = distance; best = item; }
  }
  if (!best) return null;
  return { item: best, plushie: best.plushie, distance: bestDistance, chance: gripChanceFor(bestDistance) };
}

export function shouldHold(distance, random = Math.random) {
  const chance = gripChanceFor(distance);
  if (chance <= 0) return false;
  if (chance >= 1) return true;
  return random() < chance;
}

export function getPlushieById(id) {
  return PLUSHIES.find((p) => p.id === id) || null;
}

export function plushiesFromShelf(shelf) {
  if (!Array.isArray(shelf)) return [];
  return shelf.map((entry) => {
    const plushie = entry && getPlushieById(entry.id);
    if (!plushie || typeof entry.count !== 'number' || entry.count <= 0) return null;
    return { id: entry.id, name: plushie.name, emoji: plushie.emoji, rare: plushie.rare, count: Math.floor(entry.count) };
  }).filter(Boolean);
}

export function updateShelf(shelf, plushieId) {
  if (shelf.some((e) => e.id === plushieId)) {
    return shelf.map((e) => (e.id === plushieId ? { ...e, count: e.count + 1 } : e));
  }
  return [...shelf, { id: plushieId, count: 1 }];
}

export function applyCatch(shelf, plushieId) {
  const updated = updateShelf(shelf, plushieId);
  const plushie = getPlushieById(plushieId);
  return { shelf: updated, reward: plushie ? tokenRewardFor(plushie) : 0 };
}

export function loadShelf() {
  try {
    const raw = localStorage.getItem(SHELF_KEY);
    if (!raw) return [];
    if (localStorage.getItem(SHELF_VERSION_KEY) !== String(CURRENT_SHELF_VERSION)) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => e && typeof e.id === 'string' && typeof e.count === 'number' && e.count > 0 && getPlushieById(e.id))
      .map((e) => ({ id: e.id, count: Math.floor(e.count) }));
  } catch { return []; }
}

export function saveShelf(shelf) {
  try {
    localStorage.setItem(SHELF_KEY, JSON.stringify(shelf));
    localStorage.setItem(SHELF_VERSION_KEY, String(CURRENT_SHELF_VERSION));
  } catch { /* ignore */ }
}

export function loadPlushies() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => typeof id === 'string' && getPlushieById(id));
  } catch { return []; }
}

export function savePlushies(ids) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch { /* ignore */ }
}

export function migratePlushiesToShelf() {
  const legacy = loadPlushies();
  if (!legacy.length) return null;
  const shelf = legacy.reduce((acc, id) => updateShelf(acc, id), []);
  saveShelf(shelf);
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  return shelf;
}

export function loadLegacyPlushies() { return loadPlushies(); }

export function shelfTotal(shelf) { return shelf.reduce((sum, e) => sum + e.count, 0); }
export function shelfUnique(shelf) { return shelf.length; }

export function clawGameState() {
  return { clawX: 50, pile: createPile(), busy: false, lastInteraction: Date.now() };
}

export function clampClaw(x) { return Math.max(4, Math.min(96, x)); }

export function clawPositionFromEvent(event, rect) {
  return clampClaw(((event.clientX - rect.left) / rect.width) * 100);
}

export function moveClaw(state, direction, step = 6) {
  state.clawX = clampClaw(state.clawX + direction * step);
  state.lastInteraction = Date.now();
  return state.clawX;
}

export function clawYFromPercent(percent) {
  return (percent / 100) * 320;
}

/* ---------- Page wiring (browser only) ---------- */

function init() {
  if (!localStorage.getItem('charlotte-user')) { location.href = 'login.html'; return; }

  const $ = (id) => document.getElementById(id);
  const machine = $('clawMachine');
  const pileEl = $('clawPile');
  const assemblyEl = $('clawAssembly');
  const cableEl = $('clawCable');
  const heldEl = $('clawHeld');
  const statusEl = $('clawStatus');
  const totalEl = $('clawTotal');
  const uniqueEl = $('clawUnique');
  const tokenEl = $('tokenCount');
  const shelfEl = $('clawShelf');
  const dropBtn = $('clawDrop');
  const leftBtn = $('clawLeft');
  const rightBtn = $('clawRight');
  const refillBtn = $('clawRefill');

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, reduceMotion ? 0 : ms));

  const user = (localStorage.getItem('charlotte-user') || 'Unknown').trim() || 'Unknown';

  let shelf = loadShelf();
  if (!shelf.length) shelf = migratePlushiesToShelf() || shelf;
  const state = clawGameState();
  let holdTimer = null;
  let statusTimer = null;

  // Tokens — same playful-award route the other games use (there is no
  // shared tokens.js module). Awards are counted locally, then flushed
  // to the room in one POST; the call just fails quietly on preview.
  let tokenBalance = 0;
  let pendingTokens = 0;
  let flushTimer = null;

  const renderTokens = () => { tokenEl.textContent = String(tokenBalance); };
  const getTokens = () => tokenBalance;

  function flushTokens() {
    if (pendingTokens <= 0) return;
    const amount = pendingTokens;
    pendingTokens = 0;
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    fetch('/api/question-room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'playful-award', user, amount: Math.min(amount, 50) }) })
      .then((r) => r.json())
      .then((j) => { if (j && j.state) { tokenBalance = (j.state.tokens && j.state.tokens[user]) || 0; renderTokens(); } })
      .catch(() => { pendingTokens += amount; });
  }

  function addTokens(n) {
    tokenBalance += n;
    pendingTokens += n;
    renderTokens();
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flushTokens, 800);
  }

  function loadTokens() {
    fetch('/api/question-room?view=playful-state', { cache: 'no-store' })
      .then((r) => r.json())
      .then((s) => { tokenBalance = (s.tokens && s.tokens[user]) || 0; renderTokens(); })
      .catch(() => {});
  }
  window.addEventListener('beforeunload', flushTokens);

  const positionAssembly = () => { assemblyEl.style.left = `${state.clawX}%`; };

  function setStatus(message) {
    statusEl.textContent = message;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.textContent = HINT_MESSAGE; }, 3000);
  }

  function setBusy(busy) {
    state.busy = busy;
    dropBtn.disabled = busy;
    refillBtn.disabled = busy;
  }

  function renderPile() {
    pileEl.replaceChildren(...state.pile.map((item, i) => {
      const el = document.createElement('div');
      el.className = 'claw-plushie' + (item.plushie.rare ? ' rare' : '');
      el.textContent = item.plushie.emoji;
      el.style.left = `${item.x}%`;
      el.style.top = `${item.y}%`;
      el.style.transform = `translate(-50%, -50%) rotate(${((i * 37) % 30) - 15}deg)`;
      el.dataset.itemId = item.id;
      el.dataset.plushieId = item.plushie.id;
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', item.plushie.name);
      return el;
    }));
  }

  function renderShelf() {
    const items = plushiesFromShelf(shelf);
    totalEl.textContent = String(shelfTotal(shelf));
    uniqueEl.textContent = `${shelfUnique(shelf)} of ${PLUSHIES.length}`;
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'claw-shelf-empty';
      empty.textContent = 'No plushies yet — win one and it will live here!';
      shelfEl.replaceChildren(empty);
      return;
    }
    shelfEl.replaceChildren(...items.map((item) => {
      const card = document.createElement('div');
      card.className = 'claw-shelf-item' + (item.rare ? ' rare' : '');
      const parts = [['claw-shelf-emoji', item.emoji], ['claw-shelf-name', item.name], ['claw-shelf-count', `×${item.count}`]].map(([cls, text]) => {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = text;
        return span;
      });
      card.append(...parts);
      return card;
    }));
  }

  async function dropClaw() {
    if (state.busy) return;
    setBusy(true);
    state.lastInteraction = Date.now();
    try {
      setStatus('Dropping…');
      cableEl.style.height = CABLE_DROPPED;
      await wait(900);
      const target = pickPlushie(state.pile, state.clawX, CLAW_Y);
      if (!target) {
        await wait(500);
        cableEl.style.height = CABLE_HOME;
        setStatus('The pile is empty — refill it!');
        return;
      }
      if (!shouldHold(target.distance)) {
        await wait(500);
        cableEl.style.height = CABLE_HOME;
        setStatus('So close — it slipped away!');
        return;
      }
      const { item, plushie } = target;
      const el = pileEl.querySelector(`[data-item-id="${item.id}"]`);
      heldEl.textContent = plushie.emoji;
      heldEl.style.opacity = '1';
      if (el) el.style.opacity = '0';
      setStatus(`Grabbed the ${plushie.name}! Lifting…`);
      await wait(700);
      cableEl.style.height = CABLE_HOME;
      await wait(900);

      state.pile = state.pile.filter((p) => p.id !== item.id);
      const result = applyCatch(shelf, plushie.id);
      shelf = result.shelf;
      saveShelf(shelf);
      addTokens(result.reward);
      heldEl.style.opacity = '0';
      heldEl.textContent = '';
      setStatus(plushie.rare
        ? `✨ Rare! ${plushie.name} caught — +${result.reward} tokens!`
        : `${plushie.name} caught! +${result.reward} token${result.reward === 1 ? '' : 's'}!`);
      if (state.pile.length < 3) state.pile = topUpPile(state.pile);
      renderTokens();
      renderShelf();
      renderPile();
    } finally {
      cableEl.style.height = CABLE_HOME;
      setBusy(false);
      state.lastInteraction = Date.now();
    }
  }

  function refillPile() {
    if (state.busy) return;
    state.pile = createPile();
    state.lastInteraction = Date.now();
    renderPile();
    setStatus(REFILL_MESSAGE);
  }

  function moveClawBy(direction) {
    if (state.busy) return;
    moveClaw(state, direction);
    positionAssembly();
  }

  function stopHold() { clearInterval(holdTimer); holdTimer = null; }
  function startHold(direction) {
    stopHold();
    if (state.busy) return;
    moveClawBy(direction);
    holdTimer = setInterval(() => moveClawBy(direction), 90);
  }

  function bindHold(btn, direction) {
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); startHold(direction); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => btn.addEventListener(type, stopHold));
  }

  function aimAt(event) {
    if (state.busy) return;
    state.clawX = clawPositionFromEvent(event, machine.getBoundingClientRect());
    state.lastInteraction = Date.now();
    positionAssembly();
  }

  bindHold(leftBtn, -1);
  bindHold(rightBtn, 1);
  dropBtn.addEventListener('click', dropClaw);
  refillBtn.addEventListener('click', refillPile);
  machine.addEventListener('pointerdown', (event) => {
    aimAt(event);
    try { machine.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  });
  machine.addEventListener('pointermove', (event) => { if (event.buttons) aimAt(event); });
  machine.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveClawBy(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); moveClawBy(1); }
    else if (event.key === 'ArrowDown' || event.key === ' ' || event.key === 'Enter') { event.preventDefault(); dropClaw(); }
  });
  window.addEventListener('blur', stopHold);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopHold(); });

  setInterval(() => {
    if (!state.busy && Date.now() - state.lastInteraction > IDLE_MS && state.pile.length < MIN_PLUSHIES_ON_PILE) {
      state.pile = topUpPile(state.pile);
      state.lastInteraction = Date.now();
      renderPile();
    }
  }, 1000);

  renderPile();
  renderShelf();
  renderTokens();
  loadTokens();
  positionAssembly();
}

if (typeof document !== 'undefined' && document.getElementById('clawMachine')) init();
