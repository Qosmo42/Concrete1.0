// MODEL RADAR — front-end controller (vanilla ES modules, no build step).
import {
  renderScatter, renderScatterTable, renderMonthly, renderMonthlyTable,
  renderPriceBars, renderPriceBarsTable, renderHeatmap, renderHeatmapTable,
  renderPlatformBars, renderPlatformBarsTable,
  fmtUsd, fmtInt, fmtCtx, fmtContextFull, capSupported, hideTip,
} from './charts.js';

// ---------------------------------------------------------------------------
// Constants + state
// ---------------------------------------------------------------------------
const VIEWS = ['overview', 'models', 'platforms', 'compare', 'sources'];
const MAX_COMPARE = 4;
const PAGE_SIZE_MODELS = 36;
const PAGE_SIZE_PLATFORMS = 24;
const NEW_WINDOW_DAYS = 21;
const SEL_KEY = 'modelRadar.compare.v1';
// Runtime config comes from ./config.js: local server = live API + SSE; static export = snapshot JSON polling.
const CFG = Object.assign({ static: false, dataUrl: '/api/models', statusUrl: '/api/status', refreshUrl: '/api/refresh', eventsUrl: '/api/events' }, window.RADAR_CONFIG || {});
const STATIC = Boolean(CFG.static);
// Static hosts (GitHub Pages CDN) cache files for ~10 min; a per-request query string keeps snapshot polls fresh.
function dataUrlBust() {
  if (!STATIC) return CFG.dataUrl;
  return CFG.dataUrl + (CFG.dataUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CAP_FILTERS = [
  { key: 'image', label: 'Vision', icon: 'image' },
  { key: 'pdf', label: 'PDF', icon: 'file' },
  { key: 'audio', label: 'Audio', icon: 'audio' },
  { key: 'video', label: 'Video', icon: 'video' },
  { key: 'reasoning', label: 'Reasoning', icon: 'spark' },
  { key: 'tools', label: 'Tools', icon: 'tools' },
  { key: 'structured', label: 'Structured', icon: 'braces' },
  { key: 'open', label: 'Open weights', icon: 'unlock' },
];

const CAT_LABEL = { router: 'Router / Gateway', cloud: 'Cloud / Inference', 'first-party': 'First-party API' };
const CAT_COLOR = { router: '#818cf8', cloud: '#22d3ee', 'first-party': '#fbbf24' };
const CAT_ICON = { router: 'layers', cloud: 'server', 'first-party': 'cpu' };

const AA_LABELS = {
  intelligence: 'Intelligence Index',
  codingAgent: 'Coding Agent Index',
  coding: 'Coding Index',
  agentic: 'Agentic Index',
  engineering: 'Engineering Index',
  cyber: 'Cyber Index',
  finance: 'Finance & Accounting Index',
  strategy: 'Strategy & Ops Index',
  legal: 'Legal Index',
  healthcare: 'Healthcare Index',
  economics: 'Economics Index',
  decision: 'Decision Index',
  multilingual: 'Multilingual Index',
  openness: 'Openness Index',
};
const VARIANT_LABEL = { standard: 'Standard', batch: 'Batch', free: 'Free tier', tee: 'TEE' };

const state = {
  meta: null,
  models: [],
  labs: [],
  platforms: [],
  view: 'overview',
  edition: 'free',
  filters: { q: '', labs: new Set(), caps: new Set(), price: 'all' },
  sort: 'newest',
  layout: 'cards',
  shown: PAGE_SIZE_MODELS,
  slice: [],
  selected: [],
  detail: null,
  platformDetail: null,
  drawerPlatAll: false,
  drawerScroll: 0,
  lastFocus: null,
  chartMode: { scatter: 'chart', monthly: 'chart', price: 'chart', heat: 'chart', platforms: 'chart' },
  plat: { q: '', cat: 'all', sort: 'matched', shown: PAGE_SIZE_PLATFORMS },
  modelById: new Map(),
  platformById: new Map(),
  booted: false,
  sseOk: false,
  pollOk: true,
  refreshing: false,
  receivedAt: 0,
};

let railEl = null;
let railBound = false;
let loadSeq = 0;
let searchTimer = null;
let platSearchTimer = null;
let resizeTimer = null;

// ---------------------------------------------------------------------------
// Tiny DOM + format helpers
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const escAttr = esc;
const ico = (name, cls = '') => `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

function safeHref(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : null;
}

function initials(name) {
  const words = String(name || '?').replace(/[·&/]/g, ' ').split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  const w = words[0] || '?';
  const parts = w.match(/[A-Z][a-z0-9]*/g);
  if (parts && parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return w.slice(0, 2).toUpperCase();
}

function avatarHtml({ name, color, size = '' }) {
  return `<span class="avatar ${size}" style="--co:${escAttr(color || '#38bdf8')}" aria-hidden="true">${esc(initials(name))}</span>`;
}
function companyAvatar(m, size = '') {
  return avatarHtml({ name: m.companyName, color: m.companyColor, size });
}

function fmtDate(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
function fmtShortDate(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
function fmtCutoff(v) {
  if (!v) return '—';
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (!m) return s;
  const mi = Number(m[2]) - 1;
  if (mi < 0 || mi > 11) return s;
  if (/^\d{4}-\d{2}$/.test(s)) return `${MONTHS[mi]} ${m[1]}`;
  return fmtDate(s);
}
function fmtTimeLocal(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' local';
}
function relTime(iso) {
  const t = Date.parse(iso);
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago';
  if (s < 86400 * 30) return Math.round(s / 86400) + 'd ago';
  return fmtShortDate(iso);
}
function newestTs(m) {
  return Math.max(Date.parse(m.listedAt) || 0, Date.parse(m.releaseDate) || 0);
}
function isNewModel(m) {
  const now = Date.now();
  const t = newestTs(m);
  return t > 0 && now - t <= NEW_WINDOW_DAYS * 86400000 && t <= now + 2 * 86400000;
}
function pct(part, total) { return total > 0 ? Math.round((part / total) * 100) : 0; }
function medianArr(arr) {
  const a = arr.filter(v => typeof v === 'number' && Number.isFinite(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
function blendedPrice(m) {
  const i = m.pricing.input, o = m.pricing.output;
  if (typeof i !== 'number' || typeof o !== 'number') return null;
  return (3 * i + o) / 4;
}
const byId = id => state.modelById.get(id);

// ---------------------------------------------------------------------------
// Editions: FREE (zero-cost models + free-tier offers) vs BEST (AA leaders)
// ---------------------------------------------------------------------------
const EDITION_KEY = 'modelRadar.edition.v4';
const DEFAULT_EDITION = 'all';
const EDITION_META = {
  all: {
    label: 'ALL',
    badge: 'ALL MODELS · FULL CATALOG',
    lede: 'Track pricing, context, benchmarks and exactly what each model supports — text, image, PDF, audio, video, reasoning and tools — across every model maker and the platforms that serve them, including OpenRouter, Kilo Gateway and Vercel AI Gateway.',
  },
  free: {
    label: 'FREE TIER',
    badge: 'FREE TIER EDITION · ZERO-COST MODELS',
    lede: 'Every zero-cost model and free-tier offer in the catalog — pricing variants, modalities, reasoning, context and the platforms that carry them — refreshed live. No key, no usage fees.',
  },
  best: {
    label: 'BEST',
    badge: 'BEST MODELS EDITION · INTELLIGENCE LEADERS',
    lede: 'The strongest measured models on the Artificial Analysis Intelligence Index — pricing, context, modalities, reasoning, benchmarks and the platforms that serve them — refreshed live.',
  },
};
function loadEdition() {
  try {
    const e = localStorage.getItem(EDITION_KEY);
    return Object.prototype.hasOwnProperty.call(EDITION_META, e) ? e : DEFAULT_EDITION;
  } catch { return 'all'; }
}
function saveEdition(e) {
  try { localStorage.setItem(EDITION_KEY, e); } catch { /* ignore */ }
}
function freeVariantCount(m) { return (m.variants || []).filter(v => v.free).length; }
function isFreeModel(m) { return Boolean(m.pricing && m.pricing.free) || freeVariantCount(m) > 0; }
function intelOf(m) {
  const a = m && m.benchmarks && m.benchmarks.aa;
  return a && typeof a.intelligence === 'number' ? a.intelligence : null;
}
function valueScore(m) {
  const b = blendedPrice(m), i = intelOf(m);
  return (i !== null && b !== null && b > 0) ? i / b : null;
}
function capCount(m) {
  const c = m.caps || {};
  let n = 0;
  for (const k of Object.keys(c)) if (c[k]) n++;
  return n;
}
function editionScope() {
  if (state.edition === 'all') return state.models;
  if (state.edition === 'best') return state.models.filter(m => intelOf(m) !== null);
  return state.models.filter(isFreeModel);
}
function editionMeta() { return EDITION_META[state.edition] || EDITION_META.all; }

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
function toast(html, opts = {}) {
  const root = $('#toastRoot');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html + (opts.action ? `<button type="button">${esc(opts.action)}</button>` : '');
  let closed = false;
  const dismiss = () => {
    if (closed) return; closed = true;
    el.classList.add('out');
    setTimeout(() => el.remove(), 280);
  };
  if (opts.action) {
    const b = el.querySelector('button');
    if (b) b.addEventListener('click', () => { try { if (opts.onAction) opts.onAction(); } finally { dismiss(); } });
  }
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(dismiss, opts.duration || 6500);
}

// ---------------------------------------------------------------------------
// Compare selection
// ---------------------------------------------------------------------------
function loadSelection() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEL_KEY) || '[]');
    if (Array.isArray(raw)) return raw.filter(x => typeof x === 'string').slice(0, MAX_COMPARE);
  } catch { /* ignore */ }
  return [];
}
function persistSelection() {
  try { localStorage.setItem(SEL_KEY, JSON.stringify(state.selected)); } catch { /* ignore */ }
}
function isSelected(id) { return state.selected.includes(id); }

function toggleCompare(id) {
  const m = byId(id);
  if (!m) return;
  const idx = state.selected.indexOf(id);
  if (idx >= 0) state.selected.splice(idx, 1);
  else {
    if (state.selected.length >= MAX_COMPARE) {
      toast(`${ico('info')} <b>Compare holds up to ${MAX_COMPARE} models.</b> Remove one to add another.`);
      return;
    }
    state.selected.push(id);
  }
  persistSelection();
  updateNav();
  updateTray();
  if (state.detail || state.platformDetail) {
    const sc = saveDrawerScroll();
    renderDrawer({ restoreScroll: sc });
  }
  if (state.view === 'compare') renderCompare();
  else renderCurrentView();
}

function clearSelection() {
  state.selected = [];
  persistSelection();
  updateNav();
  updateTray();
  if (state.detail) { const sc = saveDrawerScroll(); renderDrawer({ restoreScroll: sc }); }
  if (state.view === 'compare') renderCompare();
  else renderCurrentView();
}

function updateTray() {
  const tray = $('#cmpTray');
  const ids = state.selected;
  const n = ids.length;
  if (!n || state.view === 'compare') { tray.hidden = true; return; }
  tray.hidden = false;
  const models = ids.map(byId).filter(Boolean);
  let av = '';
  for (const m of models.slice(0, 3)) av += companyAvatar(m, 'sm');
  if (n > 3) av += `<span class="more">+${n - 3}</span>`;
  $('#cmpTrayAvatars').innerHTML = av;
  $('#cmpTrayTitle').textContent = `${n} model${n === 1 ? '' : 's'} selected`;
  $('#cmpTraySub').textContent = n === 1 ? 'Pick one more to compare' : (n >= MAX_COMPARE ? 'Maximum of 4 · ready to compare' : 'Ready · add up to ' + (MAX_COMPARE - n) + ' more');
  const go = $('#cmpGo');
  go.disabled = n < 2;
  $('#cmpGoLabel').textContent = n < 2 ? 'Pick one more' : `Compare ${n}`;
}

function updateNav() {
  $$('.nav-btn').forEach(b => {
    const on = b.dataset.nav === state.view;
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  const badge = $('#navCompareCount');
  const n = state.selected.length;
  badge.hidden = n === 0;
  badge.textContent = String(n);
}

// ---------------------------------------------------------------------------
// Editions
// ---------------------------------------------------------------------------
function updateEditionUI() {
  const ed = state.edition;
  for (const [id, val] of [['#edAll', 'all'], ['#edFree', 'free'], ['#edBest', 'best']]) {
    const btn = $(id);
    if (btn) { btn.classList.toggle('on', ed === val); btn.setAttribute('aria-pressed', String(ed === val)); }
  }
  const badge = $('#heroEdition');
  if (badge) badge.textContent = editionMeta().badge;
  const lede = $('#heroLede');
  if (lede) lede.textContent = editionMeta().lede;
  document.body.dataset.edition = ed;
  document.title = ed === 'best' ? 'Model Radar V4 — Best Models' : (ed === 'free' ? 'Model Radar V4 — Free Tier' : 'Model Radar V4 — Live AI Model Intelligence');
}

function applyEditionDefaults() {
  state.filters.price = 'all';
  state.sort = state.edition === 'free' ? 'free-value' : (state.edition === 'best' ? 'intel-desc' : 'newest');
  const ps = $('#priceSelect'); if (ps) ps.value = state.filters.price;
  const ss = $('#sortSelect'); if (ss) ss.value = state.sort;
  syncRailInputs();
}

function setEdition(e) {
  if (!EDITION_META[e] || state.edition === e) return;
  state.edition = e;
  saveEdition(e);
  updateEditionUI();
  applyEditionDefaults();
  initChartsGrid();
  state.shown = PAGE_SIZE_MODELS;
  state.plat.shown = PAGE_SIZE_PLATFORMS;
  renderCurrentView();
  const n = filteredModels().length;
  toast(`${ico('bolt')} <b>${editionMeta().label} edition active</b> — ${fmtInt(n)} model${n === 1 ? '' : 's'} in scope.`);
}

// ---------------------------------------------------------------------------
// Filtering + sorting
// ---------------------------------------------------------------------------
function filteredModels() {
  const q = state.filters.q.trim().toLowerCase();
  const labs = state.filters.labs, caps = state.filters.caps, price = state.filters.price;
  const out = [];
  const pool = editionScope();
  for (const m of pool) {
    if (labs.size && !labs.has(m.company)) continue;
    if (price === 'free' && !m.pricing.free) continue;
    if (price === 'paid' && m.pricing.free) continue;
    let ok = true;
    for (const k of caps) { if (!capSupported(m, k)) { ok = false; break; } }
    if (!ok) continue;
    if (q) {
      const hay = (m.name + ' ' + m.id + ' ' + m.companyName + ' ' + (m.description || '')).toLowerCase();
      if (!hay.includes(q)) continue;
    }
    out.push(m);
  }
  return sortModels(out);
}

function sortModels(list) {
  const arr = list.slice();
  const inf = v => (v === null || v === undefined || !Number.isFinite(v)) ? Number.POSITIVE_INFINITY : v;
  switch (state.sort) {
    case 'oldest': arr.sort((a, b) => newestTs(a) - newestTs(b) || a.name.localeCompare(b.name)); break;
    case 'intel-desc': arr.sort((a, b) => {
      const ai = a.benchmarks && a.benchmarks.aa && typeof a.benchmarks.aa.intelligence === 'number' ? a.benchmarks.aa.intelligence : -1;
      const bi = b.benchmarks && b.benchmarks.aa && typeof b.benchmarks.aa.intelligence === 'number' ? b.benchmarks.aa.intelligence : -1;
      return bi - ai || newestTs(b) - newestTs(a);
    }); break;
    case 'price-asc': arr.sort((a, b) => inf(a.pricing.input) - inf(b.pricing.input) || inf(a.pricing.output) - inf(b.pricing.output)); break;
    case 'price-desc': arr.sort((a, b) => (b.pricing.input ?? -1) - (a.pricing.input ?? -1) || b.createdEpoch - a.createdEpoch); break;
    case 'context-desc': arr.sort((a, b) => (b.context || 0) - (a.context || 0)); break;
    case 'name-asc': arr.sort((a, b) => a.name.localeCompare(b.name)); break;
    case 'free-value': arr.sort((a, b) => (Number(b.pricing.free) - Number(a.pricing.free)) || (freeVariantCount(b) - freeVariantCount(a)) || newestTs(b) - newestTs(a)); break;
    case 'best-value': arr.sort((a, b) => (valueScore(b) || 0) - (valueScore(a) || 0) || intelOf(b) - intelOf(a)); break;
    default: arr.sort((a, b) => newestTs(b) - newestTs(a) || b.createdEpoch - a.createdEpoch || a.name.localeCompare(b.name));
  }
  return arr;
}

function filterCount() {
  return state.filters.labs.size + state.filters.caps.size + (state.filters.price !== 'all' ? 1 : 0) + (state.filters.q.trim() ? 1 : 0);
}

function applyFilters() {
  state.shown = PAGE_SIZE_MODELS;
  state.plat.shown = PAGE_SIZE_PLATFORMS;
  updateRailBadges();
  renderCurrentView();
}

function resetFilters() {
  state.filters = { q: '', labs: new Set(), caps: new Set(), price: 'all' };
  state.sort = 'newest';
  const sel = $('#sortSelect'); if (sel) sel.value = 'newest';
  syncRailInputs();
  applyFilters();
}

// ---------------------------------------------------------------------------
// Filter rail (single element moved between Overview and Models hosts)
// ---------------------------------------------------------------------------
function buildRail() {
  if (railEl) return;
  railEl = document.createElement('div');
  railEl.className = 'filter-rail';
  railEl.id = 'filterRail';
  railEl.setAttribute('aria-label', 'Filter models');
  railEl.innerHTML = `
    <div class="filter-row">
      <div class="search-box" id="searchBox">
        ${ico('search')}
        <input id="modelSearch" type="search" placeholder="Search models, labs, ids…" autocomplete="off" spellcheck="false" aria-label="Search models">
        <button class="search-clear" id="searchClear" type="button" aria-label="Clear search">${ico('x')}</button>
      </div>
      <div class="labs-pop">
        <button class="filter-btn" id="labsBtn" type="button" aria-haspopup="true" aria-expanded="false">${ico('filter')} <span>Labs</span> <span class="badge" id="labsBadge" hidden>0</span> ${ico('chevron-down')}</button>
        <div class="labs-panel" id="labsPanel" role="group" aria-label="Filter by lab">
          <div class="labs-panel-head"><span>Model makers &amp; authors</span><button type="button" id="labsClear">Clear labs</button></div>
          <div id="labsList"></div>
        </div>
      </div>
      <label class="ctl-wrap"><span class="sr-only">Price filter</span>
        <select class="ctl" id="priceSelect">
          <option value="all">All pricing</option>
          <option value="free">Free models only</option>
          <option value="paid">Paid models only</option>
        </select>
      </label>
      <button class="clear-link" id="clearFilters" type="button" hidden>${ico('x')} Reset filters</button>
    </div>
    <div class="cap-row">
      <span class="filter-label">Supports</span>
      ${CAP_FILTERS.map(c => `<button class="chip-toggle" type="button" data-cap="${c.key}" aria-pressed="false">${ico(c.icon)} ${esc(c.label)}</button>`).join('')}
    </div>`;
  if (railBound) return;
  railBound = true;

  const search = $('#modelSearch', railEl);
  search.addEventListener('input', () => {
    const sb = $('#searchBox', railEl);
    sb.classList.toggle('has-val', search.value.length > 0);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.filters.q = search.value; applyFilters(); }, 150);
  });
  $('#searchClear', railEl).addEventListener('click', () => {
    search.value = ''; state.filters.q = '';
    $('#searchBox', railEl).classList.remove('has-val');
    applyFilters(); search.focus();
  });
  $('#priceSelect', railEl).addEventListener('change', e => { state.filters.price = e.target.value; applyFilters(); });

  const labsBtn = $('#labsBtn', railEl), labsPanel = $('#labsPanel', railEl);
  const closeLabs = () => { labsPanel.classList.remove('open'); labsBtn.setAttribute('aria-expanded', 'false'); };
  labsBtn.addEventListener('click', e => {
    e.stopPropagation();
    const open = !labsPanel.classList.contains('open');
    labsPanel.classList.toggle('open', open);
    labsBtn.setAttribute('aria-expanded', String(open));
  });
  labsPanel.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', () => closeLabs());
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLabs(); });
  $('#labsClear', railEl).addEventListener('click', () => {
    state.filters.labs.clear();
    $$('input[data-lab]', railEl).forEach(i => { i.checked = false; });
    applyFilters();
  });
  $('#labsList', railEl).addEventListener('change', e => {
    const cb = e.target.closest('input[data-lab]');
    if (!cb) return;
    if (cb.checked) state.filters.labs.add(cb.dataset.lab); else state.filters.labs.delete(cb.dataset.lab);
    applyFilters();
  });
  const capRow = railEl.querySelector('.cap-row');
  if (capRow) capRow.addEventListener('click', e => {
    const btn = e.target.closest('[data-cap]');
    if (!btn) return;
    const k = btn.dataset.cap;
    if (state.filters.caps.has(k)) state.filters.caps.delete(k); else state.filters.caps.add(k);
    applyFilters();
  });
  $('#clearFilters', railEl).addEventListener('click', resetFilters);
}

function buildLabsList() {
  const host = $('#labsList', railEl);
  if (!host) return;
  const pool = editionScope();
  const counts = new Map();
  for (const m of pool) counts.set(m.company, (counts.get(m.company) || 0) + 1);
  const labs = state.labs.filter(l => counts.has(l.key));
  host.innerHTML = labs.map(l => {
    const checked = state.filters.labs.has(l.key) ? 'checked' : '';
    return `<label class="lab-opt"><input type="checkbox" data-lab="${escAttr(l.key)}" ${checked}><span class="lab-dot" style="background:${escAttr(l.color)}"></span><span class="ln">${esc(l.name)}</span>${l.kind === 'router' ? '<span class="lk">ROUTER</span>' : ''}<span class="lc">${counts.get(l.key)}</span></label>`;
  }).join('') + `<div class="d-note" style="padding:8px 8px 2px">${fmtInt(pool.length)} of ${fmtInt(state.models.length)} models in this edition · ${labs.length} labs. Tick several labs to combine them.</div>`;
}

function updateRailBadges() {
  if (!railEl) return;
  const n = state.filters.labs.size;
  const badge = $('#labsBadge', railEl);
  badge.hidden = n === 0; badge.textContent = String(n);
  $('#labsBtn', railEl).classList.toggle('on', n > 0);
  $('#clearFilters', railEl).hidden = filterCount() === 0;
  $$('.chip-toggle', railEl).forEach(b => {
    const on = state.filters.caps.has(b.dataset.cap);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function syncRailInputs() {
  if (!railEl) return;
  const search = $('#modelSearch', railEl);
  if (search) search.value = state.filters.q;
  const sb = $('#searchBox', railEl); if (sb) sb.classList.toggle('has-val', state.filters.q.length > 0);
  const ps = $('#priceSelect', railEl); if (ps) ps.value = state.filters.price;
  $$('input[data-lab]', railEl).forEach(i => { i.checked = state.filters.labs.has(i.dataset.lab); });
  updateRailBadges();
}

function ensureRailIn(view) {
  buildRail();
  const host = document.getElementById('railHost-' + view);
  if (host && railEl.parentElement !== host) host.appendChild(railEl);
}

// ---------------------------------------------------------------------------
// Boot overlay + data loading + live connection
// ---------------------------------------------------------------------------
function showBoot() {
  if ($('#bootOverlay')) return;
  const d = document.createElement('div');
  d.id = 'bootOverlay';
  d.className = 'boot';
  d.innerHTML = `<div class="boot-ring" aria-hidden="true"></div><div><b>Connecting to live model catalogs…</b></div><small>Merging OpenRouter pricing, modalities and benchmarks with models.dev release metadata and 330+ access platforms. First sync takes a few seconds.</small>`;
  document.body.appendChild(d);
}
function showBootError(err) {
  let d = $('#bootOverlay');
  if (!d) { d = document.createElement('div'); d.id = 'bootOverlay'; d.className = 'boot'; document.body.appendChild(d); }
  d.innerHTML = `<div class="boot-ring" style="animation:none;border-top-color:#fbb315"></div><div><b>Could not load the model catalog yet</b></div><small>${esc(err && err.message || 'Unknown error')}. The server retries automatically — or press retry.</small><button class="btn btn-primary btn-sm" type="button" id="bootRetry" style="margin-top:6px">${ico('refresh')} Retry now</button>`;
  const b = $('#bootRetry'); if (b) b.addEventListener('click', () => { loadData(); });
}
function hideBoot() { const d = $('#bootOverlay'); if (d) d.remove(); }

async function loadData(opts = {}) {
  const live = Boolean(opts.live);
  const seq = ++loadSeq;
  if (!state.booted) showBoot(); else document.body.classList.add('refetching');
  let data;
  try {
    const res = await fetch(dataUrlBust(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    data = await res.json();
  } catch (err) {
    document.body.classList.remove('refetching');
    if (seq !== loadSeq) return;
    if (!state.booted) showBootError(err);
    else toast(`${ico('info')} <b>Reconnect failed.</b> Showing the last good snapshot. ${esc(err.message)}`);
    return;
  }
  if (seq !== loadSeq) return;

  const prevIds = new Set(state.models.map(m => m.id));
  const hadData = state.booted && state.models.length > 0;
  state.meta = data.meta;
  state.models = Array.isArray(data.models) ? data.models : [];
  state.labs = Array.isArray(data.labs) ? data.labs : [];
  state.platforms = Array.isArray(data.platforms) ? data.platforms : [];
  state.receivedAt = Date.now();
  state.modelById = new Map(state.models.map(m => [m.id, m]));
  state.platformById = new Map(state.platforms.map(p => [p.id, p]));
  state.refreshing = Boolean(state.meta.refreshing);
  state.selected = state.selected.filter(id => state.modelById.has(id));
  if (state.detail && !state.modelById.has(state.detail)) state.detail = null;
  if (state.platformDetail && !state.platformById.has(state.platformDetail)) state.platformDetail = null;

  buildLabsList();
  syncRailInputs();
  state.booted = true;
  hideBoot();

  if (hadData && live) {
    const fresh = state.models.filter(m => !prevIds.has(m.id));
    if (fresh.length) {
      toast(`${ico('bolt')} <b>${fresh.length} new model${fresh.length > 1 ? 's' : ''} just landed:</b> ${esc(fresh.slice(0, 2).map(m => m.name).join(', '))}${fresh.length > 2 ? ` +${fresh.length - 2} more` : ''}`, {
        action: 'Show newest', duration: 9000,
        onAction: () => { state.sort = 'newest'; const sel = $('#sortSelect'); if (sel) sel.value = 'newest'; state.shown = PAGE_SIZE_MODELS; setView('models'); },
      });
    } else if (opts.info && opts.info.changeCount > 0) {
      toast(`${ico('refresh')} <b>Catalog updated</b> — ${opts.info.changeCount} change${opts.info.changeCount > 1 ? 's' : ''} detected`);
    }
  }

  renderCurrentView();
  if (state.detail || state.platformDetail) renderDrawer({ restoreScroll: state.drawerScroll || 0 });
  document.body.classList.remove('refetching');
  updateLivePill();
}

function connectEvents() {
  if (STATIC) return; // static site: pollSnapshot() checks for a newly rebuilt snapshot instead of SSE
  if (!('EventSource' in window)) { state.sseOk = false; return; }
  let es;
  try { es = new EventSource(CFG.eventsUrl); } catch { state.sseOk = false; return; }
  es.onopen = () => { state.sseOk = true; updateLivePill(); };
  es.onerror = () => { state.sseOk = false; updateLivePill(); };
  es.addEventListener('hello', e => {
    state.sseOk = true; updateLivePill();
    try {
      const d = JSON.parse(e.data);
      if (state.booted && state.meta && d.versionId && d.versionId !== state.meta.versionId) loadData({ live: true });
      if (d.refreshing && state.meta) { state.refreshing = true; updateLivePill(); }
    } catch { /* ignore */ }
  });
  es.addEventListener('updated', e => {
    let info = null;
    try { info = JSON.parse(e.data); } catch { /* ignore */ }
    loadData({ live: true, info });
  });
  es.addEventListener('status', e => {
    try {
      const d = JSON.parse(e.data);
      if (d.refreshing !== undefined) { state.refreshing = Boolean(d.refreshing); updateLivePill(); }
    } catch { /* ignore */ }
  });
}

async function pollStatus() {
  if (STATIC) return pollSnapshot();
  try {
    const res = await fetch(CFG.statusUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const st = await res.json();
    state.pollOk = true;
    if (state.booted && state.meta) {
      if (st.versionId && st.versionId !== state.meta.versionId) { await loadData({ live: true }); return; }
      state.meta = { ...state.meta, ...st, changes: state.meta.changes };
      state.refreshing = Boolean(st.refreshing);
      updateLivePill();
    }
  } catch {
    state.pollOk = false;
    updateLivePill();
  }
}

// Static website: a scheduled build republishes data/snapshot.json; poll it and hot-swap when versionId changes.
let snapshotPolling = false;
async function pollSnapshot(manual = false) {
  if (snapshotPolling) return;
  snapshotPolling = true;
  try {
    const res = await fetch(dataUrlBust(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    state.pollOk = true;
    if (!state.booted) { snapshotPolling = false; return; }
    if (data.meta && data.meta.versionId && state.meta && data.meta.versionId !== state.meta.versionId) {
      await loadData({ live: true, info: { changeCount: 0, static: true } });
      toast(`${ico('refresh')} <b>New snapshot loaded</b> — rebuilt ${esc(fmtShortDate(data.meta.fetchedAt))} · ${esc(fmtTimeLocal(data.meta.fetchedAt))} · ${fmtInt(data.meta.counts && data.meta.counts.models)} models`);
    } else if (manual) {
      toast(`${ico('check')} <b>Already up to date.</b> The public snapshot rebuilds automatically every ${fmtInt((state.meta && state.meta.refreshMinutes) || 30)} min.`);
    }
  } catch {
    state.pollOk = false;
    if (manual) toast(`${ico('info')} <b>Snapshot check failed.</b> Please try again in a moment.`);
  } finally {
    snapshotPolling = false;
    updateLivePill();
  }
}

async function manualRefresh() {
  if (state.refreshing) return;
  const btn = $('#refreshBtn');
  if (STATIC) {
    state.refreshing = true;
    btn.classList.add('spinning');
    updateLivePill();
    try { await pollSnapshot(true); }
    finally {
      state.refreshing = false;
      btn.classList.remove('spinning');
      updateLivePill();
    }
    return;
  }
  const before = state.meta && state.meta.versionId;
  state.refreshing = true;
  btn.classList.add('spinning');
  updateLivePill();
  try {
    const res = await fetch(CFG.refreshUrl, { method: 'POST' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const t0 = Date.now();
    let done = false;
    while (Date.now() - t0 < 45000) {
      await new Promise(r => setTimeout(r, 900));
      let st;
      try { st = await (await fetch(CFG.statusUrl, { cache: 'no-store' })).json(); } catch { continue; }
      if (st.versionId && st.versionId !== before) {
        state.refreshing = false;
        await loadData({ live: true });
        toast(`${ico('check')} <b>Catalog refreshed</b> — ${fmtInt(st.counts.models)} models · ${fmtInt(st.counts.platforms || 0)} platforms live · ${fmtTimeLocal(st.fetchedAt)}`);
        done = true; break;
      }
      if (!st.refreshing && st.lastAttemptAt) {
        if (st.lastError) toast(`${ico('info')} <b>Refresh failed:</b> ${esc(st.lastError)}`);
        else toast(`${ico('check')} <b>Catalog is already up to date.</b> No new models or price changes.`);
        state.meta = { ...state.meta, ...st, changes: state.meta.changes };
        done = true; break;
      }
    }
    if (!done) toast(`${ico('info')} Refresh is taking longer than expected — it will appear automatically when ready.`);
  } catch (err) {
    toast(`${ico('info')} <b>Could not refresh:</b> ${esc(err.message)}`);
  } finally {
    state.refreshing = false;
    btn.classList.remove('spinning');
    updateLivePill();
  }
}

function updateLivePill() {
  const pill = $('#livePill'), label = $('#liveLabel');
  if (!pill) return;
  const live = STATIC ? state.pollOk : state.sseOk;
  pill.classList.toggle('off', !live);
  pill.classList.toggle('busy', Boolean(state.refreshing));
  label.textContent = state.refreshing ? 'SYNCING' : (live ? 'LIVE' : (state.pollOk ? 'POLLING' : 'OFFLINE'));
  pill.title = STATIC ? 'Static public snapshot — checks for a newly rebuilt snapshot automatically' : 'Live connection to the local radar server';
}

function tick() {
  const syncLabel = $('#syncLabel');
  const meta = state.meta;
  if (!meta || !state.receivedAt) return;
  const now = Date.now();
  if (syncLabel) {
    if (state.refreshing) syncLabel.textContent = 'checking…';
    else {
      const ago = Math.max(0, Math.round((now - (Date.parse(meta.fetchedAt) || now)) / 1000));
      syncLabel.textContent = ago < 60 ? `synced ${ago}s ago` : `synced ${Math.round(ago / 60)}m ago`;
    }
  }
  const next = $('#heroNext');
  if (next) {
    if (state.refreshing) next.textContent = STATIC ? 'Checking for a newer snapshot…' : 'Syncing fresh data…';
    else if (STATIC) {
      next.textContent = `Public snapshot · rebuilt every ${fmtInt(meta.refreshMinutes || 30)} min`;
    } else {
      const nextAt = typeof meta.nextRefreshAt === 'number' ? meta.nextRefreshAt : Date.parse(meta.nextRefreshAt);
      const remain = Math.max(0, Math.round(((nextAt || now) - now) / 1000));
      next.textContent = remain > 0 ? `Auto-refresh in ${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, '0')}` : 'Refreshing shortly…';
    }
  }
}

// ---------------------------------------------------------------------------
// View switching
// ---------------------------------------------------------------------------
function parseHash() {
  const h = (location.hash || '').replace(/^#/, '').split('?')[0];
  return VIEWS.includes(h) ? h : 'overview';
}

function setView(view, opts = {}) {
  if (!VIEWS.includes(view)) view = 'overview';
  state.view = view;
  for (const v of VIEWS) { const el = document.getElementById('view-' + v); if (el) el.hidden = v !== view; }
  if (!opts.fromHash && location.hash !== '#' + view) {
    try { history.pushState(null, '', '#' + view); } catch { location.hash = view; }
  }
  if (!opts.keepScroll) window.scrollTo(0, 0);
  closeDrawer({ restoreFocus: false });
  hideTip();
  updateNav();
  updateTray();
  renderCurrentView();
}

function renderCurrentView() {
  if (!state.booted) return;
  const view = state.view;
  if (view === 'overview') {
    ensureRailIn('overview');
    state.slice = filteredModels();
    renderHero();
    renderTicker();
    renderKpis(state.slice);
    renderCharts(state.slice);
    renderMarketIntel(state.slice);
    renderLower(state.slice);
    renderLeaderboards(state.slice);
  } else if (view === 'models') {
    ensureRailIn('models');
    state.slice = filteredModels();
    renderModels(state.slice);
  } else if (view === 'platforms') {
    renderPlatformsView();
  } else if (view === 'sources') {
    renderSourcesView();
  } else {
    renderCompare();
  }
  updateTray();
}

// ---------------------------------------------------------------------------
// Overview — hero, ticker, KPIs
// ---------------------------------------------------------------------------
function renderHero() {
  const meta = state.meta;
  if (!meta) return;
  const counts = meta.counts || {};
  const isBest = state.edition === 'best';
  const scope = editionScope();
  const now = Date.now();
  const freeModels = state.models.filter(m => isFreeModel(m));
  const freeVariants = state.models.reduce((s, m) => s + freeVariantCount(m), 0);
  const freeLabs = new Set(freeModels.map(m => m.company)).size;
  const since7 = scope.filter(m => { const t = newestTs(m); return t && now - t <= 7 * 86400000 && t <= now + 2 * 86400000; }).length;
  const fresh21 = scope.filter(m => { const t = newestTs(m); return t && now - t <= 21 * 86400000 && t <= now + 2 * 86400000; }).length;
  const labs = new Set(scope.map(m => m.company)).size;
  const scored = scope.filter(m => intelOf(m) !== null);
  const medIntel = medianArr(scored.map(m => intelOf(m)));
  const isAll = state.edition === 'all';
  $('#heroModels').textContent = fmtInt(scope.length);
  const fl = $('#heroFigureLabel');
  $('#heroStat3').textContent = 'New in last 21 days';
  $('#heroStat3v').textContent = fmtInt(fresh21);
  if (isAll) {
    if (fl) fl.firstChild.nodeValue = 'models tracked live\n              ';
    $('#heroStat1').textContent = 'Model makers';
    $('#heroStat1v').textContent = fmtInt(labs);
    $('#heroStat2').textContent = 'Platforms & routers';
    $('#heroStat2v').textContent = fmtInt(counts.platforms ?? (state.platforms || []).length);
    $('#heroStat4').textContent = 'Pricing variants';
    $('#heroStat4v').textContent = fmtInt(counts.variants ?? state.models.reduce((s2, m) => s2 + (m.variants || []).length, 0));
  } else {
    if (fl) fl.firstChild.nodeValue = isBest ? 'top-rated models in this edition\n              ' : 'free-tier models in this edition\n              ';
    $('#heroStat1').textContent = isBest ? 'Top-rated models' : 'Free models';
    $('#heroStat1v').textContent = fmtInt(isBest ? scored.length : freeModels.length);
    $('#heroStat2').textContent = isBest ? 'Labs ranked' : 'Free offers';
    $('#heroStat2v').textContent = fmtInt(isBest ? labs : freeVariants);
    $('#heroStat4').textContent = isBest ? 'Median Intel' : 'Labs with free';
    $('#heroStat4v').textContent = isBest ? (medIntel === null ? '—' : String(Math.round(medIntel))) : fmtInt(freeLabs);
  }
  $('#heroRefreshMin').textContent = String(meta.refreshMinutes || 5);
  const srcOk = ['openrouter', 'modelsdev'].filter(k => meta.sources && meta.sources[k] && meta.sources[k].ok).length;
  $('#heroSourceCount').textContent = String(srcOk);
  const delta = $('#heroDelta');
  if (since7 > 0) { delta.hidden = false; delta.innerHTML = `${ico('bolt')} +${since7} this week`; } else delta.hidden = true;
  const vid = meta.versionId || '';
  const vparts = vid.split('#');
  $('#consoleVersion').textContent = vparts[1] ? `SYNC #${vparts[1]}` : 'SYNC —';
  $('#heroFetched').textContent = meta.fetchedAt ? `${STATIC ? 'Snapshot built' : 'Last sync'} ${fmtDate(meta.fetchedAt)} · ${fmtTimeLocal(meta.fetchedAt)}` : 'Awaiting first sync…';
  updateLivePill();
}

