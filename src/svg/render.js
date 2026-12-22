// README-safe SVG renderer for the Isleforge city: no JavaScript, CSS-only
// animation, honours prefers-reduced-motion, every dynamic string escaped.

import { escapeXml } from '../escape.js';
import { getTheme, mixHex, MIX_KEYS, MIX_LABELS, MATERIAL_LABELS } from '../themes.js';
import { BLOCK_W, BLOCK_D, CITY_COLS, LOT, STREET, FLOOR_H, lotOffset } from '../mapping.js';
import { buildCity, MATERIALS, MATERIAL_FOR, rand01 } from '../city.js';
import { formatDate, describeWorld } from './describe.js';

export const WIDTH = 1200;
export const HEIGHT = 630;

const THETA = (19 * Math.PI) / 180; // yaw
const PHI = (40 * Math.PI) / 180; // elevation
const VIEW = { left: 24, right: 1176, top: 104, bottom: 552 };
const ISLAND_MARGIN = 1.7;
const CLIFF = 0.7;

const cosT = Math.cos(THETA); const sinT = Math.sin(THETA);
const sinP = Math.sin(PHI); const cosP = Math.cos(PHI);
const r1 = (n) => Math.round(n * 10) / 10;
const pts = (arr) => arr.map((p) => `${p[0]},${p[1]}`).join(' ');

function raw(x, y, z) {
  const xr = x * cosT - z * sinT;
  const zr = x * sinT + z * cosT;
  return [xr, zr * sinP - y * cosP, zr];
}

function cityExtent(world) {
  return { hx: (CITY_COLS * BLOCK_W) / 2, hz: (world.rows * BLOCK_D) / 2 };
}

/** Rounded rectangle outline in the x/z plane. */
function roundedRect(hx, hz, rad, seg = 5) {
  const out = [];
  const corners = [[hx - rad, hz - rad, 0], [-hx + rad, hz - rad, 90], [-hx + rad, -hz + rad, 180], [hx - rad, -hz + rad, 270]];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + (i / seg) * 90) * Math.PI) / 180;
      out.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]);
    }
  }
  return out;
}

function makeProjector(world, specs) {
  const { hx, hz } = cityExtent(world);
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  const take = (x, y, z) => {
    const [px, py] = raw(x, y, z);
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  };
  for (const [x, z] of roundedRect(hx + ISLAND_MARGIN, hz + ISLAND_MARGIN, 2)) { take(x, 0, z); take(x, -CLIFF, z); }
  specs.forEach((s, i) => { if (s.height) take(world.tiles[i].x, s.height, world.tiles[i].z); });
  const s = Math.min((VIEW.right - VIEW.left) / (maxX - minX), (VIEW.bottom - VIEW.top) / (maxY - minY));
  const ox = VIEW.left + ((VIEW.right - VIEW.left) - (maxX - minX) * s) / 2 - minX * s;
  const oy = VIEW.top + ((VIEW.bottom - VIEW.top) - (maxY - minY) * s) / 2 - minY * s;
  const P = (x, y, z) => {
    const [px, py, d] = raw(x, y, z);
    return [r1(ox + px * s), r1(oy + py * s), d];
  };
  P.scale = s;
  return P;
}

function boxFaces(P, x0, x1, y0, y1, z0, z1) {
  return {
    top: [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)],
    front: [P(x0, y1, z1), P(x1, y1, z1), P(x1, y0, z1), P(x0, y0, z1)],
    side: [P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1), P(x1, y0, z0)],
  };
}

