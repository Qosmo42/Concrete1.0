// MODEL RADAR — chart module (zero dependencies, SVG + HTML, validated dark palette).
// Colors: categorical slots 1/2 (#338ced / #e76624) on panel surface #0d1628; text stays in ink tokens.
// Every chart has a hover + keyboard tooltip and a table twin rendered by the companion *Table() function.

const NS = 'http://www.w3.org/2000/svg';
export const C = {
  s1: '#338ced',
  s2: '#e76624',
  s3: '#00a888',
  surface: '#0d1628',
  ink: '#eaf1ff',
  ink2: '#a9b8d4',
  ink3: '#8192b0',
  good: '#53c556',
};

const CAT_LABEL = { router: 'Router / Gateway', cloud: 'Cloud / Inference', 'first-party': 'First-party API' };

// ---------------------------------------------------------------------------
// Formatters
// ---------------------------------------------------------------------------
export function fmtInt(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return Math.round(Number(n)).toLocaleString('en-US');
}

export function fmtUsd(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  if (n === 0) return 'Free';
  if (n < 0.01) return '$' + n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  if (n < 0.1) return '$' + n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  if (n < 100) { const r = Math.round(n * 100) / 100; return '$' + (Number.isInteger(r) ? r.toFixed(0) : r.toFixed(2)); }
  return '$' + Math.round(n).toLocaleString('en-US');
}

function fmtAxisUsd(v) {
  if (v >= 1000) return '$' + (v / 1000) + 'k';
  if (v >= 1) return '$' + Math.round(v * 100) / 100;
  return '$' + Number(v.toPrecision(2));
}

export function fmtCtx(n) {
  if (!n) return '—';
  const v = Number(n);
  if (v >= 1048576) return (v / 1048576 >= 1.05 ? (v / 1048576).toFixed(1).replace(/\.0$/, '') : '1') + 'M';
  if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1000) return Math.round(v / 1000) + 'K';
  return String(v);
}

export function fmtContextFull(n) {
  if (!n) return '—';
  return fmtInt(n) + ' tokens';
}

// ---------------------------------------------------------------------------
// Shared tooltip (DOM built with textContent — labels are untrusted data)
// ---------------------------------------------------------------------------
let tipEl = null;
let tipBound = false;

function ensureTip() {
  if (!tipEl) tipEl = document.getElementById('chart-tip');
  if (!tipBound) {
    tipBound = true;
    window.addEventListener('scroll', () => hideTip(), true);
    window.addEventListener('resize', () => hideTip());
  }
  return tipEl;
}

export function hideTip() {
  const el = ensureTip();
  if (!el) return;
  el.classList.remove('show', 'below');
  el.setAttribute('aria-hidden', 'true');
}

export function showTip(spec, x, y) {
  const el = ensureTip();
  if (!el) return;
  el.textContent = '';
  if (spec.title) {
    const t = document.createElement('div');
    t.className = 'tip-title';
    t.textContent = spec.title;
    el.appendChild(t);
  }
  for (const row of (spec.rows || [])) {
    const r = document.createElement('div');
    r.className = 'tip-row';
    if (row.color) {
      const k = document.createElement('span');
      k.className = 'tip-key' + (row.dot ? ' dot' : '');
      k.style.background = row.color;
      r.appendChild(k);
    }
    const v = document.createElement('span');
    v.className = 'tip-val';
    v.textContent = row.value;
    const l = document.createElement('span');
    l.className = 'tip-lab';
    l.textContent = row.label;
    r.appendChild(v);
    r.appendChild(l);
    el.appendChild(r);
  }
  if (spec.note) {
    const n = document.createElement('div');
    n.className = 'tip-note';
    n.textContent = spec.note;
    el.appendChild(n);
  }
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
  el.classList.remove('below');
  // Measure, clamp to viewport, flip below if no room above.
  const rect = el.getBoundingClientRect();
  const pad = 8;
  const cx = Math.min(Math.max(x, rect.width / 2 + pad), window.innerWidth - rect.width / 2 - pad);
  let below = false;
  if (y - rect.height - 20 < 6) below = true;
  let cy = below ? Math.min(y + 14, window.innerHeight - rect.height - pad) : Math.max(y - 10, rect.height + pad);
  if (!below) cy = y; // CSS transform handles the -100% - 10px offset
  el.classList.toggle('below', below);
  el.style.left = cx + 'px';
  el.style.top = cy + 'px';
}

function tipForEvent(spec, ev) {
  showTip(spec, ev.clientX, ev.clientY);
}
function tipForElement(spec, domEl) {
  const r = domEl.getBoundingClientRect();
  showTip(spec, r.left + Math.min(r.width / 2, 140), r.top);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function svgEl(tag, attrs, text) {
  const el = document.createElementNS(NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    el.setAttribute(k, String(v));
  }
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function emptyState(el, title, text) {
  const box = h('div', 'chart-empty');
  box.appendChild(h('div', '', '◌'));
  const b = h('b', '', title);
  box.appendChild(b);
  if (text) box.appendChild(h('div', '', text));
  el.appendChild(box);
}

function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const exp = Math.floor(Math.log10(raw));
  const f = raw / Math.pow(10, exp);
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nf * Math.pow(10, exp);
}

function niceIntStep(raw) {
  const cands = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];
  for (const c of cands) if (c >= raw) return c;
  return niceStep(raw);
}

