/*! PixelFolk 1.12 - procedural, animated pixel characters for 2D web games.
 *  No dependencies, no image files: every frame is drawn from a small config object.
 *
 *  Quick start (live):
 *    const hero = new PixelFolk.Actor(PixelFolk.presets.santa);
 *    // each tick, after your physics:
 *    hero.update(dt, { vx, vy, grounded, crouch, agitated });   // dt in seconds, velocities in px/s
 *    // walk, run or crawl is chosen from your speed and timed to it; hero.pace suggests a speed
 *    hero.draw(ctx, x, y, { scale: 3 });         // x,y = the point between the feet
 *
 *  Critters work the same way: new PixelFolk.Critter(PixelFolk.critters.spider)
 *
 *  Quick start (sprite sheet for Phaser, PixiJS and others):
 *    const { canvas, atlas } = PixelFolk.bake(config);
 */
(function install(root, factory) {
  const api = factory();
  // A local file cannot fetch itself. Keep a standalone copy available to offline game kits.
  api.source = () => '(' + install.toString() + ')(typeof self !== "undefined" ? self : this, ' + factory.toString() + ');\n';
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PixelFolk = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CELL = 96;          // every frame is CELL x CELL pixels
  const GROUND = 88;        // the soles stand on this row
  const { sin, cos, abs, min, max, round, floor, hypot, sqrt, PI } = Math;
  const TAU = PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ------------------------------------------------------------------ colour

  const COLORS = {
    skin: {
      porcelain: '#ffdcc2', peach: '#f6b98f', honey: '#d99560', chestnut: '#a8643c', cocoa: '#7d4b36',
      zombie: '#8dbb6a', frost: '#8fb8e0', bone: '#f6eeda',
      martian: '#8fd25a', grey: '#b4bcc6', violet: '#a98be0', crimson: '#df6a5c'
    },
    cloth: {
      red: '#ed3943', orange: '#f0822e', yellow: '#f7c53b', lime: '#8cc63e', green: '#29af60',
      teal: '#249a9c', blue: '#3a6fd0', violet: '#7c4fc4', pink: '#f283b6',
      brown: '#8a5a3c', white: '#fffaf0', grey: '#8d8a9c', black: '#3b354e'
    },
    hair: {
      snow: '#fffaf0', blond: '#f5cc58', ginger: '#dc6b2c', brown: '#7a4a30', black: '#3d3346',
      pink: '#f47fb5', moss: '#5f7b48'
    }
  };
  const INK = '#211935';

  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const pack = c => ((255 << 24) | (round(c[2]) << 16) | (round(c[1]) << 8) | round(c[0])) >>> 0;
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const ramps = {};
  // A ramp is [light, base, shade, line]; shades drift towards plum so any mix of colours sits together.
  function ramp(hex) {
    if (ramps[hex]) return ramps[hex];
    const c = rgb(hex);
    return ramps[hex] = [mix(c, [255, 228, 157], .52), c, mix(c, [54, 31, 116], .38), mix(c, [30, 15, 60], .68)].map(pack);
  }
  // A small rim keeps the eyes legible against very dark fur or feathers, including custom colours.
  function darkColour(value) {
    const [r, g, b] = rgb(value);
    return r * .3 + g * .59 + b * .11 < 85;
  }
  const ink = pack(rgb(INK)), mix32 = (a, b) => ((a >>> 1 & 0x7f7f7f7f) + (b >>> 1 & 0x7f7f7f7f) | 0xff000000) >>> 0;
  const cloth = n => ramp(COLORS.cloth[n] || n);

  // ------------------------------------------------------------------ rasteriser
  // Shapes are tested per pixel in the character's own space, so a spinning body is redrawn
  // at each angle instead of rotating finished pixels. Light always comes from the upper left.

  class Raster {
    constructor(n = CELL) {
      this.n = n;
      this.px = new Uint32Array(n * n);
      this.m = new Uint8Array(n * n); this.k = 1; this.K = 1; this.ground = n - 8; this.big = new Map();
    }
    /** Shapes get k times bigger; small marks K whole pixels per pixel. Pixels stay the same size. */
    scale(k = 1) { this.k = k; this.K = max(1, floor(k + .25)); if (this.big.size > 400) this.big.clear(); }
    grow(rows) {                                                                // a mark redrawn K times as big, corners rounded as pixel artists do
      const K = this.K, key = K + rows.join('/'); let out = this.big.get(key); if (out) return out;
      const s2 = g => { const H = g.length, W = g[0].length, at = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? '.' : g[y][x], o = Array.from({ length: H * 2 }, () => []);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const P = at(x, y), A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
          o[2 * y][2 * x] = C === A && C !== D && A !== B ? A : P; o[2 * y][2 * x + 1] = A === B && A !== C && B !== D ? B : P;
          o[2 * y + 1][2 * x] = D === C && D !== B && C !== A ? C : P; o[2 * y + 1][2 * x + 1] = B === D && B !== A && D !== C ? D : P; }
        return o.map(r => r.join('')); };
      const s3 = g => { const H = g.length, W = g[0].length, at = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? '.' : g[y][x], o = Array.from({ length: H * 3 }, () => []);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const A = at(x - 1, y - 1), B = at(x, y - 1), C = at(x + 1, y - 1), D = at(x - 1, y), E = at(x, y), F = at(x + 1, y), G = at(x - 1, y + 1), H2 = at(x, y + 1), I = at(x + 1, y + 1), q = [E, E, E, E, E, E, E, E, E];
          if (B !== H2 && D !== F) {
            q[0] = D === B ? D : E; q[1] = D === B && E !== C || B === F && E !== A ? B : E; q[2] = B === F ? F : E;
            q[3] = D === B && E !== G || D === H2 && E !== A ? D : E; q[5] = B === F && E !== I || H2 === F && E !== C ? F : E;
            q[6] = D === H2 ? D : E; q[7] = D === H2 && E !== I || H2 === F && E !== G ? H2 : E; q[8] = H2 === F ? F : E;
          }
          for (let j = 0; j < 9; j++) o[3 * y + floor(j / 3)][3 * x + j % 3] = q[j];
        }
        return o.map(r => r.join('')); };
      out = K === 2 ? s2(rows) : K === 3 ? s3(rows) : K >= 4 ? s2(s2(rows)) : rows; this.big.set(key, out); return out;
    }
    begin(ox, oy, angle, pivotY) {
      this.px.fill(0);
      this.c = cos(angle); this.s = sin(angle);
      this.ox = ox; this.oy = oy; this.qx = 0; this.py = pivotY; this.angle = angle; this.low = this.n - 2;
    }
    // Draw with everything tipped by an angle about a point, as the torso is when crawling.
    tilt(a, x, y, draw) {
      if (!a) return draw();
      const { c, s, ox, oy, qx, py } = this, o = this.toCell(x, y);
      this.c = cos(this.angle + a); this.s = sin(this.angle + a); this.ox = o[0]; this.oy = o[1]; this.qx = x; this.py = y;
      draw();
      Object.assign(this, { c, s, ox, oy, qx, py });
    }
    toCell(x, y) {
      x -= this.qx; y -= this.py;
      return [this.ox + (x * this.c - y * this.s) * this.k, this.oy + (x * this.s + y * this.c) * this.k];
    }
    bounds([x0, y0, x1, y1]) {
      let a = 1e9, b = 1e9, d = -1e9, e = -1e9;
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
        const p = this.toCell(x, y);
        a = min(a, p[0]); b = min(b, p[1]); d = max(d, p[0]); e = max(e, p[1]);
      }
      return [max(1, floor(a) - 1), max(1, floor(b) - 1), min(this.n - 2, floor(d) + 1), min(this.low, floor(e) + 1)];
    }
    // Flat local detail. A colour function can leave a pixel untouched by returning zero.
    // Unlike a stamp, this follows the exact scale and rotation without clearing the shape mask.
    mark(shape, color, only) {
      const { px, c, s, ox, oy, qx, py, n, k } = this, [a, b, d, e] = this.bounds(shape.box);
      for (let y = b; y <= e; y++) for (let x = a; x <= d; x++) {
        const i = y * n + x;
        if (only && !only[i]) continue;
        const X = (x + .5 - ox) / k, Y = (y + .5 - oy) / k;
        const u = X * c + Y * s + qx, v = -X * s + Y * c + py;
        if (!shape.hit(u, v)) continue;
        const value = typeof color === 'function' ? color(u, v) : color;
        if (value) px[i] = value;
      }
    }
    fill(shape, color, o = {}) {
      const { px, m, c, s, ox, oy, qx, py, n: N } = this, [a, b, d, e] = this.bounds(shape.box);
      m.fill(0);
      const isFn = typeof color === 'function', dep = (o.depth || 1) * this.K, k = this.k;
      const local = (x, y) => { const X = (x + .5 - ox) / k, Y = (y + .5 - oy) / k; return [X * c + Y * s + qx, -X * s + Y * c + py]; };
      for (let y = b; y <= e; y++) for (let x = a; x <= d; x++) {
        const q = local(x, y);
        if (shape.hit(q[0], q[1])) m[y * N + x] = 1;
      }
      const lineOf = isFn ? (o.line || null) : color;
      const at = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 0 : m[y * N + x];
      for (let y = b; y <= e; y++) for (let x = a; x <= d; x++) {
        const i = y * N + x;
        if (m[i]) {
          let r = color;
          if (isFn) { const q = local(x, y); r = color(q[0], q[1]); if (!r) continue; }
          let k = 1;
          if (!o.flat) {
            if (!at(x + dep, y + dep) || !at(x, y + dep)) k = 2;
            else if (o.shine && !at(x - dep - 1, y - dep) && at(x - 1, y - 1) && at(x - 1, y) && at(x, y - 1)) k = 0;
          }
          px[i] = r[k];
        } else if (lineOf && o.line !== false && px[i] && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) {
          px[i] = lineOf[3];
        }
      }
    }
    // Small marks (eyes, buttons) stay upright and crisp whatever the body does.
    dot(x, y, w, h, color, only) {
      w *= this.K; h *= this.K; const p = this.toCell(x, y), X = round(p[0] - w / 2), Y = round(p[1] - h / 2);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(X + i, Y + j, color, only);
    }
    set(x, y, color, only) {
      if (x < 1 || y < 1 || x > this.n - 2 || y > this.n - 2) return;
      const i = y * this.n + x;
      if (only && !only[i]) return;
      this.px[i] = color;
    }
    stamp(x, y, rows, map, only) {
      rows = this.grow(rows); const p = this.toCell(x, y), X = round(p[0] - rows[0].length / 2), Y = round(p[1] - rows.length / 2);
      rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (map[r[i]]) this.set(X + i, Y + j, map[r[i]], only); });
    }
    outline(mode) {
      if (mode === 'none') return;
      const { px, m, n: N } = this;
      m.fill(0);
      const D = [-1, 1, -N, N];
      for (let i = N; i < N * (N - 1); i++) if (!px[i]) for (const d of D) if (px[i + d]) { m[i] = 1; break; }
      for (let i = 0; i < m.length; i++) if (m[i]) {
        if (mode === 'tint') {
          let n = 0, r = 0, g = 0, b = 0;
          for (const d of D) { const v = px[i + d]; if (v && !m[i + d]) { n++; r += v & 255; g += v >> 8 & 255; b += v >> 16 & 255; } }
          px[i] = pack(mix([r / n, g / n, b / n], [34, 14, 48], .62));
        } else px[i] = ink;
      }
    }
  }

  // ------------------------------------------------------------------ shapes

  const ell = (cx, cy, rx, ry) => ({
    box: [cx - rx, cy - ry, cx + rx, cy + ry],
    hit: (x, y) => { x = (x - cx) / rx; y = (y - cy) / ry; return x * x + y * y <= 1; }
  });
  // A bendy tube through points; u() says how far along it a pixel lies (0 to 1).
  function tube(pts, r0, r1 = r0) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), R = max(r0, r1), n = pts.length - 1;
    const near = (x, y) => {
      let best = 1e9, bu = 0;
      for (let i = 0; i < n; i++) {
        const [ax, ay] = pts[i], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), u = (i + t) / n;
        const d = hypot(x - ax - dx * t, y - ay - dy * t) - lerp(r0, r1, u);
        if (d < best) { best = d; bu = u; }
      }
      return [best, bu];
    };
    return {
      box: [min(...xs) - R, min(...ys) - R, max(...xs) + R, max(...ys) + R],
      hit: (x, y) => near(x, y)[0] <= 0, u: (x, y) => near(x, y)[1]
    };
  }
  const poly = pts => ({
    box: [min(...pts.map(p => p[0])), min(...pts.map(p => p[1])), max(...pts.map(p => p[0])), max(...pts.map(p => p[1]))],
    hit: (x, y) => {
      let w = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) w = !w;
      }
      return w;
    }
  });
  const any = (...s) => ({
    box: [min(...s.map(a => a.box[0])), min(...s.map(a => a.box[1])), max(...s.map(a => a.box[2])), max(...s.map(a => a.box[3]))],
    hit: (x, y) => s.some(a => a.hit(x, y))
  });
  const where = (s, f) => ({ box: s.box, hit: (x, y) => s.hit(x, y) && f(x, y) });
  const curve = (a, b, c, n = 7) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, k = 1 - t;
    return [k * k * a[0] + 2 * k * t * b[0] + t * t * c[0], k * k * a[1] + 2 * k * t * b[1] + t * t * c[1]];
  });
  const zig = (x, size) => abs(((x / size) % 2 + 2) % 2 - 1);   // triangle wave 0..1

  // ------------------------------------------------------------------ options

  const OPTIONS = {
    skin: Object.keys(COLORS.skin),
    eyes: ['dot', 'round', 'sleepy', 'void', 'cyclops', 'three'],
    mood: ['calm', 'happy', 'angry', 'sneer', 'grumpy', 'sly', 'sad', 'scared'],
    nose: ['small', 'big', 'red', 'none', 'slits'],
    ears: ['round', 'pointed', 'none'],
    hair: ['bald', 'short', 'spiky', 'curly', 'bob', 'long', 'bun', 'braids'],
    hairColor: Object.keys(COLORS.hair),
    beard: ['none', 'moustache', 'short', 'long'],
    hat: ['none', 'santa', 'elf', 'beanie', 'tophat', 'crown', 'halo', 'earflaps'],
    hatColor: Object.keys(COLORS.cloth),
    top: ['none', 'tee', 'stripes', 'coat', 'tunic', 'dress', 'ragged', 'puffer', 'knit'],
    topColor: Object.keys(COLORS.cloth),
    trimColor: Object.keys(COLORS.cloth),
    legs: ['none', 'trousers', 'shorts', 'tights', 'ragged', 'padded'],
    legsColor: Object.keys(COLORS.cloth),
    shoes: ['none', 'shoes', 'boots', 'curly'],
    shoesColor: Object.keys(COLORS.cloth),
    neck: ['none', 'scarf'],
    neckColor: Object.keys(COLORS.cloth),
    hands: ['bare', 'mittens'],
    handsColor: Object.keys(COLORS.cloth),
    back: ['none', 'wings', 'cape', 'sack', 'batwings'],
    arms: ['two', 'four'], antennae: ['none', 'bobbles', 'stalks', 'horns'], tipColor: Object.keys(COLORS.cloth), mouth: ['plain', 'fangs', 'tusks'], tail: ['none', 'thin', 'spade'], fur: ['none', 'shaggy'],
    hand: ['none', 'wand', 'cane', 'gift'],
    throws: ['snowball', 'gift', 'cane', 'star', 'bone', 'boot', 'bauble', 'pudding'],
    walk: ['stroll', 'skip', 'waddle', 'shuffle', 'float'],
    outline: ['ink', 'tint', 'none']
  };

  const BASE = {
    name: 'Nobody', tall: .5, wide: .35, head: .5, pace: .6, rush: .5,
    skin: 'peach', eyes: 'dot', nose: 'small', ears: 'round', hair: 'short', hairColor: 'brown', beard: 'none',
    hat: 'none', hatColor: 'red', top: 'tee', topColor: 'blue', trimColor: 'white',
    legs: 'trousers', legsColor: 'brown', shoes: 'shoes', shoesColor: 'black',
    mood: 'calm', neck: 'none', neckColor: 'red', hands: 'bare', handsColor: 'red', back: 'none', arms: 'two', antennae: 'none', tipColor: 'yellow', mouth: 'plain', tail: 'none', fur: 'none', brain: 0, giant: 1, hand: 'none', throws: 'snowball', walk: 'stroll', outline: 'ink'
  };

  const presets = {
    santa: { name: 'Santa', pace: .4, rush: .35, tall: .6, wide: .95, head: .78, skin: 'peach', nose: 'red', hair: 'short', hairColor: 'snow', beard: 'long',
      hat: 'santa', hatColor: 'red', top: 'coat', topColor: 'red', trimColor: 'white', legs: 'trousers', legsColor: 'red',
      shoes: 'boots', shoesColor: 'black', throws: 'gift', walk: 'waddle' },
    skeleton: { name: 'Skeleton', pace: .6, rush: .7, tall: 1.25, wide: .3, head: .62, skin: 'bone', hair: 'bald', top: 'none', legs: 'none', shoes: 'none', throws: 'bone', walk: 'stroll' },
    fairy: { name: 'Fairy', pace: .7, rush: .7, tall: .2, wide: .1, head: .58, skin: 'porcelain', eyes: 'dot', hair: 'long', hairColor: 'ginger', hat: 'crown', hatColor: 'yellow',
      top: 'dress', topColor: 'pink', trimColor: 'violet', legs: 'none', shoes: 'shoes', shoesColor: 'violet', back: 'wings', hand: 'wand', throws: 'star', walk: 'skip' },
    zombie: { name: 'Zombie', pace: .04, rush: .85, tall: 1.7, wide: .3, head: .55, skin: 'zombie', eyes: 'sleepy', hair: 'spiky', hairColor: 'moss',
      top: 'ragged', topColor: 'violet', trimColor: 'grey', legs: 'ragged', legsColor: 'brown', shoes: 'none', shoesColor: 'brown', throws: 'boot', walk: 'shuffle' },
    elf: { name: 'Elf', pace: .8, rush: .8, tall: .25, wide: .25, head: .65, skin: 'peach', nose: 'big', ears: 'pointed', hair: 'short', hairColor: 'ginger',
      hat: 'elf', hatColor: 'green', top: 'tunic', topColor: 'green', trimColor: 'red', legs: 'tights', legsColor: 'red',
      shoes: 'curly', shoesColor: 'green', throws: 'snowball', walk: 'skip' },
    boy: { name: 'Boy', pace: .6, rush: .7, tall: -.12, wide: .34, head: .5, skin: 'peach', hair: 'short', hairColor: 'blond', hat: 'earflaps', hatColor: 'orange',
      top: 'puffer', topColor: 'blue', trimColor: 'white', legs: 'padded', legsColor: 'black', shoes: 'boots', shoesColor: 'brown',
      neck: 'scarf', neckColor: 'green', hands: 'mittens', handsColor: 'orange', walk: 'stroll' },
    girl: { name: 'Girl', pace: .65, rush: .75, tall: -.15, wide: .3, head: .5, skin: 'honey', hair: 'braids', hairColor: 'brown', hat: 'beanie', hatColor: 'teal',
      top: 'puffer', topColor: 'red', trimColor: 'white', legs: 'padded', legsColor: 'teal', shoes: 'boots', shoesColor: 'violet',
      neck: 'scarf', neckColor: 'yellow', hands: 'mittens', handsColor: 'white', walk: 'skip' }
  };
  for (const k in presets) presets[k] = Object.freeze({ ...BASE, ...presets[k] });

  // Height runs from tiny to lanky; everything else from 0 to 1.
  const RANGE = { tall: [-.6, 3.2], wide: [0, 1], head: [0, 1], brain: [0, 1], giant: [1, 4], pace: [0, 1], rush: [0, 1] };
  function normalize(c) {
    const o = { ...BASE, ...(c && c.walk === 'shuffle' ? { pace: .04, rush: .85 } : null), ...c };
    for (const k in OPTIONS) if (!OPTIONS[k].includes(o[k]) && !(/Color$/.test(k) && /^#[0-9a-f]{6}$/i.test(o[k]))) o[k] = BASE[k];
    for (const k in RANGE) o[k] = clamp(+o[k] || 0, ...RANGE[k]);
    o.name = String(o.name).slice(0, 40);
    return o;
  }

  // ------------------------------------------------------------------ random people

  function rng(seed) {
    let h = 2166136261;
    for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
      h = h + 0x6D2B79F5 | 0;
      let t = Math.imul(h ^ h >>> 15, 1 | h);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const NAMES = [['Bo', 'Olga', 'Knut', 'Pim', 'Greta', 'Otto', 'Mimi', 'Boris', 'Tuva', 'Alfie', 'Dot', 'Igor', 'Fern', 'Hugo', 'Ping', 'Wilma', 'Zed', 'Nora'],
    ['Wobble', 'Button', 'Pudding', 'Noodle', 'Sprout', 'Bumble', 'Pickle', 'Muffin', 'Tumble', 'Crumb', 'Waffle', 'Socks', 'Turnip', 'Biscuit', 'Pebble', 'Mitten']];

  function random(seed = Math.random().toString(36).slice(2, 8)) {
    const r = rng(seed), pick = a => a[floor(r() * a.length)];
    const odds = o => { let t = r() * Object.values(o).reduce((a, b) => a + b); for (const k in o) if ((t -= o[k]) <= 0) return k; };
    const hue = not => { let c; do c = pick(OPTIONS.topColor); while (not.includes(c)); return c; };
    const skin = odds({ porcelain: 3, peach: 3, honey: 3, chestnut: 3, cocoa: 3, zombie: 1, frost: .8, bone: 1 });
    const top = odds(skin === 'bone' ? { none: 3, ragged: 2, coat: 1, stripes: 1, dress: 1 } : skin === 'zombie' ? { ragged: 4, stripes: 1, dress: 1 }
      : { tee: 3, stripes: 3, coat: 2, tunic: 2, dress: 2.5, ragged: .4 });
    const topColor = hue([]), trimColor = hue([topColor]), hat = odds({ none: 5, santa: 1, elf: 1, beanie: 2, tophat: 1.3, crown: 1 });
    return normalize({
      seed: String(seed), name: pick(NAMES[0]) + ' ' + pick(NAMES[1]),
      tall: -.5 + (r() + r()) * 1.35, wide: r() * r() + r() * .25, head: .2 + r() * .8, skin,
      eyes: skin === 'zombie' ? 'sleepy' : odds({ dot: 3, round: 2, sleepy: .7 }), nose: odds({ small: 3, big: 2, red: .6 }),
      ears: skin === 'frost' || r() < .12 ? 'pointed' : 'round',
      hair: skin === 'bone' ? odds({ bald: 5, spiky: 1, long: 1 }) : odds({ bald: 1, short: 2, spiky: 2, curly: 2, bob: 2, long: 2, bun: 2 }),
      hairColor: pick(OPTIONS.hairColor), beard: skin === 'bone' ? 'none' : odds({ none: 6, moustache: 1.5, short: 1.3, long: 1.2 }),
      hat, hatColor: hat === 'crown' ? 'yellow' : r() < .5 ? topColor : hue([]), top, topColor, trimColor,
      legs: top === 'dress' ? odds({ none: 2, tights: 1 }) : skin === 'zombie' ? 'ragged' : skin === 'bone' && r() < .6 ? 'none' : odds({ trousers: 3, shorts: 2, tights: 1.3 }),
      legsColor: hue([topColor]), shoes: skin === 'bone' && r() < .6 ? 'none' : odds({ shoes: 3, boots: 2, curly: .8, none: .4 }), shoesColor: hue([]),
      back: odds({ none: 8, wings: .8, cape: 1.2, sack: .5 }), hand: odds({ none: 8, wand: .6, cane: .6, gift: .6 }), throws: skin === 'bone' ? 'bone' : pick(OPTIONS.throws),
      walk: skin === 'zombie' ? 'shuffle' : odds({ stroll: 3, skip: 2, waddle: 1.3, shuffle: .2, float: .3 }),
      pace: skin === 'zombie' ? r() * .15 : .25 + r() * .7, rush: r(), mood: anyMood(seed, ['happy', 'happy', 'angry', 'sneer', 'grumpy', 'sly', 'sad', 'scared'])
    });
  }

  /** The expression a random character gets. It has dice of its own, so that everything else about a seed stays as it was. */
  const anyMood = (seed, list) => { const r = rng('mood' + seed); return r() < .5 ? 'calm' : list[floor(r() * list.length)]; };
  const aliens = {
    zorp: { kin: 'alien', name: 'Zorp', tall: -.35, wide: .12, head: .6, brain: .9, skin: 'martian', eyes: 'void', nose: 'none', ears: 'none', hair: 'bald', top: 'none', legs: 'none', shoes: 'none', antennae: 'bobbles', tipColor: 'yellow', walk: 'skip', pace: .55, rush: .7, throws: 'star' },
    grey: { kin: 'alien', name: 'Grey', tall: .35, wide: 0, head: .45, brain: 1, skin: 'grey', eyes: 'void', nose: 'slits', ears: 'none', hair: 'bald', top: 'none', legs: 'none', shoes: 'none', walk: 'float', pace: .3, rush: .4, mood: 'sly', throws: 'bauble' },
    blorb: { kin: 'alien', name: 'Blorb', tall: -.2, wide: 1, head: .5, brain: .25, skin: 'violet', eyes: 'three', nose: 'none', ears: 'none', hair: 'bald', arms: 'four', antennae: 'bobbles', tipColor: 'pink', mouth: 'fangs', top: 'none', legs: 'shorts', legsColor: 'teal', shoes: 'none', walk: 'waddle', pace: .3, rush: .5, mood: 'happy', throws: 'pudding' },
    krag: { kin: 'alien', name: 'Krag', tall: .9, wide: .45, head: .35, skin: 'crimson', eyes: 'round', nose: 'small', ears: 'pointed', hair: 'bald', antennae: 'horns', mouth: 'fangs', back: 'batwings', tail: 'spade', top: 'none', legs: 'ragged', legsColor: 'black', shoes: 'none', walk: 'stroll', pace: .5, rush: .8, mood: 'sneer', throws: 'bone' },
    oog: { kin: 'alien', name: 'Oog', tall: -.55, wide: .55, head: .55, brain: .35, skin: 'martian', eyes: 'cyclops', nose: 'none', ears: 'none', hair: 'bald', antennae: 'stalks', tail: 'thin', top: 'none', legs: 'none', shoes: 'none', walk: 'skip', pace: .6, rush: .8, mood: 'happy', throws: 'snowball' },
    yeti: { kin: 'alien', name: 'Yeti', tall: 1.5, wide: 1, head: .85, skin: 'frost', fur: 'shaggy', hairColor: 'snow', eyes: 'dot', nose: 'big', ears: 'none', hair: 'bald', mouth: 'tusks', top: 'none', legs: 'none', shoes: 'none', walk: 'waddle', pace: .3, rush: .65, mood: 'angry', throws: 'snowball' }
  };
  /** Something from far away, or from high up in the mountains. */
  function randomAlien(seed = Math.random().toString(36).slice(2, 8)) {
    const r = rng('alien' + seed), pick = a => a[floor(r() * a.length)];
    const odds = o => { let t = r() * Object.values(o).reduce((a, b) => a + b); for (const k in o) if ((t -= o[k]) <= 0) return k; };
    const fur = r() < .18 ? 'shaggy' : 'none', eyes = odds({ void: 4, cyclops: 2, three: 1.5, dot: 1.5, round: 1.5 });
    const syl = ['zor', 'blib', 'xu', 'glor', 'vex', 'qui', 'nur', 'pli', 'ka', 'mo', 'thra', 'ug', 'zee', 'orb'];
    const name = pick(syl) + (r() < .7 ? pick(syl) : '') + (r() < .3 ? pick(['p', 'x', 'k', 'th', 'zz']) : '');
    const clothed = r() < .3, top = clothed ? odds({ tee: 2, tunic: 2, ragged: 1, stripes: 1, puffer: 1 }) : 'none';
    return normalize({
      kin: 'alien', seed: String(seed), name: name[0].toUpperCase() + name.slice(1),
      tall: fur === 'shaggy' ? .4 + r() * 1.6 : -.6 + r() * 1.8, wide: r(), head: r(), brain: eyes === 'void' ? .5 + r() * .5 : r() < .5 ? r() * .6 : 0,
      skin: fur === 'shaggy' ? pick(['frost', 'grey', 'honey', 'peach']) : odds({ martian: 4, grey: 2, violet: 2.5, crimson: 2, zombie: 1, frost: 1 }), fur, hairColor: pick(['snow', 'snow', 'brown', 'black', 'moss', 'pink', 'ginger']),
      eyes, nose: odds({ none: 4, slits: 2, small: 1, big: 1 }), ears: odds({ none: 4, pointed: 2, round: 1 }), hair: 'bald', arms: r() < .3 ? 'four' : 'two',
      antennae: odds({ none: 2, bobbles: 3, stalks: eyes === 'cyclops' ? 2 : .8, horns: 1.5 }), tipColor: pick(['yellow', 'pink', 'lime', 'orange', 'teal', 'red', 'white']), mouth: odds({ plain: 3, fangs: 2, tusks: 1 }),
      tail: odds({ none: 4, thin: 1, spade: 1 }), back: odds({ none: 6, batwings: 1.6, wings: .6 }), mood: r() < .5 ? 'calm' : pick(OPTIONS.mood),
      top, topColor: pick(OPTIONS.topColor), trimColor: pick(OPTIONS.topColor), legs: clothed && r() < .7 ? pick(['shorts', 'trousers', 'ragged']) : 'none', legsColor: pick(OPTIONS.topColor), shoes: r() < .2 ? 'boots' : 'none', shoesColor: pick(OPTIONS.topColor),
      walk: odds({ stroll: 2, skip: 2, waddle: 2, float: 1, shuffle: .4 }), pace: .2 + r() * .6, rush: .4 + r() * .6, throws: pick(OPTIONS.throws)
    });
  }
  for (const k in aliens) aliens[k] = Object.freeze(normalize(aliens[k]));
  const BOYS = ['Olav', 'Emil', 'Jonas', 'Nils', 'Odin', 'Theo', 'Aksel', 'Samir', 'Lars', 'Magnus', 'Isak', 'Elias'];
  const GIRLS = ['Ida', 'Ella', 'Signe', 'Astrid', 'Maja', 'Liv', 'Frida', 'Sofie', 'Amina', 'Ingrid', 'Selma', 'Hedda'];
  /** A child dressed for snow. who: 'boy', 'girl', or leave it out for either. */
  function randomKid(seed = Math.random().toString(36).slice(2, 8), who) {
    const r = rng('kid' + seed), pick = a => a[floor(r() * a.length)], flip = r() < .5, girl = who ? who === 'girl' : flip;
    const odds = o => { let t = r() * Object.values(o).reduce((a, b) => a + b); for (const k in o) if ((t -= o[k]) <= 0) return k; };
    const hue = (...not) => { let c; do c = pick(OPTIONS.topColor); while (not.includes(c)); return c; };
    const topColor = hue('black', 'grey'), legsColor = r() < .3 ? topColor : hue(topColor, 'white'), hatColor = hue('black', legsColor), neckColor = hue(topColor, hatColor);
    const skin = pick(['porcelain', 'peach', 'honey', 'chestnut', 'cocoa']), dark = skin === 'chestnut' || skin === 'cocoa';
    const hairColor = pick(dark ? ['black', 'black', 'brown'] : ['blond', 'ginger', 'brown', 'black']), alike = { blond: 'yellow', ginger: 'orange', brown: 'brown', black: 'black' }[hairColor];
    return normalize({
      seed: String(seed), name: pick(girl ? GIRLS : BOYS), tall: -.35 + r() * .4, wide: .18 + r() * .36, head: .38 + r() * .26, skin,
      eyes: r() < .75 ? 'dot' : 'round', nose: 'small', hair: odds(girl ? { braids: 4, long: 2, bob: 2, curly: 1, bun: .5 } : { short: 4, curly: 2, spiky: 2, bob: .5 }),
      hairColor, hat: odds({ beanie: 4, earflaps: 4, none: .7 }), hatColor,
      top: odds({ puffer: 6, knit: 2, coat: 1 }), topColor, trimColor: hue(topColor, hatColor, alike), legs: odds({ padded: 6, trousers: 1 }), legsColor, shoes: 'boots', shoesColor: hue(legsColor),
      neck: odds({ scarf: 4, none: 1 }), neckColor, hands: 'mittens', handsColor: r() < .5 ? hatColor : hue(topColor), throws: 'snowball',
      walk: odds({ stroll: 3, skip: 3, waddle: 1.2 }), pace: .4 + r() * .4, rush: .5 + r() * .5, mood: anyMood('kid' + seed, ['happy', 'happy', 'happy', 'sly', 'grumpy', 'angry', 'sad', 'sneer'])
    });
  }

  // ------------------------------------------------------------------ body measures

  function measure(c) {
    const bone = c.skin === 'bone';
    const leg = lerp(9.5, 14, c.tall) * (c.fur === 'shaggy' ? .8 : 1), torso = lerp(10, 12.5, c.tall) + c.wide + (c.fur === 'shaggy' ? 2 : 0), R0 = lerp(6.4, 9.5, c.head), R = R0 * (1 + (c.brain || 0) * .55);   // a giant's brain stops growing before it leaves the picture
    const W = bone && c.top === 'none' ? lerp(3.6, 6, c.wide) : lerp(3.4, 7.8, c.wide) + (c.fur === 'shaggy' ? 1.2 : 0);
    const hat = { santa: 4, elf: 9, beanie: 4, tophat: 8, crown: 4, halo: 5, earflaps: 2 }[c.hat] || 0;
    const tallness = leg + torso + R * 2 - 1.5 + hat + ({ bobbles: 7, stalks: 7, horns: 4 }[c.antennae] || 0);
    return { bone, leg, torso, R, W, D: lerp(2.8, 7.6, c.wide), arm: lerp(8, 11, c.tall) + c.wide * 1.5, tallness, mid: round(tallness / 2) };
  }

  // ------------------------------------------------------------------ speed
  // pace sets the walk, rush sets the run. Steps are timed from real speed and leg length.

  const STEP = {
    walk: { stroll: 6.6, skip: 6.4, waddle: 6, shuffle: 4.8, float: 6 },
    run: { stroll: 9, skip: 8.8, waddle: 8, shuffle: 8.4, float: 8 },
    crawl: { stroll: 3.6, skip: 3.6, waddle: 3.4, shuffle: 4, float: 5 }
  };
  const legScale = c => lerp(.8, 1.2, c.tall);
  const stepOf = (c, anim) => STEP[anim][c.walk] * legScale(c);
  // Each cycle has eight drawings. Choose default travel speeds from the gait,
  // so short characters take shorter steps without having to spin their legs faster.
  const perSecond = (distance, fps) => round(distance * fps / 8);
  const frameRate = (distance, speed) => clamp(8 * abs(speed) / distance, 1.5, 30);
  function stride(c, anim) {
    // During stance the foot travels twice the reach, projected onto the screen.
    const travel = anim === 'walk' ? 4 * sin(1.18) : anim === 'run' ? 2 * sin(1.23) / .375 : 2 * sin(1.08) / .6;
    return stepOf(c, anim) * c.giant * travel;
  }
  /** Suggested speeds in pixels per second, at scale 1. */
  function speeds(config) {
    const c = normalize(config), weight = c.giant ** -.4;
    const walk = perSecond(stride(c, 'walk'), lerp(5, 17, c.pace) * weight);
    const crawl = perSecond(stride(c, 'crawl'), lerp(6, 13, c.pace) * weight);
    const run = perSecond(stride(c, 'run'), lerp(14, 23, c.rush) * weight);
    return { crawl, walk, run: max(run, round(walk * 1.25)) };
  }
  const cadence = (c, anim, speed) => frameRate(stride(c, anim), speed);

  // ------------------------------------------------------------------ poses
  // f = forwards, s = sideways, h = height. Hands are measured in arm lengths from the shoulder.

  const still = () => ({
    yaw: 0, headYaw: 0, look: 0, nod: 0, bob: 0, lean: 0, roll: 0, squash: 0, lift: 0, spin: 0, spinning: false, air: false, face: 'calm',
    feet: [{ f: 0, s: 0, h: 0, p: 0 }, { f: 0, s: 0, h: 0, p: 0 }], hands: [{ f: .1, s: .3, h: -.88 }, { f: .1, s: .3, h: -.88 }],
    flap: .5, flop: 0, sway: 0, hatLift: 0, t: 0, tilt: 0, hip: null, hipF: 0, hold: -1
  });

  const LOOKS = [[0, .26], [8, .26], [10, -.14], [12, -.56], [14, -.56], [16, 0], [21, 0], [24, .6], [27, .6], [30, .26], [32, .26]];
  const track = (keys, x) => {
    let i = 1; while (i < keys.length - 1 && keys[i][0] < x) i++;
    const [a, va] = keys[i - 1], [b, vb] = keys[i];
    return lerp(va, vb, clamp((x - a) / (b - a), 0, 1));
  };

  // Shuffle with the nearer arm slightly higher and the far hand reaching past it.
  // Mirror the reach with the view so the hands stay distinct in both directions.
  function shuffleReach(p, dir, phase, running) {
    const near = dir > 0 ? 0 : 1;
    p.hands[near] = { reaching: true, f: .87, s: .17,
      h: running ? -.17 + .16 * sin(phase) : -.1 + .1 * sin(phase) };
    p.hands[1 - near] = { reaching: true, f: .95, s: .2,
      h: running ? -.22 + .11 * sin(phase + 2.4) : -.24 + .08 * cos(phase) };
  }

  function pose(c, anim, frame, dir = 1) {
    const p = still(), A = ANIMS[anim], n = A.frames, u = frame / n, w = c.walk, M = measure(c);
    p.t = frame;
    if (anim === 'idle') {
      const b = sin(u * TAU * 2);
      p.yaw = (.28 + b * .035) * dir; p.headYaw = track(LOOKS, frame) * dir; p.look = clamp(p.headYaw * 1.3, -1, 1);
      p.bob = b > .25 ? 1 : 0; p.flop = -b * .4;
      if (frame === 14 || frame === 28) p.face = 'blink';
      p.flap = .5 + .5 * sin(u * TAU * 4);
      p.sway = sin(u * TAU) * .7; p.drape = dir * (.87 + p.sway * .09);
      for (let i = 0; i < 2; i++) {
        p.feet[i].s = 1.25; p.feet[i].rest = true;
        p.hands[i].h += .11 + b * .035;
        p.hands[i].s = .4 + b * .04;
      }
      if (w === 'shuffle') { p.hands[0] = { f: .25, s: .35, h: -.82 }; p.hands[1] = { f: .6, s: .2, h: -.5 + b * .06 }; p.lean = 1; p.nod = 1; p.feet[0].s = .8; }
      if (w === 'float') { p.lift = 4 + sin(u * TAU * 2) * 1.2; p.air = true; p.feet[0].h = -1; p.feet[1].f = -1.6; p.flap = .5 + .5 * sin(u * TAU * 8); }
    } else if (anim === 'walk') {
      p.yaw = 1.18 * dir; p.headYaw = (.62 + .05 * sin(u * TAU)) * dir; p.look = dir;
      const [clearance, bounce] = { stroll: [3.2, 1.2], skip: [4.2, 2], waddle: [2.8, .8], shuffle: [1.8, .8], float: [0, 1] }[w];
      const stride = w === 'float' ? 0 : stepOf(c, 'walk');
      for (let i = 0; i < 2; i++) {
        const q = (u + i * .5) % 1, F = p.feet[i], H = p.hands[i];
        if (q < .5) { F.f = lerp(stride, -stride, q * 2); F.p = q === 0 ? -.31 : 0; }
        else { const v = q * 2 - 1; // Roll off the toe, tuck the heel, then reach forward for contact.
          F.f = -cos(v * PI - .32 * sin(v * PI)) * stride;
          F.h = sin(v * PI) * clearance; F.p = .68 * cos(v * PI); }
        const sw = cos(q * TAU);
        H.f = -sw * .62 + .12; H.h = -.82 + abs(sw) * .14; H.s = .22;
        if (w === 'skip') { H.f = -sw * .8 + .1; H.h = -.66 + abs(sw) * .22; H.s = .4; }
        if (w === 'waddle') { H.f = -sw * .57 + .08; H.s = .36; H.h = -.76 + abs(sw) * .14; }
      }
      const b = cos(u * TAU * 2);
      p.bob = cos(u * TAU * 2 - .9) * bounce * .8; p.flop = -sin(u * TAU * 2 + .6) * .8; p.lean = 1; p.sway = sin(u * TAU);
      p.flap = .5 + .5 * sin(u * TAU * 2);
      if (w === 'skip') p.lift = max(0, -b) * 1.8;
      if (w === 'waddle') { p.roll = sin(u * TAU) * 1.25; p.lean = .5; }
      if (w === 'shuffle') {
        p.feet[1].h = 0; p.feet[1].p = .25; p.lean = 2.2; p.nod = 1.2; p.headYaw = .7 * dir;
        shuffleReach(p, dir, u * TAU, false);
      }
      if (w === 'float') {
        p.lift = 5 + sin(u * TAU) * 1.2; p.air = true; p.lean = 2;
        p.feet[0] = { f: -3, s: 0, h: .5, p: .9 }; p.feet[1] = { f: -4.4, s: 0, h: 1.8, p: 1.1 };
        p.hands[0] = { f: .5, s: .4, h: -.5 }; p.hands[1] = { f: .2, s: .5, h: -.6 };
      }
    } else if (anim === 'run') {
      p.yaw = 1.23 * dir; p.headYaw = .68 * dir; p.look = dir; p.tilt = .22;
      const A = stepOf(c, 'run'), b = cos(u * TAU * 2), wild = w === 'shuffle';
      for (let i = 0; i < 2; i++) {
        const q = (u + i * .5) % 1, F = p.feet[i], sw = cos(q * TAU);
        if (q < .375) {
          F.f = lerp(A, -A, q / .375); F.p = q === 0 ? -.28 : 0;
        } else {
          const v = (q - .375) / .625;
          F.f = -A * cos(v * PI - sin(v * TAU) * .26);
          F.h = sin(v * PI) * M.leg * (.48 + .18 * cos(v * PI));
          F.p = 1.16 * cos(v * PI * .7);
        }
        // Drive the elbow back on the recovery, bring the fist up on the push.
        p.hands[i] = { f: -sw * .79 + .1, s: .3, h: -.52 + .46 * max(0, -sw) + .2 * max(0, sw) };
        if (w === 'skip') p.hands[i].h += .22;
        if (w === 'waddle') p.hands[i].s = .5;
      }
      p.bob = sin(u * TAU * 2) * 1.1; p.lift = max(0, -sin(u * TAU * 2)) * 2.3; p.flop = -sin(u * TAU * 2 + .6); p.sway = sin(u * TAU) * 1.4; p.flap = .5 + .5 * b; p.lean = 1;
      if (w === 'waddle') { p.roll = sin(u * TAU) * 2; p.tilt = .14; }
      if (wild) {
        p.tilt = .32; p.face = 'mad'; p.roll = sin(u * TAU) * 1.2;
        shuffleReach(p, dir, u * TAU * 2, true);
      }
      if (w === 'float') {
        p.tilt = .95; p.lift = 8 + sin(u * TAU) * 1.2; p.air = true; p.bob = 0;
        p.feet = [{ f: -M.leg * .95, s: 0, h: M.leg * .42, p: 1.2 }, { f: -M.leg, s: 0, h: M.leg * .55 + sin(u * TAU * 2), p: 1.3 }];
        p.hands = [{ f: .9, s: .2, h: .2 }, { f: -.5, s: .4, h: -.4 }];
      }
    } else if (anim === 'crouch') {
      p.yaw = .75 * dir; p.headYaw = track([[0, .7], [5, .7], [7, -.5], [10, -.5], [12, .9], [16, .9]], frame) * dir; p.look = clamp(p.headYaw * 1.3, -1, 1);
      const b = sin(u * TAU) > 0 ? .5 : 0;
      p.hip = max(M.leg * .34 + 1, 3.6) - b; p.tilt = .55; p.hipF = -2.5; p.squash = .2; p.flop = b;
      p.feet = [{ f: -.5, s: .7, h: 0, p: 0 }, { f: 1.5, s: .7, h: 0, p: 0 }];
      p.hands = [{ gf: 3.5 + M.arm * .12, s: 1.5, gh: 0 }, { gf: 4.5 + M.arm * .12, s: 1.5, gh: 0 }];
      if (frame === 6 || frame === 11) p.face = 'blink';
      p.flap = .5 + .5 * sin(u * TAU * 3);
    } else if (anim === 'crawl') {
      p.yaw = 1.08 * dir; p.headYaw = .85 * dir; p.look = dir;
      const A = stepOf(c, 'crawl'), shin = M.leg * .5, drag = w === 'shuffle', b = sin(u * TAU * 2);
      p.tilt = drag ? 1.38 : 1.22; p.hip = drag ? max(3.2, M.D * .8 + .8) : max(shin + 2, M.D * .85 + 1.6); p.hipF = -M.torso * (drag ? .3 : .42);
      p.bob = b > .3 ? 1 : 0; p.sway = sin(u * TAU); p.flop = -b * .5; p.flap = .5 + .5 * b; p.roll = sin(u * TAU) * .6;
      const cyc = q => q < .6 ? [lerp(1, -1, q / .6), 0] : [-cos((q - .6) / .4 * PI), sin((q - .6) / .4 * PI)];
      for (let i = 0; i < 2; i++) {
        const [hf, hh] = cyc((u + i * .5) % 1), [kf, kh] = cyc((u + i * .5 + .5) % 1);
        p.hands[i] = { gf: 1.5 + hf * A + (drag ? M.arm * .42 + 2 : 0), s: 1, gh: hh * (drag ? 3.4 : 2.4) };
        p.feet[i] = drag ? { kf: -shin * .9 + kf * .6, kh: .3, f: -M.leg * 1.05 + kf * 1.2, s: 0, h: 0, p: 1.35 }
          : { kf: 1 + kf * A * .8, kh: kh * 1.6, f: 1 + kf * A * .8 - shin - .5, s: 0, h: kh * .8, p: 1.25 };
      }
      if (w === 'float') {
        p.lift = 3 + b * .6; p.air = true; p.feet = [{ f: -M.leg, s: 0, h: 1, p: 1.3 }, { f: -M.leg * 1.05, s: 0, h: 2.2, p: 1.3 }]; p.feet.forEach(F => F.f += p.hipF);
        p.hands = [{ f: .8, s: .3, h: -.35 }, { f: .6, s: .4, h: -.5 }]; p.hip = max(3.2, M.D * .8);
      }
    } else if (anim === 'jump') {
      p.yaw = .8 * dir; p.headYaw = .7 * dir; p.look = dir; p.flap = .5 + .5 * cos(frame * PI / 2);
      const k = ['crouch', 'crouch', 'rise', 'rise', 'rise', 'peak', 'drop', 'drop', 'land', 'land'][frame];
      if (k === 'crouch') { p.squash = frame ? 1 : .5; p.bob = frame ? 4 : 2; p.hands = [{ f: -.6, s: .4, h: -.55 }, { f: -.5, s: .4, h: -.6 }]; p.flop = .5; }
      if (k === 'rise') {
        const rise = (frame - 2) / 2;
        p.air = true; p.squash = -.65 + rise * .5; p.bob = -1; p.flop = 1 - rise; p.face = 'happy';
        p.hands = [{ f: -.45 + rise * .4, s: .75, h: -.22 + rise * .8 }, { f: .82, s: .32, h: .14 + rise * .5 }];
        p.feet = [{ f: -4.5, s: 0, h: rise * 2, p: 1 }, { f: 4, s: 0, h: 2 + rise * 2, p: -.2 }];
      }
      if (k === 'peak') {
        p.air = true; p.flop = 0; p.face = 'happy'; p.hands = [{ f: .3, s: .85, h: .35 }, { f: -.2, s: .9, h: .15 }];
        p.feet = [{ f: -2.5, s: .4, h: 2.4, p: .7 }, { f: 2.8, s: .4, h: 3.6, p: -.1 }];
      }
      if (k === 'drop') {
        const j = frame % 2 ? .12 : -.12;
        p.air = true; p.flop = -1; p.squash = -.3; p.hands = [{ f: -.35, s: .8, h: .5 + j }, { f: .6, s: .5, h: .6 - j }];
        p.feet = [{ f: -2, s: .6, h: .8, p: .5 }, { f: 2, s: .6, h: 1.4, p: .3 }]; p.hatLift = 1; p.face = 'oh';
      }
      if (k === 'land') {
        const d = frame === 8; p.squash = d ? 1 : .4; p.bob = d ? 4.4 : 2; p.flop = d ? .9 : .3; p.face = d ? 'squeeze' : 'calm';
        p.hands = [{ f: .2, s: .85, h: -.35 }, { f: -.1, s: .85, h: -.35 }]; p.feet[0] = { f: -1, s: 1.2, h: 0, p: 0 }; p.feet[1] = { f: 1, s: 1.2, h: 0, p: 0 };
      }
      if (dir < 0) { p.hands.reverse(); p.feet.reverse(); }
    } else if (anim === 'climb') {
      // On a ladder, seen from behind.
      p.yaw = p.headYaw = PI; p.air = true; p.flop = sin(u * TAU * 2) * .5; p.roll = sin(u * TAU) * .9; p.bob = abs(cos(u * TAU)) * .8;
      for (let i = 0; i < 2; i++) {
        const q = sin(u * TAU + i * PI); p.hands[i] = { f: 0, s: .58, h: .78 + q * .32 };
        p.feet[i] = { f: 0, s: .25, h: max(0, -q) * (2.2 + M.leg * .2), p: 0 };
      }
    } else if (anim === 'throw') {
      p.feet = [{ f: -2.5 * dir, s: .2, h: 0, p: 0 }, { f: 2.5 * dir, s: .2, h: 0, p: 0 }]; p.bob = [1, 1, 0, 0, 1, 1][frame];
      addThrow(p, frame, dir);
    } else if (anim === 'fall') {
      // Facing the camera, limbs splayed, turning like a wheel.
      const j = sin(u * TAU * 4) * .09;
      p.spinning = true; p.spin = u * TAU * dir; p.air = true; p.face = 'shock'; p.hatLift = 2; p.flop = -.6; p.squash = -.2;
      p.hands = [{ f: 0, s: .92, h: .42 + j }, { f: 0, s: .92, h: .42 - j }];
      const k = M.leg * .62 + 1.5;
      p.feet = [{ f: 0, s: k, h: M.leg * .2 + j * 8, p: 0, out: 1 }, { f: 0, s: k, h: M.leg * .2 - j * 8, p: 0, out: 1 }];
      p.flap = frame % 2;
    }
    return p;
  }

  // The throw is laid over whatever the body is doing, so people can throw while they walk, run or jump.
  // 0-1 wind up, 2 over the top, 3 let go, 4-5 follow through.
  function addThrow(p, k, dir) {
    const i = dir > 0 ? 0 : 1, flat = p.tilt > 1;                             // the arm nearest the viewer
    p.hands[i] = [{ f: -.55, s: .35, h: .5 }, { f: -.85, s: .35, h: .42 }, { f: -.1, s: .3, h: .98 }, { f: 1.55, s: 0, h: .28 }, { f: 1.4, s: 0, h: -.35 }, { f: .7, s: .2, h: -.7 }][k];
    if (!flat) { p.hands[1 - i] = [{ f: .5, s: .3, h: -.2 }, { f: .8, s: .3, h: .12 }, { f: .5, s: .3, h: -.3 }, { f: -.4, s: .4, h: -.6 }, { f: -.5, s: .4, h: -.6 }, { f: -.2, s: .3, h: -.8 }][k]; p.tilt += [-.1, -.2, 0, .24, .28, .12][k]; }
    p.yaw = p.headYaw = .88 * dir; p.look = dir;
    if (p.face !== 'mad' && p.face !== 'shock') p.face = k > 1 && k < 5 ? 'happy' : 'calm';
    p.hold = k < 3 ? i : -1; p.throwing = null;
  }

  const ANIMS = {
    idle: { frames: 32, fps: 8, loop: true },
    walk: { frames: 8, fps: 12, loop: true },
    run: { frames: 8, fps: 16, loop: true },
    crouch: { frames: 16, fps: 6, loop: true },
    crawl: { frames: 8, fps: 8, loop: true },
    jump: { frames: 10, fps: 12, loop: false },   // 0-1 crouch, 2-4 rise, 5 peak, 6-7 drop, 8-9 land
    climb: { frames: 8, fps: 10, loop: true },
    throw: { frames: 6, fps: 16, loop: false },
    fall: { frames: 16, fps: 16, loop: true }
  };
  const JUMP = { crouch: [0, 1], rise: [2, 3, 4], peak: [5], drop: [6, 7], land: [8, 9] };

  // ------------------------------------------------------------------ things to throw

  function drawThing(g, c, kind, x, y) {
    const C = cloth, at = pts => pts.map(q => [x + q[0], y + q[1]]);
    if (kind === 'snowball') g.fill(ell(x, y, 3.6, 3.6), C('white'), { shine: true });
    if (kind === 'gift') {
      g.fill(poly(at([[-4, -3], [4, -3], [4, 5], [-4, 5]])), (a, b) => abs(a - x) < 1 || abs(b - y - 1) < 1 ? C('yellow') : C('teal'), { line: C('teal') });
      g.fill(any(ell(x - 2, y - 4.2, 1.7, 1.3), ell(x + 2, y - 4.2, 1.7, 1.3)), C('yellow'), { flat: true });
    }
    if (kind === 'cane') g.fill(tube(at([[-1.5, 6], [-1.5, -3], [-.6, -5], [1.6, -5.4], [3, -4], [3, -2.4]]), 1.15), (a, b) => floor((b - y + (a - x) * .7 + 99) / 2) % 2 ? C('red') : C('white'), { line: C('red') });
    if (kind === 'star') g.fill(poly(at(Array.from({ length: 10 }, (_, i) => [sin(i * PI / 5) * (i % 2 ? 2.6 : 5.6), -cos(i * PI / 5) * (i % 2 ? 2.6 : 5.6)]))), C('yellow'), { shine: true });
    if (kind === 'bone') g.fill(any(tube(at([[-3.4, 0], [3.4, 0]]), 1.1), ell(x - 4, y - 1.4, 1.6, 1.6), ell(x - 4, y + 1.4, 1.6, 1.6), ell(x + 4, y - 1.4, 1.6, 1.6), ell(x + 4, y + 1.4, 1.6, 1.6)), ramp(COLORS.skin.bone));
    if (kind === 'bauble') { g.fill(poly(at([[-1.2, -5.4], [1.2, -5.4], [1.2, -3], [-1.2, -3]])), C('yellow'), { flat: true }); g.fill(ell(x, y + .6, 3.9, 3.9), (a, b) => abs(b - y - .8) < .9 ? C('yellow') : C('violet'), { line: C('violet'), shine: true }); }
    if (kind === 'pudding') { g.fill(ell(x, y + .6, 4.4, 4), (a, b) => b < y - .4 + zig(a - x, 1.5) * 1.6 ? C('white') : C('brown'), { line: C('brown') }); g.dot(x, y - 3.6, 2, 2, C('red')[1]); }
    if (kind === 'boot') g.fill(any(tube(at([[-1.6, -4], [-1.6, 2.4]]), 2.1), tube(at([[-1.6, 2.6], [3, 2.8]]), 2)), (a, b) => b - y < -4 ? C('white') : b - y > 3.4 ? C('black') : C(c.shoesColor), { line: C(c.shoesColor) });
  }
  const CRUMBS = { snowball: ['white', 'white', 'grey'], gift: ['teal', 'yellow', 'white'], cane: ['red', 'white', 'white'], star: ['yellow', 'yellow', 'white'], bone: ['white', 'white', 'grey'], boot: ['brown', 'black', 'grey'], bauble: ['violet', 'yellow', 'violet'], pudding: ['brown', 'white', 'brown'] };
  // Crumbs fly out from where a thing burst; t runs from 0 to 1.
  function crumbs(kind, t, put) {
    const N = 9;
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU + i * i, d = (5 + i % 3 * 3.5) * sqrt(t), size = t < .35 ? 3 : t < .7 ? 2 : 1;
      put(round(cos(a) * d - size / 2), round(sin(a) * d * .8 - 3 * t + 9 * t * t - size / 2), size, COLORS.cloth[CRUMBS[kind][i % 3]]);
    }
  }

  const MOODS = ['angry', 'sneer', 'grumpy', 'sly', 'sad', 'scared'];

  // At larger sizes there are enough pixels to draw the lids, pupils and reflections
  // separately. All three share a single aperture so a glance never escapes the lid.
  function largeEye(g, X, Y, style, side, width, radius, mood, look, skin, face) {
    const dark = style === 'void', socket = style === 'socket', dot = style === 'dot';
    const single = style === 'cyclops', sleepy = style === 'sleepy', stalk = style === 'stalk';
    const wide = mood === 'shock' || mood === 'scared', narrow = mood === 'sneer' || mood === 'sly';
    const white = cloth('white')[1], rim = mix32(white, cloth('white')[2]);
    const tilt = dark ? .45 * side : 0, glintRadius = max(.72 / g.k, dark ? .63 : .42);
    const reflected = mix32(ink, skin[2]);
    const h = radius, w = width * h * (dot ? .72 : dark ? 1.04 : socket || single || stalk ? 1 : .88);
    const cut = sleepy ? .04 + side * .1 : narrow ? -.23 : mood === 'grumpy' ? -.12 : mood === 'angry' ? -.38 : mood === 'sad' && socket ? -.42 : -1.1;
    const slope = mood === 'angry' || mood === 'sneer' ? -.42 * side : mood === 'sad' ? .36 * side : 0;
    const pupil = wide ? .32 : sleepy ? .27 : stalk ? .4 : .54;
    const px = look * (1 - pupil) * .86, py = sleepy ? .33 : narrow ? .16 : .1;
    const pupilColor = sleepy ? pack(rgb('#b3262e')) : ink;
    // Allow the long diagonal of a slanted eye to extend past the circular aperture.
    const extent = dark ? 1.25 : 1;
    g.mark(ell(X, Y, w * extent, h * extent), (x, y) => {
      const u = (x - X) / w, v = (y - Y) / h;
      const r = u * u + v * v + 2 * tilt * u * v;
      const lid = cut + slope * u + .12 * u * u;
      if ((dark && r > .72) || (!dot && v < lid && !sleepy)) return 0;
      if (socket) return mood !== 'blink' && (u - px) ** 2 + (v - max(.06, lid + .28)) ** 2 < .058 ? white : ink;
      if (dot || dark) {
        const glint = (x - X + w * .26) ** 2 + (y - Y - h * (dark && cut > -.5 ? .12 : -.35)) ** 2;
        if (glint < glintRadius ** 2) return white;
        if (g.k >= 2.5 && v > .32 && (u + .09) ** 2 + (v + .18) ** 2 > .83) return reflected;
        return ink;
      }
      if (sleepy && v < lid) return skin[2];
      if (!stalk && (v < lid + .14 || v < -.1 && r > .72)) return skin[3];
      const dx = (u - px) / pupil, dy = (v - py) / (pupil * (sleepy ? 1.45 : 1.12));
      if (dx * dx + dy * dy <= 1) {
        if (!sleepy && g.k * pupil * w >= 3 && (dx + .29) ** 2 + (dy + .38) ** 2 < .11) return white;
        return pupilColor;
      }
      return r > .72 && v > 0 ? rim : white;
    }, face);
  }

  // ------------------------------------------------------------------ drawing one character

  function paint(g, c, p) {
    const M = measure(c), { R, bone } = M;
    // Switch to local geometry when tiny marks would first be enlarged.
    const detailed = g.K > 1;
    const spot = (x, y, w, h, color, mask) => {
      if (detailed) g.mark(ell(x, y, w * .56, h * .56), color, mask);
      else g.dot(x, y, w, h, color, mask);
    };
    const skin = ramp(COLORS.skin[c.skin]), hair = ramp(COLORS.hair[c.hairColor] || c.hairColor);
    const fur = c.fur === 'shaggy', flesh = fur ? hair : skin, wild = c.kin === 'alien' || fur, md = (a, n) => ((a % n) + n) % n;
    const shag = s => !fur ? s : { ...s, box: [s.box[0] - 2, s.box[1] - 2, s.box[2] + 2, s.box[3] + 2],   // tufts round the edge
      hit: (x, y) => { if (s.hit(x, y)) return true; const X = floor(x), Y = floor(y);
        return md(X, 3) === 0 && (s.hit(x, y - 1.2) || md(X + Y, 2) === 0 && s.hit(x, y - 2.2)) || md(Y, 3) === 0 && (s.hit(x - 1.3, y + .4) || s.hit(x + 1.3, y + .4)); } };
    const strand = [flesh[2], flesh[2], flesh[3], flesh[3]], tex = col => !fur ? col : (x, y) => {   // short strokes in the fur
      const v = typeof col === 'function' ? col(x, y) : col; if (v !== flesh) return v; const X = floor(x), Y = floor(y);
      if (md(X - Y * 2, 7) !== 0 || md(Y, 3) === 2) return flesh;
      return !detailed || (x - X - .5 + (y - Y - .5) * .54) ** 2 + ((y - Y - .5) * .72) ** 2 < .115 ? strand : flesh; };
    const top = cloth(c.topColor), trim = cloth(c.trimColor), legs = cloth(c.legsColor), shoe = cloth(c.shoesColor), hatC = cloth(c.hatColor);
    const gold = cloth('yellow'), dark = cloth('black'), white = cloth('white'), shade = v => [v[1], v[2], v[2], v[3]];
    const sy = sin(p.yaw), cy = cos(p.yaw), snap = p.spinning ? v => v : round;

    if (p.spinning) g.begin(g.n / 2, g.n / 2, p.spin, -M.mid);
    else g.begin(g.n / 2, g.ground, 0, 0);
    if (!p.air) g.low = g.ground - 1;                                         // nothing sinks into the floor

    const W = M.W * (1 + p.squash * .12), D = M.D * (1 + p.squash * .12);
    const tH = M.torso * (1 - p.squash * .14);
    const hipY = snap(-(p.hip == null ? M.leg : p.hip) + p.bob - p.lift), topY = hipY - round(tH);
    const P = (f, s) => f * sy + s * cy;                                   // forwards/sideways -> screen x
    const hipX = snap(p.roll * .5 + P(p.hipF, 0)), chX = snap(p.roll + p.lean * sy + P(p.hipF, 0));
    const tip = p.tilt * clamp(sy * 1.15, -1, 1), tc = cos(tip), ts = sin(tip);
    const T = (x, y) => [hipX + (x - hipX) * tc - (y - hipY) * ts, hipY + (x - hipX) * ts + (y - hipY) * tc];   // a point on the tipped torso
    const bw = hypot(W * cy, D * sy);                                       // torso half width from this angle
    const order = sy >= 0 ? [1, 0] : [0, 1], side = i => i ? 1 : -1;         // far limb first
    const behind = cy < -.2;                                                // we see the back

    // --- things on the back
    const bx = chX - sy * D * .7, by = topY + 4;
    const onBack = () => g.tilt(tip, hipX, hipY, () => {
    if (c.back === 'wings') {
      const wing = ramp('#c4ecf2'), open = lerp(.45, 1, p.flap);
      for (const i of order) {
        const s = side(i), k = (abs(cy) * .6 + .4) * open, shift = -sy * 4;
        g.fill(any(tube([[bx, by], [bx + s * 8 * k + shift, by - 7]], 1.5, 5)), wing, { depth: 2, shine: true });
        g.fill(any(tube([[bx, by + 1], [bx + s * 6 * k + shift, by + 5]], 1.2, 3.4)), wing, { depth: 1 });
      }
    }
    if (c.back === 'batwings') {
      const mem = [flesh[2], flesh[2], flesh[3], flesh[3]], open = lerp(.5, 1, p.flap), up = (1 - p.flap) * 2.5;
      for (const i of order) {
        const s = side(i), k = (abs(cy) * .7 + .3) * open, X = f => bx + s * f * k - sy * f * .22, el = [X(5.5), by - 8 + up * .4], tip = [X(13), by - 13 + up];
        const w1 = [X(15.5), by - 2], w2 = [X(10.5), by + 3.5], w3 = [X(5), by + 5];
        g.fill(poly([[bx, by - 1], el, tip, w1, [X(11.6), by - .6], w2, [X(7.4), by + 2.2], w3, [X(2.5), by + 3.4], [bx, by + 5]]), mem, { depth: 1 });
        g.fill(any(tube([[bx, by - 1], el, tip], .9, .5), tube([el, w1], .5), tube([el, w2], .5), tube([el, w3], .5)), flesh, { line: false });
      }
    }
    if (c.tail !== 'none') {
      const dx = abs(sy) > .2 ? -Math.sign(sy) : .5, b = [hipX - sy * D * .6, hipY - 1.5], L = 8 + M.leg * .35, sw = p.sway * 1.3 + p.roll * .5, lift = p.flop * 2;
      const m = [b[0] + dx * L * .55 + sw * .5, hipY + 3.5], e = [b[0] + dx * L + sw, hipY - 3.5 - lift];
      g.fill(shag(tube(curve(b, m, e, 6), 1.5, .75)), tex(flesh));
      if (c.tail === 'spade') g.fill(poly([[e[0] - 2.2, e[1] + .8], [e[0] + dx * 1.2, e[1] - 3.4], [e[0] + 2.2, e[1] + .8], [e[0], e[1] + 1.6]]), [flesh[2], flesh[2], flesh[3], flesh[3]]);
    }
    if (c.back === 'cape') {
      const cape = trim, sw = p.sway * 1.5 - sy * (p.air ? 5 : 3), len = p.air && !p.spinning ? topY + tH + 1 : hipY + M.leg * .6, fl = p.spinning ? 4 : 2;
      g.fill(poly([[bx - bw * .7, topY + 1], [bx + bw * .7, topY + 1], [bx + bw + fl + sw, len], [bx + sw * .9, len + 1], [bx - bw - fl + sw, len]]), cape, { depth: 2 });
    }
    if (c.back === 'sack') {
      const r = 6.5 + W * .2, X = bx - sy * (r * .75) + (1 - abs(sy)) * 3, Y = topY + 4 + p.flop;
      g.fill(any(ell(X, Y, r, r + .5), tube([[X + sy * 2, Y - r], [X + sy * 4, Y - r - 2]], 1.4, 2)), cloth('brown'), { depth: 2, shine: true });
    }
    });
    if (!behind) onBack();

    // --- legs
    const legR = fur ? 2.9 : bone && (c.legs === 'none') ? 1.05 : c.legs === 'none' || c.legs === 'tights' ? 1.6 : c.legs === 'padded' ? 2.6 : 2.1;
    const legRamp = (i, shp) => (x, y) => {
      const u = shp.u(x, y);
      if (c.legs === 'none') return flesh;
      if (c.legs === 'tights') return floor(u * (M.leg + 1) / 1.7) % 2 ? white : legs;
      if (c.legs === 'padded') return u > .38 && u < .38 + 1.4 / M.leg ? shade(legs) : legs;
      if (c.legs === 'shorts') return u < .48 ? legs : flesh;
      if (c.legs === 'ragged') return u < (i ? .5 : .8) + zig(x, 1) * .14 ? legs : flesh;
      return legs;
    };
    const leg = i => {
      const s = side(i), F = p.feet[i], hs = s * W * .46;
      const near = 1 - .82 * abs(sy) ** 2, hx = hipX + P(0, hs * near), fx = (p.spinning || F.kf != null ? hipX : 0) + P(F.f, (hs + s * F.s) * near);
      const fy = -(F.h + p.lift) - 1.9 - (F.p > 0 && !F.out ? sin(F.p) * 3 : 0), hy = hipY - 1;
      const bend = sqrt(max(0, (M.leg + .5) ** 2 - (fx - hx) ** 2 - (fy - hy) ** 2)) * .5;
      let kx = (hx + fx) / 2 + P(bend * .9, s * bend * .5), ky = (hy + fy) / 2;
      if (F.kf != null) { kx = hipX + P(F.kf, hs * near); ky = -F.kh - p.lift - legR; }
      const pad = c.legs === 'padded', cuff = .28, shp = shag(pad ? tube([[hx, hy], [kx, ky], [lerp(fx, kx, cuff), lerp(fy, ky, cuff) - .6]], legR, legR) : tube([[hx, hy], [kx, ky], [fx, fy]], legR, legR * .92));
      const trouser = () => g.fill(shp, tex(legRamp(i, shp)), { line: c.legs === 'none' ? flesh : legs });
      if (!pad) trouser();                                                    // snow trousers go over the boot, the rest inside it
      if (bone && c.legs === 'none') g.fill(ell(kx, ky, 1.6, 1.6), flesh);
      // foot
      let tx, ty;
      if (F.out) { tx = s * 1.6; ty = 1.6; }
      else { const d = P(3.6, s * 1.4) + (F.rest ? s * .9 : 0), q = F.p * Math.sign(d || 1); tx = d * cos(q); ty = d * sin(q); }
      const far = i === order[0] && abs(sy) > .5;
      const none = c.shoes === 'none', r = none ? 1.3 : 1.9, fr = none ? flesh : far ? [shoe[2], shoe[2], shoe[3], ink] : shoe, oy = none ? .5 : 0;
      if (c.shoes === 'boots') {
        const sx = lerp(fx, kx, .42), sY = lerp(fy, ky, .42);
        g.fill(any(tube([[sx, sY], [fx, fy]], pad ? 1.9 : legR + .28), tube([[fx, fy], [fx + tx, fy + ty]], 2.1)), fr);
        if (!far) spot(fx + tx * .88, fy + ty - .65, 2, 1, mix32(shoe[0], shoe[1]));
      } else if (c.shoes === 'curly') {
        const nx = fx + tx * 1.35, ny = fy + ty * 1.35;
        g.fill(any(tube([[fx, fy], [nx, ny]], 1.9, 1.5), tube([[nx, ny], [nx + tx * .5, ny - 1.6], [nx + tx * .3, ny - 3]], 1, .7)), shoe);
        spot(nx + tx * .3, ny - 3.4, 2, 2, gold[1]);
      } else g.fill(tube([[fx, fy + oy], [fx + tx, fy + oy + ty]], r, r), fr);
      if (pad) trouser();
    };
    for (const i of order) leg(i);

    // --- arms
    const shY = topY + 2.4, armR = fur ? 2.5 : bone && c.top === 'none' ? .95 : c.top === 'none' || c.top === 'dress' ? 1.4 : c.top === 'puffer' ? 2.2 : 1.8;
    const four = c.arms === 'four', lowY = min(4.6, tH * .42);
    const arms = i => { if (four) arm(i, true); arm(i); };
    const arm = (i, under) => {
      const o = p.hands[1 - i], H = !under ? p.hands[i] : o.gf != null ? { ...p.hands[i], gf: p.hands[i].gf * .55 } : { ...o, f: o.f * .7, h: o.h * .45 - .2, s: (o.s || 0) + .4 };
      const s = side(i), ss = s * (W * (under ? .9 : fur ? .95 : .8)), L = M.arm * (under ? .84 : 1) * (fur ? 1.3 : 1);
      const [ax, ay] = T(chX + P(0, ss), shY + (under ? lowY : 0)), low = H.gf != null;
      const hx = low ? ax + P(H.gf, s * H.s) : ax + P(H.f * L, H.s * L * s), hy = low ? -H.gh - 1.9 : ay - H.h * L;
      const d = low ? hypot(hx - ax, hy - ay) / L : hypot(H.f, H.s, H.h);
      const bend = max(0, 1 - d) * L * .9;
      const ex = (ax + hx) / 2 + P(-bend * .8, s * bend * .5), ey = (ay + hy) / 2 + bend * .2;
      // what the hand holds goes behind the fingers
      if (under) { /* the lower hands hold nothing */ } else if (p.hold === i) drawThing(g, c, p.holding || c.throws, hx + sin(p.yaw) * 1.5, hy - 4);
      else if (i === 1 && c.hand !== 'none') item(hx, hy, H);
      const shp = shag(tube([[ax, ay], [ex, ey], [hx, hy]], armR, armR * .95));
      const f = (x, y) => {
        const u = shp.u(x, y);
        if (c.top === 'none') return flesh;
        if (c.top === 'tee') return u < .42 ? top : flesh;
        if (c.top === 'stripes') return floor(u * L / 2) % 2 ? trim : top;
        if (c.top === 'puffer') return (u * L + 1.2) % 3 < 1 ? shade(top) : top;
        if (c.top === 'knit') return u > .8 || abs(u - .42) < .6 / L + .03 && floor(x + y) % 2 ? trim : top;
        if (c.top === 'dress') return u < .25 ? top : flesh;
        if (c.top === 'ragged') return u < (i ? .78 : .5) + zig(y, 1) * .1 ? top : flesh;
        return u > .76 && u < .95 ? trim : top;
      };
      g.fill(shp, tex(f), { line: c.top === 'none' ? flesh : top });
      if (bone && c.top === 'none') g.fill(ell(ex, ey, 1.4, 1.4), flesh);
      const mitt = c.hands === 'mittens', hr = fur ? 2.9 : mitt ? 2.4 : bone ? 1.6 : 2;
      g.fill(ell(hx, hy, hr, hr), mitt ? cloth(c.handsColor) : c.top === 'coat' ? dark : flesh);
    };
    const item = (x, y, H) => {
      const up = H.reaching || H.h > -.3, d = P(1, .5) >= 0 ? 1 : -1;
      if (c.hand === 'wand') {
        const X = x + d * (up ? 2 : 4), Y = y - (up ? 7 : 5);
        g.fill(tube([[x, y], [X, Y]], .7), white);
        g.stamp(X, Y - 1, ['..a..', 'aaaaa', '.aba.', '.a.a.'], { a: gold[1], b: gold[0] });
        sparks.push([X, Y]);
      }
      if (c.hand === 'cane') {
        const t = tube([[x, y + 5], [x, y - 6], [x + d, y - 8], [x + d * 3, y - 8], [x + d * 4, y - 6]], 1);
        g.fill(t, (a, b) => floor((b + a * .7 + 99) / 2) % 2 ? cloth('red') : white, { line: dark });
      }
      if (c.hand === 'gift') {
        const X = x + d * 2, Y = y - 1;
        g.fill(poly([[X - 4, Y - 4], [X + 4, Y - 4], [X + 4, Y + 4], [X - 4, Y + 4]]), (a, b) => abs(a - X) < 1 || abs(b - Y) < 1 ? gold : cloth('teal'), { line: cloth('teal') });
        g.stamp(X, Y - 5, ['aa.aa', '.aaa.'], { a: gold[1] });
      }
    };
    const sparks = [];

    // --- where the head is: a little globe whose features slide round it as it turns
    const neck = round(R) - (bone && c.top === 'none' ? 0 : 2) - (fur ? 3 : 0), up = tip * .75;
    const [nx, nY] = T(chX + sy * (D * .12 + p.nod * .8), topY);
    const hx = snap(nx + sin(up) * neck), hy = snap(nY) - (p.spinning ? neck : round(neck * cos(up))) + round(p.nod * .6);
    const a = p.headYaw, sa = sin(a), away = cos(a) < -.2, HR = R, rx = R, ry = R * .96;
    const on = (ang, k = .9) => hx + sin(ang + a) * HR * k, vis = ang => cos(ang + a) > .08;
    const dome = (c.brain || 0) > .25;                                      // a big brain: a wide crown and a narrow chin
    const skull = dome ? any(ell(hx, hy - R * .06, rx, ry * .94), ell(hx + sa * R * .18, hy + R * .38, rx * (.78 - c.brain * .14), ry * .62)) : ell(hx, hy, rx, ry), big = ell(hx, hy - .2, rx + .9, ry + .9);
    const covered = !['none', 'crown', 'halo'].includes(c.hat), hs = covered && ['spiky', 'curly', 'bun'].includes(c.hair) ? 'short' : c.hair;
    const back = hx - sa * R * .5;
    if (hs === 'long') {
      const X = hx - sa * R * .45, sw = p.sway * .8;
      g.fill(tube([[X, hy], [X - sa * 1.5 - sw - ts * (R + 3), hy + (R + 4) * (1 - .6 * abs(ts)) - p.flop]], R * .98, R * .72), hair, { depth: 2 });
    }

    const frontal = abs(sy) < .2;
    if (!frontal) arms(order[0]);

    // --- torso
    g.tilt(tip, hipX, hipY, () => {
    const fr = chX + sy * bw * .62;                                          // where the chest points
    if (c.top === 'none' && bone) {
      const X = t => lerp(chX, hipX, t);
      g.fill(tube([[X(0), topY - 2], [X(1), hipY]], 1), flesh);
      const n = max(3, round(tH / 3) - 1);
      for (let k = 0; k < n; k++) {
        const y = topY + 2.5 + k * 3, hw = bw * (k === 0 ? .8 : .86 - k * .1), x = X(k / n) + sy;
        g.fill(tube([[x - hw, y], [x + hw, y]], .95), flesh);
      }
      g.fill(any(tube([[hipX - bw * .62, hipY - 1], [hipX + bw * .62, hipY - 1]], 1.3), ell(hipX, hipY, bw * .4, 1.6)), flesh);
    } else {
      const style = c.top, flare = { coat: .16, tunic: .34, dress: .75, puffer: .1 }[style] || 0;
      const hem = { coat: 2.5, puffer: .6, tunic: 2.4, dress: M.leg * .5, ragged: 1 }[style] || .4;
      const bot = hipY + hem, full = bot - topY, sway = style === 'dress' ? p.sway * 1.2 : p.sway * .4;
      const cxAt = y => { const t = clamp((y - topY) / tH, 0, 1); return lerp(chX, hipX, t * t) + max(0, y - hipY + 3) / 6 * sway; };
      const hwAt = y => {
        const t = (y - topY) / tH, e = clamp(t / .3, 0, 1), low = clamp((bot - y) / 2, 0, 1);
        let w = bw * lerp(.84, 1, clamp(t * 1.5, 0, 1)) * sqrt(1 - (1 - e) ** 2 * .75);
        if (style === 'dress') w = bw * lerp(1, .88, clamp(t * 1.6, 0, 1)) * sqrt(1 - (1 - e) ** 2 * .75);
        w *= 1 + c.wide * .12 * sin(clamp(t, 0, 1) * PI);
        w *= 1 + flare * clamp((y - hipY + 4) / (hem + 4), 0, 1) * (p.flop < -.5 ? 1.3 : 1);
        if (style === 'puffer') w += .8 - ((y - topY) % 3 < 1 ? .5 : 0);
        return flare ? w : w * (1 - (1 - low) ** 2 * .3);
      };
      const jag = { tunic: 2.4, dress: 1.2, ragged: 2 }[style] || 0, js = { tunic: 2, dress: 1.5, ragged: 1.3 }[style] || 1;
      const body = {
        box: [min(chX, hipX) - bw * 2, topY, max(chX, hipX) + bw * 2, bot + 1],
        hit: (x, y) => y >= topY && y <= bot - jag * zig(x - cxAt(y), js) && abs(x - cxAt(y)) <= hwAt(y)
      };
      const beltY = hipY - (style === 'dress' ? 2.5 : 1.1), q = (x, y) => x - cxAt(y) - sy * hwAt(y) * .62;
      const f = (x, y) => {
        if (style === 'none') return y > hipY - 2 && !wild ? (c.legs === 'none' ? white : legs) : y > hipY - .6 && c.legs !== 'none' ? legs : flesh;
        if (c.legs !== 'none' && !flare && y > hipY - .6) return legs;
        if (style === 'coat') {
          if (y > bot - 2.3) return trim;
          if (abs(y - beltY) < 1.55) return dark;
          return !behind && abs(q(x, y)) < 1 ? trim : top;
        }
        if (style === 'tunic') return abs(y - beltY) < 1 ? dark : y < topY + 1.2 + 2 * zig(x - cxAt(y), 2) ? trim : top;
        if (style === 'dress') return abs(y - beltY) < 1 ? trim : top;
        if (style === 'puffer') return !behind && abs(q(x, y)) < .6 ? trim : (y - topY) % 3 < 1 ? shade(top) : top;
        if (style === 'knit') {
          const a = ((floor(x - cxAt(y)) % 4) + 4) % 4, b = floor(y - topY);
          return y > hipY - 1.4 || abs(a - 2) + abs(b - 4) < 2 ? trim : top;
        }
        if (style === 'stripes') return floor((y - topY) / 2) % 2 ? trim : top;
        if (style === 'ragged') {
          const a = q(x, y), b = y - topY;
          if (abs(a + 2.5) < 1.1 && abs(b - 5) < 1.1) return flesh;
          if (abs(a - 2) < 1.6 && abs(b - tH * .72) < 1.6) return trim;
        }
        return top;
      };
      g.fill(style === 'none' ? shag(body) : body, tex(f), { line: style === 'none' ? flesh : top, depth: W > 5 && style !== 'coat' ? 2 : 1, shine: W > 5 && !fur });
      if (!behind && (style === 'coat' || style === 'tunic')) {
        const X = cxAt(beltY) + sy * hwAt(beltY) * .62;
        g.dot(X, beltY, style === 'coat' ? 4 : 2, style === 'coat' ? 4 : 2, gold[1]);
        if (style === 'coat') { g.dot(X, beltY, 2, 2, dark[1]); g.dot(X - 1.5, beltY - 1.5, 2, 1, gold[0]); }
      }
      if (style === 'none') spot(fr, hipY - 4, 1, 1, flesh[2]);
    }

    });

    // The outstretched shuffle arm stays in front of the chin throughout its arc.
    const raised = i => (p.hands[i].reaching || p.hands[i].h > .1 || p.hold === i) && !p.spinning;
    if (behind) onBack();
    if (frontal) { arms(0); arms(1); } else if (!raised(order[1])) arms(order[1]);

    // --- head
    if (hs === 'bob') g.fill(any(ell(back + sa, hy + 1.5, R + 1.6, R + .6)), hair, { depth: 2 });
    const braid = i => {
      const s = side(i), X = on(s * 1.75, 1), o = X - hx >= 0 ? 1 : -1, sw = p.sway * .7, len = R * .5 + 5.5;
      for (let k = 0; k < 4; k++) { const t = k / 3; g.fill(ell(X + o * (1.6 + t * 1.2) - sw * t - ts * len * t, hy + R * .45 + (len * t - max(0, -p.flop) * 2.5 * t) * (1 - .6 * abs(ts)), 2.1 - t * .4, 2), k === 3 ? cloth(c.trimColor === c.topColor ? c.hatColor : c.trimColor) : hair, { shine: k < 3 }); }
    };
    if (hs === 'braids') for (const i of [0, 1]) if (cos(side(i) * 1.75 + a) <= .02) braid(i);
    if (hs === 'bun') g.fill(ell(hx - sa * R * .55, hy - R - 1.6 - p.flop * .5, 3, 2.8), hair, { shine: true });
    if (hs === 'curly') g.fill(any(...[-1.05, -.62, -.2, .2, .62, 1.05, 1.45, -1.45].map(t => ell(hx - sa * 1.5 + sin(t * 1.25) * (R + .4), hy - cos(t * 1.25) * (R + .4), 3, 3))), hair, { depth: 1 });

    const ear = i => {
      const s = side(i), X = on(s * PI / 2, 1), z = cos(s * PI / 2 + a), Y = hy + 1, o = X - hx >= 0 ? 1 : -1;
      if (c.ears === 'pointed') {
        const k = max(.5, abs(X - hx) / R);
        g.fill(poly([[X - o * 1.5, Y - 2.4], [X + o * 6.5 * k, Y - 4.4], [X + o * .5, Y + 2.4], [X - o * 1.5, Y + 2]]), flesh);
      } else g.fill(ell(X, Y, 1.8, 2.1), flesh);
      return z;
    };
    const front = i => cos(side(i) * PI / 2 + a) > .02;
    const ears = c.ears !== 'none' && !bone && (c.ears === 'pointed' || !['long', 'bob', 'curly'].includes(hs));
    if (ears) for (const i of [0, 1]) if (!front(i)) ear(i);

    // the expression someone always wears; being startled, furious or caught in the act of blinking goes before it
    const feel = ['shock', 'mad', 'oh'].includes(p.face) ? '' : MOODS.includes(p.face) ? p.face : c.mood === 'calm' ? '' : c.mood;
    const shock = p.face === 'shock', openJaw = bone && (shock || p.face === 'oh');
    if (bone) {
      const jx = hx + sa * R * .34, jy = hy + R * .82 + (shock ? 3 : openJaw ? 1.5 : 0), jw = round(R * .56);
      g.fill(poly([[jx - jw, jy - 2.6], [jx + jw, jy - 2.6], [jx + jw, jy + 1.4], [jx + jw - 1, jy + 2], [jx - jw + 1, jy + 2], [jx - jw, jy + 1.4]]), skin, { flat: true });
    }
    g.fill(shag(skull), tex(flesh), { depth: bone ? 2 : 1, shine: !covered && hs === 'bald' && !fur });
    if (fur && !away) g.fill(where(ell(hx + sa * R * .32, hy + R * .3, R * .86 * (1 - abs(sa) * .2), R * .7), (x, y) => skull.hit(x, y) && y > hy - R * .32 + zig(x - hx, 1.5) * 1.8), skin, { depth: 1 });   // under a ragged fringe
    const face = g.m.slice();                                                // keeps marks on the head

    if (hs !== 'bald') {
      const ox = hx + sa * R * .62, oy = hy + R * .5;
      const bangs = { short: -.5, spiky: -.9, curly: .4, bob: .2, long: 0, bun: -.2, braids: -.1 }[hs];
      const open = ell(ox, oy + bangs, R * (1.02 - abs(sa) * .1), R * (1.06 - (hs === 'bob' ? -.02 : 0)));
      const low = { bob: hy + R * .8, long: hy + R * .9 }[hs] || hy + R * (away ? .62 : .3);
      let shp = where(big, (x, y) => (away || !open.hit(x, y)) && y < low);
      if (hs === 'spiky') {
        const sp = [-.86, -.44, 0, .44, .86].map((t, k) => {
          const X = hx + t * R * .85 - sa, Y = hy - sqrt(max(0, 1 - t * t * .6)) * R * .8, L = (k % 2 ? 3.6 : 5) + (p.flop < -.5 ? 1.5 : 0);
          return poly([[X - 2.2, Y + 1.5], [X + t * 3 - sa * 1.5, Y - L], [X + 2.2, Y + 1.5]]);
        });
        shp = any(shp, ...sp);
      }
      g.fill(shp, hair, { depth: 1, shine: true });
    }
    if (ears) for (const i of [0, 1]) if (front(i) && cos(side(i) * PI / 2 + a) < .98) ear(i);

    if (hs === 'braids') for (const i of [0, 1]) if (cos(side(i) * 1.75 + a) > .02) braid(i);

    // face
    const eyeA = .46, ey = hy - (fur ? 1 : 0), ny = ey + (c.nose === 'small' ? 2.4 : 3), my = hy + R * (fur ? .5 : c.nose === 'small' && c.beard === 'none' ? .56 : .68);
    const mad = p.face === 'mad', shut = p.face === 'blink' || p.face === 'squeeze', cyR = max(2.6, R * .36);
    const arc = (x, y, w, bend, slope, thickness, color, mask) => {
      const path = curve([x - w, y - slope], [x, y + 2 * bend], [x + w, y + slope], 6);
      g.mark(tube(path, thickness), color, mask);
    };
    const largeEyes = () => {
      const single = c.eyes === 'cyclops', dark = c.eyes === 'void';
      const mood = mad ? 'angry' : shock ? 'shock' : feel, wide = shock || feel === 'scared';
      const gaze = clamp(p.look, -1, 1);
      const draw = s => {
        const ang = s * eyeA;
        if (!vis(ang)) return;
        const near = !s || s * (sa >= 0 ? 1 : -1) < 0, third = !s && !single;
        let style = c.eyes, r = 2.36;
        if (single) r = cyR + (shock ? 1 : wide ? .5 : 0);
        else if (dark) r = clamp(R * .29, 1.7, 3.3);
        else if (bone) { style = 'socket'; r = wide ? 2.65 : 2.2; }
        else if (third || (!wide && !['sneer', 'sly'].includes(feel) && ['dot', 'three'].includes(c.eyes))) {
          style = 'dot'; r = p.face === 'oh' ? 1.92 : 1.58;
        } else if (wide || c.eyes !== 'sleepy') { style = 'round'; r = shock ? 3.1 : 2.36; }
        const width = .52 + .48 * min(1, cos(ang + a) / .88);
        const X = on(ang, single ? .88 : .9) + s * (dark || bone || shock ? .5 * cos(a) : 0);
        const Y = ey + .5 - (third ? R * .45 : shock && !single && !bone ? 1.32 : 0);
        if (shut && !bone) {
          const w = r * width * .77;
          if (p.face === 'squeeze' && s)
            g.mark(tube([[X + s * w, Y - .98], [X - s * w * .65, Y], [X + s * w, Y + .98]], .43), ink, face);
          else arc(X, Y + .18, w, .48, 0, .44, ink, face);
          return;
        }
        const expression = shut ? 'blink' : feel === 'sly' && !near ? '' : mood;
        largeEye(g, X, Y, style, s, width, r, expression, gaze, skin, face);
      };
      if (single || c.eyes === 'three' && !shock) draw(0);
      if (!single) { draw(-1); draw(1); }
    };
    const largeBrows = () => {
      const mood = mad ? 'angry' : feel, plain = !mood || mood === 'happy', single = c.eyes === 'cyclops';
      if (bone || shock || plain && (single || covered || hs === 'bald' && c.beard === 'none')) return;
      const mask = fur || covered || mood === 'scared' || mood === 'sly' ? null : face;
      for (const s of single ? [0] : [-1, 1]) {
        if (!vis(s * eyeA)) continue;
        const near = s * (sa >= 0 ? 1 : -1) < 0;
        const [lift, bend, slope] = ({
          angry: [2.25, .08, -1], sneer: [near ? 1.88 : 2.84, -.28, -.66], grumpy: [2.16, -.12, 0],
          sly: near ? [1.93, -.1, 0] : [3.56, -.7, 0], sad: [2.86, -.2, .8], scared: [3.57, -.46, .63]
        })[mood] || [p.face === 'oh' || p.face === 'happy' ? 3.2 : 2.48, -.4, 0];
        const y = ey - lift - (c.eyes === 'three' ? .15 : 0) - (single ? cyR - 1.5 : c.eyes === 'void' ? R * .12 : 0);
        const w = single ? cyR : 1.77 * (.55 + .45 * cos(s * eyeA + a));
        arc(on(s * eyeA, single ? .88 : .9), y, w, single ? bend - slope : bend, s * slope,
          plain ? .39 : mood === 'grumpy' ? .72 : .54, plain ? hair[2] : ink, mask);
      }
    };
    const nose = () => {
      if (bone || away || c.nose === 'none') return;
      if (c.nose === 'slits') {
        for (const s of [-1, 1]) {
          const x = hx + sa * R * .9 + s;
          if (detailed) g.mark(ell(x, ny + .5, .43, .73), skin[3], face);
          else g.dot(x, ny + .5, 1, 1, skin[3], face);
        }
        return;
      }
      const col = c.nose === 'red' ? ramp(c.skin === 'peach' || c.skin === 'porcelain' ? '#ee6f5c' : '#d24b45') : ramp(COLORS.skin[c.skin]);
      const r = c.nose === 'small' ? 1.25 : 1.95, cx = hx + sa * R * (c.nose === 'small' ? .98 : 1.02);
      const X = detailed ? cx : snap(cx), Y = detailed ? ny : snap(ny), n = ell(X, Y, r, r * .95);
      g.fill(n, c.nose === 'small' ? [col[1], col[2], col[2], col[2]] : col, { line: c.nose === 'small' ? false : undefined, shine: false });
      if (c.nose !== 'small') spot(X - .5, Y - .5, 1, 1, col[0]);
    };
    const eyes = () => {
      if (detailed) return largeEyes();
      if (c.eyes === 'three' && vis(0) && !shock) { const X = on(0, .9), Y = ey - R * .45; if (shut) g.dot(X, Y + 1, 2, 1, ink, face); else { g.dot(X, Y + .5, 2, 3, ink, face); g.dot(X - .5, Y - .5, 1, 1, white[1], face); } }
      if (c.eyes === 'cyclops') {                                            // one big eye in the middle
        if (!vis(0)) return; const X = on(0, .88), Y = ey + .5, k = shock ? cyR + 1 : feel === 'scared' ? cyR + .5 : cyR;
        if (shut) { g.dot(X, Y + .5, round(cyR * 2), 1, ink, face); return; }
        const ball = ell(X, Y, k * (1 - abs(sa) * .3), k);
        g.fill(ball, [white[0], white[1], white[1], cloth('grey')[1]], { line: false });
        const pr = k > 3.4 ? 3 : 2; g.dot(X + round(p.look) + sa * k * .45, Y + .5, pr, pr, ink, face); g.dot(X + sa * k * .45 - .5, Y - .5, 1, 1, white[1], face);
        const cut = { angry: -.2, sneer: 0, sly: .05, grumpy: -.25, sad: -.35 }[feel];
        if (cut != null) g.fill(where(ell(X, Y, k * (1 - abs(sa) * .3) + .6, k + .6), (x, y) => y < Y + k * cut + (feel === 'sad' ? -(x - X) * .0 : 0)), flesh, { line: false });
        return;
      }
      for (const i of [0, 1]) {
        const s = side(i), ang = s * eyeA;
        if (!vis(ang)) continue;
        const X = on(ang), lk = round(p.look), w = white[1], e = ink, L = skin[3];
        if (c.eyes === 'void') {                                             // big, black and slanted
          const sz = R >= 9 ? 2 : R >= 6.8 ? 1 : 0, rows0 = [['.ee', 'eee', 'ee.'], ['..eee', '.eeee', 'eeeee', 'eeee.', '.ee..'], ['...eee', '.eeeee', 'eeeeee', 'eeeeee', 'eeeee.', '.eee..']][sz];
          const turn = v => s > 0 ? v : v.map(q => [...q].reverse().join(''));
          if (shut) { g.stamp(X, ey + sz, [turn(['.' + 'e'.repeat(rows0[0].length - 1)])[0]], { e }, face); continue; }
          const drop = { angry: sz + 1, sneer: 1 + (sz > 1), grumpy: sz + 1, sly: 1 + (sz > 1), sad: 1 }[feel] || 0, rows = turn(rows0).slice(min(drop, rows0.length - 2));
          g.stamp(X + s * .5, ey + .5 + sz * .5 + drop / 2, rows, { e }, face);
          if (!drop || sz) g.dot(X + s * .5 - s * (sz * .5 + .5), ey - .5 + drop * .8, 1, 1, w, face);
          continue;
        }
        if (bone && feel && feel !== 'happy') {
          const turn = v => s > 0 ? v : v.map(q => [...q].reverse().join('')), near = i === (sa >= 0 ? 0 : 1), low = ['.eee.'], full = ['eeeee', 'eeeee', ...low];
          const angry = turn(['....e', '..eee', ...full]), flat = ['.....', '.....', ...full], wide = ['.eee.', 'eeeee', ...full];
          g.stamp(X + s * .7, ey + .5, { angry, sneer: near ? flat : angry, grumpy: flat, sly: near ? flat : wide, sad: turn(['e....', 'eee..', ...full]), scared: wide }[feel], { e }, face);
          if (p.face !== 'blink' && p.face !== 'squeeze') g.dot(X + lk + s * .7, ey + (feel === 'scared' || feel === 'sly' && !near ? .5 : 1.5), 1, 1, w, face);
          continue;
        }
        if (bone) {
          const big = shock ? ['.eee.', 'eeeee', 'eeeee', 'eeeee', '.eee.'] : ['.ee.', 'eeee', 'eeee', '.ee.'];
          g.stamp(X + (shock ? s * .7 : 0), ey + .5, big, { e }, shock ? null : face);
          if (p.face !== 'blink' && p.face !== 'squeeze') g.dot(X + lk + (shock ? s * .7 : 0), ey + .5, 1, 1, w, face);
          continue;
        }
        if (shock && p.spinning) {
          const x = X + s * .7 * abs(cos(a)), y = ey - 1;
          const inner = ell(x, y, 2.22, 2.62);
          g.mark(ell(x, y, 3.08, 3.54), (u, v) => inner.hit(u, v) ? w : skin[2]);
          g.dot(x, y + .5, 2, 2, ink);
          continue;
        }
        if (shock) {
          g.stamp(X + s * .7 * abs(cos(a)), ey - 1, R > 6 ? ['.LLLL.', 'LwwwwL', 'LwwwwL', 'LwppwL', 'LwppwL', 'LwwwwL', '.LLLL.'] : ['.LLL.', 'LwwwL', 'LwwwL', 'LwpwL', 'LwwwL', '.LLL.'], { L: skin[2], w, p: ink });
          continue;
        }
        if (p.face === 'blink') { g.dot(X, ey + 1, c.eyes === 'dot' ? 2 : 4, 1, e, face); continue; }
        if (feel === 'scared' && p.face !== 'squeeze') { g.stamp(X, ey, ['.LL.', 'LwwL', 'wwww', 'wwww', '.ww.'], { w, L: w }, face); g.dot(X + lk, ey + .5, 1, 2, e, face); continue; }
        if ((feel === 'sneer' || feel === 'sly') && c.eyes !== 'sleepy' && p.face !== 'squeeze') {   // narrowed, with a lid above and one below
          g.stamp(X, ey + .5, ['LLLL', 'wwww', 'wwww', 'LLLL'], { w, L: skin[2] }, face); g.dot(X + (lk || s * .01), ey + .5, 2, 2, e, face); continue;
        }
        if (p.face === 'squeeze') { g.stamp(X, ey + .5, s * cos(a) < 0 ? ['e..', '.ee', 'e..'] : ['..e', 'ee.', '..e'], { e }, face); continue; }
        if (c.eyes === 'dot' || c.eyes === 'three') { g.dot(X, ey + .5, 2, 3, e, face); g.dot(X - .5, ey - .5, 1, 1, white[1], face); if (p.face === 'oh') g.dot(X, ey - 1.5, 2, 1, e, face); continue; }
        const rows = c.eyes === 'round' || mad ? ['.LL.', 'wwww', 'wwww', 'wwww', '.ww.'] : i ? ['LLLL', 'LLLL', 'wwww', '.ww.'] : ['.LL.', 'LLLL', 'wwww', 'wwww', '.ww.'];
        g.stamp(X, ey + .5, rows, { w, L: c.eyes === 'round' || mad ? L : skin[2] }, face);
        if (c.eyes === 'round') g.dot(X + lk, ey + .5 + (lk ? 0 : .5), 2, 2, e, face);
        else g.dot(X + lk, ey + (i ? 1.5 : 1), 1, i ? 1 : 2, pack(rgb('#b3262e')), face);
      }
    };
    const brows = () => {
      if (detailed) return largeBrows();
      if (c.eyes === 'cyclops') {
        if (!feel || feel === 'happy' || !vis(0)) return;
        const rows = { angry: ['e......e', '.ee..ee.', '...ee...'], sad: ['...ee...', '.ee..ee.', 'e......e'], grumpy: ['eeeeeeee'], sneer: sa >= 0 ? ['eeee....', '....eeee'] : ['....eeee', 'eeee....'], sly: ['.eeeeee.'], scared: ['..eeee..', '.e....e.'] }[feel];
        g.stamp(on(0, .88), ey + .5 - cyR - (feel === 'scared' ? 3 : 1.6), rows, { e: ink }, null); return;
      }
      if (feel && feel !== 'happy') {
        const kin = bone ? skin[1] : ink, hard = [['...e', '.eee', 'eee.'], ['e...', 'eee.', '.eee']], slant = [['..ee', 'eee.'], ['ee..', '.eee']], near = sa >= 0 ? 0 : 1;
        for (const i of [0, 1]) {
          const s = side(i), X = on(s * eyeA), out = s > 0 ? 0 : 1; if (!vis(s * eyeA)) continue;
          if (bone) continue;                                                // a skull has no eyebrows: its sockets change shape instead
          const at = { angry: [hard[out], -2.2], sneer: i === near ? [slant[out], -1.6] : [slant[out], -2.6], grumpy: [['eeee', 'eeee'], -2], sly: i === near ? [['eeee'], -2] : [['.ee.', 'e..e'], -4], sad: [slant[1 - out], -3], scared: [slant[1 - out], -3.8] }[feel];
          g.stamp(X, ey + at[1] - (c.eyes === 'void' ? (R >= 9 ? 2 : R >= 6.8 ? 1.2 : .4) : 0), at[0], { e: kin }, covered || feel === 'scared' || feel === 'sly' ? null : face);
        }
        return;
      }
      if (mad) {
        for (const i of [0, 1]) { const s = side(i); if (vis(s * eyeA)) g.stamp(on(s * eyeA), ey - 2, s > 0 ? ['..ee', 'eee.'] : ['ee..', '.eee'], { e: bone ? skin[1] : ink }, face); }
        return;
      }
      if (bone || (hs === 'bald' && c.beard === 'none')) return;
      for (const i of [0, 1]) { const ang = side(i) * eyeA; if (vis(ang) && !shock && !covered) g.dot(on(ang), ey - 2.5 - (p.face === 'oh' || p.face === 'happy' ? 1 : 0), 3, 1, hair[2], face); }
    };
    if (!bone && !wild && c.skin !== 'zombie') for (const s of [-1, 1]) if (vis(s * .9)) {
      const blush = pack(mix(rgb(COLORS.skin[c.skin]), [247, 68, 87], .49));
      if (detailed) g.mark(ell(on(s * .77), ny + .04, 1.36, .77), blush, face);
      else g.dot(on(s * .77), ny - .3, 2, 2, blush, face);
    }

    const bxF = hx + sa * R * .6;
    if (!away && (c.beard === 'short' || c.beard === 'long')) {
      const jaw = where(ell(hx, hy + .4, rx + .8, ry + 1), (x, y) => y > my + .35 - ((x - bxF) / R) ** 2 * 3.8 && (x - bxF) * sa > -R * (1.05 - abs(sa) * .2) * abs(sa) - (1 - abs(sa)) * 99);
      const drop = c.beard === 'long' ? [tube([[hx + sa * R * .5, hy + R * .99], [hx + sa * (R * .5 + .6) + p.sway * .7, hy + R * 1.18 + .7 - p.flop * .8]], R * .62, R * .44)] : [];
      // Overlapping tufts give a long beard a scalloped silhouette.
      if (drop.length) for (const side of [-1, 1])
        drop.push(ell(hx + sa * R * .45 + side * R * .48, hy + R * .98, R * .3, R * .36));
      g.fill(any(jaw, ...drop), hair, { depth: 2, shine: hair !== white });
    }
    // mouth
    const mx = hx + sa * R * .72;
    // Teeth are rooted on the same curve as the lip. The short side of a
    // three-quarter smile recedes with the cheek as the head turns.
    const largeMouth = () => {
      const turn = sa >= 0 ? 1 : -1, width = 1 - .32 * abs(sa);
      const happy = feel === 'happy' || !feel && p.face === 'happy';
      const frown = feel === 'grumpy' || feel === 'sad', snarl = feel === 'sneer';
      const grit = mad || feel === 'angry' || snarl;
      const red = pack(rgb('#cd435a')), enamel = white[1], shadow = mix32(white[2], enamel);
      if (bone) {
        const X = hx + sa * R * .45, Y = hy + R * .74, w = R * .44 * width;
        const nx = hx + sa * R * .9, ny = hy + R * .37;
        for (const s of [-1, 1])
          g.mark(tube([[nx + s * .54, ny + .65], [nx + s * .18, ny - .1]], .48, .3), ink, face);
        const gap = openJaw ? (shock ? 3.4 : 1.7) : happy ? 1.1 : 0;
        const bite = u => Y + (happy ? .7 - 1.38 * u * u : frown || grit ? .8 * u * u : .43 - .44 * u * u);
        g.mark(ell(X, Y + gap / 2, w * 1.08, 3 + gap), (x, y) => {
          const u = (x - X) / w, v = y - bite(u), split = abs(u * 2 - round(u * 2));
          if (abs(u) > 1 || v < -1 || v > gap + 1.15) return 0;
          const notch = split < max(.09, 1.08 / (w * g.k)) && abs(u) < .82;
          if (notch && v > -.6 && v < gap + .78) return v > 0 && v < gap ? ink : skin[3];
          if (v > -.28 && v < gap + .3) {
            if (gap && v < min(.6, gap * .46) - .24 * (split - .5) ** 2) return enamel;
            return ink;
          }
          return abs(u) < .94 && abs(v - gap / 2) < gap / 2 + .95 - .46 * (split * 2 - 1) ** 2 ? enamel : 0;
        });
        return;
      }
      const beardy = c.beard === 'long' || c.beard === 'short', mask = beardy ? null : face;
      const X = hx + sa * R * (dome ? .52 : .65);
      const bigNose = c.nose === 'big' || c.nose === 'red';
      const Y = beardy ? min(ny + 5.5, hy + R * (c.beard === 'long' ? 1.09 : .91))
        : min(my + .32, hy + R * (bigNose ? .69 : .6));
      const w = min(3.2, R * .37) * width, smallO = p.face === 'oh';
      const fangs = c.mouth === 'fangs', tusks = c.mouth === 'tusks';
      const tooth = (x, y, s, tusk, scale = 1) => {
        const length = (tusk ? -3.25 : 2.18) * scale, size = scale * (tusk ? 1 : .68) * (1 - .26 * max(0, s * sa));
        const path = curve([x, y], [x + s * .36, y + length * .57], [x + s * (tusk ? .18 : -.2), y + length], 6);
        const edge = max(.26, .94 / g.k);
        g.mark(tube(path, size + edge, edge + .07), ink);
        g.mark(tube(path, size, .07), (u, v) => u - x > size * .38 || (v - y) / length < -.04 ? shadow : enamel);
      };
      const bend = frown || (grit && !snarl) ? .94 : happy || snarl ? -.68 : -.98;
      const lip = u => Y + bend * (u * u - .5) + (snarl ? turn * .91 * u : feel === 'sly' ? turn * .56 * u : 0);
      if (shock || smallO) {
        const r = shock ? 1.99 : 1.15;
        g.mark(ell(X, Y + .38, r * .92 * width, r), (x, y) =>
          shock && (x - X) ** 2 + (y - Y - 2.25) ** 2 < 1.48 ? red : ink, mask);
      } else if (grit || happy) {
        const h = grit ? 1.35 : 1.48;
        g.mark(ell(X, Y, w * 1.32, 3), (x, y) => {
          const u = (x - X) / w, v = (y - lip(u)) / h, r = u * u + v * v;
          if (r > 1) return 0;
          if (grit && u * u * 1.54 + v * v * 3.65 < 1) return v < -.23 || u > .57 ? shadow : enamel;
          if (!grit && u * u * 2.2 + (v - 1.15) ** 2 * 1.8 < 1) return red;
          return ink;
        }, mask);
      } else if (feel === 'scared') {
        const wave = Array.from({ length: 5 }, (_, i) => [X + w * (i / 2 - 1), Y + (i % 2 ? .4 : -.4)]);
        g.mark(tube(wave, .43), ink, mask);
      } else if (!feel && c.skin === 'zombie') {
        arc(X, Y, w * .68, -.37, -.48, .48, skin[3], mask);
        if (!fangs && !tusks) tooth(X - w * .36, Y + .2, -1, false, .7);
      } else if (c.beard !== 'moustache' || feel) {
        const reach = beardy && !feel ? 1.43 * width : w * .83;
        arc(X, Y + bend * .5, reach, -bend, feel === 'sly' ? turn * .56 : 0, .43, beardy && !feel ? hair[3] : ink, mask);
      }
      if (fangs || tusks) for (const s of [-1, 1]) {
        const u = s * (tusks ? .98 : smallO ? .36 : .58);
        const y = tusks ? Y + .94 : shock || smallO || feel === 'scared' ? Y : lip(u) + (grit ? .31 : 0);
        tooth(X + w * u, y, s, tusks);
      }
    };
    if (away) { /* no mouth to see */ }
    else if (detailed) largeMouth();
    else if (bone) {
      if (p.spinning) g.mark(ell(hx + sa * R * .9, hy + R * .42, 1.16, .65), ink, face);
      else g.dot(hx + sa * R * .9, hy + R * .42, 2, 1, ink, face);
      const tx = hx + sa * R * .45, tY = hy + R * .74;
      if (openJaw) g.fill(ell(tx, tY + (shock ? 1.8 : 1), R * .42, shock ? 2 : 1), [ink, ink, ink, ink], { flat: true, line: false });
      else for (let k = -1; k <= 1; k++) g.dot(round(tx) + k * 2 + .5, tY + 1.5, 1, 2, skin[3]);
      if (shock && p.spinning) g.mark(ell(tx, tY + .2, 2.2, .66), skin[1]);
      else if (shock) g.dot(tx, tY + .2, 4, 1, skin[1]);
      if (feel === 'happy') g.stamp(tx, tY + .5, ['e.....e', 'ewewewe', '.eeeee.'], { e: ink, w: white[1] }, face);   // a full grin
      if (feel === 'angry' || feel === 'grumpy' || feel === 'sad') { g.dot(tx - 3, tY + 2.5, 1, 1, ink, face); g.dot(tx + 3, tY + 2.5, 1, 1, ink, face); }
    } else {
      const beardy = c.beard === 'long' || c.beard === 'short', mY = my + (beardy ? 1 : 0);
      // A stamp stays upright on screen. Draw the open mouth in head coordinates
      // so the tongue stays on the chin side through every angle of a fall.
      if (p.spinning && shock) {
        const y = mY + (beardy ? 1.25 : .48), tongue = ell(mx, y + .67, 1.1, .63), red = pack(rgb('#c9414e'));
        g.mark(ell(mx, y, 1.88, 2.09), (u, v) => tongue.hit(u, v) ? red : ink);
      } else if (shock) g.stamp(mx, mY + 1.2, ['.ee.', 'eeee', 'erre', '.ee.'], { e: ink, r: pack(rgb('#c9414e')) });
      else if (p.face === 'oh') g.stamp(mx, mY + .5, ['ee', 'ee'], { e: ink });
      else if (feel) {
        const flip = rows => sa >= 0 ? rows : rows.map(v => [...v].reverse().join('')), small = R < 5.6, red = pack(rgb('#c9414e'));
        const rows = { happy: small ? ['eeee', '.rr.'] : ['e...e', 'eeeee', '.rrr.'], angry: small ? ['.ee.', 'ewwe'] : ['.eeee.', 'ewwwwe', 'ee..ee'], sneer: flip(small ? ['ee..', 'ewee'] : ['ee....', 'ewwe..', '.ewwee', '..eee.']),
          grumpy: ['.eee.', 'e...e'], sly: flip(['e....', '.eeee']), sad: ['.ee.', 'e..e'], scared: ['e.e.e', '.e.e.'] }[feel];
        g.stamp(mx, mY + (beardy ? 2.2 : c.nose !== 'small' ? 1.2 : .3), rows, { e: ink, w: white[1], r: red }, beardy ? null : face);
        if (feel === 'sneer' && !beardy) { const o = sa >= 0 ? -1 : 1; g.dot(mx + o * 4, mY - 2.5, 1, 2, skin[2], face); }   // the fold beside the nose
      }
      else if (mad) g.stamp(mx, mY + .5, ['eeeee', 'ewwwe', '.eee.'], { e: ink, w: white[1] }, beardy ? null : face);
      else if (p.face === 'happy') g.stamp(mx, mY + (beardy ? 2.5 : .5), ['eeee', '.rr.'], { e: ink, r: pack(rgb('#c9414e')) }, beardy ? null : face);
      else if (c.skin === 'zombie') g.stamp(mx, mY + .5, ['.eee', 'ew..'], { e: skin[3], w: white[1] }, face);
      else if (c.beard !== 'moustache') g.stamp(mx, mY + .5, beardy ? ['ee'] : ['e...e', '.eee.'], { e: beardy ? hair[3] : ink }, beardy ? null : face);
    }
    if (!detailed && !away && !bone && c.mouth !== 'plain') {
      const beardy = c.beard === 'long' || c.beard === 'short', Y = my + (beardy ? 1 : 0), X = mx;
      for (const side of [-1, 1]) {
        if (c.mouth === 'fangs') {
          const x = X + side * 1.5;
          if (p.spinning) g.mark(ell(x, Y + 2.2, .63, 1.17), white[1]);
          else g.stamp(x, Y + 2.4, ['w', 'w'], { w: white[1] });
        } else if (c.mouth === 'tusks') {
          const x = X + side * 3;
          if (p.spinning) {
            g.mark(ell(x, Y + .6, 1.54, 2.1), ink);
            g.mark(ell(x, Y + .6, .81, 1.27), white[1]);
          } else g.stamp(x, Y + .6, ['.e.', 'ewe', 'ewe', 'eee'], { w: white[1], e: ink });
        }
      }
    }
    if (c.beard !== 'none' && !away) {
      const mX = hx + sa * R * .86, Y = ny + 1.6, sp = 2.7 * (1 - abs(sa) * .3);
      for (const side of [-1, 1]) {
        const curl = curve([mX, Y], [mX + side * sp, Y + 1.6], [mX + side * (sp + 2), Y + .2], 5);
        g.fill(tube(curl, 1.4, .8), hair, { line: shade(hair), flat:true });
      }
    }
    if (!detailed && !away && c.beard === 'long' && p.face === 'calm' && !feel && !mad && !shock && p.face !== 'oh')
      g.stamp(mx, ny + 5.5, ['e..e','.ee.'], {e:hair[3]});
    if (mad || feel) { eyes(); if (!(feel && covered)) brows(); } else { brows(); eyes(); }
    nose();

    // --- scarf, over the chin; its loose end trails behind
    if (c.neck === 'scarf') {
      const wool = cloth(c.neckColor), w = min(R * .88, bw + .7), Y = hy + R + 1, sX = hx - sa * .6, blow = p.sway * .9 - sy * (p.air ? 2.5 : 1), fl = max(0, -p.flop) * 3;
      const end = behind ? 0 : sy * w * .35 - (sy >= 0 ? 1 : -1) * w * .45;
      const tail = tube([[sX + end, Y], [sX + end + blow * .5, Y + 2 - fl * .5], [sX + end + blow, Y + 4.2 - fl]], 1.1, 1.2);
      g.fill(tail, (x, y) => tail.u(x, y) > .86 ? shade(wool) : wool, { line: wool });
      g.fill(tube([[sX - w, Y - .5], [sX, Y + .3], [sX + w, Y - .5]], 1.25), wool, { line: wool });
    }

    // --- hat
    if (c.hat !== 'none') {
      const L = p.hatLift, y0 = round(hy - R * .74) - L, lean = p.drape ?? clamp(sa * 1.5 + .18, -1, 1), flop = p.flop;
      const cone = (b, e, r1, pw) => {                                       // a tapering, bending hat
        const q = curve([hx, y0 + 1], b, e, 10), A = [], B = [];
        q.forEach((v, k) => {
          const t = k / 10, n = q[min(10, k + 1)], o = q[max(0, k - 1)], d = hypot(n[0] - o[0], n[1] - o[1]) || 1, w = lerp(R * .98, r1, t ** pw);
          const nx = k ? -(n[1] - o[1]) / d : 1, ny = k ? (n[0] - o[0]) / d : 0;
          A.push([v[0] + nx * w, v[1] + ny * w]); B.unshift([v[0] - nx * w, v[1] - ny * w]);
        });
        return any(poly([...A, ...B]), ...q.slice(3).map((v, k) => ell(v[0], v[1], lerp(R * .98, r1, ((k + 3) / 10) ** pw) * .98, lerp(R * .98, r1, ((k + 3) / 10) ** pw) * .98)));
      };
      const band = (r, col, w = R + .1) => g.fill(tube([[hx - w, y0 + .4], [hx - w * .4, y0 + .9], [hx + w * .4, y0 + .9], [hx + w, y0 + .4]], r), col);
      if (c.hat === 'santa') {
        const tip = [hx - lean * (R + 3.8), y0 - R * .22 + flop * 2.2];
        g.fill(cone([hx - lean * 1, y0 - R * 1.98], tip, 1.2, .9), hatC, { depth: 2, shine: true });
        band(1.7, white);
        g.fill(ell(tip[0], tip[1] + 1, 2.9, 2.9), white);
      }
      if (c.hat === 'elf') {
        const tip = [hx - lean * 6.5, y0 - R * 1.5 - 2 + flop * 1.8];
        g.fill(cone([hx + lean * 1.5, y0 - R * 2.1 - 3], tip, .9, .62), hatC, { depth: 2, shine: true });
        g.fill(where(tube([[hx - R, y0], [hx + R, y0]], 2.4), (x, y) => y > y0 - 2.2 + 2.6 * zig(x - hx, 2)), trim);
        g.fill(ell(tip[0] - lean * .6, tip[1] + .5, 1.6, 1.6), gold);
      }
      if (c.hat === 'beanie') {
        g.fill(where(ell(hx, y0 + 1, R + .7, R * .98), (x, y) => y < y0 + 1), (x, y) => floor((y0 - y + 40) / 3) % 2 ? hatC : trim, { line: hatC, depth: 2 });
        band(1.5, hatC);
        g.fill(ell(hx - sa * 1.5, y0 - R * .98 + flop * .4, 2, 2), trim);
      }
      if (c.hat === 'earflaps') {
        for (const i of [0, 1]) {
          const s = side(i), X = on(s * PI / 2, 1), z = cos(s * PI / 2 + a); if (z < -.35) continue;
          const o = X - hx >= 0 ? 1 : -1, fy = y0 + R * .95 + flop * .5, q = 1 - .25 * abs(o * (X - hx) / R);
          g.fill(tube([[X, fy + 1.5], [X + o * .4 - p.sway * .4, fy + 5]], .55), trim, { line: false });
          g.fill(tube([[X - o * .3, y0 + 1], [X - o * .2, fy]], 2.5 * q + .3, 2), trim);
        }
        g.fill(where(ell(hx, y0 + 1, R + .8, R * 1.02), (x, y) => y < y0 + 1), hatC, { depth: 2, shine: true });
        band(1.7, trim);
      }
      if (c.hat === 'tophat') {
        const w = R * .74, h = 8.5, k = -sa * 1.2;
        g.fill(poly([[hx - w, y0 + 1], [hx - w - .8 + k, y0 - h], [hx + w + .8 + k, y0 - h], [hx + w, y0 + 1]]), (x, y) => y > y0 - 2.6 ? trim : hatC, { line: hatC, depth: 2, shine: true });
        g.fill(tube([[hx - R - 2, y0 + .2], [hx, y0 + .8], [hx + R + 2, y0 + .2]], 1.1), hatC);
      }
      if (c.hat === 'halo') { const X = hx, Y = hy - R - 4.5 - L * 2, o = ell(X, Y, R * .8, 2.6), i = ell(X, Y, R * .8 - 1.7, 1.1); g.fill(where(o, (x, y) => !i.hit(x, y)), cloth('yellow'), { shine: true, line: false }); }
      if (c.hat === 'crown') {
        const w = R * .72, b = round(hy - R * .72) - L;
        g.fill(where(poly([[hx - w, b + 1], [hx - w - 1, b - 5], [hx + w + 1, b - 5], [hx + w, b + 1]]), (x, y) => y > b - 4.6 + 3 * zig(x - hx + w / 1.5 , w / 1.5)), hatC);
        const X = hx + sa * w * .8; spot(X, b - .5, 2, 2, cloth(c.hatColor === 'red' ? 'teal' : 'red')[1]);
      }
    }
    if (c.antennae !== 'none') {
      const tipC = cloth(c.tipColor), hornC = ramp('#efe3c2'), sides = sa >= 0 ? [-1, 1] : [1, -1], up = p.hatLift * .6 - p.flop * 1.4;
      for (const s of sides) {
        const X = on(s * (c.antennae === 'horns' ? .62 : .42), c.antennae === 'horns' ? .8 : .62), top = hy - R * (dome ? .98 : .9), o = s * (.6 + abs(cos(a)) * .7), sw = -p.sway * .6;
        if (c.antennae === 'horns') { g.fill(tube(curve([X, top + 2.4], [X + o * 2.6, top - .6], [X + o * 2.4 + sw * .3, top - 4 - R * .12], 5), 1.5, .4), hornC); continue; }
        const tip = [X + o * (2 + R * .18) + sw, top - 5.5 - R * .25 - up], b = [X, top + 1.5], mid = [X + o * .4, top - 2.6 - up * .4];
        g.fill(tube(curve(b, mid, tip, 5), c.antennae === 'stalks' ? .85 : .6), flesh, { line: false });
        if (c.antennae === 'bobbles') g.fill(ell(tip[0], tip[1], 1.8, 1.8), tipC, { shine: true });
        else {
          const [x, y] = tip;
          g.fill(ell(x, y, 2.2, 2.2), [white[0], white[1], white[1], cloth('grey')[1]]);
          if (detailed) {
            if (shut) arc(x, y, 1.5, .45, 0, .4, ink);
            else largeEye(g, x, y, 'stalk', s, 1, 2.2, '', clamp(sa + p.look * .45, -1, 1), skin);
          } else if (shut) g.dot(x, y + .3, 3, 1, ink);
          else g.dot(x + (sa >= 0 ? .6 : -.6) + round(p.look) * .5, y + .3, 1, 1, ink);
        }
      }
    }
    if (feel && covered) brows();                                            // over the edge of the hat, or nobody would see them
    if (!frontal && raised(order[1])) arms(order[1]);

    g.outline(c.outline);
    for (const [X, Y] of sparks) for (let k = 0; k < 3; k++) {
      const t = (p.t * 5 + k * 11) % 16, q = k * 2.4 + floor((p.t * 5 + k * 11) / 16) * 1.7;
      if (t < 11) g.dot(X + cos(q) * (4 + t * .25), Y + t * .7 - 3, 1, 1, t < 5 ? white[1] : gold[1]);
    }
  }

  // ------------------------------------------------------------------ public rendering

  const shared = new Raster();
  /** The frame a character needs: n x n pixels, feet at x, y. 96 for everyone of ordinary size; giants and big heads get more. */
  function frameOf(config) {
    const c = config.giant != null ? config : normalize(config), M = measure(c), k = c.giant || 1, K = max(1, floor(k + .25));
    const need = max(M.tallness + 22, 2 * (M.W + M.arm * 1.3 + 6) + 10);
    const n = k === 1 && need <= CELL ? CELL : max(CELL, 2 * Math.ceil(need * k / 2) + 8 * K);
    return { n, x: n / 2, y: n - 8 * K, k };
  }
  const rasters = new Map(), rasterFor = f => { let g = rasters.get(f.n); if (!g) { if (rasters.size > 8) rasters.clear(); rasters.set(f.n, g = new Raster(f.n)); } g.ground = f.y; g.scale(f.k); return g; };
  /** Raw RGBA bytes (96 x 96) for one frame. anim: idle | walk | jump | fall, dir: 1 right, -1 left. */
  function renderPixels(config, anim = 'idle', frame = 0, dir = 1, tweak) {
    const c = normalize(config), n = ANIMS[anim].frames, p = pose(c, anim, ((floor(frame) % n) + n) % n, dir);
    if (tweak) Object.assign(p, tweak);
    if (p.throwing != null) addThrow(p, p.throwing, dir);
    else if (p.holding && anim !== 'climb' && anim !== 'fall') { const i = dir > 0 ? 0 : 1; p.hold = i; if (anim === 'idle' || anim === 'crouch') p.hands[i] = { f: .3, s: .95, h: -.35 }; else if (anim !== 'jump') p.hands[i] = { f: 1.55 + p.hands[i].f * .12, s: 0, h: -.3 }; }
    const f = frameOf(c), g = f.n === CELL && f.k === 1 ? shared : rasterFor(f);
    if (g === shared) { g.scale(1); g.ground = GROUND; }
    paint(g, c, p);
    const out = new Uint8ClampedArray(g.px.buffer.slice(0)); out.size = f.n; return out;
  }
  /** The thing a character throws, turned in eighths (0 to 7), or bursting (8 to 11). Centred in its cell. */
  function renderThing(config, turn = 0) {
    const c = normalize(config);
    if (turn > 7) { shared.px.fill(0); crumbs(c.throws, (turn - 7.5) / 4, (x, y, n, col) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) shared.set(CELL / 2 + x + i, CELL / 2 + y + j, cloth(col)[1]); }); }
    else { shared.scale(1); shared.begin(CELL / 2, CELL / 2, turn * PI / 4, 0); drawThing(shared, c, c.throws, 0, 0); shared.outline(c.outline); }
    return new Uint8ClampedArray(shared.px.buffer.slice(0));
  }
  function makeCanvas(w, h) {
    if (typeof document !== 'undefined') { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; }
    return new OffscreenCanvas(w, h);
  }
  /** One frame as a canvas (96 x 96 unless the character needs more), or drawn into the canvas you pass. */
  function renderFrame(config, anim, frame, dir, target, tweak) {
    const px = renderPixels(config, anim, frame, dir, tweak), n = px.size, k = target || makeCanvas(n, n);
    if (k.width < n || k.height < n) { k.width = n; k.height = n; }
    k.getContext('2d').putImageData(new ImageData(px, n, n), 0, 0);
    return k;
  }
  /** Where the feet are in a frame, in pixels. Spinning frames turn about the middle of the cell. */
  function anchor(config, anim) {
    const c = normalize(config), f = frameOf(c);
    return { x: f.x, y: anim === 'fall' ? f.n / 2 + measure(c).mid * f.k : f.y, size: f.n };
  }

  /** Every animation on one sheet, with an atlas in the JSON hash format that Phaser and PixiJS load. */
  function bake(config, { columns = 16 } = {}) {
    const c = normalize(config), v = speeds(c), list = [], animations = {}, anims = [];
    for (const [key, anim, dir] of [['idle-right', 'idle', 1], ['idle-left', 'idle', -1], ['walk-right', 'walk', 1], ['walk-left', 'walk', -1],
      ['run-right', 'run', 1], ['run-left', 'run', -1], ['crouch-right', 'crouch', 1], ['crouch-left', 'crouch', -1], ['crawl-right', 'crawl', 1], ['crawl-left', 'crawl', -1],
      ['jump-right', 'jump', 1], ['jump-left', 'jump', -1], ['climb', 'climb', 1], ['throw-right', 'throw', 1], ['throw-left', 'throw', -1], ['fall', 'fall', 1]]) {
      const A = ANIMS[anim]; animations[key] = [];
      for (let i = 0; i < A.frames; i++) { const id = `${key}-${String(i).padStart(2, '0')}`; list.push([id, anim, i, dir]); animations[key].push(id); }
      anims.push({ key, frameRate: STEP[anim] ? round(cadence(c, anim, v[anim]) * 10) / 10 : A.fps, repeat: A.loop ? -1 : 0, frames: animations[key] });
    }
    for (const [key, from, to] of [['thing', 0, 8], ['thing-burst', 8, 12]]) {
      animations[key] = [];
      for (let i = from; i < to; i++) { const id = `${key}-${String(i - from).padStart(2, '0')}`; list.push([id, null, i, 1]); animations[key].push(id); }
      anims.push({ key, frameRate: key === 'thing' ? 14 : 12, repeat: key === 'thing' ? -1 : 0, frames: animations[key] });
    }
    const N = frameOf(c).n, rows = Math.ceil(list.length / columns), canvas = makeCanvas(columns * N, rows * N), ctx = canvas.getContext('2d'), frames = {}, o = (N - CELL) / 2;
    list.forEach(([id, anim, i, dir], n) => {
      const x = n % columns * N, y = floor(n / columns) * N, a = anim ? anchor(c, anim) : { x: N / 2, y: N / 2 }, pt = { x: a.x / N, y: a.y / N };
      ctx.putImageData(new ImageData(anim ? renderPixels(c, anim, i, dir) : renderThing(c, i), anim ? N : CELL, anim ? N : CELL), x + (anim ? 0 : o), y + (anim ? 0 : o));
      frames[id] = { frame: { x, y, w: N, h: N }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: N, h: N }, sourceSize: { w: N, h: N }, pivot: pt, anchor: pt };
    });
    return { canvas, atlas: { frames, animations, meta: { app: 'PixelFolk', version: '1.12', image: 'character.png', format: 'RGBA8888', size: { w: canvas.width, h: canvas.height }, scale: '1', anims, speeds: v, jump: JUMP, character: c } } };
  }

  /** A live character. Feed it your physics; it picks and times the animation. */
  class Actor {
    constructor(config, opts = {}) {
      this.tumbleAfter = opts.tumbleAfter ?? 70;   // px of falling before the wheel starts; Infinity = never
      this.dir = opts.dir || 1; this.state = 'idle'; this.frame = 0; this.time = 0; this.fell = 0; this.landing = 0; this.phase = 0; this.turn = this.dir; this.agitated = false; this.crouched = false; this.throwT = -1;
      this.face = null;                            // force an expression: 'shock', 'happy', 'mad', 'blink' ...
      this.holding = null;                         // a thing to carry: 'cane', 'boot' ...; it is what throw() lets go of
      this.onThrow = opts.onThrow || null;         // called with a shot at the moment of letting go
      this.canvas = makeCanvas(CELL, CELL);
      this.setConfig(config);
    }
    setConfig(config) {
      this.config = normalize(config); this.cache = new Map(); this.key = '';
      const m = measure(this.config), z = this.config.giant || 1, f = frameOf(this.config);
      if (this.canvas.width !== f.n) { this.canvas.width = f.n; this.canvas.height = f.n; }
      this.width = round(m.W * 2 * z); this.height = round(m.tallness * z);   // handy as a collision box
      this.crouchHeight = min(round(m.tallness), round(max(m.leg * .34 + 1 + m.torso * .85, m.leg * .5 + 5) + m.R * 1.7 + m.tallness - m.leg - m.torso - m.R * 2 + 1.5));
      this.crouchHeight = round(this.crouchHeight * z);
      this.speeds = speeds(this.config);                              // { crawl, walk, run } in px per second
    }
    /** The speed this character would choose right now. */
    get pace() { const v = this.speeds; return this.crouched ? v.crawl * (this.agitated ? 1.8 : 1) : this.agitated ? v.run : v.walk; }
    /** Start a throw. Returns false when the arm is busy or the character is tumbling. */
    throw() {
      if (this.state === 'fall' || this.throwT >= 0 && this.throwT < .28) return false;
      this.throwT = 0; this.released = false; return true;
    }
    update(dt, { vx = 0, vy = 0, grounded = true, climbing = false, crouch = false, agitated = this.agitated, gait, tumble } = {}) {
      this.agitated = !!agitated; this.crouched = !!crouch && grounded;
      if (abs(vx) > 4) this.dir = vx > 0 ? 1 : -1;
      this.turn += clamp(this.dir - this.turn, -dt * 14, dt * 14);
      this.time += dt;
      const was = this.state;
      if (climbing) { this.fell = 0; this.landing = 0; this.throwT = -1; this.state = 'climb'; }
      else if (!grounded) {
        this.fell = vy > 0 ? this.fell + vy * dt : 0;
        this.landing = 0;
        if (tumble ?? (this.state === 'fall' || this.fell > this.tumbleAfter)) this.state = 'fall';
        else this.state = vy < -50 ? 'rise' : vy < 50 ? 'peak' : 'drop';
      } else {
        if (['rise', 'peak', 'drop', 'fall'].includes(was)) this.landing = was === 'fall' ? .42 : .16;
        this.fell = 0; this.landing = max(0, this.landing - dt);
        // Running starts halfway between this character's walk and run, with a little slack so it never flickers.
        const { walk, run } = this.speeds, fast = abs(vx) > (walk + run) / 2 * (was === 'run' ? .9 : 1), moving = abs(vx) > 4;
        if (crouch) { this.landing = 0; this.state = moving ? 'crawl' : 'crouch'; }
        else if (this.landing > 0 && abs(vx) < 60 || this.landing > .16) this.state = 'land';
        else this.state = moving ? gait || (fast ? 'run' : 'walk') : 'idle';
      }
      if (this.state === 'fall') this.throwT = -1;
      if (this.throwT >= 0) {
        this.throwT += dt;
        if (!this.released && this.throwT >= 3 / 16) {
          this.released = true;
          const m = measure(this.config), low = this.crouched;
          const kind = this.holding || this.config.throws; this.holding = null;
          const shot = { kind, config: { ...this.config, throws: kind }, dir: this.dir, x: this.dir * (m.arm * .9 + (low ? 6 : 1)) * this.config.giant, y: low ? -this.crouchHeight * .55 : -(m.leg + m.torso + m.arm * .4) * this.config.giant,
            vx: this.dir * 185 + vx * .7, vy: (low ? -50 : -95) + min(0, vy) * .4 };
          if (this.onThrow) this.onThrow(shot);
        }
        if (this.throwT >= 6 / 16) this.throwT = -1;
      }
      if (this.state !== was) this.time = 0;
      const t = this.time;
      if (this.state === 'climb') { this.phase = (this.phase + abs(vy) * dt * .2) % 8; this.anim = 'climb'; this.frame = floor(this.phase); }
      else if (STEP[this.state]) {
        this.phase = (this.phase + cadence(this.config, this.state, vx) * dt) % 8; this.anim = this.state; this.frame = floor(this.phase);
      } else if (this.state === 'crouch') {
        const down = was !== 'crouch' && was !== 'crawl' || this.sinking; this.sinking = down && t < .07;
        this.anim = this.sinking ? 'jump' : 'crouch'; this.frame = this.sinking ? 0 : floor(t * 6) % 16;
      } else if (this.state === 'idle') { this.anim = 'idle'; this.frame = floor(t * (this.agitated ? 16 : 8)) % 32; }
      else if (this.state === 'fall') { this.anim = 'fall'; this.frame = floor(t * 16) % 16; }
      else { const f = JUMP[this.state]; this.anim = 'jump'; this.frame = this.state === 'land' ? (this.landing > .08 ? 8 : 9) : f[this.state === 'rise' ? min(f.length - 1, floor(t * 12)) : floor(t * 12) % f.length]; }
    }
    /** The 96 x 96 canvas for this moment. */
    render() {
      const turning = this.state !== 'fall' && this.state !== 'climb' && abs(this.turn) < .99, cross = this.agitated && ['idle', 'walk', 'run', 'crouch', 'crawl'].includes(this.anim);
      const key = this.anim + this.frame + '/' + this.dir + (turning ? round(this.turn * 4) : '') + (cross ? '!' : '') + (this.throwT >= 0 ? '~' + floor(this.throwT * 16) : '') + (this.holding || '') + (this.face || '');
      if (key !== this.key) {
        let img = this.cache.get(key);
        if (!img) {
          const p = { ...(turning ? { yaw: this.turn * .9, headYaw: this.turn * .8 } : null), ...(cross ? { face: 'mad', roll: this.frame % 2 * .6 } : null), ...(this.throwT >= 0 ? { throwing: min(5, floor(this.throwT * 16)) } : null), ...(this.holding ? { holding: this.holding } : null), ...(this.face ? { face: this.face } : null) };
          const px = renderPixels(this.config, this.anim, this.frame, this.dir, p); img = new ImageData(px, px.size, px.size);
          this.cache.set(key, img);
        }
        this.canvas.getContext('2d').putImageData(img, 0, 0); this.key = key;
      }
      return this.canvas;
    }
    /** Draws with the feet at x, y. */
    draw(ctx, x, y, { scale = 1 } = {}) {
      const a = anchor(this.config, this.anim || 'idle'), k = this.anim ? this.render() : (this.update(0), this.render());
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(k, round(x - a.x * scale), round(y - a.y * scale), k.width * scale, k.height * scale);
    }
  }

  /** A thing in flight. Make it from the shot that onThrow gives you, at the thrower's feet. */
  class Thing {
    constructor(shot, x = 0, y = 0) {
      Object.assign(this, { kind: shot.kind, config: normalize(shot.config), dir: shot.dir, x: x + shot.x, y: y + shot.y, vx: shot.vx, vy: shot.vy });
      this.r = 4; this.angle = 0; this.bounces = 0; this.burst = -1; this.done = false;
    }
    /** Pass floor as the y of the surface below it, if there is one. Snowballs burst, the rest bounce first. */
    update(dt, { gravity = 420, floor: ground = Infinity } = {}) {
      if (this.burst >= 0) { this.burst += dt / .4; this.done = this.burst >= 1; return; }
      this.vy += gravity * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.angle += dt * this.vx * .07;
      if (this.y > ground - this.r && this.vy > 0) {
        this.y = ground - this.r;
        if (this.kind === 'snowball' || ++this.bounces > 2) this.hit();
        else { this.vy *= -.5; this.vx *= .6; }
      }
    }
    hit() { if (this.burst < 0) this.burst = 0; }
    draw(ctx, x = this.x, y = this.y, { scale = 1 } = {}) {
      if (this.done) return;
      if (this.burst >= 0) return crumbs(this.kind, this.burst, (a, b, n, col) => { ctx.fillStyle = col; ctx.fillRect(round(x) + a * scale, round(y) + b * scale, n * scale, n * scale); });
      const turn = ((round(this.angle / (PI / 4)) % 8) + 8) % 8, key = [this.kind, this.config.shoesColor, this.config.outline, turn].join();
      let k = Thing.cache.get(key);
      if (!k) { k = makeCanvas(24, 24); k.getContext('2d').putImageData(new ImageData(renderThing(this.config, turn), CELL, CELL), 12 - CELL / 2, 12 - CELL / 2); Thing.cache.set(key, k); }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(k, round(x - 12 * scale), round(y - 12 * scale), 24 * scale, 24 * scale);
    }
  }
  Thing.cache = new Map();

  // ================================================================== critters
  // Spiders and insects from one kit of parts: segments along a spine, pairs of legs, wings, feelers, a face.

  const CCELL = 96, CX = 48, CGROUND = 72;                                    // sprite sheet cell and foot point for critters
  const COPTIONS = {
    plan: ['spider', 'ant', 'beetle', 'bee', 'butterfly', 'caterpillar'],
    color: OPTIONS.topColor, accent: OPTIONS.topColor, limbColor: OPTIONS.topColor,
    pattern: ['plain', 'spots', 'stripes', 'heart', 'fuzzy'],
    eyes: ['dots', 'googly', 'many', 'bug'],
    mood: ['sweet', 'grumpy', 'fangs'],
    feelers: ['none', 'short', 'long', 'knobs'],
    wings: ['none', 'buzz', 'flutter'],
    hat: ['none', 'santa', 'tophat', 'crown'],
    outline: OPTIONS.outline
  };
  const CRANGE = { size: [.6, 1.5], round: [0, 1], legs: [0, 1], pace: [0, 1], rush: [0, 1] };
  const CBASE = { name: 'Critter', plan: 'spider', size: 1, round: .5, legs: .5, pace: .5, rush: .6, color: 'violet', accent: 'pink', limbColor: 'black',
    pattern: 'plain', eyes: 'googly', mood: 'sweet', feelers: 'none', wings: 'none', hat: 'none', outline: 'ink' };
  const critters = {
    spider: { name: 'Spider', plan: 'spider', legs: .6, round: .55, color: 'violet', accent: 'pink', limbColor: 'black', pattern: 'heart', eyes: 'many', mood: 'fangs', pace: .45, rush: .9 },
    ant: { name: 'Ant', plan: 'ant', size: .85, legs: .35, color: 'red', accent: 'orange', limbColor: 'brown', eyes: 'dots', feelers: 'long', pace: .75, rush: .7 },
    ladybird: { name: 'Ladybird', plan: 'beetle', size: .95, legs: .1, round: .6, color: 'red', accent: 'black', limbColor: 'black', pattern: 'spots', eyes: 'googly', feelers: 'short', wings: 'buzz', pace: .25, rush: .4 },
    bee: { name: 'Bee', plan: 'bee', size: .95, legs: .1, round: .6, color: 'yellow', accent: 'black', limbColor: 'black', pattern: 'stripes', eyes: 'googly', feelers: 'knobs', wings: 'buzz', pace: .3, rush: .8 },
    butterfly: { name: 'Butterfly', plan: 'butterfly', legs: .15, color: 'blue', accent: 'orange', limbColor: 'black', pattern: 'spots', eyes: 'dots', feelers: 'knobs', wings: 'flutter', pace: .2, rush: .5 },
    caterpillar: { name: 'Caterpillar', plan: 'caterpillar', legs: .5, color: 'lime', accent: 'green', limbColor: 'orange', pattern: 'stripes', eyes: 'googly', feelers: 'knobs', pace: .1, rush: .2 }
  };
  for (const k in critters) critters[k] = Object.freeze({ ...CBASE, ...critters[k] });

  function normalizeCritter(c) {
    const o = { ...CBASE, ...c };
    for (const k in COPTIONS) if (!COPTIONS[k].includes(o[k]) && !(/olor$|accent/.test(k) && /^#[0-9a-f]{6}$/i.test(o[k]))) o[k] = CBASE[k];
    for (const k in CRANGE) o[k] = clamp(+o[k] || 0, ...CRANGE[k]);
    o.name = String(o.name).slice(0, 40);
    return o;
  }
  const CNAMES = [['Sir', 'Madam', 'Tiny', 'Big', 'Uncle', 'Captain', 'Auntie', 'Doctor', 'Old', 'Little'],
    ['Scuttle', 'Twitch', 'Fuzz', 'Nibbles', 'Wriggle', 'Buzzby', 'Legs', 'Speck', 'Crumb', 'Tickle', 'Blip', 'Itch', 'Mandible', 'Skitter']];
  function randomCritter(seed = Math.random().toString(36).slice(2, 8)) {
    const r = rng('critter' + seed), pick = a => a[floor(r() * a.length)], plan = pick(COPTIONS.plan);
    const color = pick(COPTIONS.color), accent = pick(COPTIONS.color.filter(k => k !== color)), winged = plan === 'bee' || plan === 'butterfly' || plan === 'beetle' && r() < .6 || r() < .1;
    return normalizeCritter({ seed: String(seed), name: pick(CNAMES[0]) + ' ' + pick(CNAMES[1]), plan, size: .6 + r() * .8, round: r(), legs: r(), pace: r(), rush: r(), color, accent,
      limbColor: r() < .5 ? 'black' : pick(COPTIONS.color), pattern: pick(COPTIONS.pattern), eyes: plan === 'spider' && r() < .5 ? 'many' : pick(COPTIONS.eyes),
      mood: plan === 'spider' ? pick(['fangs', 'fangs', 'sweet', 'grumpy']) : pick(['sweet', 'sweet', 'grumpy', 'fangs']), feelers: plan === 'spider' ? 'none' : pick(['short', 'long', 'knobs', 'knobs']),
      wings: !winged ? 'none' : plan === 'butterfly' || r() < .15 ? 'flutter' : 'buzz', hat: r() < .12 ? pick(['santa', 'tophat', 'crown']) : 'none' });
  }

  // Segments run tail to head: [forwards, up, radius along, radius up].
  function measureCritter(c) {
    const z = c.size, k = lerp(.78, 1.28, c.round), P = c.plan, segs = [];
    const add = (f, up, rx, ry = rx) => segs.push([f * z, up * z, rx * z, ry * z]);
    let L = lerp(6, 20, c.legs) * sqrt(z), pairs = 3, knee = .16, mid = 0;
    if (P === 'spider') { add(-5.4 * k - 1, 2.6 * k, 7.4 * k, 6.8 * k); add(4, -.6, 5.8, 5.4); pairs = 4; knee = .5; L *= lerp(1.15, 1.02, c.legs); mid = 1.5; }
    if (P === 'ant') { add(-10.5, .8, 6.2 * k, 4.9 * k); add(-2.4, 0, 3.4, 2.9); add(5.4, 1.4, 5, 4.7); mid = -2.4; knee = .3; }
    if (P === 'beetle') { add(-2.4, 0, 9.6 * k, 8 * k); add(9.2 * k - 1.2, -.6, 4.7, 4.5); mid = -1.5; }
    if (P === 'bee') { add(-3.6, 0, 8 * k, 6.6 * k); add(7 * k - .4, .6, 5, 4.8); mid = 0; }
    if (P === 'butterfly') { add(-5, -.4, 6, 2.3 * k); add(0, 0, 2.6, 2.6); add(5, 1.4, 4.3, 4.1); mid = 0; }
    if (P === 'caterpillar') {
      const n = round(lerp(3, 6, c.legs)), r = 4.3 * lerp(.85, 1.2, c.round);
      for (let i = 0; i < n; i++) add((i - n / 2) * 5.4 - 1.5, 0, r * (i ? 1 : .82));
      add(n / 2 * 5.4 - 1.2, 2, 5.6, 5.3); L = 2.6 * z; pairs = n; mid = 0;
    }
    const low = max(...segs.map(s => s[3] - s[1])), hb = max(low + 1, P === 'caterpillar' ? low + 1.6 * z : L * (P === 'spider' ? .42 : .4) + 2.5 * z);
    const top = max(...segs.map(s => s[1] + s[3])), x0 = min(...segs.map(s => s[0] - s[2])), x1 = max(...segs.map(s => s[0] + s[2]));
    const shift = -(x0 + x1) / 2;
    return { z, segs, L, pairs, knee, mid: mid * z + shift, shift, hb, width: round((x1 - x0) * .85), height: round(hb + top) };
  }
  function critterSpeeds(config) {
    const c = normalizeCritter(config), distance = critterStride(c);
    const walk = perSecond(distance, lerp(7, 20, c.pace)), run = perSecond(distance, lerp(21, 29, c.rush));
    return { crawl: walk, walk, run, fly: round(lerp(34, 90, c.rush)) };
  }
  function critterStride(c) {
    const { L, z } = measureCritter(c);
    const reach = c.plan === 'spider' ? L * .14 + 1.4 : (L * .2 + 1.2) * sin(.95);
    return c.plan === 'caterpillar' ? 10 * z : 2 * reach / .55;
  }
  const critterCadence = (c, speed) => frameRate(critterStride(c), speed);

  const CANIMS = {
    idle: { frames: 16, fps: 7, loop: true },
    walk: { frames: 8, fps: 12, loop: true },
    jump: { frames: 8, fps: 12, loop: false },   // 0-1 crouch, 2-3 rise, 4 peak, 5 drop, 6-7 land
    fly: { frames: 8, fps: 18, loop: true },     // only for those with wings
    hang: { frames: 12, fps: 8, loop: true },    // dangling from a thread
    flip: { frames: 8, fps: 12, loop: true }     // on its back, legs going
  };
  const CJUMP = { rise: [2, 3], peak: [4], drop: [5], land: [6, 7] };

  function critterPose(c, anim, frame, dir) {
    const n = CANIMS[anim].frames, u = frame / n, w = sin(u * TAU);
    const p = { yaw: .95 * dir, headYaw: .6 * dir, look: dir, bob: 0, squash: 0, legs: 'stand', u, wing: null, twitch: w * .4, face: 'calm', angle: 0, flipped: false, wave: 0, sway: 0, t: frame };
    if (anim === 'idle') {
      p.headYaw = track([[0, .6], [4, .6], [5, -.5], [8, -.5], [10, .9], [14, .9], [16, .6]], frame) * dir; p.look = clamp(p.headYaw * 1.6, -1, 1);
      p.bob = w > .2 ? -1 : 0; p.twitch = sin(u * TAU * 2) * .36 + .14 * w; if (frame === 4 || frame === 13) p.face = 'blink'; p.wave = .25;
    }
    if (anim === 'walk') { p.legs = 'walk'; p.bob = -abs(w) * 1.15; p.headYaw += w * .09 * dir; p.twitch = sin(u * TAU * 2) * .5; p.wave = 1; }
    if (anim === 'jump') {
      const k = ['crouch', 'crouch', 'rise', 'rise', 'peak', 'drop', 'land', 'land'][frame];
      if (k === 'crouch') { p.squash = frame ? 1 : .5; p.twitch = -.6; }
      if (k === 'rise') { p.legs = 'push'; p.squash = -.5; p.face = 'happy'; p.twitch = -1; p.wing = frame % 2; }
      if (k === 'peak') { p.legs = 'air'; p.face = 'happy'; p.wing = 1; }
      if (k === 'drop') { p.legs = 'air'; p.squash = -.4; p.twitch = 1; p.face = 'oh'; p.wing = 1; }
      if (k === 'land') { p.squash = frame === 6 ? 1 : .4; p.twitch = .8; p.face = frame === 6 ? 'squeeze' : 'calm'; }
    }
    if (anim === 'fly') { p.legs = 'air'; p.bob = w * 1.5; p.wing = .5 + .5 * cos(u * TAU * (c.wings === 'flutter' ? 1 : 2)); p.twitch = -.5 + w * .3; p.wave = .4; }
    if (anim === 'hang') { p.yaw = .18 * dir; p.headYaw = w * .7; p.look = round(w * 1.4); p.legs = 'hang'; p.sway = w; p.wave = .5; if (frame === 6) p.face = 'blink'; }
    if (anim === 'flip') { p.flipped = true; p.legs = 'kick'; p.angle = sin(u * TAU * 2) * .13; p.face = 'shock'; p.twitch = sin(u * TAU * 4); p.headYaw = .3 * dir; p.wave = .6; if (c.wings === 'flutter') p.wing = .3 + w * .1; }
    return p;
  }

  function paintCritter(g, c, p, ox, oy, turn) {
    if (c.plan === 'spider' && p.legs !== 'hang') p.yaw *= .68;                // spiders turn their face to us
    const M = measureCritter(c), { z, segs, L } = M, sy = sin(p.yaw), cy = cos(p.yaw), P = (f, s) => f * sy + s * cy, as = abs(sy);
    const main = cloth(c.color), acc = cloth(c.accent), limb = cloth(c.limbColor), white = cloth('white'), dark = cloth('black'), gold = cloth('yellow');
    const dim = r => [r[1], r[2], r[2], r[3]], D = sy >= 0 ? 1 : -1, worm = c.plan === 'caterpillar';
    if (p.flipped) { const h = M.height / 2, a = turn + PI + p.angle; g.begin(ox + sin(turn) * h, oy - cos(turn) * h, a, -h); }
    else g.begin(ox, oy, turn, 0);
    const spider = c.plan === 'spider';
    const hangs = p.legs === 'hang', air = p.legs === 'air' || hangs || p.legs === 'push', sq = p.squash;
    const hb = M.hb * (1 - max(0, sq) * .28) - p.bob * .8, wide = 1 + sq * .1, tall = 1 - sq * .1;
    const at = i => {                                                         // centre of a segment
      const [f, up] = segs[i], hump = worm ? (sin(i * 1.25 - p.u * TAU) * .5 + .5) * 3.4 * z * p.wave * (i < segs.length - 1 ? 1 : .5) : 0;
      return [round(P(f + M.shift, 0)), -round(hb + up * tall + hump)];
    };
    const head = segs.length - 1, [hx, hy] = at(head), R = segs[head][2], [bx, byC] = at(c.plan === 'butterfly' || c.plan === 'ant' ? 1 : 0), big = segs[0];

    // legs
    const order = sy >= 0 ? [1, -1] : [-1, 1], r = clamp(.85 * z, .75, 1.2);
    const leg = (k, s, far) => {
      const col = far ? dim(limb) : limb;
      if (worm) {
        if (k >= segs.length - 1) return;
        const [sx, sY] = at(k), q = (p.u + k * .16) % 1, sw = p.legs === 'walk' ? sin(q * TAU) * 1.3 : p.legs === 'kick' ? sin(p.u * TAU * 2 + k * 2) * 1.6 : 0;
        const y0 = sY + segs[k][3] * .7, x0 = sx + P(0, s * 2 * z);
        g.fill(tube([[x0, y0], [x0 + sw * D, air || p.legs === 'kick' ? y0 + 2.4 * z : min(-1, y0 + 3 * z)]], 1 * max(.8, z)), col);
        return;
      }
      if (spider) {                                                           // four arches a side, the outer ones tallest
        const out = [.22, .6, .96, 1.28][k], x0 = at(head)[0] * .4 + s * (1.5 + k * .5) * z, y0 = -hb + 1.5 * z, q = (p.u + ((k + (s > 0 ? 1 : 0)) % 2) * .5) % 1, A = L * .14 + 1.4;
        let x1 = s * (L * out * .86 + 3 * z) * (1 + max(0, sq) * .12), y1 = -1 - (k % 2) * 1.2, arch = L * (.12 + out * .4) * (1 - max(0, sq) * .1);
        if (p.legs === 'walk') { if (q < .55) x1 += D * lerp(A, -A, q / .55); else { const v = (q - .55) / .45; x1 -= D * cos(v * PI) * A; y1 -= sin(v * PI) * (L * .16 + 2); } }
        if (p.legs !== 'walk' && p.legs !== 'stand') {
          const e = p.u * TAU * (hangs ? 1 : 2) + k * 1.9 + s, w = p.legs === 'kick' ? 2.6 : hangs ? 1.7 : .4, t = p.legs === 'push' ? .55 : .8;
          x1 = s * (L * out * t + 2 * z) + cos(e) * w; y1 = y0 + L * (p.legs === 'push' ? .75 : .3 + (3 - k) * .1) + sin(e) * w; arch *= .62;
        }
        g.fill(tube([[x0, y0], [lerp(x0, x1, .62), min(y0, (y0 + y1) / 2) - arch], [x1, y1]], r * 1.08, r * .85), k % 2 ? dim(limb) : limb);
        return;
      }
      const a = M.pairs === 4 ? [1.25, .45, -.4, -1.15][k] : [1.05, -.05, -1.1][k], x0 = P(M.mid + a * 2 * z, s * 1.6 * z), y0 = -hb + (c.plan === 'ant' ? 1.4 : big[3] * .5 / z) * z;
      const reach = lerp(.8 + a * .16, .38, as), q = (p.u + ((k + (s > 0 ? 1 : 0)) % 2) * .5 + k * .04) % 1;
      let f = M.mid + a * L * .68, up = 0, spread = s * L * reach, A = L * .2 + 1.2;
      if (p.legs === 'walk') { if (q < .55) f += lerp(A, -A, q / .55); else { const v = (q - .55) / .45; f += -cos(v * PI) * A; up = sin(v * PI) * (L * .2 + 1.4); } }
      if (p.legs === 'stand') spread *= 1 + max(0, sq) * .3;
      let x1 = P(f, spread), y1 = -1 - up - (far ? 1.6 : 0), kx = lerp(x0, x1, .56), ky = min(y0, (y0 + y1) / 2) - L * M.knee * (1 + max(0, sq) * .3);
      if (air || p.legs === 'kick') {
        const wob = p.legs === 'kick' ? 2.6 : hangs ? 1.6 : .5, e = p.u * TAU * (hangs ? 1 : 2) + k * 1.9 + s;
        x1 = P(M.mid + a * L * .42 - (p.legs === 'push' ? L * .3 : 0), s * L * lerp(.62 + a * .12, .3, as)) + cos(e) * wob; y1 = y0 + L * (p.legs === 'push' ? .85 : .62) + sin(e) * wob;
        kx = lerp(x0, x1, .6) + P(a * 1.4, s * L * .22); ky = lerp(y0, y1, .3) - L * M.knee * .45;
      }
      g.fill(tube([[x0, y0], [kx, ky], [x1, y1]], r, r * .85), col);
    };
    for (const s of order) for (let k = M.pairs - 1; k >= 0; k--) leg(k, s, s === order[0]);

    // wings
    const by = byC - (c.plan === 'butterfly' ? 2 : big[3] * .62) * tall, fold = p.wing == null;
    const wing = near => {
      const o = near ? 0 : D * 3 * z * as, sd = (near ? -order[0] : order[0]) * cy * 5 * z, X = bx + o + P(0, 0);
      if (c.wings === 'buzz') {
        const pale = ramp('#cdeff3'), w = near ? pale : dim(pale), back = fold ? 11 : lerp(10, 5, p.wing), up = fold ? (near ? 1.5 : 3) : lerp(2, 11, p.wing);
        g.fill(tube([[X, by + 1], [X - sy * back * z + sd * (fold ? .5 : 1.4), by - up * z]], 1.2 * z, (fold ? 2.8 : 3.9) * z), w, { shine: true });
      } else {
        const q = fold ? .82 + p.twitch * .2 : lerp(-.25, 1, p.wing), w = near ? acc : dim(acc), cx1 = X - sy * 3 * z + sd * 1.7, cy1 = by - 8.5 * q * z, cx2 = X - sy * 8 * z + sd * 1.3, cy2 = by - 1.5 * q * z + 1;
        const e1 = ell(cx1, cy1, 7.2 * z, (2.4 + 6 * abs(q)) * z), e2 = ell(cx2, cy2, 5 * z, (1.8 + 3.4 * abs(q)) * z);
        const spot = (x, y) => c.pattern === 'spots' || c.pattern === 'heart' ? hypot(x - cx1 + sy * 1.5 * z, (y - cy1) / (.3 + .7 * abs(q))) < 2.6 * z || hypot(x - cx2, (y - cy2) / (.3 + .7 * abs(q))) < 1.5 * z
          : c.pattern === 'stripes' ? floor((hypot(x - X, y - by) + .5) / (2.6 * z)) % 2 === 0 : false;
        g.fill(any(e2, e1), (x, y) => spot(x, y) ? (near ? main : dim(main)) : w, { line: w, shine: near });
      }
    };
    const tucked = c.plan === 'beetle' && fold && c.wings === 'buzz';         // beetles fold wings under the shell
    if (c.wings !== 'none' && !tucked) wing(false);

    // body, tail first
    const open = c.plan === 'beetle' && !fold && c.wings !== 'none';
    for (let i = 0; i < head; i++) {
      const [X, Y] = at(i), rx = max(segs[i][2] * lerp(.82, 1, as), segs[i][3] * .9) * wide, ry = segs[i][3] * tall, small = i > 0 && !worm;
      const tex = (x, y) => {
        const a = (x - X) / rx, b = (y - Y) / ry;
        if (small || c.pattern === 'plain' || c.pattern === 'fuzzy') return main;
        if (c.pattern === 'stripes') return worm ? (i % 2 ? acc : main) : floor((a * D + 9.15) / .46) % 2 ? acc : main;
        if (c.pattern === 'heart') { const m = (a + sy * .12) * 1.5, n = (b + .22) * 1.5, h = worm ? 2 : 1; return (m * m + n * n - .34 * h) ** 3 + m * m * n * n * n * 2.2 * (n < 0 ? -1 : -.1) < 0 && abs(m) + max(0, n) * 1.1 < .62 ? acc : main; }
        for (const [u, v] of worm ? [[0, -.3]] : [[-.48, -.42], [.18, -.62], [.02, .06], [.6, -.12], [-.62, .28]]) if (hypot((a * D - u) * rx, (b - v) * ry) < max(1.3, rx * .23)) return acc;
        return main;
      };
      let shp = ell(X, Y, rx, ry);
      if (c.pattern === 'fuzzy') { const e = shp; shp = { box: [X - rx * 1.25, Y - ry * 1.25, X + rx * 1.25, Y + ry * 1.25], hit: (x, y) => { const a = (x - X) / rx, b = (y - Y) / ry; return hypot(a, b) < .96 + .26 * zig(Math.atan2(b, a) * 3.2, .5); } }; }
      const o = { line: main, depth: rx > 5 ? 2 : 1, shine: rx > 4 };
      if (c.plan === 'beetle') {
        g.fill(where(ell(X, Y + ry * .12, rx * .92, ry * .78), (x, y) => y > Y - ry * .4), limb);
        if (open) { const up = ell(X - D * rx * .3, Y - ry * .5, rx * .86, ry * .6); g.fill(up, (x, y) => tex(x + D * rx * .3, y + ry * .4), o); }
        else g.fill(where(shp, (x, y) => y < Y + ry * .42), tex, o);
      } else g.fill(shp, tex, o);
      if (c.plan === 'bee' && i === 0) g.fill(poly([[X - sy * rx * .86, Y - 1.4 * z], [X - sy * (rx + 3.4 * z), Y + .6], [X - sy * rx * .86, Y + 1.8 * z]]), dark);
    }
    if (c.wings !== 'none' && !tucked) wing(true);

    // head
    const a = p.headYaw, sa = sin(a), on = (t, k = .9) => hx + sin(t + a) * R * k;
    if (c.feelers !== 'none') for (const s of order) {
      const len = { short: 4, long: 9, knobs: 6.5 }[c.feelers] * lerp(.8, 1.1, z), x0 = on(s * .5, .6), tw = p.twitch * 1.6;
      const x1 = x0 + s * cos(a) * len * .5 + sa * len * .55 - D * tw, y1 = hy - R - len * .72 + abs(tw) * .5, t = tube(curve([x0, hy - R * .6], [x0 + s * cos(a) * len * .1, hy - R - len * .8], [x1, y1], 4), .7);
      g.fill(t, limb);
      if (c.feelers === 'knobs') g.fill(ell(x1, y1, 1.5, 1.5), acc);
    }
    const hc = c.plan === 'beetle' ? limb : main, pale = lum(hc[1]) < 90;
    g.fill(ell(hx, hy, R * wide, segs[head][3] * tall), hc, { depth: R > 4.6 ? 2 : 1, shine: true });
    const face = g.m.slice(), ey = hy - R * .12, w = white[1], lk = clamp(round(p.look), -1, 1), shock = p.face === 'shock', huge = R > 5.5;
    const shut = c.eyes !== 'bug' && (p.face === 'blink' || p.face === 'squeeze'), line = pale ? w : ink;   // bug eyes have no lids
    if (c.eyes === 'many') for (const [t, v] of [[-1.05, -.42], [1.05, -.42], [-.36, -.72], [.36, -.72]]) if (cos(t + a) > .1 && !shut) { g.dot(on(t, .88), hy + v * R - 1, 2, 2, pale ? w : ink); g.dot(on(t, .88) - .5, hy + v * R - 1.5, 1, 1, pale ? ink : w); }
    for (const s of [-1, 1]) {
      const t = s * (c.eyes === 'bug' ? .72 : Math.asin(min(.8, 2.6 / (R * .9)))), X = on(t);
      if (cos(t + a) < .06) continue;
      if (shut) { if (p.face === 'squeeze') g.stamp(X, ey, s < 0 ? ['e.', '.e', 'e.'] : ['.e', 'e.', '.e'], { e: line }, face); else g.dot(X, ey + .5, 3, 1, line, face); continue; }
      if (c.eyes === 'dots' && !shock) { g.dot(X, ey, 2, 3, pale ? w : ink, face); continue; }
      if (c.eyes === 'bug') { const e = ramp(c.color === 'red' ? '#3f8f5f' : '#c22f3c'); g.fill(ell(X, ey - .5, R * .46, R * .56), e, { shine: true, depth: 1 }); g.dot(X - .5, ey - R * .3, 1, 1, w); continue; }
      const rows = huge ? ['.www.', 'wwwww', 'wwwww', 'wwwww', '.www.'].map(v => s > 0 ? v.slice(1) : v.slice(0, 4)) : ['.ww.', 'wwww', 'wwww', '.ww.'];
      g.stamp(X, ey - (shock ? 1 : 0), rows, { w }, null);
            g.dot(X + (shock ? 0 : lk), ey - (shock ? 1 : 0) + (huge ? .5 : 0), shock ? 1 : 2, shock ? 1 : 2, ink);
    }
    if ((c.mood === 'grumpy' || p.face === 'mad') && !shut && !shock) for (const s of [-1, 1]) { const X = on(s * .5); if (cos(s * .5 + a) > .06) g.stamp(X, ey - (huge ? 3 : 2), s > 0 ? ['..ee', 'eee.'] : ['ee..', '.eee'], { e: pale && c.eyes === 'dots' ? hc[0] : ink }); }
    const mx = hx + sa * R * .72, my = hy + R * .62, red = pack(rgb('#c9414e'));
    if (shock || p.face === 'oh') g.stamp(mx, my + .5, ['ee', 'ee'], { e: pale ? red : ink });
    else if (c.mood === 'fangs' || p.face === 'mad') { g.dot(mx, my - .5, 4, 1, line); g.dot(mx - 1.5, my + 1, 1, 2, w); g.dot(mx + 1.5, my + 1, 1, 2, w); }
    else if (p.face === 'happy') g.stamp(mx, my, ['eeee', '.rr.'], { e: line, r: red }, face);
    else g.stamp(mx, my, c.mood === 'grumpy' ? ['.ee.', 'e..e'] : ['e..e', '.ee.'], { e: line }, face);

    if (c.hat !== 'none') {
      const y0 = hy - R * .86, q = R * .66, t = p.flipped ? 0 : p.twitch;
      if (c.hat === 'santa') {
        g.fill(poly([[hx - q, y0 + 1], [hx - D * q * .3, y0 - R * 1.15], [hx - D * (q + 3), y0 - R * .55 + t], [hx + q, y0 + 1]]), cloth('red'));
        g.fill(tube([[hx - q, y0 + .5], [hx + q, y0 + .5]], 1.1), white); g.fill(ell(hx - D * (q + 3), y0 - R * .4 + t, 1.6, 1.6), white);
      }
      if (c.hat === 'tophat') { g.fill(poly([[hx - q * .72, y0], [hx - q * .8, y0 - R * 1.15], [hx + q * .8, y0 - R * 1.15], [hx + q * .72, y0]]), (x, y) => y > y0 - 2.4 ? cloth('red') : dark, { line: dark }); g.fill(tube([[hx - q - 1.4, y0 + .4], [hx + q + 1.4, y0 + .4]], .9), dark); }
      if (c.hat === 'crown') g.fill(where(poly([[hx - q * .8, y0 + 1], [hx - q, y0 - 4], [hx + q, y0 - 4], [hx + q * .8, y0 + 1]]), (x, y) => y > y0 - 3.8 + 2.4 * zig(x - hx + q * .66, q * .66)), gold);
    }
    g.outline(c.outline);
    if (hangs) { const X = at(worm ? head : 0)[0]; for (let y = -hb; y > -90; y--) { const q = g.toCell(X + .5, y + .5), i = floor(q[1]) * CELL + floor(q[0]); if (q[1] > 1 && !g.px[i]) g.px[i] = white[1]; } }
  }
  const lum = v => (v & 255) * .3 + (v >> 8 & 255) * .59 + (v >> 16 & 255) * .11;

  function critterPixels(config, anim, frame, dir, ox, oy, turn = 0, tweak) {
    const c = normalizeCritter(config), n = CANIMS[anim].frames, p = critterPose(c, anim, ((floor(frame) % n) + n) % n, dir);
    if (tweak) Object.assign(p, tweak);
    paintCritter(shared, c, p, ox, oy, turn);
    return new Uint8ClampedArray(shared.px.buffer.slice(0));
  }
  /** One critter frame on an 96 x 96 canvas, feet at 48,72 (at 48,48 when turned). anim: idle | walk | jump | fly | hang | flip. turn tips it, in radians, about the feet. */
  function renderCritter(config, anim = 'idle', frame = 0, dir = 1, target, { turn = 0, tweak } = {}) {
    const k = target || makeCanvas(CCELL, CCELL), o = (CELL - CCELL) / 2;
    const oy = turn ? CELL / 2 : CGROUND + o;
    k.getContext('2d').putImageData(new ImageData(critterPixels(config, anim, frame, dir, CELL / 2, oy, turn, tweak), CELL, CELL), -o, -o);
    return k;
  }
  function bakeCritter(config, { columns = 16 } = {}) {
    const c = normalizeCritter(config), v = critterSpeeds(c), list = [], animations = {}, anims = [];
    for (const anim in CANIMS) if (anim !== 'fly' || c.wings !== 'none') for (const [side, dir] of [['right', 1], ['left', -1]]) {
      const A = CANIMS[anim], key = anim + '-' + side; animations[key] = [];
      for (let i = 0; i < A.frames; i++) { const id = `${key}-${String(i).padStart(2, '0')}`; list.push([id, anim, i, dir]); animations[key].push(id); }
      anims.push({ key, frameRate: anim === 'walk' ? round(critterCadence(c, v.walk) * 10) / 10 : A.fps, repeat: A.loop ? -1 : 0, frames: animations[key] });
    }
    const rows = Math.ceil(list.length / columns), canvas = makeCanvas(columns * CCELL, rows * CCELL), ctx = canvas.getContext('2d'), frames = {}, pt = { x: CX / CCELL, y: CGROUND / CCELL };
    list.forEach(([id, anim, i, dir], n) => {
      const x = n % columns * CCELL, y = floor(n / columns) * CCELL;
      ctx.putImageData(new ImageData(critterPixels(c, anim, i, dir, CX, CGROUND), CCELL, CCELL), x, y);
      frames[id] = { frame: { x, y, w: CCELL, h: CCELL }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: CCELL, h: CCELL }, sourceSize: { w: CCELL, h: CCELL }, pivot: pt, anchor: pt };
    });
    return { canvas, atlas: { frames, animations, meta: { app: 'PixelFolk', version: '1.12', image: 'character.png', format: 'RGBA8888', size: { w: canvas.width, h: canvas.height }, scale: '1', anims, speeds: v, jump: CJUMP, character: c } } };
  }

  /** A live critter. Works like Actor, and can also fly, dangle, lie on its back and walk on walls and ceilings. */
  class Critter {
    constructor(config, opts = {}) {
      this.dir = opts.dir || 1; this.turn = this.dir; this.state = 'idle'; this.frame = 0; this.time = opts.time || 0; this.phase = 0; this.landing = 0; this.flipped = 0; this.agitated = false; this.crouched = false;
      // 0 is the floor and PI the ceiling. On a wall to the right use -PI/2 (vx > 0 climbs), on a wall to the left PI/2 (vx > 0 descends).
      this.angle = 0;
      this.canvas = makeCanvas(CELL, CELL); this.setConfig(config);
    }
    setConfig(config) {
      this.config = normalizeCritter(config); this.cache = new Map(); this.key = ''; const m = measureCritter(this.config);
      this.width = m.width; this.height = this.crouchHeight = m.height; this.speeds = critterSpeeds(this.config); this.canFly = this.config.wings !== 'none';
    }
    get pace() { return this.agitated ? this.speeds.run : this.speeds.walk; }
    /** Knock it onto its back for some seconds. */
    flip(seconds = 1.8) { this.flipped = seconds; }
    update(dt, { vx = 0, vy = 0, grounded = true, flying = false, hanging = false, agitated = this.agitated } = {}) {
      this.agitated = !!agitated; if (abs(vx) > 3) this.dir = vx > 0 ? 1 : -1;
      this.turn += clamp(this.dir - this.turn, -dt * 12, dt * 12); this.time += dt; this.flipped = max(0, this.flipped - dt);
      const was = this.state, air = !grounded && !hanging;
      if (this.flipped) this.state = 'flip';
      else if (hanging) this.state = 'hang';
      else if (air && flying && this.canFly) this.state = 'fly';
      else if (air) this.state = vy < -50 ? 'rise' : vy < 50 ? 'peak' : 'drop';
      else {
        if (['rise', 'peak', 'drop'].includes(was)) this.landing = .16;
        this.landing = max(0, this.landing - dt);
        this.state = this.landing && abs(vx) < 50 ? 'land' : abs(vx) > 3 ? 'walk' : 'idle';
      }
      if (!grounded) this.landing = 0;
      if (this.state !== was) this.time = 0;
      const t = this.time, A = CANIMS[this.state];
      if (this.state === 'walk') { this.phase = (this.phase + critterCadence(this.config, vx) * dt) % 8; this.anim = 'walk'; this.frame = floor(this.phase); }
      else if (A) { this.anim = this.state; this.frame = floor(t * A.fps * (this.agitated && this.state === 'idle' ? 2 : 1)) % A.frames; }
      else { const f = CJUMP[this.state]; this.anim = 'jump'; this.frame = this.state === 'land' ? (this.landing > .08 ? 6 : 7) : f[floor(t * 12) % f.length]; }
    }
    render() {
      if (!this.anim) this.update(0);
      const spin = abs(this.turn) < .99 && this.state !== 'hang' && this.state !== 'flip', cross = this.agitated && !['flip', 'hang'].includes(this.state), a = round(this.angle / (PI / 16)) * (PI / 16);
      const key = [this.anim, this.frame, this.dir, spin ? round(this.turn * 4) : '', cross, a].join();
      if (key !== this.key) {
        let img = this.cache.get(key);
        if (!img) {
          const p = { ...(spin ? { yaw: this.turn * .95, headYaw: this.turn * .6 } : null), ...(cross ? { face: 'mad' } : null) };
          img = new ImageData(critterPixels(this.config, this.anim, this.frame, cos(a) < -.5 ? -this.dir : this.dir, CELL / 2, CELL / 2 + (this.anim === 'hang' ? 20 : 0), a, p), CELL, CELL);
          if (this.cache.size > 400) this.cache.clear();
          this.cache.set(key, img);
        }
        this.canvas.getContext('2d').putImageData(img, 0, 0); this.key = key;
      }
      return this.canvas;
    }
    /** Draws with the feet at x, y. thread: how far up the silk runs when dangling. */
    draw(ctx, x, y, { scale = 1, thread = 0 } = {}) {
      const k = this.render(), o = CELL / 2, oy = o + (this.state === 'hang' ? 20 : 0);
      ctx.imageSmoothingEnabled = false;
      if (this.state === 'hang') {                                            // clip the drawn silk to the real length
        const h = max(this.height, min(oy, thread || oy)), top = oy - h;
        if (thread > h) { ctx.fillStyle = COLORS.cloth.white; ctx.fillRect(round(x - .5 * scale) + this.silk() * scale, round(y - thread * scale), scale, (thread - h + 1) * scale); }
        ctx.drawImage(k, 0, top, CELL, CELL - top, round(x - o * scale), round(y - h * scale), CELL * scale, (CELL - top) * scale);
      } else ctx.drawImage(k, round(x - o * scale), round(y - oy * scale), CELL * scale, CELL * scale);
    }
    silk() { const m = measureCritter(this.config), i = this.config.plan === 'caterpillar' ? m.segs.length - 1 : 0; return round((m.segs[i][0] + m.shift) * sin(.18 * this.dir)); }
  }
  // ================================================================== animals
  // One four-legged body plan: barrel, neck, head with a snout, ears, horns, a tail. The proportions make the species.

  const FUR = { grey: '#8d8796', dark: '#564c60', brown: '#a5693a', sand: '#d9a86c', ginger: '#e07b35', cream: '#f3e3c3', white: '#fffaf0', black: '#3b3346', pink: '#f2a3a8', blue: '#7f95c4' };
  const AOPTIONS = {
    color: Object.keys(FUR), accent: Object.keys(FUR), pattern: ['plain', 'belly', 'patches', 'stripes', 'spots', 'socks', 'saddle', 'flecks', 'dapple', 'stockings'],
    ears: ['round', 'pointed', 'floppy', 'long', 'leaf', 'tufted'], tail: ['thin', 'bushy', 'stub', 'curl', 'up', 'none', 'brush', 'bob', 'flag'], horns: ['none', 'antlers', 'horns', 'stubs', 'shovels'],
    nose: ['pink', 'black', 'red'], eyes: ['dot', 'round', 'beady'], face: ['plain', 'whiskers', 'teeth', 'beard', 'ruff', 'bell'], collar: ['none', ...OPTIONS.topColor], outline: OPTIONS.outline
  };
  const ARANGE = { size: [.5, 1.5], length: [0, 1], belly: [0, 1], legs: [0, 1], neck: [0, 1], head: [0, 1], snout: [0, 1], arch: [0, 1], pace: [0, 1], rush: [0, 1] };
  const ABASE = { kin: 'animal', name: 'Animal', size: 1, length: .4, belly: .4, legs: .4, neck: .2, head: .5, snout: .4, arch: 0, pace: .4, rush: .5, color: 'brown', accent: 'cream', pattern: 'belly',
    ears: 'round', tail: 'stub', horns: 'none', nose: 'black', eyes: 'dot', face: 'plain', collar: 'none', outline: 'ink' };
  const animals = {
    rat: { name: 'Rat', size: 1.2, length: .3, belly: .42, legs: .06, neck: 0, head: .36, snout: .72, arch: .9, pace: .55, rush: .75, color: 'grey', accent: 'pink', pattern: 'plain', ears: 'round', tail: 'thin', nose: 'pink', eyes: 'beady', face: 'teeth' },
    mouse: { name: 'Mouse', size: .7, length: .05, belly: .5, legs: .02, neck: 0, head: .5, snout: .4, arch: .8, pace: .5, rush: .6, color: 'sand', accent: 'pink', pattern: 'plain', ears: 'round', tail: 'thin', nose: 'pink', face: 'whiskers' },
    cat: { name: 'Cat', length: .42, belly: .22, legs: .4, neck: .16, head: .66, snout: .06, arch: .25, pace: .45, rush: .85, color: 'ginger', accent: 'cream', pattern: 'stripes', ears: 'pointed', tail: 'up', nose: 'pink', eyes: 'round', face: 'whiskers' },
    dog: { name: 'Dog', size: 1.05, length: .45, belly: .35, legs: .45, neck: .24, head: .62, snout: .55, pace: .6, rush: .8, color: 'sand', accent: 'brown', pattern: 'patches', ears: 'floppy', tail: 'up', nose: 'black', collar: 'red' },
    fox: { name: 'Fox', length: .45, belly: .2, legs: .35, neck: .16, head: .5, snout: .7, pace: .6, rush: .9, color: 'ginger', accent: 'white', pattern: 'socks', ears: 'pointed', tail: 'bushy', nose: 'black' },
    pig: { name: 'Pig', size: 1.1, length: .5, belly: .95, legs: .14, neck: 0, head: .72, snout: .34, pace: .25, rush: .4, color: 'pink', accent: 'pink', pattern: 'plain', ears: 'floppy', tail: 'curl', nose: 'pink' },
    goat: { name: 'Yule goat', size: 1.05, length: .48, belly: .4, legs: .6, neck: .48, head: .4, snout: .62, pace: .4, rush: .55, color: 'cream', accent: 'sand', pattern: 'belly', ears: 'leaf', tail: 'stub', horns: 'horns', face: 'beard', collar: 'red' },
    reindeer: { name: 'Reindeer', size: 1, length: .52, belly: .28, legs: .8, neck: .78, head: .42, snout: .58, pace: .5, rush: .7, color: 'brown', accent: 'cream', pattern: 'belly', ears: 'leaf', tail: 'stub', horns: 'antlers', nose: 'black', collar: 'red' },
    wolf: { name: 'Wolf', size: 1.2, length: .5, belly: .34, legs: .56, neck: .26, head: .5, snout: .7, pace: .55, rush: .9, color: 'grey', accent: 'white', pattern: 'saddle', ears: 'pointed', tail: 'brush', nose: 'black', eyes: 'beady', face: 'ruff' },
    lynx: { name: 'Lynx', size: 1.1, length: .42, belly: .3, legs: .6, neck: .18, head: .62, snout: .08, arch: .2, pace: .45, rush: .9, color: 'sand', accent: 'cream', pattern: 'flecks', ears: 'tufted', tail: 'bob', nose: 'pink', eyes: 'round', face: 'ruff' },
    moose: { name: 'Moose', size: 1.28, length: .5, belly: .5, legs: .92, neck: .42, head: .5, snout: .78, arch: .3, pace: .4, rush: .6, color: 'dark', accent: 'sand', pattern: 'stockings', ears: 'leaf', tail: 'stub', horns: 'shovels', nose: 'black', face: 'bell' },
    doe: { name: 'Doe', size: .95, length: .46, belly: .22, legs: .82, neck: .8, head: .4, snout: .5, pace: .55, rush: .85, color: 'brown', accent: 'white', pattern: 'dapple', ears: 'leaf', tail: 'flag', nose: 'black' }
  };
  for (const k in animals) animals[k] = Object.freeze({ ...ABASE, ...animals[k] });
  function normalizeAnimal(c) {
    const o = { ...ABASE, ...c, kin: 'animal' };
    for (const k in AOPTIONS) if (!AOPTIONS[k].includes(o[k]) && !(/^(color|accent)$/.test(k) && /^#[0-9a-f]{6}$/i.test(o[k]))) o[k] = ABASE[k];
    for (const k in ARANGE) o[k] = clamp(+o[k] || 0, ...ARANGE[k]);
    o.name = String(o.name).slice(0, 40); return o;
  }
  /** A new animal; give a species to get a variation on it. */
  function randomAnimal(seed = Math.random().toString(36).slice(2, 8), species) {
    const r = rng('animal' + seed), pick = a => a[floor(r() * a.length)], base = animals[species || pick(Object.keys(animals))], o = { ...base, seed: String(seed) };
    for (const k in ARANGE) o[k] = clamp(base[k] + (r() - .5) * (species ? .22 : .5), ...ARANGE[k]);
    if (!species || r() < .75) { const fur = { rat: ['grey', 'dark', 'brown', 'black', 'white', 'blue'], mouse: ['sand', 'grey', 'white', 'brown'], pig: ['pink', 'cream', 'dark'], wolf: ['grey', 'grey', 'dark', 'black', 'white', 'brown'], lynx: ['sand', 'sand', 'grey', 'brown', 'ginger'], moose: ['dark', 'dark', 'brown', 'black'], doe: ['brown', 'brown', 'ginger', 'sand'] }[species] || AOPTIONS.color; o.color = pick(fur); }
    if (!species) { o.accent = pick(AOPTIONS.color); for (const k of ['pattern', 'ears', 'tail', 'nose', 'eyes', 'face']) if (r() < .45) o[k] = pick(AOPTIONS[k]); if (r() < .2) o.horns = pick(AOPTIONS.horns); o.name = pick(['Bitte', 'Snute', 'Pelle', 'Mons', 'Truls', 'Rosa', 'Balder', 'Fnugg', 'Krølle', 'Sussi']); }
    return normalizeAnimal(o);
  }
  function measureAnimal(c) {
    const z = c.size, len = lerp(7, 19, c.length) * z, rr = lerp(3.3, 7.4, c.belly) * z, L = lerp(2.6, 13.5, c.legs) * z, neck = lerp(0, 12, c.neck) * z, R = lerp(3, 6.6, c.head) * z, sn = lerp(.6, 6.2, c.snout) * z;
    const hb = L + rr * .62, rise = lerp(-.1, 1.12, c.neck);                   // neck angle, from level to nearly upright
    return { z, len, rr, rc: rr * (c.arch > .5 ? .78 : .94), L, neck, R, sn, hb, rise, width: round(len + rr * 1.6), height: round(max(hb + rr, hb + sin(rise) * neck + R * 1.6)) };
  }
  function animalSpeeds(config) {
    const c = normalizeAnimal(config);
    const walk = min(64, perSecond(animalDistance(c, false), lerp(7, 18, c.pace)));
    const run = min(170, perSecond(animalDistance(c, true), lerp(13, 24, c.rush)));
    return { crawl: walk, walk, run, fly: run };
  }
  function animalStride(M, run) {
    return run ? { reach: M.L * .67 + 3.2 * M.z, stance: .32 } : { reach: M.L * .39 + 1.6, stance: .6 };
  }
  function animalDistance(c, run) {
    const { reach, stance } = animalStride(measureAnimal(c), run);
    return 2 * reach * sin(1.12) / stance;
  }
  const animalCadence = (c, speed, run) => frameRate(animalDistance(c, run), speed);

  const AANIMS = {
    idle: { frames: 48, fps: 8, loop: true }, walk: { frames: 8, fps: 10, loop: true }, run: { frames: 8, fps: 16, loop: true }, jump: { frames: 8, fps: 12, loop: false },
    sit: { frames: 12, fps: 10, loop: true },    // up on the hind legs, sniffing
    crouch: { frames: 6, fps: 12, loop: true },  // belly to the ground, hind end wiggling, ready to pounce
    fly: { frames: 8, fps: 12, loop: true }, flip: { frames: 8, fps: 12, loop: true }
  };
  function animalPose(c, anim, f, dir) {
    const n = AANIMS[anim].frames, u = f / n, w = sin(u * TAU), M = measureAnimal(c);
    const p = { yaw: 1.12 * dir, headYaw: .92 * dir, pitch: 0, dip: 0, ear: 0, tail: 0, bob: 0, face: 'calm', legs: [0, 1, 2, 3].map(() => ({ f: 0, h: 0 })), air: false, sniff: 0, flipped: false, angle: 0, paw: 0, sit: 0, t: f };
    const graze = c.neck > .4;
    if (anim === 'idle') {
      p.bob = sin(u * TAU * 4) > .3 ? .6 : 0;
      p.dip = graze ? track([[0, 0], [14, 0], [17, 1], [26, 1], [29, 0], [48, 0]], f) : track([[0, 0], [14, 0], [16, .6], [24, .6], [26, 0], [48, 0]], f);
      p.sniff = f > 15 && f < 26 ? f % 2 : 0; p.ear = [5, 6, 31, 32, 34].includes(f) ? 1 : 0; p.tail = sin(u * TAU * 2) * .46 + (f > 8 && f < 16 || f > 40 ? sin(f * PI / 4) * .72 : 0);
      p.headYaw = track([[0,.92], [33,.92], [36,.2], [42,.2], [45,.92], [48,.92]], f) * dir; if ([3, 22, 38].includes(f)) p.face = 'blink';
      if (graze && f > 29 && f < 35) p.paw = [1, 2, 1, 2, 1][f - 30] || 0;
    }
    const step = (lift, phase) => {
      const { reach, stance } = animalStride(M, anim === 'run');
      p.legs.forEach((g, i) => {
        const q = (u + phase[i]) % 1;
        if (q < stance) g.f = lerp(reach, -reach, q / stance);
        else {
          const v = (q - stance) / (1 - stance);
          g.f = -cos(v * PI) * reach;
          g.h = sin(v * PI) * lift * (1 + .28 * cos(v * PI));
        }
      });
    };
    if (anim === 'walk') { step(M.L * .23 + 1.2, [0, .5, .25, .75]); p.bob = cos(u * TAU * 2) * .5; p.pitch = w * .045; p.tail = w * .7; p.dip = .06 + .05 * cos(u * TAU * 2); }
    if (anim === 'run') {                                                      // a gallop: gather, push, stretch
      step(M.L * .32 + 1.7, [0, .1, .5, .6]);
      p.pitch = cos(u * TAU) * .14;
      p.bob = -max(0, w) * (1.8 + M.L * .14); p.tail = -w * .9;
      p.ear = .7 + w * .25; p.air = f === 3 || f === 7; p.dip = .1 + .07 * w;
    }
    if (anim === 'jump') {
      const k = ['crouch', 'crouch', 'rise', 'rise', 'peak', 'drop', 'land', 'land'][f], S = M.L * .5 + 2.5 * M.z;
      if (k === 'crouch' || k === 'land') { p.bob = M.L * .3 + 1; p.ear = .6; if (k === 'land') p.face = f === 6 ? 'blink' : 'calm'; }
      else { p.air = true; p.pitch = { rise: .3, peak: 0, drop: -.28 }[k]; p.tail = { rise: -1, peak: 0, drop: 1 }[k]; p.ear = k === 'drop' ? -1 : 1; const a = k === 'rise' ? 1 : k === 'peak' ? .8 : .5; p.legs = [{ f: -S * a, h: 1 }, { f: -S * a * .8, h: 1.6 }, { f: S * a, h: 2 }, { f: S * a * 1.2, h: 2.8 }]; }
    }
    if (anim === 'crouch') { p.bob = M.L * .62 + w * .5; p.pitch = -.2 - .05 * w; p.dip = .12; p.ear = .9; p.tail = f % 2 ? 1 : -1; p.wag = w; p.legs = [{ f: 1.5, h: 0 }, { f: 2.5, h: 0 }, { f: 3.2, h: 0 }, { f: 4.4, h: 0 }].map(g => ({ f: g.f * M.z, h: 0 })); }
    if (anim === 'sit') { p.sit = 1; p.pitch = 1.02; p.sniff = f % 2; p.headYaw = track([[0, .9], [3, .9], [4, -.3], [7, -.3], [8, .9], [12, .9]], f) * dir; p.tail = w; p.ear = f === 5 ? 1 : 0; if (f === 9) p.face = 'blink'; }
    if (anim === 'fly') { const S = M.L * .5 + 2; p.air = true; p.legs = [0, 1, 2, 3].map(i => ({ f: (i < 2 ? -S : S) * .8 + sin(u * TAU + i * 1.6) * S * .8, h: 2.5 + cos(u * TAU + i * 1.6) * 2 })); p.bob = w * 1.2; p.tail = w; p.ear = .5; }
    if (anim === 'flip') { p.flipped = p.air = true; p.angle = sin(u * TAU * 2) * .1; p.face = 'shock'; p.tail = sin(u * TAU * 2); p.ear = -1; p.legs = [0, 1, 2, 3].map(i => ({ f: sin(u * TAU * 2 + i * 1.9) * 2.4 + (i < 2 ? -1 : 1), h: 1 + cos(u * TAU * 2 + i * 1.9) * 1.6 })); }
    return p;
  }

  function paintAnimal(g, c, p, ox, oy, turn) {
    const M = measureAnimal(c), { z, len, rr, rc, L, R, sn } = M, sy = sin(p.yaw), cy = cos(p.yaw), D = sy >= 0 ? 1 : -1, P = (f, s) => f * sy + s * cy, flat = !p.flipped && !turn;
    const fur = n => ramp(FUR[n] || n), main = fur(c.color), acc = fur(c.accent), dark = cloth('black'), white = cloth('white'), dim = r => [r[1], r[2], r[2], r[3]], shade = r => [r[2], mix32(r[2], r[3]), r[3], r[3]], bare = c.tail === 'thin' ? acc : main, snap = flat ? round : v => v;
    if (p.flipped) { const h = (M.hb + rr) / 2, a = turn + PI + p.angle; g.begin(ox + sin(turn) * h, oy - cos(turn) * h, a, -h); } else g.begin(ox, oy, turn, 0);
    if (flat && !p.air) g.low = g.n;                                          // paws may touch the last row
    const sit = p.sit, hb = M.hb * (1 - sit * .12) - p.bob, r0 = rr * (1 + sit * .06);
    const rump = [snap(P(-len / 2, 0)), snap(-(hb + c.arch * rr * .18))], chest = [snap(rump[0] + P(len * cos(p.pitch), 0)), snap(rump[1] - len * sin(p.pitch) + c.arch * rr * .3 * (1 - sit))];
    const mid = [(rump[0] + chest[0]) / 2 - sit * sin(p.pitch) * D, (rump[1] + chest[1]) / 2 - c.arch * rr * .42];
    const na = p.flipped ? -.3 : lerp(M.rise, graze(c) ? -.72 : -.42, p.dip) + sit * .25 - p.pitch * .15, nk = M.neck + rc * .55 + R * .5;
    const hx = snap(chest[0] + P(cos(na) * nk, 0)), hy = snap(chest[1] - sin(na) * nk - (c.neck < .3 ? R * .18 * (1 - p.dip) : 0) - (c.arch > .5 ? 1.4 * z * (1 - p.dip) : 0)), a = p.headYaw, sa = sin(a), on = (t, k = .92) => hx + sin(t + a) * R * k; g.head = g.toCell(hx, hy);

    // tail
    const tx = rump[0] - P(r0 * .78, 0), ty = rump[1] - r0 * .12, w = p.tail, back = f => -P(f, 0);
    if (c.tail === 'thin') g.fill(tube(curve([tx, ty + 1], [tx + back(6 * z), ty + 5 * z], [tx + back(14 * z), ty - (1 + w * 3) * z], 7), 1.25 * z, .6), bare);
    if (c.tail === 'bushy') g.fill(tube(curve([tx, ty], [tx + back(6 * z), ty + 3 * z], [tx + back(11 * z), ty - (3 + w * 2) * z], 7), 1.6 * z, 3.1 * z), (x, y) => (x - tx) * -D > 8.4 * z * abs(sy) ? acc : main, { line: main, shine: true });
    if (c.tail === 'stub') g.fill(ell(tx + back(1.4 * z + abs(w) * .5), ty - (1.4 + w) * z, 2 * z, 1.7 * z), c.pattern === 'belly' ? acc : main);
    if (c.tail === 'up' && p.flipped) g.fill(tube([[tx, ty], [tx + back(4 * z), ty + 1], [tx + back(9 * z), ty + (1.5 - w) * z]], 1.45 * z, 1.1 * z), main);
    else if (c.tail === 'up') g.fill(tube(curve([tx, ty], [tx + back(4.5 * z), ty - 1 * z], [tx + back((4 + w * 2) * z), ty - 9.5 * z], 7), 1.45 * z, 1.1 * z), main);
    if (c.tail === 'brush') { const t = tube(curve([tx, ty], [tx + back(6.5 * z), ty + 1 * z], [tx + back((7.5 + abs(w)) * z), ty + (9 - max(0, abs(w) - .5) * 4) * z], 7), 1.5 * z, 2.3 * z); g.fill(t, (x, y) => t.u(x, y) > .82 ? shade(main) : main, { line: main, shine: true }); }
    if (c.tail === 'bob') { const t = tube([[tx + back(-1), ty], [tx + back(3.6 * z), ty - (1 + w * 1.4) * z]], 1.6 * z, 1.5 * z); g.fill(t, (x, y) => t.u(x, y) > .62 ? dark : main, { line: main }); }
    if (c.tail === 'flag') { const up = p.air || abs(w) > .8 ? 1 : 0; g.fill(tube([[tx, ty - 1], [tx + back(2.2 * z), ty + (up ? -4 : 2.4) * z]], 1.7 * z, 1.3 * z), (x, y) => (x - tx) * -D > (up ? -9 : 1.2 * z) ? acc : main, { line: main }); }
    if (c.tail === 'curl') g.fill(tube([[tx, ty], [tx + back(2.4 * z), ty - 1.4 * z], [tx + back(2.6 * z), ty - 3.6 * z], [tx + back(.7 * z), ty - 3.4 * z], [tx + back(1.2 * z), ty - 1.4 * z]], .75), main);

    // legs: 0 and 1 behind, 2 and 3 in front; odd ones on the far side
    const lr = clamp(lerp(1.15, 1.45, c.belly) * z, .95, 2), leg = (i, far) => {
      const fr = i > 1, s = far ? -D : D, q = p.legs[i], at = fr ? chest : rump, r = fr ? rc : r0, col = far ? dim(main) : main, foot = c.pattern === 'socks' || c.tail === 'thin' ? (far ? dim(acc) : acc) : hoofed(c) ? dark : col;
      const x0 = at[0] + P(fr ? -r * .12 : r * .1, s * r * .42), y0 = at[1] + r * .45; let x1 = x0 + P(q.f, 0), y1 = -1.1 - q.h - (far && flat ? 1.1 : 0), kx, ky;
      if (sit && fr) { x1 = x0 + P((2.6 + (far ? 1.4 : 0)) * z, 0); y1 = y0 + (2.2 - (far ? 1.6 : 0) + p.sniff * .5) * z; kx = (x0 + x1) / 2 + P(1 * z, 0); ky = y0 + 2.4 * z; }
      else if (sit) { x1 = x0 + P(3.2 * z, 0); kx = x0 + P(2.4 * z, 0); ky = (y0 + y1) / 2 - 1; }
      else {
        if (p.air && !p.flipped) y1 = min(y1, y0 + L * .95 - q.h); if (p.flipped) y1 = y0 + L * .55 + 1 + q.h * .6;
        if (p.paw && fr && !far) { x1 += P(p.paw * 2.2 * z, 0); y1 -= 2.4 * z; }
        const slack = max(0, L * 1.02 + r * .2 - hypot(x1 - x0, y1 - y0)); kx = (x0 + x1) / 2 + P((fr ? 1 : -1) * (slack * .6 + L * (fr ? .02 : .1)), 0); ky = (y0 + y1) / 2 - (fr ? 0 : L * .04);
      }
      const shp = tube([[x0, y0], [kx, ky], [x1, y1]], lr * (fr ? 1.05 : 1.2), lr * .82);
      const sock = c.pattern === 'stockings' ? (far ? dim(acc) : acc) : col;
      g.fill(shp, (x, y) => { const u = shp.u(x, y); return u > (hoofed(c) ? .9 : .68) && foot !== col ? foot : u > .5 ? sock : col; }, { line: col });
      g.fill(tube([[x1, y1], [x1 + P(hoofed(c) ? .5 : 1.7 * z, 0), y1]], lr * .92), foot);
    };
    leg(1, true); leg(3, true);

    // ears and horns on the far side go first
    const ear = s => {
      const X = on(s * .95, .8) - sa * R * .42, back = -D * p.ear * 1.1 * z, Y = hy - R * .72, o = X >= hx ? 1 : -1, far = cos(s * .95 + a) < .25, col = far ? dim(main) : main;
      if (c.ears === 'round') { const r = 2.9 * z; g.fill(ell(X + back, Y - r * .6, r, r), col); if (!far) g.fill(ell(X + back + sa * .5, Y - r * .5, r * .55, r * .55), acc, { flat: true, line: false }); }
      if (c.ears === 'pointed') { g.fill(poly([[X - 2.4 * z, Y + 1.2], [X + back + o * .6, Y - 5.2 * z], [X + 2.4 * z, Y + 1.2]]), col); if (!far) g.dot(X + back * .5, Y - 1.2 * z, 1, 2, acc[1]); }
      if (c.ears === 'tufted') { g.fill(poly([[X - 2.5 * z, Y + 1.2], [X + back + o * .9, Y - 4.8 * z], [X + 2.5 * z, Y + 1.2]]), col); if (!far) g.dot(X + back * .5, Y - 1 * z, 1, 2, acc[1]); g.fill(tube([[X + back + o * .9, Y - 4.4 * z], [X + back * 1.4 + o * 1.5, Y - 7.4 * z]], .7), dark); }
      if (c.ears === 'floppy') g.fill(tube([[X, Y + 1], [X + o * 1.7 * z + back, Y + 2 * z], [X + o * 1.5 * z + back * 1.5, Y + (5.6 - abs(p.ear) * 2) * z]], 1.5 * z, 1.9 * z), dim(main));
      if (c.ears === 'long') g.fill(tube([[X, Y + 1], [X + back * 1.5, Y - 5 * z], [X + back * 3 + o * .8, Y - 9 * z]], 1.6 * z, 1.2 * z), col);
      if (c.ears === 'leaf' && c.horns === 'none') { const e = tube([[X, Y + 1.6], [X - D * (far ? -.6 : 1.6) * z, Y - (1.6 - p.ear * 1.6) * z], [X - D * (far ? -1.6 : 3.6) * z, Y - (3.4 - p.ear * 3) * z]], 1.5 * z, 1 * z); g.fill(e, col); if (!far) g.dot(X - D * 1.8 * z, Y - 1.4 * z + p.ear, 2, 1, fur('cream')[1]); }
      else if (c.ears === 'leaf') g.fill(tube([[X, Y + 1.4], [X + (far ? -.8 : -1) * D * 3.4 * z, Y + (-.4 + p.ear * 1.6) * z]], 1.5 * z, .8 * z), col);
    };
    const horn = s => {
      const X = on(s * .5, .55), Y = hy - R * .8, H = ramp('#e8cfa0'), col = cos(s * .5 + a) < .35 ? dim(H) : H, o = s * cos(a), b = -D * p.dip * 2;
      if (c.horns === 'antlers') g.fill(any(tube([[X, Y + 1], [X + o * 1.2 * z - D, Y - 4.4 * z], [X + o * 2.4 * z + D * .6 + b, Y - 9 * z]], .8), tube([[X + o * .6 * z - D * .5, Y - 2.8 * z], [X + o * 3 * z + D * 2 + b * .6, Y - 5.4 * z]], .7), tube([[X + o * 1.2 * z - D, Y - 5 * z], [X - D * 3.6 + b, Y - 7.6 * z]], .65)), col);
      if (c.horns === 'shovels') {
        const f = cos(s * .5 + a) < .35 ? 1 : -1, bx = X + D * f * 1.5 * z, by = Y - 2.2 * z, px = (u, v) => [bx + D * f * u * z, by - v * z + (f > 0 ? 0 : u * .12 * z)];
        g.fill(any(tube([[X, Y + 1], [bx, by]], 1.1 * z), poly([px(-.5, -.8), px(8, 1.6), px(9.5, 6.4), px(7.6, 4.6), px(6.6, 8), px(4.9, 5), px(3.4, 8), px(2, 4.4), px(-.3, 5.8)])), col);
      }
      if (c.horns === 'horns') g.fill(tube(curve([X, Y + 1], [X - D * 1 * z, Y - 6.5 * z], [X - D * 7 * z, Y - 4 * z], 6), 1.35 * z, .6), col);
      if (c.horns === 'stubs') g.fill(tube([[X, Y + 1], [X + o * .8, Y - 2.6 * z]], 1.1 * z, .7), col);
    };
    const sides = D > 0 ? [1, -1] : [-1, 1];

    // barrel and neck
    const body = any(tube([rump, mid, chest], r0, rc), M.neck > 3 ? tube([[chest[0], chest[1] - rc * .15], [hx - sa * R * .2, hy + R * .1]], rc * .72, max(2, R * .56)) : tube([chest, [hx - sa * R * .4, hy]], rc * .8, R * .72));
    const along = (x, y) => ((x - rump[0]) * (chest[0] - rump[0]) + (y - rump[1]) * (chest[1] - rump[1])) / ((chest[0] - rump[0]) ** 2 + (chest[1] - rump[1]) ** 2 || 1);
    const skin = (x, y) => {
      const t = along(x, y), by = lerp(rump[1], chest[1], clamp(t, 0, 1));
      if (c.pattern === 'belly') return y > by + rr * .42 ? acc : main;
      if (c.pattern === 'stripes') return (((t * len / z) % 4.2) + 4.2) % 4.2 < 1.5 && y < by + rr * .25 ? dim(main) : y > by + rr * .55 ? acc : main;
      if (c.pattern === 'patches') return hypot((t - .28) * len, y - by + rr * .5) < rr * .72 || hypot((t - .95) * len, y - by - rr * .1) < rr * .5 ? acc : main;
      if (c.pattern === 'spots') return hypot(((t * len / z + 1) % 4.4 + 4.4) % 4.4 - 2.2, ((y / z + (floor((t * len / z + 1) / 4.4) % 2) * 2) % 4.4 + 4.4) % 4.4 - 2.2) < 1.15 ? acc : main;
      if (c.pattern === 'saddle') return y > by + rr * .42 ? acc : y < by - rr * .22 + .9 * zig(x - rump[0], 1.5) && t < 1.05 ? shade(main) : main;
      if (c.pattern === 'flecks' || c.pattern === 'dapple') {                  // small marks on the back, light underneath
        if (y > by + rr * .5) return acc; const row = floor((y - by) / 2.6 + 40), q = (((x - rump[0]) * D + (row % 2) * 2) % 4 + 4) % 4, v = (((y - by) / 2.6) % 1 + 1) % 1;
        return t < 1.02 && y < by + rr * .3 && q < 1.1 && v < .42 ? (c.pattern === 'dapple' ? acc : shade(main)) : main;
      }
      if (c.pattern === 'socks') return y > by + rr * .35 && t > .55 ? acc : main;
      return main;
    };
    g.fill(body, skin, { line: main, depth: rr > 4 ? 2 : 1, shine: true });
    leg(0, false); leg(2, false);
    if (L < 8 * z) g.fill(ell(rump[0] + P(r0 * .12, D * r0 * .3), rump[1] + r0 * .3, r0 * .66, r0 * .62), skin, { line: main });      // haunch
    if (c.collar !== 'none') { const q = M.neck > 3 ? .42 : .35, x = lerp(chest[0], hx, q), y = lerp(chest[1], hy, q), k = M.neck > 3 ? rc * .72 : rc * .7, u = [-(hy - chest[1]), hx - chest[0]], l = hypot(...u) || 1; g.fill(tube([[x - u[0] / l * k, y - u[1] / l * k], [x + u[0] / l * k, y + u[1] / l * k]], 1.1 * z), cloth(c.collar)); const e = u[1] * D > 0 ? 1 : -1; g.dot(x + D * k * .7, y + k * .75, 2, 2, cloth('yellow')[1]); }

    // head
    for (const s of sides) if (cos(s * .95 + a) < .25) { if (c.horns !== 'none') horn(s); ear(s); } else if (c.horns !== 'none' && s === sides[0]) horn(s);
    const pigsty = c.tail === 'curl', sx = hx + sa * (R * .62 + sn), drop = R * .26 + p.dip * .8 * z + (c.snout > .6 && c.arch > .5 ? .6 : 0), shock = p.face === 'shock', mad = p.face === 'mad', muzzle = ['belly', 'socks', 'saddle', 'flecks'].includes(c.pattern) || c.pattern === 'stripes' ? acc : main;
    if (c.face === 'ruff') for (const s of sides) { const X = hx - sa * R * .42 + s * cos(a) * R * .72, near = cos(s * 1.3 + a) > 0; g.fill(poly([[X - R * .55, hy - R * .1], [X + R * .5, hy - R * .1], [X + R * .42, hy + R * .8], [X - sa * R * .1, hy + R * 1.15], [X - R * .12, hy + R * .85], [X - sa * R * .55, hy + R * 1.05]]), near ? acc : dim(acc)); }
    if (c.face === 'bell') g.fill(tube([[hx - sa * R * .1, hy + R * .6], [hx - sa * R * .2 - p.tail * .3, hy + R * .6 + 5 * z]], 1.7 * z, .8 * z), main);
    g.fill(ell(hx, hy, R, R * .9), main, { depth: R > 4 ? 2 : 1, shine: true });
    const face = g.m.slice();
    g.fill(tube([[hx + sa * R * .35, hy + R * .2], [sx, hy + drop]], R * .6, pigsty ? R * .46 : c.face === 'bell' ? R * .62 : max(1.2, R * lerp(.46, .34, c.snout))), muzzle, { line: main });
    if (shock || mad) g.dot(hx + sa * (R * .7 + sn * .5), hy + drop + R * .42, 3, shock ? 2 : 1, ink);
    if (c.face === 'teeth') g.dot(sx - sa * 1.1, hy + drop + max(1.8, R * .52), 2, 2, white[1]);
    if (c.face === 'beard') g.fill(poly([[sx - sa * sn - 1.4, hy + drop + R * .3], [sx - sa * 1 + 1, hy + drop + R * .35], [sx - sa * sn * .6, hy + drop + R * .3 + 5.4 * z]]), white);
    const N = cloth(c.nose === 'red' ? 'red' : c.nose === 'pink' ? 'pink' : 'black'), ny = hy + drop - R * .1 - p.sniff * .8;
    if (pigsty) { g.fill(ell(sx + sa * R * .3, ny + .4, R * .34, R * .46), N); g.dot(sx + sa * R * .34, ny + .5, 2, 1, N[3]); } else g.fill(ell(sx + sa * R * .28, ny, c.nose === 'red' ? 1.9 * max(1, z) : 1.35 * max(.9, z), c.nose === 'red' ? 1.8 * max(1, z) : 1.25 * max(.9, z)), N, { shine: c.nose === 'red' });
    const darkFace = darkColour(FUR[c.color] || c.color);
    for (const s of [-1, 1]) {
      const t = s * .62; if (cos(t + a) < .12) continue; const X = on(t, .82) + sa * R * .3, ey = hy - R * .14;
      if (darkFace && p.face !== 'blink' && !shock && c.eyes !== 'round') g.dot(X, ey, 3, 3, main[0], face);
      if (p.face === 'blink') g.dot(X, ey + .5, 2, 1, darkFace ? main[0] : ink, face);
      else if (shock || c.eyes === 'round') { g.stamp(X, ey, R > 4.2 ? ['.ww.', 'wwww', 'wwww', '.ww.'] : ['www', 'www', 'www'], { w: white[1] }); g.dot(X + (shock ? 0 : D * .5), ey + .3, shock ? 1 : 2, shock ? 1 : 2, ink); }
      else if (c.eyes === 'beady') { g.dot(X, ey, 2, 2, mad ? cloth('red')[1] : ink); g.dot(X - .5, ey - .5, 1, 1, mad ? cloth('yellow')[0] : white[1]); }
      else {
        g.dot(X, ey, R > 3.6 ? 2 : 1, 2, ink);
        if (darkFace && R > 3.6) g.dot(X - .5, ey - .5, 1, 1, white[1]);
      }
      if (mad) g.dot(X, ey - 1.6, 3, 1, ink);
    }
    for (const s of sides) if (cos(s * .95 + a) >= .25) { if (c.horns !== 'none' && s === sides[1]) horn(s); ear(s); }
    g.outline(c.outline);
    if (c.face === 'whiskers' || c.face === 'teeth') for (const q of [-1, 1]) for (let k = 1; k < 4; k++) { const Y = hy + drop + 1 + q * (1.4 + k * .5), e = g.toCell(sx - sa * .6 - D * k * .9, Y); if (flat && Y > -1.5) continue; g.set(round(e[0]), round(e[1]), c.color === 'white' || c.color === 'cream' ? main[2] : white[1]); }
  }
  const graze = c => c.neck > .4, hoofed = c => c.horns !== 'none' || c.ears === 'leaf' || c.tail === 'curl';

  const WIDE = 160; let wide; const cells = new Map();                           // big animals get a bigger frame, with the feet at half the width and three quarters down
  /** How large a frame this animal needs so that nothing is cut off in any move: 96, or 160 for the really big ones. */
  function animalCell(config) {
    const c = normalizeAnimal(config), { name, seed, ...look } = c, key = JSON.stringify(look); let n = cells.get(key); if (n) return n;
    const M = measureAnimal(c); n = CELL;
    if (M.len + M.rr * 2 + M.neck + M.R * 3 + M.sn + M.L > 48) for (const [a, f] of [['sit', 0], ['sit', 5], ['flip', 0], ['flip', 1], ['flip', 3], ['idle', 0], ['run', 1], ['run', 2], ['run', 5], ['jump', 2], ['jump', 5], ['fly', 1], ['fly', 5]]) {
      const px = new Uint32Array(animalPixels(c, a, f, 1, WIDE / 2, WIDE * .75, 0, null, WIDE).buffer), x0 = WIDE / 2 - 46, y0 = WIDE * .75 - 70;
      for (let y = 0; y < WIDE && n === CELL; y++) for (let x = 0; x < WIDE; x++) if (px[y * WIDE + x] && (x < x0 || x > x0 + 91 || y < y0 || y > y0 + 91)) { n = WIDE; break; }
      if (n === WIDE) break;
    }
    if (cells.size > 200) cells.clear(); cells.set(key, n); return n;
  }
  function animalPixels(config, anim, frame, dir, ox, oy, turn = 0, tweak, cell = CELL) {
    const c = normalizeAnimal(config), n = AANIMS[anim].frames, p = animalPose(c, anim, ((floor(frame) % n) + n) % n, dir); if (tweak) Object.assign(p, tweak);
    const g = cell === CELL ? shared : wide && wide.n === cell ? wide : (wide = new Raster(cell)); paintAnimal(g, c, p, ox, oy, turn); return new Uint8ClampedArray(g.px.buffer.slice(0));
  }
  function bakeAnimal(config, { columns = 16 } = {}) {
    const c = normalizeAnimal(config), v = animalSpeeds(c), list = [], animations = {}, anims = [], N = animalCell(c), pt = { x: .5, y: .75 };
    for (const anim in AANIMS) for (const [side, dir] of [['right', 1], ['left', -1]]) {
      const A = AANIMS[anim], key = anim + '-' + side; animations[key] = [];
      for (let i = 0; i < A.frames; i++) { const id = `${key}-${String(i).padStart(2, '0')}`; list.push([id, anim, i, dir]); animations[key].push(id); }
      anims.push({ key, frameRate: anim === 'walk' || anim === 'run' ? round(animalCadence(c, v[anim], anim === 'run') * 10) / 10 : A.fps, repeat: A.loop ? -1 : 0, frames: animations[key] });
    }
    const rows = Math.ceil(list.length / columns), canvas = makeCanvas(columns * N, rows * N), ctx = canvas.getContext('2d'), frames = {};
    list.forEach(([id, anim, i, dir], n) => {
      const x = n % columns * N, y = floor(n / columns) * N; ctx.putImageData(new ImageData(animalPixels(c, anim, i, dir, N / 2, N * .75, 0, null, N), N, N), x, y);
      frames[id] = { frame: { x, y, w: N, h: N }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: N, h: N }, sourceSize: { w: N, h: N }, pivot: pt, anchor: pt };
    });
    return { canvas, atlas: { frames, animations, meta: { app: 'PixelFolk', version: '1.12', image: 'character.png', format: 'RGBA8888', size: { w: canvas.width, h: canvas.height }, scale: '1', anims, speeds: v, jump: CJUMP, character: c } } };
  }
  /** A live animal. Works like Actor and Critter; sit() makes it stand up and sniff, flip() knocks it onto its back. */
  class Animal {
    constructor(config, opts = {}) { this.dir = opts.dir || 1; this.turn = this.dir; this.state = 'idle'; this.frame = 0; this.time = opts.time || 0; this.phase = 0; this.landing = 0; this.flipped = 0; this.sitting = 0; this.low = false; this.agitated = false; this.crouched = false; this.angle = 0; this.face = null; this.canvas = makeCanvas(CELL, CELL); this.setConfig(config); }
    setConfig(config) { this.config = normalizeAnimal(config); this.cache = new Map(); this.key = ''; const m = measureAnimal(this.config); this.width = m.width; this.height = this.crouchHeight = m.height; this.speeds = animalSpeeds(this.config); this.cell = animalCell(this.config); if (this.canvas.width !== this.cell) this.canvas.width = this.canvas.height = this.cell; }
    get pace() { return this.agitated ? this.speeds.run : this.speeds.walk; }
    flip(seconds = 2) { this.flipped = seconds; }
    sit(seconds = 1.5) { this.sitting = seconds; }
    update(dt, { vx = 0, vy = 0, grounded = true, flying = false, agitated = this.agitated } = {}) {
      this.agitated = !!agitated; if (abs(vx) > 3) this.dir = vx > 0 ? 1 : -1; this.turn += clamp(this.dir - this.turn, -dt * 14, dt * 14); this.time += dt; this.flipped = max(0, this.flipped - dt); this.sitting = max(0, this.sitting - dt);
      const was = this.state, { walk, run } = this.speeds;
      if (this.flipped) this.state = 'flip'; else if (flying) this.state = 'fly'; else if (!grounded) this.state = vy < -50 ? 'rise' : vy < 50 ? 'peak' : 'drop';
      else { if (['rise', 'peak', 'drop'].includes(was)) this.landing = .12; this.landing = max(0, this.landing - dt); this.state = this.landing && abs(vx) < 30 ? 'land' : abs(vx) > (walk + run) / 2 * (was === 'run' ? .85 : 1) ? 'run' : abs(vx) > 3 ? 'walk' : this.low ? 'crouch' : this.sitting ? 'sit' : 'idle'; }
      if (this.state !== was) this.time = 0; const t = this.time, A = AANIMS[this.state];
      if (this.state === 'walk' || this.state === 'run') { this.phase = (this.phase + animalCadence(this.config, vx, this.state === 'run') * dt) % 8; this.anim = this.state; this.frame = floor(this.phase); }
      else if (A) { this.anim = this.state; this.frame = floor(t * A.fps) % A.frames; } else { const q = CJUMP[this.state]; this.anim = 'jump'; this.frame = q[floor(t * 12) % q.length]; }
    }
    render() {
      if (!this.anim) this.update(0); const spin = abs(this.turn) < .99 && this.state !== 'flip', a = round(this.angle / (PI / 16)) * (PI / 16), mood = this.face || (this.agitated && this.state !== 'flip' ? 'mad' : ''), key = [this.anim, this.frame, this.dir, spin ? round(this.turn * 4) : '', mood, a].join();
      if (key !== this.key) { let img = this.cache.get(key); if (!img) { const p = { ...(spin ? { yaw: this.turn * 1.12, headYaw: this.turn * .92 } : null), ...(mood ? { face: mood } : null) }; img = new ImageData(animalPixels(this.config, this.anim, this.frame, this.dir, this.cell / 2, this.cell * .75, a, p, this.cell), this.cell, this.cell); if (this.cache.size > 300) this.cache.clear(); this.cache.set(key, img); } this.canvas.getContext('2d').putImageData(img, 0, 0); this.key = key; }
      return this.canvas;
    }
    draw(ctx, x, y, { scale = 1 } = {}) { ctx.imageSmoothingEnabled = false; ctx.drawImage(this.render(), round(x - this.cell / 2 * scale), round(y - this.cell * .75 * scale), this.cell * scale, this.cell * scale); }
  }

  // ================================================================== flyers
  // Birds and bats: an egg-shaped body on two legs, a beak or a snout, a tail, and wings that fold, flap and glide.

  const FEATHER = { ...FUR, red: '#e0562f', yellow: '#f0c23c', green: '#5d9a4a', teal: '#2f7f88', silver: '#b7b2c2' };
  const BOPTIONS = {
    color: Object.keys(FEATHER), accent: Object.keys(FEATHER), wingColor: Object.keys(FEATHER), beakColor: OPTIONS.topColor, legColor: OPTIONS.topColor,
    pattern: ['plain', 'belly', 'breast', 'hood', 'head', 'pied'], wings: ['round', 'fingers', 'skin'], tail: ['short', 'fan', 'long', 'wedge', 'none'],
    beak: ['thin', 'cone', 'stout', 'hooked', 'snout'], top: ['plain', 'crest', 'tufts', 'ears'], face: ['plain', 'stern', 'shaggy'], eyes: ['dot', 'round', 'beady', 'gold'], gait: ['walk', 'hop'], outline: OPTIONS.outline
  };
  const BRANGE = { size: [.6, 1.6], length: [0, 1], belly: [0, 1], legs: [0, 1], neck: [0, 1], stance: [0, 1], head: [0, 1], bill: [0, 1], span: [0, 1], pace: [0, 1], rush: [0, 1] };
  const BBASE = { kin: 'bird', name: 'Bird', size: 1, length: .5, belly: .4, legs: .35, neck: .15, stance: .45, head: .4, bill: .4, span: .5, pace: .4, rush: .5, color: 'brown', accent: 'cream', wingColor: 'brown', beakColor: 'black', legColor: 'black',
    pattern: 'plain', wings: 'round', tail: 'short', beak: 'stout', top: 'plain', face: 'plain', eyes: 'dot', gait: 'walk', outline: 'ink' };
  const birds = {
    eagle: { name: 'Eagle', size: 1.4, length: .62, belly: .46, legs: .2, neck: .2, stance: .62, head: .36, bill: .62, span: .95, pace: .3, rush: .7, color: 'brown', accent: 'white', wingColor: 'brown', beakColor: 'yellow', legColor: 'yellow', pattern: 'head', wings: 'fingers', tail: 'fan', beak: 'hooked', face: 'stern', eyes: 'gold' },
    robin: { name: 'Robin', size: 1.2, length: .3, belly: .62, legs: .42, neck: 0, stance: .5, head: .6, bill: .22, span: .22, pace: .5, rush: .6, color: 'brown', accent: 'red', wingColor: 'brown', beakColor: 'black', legColor: 'brown', pattern: 'breast', tail: 'short', beak: 'thin', eyes: 'beady', gait: 'hop' },
    crow: { name: 'Crow', size: 1.3, length: .55, belly: .46, legs: .42, neck: .12, stance: .34, head: .4, bill: .5, span: .6, pace: .45, rush: .6, color: 'silver', accent: 'grey', wingColor: 'black', pattern: 'hood', wings: 'fingers', tail: 'fan', beak: 'stout', eyes: 'beady' },
    magpie: { name: 'Magpie', size: 1.3, length: .42, belly: .42, legs: .5, neck: .1, stance: .36, head: .42, bill: .38, span: .42, pace: .55, rush: .6, color: 'black', accent: 'white', wingColor: 'teal', pattern: 'pied', tail: 'long', beak: 'stout', eyes: 'beady' },
    raven: { name: 'Raven', size: 1.45, length: .6, belly: .42, legs: .36, neck: .22, stance: .42, head: .42, bill: .72, span: .78, pace: .35, rush: .6, color: 'black', accent: 'dark', wingColor: 'black', pattern: 'plain', wings: 'fingers', tail: 'wedge', beak: 'stout', face: 'shaggy', eyes: 'beady' },
    bat: { name: 'Bat', size: 1.35, length: .22, belly: .4, legs: .08, neck: 0, stance: .8, head: .56, bill: .1, span: .72, pace: .2, rush: .6, color: 'brown', accent: 'pink', wingColor: 'dark', legColor: 'brown', pattern: 'plain', wings: 'skin', tail: 'none', beak: 'snout', top: 'ears', eyes: 'round' }
  };
  for (const k in birds) birds[k] = Object.freeze({ ...BBASE, ...birds[k] });
  function normalizeBird(c) {
    const o = { ...BBASE, ...c, kin: 'bird' };
    for (const k in BOPTIONS) if (!BOPTIONS[k].includes(o[k]) && !(/olor$|^accent$/.test(k) && /^#[0-9a-f]{6}$/i.test(o[k]))) o[k] = BBASE[k];
    for (const k in BRANGE) o[k] = clamp(+o[k] || 0, ...BRANGE[k]);
    o.name = String(o.name).slice(0, 40); return o;
  }
  /** A new bird or bat; give a species to get a variation on it. */
  function randomBird(seed = Math.random().toString(36).slice(2, 8), species) {
    const r = rng('bird' + seed), pick = a => a[floor(r() * a.length)], base = birds[species || pick(Object.keys(birds))], o = { ...base, seed: String(seed) }, bat = base.wings === 'skin';
    for (const k in BRANGE) o[k] = clamp(base[k] + (r() - .5) * (species ? .2 : .5), ...BRANGE[k]);
    if (!species) {
      o.color = pick(BOPTIONS.color); o.accent = pick(BOPTIONS.accent.filter(k => k !== o.color)); o.wingColor = r() < .5 ? o.color : pick(BOPTIONS.wingColor);
      o.name = pick(['Pip', 'Sot', 'Vips', 'Titt', 'Storm', 'Kaia', 'Tass', 'Perle', 'Svarten', 'Flaks', 'Rusk', 'Vinge']);
      if (bat) { if (r() < .4) o.pattern = pick(['belly', 'breast', 'head']); }
      else { for (const k of ['pattern', 'tail', 'gait', 'eyes']) if (r() < .6) o[k] = pick(BOPTIONS[k].filter(v => v !== 'none')); if (r() < .6) o.beak = pick(['thin', 'cone', 'stout', 'hooked']); if (r() < .4) o.top = pick(['crest', 'tufts']); if (r() < .7) o.beakColor = pick(['yellow', 'orange', 'black', 'grey', 'red']); if (r() < .7) o.legColor = pick(['yellow', 'orange', 'black', 'brown', 'pink']); }
    }
    return normalizeBird(o);
  }
  function measureBird(c) {
    const z = c.size, rr = lerp(3.5, 7.2, c.belly) * z, len = lerp(3, 10, c.length) * z, L = lerp(1.6, 8.5, c.legs) * z, neck = lerp(0, 7, c.neck) * z, R = max(2.6, lerp(2.9, 6, c.head) * z), bk = max(1.6, lerp(1.4, 6.4, c.bill) * z), span = lerp(10, 23, c.span) * z, st = lerp(.1, 1.1, c.stance);
    const hb = L + rr * .72 + sin(st) * len * .3;
    return { z, rr, len, L, neck, R, bk, span, st, hb, width: round(len + rr * 1.5), height: round(hb + sin(st) * len * .5 + rr * .5 + neck + R * 1.7) };
  }
  function birdSpeeds(config) {
    const c = normalizeBird(config), distance = birdStride(c);
    const walk = perSecond(distance, lerp(7, 16, c.pace)), run = perSecond(distance, lerp(17, 24, c.rush));
    return { crawl: walk, walk, run, fly: round(lerp(70, 165, c.rush)) };
  }
  const flapRate = c => BANIMS.fly.fps * clamp(1.45 - measureBird(c).span / 45, .8, 1.5);
  const birdReach = M => M.L * .48 + 1.6;
  function birdStride(c) {
    const M = measureBird(c);
    return c.gait === 'hop' ? (M.L * .9 + M.rr * .5 + 3) * 2.6 : 2 * birdReach(M) * sin(1.12) / .58;
  }
  const birdCadence = (c, speed) => frameRate(birdStride(c), speed);

  const BANIMS = {
    idle: { frames: 48, fps: 8, loop: true }, walk: { frames: 8, fps: 10, loop: true }, jump: { frames: 8, fps: 12, loop: false },
    fly: { frames: 8, fps: 14, loop: true }, glide: { frames: 8, fps: 6, loop: true }, dive: { frames: 4, fps: 12, loop: true },
    peck: { frames: 12, fps: 10, loop: true }, call: { frames: 12, fps: 9, loop: true },
    hang: { frames: 24, fps: 7, loop: true },    // bats only: feet up, wings wrapped round
    flip: { frames: 8, fps: 12, loop: true }
  };
  const birdAnims = c => Object.keys(BANIMS).filter(a => a !== 'hang' || c.wings === 'skin');
  function birdPose(c, anim, f, dir) {
    const n = BANIMS[anim].frames, u = f / n, w = sin(u * TAU), M = measureBird(c), z = M.z, bat = c.wings === 'skin';
    const p = { yaw: 1.12 * dir, headYaw: .95 * dir, pitch: 0, bob: 0, legs: [{ f: 0, h: 0 }, { f: 0, h: 0 }], wing: null, shrug: 0, tail: 0, spread: 0, open: 0, dip: 0, push: 0, ear: 0, face: 'calm', air: false, flipped: false, angle: 0, hang: false };
    const flap = k => ({ a: [1.05, .75, .2, -.45, -.75, -.5, .15, .8][k], b: [1.25, 1.15, .8, .1, -.9, -1.15, -.75, .35][k], s: [.1, .05, 0, 0, .1, .45, .6, .35][k] });
    if (anim === 'idle') {                                                   // birds look about in quick jerks
      p.headYaw = track([[0, .95], [9, .95], [10, .2], [16, .2], [17, -.75], [22, -.75], [23, .95], [48, .95]], f) * dir; if ([4, 13, 27, 40].includes(f)) p.face = 'blink';
      p.tail = [6, 7, 30, 31].includes(f) ? 1 : 0; p.shrug = f > 33 && f < 38 ? (f % 2 ? 1.4 : .6) : 0; p.push = [28, 29, 30].includes(f) ? .6 : 0; p.bob = sin(u * TAU * 3) > .5 ? .5 : 0; p.ear = [8, 9, 25, 43].includes(f) ? 1 : 0;
    }
    if (anim === 'walk') {
      if (c.gait === 'hop') { const k = [0, 0, 1, 1.7, 1.7, 1, 0, 0][f]; p.bob = k ? -k * (1.2 + M.L * .22) : f === 0 || f === 7 ? .9 : .4; p.legs = [0, 1].map(i => ({ f: k ? -1.4 * z : .6 * z, h: k ? k * (1.2 + M.L * .22) - .4 : 0 })); p.tail = k ? -.6 : .8; p.pitch = k ? .08 : -.06; }
      else { const A = birdReach(M); p.legs = [0, .5].map(o => { const q = (u + o) % 1; return q < .58 ? { f: lerp(A, -A, q / .58), h: 0 } : { f: -cos((q - .58) / .42 * PI) * A, h: sin((q - .58) / .42 * PI) * (M.L * .3 + 1) }; }); p.bob = abs(w) * .7; p.push = [1, .5, -.2, -.6, 1, .5, -.2, -.6][f]; p.tail = w * .4; if (bat) p.shrug = abs(w) * 2; }
    }
    if (anim === 'fly' || anim === 'glide') { p.yaw = (bat ? .42 : .92) * dir; p.headYaw = (bat ? .5 : .95) * dir; }
    if (anim === 'fly') { p.air = true; p.wing = flap(f); // The body and tail follow the downstroke with a delay.
      p.bob = cos((u - .1) * TAU) * 1.7 * z;
      p.pitch = .06 * w; p.tail = -.2 + .38 * w; p.spread = .4 + .2 * w; p.ear = .5; }
    if (anim === 'glide') { p.air = true; p.wing = { a: .2 + w * .07, b: .3 + w * .1, s: .05 }; p.bob = w * .8; p.pitch = .05 * cos(u * TAU); p.tail = -.2 * w; p.spread = 1; }
    if (anim === 'dive') { p.air = true; p.pitch = -.95; p.wing = { a: .75, b: .35 + (f % 2) * .08, s: 1.5, k: .72 }; p.bob = f % 2 * .5; p.ear = 1; }
    if (anim === 'jump') {
      const k = ['crouch', 'crouch', 'rise', 'rise', 'peak', 'drop', 'land', 'land'][f];
      if (k === 'crouch') { p.bob = M.L * .3 + .6; p.shrug = 1; } else if (k === 'land') { p.bob = f === 6 ? M.L * .35 + .6 : .4; p.shrug = f === 6 ? 2 : .8; p.tail = 1; }
      else { p.air = true; p.wing = k === 'rise' ? flap(f === 2 ? 1 : 4) : k === 'peak' ? flap(0) : { a: .6, b: .75, s: 0 }; p.pitch = k === 'rise' ? .25 : .1; p.spread = k === 'drop' ? 1 : .5; }
    }
    if (anim === 'peck') { p.dip = track([[0, 0], [2, .75], [3, 1], [4, .72], [5, 1], [6, .72], [7, 1], [9, .2], [10, 0], [12, 0]], f); p.pitch = -p.dip * .55; p.tail = -p.dip; p.headYaw = (f === 10 || f === 11 ? .4 : .95) * dir; p.open = f === 6 ? .5 : 0; }
    if (anim === 'call') { const o = [0, .4, 1, 1, .3, 1, 1, .3, 0, 0, 0, 0][f]; p.open = o; p.pitch = o * .16; p.push = o * .9; p.tail = -o; p.shrug = o > .9 ? 1.2 : 0; p.up = o; if (f === 9) p.face = 'blink'; p.ear = o; }
    if (anim === 'hang') { p.hang = true; p.angle = w * .05; p.headYaw = track([[0, .9], [7, .9], [8, -.2], [13, -.2], [14, .9], [24, .9]], f) * dir; if (f === 4 || f === 5 || f === 18) p.face = 'blink'; p.ear = f === 9 || f === 10 ? 1 : 0; p.shrug = f > 19 && f < 23 ? f % 2 * 1.2 : 0; }
    if (anim === 'flip') { p.flipped = p.air = true; p.angle = sin(u * TAU * 2) * .12; p.face = 'shock'; p.open = .8; p.wing = { a: -.5 + sin(u * TAU * 2) * .25, b: -.2 + cos(u * TAU * 2) * .3, s: .1, k: .7 }; p.legs = [0, 1].map(i => ({ f: sin(u * TAU * 2 + i * 2.2) * 1.8, h: cos(u * TAU * 2 + i * 2.2) * 1.2 })); p.ear = -1; }
    return p;
  }

  function paintBird(g, c, p, ox, oy, turn) {
    const M = measureBird(c), { z, rr, len, L, R, bk, span } = M, sy = sin(p.yaw), cy = cos(p.yaw), D = sy >= 0 ? 1 : -1, P = (f, s) => f * sy + s * cy, flat = !p.flipped && !turn && !p.hang, snap = flat ? round : v => v;
    const col = n => ramp(FEATHER[n] || n), main = col(c.color), acc = col(c.accent), wcol = col(c.wingColor), bill = cloth(c.beakColor), shin = cloth(c.legColor), white = cloth('white'), pale = col('cream'), dim = r => [r[1], r[2], r[2], r[3]], deep = r => [r[2], mix32(r[2], r[3]), r[3], r[3]];
    const bat = c.wings === 'skin', head = c.pattern === 'hood' ? wcol : c.pattern === 'head' ? acc : main;
    if (p.flipped) { const h = rr; g.begin(ox + sin(turn) * h, oy - cos(turn) * h, turn + PI + p.angle, -M.hb); } else g.begin(ox, oy, turn + p.angle, 0);
    if (flat && !p.air) g.low = g.n;
    const st = p.air && !p.flipped ? (bat ? .95 : lerp(M.st, .12, .85)) + p.pitch : M.st + p.pitch, C = [0, snap(-M.hb + p.bob)], cs = cos(st), sn = sin(st);
    const rump = [C[0] - P(cs * len * .5, 0), C[1] + sn * len * .5], chest = [C[0] + P(cs * len * .5, 0), C[1] - sn * len * .5], r0 = rr * .72;
    const at = (t, q) => [lerp(rump[0], chest[0], t) + P(sn * q, 0), lerp(rump[1], chest[1], t) + cs * q];   // t along the spine, q towards the belly
    const inv = (x, y) => { const X = (x - rump[0]) * D, Y = y - rump[1], k = max(.35, abs(sy)); return [(X / k * cs - Y * sn) / len, X / k * sn + Y * cs]; };

    // head
    const na = p.air ? lerp(st, .2, .5) : lerp(1.15, .75, 1 - c.stance) + p.pitch * .4, nk = M.neck * (p.air ? .7 : 1) + rr * .52 + R * .5;
    let hx = chest[0] + P(cos(na) * nk + p.push * 1.5 * z, 0), hy = chest[1] - sin(na) * nk;
    if (p.dip) { hx = lerp(hx, chest[0] + P(rr * .7 + M.neck + R * .6, 0), p.dip); hy = lerp(hy, -(bk * .75 + R * .55), p.dip); }
    hx = snap(hx); hy = snap(hy); const a = p.headYaw, sa = sin(a), on = (t, k = .9) => hx + sin(t + a) * R * k; g.head = g.toCell(hx, hy);

    // tail
    const tl = { short: 4.6, fan: 6.2, wedge: 7.4, long: 14.5, none: 0 }[c.tail] * z, ta = st * .62 + p.tail * .22 - (p.air ? .05 : 0), tv = [-cos(ta), sin(ta)], tb = at(.04, -rr * .12), te = k => [tb[0] + P(tv[0] * k, 0), tb[1] + tv[1] * k], tcol = c.pattern === 'head' ? acc : c.pattern === 'pied' || c.pattern === 'hood' ? wcol : main, fanW = 1 + p.spread * .5;
    const tail = () => {
      if (!tl) return; const n = [-tv[1] * D, tv[0] * D].map(v => v), e = te(tl), m = te(tl * .6), B = te(-rr * .3), off = (q, k) => [q[0] + n[0] * k, q[1] - abs(n[1]) * k];
      const w0 = rr * .42, w1 = { short: 1.5, fan: 2.6, wedge: 2.9, long: 1.35 }[c.tail] * z * fanW, pts = c.tail === 'wedge' ? [off(B, w0), off(m, w1), off(e, .5), off(e, -.5), off(m, -w1), off(B, -w0)] : c.tail === 'long' ? [off(B, w0), off(te(tl * .45), w1 * 1.1), off(e, w1 * .6), off(te(tl * .86), -w1 * .8), off(te(tl * .4), -w1), off(B, -w0)] : [off(B, w0), off(e, w1), off(te(tl * 1.06), 0), off(e, -w1), off(B, -w0)];
      g.fill(any(poly(pts), tube([B, te(tl * .9)], .8 * z)), tcol, { shine: c.tail === 'long' });
    };
    if (c.pattern === 'pied' && c.tail === 'long' || !bat) tail();

    // legs
    const lr = max(.62, .62 * z), hip = at(.36, rr * .5), leg = i => {
      const far = i === 1, s = (far ? 1 : -1) * D, q = p.legs[i], k = far ? dim(shin) : shin; let x0 = hip[0] + P(0, s * rr * .32), y0 = hip[1], x1, y1;
      if (p.flipped) { x1 = x0 + P(q.f, 0); y1 = y0 + L * .7 + 2 + q.h; }
      else if (p.air) { const b = at(.1, rr * .7); x1 = b[0] - P((1.5 + L * .35) * cos(st), 0) + s * cy; y1 = b[1] + 1.2 * z + (far ? -.6 : 0); }
      else { x1 = snap(x0) + P(q.f, 0); y1 = -.6 - q.h - (far && flat ? 1 : 0); }
      const kx = (x0 + x1) / 2 - P(p.air ? 0 : L * .12, 0), ky = (y0 + y1) / 2;
      if (!bat || L > 3 * z) g.fill(tube([[x0, y0 - 1], [lerp(x0, kx, .7), lerp(y0, ky, .7)]], rr * .34, lr + .3), far ? dim(main) : main);
      g.fill(tube([[kx, ky], [x1, y1]], lr), k, { line: false });
      const claw = c.beak === 'hooked' ? 1.25 : 1; g.fill(any(tube([[x1 - P(1.5 * z * claw, 0), y1], [x1 + P(2.5 * z * claw, 0), y1]], lr * claw), p.air ? tube([[x1, y1], [x1 - P(1 * z, 0), y1 + 1.6 * z]], lr) : ell(x1, y1, .6, .6)), k, { line: false });
    };

    // wings, open: worked out in depth, so the far one rises ahead of the body and the near one sweeps in front of it
    const S = bat ? at(.7, 0) : at(.74, -rr * .34), W = p.wing, feather = (near, w) => {
      const u = near ? 1 : -1, K = span * (w.k || 1), l1 = cos(w.a) * K * .44, h1 = sin(w.a) * K * .44, l2 = l1 + cos(w.b) * K * .56, h2 = h1 + sin(w.b) * K * .56, ch = len * .5 + rr * .95, q = (f, l, h) => bat ? [S[0] - u * D * (l * .96 + rr * .25), S[1] - h * .95 - f * (p.flipped ? .6 : .92)] : [S[0] + P(f * cs, 0) - u * D * cy * l, S[1] - h - f * sn + u * .34 * l];
      const back = w.s * ch, cw = near ? wcol : dim(wcol), tip = q(-ch * .15 - (bat ? 0 : back), l2, h2), wr = q(ch * .34 - back * .2, l1, h1), root = q(ch * .3, 0, 0), in_ = q(-ch * .72, 0, 0), mid = q(-ch * .74 - back * .7, l1, h1), out = q(-ch * .66 - back, (l1 + l2) / 2, (h1 + h2) / 2);
      const far2 = (x, y) => { const dx = tip[0] - root[0], dy = tip[1] - root[1]; return ((x - root[0]) * dx + (y - root[1]) * dy) / (dx * dx + dy * dy || 1); };
      if (bat) {                                                             // skin between long fingers, cut out along the edge
        const dipTo = (A, B, k) => [lerp((A[0] + B[0]) / 2, S[0], k), lerp((A[1] + B[1]) / 2, S[1], k)], e1 = q(-ch * .72, lerp(l1, l2, .58), lerp(h1, h2, .58)), e2 = q(-ch * .95, l1 * .72, h1 * .72), e3 = q(-ch * .7, 0, 0);
        g.fill(poly([root, wr, tip, dipTo(tip, e1, .16), e1, dipTo(e1, e2, .2), e2, dipTo(e2, e3, .16), e3, in_]), cw, { depth: 1 });
        for (const e of [tip, e1, e2]) g.fill(tube([wr, [lerp(wr[0], e[0], .9), lerp(wr[1], e[1], .9)]], .55), deep(cw), { flat: true, line: false });
        g.fill(tube([root, wr, tip], .75 * max(1, z), .5), near ? main : dim(main), { flat: true, line: false }); g.dot(wr[0] + D, wr[1] - 1, 1, 2, near ? main[1] : main[2]); return;
      }
      const shapes = [poly([root, wr, tip, out, mid, in_]), tube([root, wr], rr * .22)];
      if (c.wings === 'fingers') for (let k = 0; k < 4; k++) { const b = q(-ch * (.02 + k * .2) - back, lerp(l1, l2, .78 - k * .05), lerp(h1, h2, .78 - k * .05)), e = q(-ch * (.1 + k * .3) - back * 1.25, lerp(l1, l2, 1.28 - k * .13), lerp(h1, h2, 1.3 - k * .15)); shapes.push(tube([b, e], 1.15 * z, .75)); }
      else shapes.push(tube([wr, [lerp(wr[0], tip[0], .92), lerp(wr[1], tip[1], .92)]], 1.5 * z, 1.2 * z));
      g.fill(any(...shapes), (x, y) => { const t = far2(x, y); return c.pattern === 'pied' ? (t > .58 && t < 1 ? acc : t < .2 ? acc : cw) : t > .6 ? deep(cw) : cw; }, { line: cw, depth: 1, shine: near });
      if (K > 13) for (const t of [.3, .5]) { const A = [lerp(root[0], tip[0], t), lerp(root[1], tip[1], t)], B = [lerp(in_[0], out[0], t), lerp(in_[1], out[1], t)]; g.fill(tube([[lerp(A[0], B[0], .55), lerp(A[1], B[1], .55)], [lerp(A[0], B[0], .92), lerp(A[1], B[1], .92)]], .5), deep(cw), { flat: true, line: false }); }
    };
    if (W) feather(false, W);
    leg(1); leg(0);

    // body and neck
    const body = any(tube([rump, chest], r0, rr), tube([chest, [hx - sa * R * .2, hy + R * .15]], rr * .74, max(2, R * .72)));
    const skin = (x, y) => {
      const [t, q] = inv(x, y), low = y > C[1] + rr * .3;
      if (c.pattern === 'belly') return q > rr * .2 && t < 1.2 || q > rr * .45 ? acc : main;
      if (c.pattern === 'breast') return t > .62 && q > -rr * .25 || t > 1.05 && (x - hx) * D > -R * .35 ? acc : q > rr * .12 ? pale : main;
      if (c.pattern === 'hood') return t > 1.16 - max(0, q) / rr * .3 ? wcol : main;
      if (c.pattern === 'head') return t > 1.15 ? acc : main;
      if (c.pattern === 'pied') return q > rr * .05 && t < .95 ? acc : main;
      return main;
    };
    g.fill(body, skin, { line: main, depth: rr > 4.5 ? 2 : 1, shine: true });
    if (c.face === 'shaggy') { const X = lerp(chest[0], hx, .75) + P(rr * .42, 0), Y = lerp(chest[1], hy, .6) + R * .5; g.fill(poly([[X - D * 2 * z, Y - 1.6 * z], [X + D * 1.8 * z, Y - 1.4 * z], [X + D * 1.5 * z, Y + 2.4 * z], [X + D * .3 * z, Y + .9 * z], [X - D * .2 * z, Y + 3.4 * z], [X - D * 1.3 * z, Y + 1.2 * z]]), deep(main)); }

    // wing, folded along the side
    if (!W) {
      const lift = p.shrug, top = at(bat ? .92 : .78, -rr * .22), A = [top[0], top[1] - lift * .5];
      if (bat) {                                                             // arms crossed over the belly like a coat
        const el = at(1.15, rr * .1), lo = at(-.7, -rr * .1), fr = at(.8, rr * (p.hang ? 1.1 : .85)), ft = at(-.35, rr * (p.hang ? 1 : .8));
        g.fill(poly([[el[0], el[1] - 1.5 - lift], [fr[0], fr[1]], [ft[0], ft[1]], [lo[0], lo[1] + 1.2 * z], [lerp(lo[0], el[0], .4) - P(rr * (.55 + lift * .15), 0), lerp(lo[1], el[1], .4) - lift * .4]]), wcol, { shine: true });
        g.fill(tube([[el[0], el[1] - 1 - lift], [lerp(el[0], ft[0], .9), lerp(el[1], ft[1], .9)]], .5), deep(wcol), { flat: true, line: false }); g.dot(el[0], el[1] - 2.2 - lift, 1, 2, main[1]);
      } else {
        const wl = len * .8 + rr * .5 + span * .2, b = at(.35, -rr * .02), v = [-cos(st * .8), sin(st * .8)], E = [A[0] + P(v[0] * wl, 0), A[1] + v[1] * wl - lift * .9], shp = tube([[A[0] - P(rr * .12, 0), A[1] + rr * .42], [lerp(b[0], E[0], .25), lerp(b[1], E[1], .25) + rr * .12 - lift * .3], E], rr * .5, .9 * z);
        g.fill(shp, (x, y) => { const t = shp.u(x, y); return c.pattern === 'pied' && t < .34 && inv(x, y)[1] < rr * .2 ? acc : t > .62 ? deep(wcol) : wcol; }, { line: wcol, shine: true });
        if (rr > 4) { const m = [lerp(b[0], E[0], .25), lerp(b[1], E[1], .25)]; g.fill(tube([[m[0] - P(rr * .1, 0), m[1] + rr * .12], [lerp(m[0], E[0], .6), lerp(m[1], E[1], .6) + .4]], .45), deep(wcol), { flat: true, line: false }); }
      }
    }

    // ears and crest go behind the head
    const ear = s => {
      const X = on(s * .85, .72) - sa * R * .25, o = X >= hx ? 1 : -1, far = cos(s * .85 + a) < .2, k = far ? dim(main) : main, b = -D * p.ear * 1.2;
      g.fill(poly([[X - 2.3 * z, hy - R * .35], [X + o * .9 * z + b, hy - R * .7 - 5.6 * z + abs(p.ear)], [X + 2.5 * z, hy - R * .35]]), k); if (!far) g.dot(X + o * .4 + b * .4, hy - R * .7 - 1.6 * z, 1, 3, acc[1]);
    };
    const sides = D > 0 ? [1, -1] : [-1, 1];
    if (c.top === 'ears') for (const s of sides) ear(s);
    if (c.top === 'crest') for (let k = 0; k < 3; k++) g.fill(tube([[hx - sa * R * (k * .3 - .1), hy - R * .7], [hx - sa * R * (.75 + k * .35) - p.ear, hy - R * (1.75 - k * .32) + p.dip]], 1.1 * z, .6), k % 2 ? dim(head) : head);

    // head, then the beak
    const bib = (x, y) => c.pattern === 'breast' ? ((x - hx) * (sa >= 0 ? 1 : -1) > -R * (1.15 - abs(sa)) && y > hy - R * .5 ? acc : main) : head;
    const by = hy + R * .18 - (p.up || 0) * .8, bx = hx + sa * R * .72, J = p.open * max(1.6, bk * .34), sb = max(.25, abs(sa)) * (sa >= 0 ? 1 : -1), T = (f, v) => [bx + sb * bk * f, by + R * v];
    g.fill(ell(hx, hy, R, R * .94), bib, { line: head, depth: R > 4 ? 2 : 1, shine: true });
    const face = g.m.slice(), mouth = cloth('red');
    if (c.beak === 'snout') {
      g.fill(ell(hx + sa * R * .82, hy + R * .34, R * .42, R * .34), main); g.dot(hx + sa * R * 1.12, hy + R * .18, 2, 1, acc[2]);
      const my = hy + R * .72, mx = hx + sa * R * .72; if (p.open > .3) { g.dot(mx, my + .6, 3, 2, ink); g.dot(mx + sa, my + 1, 1, 1, mouth[1]); } g.dot(mx - 1, my + .2, 1, p.open > .3 ? 2 : 1, white[1]); g.dot(mx + 1, my + .2, 1, p.open > .3 ? 2 : 1, white[1]);
    } else {
      const low = { thin: [T(0, 0), [T(.8, 0)[0], by + J + .3], [T(0, .25)[0], by + 1.1 + J * .3]], cone: [T(0, 0), [T(.75, 0)[0], by + J + .5], [bx, by + R * .42 + J * .4]] }[c.beak] || [T(0, 0), [T(.72, 0)[0], by + J + R * .12], [T(.5, 0)[0], by + J + R * .3], [bx, by + R * .36 + J * .4]];
      if (p.open > .2) g.fill(poly([T(0, -.1), T(.6, 0), [T(.6, 0)[0], by + J], [bx, by + J * .6 + 1]]), mouth, { line: false, flat: true });
      g.fill(poly(low), dim(bill));
      const up = { thin: [[bx, by - 1.3], T(1, 0), [bx, by + .7]], cone: [T(0, -.5), T(.55, -.3), T(1, .08), T(0, .14)], stout: [T(-.05, -.42), T(.55, -.4), T(.9, -.12), T(1.02, .26), T(.6, .12), T(0, .16)], hooked: [T(-.1, -.46), T(.55, -.5), T(.95, -.2), T(1.03, .56), T(.66, .2), T(0, .2)] }[c.beak];
      const pitch = p.open * .3; g.fill(poly(up.map(([x, y]) => [x, y - abs(x - bx) * pitch])), bill, { shine: bk > 4 });
      if (c.beak === 'hooked' || c.beak === 'stout' && bk > 5) g.dot(T(.3, 0)[0], by - R * .16, 1, 1, bill[3]);
    }
    if (c.top === 'tufts') for (const s of sides) { const X = on(s * .7, .75), o = X >= hx ? 1 : -1; g.fill(poly([[X - 1.5 * z, hy - R * .55], [X + o * 1.8 * z - D * p.ear, hy - R * 1.6], [X + 1.5 * z, hy - R * .5]]), cos(s * .7 + a) < .2 ? dim(head) : head); }

    // eyes
    const headColour = c.pattern === 'hood' ? c.wingColor : c.pattern === 'head' ? c.accent : c.color;
    const dark = c.beak !== 'snout' && darkColour(FEATHER[headColour] || headColour);
    for (const s of [-1, 1]) {
      const t = s * .74; if (cos(t + a) < .1) continue; const X = on(t, .74) + sa * R * .1, ey = hy - R * .14, big = R > 3.9;
      if (p.face === 'blink') g.dot(X, ey + .5, big ? 3 : 2, 1, dark ? head[0] : ink, face);
      else if (p.face === 'shock') { g.stamp(X, ey, big ? ['.ww.', 'wwww', 'wwww', '.ww.'] : ['www', 'www', 'www'], { w: white[1] }); g.dot(X, ey, 1, 1, ink); }
      else if (c.eyes === 'round') { g.stamp(X, ey, big ? ['.ww.', 'wwww', 'wwww', '.ww.'] : ['www', 'www', 'www'], { w: white[1] }); g.dot(X + D * .5, ey + .3, big ? 2 : 1, 2, p.face === 'mad' ? cloth('red')[1] : ink); }
      else if (c.eyes === 'gold') { g.dot(X, ey, big ? 3 : 2, big ? 3 : 2, cloth('yellow')[1]); g.dot(X + D * .5, ey, big ? 1 : 1, big ? 2 : 1, ink); }
      else { if (dark) g.dot(X, ey, 3, 3, head[0]); g.dot(X, ey, 2, 2, ink); if (c.eyes === 'beady' || dark) g.dot(X - .5, ey - .5, 1, 1, p.face === 'mad' ? cloth('red')[1] : white[1]); }
      if (p.face === 'mad' || c.face === 'stern') { g.dot(X, ey - (big ? 2 : 1.6), big ? 4 : 3, 1, ink); if (big) g.dot(X + D * 1.5, ey - 1, 1, 1, ink); }
    }
    if (W) feather(true, W);
    g.outline(c.outline);
  }

  /** One frame with the feet at ox, oy. In 'hang' the feet hold on to ox, oy from below. */
  function birdPixels(config, anim, frame, dir, ox, oy, turn = 0, tweak) {
    const c = normalizeBird(config), n = BANIMS[anim].frames, hang = anim === 'hang', p = birdPose(c, anim, ((floor(frame) % n) + n) % n, hang ? -dir : dir); if (tweak) Object.assign(p, tweak);
    paintBird(shared, c, p, ox, oy, turn + (hang ? PI : 0)); return new Uint8ClampedArray(shared.px.buffer.slice(0));
  }
  const BHANG = 22;                                                           // where in the frame the feet are when hanging
  function bakeBird(config, { columns = 16 } = {}) {
    const c = normalizeBird(config), v = birdSpeeds(c), list = [], animations = {}, anims = [], N = CELL;
    for (const anim of birdAnims(c)) for (const [side, dir] of [['right', 1], ['left', -1]]) {
      const A = BANIMS[anim], key = anim + '-' + side; animations[key] = [];
      for (let i = 0; i < A.frames; i++) { const id = `${key}-${String(i).padStart(2, '0')}`; list.push([id, anim, i, dir]); animations[key].push(id); }
      anims.push({ key, frameRate: anim === 'walk' ? round(birdCadence(c, v.walk) * 10) / 10 : anim === 'fly' ? flapRate(c) : A.fps, repeat: A.loop ? -1 : 0, frames: animations[key] });
    }
    const rows = Math.ceil(list.length / columns), canvas = makeCanvas(columns * N, rows * N), ctx = canvas.getContext('2d'), frames = {};
    list.forEach(([id, anim, i, dir], n) => {
      const x = n % columns * N, y = floor(n / columns) * N, fy = anim === 'hang' ? BHANG : 72, pt = { x: .5, y: fy / N }; ctx.putImageData(new ImageData(birdPixels(c, anim, i, dir, N / 2, fy), N, N), x, y);
      frames[id] = { frame: { x, y, w: N, h: N }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: N, h: N }, sourceSize: { w: N, h: N }, pivot: pt, anchor: pt };
    });
    return { canvas, atlas: { frames, animations, meta: { app: 'PixelFolk', version: '1.12', image: 'character.png', format: 'RGBA8888', size: { w: canvas.width, h: canvas.height }, scale: '1', anims, speeds: v, jump: CJUMP, character: c } } };
  }
  /** A live bird or bat. Works like Critter: pass grounded and flying; low makes it peck, or dive in the air; hanging is for bats. */
  class Bird {
    constructor(config, opts = {}) { this.dir = opts.dir || 1; this.turn = this.dir; this.state = 'idle'; this.frame = 0; this.time = opts.time || 0; this.phase = 0; this.landing = 0; this.flipped = 0; this.calling = 0; this.low = false; this.agitated = false; this.crouched = false; this.canFly = true; this.angle = 0; this.canvas = makeCanvas(CELL, CELL); this.setConfig(config); }
    setConfig(config) { this.config = normalizeBird(config); this.cache = new Map(); this.key = ''; const m = measureBird(this.config); this.width = m.width; this.height = this.crouchHeight = m.height; this.speeds = birdSpeeds(this.config); }
    get pace() { return this.state === 'fly' || this.state === 'glide' || this.state === 'dive' ? this.speeds.fly : this.agitated ? this.speeds.run : this.speeds.walk; }
    flip(seconds = 2) { this.flipped = seconds; }
    call(seconds = 1.3) { this.calling = seconds; }
    update(dt, { vx = 0, vy = 0, grounded = true, hanging = false, agitated = this.agitated } = {}) {
      this.agitated = !!agitated; if (abs(vx) > 3) this.dir = vx > 0 ? 1 : -1; this.turn += clamp(this.dir - this.turn, -dt * 14, dt * 14); this.time += dt; this.flipped = max(0, this.flipped - dt); this.calling = max(0, this.calling - dt);
      const was = this.state, sky = ['fly', 'glide', 'dive'];
      if (this.flipped) this.state = 'flip'; else if (hanging && this.config.wings === 'skin') this.state = 'hang';
      else if (!grounded) this.state = this.low && vy > 0 ? 'dive' : vy < (was === 'fly' ? 25 : 0) || was === 'fly' && this.time < .3 ? 'fly' : 'glide';
      else { if (sky.includes(was)) this.landing = .16; this.landing = max(0, this.landing - dt); this.state = abs(vx) > 3 ? 'walk' : this.landing ? 'land' : this.calling ? 'call' : this.low ? 'peck' : 'idle'; }
      if (this.state !== was) this.time = 0; const t = this.time, A = BANIMS[this.state];
      if (this.state === 'walk') { this.phase = (this.phase + birdCadence(this.config, vx) * dt) % 8; this.anim = 'walk'; this.frame = floor(this.phase); }
      else if (A) { this.anim = this.state; this.frame = floor(t * (this.state === 'fly' ? flapRate(this.config) : A.fps)) % A.frames; } else { this.anim = 'jump'; this.frame = this.landing > .08 ? 6 : 7; }
    }
    render() {
      if (!this.anim) this.update(0); const spin = abs(this.turn) < .99 && !['flip', 'hang'].includes(this.state), mood = this.agitated && !['flip', 'hang'].includes(this.state) ? 'mad' : '', key = [this.anim, this.frame, this.dir, spin ? round(this.turn * 4) : '', mood].join();
      if (key !== this.key) { let img = this.cache.get(key); if (!img) { const p = { ...(spin ? { yaw: this.turn * 1.12, headYaw: this.turn * .95 } : null), ...(mood ? { face: mood } : null) }; img = new ImageData(birdPixels(this.config, this.anim, this.frame, this.dir, CELL / 2, this.anim === 'hang' ? BHANG : 72, 0, p), CELL, CELL); if (this.cache.size > 300) this.cache.clear(); this.cache.set(key, img); } this.canvas.getContext('2d').putImageData(img, 0, 0); this.key = key; }
      return this.canvas;
    }
    draw(ctx, x, y, { scale = 1 } = {}) { const k = this.render(), fy = this.anim === 'hang' ? BHANG : 72; ctx.imageSmoothingEnabled = false; ctx.drawImage(k, round(x - CELL / 2 * scale), round(y - fy * scale), CELL * scale, CELL * scale); }
  }

  /** Draw your own props in the same style: draw(g, kit) with the ground at 0,0 and up negative. Returns a 96 x 96 canvas, feet at 48,72. */
  function sketch(draw, { outline = 'ink' } = {}) {
    shared.begin(CELL / 2, 72, 0, 0); shared.low = CELL - 2;
    draw(shared, { ell, tube, poly, any, where, curve, zig, cloth, ramp, ink }); shared.outline(outline);
    const k = makeCanvas(CELL, CELL); k.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(shared.px.buffer.slice(0)), CELL, CELL), 0, 0); return k;
  }
  /** Actor, Critter, Animal or Bird, whichever the recipe is for. */
  const create = (config, opts) => config && config.kin === 'animal' ? new Animal(config, opts) : config && config.kin === 'bird' ? new Bird(config, opts) : config && config.plan ? new Critter(config, opts) : new Actor(config, opts);

  return { CELL, GROUND, COLORS, MOODS: OPTIONS.mood, OPTIONS, RANGE, ANIMS, JUMP, presets, random, randomKid, aliens, randomAlien, normalize, measure: c => measure(normalize(c)), frameOf: c => frameOf(normalize(c)), speeds, cadence: (c, anim, speed) => cadence(normalize(c), anim, speed), renderPixels, renderFrame, renderThing, anchor, bake: (c, o) => c && c.kin === 'animal' ? bakeAnimal(c, o) : c && c.kin === 'bird' ? bakeBird(c, o) : c && c.plan ? bakeCritter(c, o) : bake(c, o), Actor, Thing,
    birds, randomBird, normalizeBird, birdPixels, birdHead: c => { birdPixels(c, 'idle', 0, 1, CELL / 2, 72); return { x: shared.head[0] - CELL / 2, y: shared.head[1] - 72 }; }, measureBird: c => measureBird(normalizeBird(c)), birdSpeeds, flapRate: c => flapRate(normalizeBird(c)), birdCadence: (c, v) => birdCadence(normalizeBird(c), v), Bird, BIRD: { OPTIONS: BOPTIONS, RANGE: BRANGE, ANIMS: BANIMS, FUR: FEATHER, HANG: BHANG },
    animals, randomAnimal, normalizeAnimal, animalPixels, animalCell, animalHead: c => { animalPixels(c, 'idle', 0, 1, CELL / 2, 72); return { x: shared.head[0] - CELL / 2, y: shared.head[1] - 72 }; }, measureAnimal: c => measureAnimal(normalizeAnimal(c)), animalSpeeds, animalCadence: (c, v, run) => animalCadence(normalizeAnimal(c), v, run), Animal, ANIMAL: { OPTIONS: AOPTIONS, RANGE: ARANGE, ANIMS: AANIMS, FUR },
    sketch, rng, critters, randomCritter, normalizeCritter, renderCritter, critterPixels, measureCritter: c => measureCritter(normalizeCritter(c)), critterSpeeds, critterCadence: (c, v) => critterCadence(normalizeCritter(c), v), Critter, create, CRITTER: { CELL: CCELL, GROUND: CGROUND, OPTIONS: COPTIONS, RANGE: CRANGE, ANIMS: CANIMS } };
});