/** Window patterns: one per material and face, skewed to follow perspective. */
function windowPatterns(theme, scale) {
  const floorPx = Math.max(1.6, FLOOR_H * scale * cosP);
  const colPx = Math.max(2.2, 0.09 * scale);
  const frontSkew = (Math.atan(Math.tan(THETA) * sinP) * 180) / Math.PI;
  const sideSkew = (-Math.atan((cosT * sinP) / sinT) * 180) / Math.PI;
  const cols = 7; const rows = 6;
  const out = [];
  for (const m of MATERIALS) {
    const mat = theme.materials[m];
    const glass = m === 'glass';
    for (const [face, skew, shade] of [['f', frontSkew, 0], ['s', sideSkew, 0.3]]) {
      const wall = mixHex(mat.wall, '#000000', shade);
      const win = mixHex(mat.win, '#000000', shade * 0.6);
      const w = cols * colPx; const h = rows * floorPx;
      let cells = '';
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lit = rand01(`${m}${face}`, r * 31 + c) < theme.litShare;
          const ww = glass ? colPx * 0.86 : colPx * 0.55;
          const wh = glass ? floorPx * 0.7 : floorPx * 0.55;
          cells += `<rect x="${r1(c * colPx + (colPx - ww) / 2)}" y="${r1(r * floorPx + (floorPx - wh) / 2)}" width="${r1(ww)}" height="${r1(wh)}" fill="${lit ? theme.litWindow : win}"/>`;
        }
      }
      out.push(`<pattern id="w-${m}-${face}" patternUnits="userSpaceOnUse" width="${r1(w)}" height="${r1(h)}" patternTransform="skewY(${r1(skew)})">`
        + `<rect width="${r1(w)}" height="${r1(h)}" fill="${wall}"/>${cells}</pattern>`);
    }
  }
  return out.join('');
}

function css(theme) {
  const stroke = theme.outline === 'none' ? '' : `.bld polygon,.chip,.isl{stroke:${theme.outline};stroke-opacity:.45;stroke-width:.5;stroke-linejoin:round}`;
  return `
text{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.ttl{font-size:26px;font-weight:700;fill:${theme.text}}
.sub{font-size:14px;fill:${theme.subtext}}
.lbl{font-size:11.5px;fill:${theme.subtext};letter-spacing:.06em;text-transform:uppercase}
.val{font-size:20px;font-weight:700;fill:${theme.text}}
.leg{font-size:12.5px;fill:${theme.text}}
.chip{fill:${theme.chip}}
.roof{fill:${theme.roof}}.plant{fill:${theme.plant}}.plant-s{fill:${mixHex(theme.plant, '#000000', 0.25)}}
.walk{fill:${theme.sidewalk}}.walk-s{fill:${mixHex(theme.sidewalk, '#000000', 0.2)}}
.grass{fill:${theme.grass}}.tk{stroke:${theme.trunk};stroke-width:1.2}${theme.trees.map((c, i) => `.t${i}{fill:${c}}`).join('')}.plaza{fill:${mixHex(theme.sidewalk, '#ffffff', 0.25)}}
.lane{stroke:${theme.lane};stroke-width:.8;stroke-dasharray:3 4;fill:none;opacity:.8}
.spire{fill:${theme.spire}}
.lamp{fill:${theme.lamp}}.post{stroke:${mixHex(theme.asphalt, '#000000', 0.3)};stroke-width:.8}
.rail{stroke:${theme.rail};stroke-width:2.6;fill:none;stroke-linecap:round;stroke-linejoin:round}
.pylon{stroke:${mixHex(theme.rail, '#000000', 0.35)};stroke-width:1}
.av{fill:${theme.aviation}}
.car{fill:${theme.night ? theme.lamp : '#e8e4dc'}}.car2{fill:${theme.night ? '#ff5a4a' : '#3c6fa8'}}
.wave{stroke:${mixHex(theme.water, '#ffffff', 0.35)};stroke-width:1;fill:none;stroke-dasharray:6 10;opacity:.6}
.sample{fill:#b42318}.sample-t{font-size:13px;font-weight:700;fill:#ffffff;letter-spacing:.12em}
${stroke}
@keyframes blink{0%,70%,100%{opacity:.15}80%,90%{opacity:1}}
@keyframes glow{0%,100%{opacity:.75}50%{opacity:1}}
@keyframes flow{to{stroke-dashoffset:-32}}
@keyframes drive{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes railglow{0%,100%{opacity:.75}50%{opacity:1}}
.av{animation:blink 2.4s linear infinite}
.lamp{animation:glow 3s ease-in-out infinite}
.wave{animation:flow 6s linear infinite}
.rail{animation:railglow 4s ease-in-out infinite}
.mv{offset-rotate:0deg;animation:drive linear infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`.replace(/\n/g, '');
}

function chip(x, y, w, h, label, value) {
  return `<g><rect class="chip" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>`
    + `<text class="lbl" x="${x + 14}" y="${y + 20}">${escapeXml(label)}</text>`
    + `<text class="val" x="${x + 14}" y="${y + 44}">${escapeXml(value)}</text></g>`;
}