function median(arr) {
  const a = arr.filter(v => Number.isFinite(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function colWidth(el, min, fallback) {
  const w = el.clientWidth || 0;
  // subtract card padding if the container is the padded chart body (it is not — body is inner)
  return Math.max(min, w || fallback);
}

// ---------------------------------------------------------------------------
// 1. Scatter — AA Intelligence Index vs input price (log scale)
// ---------------------------------------------------------------------------
export function renderScatter(el, models, opts = {}) {
  const selected = opts.selected || new Set();
  hideTip();
  el.textContent = '';
  const all = [];
  for (const m of models) {
    const intel = m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number' ? m.benchmarks.aa.intelligence : null;
    const price = m.pricing && typeof m.pricing.input === 'number' ? m.pricing.input : null;
    if (intel !== null && price !== null && price > 0) all.push({ m, x: price, y: intel });
  }
  if (all.length < 2) {
    emptyState(el, 'Not enough scored models in this slice', 'This plot needs paid models with an Artificial Analysis Intelligence Index. Loosen a filter or open Table.');
    return;
  }

  const W = Math.max(300, el.clientWidth || 640);
  const H = 348;
  const M = { l: 44, r: 22, t: 16, b: 46 };
  const iw = W - M.l - M.r;
  const ih = H - M.t - M.b;

  // X: log10 price domain
  const xs = all.map(d => d.x);
  let xmin = Math.min(...xs), xmax = Math.max(...xs);
  if (xmin === xmax) { xmin = xmin / 2; xmax = xmax * 2; }
  const lx0 = Math.log10(xmin), lx1 = Math.log10(xmax);
  const xPad = Math.max(0.04, (lx1 - lx0) * 0.05);
  const xd0 = lx0 - xPad, xd1 = lx1 + xPad;
  const sx = v => M.l + ((Math.log10(v) - xd0) / (xd1 - xd0)) * iw;

  // Y: padded linear domain
  const ys = all.map(d => d.y);
  const yLo = Math.min(...ys), yHi = Math.max(...ys);
  const span = Math.max(6, yHi - yLo);
  const yStep = niceStep(span / 4.6);
  let yMin = Math.floor((yLo - span * 0.09) / yStep) * yStep;
  if (yMin < 0) yMin = 0;
  let yMax = Math.ceil((yHi + span * 0.09) / yStep) * yStep;
  if (yMax <= yMin) yMax = yMin + yStep * 4;
  const sy = v => M.t + ih - ((v - yMin) / (yMax - yMin)) * ih;

  const yTicks = [];
  for (let v = yMin; v <= yMax + 1e-9; v += yStep) yTicks.push(Math.round(v * 100) / 100);

  // X ticks: 1-2-5 candidates filtered by pixel spacing
  const cands = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const lo = Math.pow(10, xd0), hi = Math.pow(10, xd1);
  const inRange = cands.filter(t => t >= lo && t <= hi);
  const xTicks = [];
  for (const t of inRange) {
    if (!xTicks.length || sx(t) - sx(xTicks[xTicks.length - 1]) >= 48) xTicks.push(t);
  }
  if (xTicks.length < 2) {
    xTicks.length = 0;
    for (let i = 0; i <= 3; i++) xTicks.push(Math.pow(10, xd0 + ((xd1 - xd0) * (i + 0.5)) / 4));
  }

  const legend = h('div', 'chart-legend');
  const hasSel = all.some(d => selected.has(d.m.id));
  if (hasSel) {
    const a = h('span', 'legend-item'); const ad = h('span', 'legend-dot'); ad.style.background = C.s1; a.appendChild(ad); a.appendChild(document.createTextNode('All models')); legend.appendChild(a);
    const b = h('span', 'legend-item'); const bd = h('span', 'legend-dot'); bd.style.background = C.s2; b.appendChild(bd); b.appendChild(document.createTextNode('Selected for compare')); legend.appendChild(b);
    el.appendChild(legend);
  }

  const svg = svgEl('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `Scatter plot of Artificial Analysis Intelligence Index versus input price per million tokens for ${all.length} models` });

  // Grid + axes
  const gGrid = svgEl('g');
  for (const t of yTicks) {
    const y = Math.round(sy(t)) + 0.5;
    gGrid.appendChild(svgEl('line', { x1: M.l, x2: W - M.r, y1: y, y2: y, class: 'grid-line' }));
    gGrid.appendChild(svgEl('text', { x: M.l - 8, y: y + 3.5, 'text-anchor': 'end', class: 'axis-label' }, t));
  }
  for (const t of xTicks) {
    const x = Math.round(sx(t)) + 0.5;
    gGrid.appendChild(svgEl('line', { x1: x, x2: x, y1: M.t, y2: M.t + ih, class: 'grid-line' }));
    gGrid.appendChild(svgEl('text', { x, y: H - M.b + 18, 'text-anchor': 'middle', class: 'axis-label' }, fmtAxisUsd(t)));
  }
  svg.appendChild(gGrid);
  svg.appendChild(svgEl('line', { x1: M.l, x2: W - M.r, y1: M.t + ih + 0.5, y2: M.t + ih + 0.5, class: 'axis-line' }));
  svg.appendChild(svgEl('line', { x1: M.l + 0.5, x2: M.l + 0.5, y1: M.t, y2: M.t + ih, class: 'axis-line' }));
  svg.appendChild(svgEl('text', { x: M.l + iw / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis-title' }, 'Input price · USD per 1M tokens (log scale)'));
  svg.appendChild(svgEl('text', { x: 12, y: M.t + ih / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 12 ${M.t + ih / 2})` }, 'Intelligence index'));

  // Points
  const pts = all.map(d => ({ ...d, px: sx(d.x), py: sy(d.y), sel: selected.has(d.m.id) }));
  const top = pts.slice().sort((a, b) => b.y - a.y || a.x - b.x)[0];
  pts.sort((a, b) => (a.sel ? 1 : 0) - (b.sel ? 1 : 0) || a.y - b.y);

  const gPts = svgEl('g');
  const gLabels = svgEl('g');
  for (const d of pts) {
    const m = d.m;
    const aa = m.benchmarks.aa || {};
    const outP = m.pricing.output;
    const spec = {
      title: m.companyName + ' · ' + m.name,
      rows: [
        { color: d.sel ? C.s2 : C.s1, dot: true, value: fmtUsd(d.x) + ' /M', label: 'input tokens' },
        { value: String(d.y), label: 'AA Intelligence Index' },
        ...(typeof outP === 'number' ? [{ value: fmtUsd(outP) + ' /M', label: 'output tokens' }] : []),
        ...(typeof aa.codingAgent === 'number' ? [{ value: String(aa.codingAgent), label: 'Coding Agent Index' }] : []),
        { value: fmtCtx(m.context), label: 'context window' },
      ],
      note: d.sel ? 'Selected for compare · click to open details' : 'Click to open model details',
    };
    const hit = svgEl('circle', {
      cx: d.px.toFixed(1), cy: d.py.toFixed(1), r: 11, fill: 'transparent',
      class: 'point-hit', tabindex: 0, role: 'button',
      'aria-label': `${m.name} by ${m.companyName}: ${fmtUsd(d.x)} per million input tokens, intelligence index ${d.y}`,
    });
    const dot = svgEl('circle', {
      cx: d.px.toFixed(1), cy: d.py.toFixed(1), r: d.sel ? 6 : 4.5,
      fill: d.sel ? C.s2 : C.s1, stroke: C.surface, 'stroke-width': 2, class: 'pt',
    });
    const enter = ev => { dot.classList.add('hover'); showTip(spec, ev.clientX, ev.clientY); };
    hit.addEventListener('pointerenter', enter);
    hit.addEventListener('pointermove', enter);
    hit.addEventListener('pointerleave', () => { dot.classList.remove('hover'); hideTip(); });
    hit.addEventListener('focus', () => { dot.classList.add('hover'); tipForElement(spec, hit); });
    hit.addEventListener('blur', () => { dot.classList.remove('hover'); hideTip(); });
    const activate = () => { if (opts.onOpen) opts.onOpen(m.id); };
    hit.addEventListener('click', activate);
    hit.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); } });
    gPts.appendChild(dot);
    gPts.appendChild(hit);
  }
  svg.appendChild(gPts);

  // Selective direct labels: #1 intelligence model + selected models (collision-aware)
  const labelIds = new Set([top.m.id, ...pts.filter(d => d.sel).map(d => d.m.id)]);
  const labels = pts.filter(d => labelIds.has(d.m.id) && (d.m.id === top.m.id || d.sel || !top.sel));
  const placed = { right: [], left: [] };
  for (const d of labels) {
    const name = d.m.name + (d.m.id === top.m.id && !d.sel ? ' · top index' : '');
    const onRight = d.px < W - 150;
    const side = onRight ? 'right' : 'left';
    let ly = d.py + 4;
    const used = placed[side];
    // Nudge to avoid stacking labels on top of each other
    let guard = 0;
    while (used.some(y => Math.abs(y - ly) < 13) && guard < 6) { ly += (ly >= d.py + 4 ? 13 : -13); guard++; }
    used.push(ly);
    svg.appendChild(svgEl('text', {
      x: onRight ? d.px + 10 : d.px - 10, y: ly,
      'text-anchor': onRight ? 'start' : 'end',
      class: 'data-label' + (d.m.id === top.m.id && !d.sel ? '' : ' sub'),
    }, name));
  }

  el.appendChild(svg);
}

export function renderScatterTable(el, models, opts = {}) {
  el.textContent = '';
  const selected = opts.selected || new Set();
  const rows = models
    .filter(m => m.benchmarks && m.benchmarks.aa && typeof m.benchmarks.aa.intelligence === 'number' && m.pricing && typeof m.pricing.input === 'number' && m.pricing.input > 0)
    .sort((a, b) => b.benchmarks.aa.intelligence - a.benchmarks.aa.intelligence || a.pricing.input - b.pricing.input);
  if (!rows.length) { emptyState(el, 'No scored models in this slice', 'Table view mirrors the scatter plot — paid models with an AA Intelligence Index.'); return; }
  const wrap = h('div', 'table-wrap');
  const table = h('table', 'dtable');
  const thead = h('thead');
  const trh = h('tr');
  for (const [label, num] of [['Model', false], ['Lab', false], ['Input $/M', true], ['Output $/M', true], ['AA intel', true], ['Coding agent', true], ['Context', true]]) {
    trh.appendChild(h('th', num ? 'num' : '', label));
  }
  thead.appendChild(trh); table.appendChild(thead);
  const tbody = h('tbody');
  for (const m of rows) {
    const aa = m.benchmarks.aa;
    const tr = h('tr');
    const td0 = h('td', 'strong');
    if (selected.has(m.id)) {
      const sw = h('span', ''); sw.style.cssText = 'display:inline-block;width:6px;height:6px;border-radius:50%;background:' + C.s2 + ';margin-right:6px;vertical-align:1px';
      td0.appendChild(sw);
    }
    td0.appendChild(document.createTextNode(m.name));
    tr.appendChild(td0);
    tr.appendChild(h('td', '', m.companyName));
    tr.appendChild(h('td', 'num', fmtUsd(m.pricing.input)));
    tr.appendChild(h('td', 'num', typeof m.pricing.output === 'number' ? fmtUsd(m.pricing.output) : '—'));
    tr.appendChild(h('td', 'num strong', String(aa.intelligence)));
    tr.appendChild(h('td', 'num', typeof aa.codingAgent === 'number' ? String(aa.codingAgent) : '—'));
    tr.appendChild(h('td', 'num', fmtCtx(m.context)));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table); el.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// 2. Columns — models listed per month (last 12 months)
// ---------------------------------------------------------------------------
function monthBuckets(models) {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), year: d.getUTCFullYear(), count: 0, labs: new Map() });
  }
  const idx = new Map(months.map((m, i) => [m.key, i]));
  for (const m of models) {
    const k = (m.listedAt || '').slice(0, 7);
    const i = idx.get(k);
    if (i === undefined) continue;
    months[i].count++;
    months[i].labs.set(m.companyName, (months[i].labs.get(m.companyName) || 0) + 1);
  }
  return months;
}

export function renderMonthly(el, models) {
  hideTip();
  el.textContent = '';
  const months = monthBuckets(models);
  const total = months.reduce((s, m) => s + m.count, 0);
  if (!total) {
    emptyState(el, 'No models listed in the last 12 months', 'No model in this filter slice was added to the OpenRouter catalog during the window. Open Table to confirm.');
    return;
  }
  const W = Math.max(280, el.clientWidth || 420);
  const H = 300;
  const M = { l: 34, r: 10, t: 22, b: 34 };
  const iw = W - M.l - M.r;
  const ih = H - M.t - M.b;
  const maxCount = Math.max(...months.map(m => m.count));
  const step = niceIntStep(Math.max(1, maxCount / 4));
  const yMax = Math.max(step, Math.ceil(maxCount / step) * step);
  const sy = v => M.t + ih - (v / yMax) * ih;
  const band = iw / 12;
  const barW = Math.min(24, Math.max(6, band * 0.56));

  const svg = svgEl('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `Column chart of models listed per month over the last 12 months, ${total} in total` });

  for (let v = 0; v <= yMax + 1e-9; v += step) {
    const y = Math.round(sy(v)) + 0.5;
    svg.appendChild(svgEl('line', { x1: M.l, x2: W - M.r, y1: y, y2: y, class: v === 0 ? 'axis-line' : 'grid-line' }));
    svg.appendChild(svgEl('text', { x: M.l - 7, y: y + 3.5, 'text-anchor': 'end', class: 'axis-label' }, fmtInt(v)));
  }

  const maxIdx = months.findIndex(m => m.count === maxCount);
  const curIdx = 11;
  const showEvery = band < 30 ? 2 : 1;

  months.forEach((mo, i) => {
    const cx = M.l + band * i + band / 2;
    const y = sy(mo.count);
    const base = M.t + ih;
    const x = cx - barW / 2;
    const barH = Math.max(0, base - y);
    let mark = null;
    if (mo.count > 0) {
      const r = Math.min(4, barW / 2, barH);
      const d = `M ${x.toFixed(1)} ${base} L ${x.toFixed(1)} ${(y + r).toFixed(1)} Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)} L ${(x + barW - r).toFixed(1)} ${y.toFixed(1)} Q ${(x + barW).toFixed(1)} ${y.toFixed(1)} ${(x + barW).toFixed(1)} ${(y + r).toFixed(1)} L ${(x + barW).toFixed(1)} ${base} Z`;
      mark = svgEl('path', { d, fill: C.s1, class: 'col-mark' });
      svg.appendChild(mark);
    }
    const topLabs = [...mo.labs.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const spec = {
      title: `${mo.label} ${mo.year}`,
      rows: [{ color: C.s1, value: fmtInt(mo.count), label: mo.count === 1 ? 'model listed' : 'models listed' }],
      note: topLabs.length ? 'Top labs: ' + topLabs.slice(0, 3).map(([n, c]) => n + ' ' + c).join(' · ') + (topLabs.length > 3 ? ` · +${topLabs.length - 3} more` : '') : 'No models listed this month',
    };
    const hit = svgEl('rect', {
      x: (M.l + band * i).toFixed(1), y: M.t, width: band.toFixed(1), height: ih, fill: 'transparent',
      class: 'point-hit', tabindex: 0, role: 'img',
      'aria-label': `${mo.label} ${mo.year}: ${mo.count} models listed`,
    });
    const enter = ev => { if (mark) mark.classList.add('hover'); showTip(spec, ev.clientX, ev.clientY); };
    hit.addEventListener('pointerenter', enter);
    hit.addEventListener('pointermove', enter);
    hit.addEventListener('pointerleave', () => { if (mark) mark.classList.remove('hover'); hideTip(); });
    hit.addEventListener('focus', () => { if (mark) mark.classList.add('hover'); tipForElement(spec, hit); });
    hit.addEventListener('blur', () => { if (mark) mark.classList.remove('hover'); hideTip(); });
    svg.appendChild(hit);

    // Selective direct labels: the peak month + current month (when different)
    if (i === maxIdx || (i === curIdx && i !== maxIdx && mo.count > 0)) {
      svg.appendChild(svgEl('text', { x: cx, y: y - 7, 'text-anchor': 'middle', class: 'data-label' + (i === maxIdx ? '' : ' sub') }, String(mo.count)));
    }
    if (i % showEvery === 0 || i === 11) {
      const label = (showEvery > 1 && i !== 11 && i === 10) ? '' : (i === 0 || mo.label === 'Jan' ? `${mo.label} ’${String(mo.year).slice(2)}` : mo.label);
      if (label) svg.appendChild(svgEl('text', { x: cx, y: H - M.b + 19, 'text-anchor': 'middle', class: 'axis-label' }, label));
    }
  });

  el.appendChild(svg);
}

export function renderMonthlyTable(el, models) {
  el.textContent = '';
  const months = monthBuckets(models);
  const wrap = h('div', 'table-wrap');
  const table = h('table', 'dtable');
  const thead = h('thead'); const trh = h('tr');
  for (const [label, num] of [['Month', false], ['Models listed', true], ['Top labs', false]]) trh.appendChild(h('th', num ? 'num' : '', label));
  thead.appendChild(trh); table.appendChild(thead);
  const tbody = h('tbody');
  for (const mo of months.slice().reverse()) {
    const tr = h('tr');
    tr.appendChild(h('td', 'strong', `${mo.label} ${mo.year}`));
    tr.appendChild(h('td', 'num', fmtInt(mo.count)));
    const top = [...mo.labs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => `${n} (${c})`).join(', ');
    tr.appendChild(h('td', '', top || '—'));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table); el.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// 3. Horizontal bars — median input price by lab
// ---------------------------------------------------------------------------
export function renderPriceBars(el, models) {
  hideTip();
  el.textContent = '';
  const groups = new Map();
  for (const m of models) {
    if (!m.pricing || typeof m.pricing.input !== 'number' || !(m.pricing.input > 0)) continue;
    let g = groups.get(m.company);
    if (!g) { g = { key: m.company, name: m.companyName, color: m.companyColor, inputs: [], outputs: [], paid: 0, total: 0 }; groups.set(m.company, g); }
    g.inputs.push(m.pricing.input);
    if (typeof m.pricing.output === 'number') g.outputs.push(m.pricing.output);
    g.paid++; g.total++;
  }
  // count free models too for the "total in view" note
  for (const m of models) {
    if (m.pricing && typeof m.pricing.input === 'number' && m.pricing.input > 0) continue;
    const g = groups.get(m.company);
    if (g) g.total++;
  }
  let top = [...groups.values()].filter(g => g.paid > 0).sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name)).slice(0, 10);
  top = top.map(g => ({ ...g, medIn: median(g.inputs), medOut: g.outputs.length ? median(g.outputs) : null })).sort((a, b) => b.medIn - a.medIn || a.name.localeCompare(b.name));
  if (top.length < 2) {
    emptyState(el, 'Not enough priced labs in this slice', 'This chart ranks the top 10 labs by paid models and needs at least two labs with paid pricing.');
    return;
  }
  const maxVal = Math.max(...top.map(g => g.medIn));
  const step = niceStep(maxVal / 4);
  const axisMax = Math.max(step, Math.ceil(maxVal / step) * step);
  const ticks = [];
  for (let v = 0; v <= axisMax + 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);

  const wrap = h('div', 'hbars');
  const fmtP = v => fmtUsd(v);
  for (const g of top) {
    const row = h('div', 'hbar-row');
    row.tabIndex = 0;
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', `${g.name}: median input price ${fmtUsd(g.medIn)} per million tokens across ${g.paid} paid models`);
    const name = h('div', 'hbar-name');
    const dot = h('span', 'lab-dot'); dot.style.background = g.color; dot.style.display = 'inline-block'; dot.style.flex = 'none';
    name.appendChild(dot);
    const nm = h('span', '', g.name); nm.title = g.name; name.appendChild(nm);
    const lane = h('div', 'hbar-lane');
    const fill = h('div', 'hbar-fill');
    fill.style.width = Math.max(0.6, (g.medIn / axisMax) * 100) + '%';
    // keep bar + value inside lane: cap bar width to leave room for the value label
    fill.style.maxWidth = 'calc(100% - 58px)';
    lane.appendChild(fill);
    lane.appendChild(h('span', 'hbar-val', fmtP(g.medIn)));
    row.appendChild(name); row.appendChild(lane);
    const spec = {
      title: g.name,
      rows: [
        { color: C.s1, value: fmtUsd(g.medIn) + ' /M', label: 'median input' },
        ...(g.medOut !== null ? [{ value: fmtUsd(g.medOut) + ' /M', label: 'median output' }] : []),
        { value: fmtInt(g.paid), label: g.paid === 1 ? 'paid model' : 'paid models' },
      ],
      note: `${g.total} model${g.total === 1 ? '' : 's'} in view (incl. free & variable pricing)`,
    };
    row.addEventListener('pointerenter', ev => { showTip(spec, ev.clientX, ev.clientY); });
    row.addEventListener('pointermove', ev => { showTip(spec, ev.clientX, ev.clientY); });
    row.addEventListener('pointerleave', hideTip);
    row.addEventListener('focus', () => tipForElement(spec, row));
    row.addEventListener('blur', hideTip);
    wrap.appendChild(row);
  }
  const axis = h('div', 'hbar-axis');
  axis.appendChild(h('div'));
  const ticksEl = h('div', 'hbar-ticks');
  for (const t of ticks) {
    const s = h('span', '', fmtAxisUsd(t));
    s.style.left = (t / axisMax) * 100 + '%';
    ticksEl.appendChild(s);
  }
  axis.appendChild(ticksEl);
  wrap.appendChild(axis);
  el.appendChild(wrap);
}

export function renderPriceBarsTable(el, models) {
  el.textContent = '';
  const groups = new Map();
  for (const m of models) {
    let g = groups.get(m.company);
    if (!g) { g = { name: m.companyName, inputs: [], outputs: [], paid: 0, total: 0 }; groups.set(m.company, g); }
    g.total++;
    if (m.pricing && typeof m.pricing.input === 'number' && m.pricing.input > 0) {
      g.inputs.push(m.pricing.input);
      if (typeof m.pricing.output === 'number') g.outputs.push(m.pricing.output);
      g.paid++;
    }
  }
  const rows = [...groups.values()].filter(g => g.paid > 0).map(g => ({ ...g, medIn: median(g.inputs), medOut: g.outputs.length ? median(g.outputs) : null })).sort((a, b) => b.medIn - a.medIn || b.paid - a.paid);
  if (!rows.length) { emptyState(el, 'No priced models in this slice', 'Table view mirrors the median-price chart.'); return; }
  const wrap = h('div', 'table-wrap');
  const table = h('table', 'dtable');
  const thead = h('thead'); const trh = h('tr');
  for (const [label, num] of [['Lab', false], ['Paid models', true], ['Median input $/M', true], ['Median output $/M', true], ['All models', true]]) trh.appendChild(h('th', num ? 'num' : '', label));
  thead.appendChild(trh); table.appendChild(thead);
  const tbody = h('tbody');
  for (const g of rows) {
    const tr = h('tr');
    tr.appendChild(h('td', 'strong', g.name));
    tr.appendChild(h('td', 'num', fmtInt(g.paid)));
    tr.appendChild(h('td', 'num strong', fmtUsd(g.medIn)));
    tr.appendChild(h('td', 'num', g.medOut !== null ? fmtUsd(g.medOut) : '—'));
    tr.appendChild(h('td', 'num', fmtInt(g.total)));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table); el.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// 4. Heatmap — capability coverage by lab (sequential single-hue blue ramp)
// ---------------------------------------------------------------------------
const HEAT_CAPS = [
  { key: 'image', label: 'Image', long: 'Image input' },
  { key: 'pdf', label: 'PDF', long: 'PDF / file input' },
  { key: 'audio', label: 'Audio', long: 'Audio input or output' },
  { key: 'video', label: 'Video', long: 'Video input or output' },
  { key: 'reasoning', label: 'Reasoning', long: 'Reasoning' },
  { key: 'tools', label: 'Tools', long: 'Tool / function calling' },
  { key: 'open', label: 'Open', long: 'Open weights' },
];

export function capSupported(m, key) {
  const c = m.caps || {};
  switch (key) {
    case 'image': return !!c.imageIn;
    case 'pdf': return !!c.pdfIn;
    case 'audio': return !!(c.audioIn || c.audioOut);
    case 'video': return !!(c.videoIn || c.videoOut);
    case 'reasoning': return !!c.reasoning;
    case 'tools': return !!c.tools;
    case 'open': return !!c.openWeights;
    default: return false;
  }
}

const RAMP = [
  [0.0, [19, 35, 58]],
  [0.35, [27, 74, 128]],
  [0.65, [47, 120, 196]],
  [0.85, [90, 167, 242]],
  [1.0, [156, 201, 247]],
];

export function rampColor(t) {
  const x = Math.min(1, Math.max(0, t));
  let a = RAMP[0], b = RAMP[RAMP.length - 1];
  for (let i = 0; i < RAMP.length - 1; i++) {
    if (x >= RAMP[i][0] && x <= RAMP[i + 1][0]) { a = RAMP[i]; b = RAMP[i + 1]; break; }
  }
  const k = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
  const rgb = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * k));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

function heatRows(models) {
  const map = new Map();
  for (const m of models) {
    let g = map.get(m.company);
    if (!g) { g = { key: m.company, name: m.companyName, color: m.companyColor, total: 0, counts: {} }; for (const c of HEAT_CAPS) g.counts[c.key] = 0; map.set(m.company, g); }
    g.total++;
    for (const c of HEAT_CAPS) if (capSupported(m, c.key)) g.counts[c.key]++;
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, 10);
}

export function renderHeatmap(el, models) {
  hideTip();
  el.textContent = '';
  if (!models.length) { emptyState(el, 'No models in this slice', 'Adjust the filters to populate the capability matrix.'); return; }
  const rows = heatRows(models);
  if (!rows.length) { emptyState(el, 'No labs in this slice', 'Adjust the filters to populate the capability matrix.'); return; }

  const grid = h('div', 'heat-grid');
  grid.style.gridTemplateColumns = 'minmax(88px, 132px) repeat(7, minmax(0, 1fr))';
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Share of each lab\'s models supporting each capability');

  grid.appendChild(h('div'));
  for (const c of HEAT_CAPS) {
    const col = h('div', 'heat-col', c.label);
    col.title = c.long;
    grid.appendChild(col);
  }
  for (const g of rows) {
    const lab = h('div', 'heat-rowlabel');
    const dot = h('span', 'lab-dot'); dot.style.background = g.color; dot.style.display = 'inline-block';
    lab.appendChild(dot);
    const nm = h('span', '', g.name); nm.title = `${g.name} · ${g.total} models`; lab.appendChild(nm);
    grid.appendChild(lab);
    for (const c of HEAT_CAPS) {
      const t = g.total ? g.counts[c.key] / g.total : 0;
      const cell = h('div', 'heat-cell', Math.round(t * 100) + '%');
      cell.tabIndex = 0;
      cell.setAttribute('role', 'gridcell');
      cell.style.background = rampColor(t);
      cell.style.color = t >= 0.62 ? '#06111f' : (t === 0 ? '#8ea1c0' : '#eaf1ff');
      const count = g.counts[c.key];
      const label = `${g.name} — ${c.long}: ${Math.round(t * 100)}% (${count} of ${g.total} models)`;
      cell.setAttribute('aria-label', label);
      const spec = {
        title: g.name,
        rows: [{ color: rampColor(t), dot: true, value: Math.round(t * 100) + '%', label: c.long.toLowerCase() }],
        note: `${count} of ${g.total} models in view (${g.total} total)`,
      };
      cell.addEventListener('pointerenter', ev => showTip(spec, ev.clientX, ev.clientY));
      cell.addEventListener('pointermove', ev => showTip(spec, ev.clientX, ev.clientY));
      cell.addEventListener('pointerleave', hideTip);
      cell.addEventListener('focus', () => tipForElement(spec, cell));
      cell.addEventListener('blur', hideTip);
      grid.appendChild(cell);
    }
  }
  el.appendChild(grid);

  const legend = h('div', 'heat-legend');
  legend.appendChild(h('span', '', '0%'));
  legend.appendChild(h('span', 'heat-ramp'));
  legend.appendChild(h('span', '', '100%'));
  const note = h('span', '', '· share of each lab\'s models in view that support the capability');
  note.style.marginLeft = '4px';
  legend.appendChild(note);
  el.appendChild(legend);
}

export function renderHeatmapTable(el, models) {
  el.textContent = '';
  const rows = heatRows(models);
  if (!rows.length) { emptyState(el, 'No labs in this slice', 'Table view mirrors the capability heatmap.'); return; }
  const wrap = h('div', 'table-wrap');
  const table = h('table', 'dtable');
  const thead = h('thead'); const trh = h('tr');
  trh.appendChild(h('th', '', 'Lab'));
  trh.appendChild(h('th', 'num', 'Models'));
  for (const c of HEAT_CAPS) { const th = h('th', 'num', c.label); th.title = c.long; trh.appendChild(th); }
  thead.appendChild(trh); table.appendChild(thead);
  const tbody = h('tbody');
  for (const g of rows) {
    const tr = h('tr');
    tr.appendChild(h('td', 'strong', g.name));
    tr.appendChild(h('td', 'num', fmtInt(g.total)));
    for (const c of HEAT_CAPS) {
      const pct = g.total ? Math.round((g.counts[c.key] / g.total) * 100) : 0;
      tr.appendChild(h('td', 'num' + (pct >= 50 ? ' strong' : ''), pct + '%'));
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table); el.appendChild(wrap);
}

// ---------------------------------------------------------------------------
// 5. Platform coverage bars — biggest gateways by models offered
// ---------------------------------------------------------------------------
const PLAT_TOP_N = 12;

export function platformTop(platforms) {
  return [...platforms].sort((a, b) => b.listed - a.listed || b.matched - a.matched || a.name.localeCompare(b.name)).slice(0, PLAT_TOP_N);
}

export function renderPlatformBars(el, platforms) {
  hideTip();
  el.textContent = '';
  const top = platformTop(platforms).filter(p => p.listed > 0);
  if (top.length < 2) { emptyState(el, 'No platform data yet', 'Platform coverage comes from the models.dev provider catalog.'); return; }
  const maxVal = Math.max(...top.map(p => p.listed));
  const step = niceIntStep(maxVal / 4);
  const axisMax = Math.max(step, Math.ceil(maxVal / step) * step);
  const ticks = [];
  for (let v = 0; v <= axisMax + 1e-9; v += step) ticks.push(v);

  const wrap = h('div', 'hbars');
  for (const p of top) {
    const row = h('div', 'hbar-row');
    row.tabIndex = 0;
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', `${p.name} (${CAT_LABEL[p.category] || p.category}): ${p.listed} models listed, ${p.matched} in the radar catalog`);
    const name = h('div', 'hbar-name');
    const nm = h('span', '', p.name); nm.title = p.name; name.appendChild(nm);
    const lane = h('div', 'hbar-lane');
    const fill = h('div', 'hbar-fill');
    fill.style.width = Math.max(0.6, (p.listed / axisMax) * 100) + '%';
    fill.style.maxWidth = 'calc(100% - 58px)';
    lane.appendChild(fill);
    lane.appendChild(h('span', 'hbar-val', fmtInt(p.listed)));
    row.appendChild(name); row.appendChild(lane);
    const spec = {
      title: p.name + ' · ' + (CAT_LABEL[p.category] || p.category),
      rows: [
        { color: C.s1, value: fmtInt(p.listed), label: 'model listings' },
        { value: fmtInt(p.matched), label: 'in radar catalog' },
        { value: Math.round((p.coverage || 0) * 100) + '%', label: 'catalog coverage' },
      ],
      note: p.api ? 'API base: ' + p.api : (p.doc ? 'Docs: ' + p.doc : 'No public API base listed'),
    };
    row.addEventListener('pointerenter', ev => showTip(spec, ev.clientX, ev.clientY));
    row.addEventListener('pointermove', ev => showTip(spec, ev.clientX, ev.clientY));
    row.addEventListener('pointerleave', hideTip);
    row.addEventListener('focus', () => tipForElement(spec, row));
    row.addEventListener('blur', hideTip);
    wrap.appendChild(row);
  }
  const axis = h('div', 'hbar-axis');
  axis.appendChild(h('div'));
  const ticksEl = h('div', 'hbar-ticks');
  for (const t of ticks) {
    const s = h('span', '', fmtInt(t));
    s.style.left = (t / axisMax) * 100 + '%';
    ticksEl.appendChild(s);
  }
  axis.appendChild(ticksEl);
  wrap.appendChild(axis);
  el.appendChild(wrap);
}

export function renderPlatformBarsTable(el, platforms) {
  el.textContent = '';
  const top = platformTop(platforms).filter(p => p.listed > 0);
  if (!top.length) { emptyState(el, 'No platform data yet', 'Table view mirrors the platform coverage chart.'); return; }
  const wrap = h('div', 'table-wrap');
  const table = h('table', 'dtable');
  const thead = h('thead'); const trh = h('tr');
  for (const [label, num] of [['Platform', false], ['Category', false], ['Model listings', true], ['In radar catalog', true], ['Catalog coverage', true]]) trh.appendChild(h('th', num ? 'num' : '', label));
  thead.appendChild(trh); table.appendChild(thead);
  const tbody = h('tbody');
  for (const p of top) {
    const tr = h('tr');
    tr.appendChild(h('td', 'strong', p.name));
    tr.appendChild(h('td', '', CAT_LABEL[p.category] || p.category));
    tr.appendChild(h('td', 'num strong', fmtInt(p.listed)));
    tr.appendChild(h('td', 'num', fmtInt(p.matched)));
    tr.appendChild(h('td', 'num', Math.round((p.coverage || 0) * 100) + '%'));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table); el.appendChild(wrap);
}