function renderTicker() {
  const track = $('#tickerTrack');
  if (!track) return;
  const newest = [...state.models].sort((a, b) => b.createdEpoch - a.createdEpoch || a.name.localeCompare(b.name)).slice(0, 12);
  const items = newest.map(m => {
    const px = m.pricing.free ? 'Free' : `${fmtUsd(m.pricing.input)} in / ${fmtUsd(m.pricing.output)} out · /1M`;
    return `<span class="ticker-item"><span class="tag">NEW</span><b>${esc(m.name)}</b> · ${esc(m.companyName)} <span class="px">${esc(px)}</span></span>`;
  }).join('');
  track.innerHTML = items + `<span aria-hidden="true" style="display:inline-flex">${items}</span>`;
}

function kpiHtml(icon, label, value, note) {
  return `<div class="kpi"><div class="kpi-label">${ico(icon)}<span>${esc(label)}</span></div><div class="kpi-value">${value}</div><div class="kpi-note">${esc(note)}</div></div>`;
}

function renderKpis(slice) {
  const host = $('#overviewKpis');
  if (!host) return;
  const n = slice.length;
  const total = state.models.length;
  const isBest = state.edition === 'best';
  const labs = new Set(slice.map(m => m.company));
  const dom = new Date();
  const ym = `${dom.getUTCFullYear()}-${String(dom.getUTCMonth() + 1).padStart(2, '0')}`;
  const monthListed = slice.filter(m => (m.listedAt || '').slice(0, 7) === ym).length;
  const reason = slice.filter(m => m.caps.reasoning).length;
  const mm = slice.filter(m => m.caps.imageIn || m.caps.pdfIn || m.caps.audioIn || m.caps.videoIn).length;
  const paidInputs = slice.filter(m => typeof m.pricing.input === 'number' && m.pricing.input > 0).map(m => m.pricing.input);
  const med = medianArr(paidInputs);
  const freeCount = slice.filter(m => m.pricing.free).length;
  const freeVarCount = slice.reduce((s, m) => s + freeVariantCount(m), 0);
  const scored = slice.filter(m => intelOf(m) !== null);
  const avgIntel = scored.length ? scored.reduce((s, m) => s + intelOf(m), 0) / scored.length : null;
  const top = slice.slice().sort((a, b) => intelOf(b) - intelOf(a))[0];
  const monthLabel = MONTHS[dom.getUTCMonth()] + ' ' + dom.getUTCFullYear();
  const medianText = med === null ? '—' : `${fmtUsd(med)}<small>/1M</small>`;
  host.innerHTML = state.edition === 'all' ? [
    kpiHtml('layers', 'Models in view', fmtInt(n), `of ${fmtInt(total)} tracked live`),
    kpiHtml('cpu', 'Labs & authors', fmtInt(labs.size), `${state.labs.length} in the full catalog`),
    kpiHtml('bolt', 'Listed this month', fmtInt(monthListed), `${monthLabel} · OpenRouter listings`),
    kpiHtml('spark', 'Reasoning-capable', `${pct(reason, n)}<small>%</small>`, `${fmtInt(reason)} of ${fmtInt(n)} models`),
    kpiHtml('image', 'Multimodal input', `${pct(mm, n)}<small>%</small>`, `${fmtInt(mm)} accept image, PDF, audio or video`),
    kpiHtml('database', 'Median input price', medianText, med === null ? 'No paid pricing in this slice' : `${fmtInt(paidInputs.length)} paid · ${fmtInt(freeCount)} free models`),
  ].join('') : isBest ? [
    kpiHtml('layers', 'Top-rated models in scope', fmtInt(n), `of ${fmtInt(total)} tracked · ${labs.size} labs`),
    kpiHtml('star', 'Average AA Intelligence', avgIntel === null ? '—' : String(Math.round(avgIntel)), `${fmtInt(scored.length)} scored · top ${top ? esc(top.name) : '—'}`),
    kpiHtml('spark', 'Reasoning-capable', `${pct(reason, n)}<small>%</small>`, `${fmtInt(reason)} of ${fmtInt(n)} models`),
    kpiHtml('image', 'Multimodal input', `${pct(mm, n)}<small>%</small>`, `${fmtInt(mm)} accept image, PDF, audio or video`),
    kpiHtml('database', 'Median input price', medianText, med === null ? 'No paid pricing in this slice' : `${fmtInt(paidInputs.length)} paid · ${fmtInt(freeCount)} free`),
    kpiHtml('bolt', 'Listed this month', fmtInt(monthListed), `${monthLabel} · OpenRouter listings`),
  ].join('') : [
    kpiHtml('layers', 'Free-tier models in scope', fmtInt(n), `of ${fmtInt(total)} tracked · ${labs.size} labs`),
    kpiHtml('unlock', 'Free offers', fmtInt(freeVarCount), `${fmtInt(freeCount)} base free models · ${fmtInt(freeVarCount)} free-tier variants`),
    kpiHtml('spark', 'Reasoning-capable', `${pct(reason, n)}<small>%</small>`, `${fmtInt(reason)} of ${fmtInt(n)} models`),
    kpiHtml('image', 'Multimodal input', `${pct(mm, n)}<small>%</small>`, `${fmtInt(mm)} accept image, PDF, audio or video`),
    kpiHtml('database', 'Median input price', medianText, med === null ? 'Every model in scope is free' : `${fmtInt(paidInputs.length)} paid · ${fmtInt(freeCount)} free`),
    kpiHtml('bolt', 'Listed this month', fmtInt(monthListed), `${monthLabel} · OpenRouter listings`),
  ].join('');
  const scopeNote = $('#chartsScopeNote');
  if (scopeNote) scopeNote.textContent = filterCount() === 0 ? `Edition scope · ${fmtInt(n)} of ${fmtInt(total)} models · ${labs.size} labs` : `Filtered view · ${fmtInt(n)} of ${fmtInt(total)} models · ${labs.size} labs`;
}

