// Our plant — a little plant Alex & Chloe grow together.
// Each of them can water it once a day; every water helps it grow.
// Pure helpers are exported so tests can check the stages without a DOM.
//
// The plant never wilts and never dies: if nobody waters it for a
// while it just waits patiently. No guilt, no pressure.

export const STAGES = [
  { at: 0, emoji: '🌱', name: 'A tiny seed', blurb: 'Just planted, waiting for its first drink.' },
  { at: 1, emoji: '🌱', name: 'First sprout', blurb: 'A little green shoot poking out. Hello, world!' },
  { at: 3, emoji: '🌿', name: 'Little leaves', blurb: 'Leaves! It is officially a plant now.' },
  { at: 6, emoji: '🪴', name: 'Growing strong', blurb: 'Standing tall in its pot, soaking up the love.' },
  { at: 10, emoji: '🌷', name: 'First buds', blurb: 'Something is blooming. Can you see it?' },
  { at: 15, emoji: '🌸', name: 'In full bloom', blurb: 'Flowers! All that watering paid off.' },
  { at: 25, emoji: '🌻', name: 'Tall and sunny', blurb: 'A happy sunflower, taller than both of us (almost).' }
];

export const LOCAL_KEY = 'our-plant-local';

// Which stage a number of waters puts the plant in, plus the next
// stage (null once it is fully grown) and progress toward it, 0–1.
export function stageFor(waters) {
  const total = Math.max(0, Math.floor(Number(waters) || 0));
  let index = 0;
  for (let i = 0; i < STAGES.length; i++) {
    if (total >= STAGES[i].at) index = i;
  }
  const stage = STAGES[index];
  const next = index + 1 < STAGES.length ? STAGES[index + 1] : null;
  const progress = next ? (total - stage.at) / (next.at - stage.at) : 1;
  return { stage, next, progress, index };
}

// Whole days since the plant was planted (Perth dates, YYYY-MM-DD).
export function daysGrowing(plantedAt, today) {
  const start = Date.parse(plantedAt + 'T00:00:00+08:00');
  const end = Date.parse(today + 'T00:00:00+08:00');
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / 86400000));
}

// Today's date in Perth, as YYYY-MM-DD.
export function perthToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function defaultState(today) {
  return { name: '', plantedAt: today || perthToday(), totalWaters: 0, lastWatered: {}, log: [] };
}

export function normalizeState(raw, today) {
  const state = defaultState(today);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (typeof raw.name === 'string') state.name = raw.name;
  if (typeof raw.plantedAt === 'string' && raw.plantedAt) state.plantedAt = raw.plantedAt;
  if (Number.isFinite(raw.totalWaters) && raw.totalWaters >= 0) {
    state.totalWaters = Math.floor(raw.totalWaters);
  }
  if (raw.lastWatered && typeof raw.lastWatered === 'object') {
    for (const person of ['Alex', 'Chloe', 'dev']) {
      if (typeof raw.lastWatered[person] === 'string') state.lastWatered[person] = raw.lastWatered[person];
    }
  }
  if (Array.isArray(raw.log)) {
    state.log = raw.log.filter(e => e && typeof e.by === 'string' && typeof e.at === 'string');
  }
  return state;
}

export function hasWateredToday(state, user, today) {
  return Boolean(state && state.lastWatered && state.lastWatered[user] === today);
}

// Friendly line for who has watered today.
export function wateredLine(state, today) {
  const alex = hasWateredToday(state, 'Alex', today);
  const chloe = hasWateredToday(state, 'Chloe', today);
  const dev = hasWateredToday(state, 'dev', today);
  if (alex && chloe) return 'Both of you watered today — the plant is very happy 💧💧' + (dev ? ' (dev watered too)' : '');
  if (alex) return 'Alex watered today — Chloe, your turn! 💧' + (dev ? ' (dev watered too)' : '');
  if (chloe) return 'Chloe watered today — Alex, your turn! 💧' + (dev ? ' (dev watered too)' : '');
  if (dev) return 'dev watered today — the plant is waiting for Alex and Chloe 🌱';
  return 'Nobody has watered yet today — the plant is waiting patiently 🌱';
}