export function renderSvg(world, { theme: themeName } = {}) {
  const theme = getTheme(themeName);
  const specs = buildCity(world);
  const P = makeProjector(world, specs);
  const { stats, mix } = world;
  const { hx, hz } = cityExtent(world);
  const label = describeWorld(world);
  const out = [];

  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeXml(label)}">`);
  out.push(`<title>${escapeXml(label)}</title>`);
  out.push(`<style>${css(theme)}</style>`);
  out.push(`<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.background[0].slice(0, 7)}"/><stop offset="1" stop-color="${theme.background[1].slice(0, 7)}"/></linearGradient>`
    + `<radialGradient id="halo"><stop offset="0" stop-color="${theme.lamp}" stop-opacity=".7"/><stop offset="1" stop-color="${theme.lamp}" stop-opacity="0"/></radialGradient>`
    + `${windowPatterns(theme, P.scale)}</defs>`);
  if (!theme.transparent) out.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#sky)"/>`);

  // Sea, beach and the island slab.
  const sea = roundedRect(hx + ISLAND_MARGIN + 3.2, hz + ISLAND_MARGIN + 2.2, 4).map(([x, z]) => P(x, -CLIFF * 0.8, z));
  out.push(`<polygon fill="${theme.waterDeep}" opacity="${theme.transparent ? 0.85 : 1}" points="${pts(sea)}"/>`);
  for (let i = 0; i < 3; i++) {
    const ring = roundedRect(hx + ISLAND_MARGIN + 0.7 + i * 0.8, hz + ISLAND_MARGIN + 0.6 + i * 0.6, 3).map(([x, z]) => P(x, -CLIFF * 0.8, z));
    out.push(`<polygon class="wave" style="animation-delay:-${i * 2}s" points="${pts(ring)}"/>`);
  }
  const rim = roundedRect(hx + ISLAND_MARGIN, hz + ISLAND_MARGIN, 2);
  const beach = roundedRect(hx + ISLAND_MARGIN + 0.45, hz + ISLAND_MARGIN + 0.4, 2.3).map(([x, z]) => P(x, -CLIFF * 0.75, z));
  out.push(`<polygon fill="${theme.sand}" points="${pts(beach)}"/>`);
  for (let i = 0; i < rim.length; i++) {
    const [ax, az] = rim[i]; const [bx, bz] = rim[(i + 1) % rim.length];
    const nx = bz - az; const nz = -(bx - ax); // outward normal for this winding
    if (nx * sinT + nz * cosT <= 0) continue;
    out.push(`<polygon class="isl" fill="${theme.cliff}" points="${pts([P(ax, 0, az), P(bx, 0, bz), P(bx, -CLIFF, bz), P(ax, -CLIFF, az)])}"/>`);
  }
  out.push(`<polygon class="isl" fill="${theme.ground}" points="${pts(rim.map(([x, z]) => P(x, 0, z)))}"/>`);

  // Streets: one asphalt slab, then lane markings on every street centreline.
  const ex = hx + STREET / 2; const ez = hz + STREET / 2;
  out.push(`<polygon fill="${theme.asphalt}" points="${pts([P(-ex, 0, -ez), P(ex, 0, -ez), P(ex, 0, ez), P(-ex, 0, ez)])}"/>`);
  for (let k = 0; k <= world.rows; k++) {
    const z = -hz + k * BLOCK_D;
    const a = P(-ex, 0, z); const b = P(ex, 0, z);
    out.push(`<line class="lane" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`);
  }
  for (let k = 0; k <= CITY_COLS; k++) {
    const x = -hx + k * BLOCK_W;
    const a = P(x, 0, -ez); const b = P(x, 0, ez);
    out.push(`<line class="lane" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`);
  }

  // Traffic along the avenues (CSS motion paths; static where unsupported).
  const carShape = (() => {
    const c1 = P(0, 0.06, 0); const c2 = P(0.32, 0.06, 0); const c3 = P(0.32, 0.06, 0.15); const c4 = P(0, 0.06, 0.15);
    return [c1, c2, c3, c4].map((p) => [r1(p[0] - c1[0]), r1(p[1] - c1[1])]);
  })();
  for (let k = 0; k <= world.rows; k++) {
    const z = -hz + k * BLOCK_D;
    for (const [lane, dir] of [[-0.18, 1], [0.18, -1]]) {
      const a = P(-ex * dir, 0.02, z + lane); const b = P(ex * dir, 0.02, z + lane);
      for (let i = 0; i < 2; i++) {
        const dur = 18 + rand01(`car${k}${lane}`, i) * 10;
        const delay = dur * ((i + rand01(`d${k}`, lane)) / 2);
        out.push(`<polygon class="mv ${i % 2 ? 'car2' : 'car'}" style="offset-path:path('M${a[0]},${a[1]} L${b[0]},${b[1]}');animation-duration:${dur.toFixed(1)}s;animation-delay:-${delay.toFixed(1)}s" points="${pts(carShape)}"/>`);
      }
    }
  }

  // Sidewalk slabs, parks and plazas (flat, back to front).
  const depth = (x, z) => x * sinT + z * cosT;
  const blocks = world.blocks.slice().sort((a, b) => depth(a.x, a.z) - depth(b.x, b.z));
  const tileAt = new Map();
  world.tiles.forEach((t, i) => tileAt.set(`${t.week}:${t.dow}`, i));
  for (const b of blocks) {
    const w = 4 * LOT + 0.25; const d = 2 * LOT + 0.25;
    const f = boxFaces(P, b.x - w / 2, b.x + w / 2, 0, 0.04, b.z - d / 2, b.z + d / 2);
    out.push(`<polygon class="walk-s" points="${pts(f.side)}"/><polygon class="walk-s" points="${pts(f.front)}"/><polygon class="walk" points="${pts(f.top)}"/>`);
    for (let slot = 0; slot < 8; slot++) {
      const o = lotOffset(slot);
      const x = b.x + o.dx; const z = b.z + o.dz;
      const i = tileAt.get(`${b.week}:${slot}`);
      const isPark = slot < 7 && (i === undefined || specs[i].typology === 'park');
      if (slot === 7 || isPark) {
        const q = 0.46;
        out.push(`<polygon class="${slot === 7 ? 'plaza' : 'grass'}" points="${pts([P(x - q, 0.045, z - q), P(x + q, 0.045, z - q), P(x + q, 0.045, z + q), P(x - q, 0.045, z + q)])}"/>`);
      }
    }
  }

  // Buildings, trees and street furniture, back to front by lot.
  const order = world.tiles.map((t, i) => i).sort((a, b) => depth(world.tiles[a].x, world.tiles[a].z) - depth(world.tiles[b].x, world.tiles[b].z));
  for (const i of order) {
    const t = world.tiles[i]; const s = specs[i];
    const what = s.typology === 'park' ? 'a park' : `${t.floors} storeys, ${MATERIAL_LABELS[s.material].toLowerCase()}`;
    const tip = `${formatDate(t.date)}: ${t.count} contribution${t.count === 1 ? '' : 's'} (${what})`;
    out.push(`<g class="bld"><title>${escapeXml(tip)}</title>`);
    for (const tr of s.trees) {
      const base = P(tr.x, 0.05, tr.z); const top = P(tr.x, 0.05 + tr.s * 1.6, tr.z);
      const rad = r1(tr.s * P.scale * 0.75);
      const c = Math.floor(rand01(t.date, tr.x) * theme.trees.length);
      out.push(`<path class="tk" d="M${base[0]} ${base[1]}V${top[1]}"/><circle class="t${c}" cx="${top[0]}" cy="${top[1]}" r="${rad}"/>`);
    }
    for (const p of s.parts) {
      const f = boxFaces(P, p.x - p.w / 2, p.x + p.w / 2, p.y, p.y + p.h, p.z - p.d / 2, p.z + p.d / 2);
      if (p.kind === 'facade' || p.kind === 'crown') {
        const m = p.kind === 'crown' ? 'glass' : s.material;
        out.push(`<polygon fill="url(#w-${m}-s)" points="${pts(f.side)}"/><polygon fill="url(#w-${m}-f)" points="${pts(f.front)}"/><polygon class="roof" points="${pts(f.top)}"/>`);
      } else {
        out.push(`<polygon class="plant-s" points="${pts(f.side)}"/><polygon class="plant-s" points="${pts(f.front)}"/><polygon class="plant" points="${pts(f.top)}"/>`);
      }
    }
    if (s.spire) {
      const sp = s.spire;
      const a = P(sp.x - sp.r, sp.y, sp.z); const b = P(sp.x + sp.r, sp.y, sp.z); const c = P(sp.x, sp.y + sp.h, sp.z);
      out.push(`<polygon class="spire" points="${pts([a, c, b])}"/>`);
    }
    s.aviation.forEach((av, k) => {
      const q = P(av.x, av.y + 0.03, av.z);
      out.push(`<circle class="av" style="animation-delay:-${((i * 0.7 + k * 1.1) % 2.4).toFixed(1)}s" cx="${q[0]}" cy="${q[1]}" r="1.8"/>`);
    });
    if (t.currentStreak) {
      const base = P(t.x + 0.42, 0.04, t.z + 0.5); const head = P(t.x + 0.42, 0.42, t.z + 0.5);
      out.push(`<circle cx="${head[0]}" cy="${head[1]}" r="7" fill="url(#halo)"/><line class="post" x1="${base[0]}" y1="${base[1]}" x2="${head[0]}" y2="${head[1]}"/><circle class="lamp" cx="${head[0]}" cy="${head[1]}" r="2.2"/>`);
    }
    out.push('</g>');
  }

  // Elevated light rail over the longest streak.
  const ls = world.tiles.filter((t) => t.longestStreak);
  if (ls.length >= 2) {
    const railY = 0.55;
    const path = ls.map((t) => P(t.x, railY, t.z + 0.52));
    ls.forEach((t, k) => {
      if (k % 2) return;
      const a = P(t.x, 0.04, t.z + 0.52); const b = P(t.x, railY, t.z + 0.52);
      out.push(`<line class="pylon" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`);
    });
    out.push(`<polyline class="rail" points="${pts(path)}"><title>${escapeXml(`Longest streak: ${stats.longestStreak.length} days`)}</title></polyline>`);
  }

  // Header.
  const who = world.user ? `@${world.user}` : '';
  const headW = Math.min(560, 210 + who.length * 11);
  out.push(`<g><rect class="chip" x="24" y="20" width="${headW}" height="70" rx="14"/>`
    + `<text class="ttl" x="44" y="54">Isleforge <tspan class="sub" dx="6">${escapeXml(who)}</tspan></text>`
    + `<text class="sub" x="44" y="76">${escapeXml(`${formatDate(world.range.from)} – ${formatDate(world.range.to)}`)}</text></g>`);
  if (world.isSample) {
    out.push(`<g><rect class="sample" x="${headW + 36}" y="34" width="138" height="30" rx="15"/>`
      + `<text class="sample-t" x="${headW + 54}" y="54">SAMPLE DATA</text></g>`);
  }

  // Legend: activity mix → building materials.
  const lx = 884; const ly = 20;
  out.push(`<g><rect class="chip" x="${lx}" y="${ly}" width="292" height="92" rx="14"/>`);
  out.push(`<text class="lbl" x="${lx + 16}" y="${ly + 21}">Activity mix → building material</text>`);
  MIX_KEYS.forEach((k, i) => {
    const cx = lx + 16 + (i % 2) * 140; const cy = ly + 34 + Math.floor(i / 2) * 24;
    const pct = mix.sum ? Math.round(mix.shares[k] * 100) : 0;
    out.push(`<rect fill="${theme.mix[k]}" x="${cx}" y="${cy}" width="14" height="14" rx="2"/><text class="leg" x="${cx + 20}" y="${cy + 12}">${escapeXml(`${MIX_LABELS[k]} ${pct}%`)}</text>`);
  });
  out.push('</g>');

  // Stats row.
  const cs = stats.currentStreak; const lsS = stats.longestStreak;
  const chips = [
    ['Contributions', stats.total.toLocaleString('en-US')],
    ['Longest streak', `${lsS.length} day${lsS.length === 1 ? '' : 's'}`],
    ['Current streak', `${cs.length} day${cs.length === 1 ? '' : 's'}`],
    ['Best day', stats.bestDay.count ? `${stats.bestDay.count} · ${formatDate(stats.bestDay.date, true)}` : '—'],
  ];
  chips.forEach(([l, v], i) => out.push(chip(24 + i * 192, 560, 182, 56, l, v)));
  out.push(`<g><rect class="chip" x="796" y="560" width="380" height="56" rx="10"/>`
    + `<circle class="lamp" cx="814" cy="578" r="3.5"/><text class="leg" x="826" y="582">Street lamps: current streak</text>`
    + `<line class="rail" x1="806" y1="598" x2="820" y2="598"/><text class="leg" x="826" y="602">Light rail: longest streak</text>`
    + `<text class="leg" x="1010" y="582">▲ Spires: biggest days</text><text class="leg" x="1010" y="602">Parks: quiet days</text></g>`);

  out.push('</svg>');
  return out.join('\n');
}