// ---------------------------------------------------------------------------
// Overview — chart cards
// ---------------------------------------------------------------------------
function initChartsGrid() {
  const grid = $('#chartsGrid');
  if (!grid) return;
  const card = (key, span, kicker, title, subId, sub, note) => `
    <div class="chart-card span-${span}" data-chart="${key}">
      <div class="chart-head">
        <div>
          <div class="chart-kicker">${kicker}</div>
          <h3 class="chart-title">${title}</h3>
          <div class="chart-sub" id="${subId}">${sub}</div>
        </div>
        <div class="seg" role="group" aria-label="View as chart or table">
          <button type="button" data-mode="chart" class="on">Chart</button><button type="button" data-mode="table">Table</button>
        </div>
      </div>
      <div class="chart-body" id="chart-${key}"></div>
      <p class="chart-note">${note}</p>
    </div>`;
  if (state.edition !== 'free') {
    grid.innerHTML =
      card('scatter', 7, 'Price vs capability', 'What intelligence costs', 'sub-scatter', 'Paid models with an AA Intelligence Index · input price on a log scale', 'Each dot is one model. Y-axis: Artificial Analysis Intelligence Index. X-axis: USD per 1M input tokens via OpenRouter (log scale; free and variable-priced models are excluded). Hover, focus or click a dot; Table lists every value.') +
      card('monthly', 5, 'Release cadence', 'Models listed per month', 'sub-monthly', 'Catalog additions over the last 12 months', 'Bars count models by the month they were added to the OpenRouter catalog; the current month is month-to-date. The peak month and current month are labelled; Table carries every value.') +
      card('price', 6, 'Pricing', 'Median input price by lab', 'sub-price', 'Top 10 labs by paid-model count in view · USD per 1M tokens', 'Median input price among each lab\'s paid models in view (free and variable-priced models excluded). Labs shown are the ten with the most paid models; bars are ranked by median input price.') +
      card('heat', 6, 'Capabilities', 'What each lab\'s models support', 'sub-heat', 'Share of each lab\'s models in view that support the capability', 'Top 10 labs by model count in view × 7 capabilities. Percentages are printed in every cell, so colour is never the only channel. Open Table for the same numbers as a grid.');
  } else {
    grid.innerHTML =
      card('freeCoverage', 7, 'Free tier', 'Free capability coverage', 'sub-freeCoverage', 'Free models and free-tier offers by lab + capability reach', 'Labs are ranked by how many free models or free-tier offers they carry. The lower block is the share of in-scope models that support each capability. Percentages are printed, so colour is never the only channel.') +
      card('freeBreadth', 6, 'Free tier', 'Capability breadth', 'sub-freeBreadth', 'Capabilities counted per free model or free-tier offer', 'Each bar counts the capability flags a model or offer supports across input/output modalities, reasoning, tools, structured output, web search, caching and open weights. Click a row to open its dossier.') +
      card('monthly', 5, 'Release cadence', 'Models listed per month', 'sub-monthly', 'Catalog additions over the last 12 months', 'Bars count models by the month they were added to the OpenRouter catalog; the current month is month-to-date. The peak month and current month are labelled; Table carries every value.') +
      card('heat', 6, 'Capabilities', 'What each lab\'s models support', 'sub-heat', 'Share of each lab\'s models in view that support the capability', 'Top 10 labs by model count in view × 7 capabilities. Percentages are printed in every cell, so colour is never the only channel. Open Table for the same numbers as a grid.');
  }
}