if (typeof document !== 'undefined') {
  (function () {
    var user = (localStorage.getItem('charlotte-user') || 'Unknown').trim() || 'Unknown';
    var today = perthToday();

    var plantEl = document.getElementById('plantEmoji');
    var stageEl = document.getElementById('plantStage');
    var blurbEl = document.getElementById('plantBlurb');
    var nameEl = document.getElementById('plantName');
    var progressEl = document.getElementById('plantProgress');
    var progressLabelEl = document.getElementById('plantProgressLabel');
    var waterBtn = document.getElementById('waterBtn');
    var wateredEl = document.getElementById('wateredLine');
    var statsEl = document.getElementById('plantStats');
    var statusEl = document.getElementById('plantStatus');
    var noteEl = document.getElementById('previewNote');
    var renameForm = document.getElementById('renameForm');
    var renameInput = document.getElementById('renameInput');
    var renameBtn = document.getElementById('renameBtn');

    var state = defaultState(today);
    var demoMode = false;
    // Last-known first: the saved plant paints immediately, then the
    // live fetch refreshes it. The panel never sits on "Loading…".
    var localState = loadLocal();
    if (localState) state = localState;
    var offlineNoteEl = document.getElementById('plantOfflineNote');
    render();

    function saveLocal() {
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (e) {}
    }

    function loadLocal() {
      try {
        var raw = localStorage.getItem(LOCAL_KEY);
        return raw ? normalizeState(JSON.parse(raw), today) : null;
      } catch (e) {
        return null;
      }
    }

    function render() {
      var info = stageFor(state.totalWaters);
      if (plantEl) plantEl.textContent = info.stage.emoji;
      if (stageEl) stageEl.textContent = info.stage.name;
      if (blurbEl) blurbEl.textContent = info.stage.blurb;
      if (nameEl) nameEl.textContent = state.name ? '“' + state.name + '”' : 'Our little plant';
      if (progressEl) progressEl.style.width = Math.round(info.progress * 100) + '%';
      if (progressLabelEl) {
        progressLabelEl.classList.remove('is-loading');
        progressLabelEl.textContent = info.next
          ? state.totalWaters + ' waters · ' + (info.next.at - state.totalWaters) + ' more to ' + info.next.name.toLowerCase()
          : state.totalWaters + ' waters · fully grown! 🌻';
      }
      if (wateredEl) { wateredEl.classList.remove('is-loading'); wateredEl.textContent = wateredLine(state, today); }
      if (statsEl) {
        statsEl.textContent = 'Planted ' + state.plantedAt + ' · growing for ' + daysGrowing(state.plantedAt, today) +
          (daysGrowing(state.plantedAt, today) === 1 ? ' day' : ' days') + ' · ' + state.totalWaters +
          (state.totalWaters === 1 ? ' water' : ' waters') + ' so far';
      }
      if (waterBtn) {
        var mine = hasWateredToday(state, user, today);
        waterBtn.disabled = mine || user === 'Unknown';
        waterBtn.textContent = user === 'Unknown'
          ? 'Sign in to water'
          : mine ? '💧 Watered today ✓' : '💧 Water the plant';
      }
      if (renameInput && document.activeElement !== renameInput) renameInput.value = state.name || '';
    }

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    }

    async function loadState() {
      try {
        var res = await fetch('/api/plant', { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Plant API unavailable (' + res.status + ')');
        var data = await res.json();
        if (data.error) throw new Error(data.error);
        state = normalizeState(data, today);
        saveLocal();
        demoMode = false;
        if (offlineNoteEl) offlineNoteEl.hidden = true;
        if (noteEl) noteEl.style.display = 'none';
      } catch (e) {
        // Previews have no GitHub token, so the shared plant cannot
        // load there: fall back to a per-device plant so the page
        // still works to try out, and say so plainly.
        demoMode = true;
        state = loadLocal() || defaultState(today);
        if (offlineNoteEl) offlineNoteEl.hidden = !localState || Boolean(window.__couplesPreviewBypass);
        if (noteEl) noteEl.style.display = 'block';
      }
      render();
    }

    async function water() {
      if (hasWateredToday(state, user, today) || user === 'Unknown') return;
      waterBtn.disabled = true;
      setStatus('Watering… 💧');
      if (demoMode) {
        state.totalWaters += 1;
        state.lastWatered[user] = today;
        state.log.push({ by: user, at: new Date().toISOString() });
        saveLocal();
        render();
        setStatus('Splish splash! The plant loved that. (Saved on this device only — the shared plant lives on the live site.)');
        return;
      }
      try {
        var res = await fetch('/api/plant', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'water', user: user })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Could not water the plant');
        state = normalizeState(data, today);
        saveLocal();
        render();
        setStatus('Splish splash! The plant loved that. 💧');
      } catch (e) {
        setStatus(e.message || 'Could not water the plant — try again.');
        render();
      }
    }

    async function rename(name) {
      var clean = (name || '').trim();
      if (!clean || clean.length > 30) {
        setStatus('Give the plant a name, up to 30 characters.');
        return;
      }
      if (demoMode) {
        state.name = clean;
        saveLocal();
        render();
        setStatus('The plant is now called “' + clean + '”. (Saved on this device only.)');
        return;
      }
      try {
        var res = await fetch('/api/plant', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'rename', user: user, name: clean })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Could not rename the plant');
        state = normalizeState(data, today);
        saveLocal();
        render();
        setStatus('The plant is now called “' + clean + '”. 🪴');
      } catch (e) {
        setStatus(e.message || 'Could not rename the plant — try again.');
      }
    }

    if (waterBtn) waterBtn.addEventListener('click', water);
    if (renameForm) {
      renameForm.addEventListener('submit', function (e) {
        e.preventDefault();
        rename(renameInput.value);
      });
    }
    if (renameBtn) renameBtn.addEventListener('click', function () { rename(renameInput.value); });

    loadState();
  })();
}