function renderFreeCoverage(el, slice) {
  if (!el) return;
  if (!slice.length) { el.innerHTML = '<div class="empty-note">No models in this edition match the filters.</div>'; return; }
  const counts = new Map();
  for (const m of slice) counts.set(m.company, (counts.get(m.company) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  const max = Math.max(1, ...top.map(x => x[1]));
  const capDefs = [
    ['spark', 'Reasoning', m => m.caps.reasoning],
    ['tools', 'Tools', m => m.caps.tools],
    ['image', 'Vision input', m => m.caps.imageIn],
    ['file', 'PDF input', m => m.caps.pdfIn],
    ['audio', 'Audio in/out', m => m.caps.audioIn || m.caps.audioOut],
    ['video', 'Video in/out', m => m.caps.videoIn || m.caps.videoOut],
    ['unlock', 'Open weights', m => m.caps.openWeights],
  ];
  const caps = capDefs.map(([ic, label, fn]) => {
    const c = slice.filter(fn).length;
    return `<div class="mini-cap-row"><span class="mini-cap-ic">${ico(ic)}</span><span class="mini-cap-label">${esc(label)}</span><span class="mini-cap-track"><i style="width:${(c / slice.length * 100).toFixed(1)}%"></i></span><span class="mini-cap-val">${c}<small> · ${Math.round((c / slice.length) * 100)}%</small></span></div>`;
  }).join('');
  el.innerHTML = `<div class="mini-bars">${top.map(([name, count]) => `<div class="mini-bar-row"><span class="mini-bar-name">${esc(name)}</span><span class="mini-bar-track"><i style="width:${(count / max * 100).toFixed(1)}%"></i></span><span class="mini-bar-val">${count}</span></div>`).join('')}</div>
    <div class="mini-section-label">Capability reach across ${fmtInt(slice.length)} in-scope models</div>${caps}`;
}

function renderFreeCoverageTable(el, slice) {
  if (!el) return;
  if (!slice.length) { el.innerHTML = '<div class="empty-note">No models in this edition match the filters.</div>'; return; }
  const rows = new Map();
  for (const m of slice) {
    const r = rows.get(m.company) || { lab: m.company, n: 0, free: 0, variants: 0 };
    r.n++;
    if (m.pricing.free) r.free++;
    r.variants += freeVariantCount(m);
    rows.set(m.company, r);
  }
  const list = [...rows.values()].sort((a, b) => b.n - a.n || a.lab.localeCompare(b.lab));
  el.innerHTML = `<div class="table-wrap"><table class="dtable"><thead><tr><th>Lab</th><th class="num">Models / offers</th><th class="num">Base free</th><th class="num">Free variants</th></tr></thead><tbody>${list.map(r => `<tr><td class="strong">${esc(r.lab)}</td><td class="num">${r.n}</td><td class="num">${r.free}</td><td class="num">${r.variants}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderFreeBreadth(el, slice) {
  if (!el) return;
  if (!slice.length) { el.innerHTML = '<div class="empty-note">No models in this edition match the filters.</div>'; return; }
  const rows = slice.slice().sort((a, b) => capCount(b) - capCount(a) || newestTs(b) - newestTs(a)).slice(0, 14);
  const max = Math.max(1, ...rows.map(capCount));
  el.innerHTML = `<div class="mini-bars">${rows.map(m => `<button class="mini-bar-row" type="button" data-open-model="${escAttr(m.id)}" title="${escAttr(m.name)} — ${capCount(m)} capabilities"><span class="mini-bar-name">${esc(m.name)}</span><span class="mini-bar-track"><i style="width:${(capCount(m) / max * 100).toFixed(1)}%"></i></span><span class="mini-bar-val">${capCount(m)}</span></button>`).join('')}</div>`;
}

function renderFreeBreadthTable(el, slice) {
  if (!el) return;
  if (!slice.length) { el.innerHTML = '<div class="empty-note">No models in this edition match the filters.</div>'; return; }
  const rows = slice.slice().sort((a, b) => capCount(b) - capCount(a) || newestTs(b) - newestTs(a));
  el.innerHTML = `<div class="table-wrap"><table class="dtable"><thead><tr><th>Model</th><th>Lab</th><th class="num">Capabilities</th><th class="num">Free offers</th><th class="num">Context</th></tr></thead><tbody>${rows.map(m => `<tr><td><b>${esc(m.name)}</b><div class="cmp-muted">${esc(m.id)}</div></td><td>${esc(m.companyName)}</td><td class="num">${capCount(m)}</td><td class="num">${freeVariantCount(m)}</td><td class="num">${fmtCtx(m.context)}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderCharts(slice) {
  if (!$('#chart-scatter') && !$('#chart-freeCoverage')) return;
  const sel = new Set(state.selected);
  const scored = slice.filter(m => m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number' && m.pricing && typeof m.pricing.input === 'number' && m.pricing.input > 0);
  const paid = slice.filter(m => m.pricing && typeof m.pricing.input === 'number' && m.pricing.input > 0);
  const subScatter = $('#sub-scatter');
  if (subScatter) subScatter.textContent = `Paid models with an AA Intelligence Index: ${fmtInt(scored.length)} of ${fmtInt(slice.length)} in view · input price log scale`;
  const subPrice = $('#sub-price');
  if (subPrice) subPrice.textContent = `Top 10 labs by paid-model count · ${fmtInt(paid.length)} paid models priced in this view`;
  const subMonthly = $('#sub-monthly');
  if (subMonthly) { const d = new Date(); subMonthly.textContent = `Catalog additions over the last 12 months · ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} is month-to-date`; }
  const subFreeCoverage = $('#sub-freeCoverage');
  if (subFreeCoverage) subFreeCoverage.textContent = `${fmtInt(slice.length)} in-scope models · ${new Set(slice.map(m => m.company)).size} labs · ${fmtInt(slice.reduce((s, m) => s + freeVariantCount(m), 0))} free-tier offers`;
  const subFreeBreadth = $('#sub-freeBreadth');
  if (subFreeBreadth) subFreeBreadth.textContent = `${fmtInt(slice.length)} models ranked by capability count`;

  const keys = state.edition !== 'free' ? ['scatter', 'monthly', 'price', 'heat'] : ['freeCoverage', 'freeBreadth', 'monthly', 'heat'];
  for (const key of keys) {
    const body = document.getElementById('chart-' + key);
    if (!body) continue;
    const mode = state.chartMode[key];
    const cardEl = body.closest('.chart-card');
    if (cardEl) $$('[data-mode]', cardEl).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    if (mode === 'table') {
      if (key === 'scatter') renderScatterTable(body, slice, { selected: sel });
      else if (key === 'monthly') renderMonthlyTable(body, slice);
      else if (key === 'price') renderPriceBarsTable(body, slice);
      else if (key === 'freeCoverage') renderFreeCoverageTable(body, slice);
      else if (key === 'freeBreadth') renderFreeBreadthTable(body, slice);
      else renderHeatmapTable(body, slice);
    } else {
      if (key === 'scatter') renderScatter(body, slice, { selected: sel, onOpen: openModel });
      else if (key === 'monthly') renderMonthly(body, slice);
      else if (key === 'price') renderPriceBars(body, slice);
      else if (key === 'freeCoverage') renderFreeCoverage(body, slice);
      else if (key === 'freeBreadth') renderFreeBreadth(body, slice);
      else renderHeatmap(body, slice);
    }
  }
}

// ---------------------------------------------------------------------------
// Overview — latest arrivals + live change feed
// ---------------------------------------------------------------------------
const FEED_META = {
  new: ['New', 'plus'],
  price: ['Price', 'trend-up'],
  updated: ['Update', 'refresh'],
  removed: ['Removed', 'minus'],
  'new-platform': ['Platform', 'server'],
};

function renderLower(slice) {
  const arrivalsHost = $('#arrivalsList');
  if (arrivalsHost) {
    const arrivals = [...slice].sort((a, b) => newestTs(b) - newestTs(a) || b.createdEpoch - a.createdEpoch).slice(0, 6);
    arrivalsHost.innerHTML = arrivals.length ? arrivals.map(m => {
      const price = m.pricing.free ? 'Free' : (m.pricing.input === null ? 'Variable' : `${fmtUsd(m.pricing.input)} in`);
      const sub = m.pricing.free ? 'open tier' : (m.pricing.input === null ? 'pricing' : `${fmtUsd(m.pricing.output)} out`);
      return `<button class="arrival" type="button" data-open-model="${escAttr(m.id)}">
        ${companyAvatar(m)}
        <span class="arrival-main">
          <span class="arrival-name">${esc(m.name)}${isNewModel(m) ? '<span class="chip new">New</span>' : ''}${m.kind === 'router' ? '<span class="chip router">Router</span>' : ''}</span>
          <span class="arrival-meta">${esc(m.companyName)} · ${esc(fmtDate(m.releaseDate))} · ${fmtCtx(m.context)} context</span>
        </span>
        <span class="arrival-price">${esc(price)}<small>${esc(sub)}</small></span>
      </button>`;
    }).join('') : '<div class="empty-note">No models match the current filters.</div>';
  }

  const feedHost = $('#changeFeed');
  if (feedHost) {
    const changes = (state.meta && state.meta.changes ? state.meta.changes : []).slice(0, 12);
    if (!changes.length) {
      feedHost.innerHTML = '<div class="empty-note">No changes recorded yet. New models, price moves and capability updates will appear here automatically.</div>';
    } else {
      feedHost.innerHTML = changes.map(c => {
        const meta = FEED_META[c.type] || ['Update', 'refresh'];
        const clickable = c.modelId && state.modelById.has(c.modelId);
        const inner = `<span class="feed-badge ${escAttr(c.type)}">${ico(meta[1])} ${meta[0]}</span>
          <span class="feed-body">
            <span class="feed-line"><b>${esc(c.name || 'Catalog')}</b>${c.companyName && c.companyName !== 'Platform' ? `<span class="cmp-muted">· ${esc(c.companyName)}</span>` : ''}</span>
            <span class="feed-detail">${esc(c.detail || '')}</span>
          </span>
          <span class="feed-time">${esc(relTime(c.at))}</span>`;
        return clickable
          ? `<button class="feed-item clickable" type="button" data-open-model="${escAttr(c.modelId)}">${inner}</button>`
          : `<div class="feed-item">${inner}</div>`;
      }).join('');
    }
  }
}

// ---------------------------------------------------------------------------
// Edition leaderboard + spotlight
// ---------------------------------------------------------------------------
function renderLeaderboards(slice) {
  const lb = $('#leaderboardList');
  const sp = $('#spotlightList');
  if (!lb || !sp) return;
  const isFree = state.edition === 'free';
  const lbTitle = $('#lbTitle'), spotTitle = $('#spotTitle');
  if (lbTitle) lbTitle.textContent = isFree ? 'Free tier leaders' : 'Top-rated leaders';
  if (spotTitle) spotTitle.textContent = isFree ? 'Free standouts' : 'Benchmark spotlight';
  const lbHint = $('#lbHint'), spotHint = $('#spotHint');
  if (lbHint) lbHint.textContent = 'Click a row to open its dossier';
  if (spotHint) spotHint.textContent = isFree ? 'Most capable, widest, newest' : 'Top Intelligence + best value';

  if (!isFree) {
    const rows = slice.slice().sort((a, b) => intelOf(b) - intelOf(a) || newestTs(b) - newestTs(a)).slice(0, 10);
    lb.innerHTML = rows.map((m, i) => {
      const v = valueScore(m);
      return `<button class="lb-row" type="button" data-open-model="${escAttr(m.id)}">
        <span class="lb-rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="lb-main"><span class="lb-name">${esc(m.name)}${isNewModel(m) ? '<span class="chip new">New</span>' : ''}</span><span class="lb-sub">${esc(m.companyName)} · ${fmtCtx(m.context)} context · ${freeVariantCount(m) ? freeVariantCount(m) + ' free offer' + (freeVariantCount(m) === 1 ? '' : 's') : 'no free tier'}</span></span>
        <span class="lb-stat"><b>${intelOf(m)}</b><small>AA intel</small></span>
        <span class="lb-stat"><b>${m.pricing.free ? 'Free' : fmtUsd(m.pricing.input)}</b><small>in /1M</small></span>
        <span class="lb-stat"><b>${v !== null ? v.toFixed(1) : '—'}</b><small>intel per $1</small></span>
      </button>`;
    }).join('');
    sp.innerHTML = rows.slice(0, 3).map((m, i) => {
      const v = valueScore(m);
      return `<button class="spot-card" type="button" data-open-model="${escAttr(m.id)}" style="--co:${escAttr(m.companyColor)}">
        <span class="spot-rank">0${i + 1}</span>
        <span class="spot-top"><span class="spot-intel">${intelOf(m)}</span><span class="spot-intel-label">AA Intelligence</span></span>
        <span class="spot-name">${esc(m.name)}</span>
        <span class="spot-sub">${esc(m.companyName)} · ${fmtUsd(m.pricing.input)} in / ${fmtUsd(m.pricing.output)} out per 1M</span>
        <span class="spot-bar"><i style="width:${Math.max(2, (intelOf(m) / 62) * 100).toFixed(1)}%"></i></span>
        <span class="spot-meta">${fmtCtx(m.context)} context · ${capCount(m)} capabilities · ${v !== null ? v.toFixed(1) + ' pts per $1' : 'no value score'}</span>
      </button>`;
    }).join('');
  } else {
    const rows = slice.slice().sort((a, b) => freeVariantCount(b) - freeVariantCount(a) || capCount(b) - capCount(a) || newestTs(b) - newestTs(a)).slice(0, 10);
    lb.innerHTML = rows.map((m, i) => {
      const fv = freeVariantCount(m);
      return `<button class="lb-row" type="button" data-open-model="${escAttr(m.id)}">
        <span class="lb-rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="lb-main"><span class="lb-name">${esc(m.name)}${isNewModel(m) ? '<span class="chip new">New</span>' : ''}</span><span class="lb-sub">${esc(m.companyName)} · ${m.pricing.free ? 'base price $0' : 'base price ' + fmtUsd(m.pricing.input) + ' in'} · ${fv ? fv + ' free offer' + (fv === 1 ? '' : 's') : 'no free tier'}</span></span>
        <span class="lb-stat"><b>${fv || '—'}</b><small>free offers</small></span>
        <span class="lb-stat"><b>${capCount(m)}</b><small>capabilities</small></span>
        <span class="lb-stat"><b>${fmtCtx(m.context)}</b><small>context</small></span>
      </button>`;
    }).join('');
    const picks = slice.slice().sort((a, b) => capCount(b) - capCount(a) || newestTs(b) - newestTs(a)).slice(0, 3);
    sp.innerHTML = picks.map((m, i) => {
      const fv = freeVariantCount(m);
      return `<button class="spot-card" type="button" data-open-model="${escAttr(m.id)}" style="--co:${escAttr(m.companyColor)}">
        <span class="spot-rank">0${i + 1}</span>
        <span class="spot-top"><span class="spot-intel">${capCount(m)}</span><span class="spot-intel-label">capabilities</span></span>
        <span class="spot-name">${esc(m.name)}</span>
        <span class="spot-sub">${esc(m.companyName)} · ${m.pricing.free ? 'base price $0' : 'base price ' + fmtUsd(m.pricing.input) + ' in / ' + fmtUsd(m.pricing.output) + ' out'}</span>
        <span class="spot-bar"><i style="width:${Math.max(2, (capCount(m) / 12) * 100).toFixed(1)}%"></i></span>
        <span class="spot-meta">${fmtCtx(m.context)} context · ${fv} free offer${fv === 1 ? '' : 's'} · ${(m.platforms || []).length} platform${(m.platforms || []).length === 1 ? '' : 's'}</span>
      </button>`;
    }).join('');
  }
}

// ---------------------------------------------------------------------------
// Model cards + table
// ---------------------------------------------------------------------------
function capChipsHtml(m) {
  const chips = [];
  const add = (ic, label, title, cls = 'cap') => chips.push(`<span class="chip ${cls}" title="${escAttr(title)}">${ico(ic)} ${esc(label)}</span>`);
  if (m.inputs.includes('image')) add('image', 'Image', 'Image input supported');
  if (m.inputs.includes('pdf')) add('file', 'PDF', 'PDF / document input supported');
  if (m.inputs.includes('audio')) add('audio', 'Audio', 'Audio input supported');
  else if (m.outputs.includes('audio')) add('audio', 'Audio out', 'Audio output supported');
  if (m.inputs.includes('video')) add('video', 'Video', 'Video input supported');
  else if (m.outputs.includes('video')) add('video', 'Video out', 'Video output supported');
  if (m.outputs.includes('image') && !m.inputs.includes('image')) add('image', 'Image out', 'Image output supported');
  if (m.caps.reasoning) add('spark', 'Reasoning', 'Reasoning mode supported');
  if (m.caps.tools) add('tools', 'Tools', 'Tool / function calling supported');
  if (m.caps.openWeights) add('unlock', 'Open weights', 'Open weights available', 'open');
  return chips.join('');
}

function priceCell(v, fallback = 'Not listed', perM = true) {
  if (v === null || v === undefined || !Number.isFinite(v)) return { cls: 'na', html: fallback };
  if (v === 0) return { cls: 'free', html: '$0' };
  return { cls: '', html: perM ? `${fmtUsd(v)}<small>/1M</small>` : `${fmtUsd(v)}` };
}

function modelCardHtml(m) {
  const sel = isSelected(m.id);
  const full = state.selected.length >= MAX_COMPARE && !sel;
  const tags = [
    isNewModel(m) ? '<span class="chip new">New</span>' : '',
    m.pricing.free ? '<span class="chip free">Free</span>' : '',
    m.kind === 'router' ? '<span class="chip router">Router</span>' : '',
    capChipsHtml(m),
  ].join('');
  const pIn = priceCell(m.pricing.input, m.pricing.free ? 'Free' : (m.kind === 'router' ? 'Variable' : 'Not listed'));
  const pOut = priceCell(m.pricing.output, m.pricing.free ? 'Free' : (m.kind === 'router' ? 'Variable' : 'Not listed'));
  let thirdLabel = 'Cache read /1M', third = priceCell(m.pricing.cacheRead, '—');
  if (m.pricing.cacheRead === null && m.pricing.request !== null) { thirdLabel = 'Per request'; third = priceCell(m.pricing.request, '—', false); }
  else if (m.pricing.cacheRead === null && m.pricing.webSearch !== null) { thirdLabel = 'Web search'; third = priceCell(m.pricing.webSearch, '—', false); }
  const intel = m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number' ? m.benchmarks.aa.intelligence : null;
  const footRight = intel !== null
    ? `<span class="intel" title="Artificial Analysis Intelligence Index">${ico('star')} Intel <b>${intel}</b></span>`
    : `<span class="intel" title="Release date">${ico('clock')} ${esc(fmtShortDate(m.releaseDate))}</span>`;
  return `<article class="mcard${sel ? ' selected' : ''}" data-model="${escAttr(m.id)}" tabindex="0" role="button" aria-label="${escAttr(`${m.name} by ${m.companyName} — open details`)}" style="--co:${escAttr(m.companyColor)}">
    <div class="mcard-top">
      ${companyAvatar(m)}
      <div class="mcard-heading">
        <div class="mcard-company">${esc(m.companyName)}</div>
        <div class="mcard-name">${esc(m.name)}</div>
        <div class="mcard-id">${esc(m.id)}</div>
      </div>
      <button class="cmp-btn${sel ? ' on' : ''}" type="button" data-cmp="${escAttr(m.id)}" ${full ? 'disabled' : ''} aria-pressed="${sel}" title="${full ? 'Compare holds up to 4 models' : (sel ? 'Remove from compare' : 'Add to compare')}">${ico(sel ? 'check' : 'plus')} ${sel ? 'Added' : 'Compare'}</button>
    </div>
    <div class="mcard-desc">${esc(m.description || 'No description was provided for this model in the catalog.')}</div>
    <div class="tag-row">${tags}</div>
    <div class="mcard-price">
      <div class="price-cell"><div class="k">Input /1M</div><div class="v ${pIn.cls}">${pIn.html}</div></div>
      <div class="price-cell"><div class="k">Output /1M</div><div class="v ${pOut.cls}">${pOut.html}</div></div>
      <div class="price-cell"><div class="k">${esc(thirdLabel)}</div><div class="v ${third.cls}">${third.html}</div></div>
    </div>
    <div class="mcard-foot">
      <div class="spec">
        <span title="Context window">${ico('layers')} <b>${fmtCtx(m.context)}</b> context</span>
        <span title="Maximum output tokens">${ico('arrow-right')} <b>${fmtCtx(m.maxOutput)}</b> max out</span>
      </div>
      ${footRight}
    </div>
  </article>`;
}

function priceTd(v, fallback = '—') {
  if (v === null || v === undefined || !Number.isFinite(v)) return `<span class="cmp-muted">${esc(fallback)}</span>`;
  if (v === 0) return 'Free';
  return fmtUsd(v);
}

function modelRowHtml(m) {
  const sel = isSelected(m.id);
  const full = state.selected.length >= MAX_COMPARE && !sel;
  const intel = m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number' ? m.benchmarks.aa.intelligence : null;
  return `<tr data-model="${escAttr(m.id)}" class="${sel ? 'selected' : ''}">
    <td><button class="cmp-btn${sel ? ' on' : ''}" type="button" data-cmp="${escAttr(m.id)}" ${full ? 'disabled' : ''} aria-pressed="${sel}" title="${sel ? 'Remove from compare' : 'Add to compare'}">${ico(sel ? 'check' : 'plus')} ${sel ? 'Added' : ''}</button></td>
    <td><div class="tmodel">${companyAvatar(m, 'sm')}<div style="min-width:0"><div class="mname">${esc(m.name)}${isNewModel(m) ? ' <span class="chip new">New</span>' : ''}${m.kind === 'router' ? ' <span class="chip router">Router</span>' : ''}</div><div class="mid">${esc(m.id)}</div></div></div></td>
    <td>${esc(m.companyName)}</td>
    <td class="num strong">${priceTd(m.pricing.input, m.kind === 'router' ? 'Variable' : '—')}</td>
    <td class="num">${priceTd(m.pricing.output, m.kind === 'router' ? 'Variable' : '—')}</td>
    <td class="num">${fmtCtx(m.context)}</td>
    <td class="num">${fmtCtx(m.maxOutput)}</td>
    <td><div class="tchips">${capChipsHtml(m) || '<span class="cmp-muted">—</span>'}</div></td>
    <td class="num strong">${intel !== null ? intel : '—'}</td>
    <td class="num">${esc(fmtShortDate(m.releaseDate))}</td>
  </tr>`;
}

function noResultsHtml() {
  return `<div class="no-results">${ico('search')}<h3>No models match these filters</h3><p>Try a broader search, fewer capability switches or clear the lab selection.</p><button class="btn btn-primary btn-sm" type="button" data-reset-filters>${ico('refresh')} Reset all filters</button></div>`;
}

function loadMoreHtml(shown, total, pageSize, label) {
  const remaining = total - shown;
  if (remaining <= 0) return `<div class="load-more"><span>All ${fmtInt(total)} ${label} shown</span></div>`;
  return `<div class="load-more"><button class="btn btn-ghost btn-sm" type="button" id="loadMore">Show ${fmtInt(Math.min(pageSize, remaining))} more ${label}</button><span>Showing ${fmtInt(shown)} of ${fmtInt(total)}</span></div>`;
}

function renderModels(slice) {
  const titleEl = $('#modelsTitle');
  if (titleEl) titleEl.textContent = state.edition === 'all' ? 'All models' : (state.edition === 'best' ? 'Top-rated models' : 'Free-tier models');
  const countEl = $('#modelsCount');
  const labs = new Set(slice.map(m => m.company)).size;
  if (countEl) countEl.textContent = `${fmtInt(slice.length)} of ${fmtInt(state.models.length)} models · ${labs} lab${labs === 1 ? '' : 's'}${state.selected.length ? ` · ${state.selected.length} selected for compare` : ''}${filterCount() ? ' · filters active' : ''}`;
  $$('#view-models [data-layout]').forEach(b => b.classList.toggle('on', b.dataset.layout === state.layout));
  const host = $('#modelsResults');
  if (!host) return;
  if (!slice.length) { host.innerHTML = noResultsHtml(); return; }
  const visible = slice.slice(0, state.shown);
  if (state.layout === 'table') {
    host.innerHTML = `<div class="mtable-wrap"><table class="mtable">
      <thead><tr><th>Compare</th><th>Model</th><th>Lab</th><th class="num">Input $/M</th><th class="num">Output $/M</th><th class="num">Context</th><th class="num">Max out</th><th>Supports</th><th class="num">AA intel</th><th class="num">Added</th></tr></thead>
      <tbody>${visible.map(modelRowHtml).join('')}</tbody></table></div>` + loadMoreHtml(visible.length, slice.length, PAGE_SIZE_MODELS, 'models');
  } else {
    host.innerHTML = `<div class="model-grid">${visible.map(modelCardHtml).join('')}</div>` + loadMoreHtml(visible.length, slice.length, PAGE_SIZE_MODELS, 'models');
  }
}

// ---------------------------------------------------------------------------
// Platforms view (gateways, routers, clouds, first-party APIs)
// ---------------------------------------------------------------------------
function platformCardHtml(p) {
  const color = CAT_COLOR[p.category] || '#818cf8';
  const cov = Math.round((p.coverage || 0) * 100);
  const doc = safeHref(p.doc);
  const where = p.api || p.doc || 'No public API base listed';
  return `<div class="pcard" role="button" tabindex="0" data-platform="${escAttr(p.id)}" aria-label="${escAttr(`${p.name}: ${p.matched} models in catalog, ${p.listed} listings`)}">
    <div class="pcard-top">
      ${avatarHtml({ name: p.name, color })}
      <div style="min-width:0;flex:1">
        <div class="pcard-name">${esc(p.name)}</div>
        <div style="margin-top:5px"><span class="pcat ${escAttr(p.category)}">${ico(CAT_ICON[p.category] || 'layers')} ${esc(CAT_LABEL[p.category] || p.category)}</span></div>
      </div>
    </div>
    <div class="pcard-stats">
      <div class="pcard-big">${fmtInt(p.matched)}<small>models in catalog</small></div>
      <div class="pcard-listed"><b>${fmtInt(p.listed)}</b> listings on platform</div>
    </div>
    <div class="meter-row" title="Share of the ${state.models.length}-model radar catalog this platform carries"><div class="meter"><i style="width:${cov}%"></i></div><span class="pct">${cov}%</span></div>
    <div class="pcard-api">${ico('plug')}<code>${esc(where)}</code></div>
    <div class="pcard-foot">
      <span class="env" title="${escAttr((p.env || []).join(', ') || p.npm || p.id)}">${esc((p.env && p.env[0]) || p.npm || p.id)}</span>
      ${doc ? `<a class="open-link" href="${escAttr(doc)}" target="_blank" rel="noopener noreferrer">Docs ${ico('external')}</a>` : ''}
    </div>
  </div>`;
}

function renderPlatformChart() {
  const body = document.getElementById('chart-platforms');
  if (!body) return;
  const mode = state.chartMode.platforms;
  const cardEl = body.closest('.chart-card');
  if (cardEl) $$('[data-mode]', cardEl).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  if (mode === 'table') renderPlatformBarsTable(body, state.platforms);
  else renderPlatformBars(body, state.platforms);
}

function filteredPlatforms() {
  const q = state.plat.q.trim().toLowerCase();
  const cat = state.plat.cat;
  const list = state.platforms.filter(p => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (q) {
      const hay = (p.name + ' ' + p.id + ' ' + (p.api || '') + ' ' + (p.doc || '') + ' ' + (p.npm || '') + ' ' + (p.env || []).join(' ')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (state.plat.sort === 'listed') list.sort((a, b) => b.listed - a.listed || a.name.localeCompare(b.name));
  else if (state.plat.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => b.matched - a.matched || b.listed - a.listed || a.name.localeCompare(b.name));
  return list;
}

function renderPlatformDirectory() {
  const host = $('#platformResults');
  if (!host) return;
  const filtered = filteredPlatforms();
  const cats = $('#platCats');
  if (cats) {
    const c = state.meta && state.meta.counts ? state.meta.counts.platformCategories || {} : {};
    const defs = [['all', 'All platforms', state.platforms.length], ['router', 'Routers & gateways', c.router || 0], ['cloud', 'Cloud & inference', c.cloud || 0], ['first-party', 'First-party APIs', c['first-party'] || 0]];
    cats.innerHTML = defs.map(([key, label, n]) => `<button type="button" data-cat="${key}" class="${state.plat.cat === key ? 'on' : ''}" aria-pressed="${state.plat.cat === key}">${esc(label)} <span style="opacity:.65">${fmtInt(n)}</span></button>`).join('');
  }
  if (!filtered.length) {
    host.innerHTML = `<div class="no-results">${ico('search')}<h3>No platforms match</h3><p>Try a different name, API host or category.</p><button class="btn btn-primary btn-sm" type="button" data-reset-plats>${ico('refresh')} Reset platform filters</button></div>`;
    return;
  }
  const visible = filtered.slice(0, state.plat.shown);
  host.innerHTML = `<div class="sec-sub" style="margin-bottom:11px">Showing ${fmtInt(visible.length)} of ${fmtInt(filtered.length)} platforms · ${fmtInt(filtered.reduce((s, p) => s + p.matched, 0))} catalog links · click a card for its models, API base and SDK</div>
    <div class="plat-grid">${visible.map(platformCardHtml).join('')}</div>` + loadMoreHtml(visible.length, filtered.length, PAGE_SIZE_PLATFORMS, 'platforms');
}

function renderPlatformsView() {
  const ps = state.platforms;
  const counts = (state.meta && state.meta.counts) || {};
  const c = counts.platformCategories || {};
  const kHost = $('#platformKpis');
  if (kHost) {
    kHost.innerHTML = [
      kpiHtml('server', 'Platforms tracked', fmtInt(ps.length), 'from the models.dev provider catalog'),
      kpiHtml('layers', 'Routers & gateways', fmtInt(c.router || 0), 'aggregators, coding-agent & model gateways'),
      kpiHtml('server', 'Cloud & inference', fmtInt(c.cloud || 0), 'Bedrock, Azure, Vertex, Groq, Together…'),
      kpiHtml('cpu', 'First-party APIs', fmtInt(c['first-party'] || 0), 'labs serving their own models'),
      kpiHtml('database', 'Model listings', fmtInt(counts.platformsListedModels || ps.reduce((s, p) => s + p.listed, 0)), 'offers across every platform'),
    ].join('');
  }
  renderPlatformChart();
  renderPlatformDirectory();
}

// ---------------------------------------------------------------------------
// Compare view
// ---------------------------------------------------------------------------
function quickPicks(exclude = []) {
  const ex = new Set(exclude);
  const usedLabs = new Set(exclude.map(id => byId(id) && byId(id).company).filter(Boolean));
  const picked = [];
  const pool = editionScope().length ? editionScope() : state.models;
  const sorted = [...pool].sort((a, b) => newestTs(b) - newestTs(a) || b.createdEpoch - a.createdEpoch);
  for (const m of sorted) {
    if (m.kind === 'router' || ex.has(m.id) || usedLabs.has(m.company)) continue;
    if (!(m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number')) continue;
    picked.push(m); usedLabs.add(m.company);
    if (picked.length >= 4) return picked;
  }
  for (const m of sorted) {
    if (m.kind === 'router' || ex.has(m.id) || usedLabs.has(m.company) || picked.some(p => p.id === m.id)) continue;
    picked.push(m); usedLabs.add(m.company);
    if (picked.length >= 4) return picked;
  }
  for (const m of sorted) {
    if (ex.has(m.id) || picked.some(p => p.id === m.id)) continue;
    picked.push(m);
    if (picked.length >= 4) break;
  }
  return picked;
}

const MOD_META = { text: ['text', 'Text'], image: ['image', 'Image'], pdf: ['file', 'PDF'], audio: ['audio', 'Audio'], video: ['video', 'Video'], embeddings: ['database', 'Embeddings'] };
function modChipHtml(tok) {
  const mm = MOD_META[tok] || ['layers', tok];
  return `<span class="chip cap">${ico(mm[0])} ${esc(mm[1])}</span>`;
}

function cmpColHead(m) {
  const tags = [
    isNewModel(m) ? '<span class="chip new">New</span>' : '',
    m.pricing.free ? '<span class="chip free">Free</span>' : '',
    m.kind === 'router' ? '<span class="chip router">Router</span>' : '',
    m.caps.openWeights ? `<span class="chip open">${ico('unlock')} Open weights</span>` : '',
    `<button class="cmp-btn" type="button" data-open-model="${escAttr(m.id)}" style="height:24px;font-size:10.5px">${ico('arrow-right')} Details</button>`,
  ].join('');
  return `<th><div class="cmp-col-head">
    <div class="cmp-col-top">
      ${companyAvatar(m, 'sm')}
      <div class="cmp-col-name"><div class="cmp-col-company">${esc(m.companyName)}</div><div class="cmp-col-title">${esc(m.name)}</div><div class="cmp-col-id">${esc(m.id)}</div></div>
      <button class="cmp-remove" type="button" data-remove-cmp="${escAttr(m.id)}" title="Remove from comparison" aria-label="${escAttr('Remove ' + m.name + ' from comparison')}">${ico('x')}</button>
    </div>
    <div class="d-tags">${tags}</div>
  </div></th>`;
}

function cmpSection(title, cols, rows) {
  return `<tr class="cmp-section-row"><th colspan="${cols.length + 1}"><span>${esc(title)}</span></th></tr>` + rows.join('');
}
function cmpLabel(label, sub) {
  return `<th class="rowhead">${esc(label)}${sub ? `<div class="cmp-muted" style="font-weight:400;margin-top:2px;font-size:11px">${esc(sub)}</div>` : ''}</th>`;
}
function cmpNumRow(label, sub, cols, getter, opts) {
  const vals = cols.map(getter);
  const nums = vals.filter(v => typeof v === 'number' && Number.isFinite(v));
  const best = nums.length >= 2 ? (opts.dir === 'min' ? Math.min(...nums) : Math.max(...nums)) : null;
  const distinct = best !== null && !nums.every(v => v === best);
  const maxVal = nums.length ? Math.max(...nums) : 0;
  const cells = vals.map(v => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return `<td><span class="cmp-muted">Not listed</span></td>`;
    const tag = distinct && v === best ? `<span class="best-tag">${ico(opts.dir === 'min' ? 'trend-down' : 'trend-up')}${esc(opts.best)}</span>` : '';
    const bar = (opts.noBar || maxVal <= 0 || v <= 0) ? '' : `<div class="cmp-bar" aria-hidden="true"><i style="width:${Math.max(2, (v / maxVal) * 100).toFixed(1)}%"></i></div>`;
    return `<td><div class="cmp-big">${opts.fmt(v)}${tag}</div>${bar}</td>`;
  }).join('');
  return `<tr>${cmpLabel(label, sub)}${cells}</tr>`;
}
function cmpTextRow(label, sub, cols, fn) {
  return `<tr>${cmpLabel(label, sub)}${cols.map(m => `<td>${fn(m)}</td>`).join('')}</tr>`;
}
function cmpBoolRow(label, sub, cols, getter) {
  return `<tr>${cmpLabel(label, sub)}${cols.map(m => {
    const v = getter(m);
    return `<td>${v ? `<span class="cmp-yes">${ico('check')} Yes</span>` : `<span class="cmp-no">${ico('x')} No</span>`}</td>`;
  }).join('')}</tr>`;
}

function cmpPricingSection(cols) {
  const pctFmt = v => v === 0 ? 'Free' : `${fmtUsd(v)}<small>/1M</small>`;
  const reqFmt = v => `${fmtUsd(v)}<small>/request</small>`;
  return [cmpSection('Pricing', cols, [
    cmpNumRow('Input price', 'USD per 1M tokens', cols, m => m.pricing.input, { dir: 'min', best: 'Lowest', fmt: pctFmt }),
    cmpNumRow('Output price', 'USD per 1M tokens', cols, m => m.pricing.output, { dir: 'min', best: 'Lowest', fmt: pctFmt }),
    cmpNumRow('Blended price · 3:1', '(3 × input + output) ÷ 4 · per 1M tokens', cols, m => blendedPrice(m), { dir: 'min', best: 'Lowest', fmt: pctFmt }),
    cmpNumRow('Cache read', 'USD per 1M cached input tokens', cols, m => m.pricing.cacheRead, { dir: 'min', best: 'Lowest', fmt: pctFmt }),
    cmpNumRow('Cache write', 'USD per 1M tokens written to cache', cols, m => m.pricing.cacheWrite, { dir: 'min', best: 'Lowest', fmt: pctFmt }),
    cmpNumRow('Web search', 'USD per search request', cols, m => m.pricing.webSearch, { dir: 'min', best: 'Lowest', fmt: reqFmt }),
    cmpTextRow('Pricing variants', 'standard, batch, free tier, TEE', cols, m => {
      const tags = m.variants.map(v => VARIANT_LABEL[v.tag] || v.tag);
      const batch = m.variants.find(v => v.tag === 'batch');
      return `<span class="chip-list" style="gap:4px">${tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</span>${batch && typeof batch.input === 'number' ? `<div class="cmp-muted" style="margin-top:5px">Batch: ${esc(fmtUsd(batch.input))} in · ${esc(fmtUsd(batch.output))} out per 1M</div>` : ''}`;
    }),
  ])];
}

function cmpCapacitySection(cols) {
  return [cmpSection('Capacity', cols, [
    cmpNumRow('Context window', 'maximum input tokens', cols, m => m.context, { dir: 'max', best: 'Largest', fmt: v => `${fmtCtx(v)}<small>tokens</small>` }),
    cmpNumRow('Max output', 'maximum completion tokens', cols, m => m.maxOutput, { dir: 'max', best: 'Largest', fmt: v => `${fmtCtx(v)}<small>tokens</small>` }),
    cmpTextRow('Knowledge cutoff', 'training data cutoff', cols, m => esc(fmtCutoff(m.knowledgeCutoff))),
    cmpTextRow('Released', 'models.dev release date', cols, m => esc(fmtDate(m.releaseDate))),
    cmpTextRow('Added to catalog', 'first listed on OpenRouter', cols, m => esc(fmtDate(m.listedAt))),
  ])];
}

function cmpModalitySection(cols) {
  return [cmpSection('Supported modalities', cols, [
    cmpTextRow('Inputs', 'accepted content types', cols, m => m.inputs.length ? `<div class="chip-list" style="gap:4px">${m.inputs.map(modChipHtml).join('')}</div>` : '<span class="cmp-muted">Not listed</span>'),
    cmpTextRow('Outputs', 'generated content types', cols, m => m.outputs.length ? `<div class="chip-list" style="gap:4px">${m.outputs.map(modChipHtml).join('')}</div>` : '<span class="cmp-muted">Not listed</span>'),
  ])];
}

function cmpCapabilitySection(cols) {
  const rows = [
    cmpBoolRow('Vision · image input', 'images accepted in the prompt', cols, m => m.caps.imageIn),
    cmpBoolRow('PDF & document input', 'files / PDFs accepted', cols, m => m.caps.pdfIn),
    cmpBoolRow('Audio input', 'audio accepted in the prompt', cols, m => m.caps.audioIn),
    cmpBoolRow('Video input', 'video accepted in the prompt', cols, m => m.caps.videoIn),
    cmpBoolRow('Audio output', 'generates audio', cols, m => m.caps.audioOut),
    cmpBoolRow('Image output', 'generates images', cols, m => m.caps.imageOut),
    cmpBoolRow('Video output', 'generates video', cols, m => m.caps.videoOut),
    cmpBoolRow('Reasoning', 'extended thinking / reasoning mode', cols, m => m.caps.reasoning),
    cmpTextRow('Reasoning effort', 'supported levels', cols, m => {
      if (!m.reasoning.supported) return '<span class="cmp-muted">Not supported</span>';
      const bits = [m.reasoning.mandatory ? 'Always on' : 'Can be disabled'];
      if (m.reasoning.efforts.length) bits.push('Efforts: ' + m.reasoning.efforts.join(', '));
      if (m.reasoning.defaultEffort) bits.push('Default: ' + m.reasoning.defaultEffort);
      return esc(bits.join(' · '));
    }),
    cmpBoolRow('Tool calling', 'function / tool use', cols, m => m.caps.tools),
    cmpBoolRow('Structured output', 'JSON schema / strict formats', cols, m => m.caps.structured),
    cmpBoolRow('Web search params', 'native web-search option', cols, m => m.caps.webSearch),
    cmpBoolRow('Prompt caching', 'cached-input pricing offered', cols, m => m.caps.caching),
    cmpBoolRow('Open weights', 'weights publicly available', cols, m => m.caps.openWeights),
  ];
  return [cmpSection('Capabilities', cols, rows)];
}

function cmpBenchmarkSection(cols) {
  const rows = [
    cmpNumRow('AA Intelligence Index', 'Artificial Analysis', cols, m => (m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number') ? m.benchmarks.aa.intelligence : null, { dir: 'max', best: 'Highest', fmt: v => String(v) }),
    cmpNumRow('Coding Agent Index', 'Artificial Analysis', cols, m => (m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.codingAgent === 'number') ? m.benchmarks.aa.codingAgent : null, { dir: 'max', best: 'Highest', fmt: v => String(v) }),
    cmpNumRow('Engineering Index', 'Artificial Analysis', cols, m => (m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.engineering === 'number') ? m.benchmarks.aa.engineering : null, { dir: 'max', best: 'Highest', fmt: v => String(v) }),
    cmpNumRow('Design Arena top Elo', 'best category score', cols, m => (m.benchmarks && m.benchmarks.designArena && typeof m.benchmarks.designArena.topElo === 'number') ? m.benchmarks.designArena.topElo : null, { dir: 'max', best: 'Highest', fmt: v => `${v}<small>Elo</small>` }),
    cmpTextRow('Design Arena top result', 'category, rank & win rate', cols, m => {
      const d = m.benchmarks && m.benchmarks.designArena;
      if (!d) return '<span class="cmp-muted">Not listed</span>';
      return `${esc(d.topCategory)} <span class="cmp-muted">(${esc(d.topArena)})</span>${d.topRank ? ` · rank <b>#${d.topRank}</b>` : ''}${d.topWinRate !== null ? ` · ${esc(String(d.topWinRate))}% win rate` : ''}`;
    }),
    cmpTextRow('Other AA indices', 'non-null category scores', cols, m => {
      const aa = m.benchmarks && m.benchmarks.aa;
      if (!aa) return '<span class="cmp-muted">Not listed</span>';
      const skip = new Set(['intelligence', 'codingAgent', 'engineering']);
      const bits = Object.entries(aa).filter(([k]) => !skip.has(k)).map(([k, v]) => `${(AA_LABELS[k] || k).replace(' Index', '')} ${v}`);
      return bits.length ? esc(bits.join(' · ')) : '<span class="cmp-muted">—</span>';
    }),
  ];
  return [cmpSection('Benchmarks', cols, rows)];
}

function cmpAccessSection(cols) {
  const rows = [
    cmpTextRow('Platforms offering it', 'matched via models.dev', cols, m => {
      const ids = m.platforms || [];
      if (!ids.length) return '<span class="cmp-muted">Not mapped</span>';
      const names = ids.map(id => state.platformById.get(id)).filter(Boolean).slice(0, 4).map(p => p.name);
      return `<div class="cmp-big">${ids.length}<small>platform${ids.length === 1 ? '' : 's'}</small></div><div class="cmp-muted" style="margin-top:4px;white-space:normal">${esc(names.join(', '))}${ids.length > names.length ? ` +${ids.length - names.length} more` : ''}</div>`;
    }),
    cmpTextRow('API endpoints', 'wire formats offered', cols, m => m.endpoints.length ? `<div class="chip-list" style="gap:4px">${m.endpoints.map(e => `<span class="chip">${esc(e)}</span>`).join('')}</div>` : '<span class="cmp-muted">Not listed</span>'),
    cmpTextRow('Tokenizer', 'as reported by OpenRouter', cols, m => esc(m.tokenizer || '—')),
    cmpBoolRow('Provider moderation', 'filtering flagged by OpenRouter', cols, m => m.moderated),
  ];
  return [cmpSection('Access & metadata', cols, rows)];
}

function cmpOverviewSection(cols) {
  return [cmpSection('Overview', cols, [
    cmpTextRow('Description', 'from the OpenRouter catalog', cols, m => `<div class="cmp-desc">${esc(m.description || 'No description provided.')}</div>`),
  ])];
}

function renderCompare() {
  const root = $('#compareRoot');
  if (!root) return;
  const cols = state.selected.map(byId).filter(Boolean);
  if (cols.length < 2) {
    const picks = quickPicks(state.selected);
    const one = cols[0];
    root.innerHTML = `<div class="compare-empty">
      <div class="ce-icon">${ico('columns')}</div>
      <div class="sec-kicker">Side-by-side</div>
      <h2>${one ? `Add one more model to compare with ${esc(one.name)}` : 'Compare models head-to-head'}</h2>
      <p>Pick any two to four models on the Models tab — or start from a suggestion below — and they line up here row by row: pricing, context, modalities, reasoning, tools, benchmarks, platform availability and more. Best values are tagged per row; the <button class="link-btn" type="button" data-nav="sources" style="font-size:inherit;vertical-align:baseline">sources &amp; methodology</button> tab explains where each number comes from.</p>
      <div class="hero-cta" style="margin-top:0">
        <button class="btn btn-primary" type="button" data-nav="models">${ico('grid')} Browse models</button>
        ${state.selected.length === 1 ? `<button class="btn btn-ghost" type="button" data-clear-sel>${ico('trash')} Clear selection</button>` : ''}
      </div>
      ${picks.length ? `<div class="suggest-row"><span class="lbl">${one ? 'Add a rival' : 'Quick-start matchups'}</span>${picks.map(m => `<button class="suggest-chip" type="button" data-add-cmp="${escAttr(m.id)}">${companyAvatar(m, 'sm')} ${esc(m.name)} <span class="cmp-muted">· ${esc(m.companyName)}</span></button>`).join('')}</div>` : ''}
    </div>`;
    return;
  }
  const head = cols.map(cmpColHead).join('');
  const body = [
    ...cmpPricingSection(cols), ...cmpCapacitySection(cols), ...cmpModalitySection(cols),
    ...cmpCapabilitySection(cols), ...cmpBenchmarkSection(cols), ...cmpAccessSection(cols), ...cmpOverviewSection(cols),
  ].join('');
  root.innerHTML = `<div class="compare-head">
      <div><div class="sec-kicker">Side-by-side</div><h2>Model comparison</h2><p>${cols.length} models · best value in each row carries an icon and label · prices in USD per 1M tokens via OpenRouter</p></div>
      <div class="compare-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-nav="models">${ico('plus')} Add model</button>
        <button class="btn btn-ghost btn-sm" type="button" data-nav="sources">${ico('info')} Sources</button>
        <button class="btn btn-ghost btn-sm" type="button" data-clear-sel>${ico('trash')} Clear all</button>
      </div>
    </div>
    <div class="cmp-scroll"><table class="cmp-table" aria-label="Model comparison table">
      <thead><tr><th class="rowhead">Attribute</th>${head}</tr></thead><tbody>${body}</tbody>
    </table></div>
    <p class="cmp-note">Benchmarks: <a href="https://artificialanalysis.ai" target="_blank" rel="noopener noreferrer">Artificial Analysis</a> and <a href="https://www.designarena.ai" target="_blank" rel="noopener noreferrer">Design Arena</a> indices as published in the <a href="https://openrouter.ai/models" target="_blank" rel="noopener noreferrer">OpenRouter catalog</a>. "Not listed" means the source did not publish a value for that model. Platform counts come from <a href="https://models.dev" target="_blank" rel="noopener noreferrer">models.dev</a>; pricing comes from the <a href="https://openrouter.ai/api/v1/models" target="_blank" rel="noopener noreferrer">OpenRouter Models API</a>. Prices are indicative and can change — open a model's dossier for its full pricing variants and parameters, or read the <button class="link-btn" type="button" data-nav="sources" style="font-size:inherit;vertical-align:baseline">methodology &amp; sources</button>.</p>`;
}

// ---------------------------------------------------------------------------
// Drawer (model dossier + platform dossier)
// ---------------------------------------------------------------------------
function saveDrawerScroll() {
  const el = $('.drawer-scroll');
  return el ? el.scrollTop : 0;
}

function openModel(id) {
  if (!byId(id)) return;
  state.lastFocus = document.activeElement;
  state.detail = id;
  state.platformDetail = null;
  state.drawerPlatAll = false;
  state.drawerScroll = 0;
  renderDrawer({ focus: true });
}

function openPlatform(id) {
  if (!state.platformById.has(id)) return;
  state.lastFocus = document.activeElement;
  state.platformDetail = id;
  state.detail = null;
  state.drawerPlatAll = false;
  state.drawerScroll = 0;
  renderDrawer({ focus: true });
}

function closeDrawer(opts = {}) {
  state.detail = null;
  state.platformDetail = null;
  state.drawerScroll = 0;
  const root = $('#drawerRoot');
  if (root) root.innerHTML = '';
  document.body.classList.remove('no-scroll');
  if (opts.restoreFocus !== false && state.lastFocus && typeof state.lastFocus.focus === 'function') {
    try { state.lastFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  state.lastFocus = null;
}

function renderDrawer(opts = {}) {
  const root = $('#drawerRoot');
  if (!root) return;
  if (!state.detail && !state.platformDetail) { root.innerHTML = ''; document.body.classList.remove('no-scroll'); return; }
  if (opts.restoreScroll !== undefined) state.drawerScroll = opts.restoreScroll;
  let inner = '', label = '', kind = '';
  if (state.detail) {
    const m = byId(state.detail);
    if (!m) { closeDrawer(); return; }
    inner = modelDrawerHtml(m); label = 'Model dossier: ' + m.name; kind = 'Model dossier';
  } else {
    const p = state.platformById.get(state.platformDetail);
    if (!p) { closeDrawer(); return; }
    inner = platformDrawerHtml(p); label = 'Platform dossier: ' + p.name; kind = 'Platform dossier';
  }
  root.innerHTML = `<div class="drawer-backdrop" data-close-drawer></div>
    <aside class="drawer" role="dialog" aria-modal="true" aria-label="${escAttr(label)}">
      <div class="drawer-top"><span class="dt-label">${kind}</span><button class="icon-btn" type="button" data-close-drawer aria-label="Close details">${ico('x')}</button></div>
      <div class="drawer-scroll">${inner}</div>
    </aside>`;
  document.body.classList.add('no-scroll');
  const scroller = root.querySelector('.drawer-scroll');
  if (scroller) scroller.scrollTop = state.drawerScroll || 0;
  if (opts.focus) {
    const btn = root.querySelector('.drawer-top [data-close-drawer]');
    if (btn) btn.focus({ preventScroll: true });
  }
}

function drawerPriceCell(label, v, unit) {
  let val = '—';
  if (typeof v === 'number' && Number.isFinite(v)) {
    val = v === 0 ? 'Free' : `${fmtUsd(v)}${unit ? `<small>${esc(unit)}</small>` : ''}`;
  }
  return `<div class="d-cell"><div class="k">${esc(label)}</div><div class="v">${val}</div></div>`;
}

const CAP_DEFS = [
  ['textIn', 'text', 'Text input'],
  ['textOut', 'text', 'Text output'],
  ['imageIn', 'image', 'Vision · image input'],
  ['pdfIn', 'file', 'PDF & document input'],
  ['audioIn', 'audio', 'Audio input'],
  ['videoIn', 'video', 'Video input'],
  ['imageOut', 'image', 'Image output'],
  ['audioOut', 'audio', 'Audio output'],
  ['videoOut', 'video', 'Video output'],
  ['reasoning', 'spark', 'Reasoning'],
  ['tools', 'tools', 'Tool calling'],
  ['structured', 'braces', 'Structured output'],
  ['webSearch', 'globe', 'Web search parameters'],
  ['caching', 'database', 'Prompt caching'],
  ['openWeights', 'unlock', 'Open weights'],
];

function modelDrawerHtml(m) {
  const sel = isSelected(m.id);
  const tags = [
    isNewModel(m) ? '<span class="chip new">New</span>' : '',
    m.pricing.free ? '<span class="chip free">Free</span>' : '',
    m.kind === 'router' ? '<span class="chip router">Router model</span>' : '',
    m.caps.openWeights ? `<span class="chip open">${ico('unlock')} Open weights</span>` : '',
    m.aliases.length ? `<span class="chip">${ico('layers')} ${esc(m.aliases[0])}</span>` : '',
  ].join('');
  const orUrl = safeHref(m.openrouterUrl);
  const hfUrl = m.huggingFaceId ? safeHref('https://huggingface.co/' + m.huggingFaceId) : null;

  // Pricing
  const pgrid = [
    drawerPriceCell('Input', m.pricing.input, '/1M'),
    drawerPriceCell('Output', m.pricing.output, '/1M'),
    drawerPriceCell('Blended · 3:1', blendedPrice(m), '/1M'),
    drawerPriceCell('Cache read', m.pricing.cacheRead, '/1M'),
    drawerPriceCell('Cache write', m.pricing.cacheWrite, '/1M'),
  ];
  const extra = [
    ['Web search', m.pricing.webSearch, '/request'],
    ['Per request', m.pricing.request, '/request'],
    ['Image input', m.pricing.image, '/1M img tokens'],
    ['Audio input', m.pricing.audio, '/1M audio tokens'],
    ['Audio output', m.pricing.audioOutput, '/1M audio tokens'],
    ['Image output', m.pricing.imageOutput, '/1M img tokens'],
    ['Internal reasoning', m.pricing.internalReasoning, '/1M'],
    ['Cache write · 1h', m.pricing.cacheWrite1h, '/1M'],
    ['Audio cache read', m.pricing.audioCache, '/1M'],
  ];
  for (const [label, v, unit] of extra) if (typeof v === 'number') pgrid.push(drawerPriceCell(label, v, unit));

  const variants = m.variants.length ? `<div style="overflow:auto;border-radius:12px;margin-top:10px">
    <table class="d-table"><thead><tr><th>Offer</th><th>Model ID</th><th class="num">Input $/M</th><th class="num">Output $/M</th></tr></thead><tbody>
    ${m.variants.map(v => `<tr>
      <td class="strong">${esc(VARIANT_LABEL[v.tag] || v.tag)}</td>
      <td style="font-family:var(--font-mono);font-size:11px">${esc(v.id)}</td>
      <td class="num">${priceTd(v.input)}</td>
      <td class="num">${priceTd(v.output)}</td>
    </tr>`).join('')}
    </tbody></table></div>` : '';
  const priceNote = (m.pricing.input === null && m.pricing.output === null)
    ? 'Variable pricing: this entry does not expose a fixed input or output price' + (m.pricing.request !== null ? `, but bills ${fmtUsd(m.pricing.request)} per request` : '') + '.'
    : 'USD via the OpenRouter catalog. Token prices are per 1M tokens; web search and per-request prices are per request. Blended price = (3 × input + output) ÷ 4.';

  // Facts
  const facts = [
    ['Release date', esc(fmtDate(m.releaseDate))],
    ['Added to catalog', esc(fmtDate(m.listedAt))],
    ['Knowledge cutoff', esc(fmtCutoff(m.knowledgeCutoff))],
    ['Context / max output', `${esc(fmtContextFull(m.context))} / ${esc(fmtContextFull(m.maxOutput))}`],
    ['Open weights', m.openWeights ? 'Yes' : 'No'],
    ['Provider moderation', m.moderated ? 'Flagged / moderated by OpenRouter' : 'Not flagged'],
    ['Tokenizer', esc(m.tokenizer || '—')],
    ['Catalog source', m.source === 'openrouter+models.dev' ? 'OpenRouter + models.dev' : 'OpenRouter'],
  ];
  if (m.huggingFaceId && hfUrl) facts.push(['Hugging Face', `<a href="${escAttr(hfUrl)}" target="_blank" rel="noopener noreferrer">${esc(m.huggingFaceId)}</a>`]);
  if (m.aliases.length) facts.push(['Latest-pointing aliases', m.aliases.map(esc).join(', ')]);
  facts.push(['Canonical ID', `<code style="font-family:var(--font-mono);font-size:11px">${esc(m.id)}</code>`]);
  const factsHtml = `<div class="d-kv">${facts.map(([k, v]) => `<div class="k">${esc(k)}</div><div class="v">${v}</div>`).join('')}</div>`;

  // Capabilities
  const capGrid = `<div class="cap-grid">${CAP_DEFS.map(([key, ic, label]) => {
    const on = Boolean(m.caps[key]);
    return `<div class="cap-item ${on ? 'on' : ''}">${ico(ic)}<span>${esc(label)}</span><span class="state">${on ? 'Yes' : 'No'}</span></div>`;
  }).join('')}</div>`;
  let reasonNote;
  if (m.reasoning.supported) {
    const bits = [`<b>${m.reasoning.mandatory ? 'Always on' : 'Can be toggled off'}</b>`];
    if (m.reasoning.efforts.length) bits.push('Effort levels: ' + m.reasoning.efforts.map(e => `<span class="chip muted" style="height:22px;font-family:var(--font-mono);font-size:10.5px">${esc(e)}</span>`).join(' '));
    if (m.reasoning.defaultEffort) bits.push(`Default effort: <b>${esc(m.reasoning.defaultEffort)}</b>`);
    reasonNote = `<div class="d-note">Reasoning mode: ${bits.join(' · ')}</div>`;
  } else {
    reasonNote = '<div class="d-note">This model does not advertise a reasoning mode in the catalog.</div>';
  }

  // Benchmarks
  let bench = '';
  const aa = m.benchmarks && m.benchmarks.aa;
  if (aa && Object.keys(aa).length) {
    const meters = Object.keys(AA_LABELS).filter(k => typeof aa[k] === 'number').map(k => {
      const v = aa[k];
      return `<div class="meter-item"><span>${esc(AA_LABELS[k])}</span><div class="meter"><i style="width:${Math.min(100, Math.max(0, v))}%"></i></div><span class="mv">${esc(String(v))}</span></div>`;
    }).join('');
    bench += `<div class="meter-list" style="margin-bottom:12px">${meters}</div>`;
  }
  const da = m.benchmarks && m.benchmarks.designArena;
  if (da && da.entries && da.entries.length) {
    bench += `<div style="overflow:auto;border-radius:12px"><table class="d-table"><thead><tr><th>Arena · category</th><th class="num">Elo</th><th class="num">Rank</th><th class="num">Win rate</th></tr></thead><tbody>
      ${da.entries.map(e => `<tr><td class="strong">${esc(e.arena)} <span style="color:var(--ink-3);font-weight:400">· ${esc(e.category)}</span></td><td class="num">${e.elo}</td><td class="num">${e.rank !== null ? '#' + e.rank : '—'}</td><td class="num">${e.winRate !== null ? e.winRate + '%' : '—'}</td></tr>`).join('')}
    </tbody></table></div>`;
  }
  if (!bench) bench = '<div class="d-empty">No benchmark scores are published for this model in the OpenRouter catalog.</div>';

  // Platforms
  const plats = state.platforms.filter(p => (m.platforms || []).includes(p.id));
  let platHtml;
  if (!plats.length) platHtml = '<div class="d-empty">No platform coverage mapped yet for this model in models.dev.</div>';
  else {
    const shown = state.drawerPlatAll ? plats : plats.slice(0, 12);
    platHtml = `<div class="plat-list">${shown.map(p => `<button class="plat-pill" type="button" data-open-platform="${escAttr(p.id)}">${ico(CAT_ICON[p.category] || 'server')} ${esc(p.name)}</button>`).join('')}</div>
      ${plats.length > 12 ? `<button class="link-btn" type="button" data-drawer-toggle="platforms" style="margin-top:9px">${state.drawerPlatAll ? 'Show fewer platforms' : `Show all ${plats.length} platforms`}</button>` : ''}`;
  }

  return `
    <div class="d-head">
      ${companyAvatar(m, 'lg')}
      <div class="d-head-main">
        <div class="d-company">${esc(m.companyName)}</div>
        <h2 class="d-name">${esc(m.name)}</h2>
        <div class="d-id">${esc(m.id)}</div>
        <div class="d-tags">${tags}</div>
      </div>
    </div>
    <div class="d-actions">
      <button class="btn ${sel ? 'btn-ghost' : 'btn-primary'} btn-sm" type="button" data-drawer-cmp="${escAttr(m.id)}">${ico(sel ? 'check' : 'plus')} ${sel ? 'In compare · remove' : 'Add to compare'}</button>
      ${orUrl ? `<a class="btn btn-ghost btn-sm" href="${escAttr(orUrl)}" target="_blank" rel="noopener noreferrer">OpenRouter ${ico('external')}</a>` : ''}
      ${hfUrl ? `<a class="btn btn-ghost btn-sm" href="${escAttr(hfUrl)}" target="_blank" rel="noopener noreferrer">Weights on HF ${ico('external')}</a>` : ''}
    </div>
    <p class="d-desc">${esc(m.description || 'No description was provided for this model in the catalog.')}</p>

    <div class="d-section">
      <h3 class="d-section-title">Pricing</h3>
      <div class="d-grid">${pgrid.join('')}</div>
      <div class="d-note">${esc(priceNote)}</div>
      ${variants}
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Modalities</h3>
      <div class="d-mod-row"><span class="lbl">Input</span><div class="chip-list">${m.inputs.map(modChipHtml).join('') || '<span class="cmp-muted">None listed</span>'}</div></div>
      <div class="d-mod-row"><span class="lbl">Output</span><div class="chip-list">${m.outputs.map(modChipHtml).join('') || '<span class="cmp-muted">None listed</span>'}</div></div>
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Capabilities</h3>
      ${capGrid}
      ${reasonNote}
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Benchmarks</h3>
      ${bench}
      <div class="d-note">Artificial Analysis indices and Design Arena Elo scores are shown as published in the OpenRouter catalog.</div>
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Available on ${plats.length} platform${plats.length === 1 ? '' : 's'}</h3>
      ${platHtml}
      <div class="d-note">Platform coverage comes from models.dev; a platform lists the model but may add its own pricing or limits.</div>
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Catalog facts</h3>
      ${factsHtml}
    </div>

    <div class="d-section">
      <h3 class="d-section-title">API &amp; parameters</h3>
      <div class="d-mod-row"><span class="lbl">Endpoints</span><div class="chip-list">${m.endpoints.length ? m.endpoints.map(e => `<span class="chip">${esc(e)}</span>`).join('') : '<span class="cmp-muted">None listed</span>'}</div></div>
      <div class="d-mod-row" style="align-items:flex-start"><span class="lbl">Parameters</span><div class="chip-list">${m.params.length ? m.params.map(p => `<span class="chip" style="font-family:var(--font-mono);font-size:10.5px">${esc(p)}</span>`).join('') : '<span class="cmp-muted">None listed</span>'}</div></div>
    </div>

    <div class="d-section">
      <h3 class="d-section-title">References &amp; links</h3>
      <div class="src-links" style="padding-top:0">
        ${orUrl ? `<a class="src-link" href="${escAttr(orUrl)}" target="_blank" rel="noopener noreferrer">${ico('external')}<code>OpenRouter · ${esc(m.id)}</code></a>` : ''}
        <a class="src-link" href="https://models.dev" target="_blank" rel="noopener noreferrer">${ico('external')}<code>models.dev · release &amp; provider data</code></a>
        ${aa ? `<a class="src-link" href="https://artificialanalysis.ai" target="_blank" rel="noopener noreferrer">${ico('external')}<code>Artificial Analysis · indices</code></a>` : ''}
        ${da ? `<a class="src-link" href="https://www.designarena.ai" target="_blank" rel="noopener noreferrer">${ico('external')}<code>Design Arena · Elo</code></a>` : ''}
        ${hfUrl ? `<a class="src-link" href="${escAttr(hfUrl)}" target="_blank" rel="noopener noreferrer">${ico('external')}<code>Hugging Face · ${esc(m.huggingFaceId)}</code></a>` : ''}
        <button class="src-link" type="button" data-nav="sources" style="cursor:pointer">${ico('info')}<code>How these numbers are computed</code></button>
      </div>
      <div class="d-note">Links open the original source pages. Benchmark values are republished from the OpenRouter catalog; platform coverage comes from models.dev.</div>
    </div>
  `;
}

function platformDrawerHtml(p) {
  const color = CAT_COLOR[p.category] || '#818cf8';
  const cov = Math.round((p.coverage || 0) * 100);
  const doc = safeHref(p.doc);
  const matched = state.models.filter(m => (p.modelIds || []).includes(m.id)).sort((a, b) => newestTs(b) - newestTs(a) || a.name.localeCompare(b.name));
  const limit = 48;
  const shown = state.drawerPlatAll ? matched : matched.slice(0, limit);
  const facts = [
    ['Category', esc(CAT_LABEL[p.category] || p.category)],
    ['Platform ID', `<code style="font-family:var(--font-mono);font-size:11px">${esc(p.id)}</code>`],
    ['API base', p.api ? `<code style="font-family:var(--font-mono);font-size:11px">${esc(p.api)}</code>` : '—'],
    ['Documentation', doc ? `<a href="${escAttr(doc)}" target="_blank" rel="noopener noreferrer">${esc(p.doc)} ${ico('external')}</a>` : '—'],
    ['SDK package', p.npm ? `<code style="font-family:var(--font-mono);font-size:11px">${esc(p.npm)}</code>` : '—'],
    ['Environment variables', (p.env && p.env.length) ? p.env.map(e => `<span class="chip" style="font-family:var(--font-mono);font-size:10.5px">${esc(e)}</span>`).join(' ') : '—'],
  ];
  const extraListed = Math.max(0, p.listed - matched.length);
  return `
    <div class="d-head">
      ${avatarHtml({ name: p.name, color, size: 'lg' })}
      <div class="d-head-main">
        <div class="d-company">Access platform</div>
        <h2 class="d-name">${esc(p.name)}</h2>
        <div class="d-tags"><span class="pcat ${escAttr(p.category)}">${ico(CAT_ICON[p.category] || 'layers')} ${esc(CAT_LABEL[p.category] || p.category)}</span></div>
      </div>
    </div>
    <div class="d-actions">
      ${doc ? `<a class="btn btn-primary btn-sm" href="${escAttr(doc)}" target="_blank" rel="noopener noreferrer">Open documentation ${ico('external')}</a>` : ''}
      ${p.api ? `<button class="btn btn-ghost btn-sm" type="button" data-copy-api="${escAttr(p.api)}">${ico('copy')} Copy API base</button>` : ''}
    </div>
    <div class="d-section" style="margin-top:18px">
      <h3 class="d-section-title">Coverage</h3>
      <div class="d-grid">
        <div class="d-cell"><div class="k">Models in radar catalog</div><div class="v">${fmtInt(matched.length)}</div></div>
        <div class="d-cell"><div class="k">Listings on platform</div><div class="v">${fmtInt(p.listed)}</div></div>
        <div class="d-cell"><div class="k">Catalog coverage</div><div class="v">${cov}%</div></div>
      </div>
      <div class="meter-row" style="margin-top:10px"><div class="meter"><i style="width:${cov}%"></i></div><span class="pct">${cov}%</span></div>
      <div class="d-note">Share of the ${fmtInt(state.models.length)}-model radar catalog that this platform carries, matched by model ID through models.dev.${extraListed > 0 ? ` It also lists ${fmtInt(extraListed)} other model${extraListed === 1 ? '' : 's'} not in the radar catalog.` : ''}</div>
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Models in the radar catalog (${fmtInt(matched.length)})</h3>
      ${matched.length ? `<div class="plat-list">${shown.map(m => `<button class="plat-pill" type="button" data-open-model="${escAttr(m.id)}">${ico('cpu')} ${esc(m.name)}</button>`).join('')}</div>
        ${matched.length > limit ? `<button class="link-btn" type="button" data-drawer-toggle="platModels" style="margin-top:9px">${state.drawerPlatAll ? 'Show fewer models' : `Show all ${fmtInt(matched.length)} models`}</button>` : ''}`
        : '<div class="d-empty">None of this platform\'s listed models are in the current radar catalog snapshot.</div>'}
    </div>

    <div class="d-section">
      <h3 class="d-section-title">Connection details</h3>
      <div class="d-kv">${facts.map(([k, v]) => `<div class="k">${esc(k)}</div><div class="v">${v}</div>`).join('')}</div>
      <div class="d-note">Provider metadata from models.dev. This dashboard does not fetch platform-specific prices or account limits.</div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Overview — market intel ("what buyers look for")
// ---------------------------------------------------------------------------
function intelCard(icon, title, why, picks, metricNote, emptyText = 'No models in this slice fit this signal.') {
  const rows = picks.length
    ? picks.map(p => `<button class="intel-row" type="button" data-open-model="${escAttr(p.m.id)}">
        ${companyAvatar(p.m, 'sm')}
        <span class="intel-main"><span class="intel-name">${esc(p.m.name)}</span><span class="intel-sub">${esc(p.sub)}</span></span>
        <span class="intel-stat">${esc(p.stat)}<small>${esc(p.unit)}</small></span>
      </button>`).join('')
    : `<div class="empty-note">${esc(emptyText)}</div>`;
  return `<div class="intel-card">
    <div class="intel-head"><span class="intel-ic">${ico(icon)}</span><div><div class="intel-title">${esc(title)}</div><div class="intel-why">${esc(why)}</div></div></div>
    <div class="intel-rows">${rows}</div>
    <div class="intel-foot">${metricNote}</div>
  </div>`;
}

function renderMarketIntel(slice) {
  const host = $('#marketIntel');
  if (!host) return;
  const n = slice.length;
  const scope = $('#marketScopeNote');
  if (scope) scope.textContent = `Computed live from ${fmtInt(n)} model${n === 1 ? '' : 's'} in view · sorted best-first · click any pick to open its dossier`;
  if (state.edition === 'free') { host.innerHTML = freeMarketIntel(slice); return; }
  const intelOf = m => (m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number') ? m.benchmarks.aa.intelligence : null;

  // 1. Intelligence per dollar
  const valuePicks = slice
    .filter(m => typeof m.pricing.input === 'number' && m.pricing.input > 0 && intelOf(m) !== null && blendedPrice(m) > 0)
    .map(m => { const b = blendedPrice(m); return { m, b, val: intelOf(m) / b }; })
    .sort((a, b) => b.val - a.val || intelOf(b.m) - intelOf(a.m))
    .slice(0, 3)
    .map(x => ({ m: x.m, stat: x.val.toFixed(1), unit: 'pts per $1', sub: `Intelligence ${intelOf(x.m)} · ${fmtUsd(x.b)} blended /1M` }));

  // 2. Cheapest long context (>= 1M tokens)
  const longPicks = slice
    .filter(m => (m.context || 0) >= 1000000 && typeof m.pricing.input === 'number' && m.pricing.input > 0)
    .sort((a, b) => a.pricing.input - b.pricing.input || (b.context || 0) - (a.context || 0))
    .slice(0, 3)
    .map(m => ({ m, stat: fmtUsd(m.pricing.input), unit: 'per 1M in', sub: `${fmtCtx(m.context)} context · ${intelOf(m) !== null ? 'Intel ' + intelOf(m) : 'no AA score'} · ${fmtCtx(m.maxOutput)} max out` }));

  // 3. Leading open-weights models
  const openScored = slice.filter(m => m.caps.openWeights && intelOf(m) !== null)
    .sort((a, b) => intelOf(b) - intelOf(a) || (a.pricing.input ?? 1e9) - (b.pricing.input ?? 1e9));
  const openBase = openScored.length ? openScored : slice.filter(m => m.caps.openWeights && typeof m.pricing.input === 'number' && m.pricing.input > 0).sort((a, b) => a.pricing.input - b.pricing.input);
  const openPicks = openBase.slice(0, 3).map(m => ({
    m,
    stat: intelOf(m) !== null ? String(intelOf(m)) : fmtUsd(m.pricing.input),
    unit: intelOf(m) !== null ? 'AA intel' : 'per 1M in',
    sub: openScored.length ? `${m.companyName} · ${fmtUsd(m.pricing.input)} in / ${fmtUsd(m.pricing.output)} out` : `${m.companyName} · open weights`,
  }));

  // 4. Widest platform availability
  const platPicks = slice.filter(m => m.platforms && m.platforms.length)
    .sort((a, b) => b.platforms.length - a.platforms.length || b.createdEpoch - a.createdEpoch)
    .slice(0, 3)
    .map(m => ({ m, stat: String(m.platforms.length), unit: 'platforms', sub: `${m.companyName} · ${m.caps.openWeights ? 'open weights · ' : ''}${fmtUsd(m.pricing.input)} in /1M` }));

  // 5. Lowest-cost reasoning
  const reasonPicks = slice.filter(m => m.caps.reasoning && typeof m.pricing.input === 'number' && m.pricing.input > 0 && blendedPrice(m) !== null)
    .sort((a, b) => blendedPrice(a) - blendedPrice(b) || intelOf(b) - intelOf(a))
    .slice(0, 3)
    .map(m => ({ m, stat: fmtUsd(blendedPrice(m)), unit: 'blended /1M', sub: `Intel ${intelOf(m) ?? '—'} · ${fmtUsd(m.pricing.input)} in / ${fmtUsd(m.pricing.output)} out` }));

  // 6. Design Arena leaders
  const daOf = m => (m.benchmarks && m.benchmarks.designArena) ? m.benchmarks.designArena : null;
  const daPicks = slice.filter(m => { const d = daOf(m); return d && typeof d.topElo === 'number'; })
    .sort((a, b) => daOf(b).topElo - daOf(a).topElo)
    .slice(0, 3)
    .map(m => {
      const d = daOf(m);
      return { m, stat: String(d.topElo), unit: 'Elo · Design Arena', sub: `${m.companyName} · ${d.topCategory}${d.topRank ? ` #${d.topRank}` : ''}${d.topWinRate !== null ? ` · ${d.topWinRate}% win` : ''}` };
    });

  host.innerHTML = [
    intelCard('trend-up', 'Best intelligence per dollar', 'Capability per dollar of blended token cost — the headline value question buyers ask.', valuePicks,
      'Score = AA Intelligence Index ÷ blended price <span class="formula">(3 × input + output) ÷ 4</span> per 1M tokens. Paid, scored models only.'),
    intelCard('layers', 'Cheapest 1M-token context', 'Long-context agents only become affordable when the input price stays low.', longPicks,
      'Paid models with a context window of at least <span class="formula">1,000,000 tokens</span>, sorted by input price per 1M tokens.'),
    intelCard('unlock', 'Leading open-weights models', 'Teams choosing self-hosting, fine-tuning or portability start with the strongest open model.', openPicks,
      'Open-weight models ranked by AA Intelligence Index, then lowest input price. Falls back to lowest price when no benchmark is published.'),
    intelCard('server', 'Widest platform availability', 'The more gateways carry a model, the easier provider switching, failover and regional routing become.', platPicks,
      'Matched platform count from models.dev — every router, cloud and first-party API that lists the model.'),
    intelCard('spark', 'Lowest-cost reasoning', 'Reasoning modes are now table stakes; the differentiator is what thinking costs.', reasonPicks,
      'Models advertising a reasoning mode with published paid pricing, ranked by blended price per 1M tokens.'),
    intelCard('star', 'Design Arena leaders', 'Design Arena Elo captures real-world UI, app and agent build quality — not just exam scores.', daPicks,
      'Highest Elo across the model\'s Design Arena categories, as republished in the OpenRouter catalog.'),
  ].join('');
}

function freeMarketIntel(slice) {
  const n = slice.length;
  const scope = $('#marketScopeNote');
  if (scope) scope.textContent = `Free-tier edition · ${fmtInt(n)} model${n === 1 ? '' : 's'} in scope · click any pick to open its dossier`;
  const byCaps = slice.slice().sort((a, b) => capCount(b) - capCount(a) || newestTs(b) - newestTs(a));
  const byCtx = slice.slice().sort((a, b) => (b.context || 0) - (a.context || 0) || newestTs(b) - newestTs(a));
  const byOffers = slice.slice().sort((a, b) => freeVariantCount(b) - freeVariantCount(a) || capCount(b) - capCount(a));
  const byPlatforms = slice.slice().sort((a, b) => (b.platforms ? b.platforms.length : 0) - (a.platforms ? a.platforms.length : 0) || newestTs(b) - newestTs(a));
  const byNew = slice.slice().sort((a, b) => newestTs(b) - newestTs(a));
  const mixed = slice.filter(m => !m.pricing.free && freeVariantCount(m) > 0).sort((a, b) => freeVariantCount(b) - freeVariantCount(a) || newestTs(b) - newestTs(a));
  const pick = (list, stat, unit, subFn) => list.slice(0, 3).map(m => ({ m, stat: stat(m), unit: unit(m), sub: subFn(m) }));
  return [
    intelCard('spark', 'Most capable free models', 'Capability breadth across modalities, reasoning, tooling and open weights.',
      pick(byCaps, m => String(capCount(m)), () => 'capabilities', m => `${m.companyName} · ${freeVariantCount(m)} free offer(s) · ${fmtCtx(m.context)} context`)),
    intelCard('layers', 'Largest free-context models', 'Long-context workloads on zero-cost entry points.',
      pick(byCtx, m => fmtCtx(m.context), () => 'context', m => `${m.companyName} · ${m.pricing.free ? 'base price $0' : 'base price ' + fmtUsd(m.pricing.input) + ' in'} · ${capCount(m)} capabilities`)),
    intelCard('unlock', 'Most free-tier offers', 'How many zero-cost variants a maker exposes — standard, batch, TEE or free tier.',
      pick(byOffers, m => String(freeVariantCount(m)), () => 'free offers', m => `${m.companyName} · ${m.pricing.free ? 'base price $0' : 'base price ' + fmtUsd(m.pricing.input) + ' in'} · ${capCount(m)} capabilities`)),
    intelCard('server', 'Widest free availability', 'The more gateways carry a free model, the easier it is to switch or fail over.',
      pick(byPlatforms, m => String(m.platforms ? m.platforms.length : 0), () => 'platforms', m => `${m.companyName} · ${freeVariantCount(m)} free offer(s) · ${fmtCtx(m.context)} context`)),
    intelCard('bolt', 'Newest free arrivals', 'Fresh zero-cost releases and free-tier additions from the last sync.',
      pick(byNew, m => (isNewModel(m) ? 'New' : fmtShortDate(m.releaseDate)), () => 'release', m => `${m.companyName} · ${freeVariantCount(m)} free offer(s) · ${fmtUsd(m.pricing.input)} in / ${fmtUsd(m.pricing.output)} out`)),
    intelCard('spark', 'Free base with paid upgrades', 'Models that are free at base but expose paid tiers — useful when free limits are hit.',
      pick(mixed, m => String(m.variants.length), () => 'pricing variants', m => `${m.companyName} · ${freeVariantCount(m)} free · ${m.variants.length - freeVariantCount(m)} paid offer(s) · ${fmtUsd(m.pricing.input)} in base`)),
  ].join('');
}

// ---------------------------------------------------------------------------
// Sources & references view
// ---------------------------------------------------------------------------
function refLink(href, label) {
  const u = safeHref(href);
  if (!u) return '';
  return `<a class="src-link" href="${escAttr(u)}" target="_blank" rel="noopener noreferrer">${ico('external')}<code>${esc(label)}</code></a>`;
}

function sourceCard({ name, role, badge, neutral = false, color, desc, bullets, links }) {
  return `<article class="src-card">
    <div class="src-top">
      ${avatarHtml({ name, color })}
      <div style="min-width:0"><div class="src-name">${esc(name)}</div><div class="src-role">${esc(role)}</div></div>
      <span class="src-badge ${neutral ? 'neutral' : ''}">${ico(neutral ? 'info' : 'check')} ${esc(badge)}</span>
    </div>
    <p class="src-desc">${desc}</p>
    <ul class="src-list">${bullets.map(b => `<li>${b}</li>`).join('')}</ul>
    <div class="src-links">${links.join('')}</div>
  </article>`;
}

function renderSourcesView() {
  const host = $('#sourcesRoot');
  if (!host) return;
  const meta = state.meta || {};
  const counts = meta.counts || {};
  const src = meta.sources || {};
  const or = src.openrouter || {}, md = src.modelsdev || {};
  const cat = counts.platformCategories || {};
  const aaCount = state.models.filter(m => m.benchmarks && m.benchmarks.aa).length;
  const daCount = state.models.filter(m => m.benchmarks && m.benchmarks.designArena).length;
  const origin = location.origin;

  const cards = [
    sourceCard({
      name: 'OpenRouter', role: 'Primary catalog · live fetch', badge: 'Live fetch', color: '#6467F2',
      desc: `Source of the radar catalog: <b>${fmtInt(or.count || counts.rawOpenRouter || 0)}</b> raw model entries on the last sync (${or.ms !== null && or.ms !== undefined ? fmtInt(or.ms) + ' ms' : '—'}), merged into <b>${fmtInt(counts.models || 0)}</b> distinct models with <b>${fmtInt(counts.variants || 0)}</b> pricing offers.`,
      bullets: [
        'Model IDs, display names, descriptions, created dates and canonical slugs.',
        'Token pricing: input, output, cache read/write, image/audio token rates; per-request and web-search fees.',
        'Context length, max completion tokens, input/output modalities, supported parameters, reasoning metadata and wire endpoints.',
        `Benchmarks: Artificial Analysis indices on ${fmtInt(aaCount)} models and Design Arena Elo on ${fmtInt(daCount)} models.`,
      ],
      links: [refLink('https://openrouter.ai/api/v1/models', 'openrouter.ai/api/v1/models'), refLink('https://openrouter.ai/models', 'openrouter.ai/models'), refLink('https://openrouter.ai/docs', 'openrouter.ai/docs')],
    }),
    sourceCard({
      name: 'models.dev', role: 'Release metadata & access platforms · live fetch', badge: 'Live fetch', color: '#38bdf8',
      desc: `Open community catalog of AI providers and models: <b>${fmtInt(md.count || counts.rawModelsDev || 0)}</b> model listings across <b>${fmtInt(counts.providersModelsDev || md.providers || 0)}</b> providers (${md.ms !== null && md.ms !== undefined ? fmtInt(md.ms) + ' ms' : '—'}). Powers release dates, reasoning options and the Platforms tab.`,
      bullets: [
        `Routing / gateways: ${fmtInt(cat.router || 0)} providers including OpenRouter, Kilo Gateway, Vercel AI Gateway, NanoGPT and Requesty.`,
        `Cloud & inference: ${fmtInt(cat.cloud || 0)} providers such as Amazon Bedrock, Azure, Google Vertex, Groq and Together.`,
        `First-party APIs: ${fmtInt(cat['first-party'] || 0)} labs serving their own models directly.`,
        'Per platform: model list, API base URL, docs link, SDK package name, env variable names, release dates and knowledge cutoffs.',
      ],
      links: [refLink('https://models.dev/api.json', 'models.dev/api.json'), refLink('https://models.dev', 'models.dev')],
    }),
    sourceCard({
      name: 'Artificial Analysis', role: 'Capability benchmarks · republished', badge: 'Via OpenRouter', neutral: true, color: '#22d3ee',
      desc: 'Independent benchmark house behind the <b>Intelligence Index</b>, <b>Coding Agent Index</b>, Engineering Index and other category scores used in the scatter plot, comparison and market intel. Values are read from OpenRouter\'s <code>benchmarks.artificial_analysis</code> field.',
      bullets: [
        `Coverage on the last sync: ${fmtInt(aaCount)} of ${fmtInt(counts.models || 0)} catalog models publish at least one AA index.`,
        'Null indices are left out (never treated as zero).',
        'Sub-scores shown: intelligence, coding agent, engineering, finance, strategy, legal, healthcare, economics, cyber and more when present.',
      ],
      links: [refLink('https://artificialanalysis.ai', 'artificialanalysis.ai'), refLink('https://openrouter.ai/models', 'OpenRouter benchmark field')],
    }),
    sourceCard({
      name: 'Design Arena', role: 'Real-world build quality · republished', badge: 'Via OpenRouter', neutral: true, color: '#f472b6',
      desc: 'Community Elo leaderboards for models and agents completing practical build tasks (fullstack, web apps, 3D, games, data-viz, spreadsheets and more). Values are read from OpenRouter\'s <code>benchmarks.design_arena</code> field.',
      bullets: [
        `Coverage on the last sync: ${fmtInt(daCount)} of ${fmtInt(counts.models || 0)} catalog models publish Design Arena results.`,
        'Each entry carries arena, category, Elo, rank and win rate; the dossier shows the top 8 categories per model.',
        'Comparison tables use the model\'s highest Elo plus its category and rank.',
      ],
      links: [refLink('https://www.designarena.ai', 'designarena.ai'), refLink('https://openrouter.ai/models', 'OpenRouter benchmark field')],
    }),
    sourceCard({
      name: 'Provider & platform docs', role: 'Verify at source', badge: 'Per dossier', neutral: true, color: '#34d399',
      desc: 'Every model dossier links back to its OpenRouter model page, its Hugging Face weights page when available, and the benchmark homes. Every platform card opens that platform\'s own docs, API base and SDK from models.dev.',
      bullets: [
        'Open a model → "References & links" section for source pages.',
        'Platforms tab → click a gateway or cloud for API base, docs, SDK and env variables.',
        'Pricing and limits on a platform\'s own docs always take precedence over this mirror.',
      ],
      links: [refLink('https://openrouter.ai/models', 'OpenRouter model pages'), refLink('https://models.dev', 'models.dev providers')],
    }),
    STATIC ? sourceCard({
      name: 'Static build & rebuild pipeline', role: 'Snapshot delivered as static JSON', badge: 'Static build', neutral: true, color: '#fbbf24',
      desc: `This public copy is a static website with no server and no API keys. A scheduled build re-fetches OpenRouter and models.dev every <b>${fmtInt(meta.refreshMinutes || 30)} minutes</b>, normalises the catalog, publishes a new <code>data/snapshot.json</code>, and open tabs hot-swap to it automatically.`,
      bullets: [
        `<code>data/snapshot.json</code> — the complete normalised snapshot (models, labs, platforms, changes) fetched by the browser.`,
        'The refresh button re-checks the snapshot URL; it loads a newer build if one exists and otherwise reports that you are up to date.',
        'No cookies, no analytics, no accounts, no API keys. Compare selections are stored only in your browser (localStorage).',
        'Rebuilds run on GitHub Actions (scheduled workflow) and deploy the <code>dist/</code> folder to GitHub Pages — or any static host.',
      ],
      links: [refLink(origin + '/data/snapshot.json', 'data/snapshot.json')],
    }) : sourceCard({
      name: 'Model Radar local API', role: 'Snapshot, live events & refresh', badge: 'Local', neutral: true, color: '#fbbf24',
      desc: `This dashboard runs locally on Node with no API keys. The browser reads a normalised snapshot that the server rebuilds every <b>${fmtInt(meta.refreshMinutes || 5)} minutes</b> and pushes to open tabs over Server-Sent Events.`,
      bullets: [
        `<code>GET /api/models</code> — full normalised snapshot (models, labs, platforms, changes).`,
        `<code>GET /api/status</code> — sync state, next refresh, source health. <code>POST /api/refresh</code> — trigger a sync now.`,
        `<code>GET /api/events</code> — SSE stream of <code>updated</code> / <code>status</code> events.`,
        'Last persisted snapshot: <code>ai-models-radar/data/snapshot.json</code>.',
      ],
      links: [refLink(origin + '/api/models', '/api/models'), refLink(origin + '/api/status', '/api/status')],
    }),
  ].join('');

  const liveLine = `<div class="src-live">
    <span>${ico('clock')} ${STATIC ? 'Snapshot built' : 'Last sync'}: <b>${esc(meta.fetchedAt ? fmtDate(meta.fetchedAt) + ' · ' + fmtTimeLocal(meta.fetchedAt) : '—')}</b></span>
    <span>${STATIC ? 'Rebuild schedule' : 'Auto-refresh'}: every <b>${fmtInt(meta.refreshMinutes || (STATIC ? 30 : 5))} min</b></span>
    <span>OpenRouter: <b>${or.ok ? 'online' : 'error'}</b> (${fmtInt(or.count || 0)} entries)</span>
    <span>models.dev: <b>${md.ok ? 'online' : 'error'}</b> (${fmtInt(md.count || 0)} listings / ${fmtInt(counts.providersModelsDev || 0)} providers)</span>
    <span>Merged catalog: <b>${fmtInt(counts.models || 0)} models · ${fmtInt(counts.labs || 0)} labs · ${fmtInt(counts.platforms || state.platforms.length)} platforms</b></span>
  </div>`;

  const methodology = `<ul class="method-list">
    <li><b>Model identity.</b> OpenRouter entries are grouped by base slug; <code class="formula">:batch</code>, <code class="formula">:free</code> and <code class="formula">:tee</code> offers fold into one model with a pricing-variant table. "Latest"-style alias pointers attach to their target as aliases instead of being double-counted.</li>
    <li><b>Price units.</b> OpenRouter reports token prices in USD per token; Model Radar multiplies by 1,000,000 to show USD per 1M tokens. Web-search and per-request fees stay per request. Negative or missing prices display as "Variable" or "Not listed". A model counts as free only when input and output are $0 and there is no per-request fee.</li>
    <li><b>Blended price.</b> <span class="formula">(3 × input + output) ÷ 4</span> — weights output at one third of input, a common agentic workload mix. Shown alongside raw input/output prices wherever it is used.</li>
    <li><b>Median input price by lab.</b> Labs are ranked by paid-model count and the top ten are shown; the bar is the median input price across that lab's paid models in the current filter (free and variable-priced models excluded).</li>
    <li><b>Capability heatmap.</b> Each cell is the share of a lab's models in the current filter that support a flag: image input, PDF/file input, audio (in or out), video (in or out), reasoning, tools, open weights. Percentages are printed in every cell.</li>
    <li><b>Intelligence per dollar.</b> <span class="formula">AA Intelligence Index ÷ blended price</span> for paid models with a published intelligence score. Higher means more measured capability per dollar of list price.</li>
    <li><b>Platform coverage.</b> A platform counts a model when a models.dev listing's canonical ID or model key matches the radar catalog slug. Provider-specific aliases that do not match are not counted, so coverage is a conservative lower bound.</li>
    <li><b>Freshness signals.</b> "New" means the release or listing date is within 21 days. "Listed this month" counts OpenRouter catalog additions in the current calendar month. The change feed diffs consecutive snapshots for new models, price moves, context/output changes, new capability flags and new platforms.</li>
  </ul>`;

  const dictRows = [
    ['Model name & ID', 'Claude Opus 5.5 · anthropic/claude-opus-5.5', 'OpenRouter'],
    ['Input / output price', '$4 / $20 per 1M tokens', 'OpenRouter pricing'],
    ['Cache read / write', '$0.20 / $5 per 1M tokens', 'OpenRouter pricing'],
    ['Batch / free / TEE offers', 'Claude Opus 5.5 (batch) · $2 / $10', 'OpenRouter variants'],
    ['Context / max output', '1M / 128K tokens', 'OpenRouter (models.dev fallback)'],
    ['Modalities', 'text + image + PDF in → text out', 'OpenRouter architecture + models.dev'],
    ['Reasoning & efforts', 'Always on · low → max · default high', 'OpenRouter + models.dev reasoning options'],
    ['Tools · structured · web search', 'Yes · Yes · No', 'OpenRouter supported parameters / models.dev'],
    ['Knowledge cutoff & release date', 'Jun 2026 · 22 Sep 2026', 'models.dev (fallback OpenRouter)'],
    ['AA Intelligence / Coding Agent', '55 / 58', 'OpenRouter → Artificial Analysis'],
    ['Design Arena', 'Elo 1,466 · fullstack #1 · 71.5% win', 'OpenRouter → Design Arena'],
    ['Platforms offering it', '14 platforms · OpenRouter, Kilo Gateway, …', 'models.dev providers'],
    ['Open weights', 'Yes / No', 'OpenRouter + models.dev'],
  ];
  const dictHtml = `<div class="table-wrap" style="max-height:none"><table class="dtable">
    <thead><tr><th>Field</th><th>What it shows</th><th>Source</th></tr></thead>
    <tbody>${dictRows.map(([a, b, c]) => `<tr><td class="strong">${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody>
  </table></div>`;

  const buyer = [
    ['database', 'Effective price, not headline price', 'Check output price, cache read/write, batch and free tiers, and the 3:1 blended cost for your prompt-to-completion mix.'],
    ['layers', 'Context vs max output', 'A 1M-token input window does not mean 1M-token answers — max output is a separate limit shown on every card.'],
    ['image', 'Input modalities', 'Does the model actually accept image, PDF, audio or video? Use the Supports chips and compare rows to filter.'],
    ['spark', 'Reasoning mode & effort', 'Is reasoning always on or toggleable, which effort levels exist, and how are reasoning tokens billed?'],
    ['tools', 'Tooling & structured output', 'Function calling, JSON-schema output, parallel tools and native web-search options decide agent reliability.'],
    ['star', 'Independent benchmarks', 'Use AA Intelligence for reasoning and coding agents, and Design Arena Elo for real-world UI, app and agent builds.'],
    ['unlock', 'Open weights & licence', 'Self-hosting, fine-tuning, data residency and long-term availability depend on open weights.'],
    ['server', 'Availability & freshness', 'How many gateways carry it, what the knowledge cutoff is, and how recently it was released or repriced.'],
  ];
  const buyerHtml = `<div class="buyer-grid">${buyer.map(([ic, t, d]) => `<div class="buyer-item"><b>${ico(ic)} ${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>`;

  const editionIntro = state.edition === 'all'
    ? `<div class="doc-panel v2-edition-card"><h3>${ico('layers')} All-models edition · ${fmtInt(editionScope().length)} models</h3><p>Default full-catalogue view: every tracked model, with no edition filter. Use the header switch to focus on BEST (models with a published AA Intelligence Index) or FREE (zero-cost / free-tier models).</p></div>`
    : state.edition === 'best'
    ? `<div class="doc-panel v2-edition-card"><h3>${ico('star')} Best-models edition · ${fmtInt(editionScope().length)} scored models</h3><p>This edition scopes the dashboard to models with a published Artificial Analysis Intelligence Index, ranked by measured capability. It is built for comparison and selection: use the leaderboard, spotlight and scatter to shortlist, then open a dossier for benchmarks, pricing variants and platform coverage.</p></div>`
    : `<div class="doc-panel v2-edition-card"><h3>${ico('unlock')} Free-tier edition · ${fmtInt(editionScope().length)} free models / offers</h3><p>This edition scopes the dashboard to zero-cost base models and any model exposing a free-tier variant. It highlights capability breadth, free-tier offer counts, context and platform availability — with no key and no usage fees.</p></div>`;

  host.innerHTML = `
    ${editionIntro}
    <div class="doc-panel">
      <h3>${ico('activity')} Live pipeline status</h3>
      ${liveLine}
    </div>
    <div class="src-grid">${cards}</div>

    <div class="src-section">
      <div class="sec-head" style="margin-top:0">
        <div><div class="sec-kicker">Methodology</div><h2 class="sec-title">How the numbers are computed</h2></div>
        <div class="sec-sub">No invented scores — every derived figure is a stated formula over the sources above</div>
      </div>
      <div class="doc-panel">${methodology}</div>
    </div>

    <div class="src-section">
      <div class="sec-head" style="margin-top:0">
        <div><div class="sec-kicker">Field guide</div><h2 class="sec-title">Data dictionary</h2></div>
        <div class="sec-sub">What each field means and where it comes from</div>
      </div>
      <div class="doc-panel" style="padding:14px">${dictHtml}</div>
    </div>

    <div class="src-section">
      <div class="sec-head" style="margin-top:0">
        <div><div class="sec-kicker">Buyer checklist</div><h2 class="sec-title">What to look for when choosing a model</h2></div>
        <div class="sec-sub">The eight questions that matter most in current model evaluations</div>
      </div>
      <div class="doc-panel">${buyerHtml}</div>
    </div>

    <div class="src-section">
      <div class="sec-head" style="margin-top:0">
        <div><div class="sec-kicker">Read before deciding</div><h2 class="sec-title">Known caveats &amp; attribution</h2></div>
      </div>
      <div class="doc-panel">
        <ul class="caveat-list">
          <li><b>Benchmark coverage is partial.</b> ${fmtInt(aaCount)} models publish an AA index and ${fmtInt(daCount)} publish Design Arena results in the OpenRouter catalog. A missing score is "Not listed", never zero.</li>
          <li><b>Benchmarks are republished.</b> Artificial Analysis and Design Arena values come from OpenRouter's catalog fields. See their sites for methodology, evaluation dates and licensing.</li>
          <li><b>Prices are list prices at sync time.</b> Promotions, volume tiers, regional pricing, batch discounts and platform-specific offers can differ. Variable-priced routers are shown as "Variable".</li>
          <li><b>Platform coverage is a lower bound.</b> Matching uses model IDs and canonical IDs from models.dev; provider-specific aliases that do not match are not counted.</li>
          <li><b>Metadata can lag.</b> models.dev is community-maintained, so release dates, knowledge cutoffs and reasoning options may be missing or trail vendor announcements. Each model dossier links to the primary sources.</li>
          <li><b>Read-only and privacy-friendly.</b> ${STATIC ? 'This public build is a static site: no server-side code runs for visitors, no cookies or analytics are set, no API keys are used, and the only browser storage is your local compare selection (localStorage).' : 'Model Radar runs on 127.0.0.1 with Node built-ins, stores no API keys or account data, and is not affiliated with any vendor listed.'}</li>
        </ul>
        <div class="src-live" style="margin-top:14px">
          <span>Attribution: <b>OpenRouter</b> · <b>models.dev</b> · <b>Artificial Analysis</b> · <b>Design Arena</b> and the respective model providers.</span>
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Events + init
// ---------------------------------------------------------------------------
function bindGlobalEvents() {
  document.addEventListener('click', e => {
    if (e.target.closest('#edAll')) { setEdition('all'); return; }
    if (e.target.closest('#edFree')) { setEdition('free'); return; }
    if (e.target.closest('#edBest')) { setEdition('best'); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { e.preventDefault(); setView(nav.dataset.nav); return; }
    if (e.target.closest('#refreshBtn')) { manualRefresh(); return; }
    if (e.target.closest('#cmpGo')) { if (state.selected.length >= 2) setView('compare'); return; }
    if (e.target.closest('#cmpClear')) { clearSelection(); return; }

    const modeBtn = e.target.closest('.chart-card [data-mode]');
    if (modeBtn) {
      const card = modeBtn.closest('.chart-card');
      const key = card.dataset.chart;
      const mode = modeBtn.dataset.mode;
      if (key && (mode === 'chart' || mode === 'table')) {
        state.chartMode[key] = mode;
        if (key === 'platforms') renderPlatformChart();
        else renderCharts(state.slice && state.slice.length !== undefined ? state.slice : filteredModels());
      }
      return;
    }

    const openM = e.target.closest('[data-open-model]');
    if (openM) { e.preventDefault(); openModel(openM.dataset.openModel); return; }
    const openP = e.target.closest('[data-open-platform]');
    if (openP) { e.preventDefault(); openPlatform(openP.dataset.openPlatform); return; }
    if (e.target.closest('[data-close-drawer]')) { closeDrawer(); return; }
    const dCmp = e.target.closest('[data-drawer-cmp]');
    if (dCmp) { toggleCompare(dCmp.dataset.drawerCmp); return; }
    const drawerToggle = e.target.closest('[data-drawer-toggle]');
    if (drawerToggle) { const sc = saveDrawerScroll(); state.drawerPlatAll = !state.drawerPlatAll; renderDrawer({ restoreScroll: sc }); return; }
    const copyApi = e.target.closest('[data-copy-api]');
    if (copyApi) {
      const val = copyApi.dataset.copyApi || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(() => toast(`${ico('check')} <b>API base copied:</b> ${esc(val)}`)).catch(() => toast(`${ico('info')} Copy failed — select the API base manually.`));
      }
      return;
    }

    const rm = e.target.closest('[data-remove-cmp]');
    if (rm) { toggleCompare(rm.dataset.removeCmp); return; }
    const add = e.target.closest('[data-add-cmp]');
    if (add) { toggleCompare(add.dataset.addCmp); return; }
    if (e.target.closest('[data-clear-sel]')) { clearSelection(); return; }
    if (e.target.closest('[data-reset-filters]')) { resetFilters(); return; }
    if (e.target.closest('[data-reset-plats]')) {
      state.plat = { q: '', cat: 'all', sort: 'matched', shown: PAGE_SIZE_PLATFORMS };
      const ps = $('#platSearch'); if (ps) ps.value = '';
      const pso = $('#platSort'); if (pso) pso.value = 'matched';
      renderPlatformDirectory();
      return;
    }

    if (e.target.closest('#loadMore')) {
      if (e.target.closest('#platformResults')) { state.plat.shown += PAGE_SIZE_PLATFORMS; renderPlatformDirectory(); }
      else { state.shown += PAGE_SIZE_MODELS; renderModels(state.slice); }
      return;
    }

    const pcard = e.target.closest('.pcard');
    if (pcard) { if (e.target.closest('a')) return; openPlatform(pcard.dataset.platform); return; }

    const card = e.target.closest('#modelsResults [data-model]');
    if (card) {
      const cmp = e.target.closest('[data-cmp]');
      if (cmp) { e.stopPropagation(); toggleCompare(cmp.dataset.cmp); return; }
      openModel(card.dataset.model);
      return;
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (state.detail || state.platformDetail) { closeDrawer(); }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const t = e.target;
      if (t && t.matches && t.matches('.mcard')) { e.preventDefault(); openModel(t.dataset.model); }
      else if (t && t.matches && t.matches('.pcard')) { e.preventDefault(); openPlatform(t.dataset.platform); }
    }
  });

  const sortSel = $('#sortSelect');
  if (sortSel) sortSel.addEventListener('change', () => {
    state.sort = sortSel.value;
    state.shown = PAGE_SIZE_MODELS;
    if (state.view === 'models') { state.slice = filteredModels(); renderModels(state.slice); }
    else if (state.view === 'overview') { state.slice = filteredModels(); renderLower(state.slice); }
  });

  $$('#view-models [data-layout]').forEach(b => b.addEventListener('click', () => {
    state.layout = b.dataset.layout;
    state.shown = PAGE_SIZE_MODELS;
    renderModels(state.slice);
  }));

  const pSearch = $('#platSearch');
  if (pSearch) pSearch.addEventListener('input', () => {
    clearTimeout(platSearchTimer);
    platSearchTimer = setTimeout(() => { state.plat.q = pSearch.value; state.plat.shown = PAGE_SIZE_PLATFORMS; renderPlatformDirectory(); }, 140);
  });
  const pSort = $('#platSort');
  if (pSort) pSort.addEventListener('change', () => { state.plat.sort = pSort.value; state.plat.shown = PAGE_SIZE_PLATFORMS; renderPlatformDirectory(); });
  const pCats = $('#platCats');
  if (pCats) pCats.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.plat.cat = b.dataset.cat;
    state.plat.shown = PAGE_SIZE_PLATFORMS;
    renderPlatformDirectory();
  });

  window.addEventListener('popstate', () => { const v = parseHash(); if (v !== state.view) setView(v, { fromHash: true }); });
  window.addEventListener('hashchange', () => { const v = parseHash(); if (v !== state.view) setView(v, { fromHash: true }); });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.view === 'overview') renderCharts(state.slice);
      else if (state.view === 'platforms') renderPlatformChart();
    }, 170);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.booted) pollStatus(); });
}

function init() {
  state.edition = loadEdition();
  updateEditionUI();
  buildRail();
  initChartsGrid();
  applyEditionDefaults();
  state.selected = loadSelection();
  const v = parseHash();
  state.view = v;
  for (const vv of VIEWS) { const el = document.getElementById('view-' + vv); if (el) el.hidden = vv !== v; }
  updateNav();
  updateTray();
  tick();
  bindGlobalEvents();
  loadData();
  connectEvents();
  setInterval(tick, 1000);
  setInterval(pollStatus, STATIC ? 60000 : 12000);
}

init();



