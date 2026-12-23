// Procedural PBR materials, scaled to real-world size (UVs are world metres).
import * as THREE from 'three';

let RENDERER = null;
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function tex(c, repeatMetres, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / repeatMetres[0], 1 / repeatMetres[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = RENDERER ? RENDERER.capabilities.getMaxAnisotropy() : 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
// height canvas -> normal map canvas
function heightToNormal(hc, strength = 2) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), g = out.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize(), i = (y * w + x) * 4;
    d[i] = (n.x * 0.5 + 0.5) * 255; d[i + 1] = (-n.y * 0.5 + 0.5) * 255; d[i + 2] = (n.z * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return out;
}
function noiseFill(g, w, h, base, amp, seed, cell = 1) {
  const r = rand(seed), img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
    const n = (r() - 0.5) * amp;
    for (let yy = 0; yy < cell; yy++) for (let xx = 0; xx < cell; xx++) {
      const i = ((y + yy) * w + x + xx) * 4; d[i] = Math.max(0, Math.min(255, d[i] + n)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
  }
  g.putImageData(img, 0, 0);
}

// Linea weatherboard: 180 mm cover, smooth face with crisp shadow line
function weatherboard() {
  const W = 256, Hh = 512, boards = 4; // 0.72 m tall tile
  const c = canvas(W, Hh), g = c.getContext('2d');
  g.fillStyle = '#9a979a'; g.fillRect(0, 0, W, Hh);
  noiseFill(g, W, Hh, 0, 6, 11, 2);
  const h = canvas(W, Hh), hg = h.getContext('2d');
  for (let b = 0; b < boards; b++) {
    const y0 = b * Hh / boards, bh = Hh / boards;
    const grad = hg.createLinearGradient(0, y0, 0, y0 + bh);
    grad.addColorStop(0, '#202020'); grad.addColorStop(0.06, '#e0e0e0'); grad.addColorStop(1, '#a8a8a8');
    hg.fillStyle = grad; hg.fillRect(0, y0, W, bh);
    g.fillStyle = 'rgba(30,30,35,0.55)'; g.fillRect(0, y0, W, 3);
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, y0 + 4, W, bh * 0.4);
  }
  return { map: tex(c, [0.72, 0.72]), normalMap: tex(heightToNormal(h, 6), [0.72, 0.72], false) };
}
// Vertical corrugate, 76 mm pitch
function corrugate(color, pitchM = 0.0762, tileM = 0.6096) {
  const W = 256, Hh = 64, n = Math.round(tileM / pitchM);
  const c = canvas(W, Hh), g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, W, Hh); noiseFill(g, W, Hh, 0, 4, 5, 2);
  const h = canvas(W, Hh), hg = h.getContext('2d'), img = hg.createImageData(W, Hh);
  for (let x = 0; x < W; x++) { const v = 128 + 120 * Math.sin(x / W * n * Math.PI * 2); for (let y = 0; y < Hh; y++) { const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; } }
  hg.putImageData(img, 0, 0);
  // subtle specular-ish banding baked into colour
  const shade = canvas(W, Hh), sg = shade.getContext('2d');
  return { map: tex(c, [tileM, 0.6]), normalMap: tex(heightToNormal(h, 3), [tileM, 0.6], false) };
}
// Vertical cedar shiplap (Wood X Traverse)
function cedar() {
  const W = 512, Hh = 512, boards = 6; // 0.84 m wide tile, 140 mm boards
  const c = canvas(W, Hh), g = c.getContext('2d'), r = rand(7);
  for (let b = 0; b < boards; b++) {
    const x0 = b * W / boards, bw = W / boards, tone = 0.85 + r() * 0.3;
    g.fillStyle = `rgb(${120 * tone | 0},${74 * tone | 0},${40 * tone | 0})`; g.fillRect(x0, 0, bw, Hh);
    for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(60,30,10,${0.05 + r() * 0.12})`; g.lineWidth = 0.5 + r() * 1.5; const x = x0 + r() * bw; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - .5) * 8, Hh * .3, x + (r() - .5) * 8, Hh * .6, x + (r() - .5) * 6, Hh); g.stroke(); }
    g.fillStyle = 'rgba(20,10,5,0.8)'; g.fillRect(x0, 0, 3, Hh);
  }
  const h = canvas(W, Hh), hg = h.getContext('2d'); hg.fillStyle = '#bbb'; hg.fillRect(0, 0, W, Hh);
  for (let b = 0; b < boards; b++) { hg.fillStyle = '#000'; hg.fillRect(b * W / boards, 0, 4, Hh); }
  return { map: tex(c, [0.84, 0.84]), normalMap: tex(heightToNormal(h, 4), [0.84, 0.84], false) };
}
function polishedConcrete() {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), r = rand(3);
  g.fillStyle = '#b4b1ab'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { const x = r() * S, y = r() * S, rad = 60 + r() * 220; const gr = g.createRadialGradient(x, y, 0, x, y, rad); const t = r() > .5 ? '255,255,255' : '90,88,84'; gr.addColorStop(0, `rgba(${t},${0.05 + r() * 0.06})`); gr.addColorStop(1, `rgba(${t},0)`); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  for (let i = 0; i < 9000; i++) { const v = 90 + r() * 120; g.fillStyle = `rgba(${v},${v - 4},${v - 10},${0.35 + r() * 0.4})`; const s = 0.8 + r() * 2.8; g.fillRect(r() * S, r() * S, s, s * (0.6 + r())); }
  const rough = canvas(256, 256), rg = rough.getContext('2d'); rg.fillStyle = '#3a3a3a'; rg.fillRect(0, 0, 256, 256); noiseFill(rg, 256, 256, 0, 30, 9, 4);
  return { map: tex(c, [3, 3]), roughnessMap: tex(rough, [2, 2], false) };
}
function deckBoards() {
  const W = 256, Hh = 1024, boards = 2; // 0.28 m x 2.4 m tile, 140 mm boards
  const c = canvas(W, Hh), g = c.getContext('2d'), r = rand(21);
  for (let b = 0; b < boards; b++) {
    const x0 = b * W / boards, bw = W / boards, tone = 0.8 + r() * 0.35;
    g.fillStyle = `rgb(${150 * tone | 0},${118 * tone | 0},${88 * tone | 0})`; g.fillRect(x0, 0, bw, Hh);
    for (let k = 0; k < 70; k++) { g.strokeStyle = `rgba(${r() > .5 ? '200,190,175' : '70,50,35'},${0.08 + r() * 0.15})`; g.lineWidth = 0.5 + r() * 2; const x = x0 + r() * bw; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - .5) * 10, Hh * .3, x + (r() - .5) * 10, Hh * .7, x + (r() - .5) * 8, Hh); g.stroke(); }
    g.fillStyle = '#1b130d'; g.fillRect(x0, 0, 4, Hh);
    const joint = r() * Hh; g.fillRect(x0, joint, bw, 3);
    g.fillStyle = 'rgba(30,25,20,0.7)'; [0.12, 0.88].forEach(f => { g.beginPath(); g.arc(x0 + bw * 0.25, f * Hh, 2, 0, 7); g.arc(x0 + bw * 0.75, f * Hh, 2, 0, 7); g.fill(); });
  }
  const h = canvas(W, Hh), hg = h.getContext('2d'); hg.fillStyle = '#ccc'; hg.fillRect(0, 0, W, Hh); for (let b = 0; b < boards; b++) { hg.fillStyle = '#000'; hg.fillRect(b * W / boards, 0, 5, Hh); }
  return { map: tex(c, [0.28, 2.4]), normalMap: tex(heightToNormal(h, 5), [0.28, 2.4], false) };
}
function turf() { // artificial turf: dense, uniform blades, two greens with a brown-ish thatch
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rand(44);
  g.fillStyle = '#4c6d2a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26000; i++) {
    const x = r() * S, y = r() * S, l = 3 + r() * 7, a = r() * Math.PI * 2;
    const p = r(); g.strokeStyle = p < 0.45 ? `rgba(92,138,48,0.9)` : p < 0.85 ? `rgba(70,112,36,0.9)` : `rgba(140,128,70,0.8)`;
    g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.4); g.stroke();
  }
  const h = canvas(256, 256), hg = h.getContext('2d'); hg.fillStyle = '#888'; hg.fillRect(0, 0, 256, 256); noiseFill(hg, 256, 256, 0, 120, 5, 1);
  return { map: tex(c, [0.9, 0.9]), normalMap: tex(heightToNormal(h, 2.5), [0.25, 0.25], false) };
}
function gravel(light = true) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rand(light ? 8 : 9);
  g.fillStyle = light ? '#8d8a85' : '#7a7670'; g.fillRect(0, 0, S, S);
  const h = canvas(S, S), hg = h.getContext('2d'); hg.fillStyle = '#000'; hg.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, rx = 4 + r() * 9, ry = 3 + r() * 7, a = r() * 3.14;
    const v = light ? 150 + r() * 100 : 110 + r() * 90; const tint = r() * 14;
    g.fillStyle = `rgb(${v | 0},${v - tint * .4 | 0},${v - tint | 0})`; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(x - rx * .25, y - ry * .3, rx * .45, ry * .35, a, 0, 7); g.fill();
    const gr = hg.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry)); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); hg.fillStyle = gr; hg.beginPath(); hg.ellipse(x, y, rx, ry, a, 0, 7); hg.fill();
  }
  return { map: tex(c, [0.6, 0.6]), normalMap: tex(heightToNormal(h, 3), [0.6, 0.6], false) };
}
function aggregate() {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rand(31);
  g.fillStyle = '#8a857c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const v = 70 + r() * 140; g.fillStyle = `rgb(${v | 0},${v - 6 | 0},${v - 14 | 0})`; g.beginPath(); g.ellipse(r() * S, r() * S, 1 + r() * 3, 1 + r() * 2.4, r() * 3, 0, 7); g.fill(); }
  return { map: tex(c, [1, 1]) };
}
function fenceBoards() {
  const W = 256, Hh = 256, c = canvas(W, Hh), g = c.getContext('2d'), r = rand(77);
  for (let b = 0; b < 4; b++) { const t = 22 + r() * 10; g.fillStyle = `rgb(${t},${t},${t + 2})`; g.fillRect(b * 64, 0, 64, Hh); g.fillStyle = '#080808'; g.fillRect(b * 64, 0, 2, Hh); for (let k = 0; k < 20; k++) { g.fillStyle = `rgba(255,255,255,${r() * 0.04})`; g.fillRect(b * 64 + r() * 64, 0, 1, Hh); } }
  return { map: tex(c, [0.6, 1.8]) };
}
function sleeperWood() {
  const W = 512, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d'), r = rand(5);
  g.fillStyle = '#7d7466'; g.fillRect(0, 0, W, Hh);
  for (let k = 0; k < 180; k++) { g.strokeStyle = `rgba(${r() > .5 ? '40,35,30' : '190,180,160'},${0.1 + r() * 0.2})`; g.lineWidth = 0.5 + r() * 1.5; const y = r() * Hh; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + (r() - .5) * 6); g.stroke(); }
  for (let i = 0; i < 4; i++) { g.fillStyle = '#2a241d'; g.fillRect(0, i * 32, W, 1.5); }
  return { map: tex(c, [1.2, 0.4]) };
}
function tileSplash() { // bronze/amber brick tile splashback
  const W = 512, Hh = 256, c = canvas(W, Hh), g = c.getContext('2d'), r = rand(2);
  g.fillStyle = '#2a1d10'; g.fillRect(0, 0, W, Hh);
  for (let row = 0; row < 8; row++) for (let col = -1; col < 6; col++) { const x = col * 96 + (row % 2) * 48, y = row * 32, v = r(); g.fillStyle = `rgb(${150 + v * 60 | 0},${105 + v * 45 | 0},${50 + v * 30 | 0})`; g.fillRect(x + 1, y + 1, 94, 30); }
  return { map: tex(c, [0.6, 0.3]) };
}
function grass() {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rand(66);
  g.fillStyle = '#56683a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 18000; i++) { const p = r(); g.fillStyle = p < .5 ? 'rgba(100,124,60,0.5)' : p < .9 ? 'rgba(70,90,42,0.5)' : 'rgba(150,140,90,0.4)'; g.fillRect(r() * S, r() * S, 1, 2 + r() * 3); }
  return { map: tex(c, [1.5, 1.5]) };
}

// ---- Poly Haven CC0 scans (assets/tex/<id>__diff|nor|rough.jpg) ----
const LOADER = new THREE.TextureLoader();
function scan(id, tileM, { diff = true, nor = true, rough = true } = {}) {
  const set = (t, srgb) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tileM, 1 / tileM); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = RENDERER ? RENDERER.capabilities.getMaxAnisotropy() : 8; return t; };
  const o = {};
  if (diff) o.map = set(LOADER.load(`./assets/tex/${id}__diff.jpg`), true);
  if (nor) o.normalMap = set(LOADER.load(`./assets/tex/${id}__nor.jpg`), false);
  if (rough) o.roughnessMap = set(LOADER.load(`./assets/tex/${id}__rough.jpg`), false);
  return o;
}
function rotTex(o, rot) { for (const k of ['map', 'normalMap', 'roughnessMap']) if (o[k]) { o[k].center.set(0.5, 0.5); o[k].rotation = rot; } return o; }
// black stone benchtop with fine grey veining
function blackStone(vein = 'rgba(200,200,200,', base = '#121212', seed = 12, n = 26, alpha = 0.35) {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), r = rand(seed);
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26000; i++) { const v = 10 + r() * 34; g.fillStyle = `rgba(${v},${v},${v + 2},0.6)`; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); }
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(190,190,190,${0.15 + r() * 0.35})`; g.fillRect(r() * S, r() * S, 1, 1); }
  for (let k = 0; k < n; k++) {
    let x = r() * S, y = r() * S, a = r() * 6.28; g.strokeStyle = vein + (alpha * (0.3 + r())) + ')'; g.lineWidth = 0.4 + r() * 1.4; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 60; s++) { a += (r() - 0.5) * 0.6; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke();
  }
  return tex(c, [1.2, 1.2]);
}
// amber/bronze brick mosaic splashback (approx 98 x 23 mm chips)
function brickMosaic() {
  const W = 1024, Hh = 512, c = canvas(W, Hh), g = c.getContext('2d'), r = rand(19), h = canvas(W, Hh), hg = h.getContext('2d');
  g.fillStyle = '#20160c'; g.fillRect(0, 0, W, Hh); hg.fillStyle = '#000'; hg.fillRect(0, 0, W, Hh);
  const bw = 102, bh = 25.6; // 0.4 m x 0.2 m tile => 10 cols x 20 rows (approx real chip size)
  for (let row = 0; row < 20; row++) for (let col = -1; col < 11; col++) {
    const x = col * bw + (row % 2 ? bw / 2 : 0) + (r() - 0.5) * 3, y = row * bh, v = r();
    const pal = [[176, 128, 64], [150, 104, 52], [196, 150, 82], [120, 92, 60], [160, 120, 70], [98, 80, 60]][Math.floor(r() * 6)];
    g.fillStyle = `rgb(${pal[0] * (0.85 + v * 0.3) | 0},${pal[1] * (0.85 + v * 0.3) | 0},${pal[2] * (0.85 + v * 0.3) | 0})`; g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(${r() > .5 ? '255,220,160' : '40,25,10'},${0.06 + r() * 0.1})`; g.fillRect(x + 2 + r() * (bw - 10), y + 2, 2 + r() * 8, bh - 4); }
    const gr = hg.createLinearGradient(0, y, 0, y + bh); gr.addColorStop(0, '#777'); gr.addColorStop(0.15, '#fff'); gr.addColorStop(0.85, '#eee'); gr.addColorStop(1, '#777'); hg.fillStyle = gr; hg.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
  }
  return { map: tex(c, [1.0, 0.25]), normalMap: tex(heightToNormal(h, 3), [1.0, 0.25], false) };
}
function terrazzoTex() { // fine light-grey terrazzo in 600 x 1200 panels with hairline joints (photos 7, 9, 44)
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), r = rand(23); // tile = 1.2 m
  g.fillStyle = '#dcd8d1'; g.fillRect(0, 0, S, S); noiseFill(g, S, S, 0, 6, 3, 2);
  const pal = ['#c7c2ba', '#b8b3ab', '#cfcac2', '#a8a39b', '#e6e2db', '#b3aa9e', '#c4bcb0', '#efece7', '#9a958e'];
  for (let i = 0; i < 18000; i++) {
    const x = r() * S, y = r() * S, s = 0.7 + Math.pow(r(), 3.2) * 7; g.fillStyle = pal[Math.floor(r() * pal.length)];
    g.beginPath(); const n = 5 + Math.floor(r() * 3), a0 = r() * 6.28; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.28, rr = s * (0.55 + r() * 0.5); k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill();
  }
  g.fillStyle = 'rgba(120,115,108,0.55)'; g.fillRect(0, 0, S, 1.5); g.fillRect(0, 0, 1.5, S); g.fillRect(S / 2, 0, 1.5, S);
  return tex(c, [1.2, 1.2]);
}
function hexTex() { // black gloss hexagon wall tiles (ensuite), mid-grey grout; seamless 4 x 4 hex repeat
  const R = 0.045, Wm = 4 * Math.sqrt(3) * R, Hm = 6 * R, S = 1024, Hp = Math.round(S * Hm / Wm), c = canvas(S, Hp), g = c.getContext('2d'), r = rand(57);
  const k = S / Wm; g.fillStyle = '#4a4845'; g.fillRect(0, 0, S, Hp);
  for (let j = -1; j <= 5; j++) for (let i = -1; i <= 4; i++) {
    const cx = (i * Math.sqrt(3) * R + (j & 1 ? Math.sqrt(3) * R / 2 : 0)) * k, cy = j * 1.5 * R * k, rr = (R - 0.0022) * k, v = 14 + Math.floor(r() * 9);
    g.fillStyle = `rgb(${v},${v},${v + 1})`; g.beginPath();
    for (let q = 0; q < 6; q++) { const a = Math.PI / 6 + q * Math.PI / 3; q ? g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  return tex(c, [Wm, Hm]);
}
function noiseTex(n, seed) { // fine paint/grain noise for bump
  const c = canvas(n, n), g = c.getContext('2d'), r = rand(seed), im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = 118 + r() * 20; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return tex(c, [0.6, 0.6]);
}
function rugTex() {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rand(91);
  g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) { const x = r() * S, y = r() * S, rr = 10 + r() * 60; g.fillStyle = `rgba(${r() > .5 ? '60,58,55' : '130,126,120'},${0.25 + r() * 0.4})`; g.beginPath(); g.ellipse(x, y, rr, rr * (0.3 + r()), r() * 3, 0, 7); g.fill(); }
  noiseFill(g, S, S, 0, 26, 4, 1);
  return tex(c, [2.1, 2.7]);
}
function mulch() {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rand(55);
  g.fillStyle = '#2a2118'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5000; i++) { const v = 30 + r() * 60; g.fillStyle = `rgb(${v + 10 | 0},${v | 0},${v - 10 | 0})`; g.save(); g.translate(r() * S, r() * S); g.rotate(r() * 3); g.fillRect(-6, -1.5, 4 + r() * 12, 2 + r() * 2); g.restore(); }
  return tex(c, [0.8, 0.8]);
}

export function makeMaterials(renderer) {
  RENDERER = renderer;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const wb = weatherboard(), cor = corrugate('#3b3833'), roofT = corrugate('#1d1c1b', 0.0762, 0.6096), ced = cedar(), conc = polishedConcrete();
  const tint = (o, c) => ({ ...o, color: new THREE.Color(c) });
  const linen = c => phys({ ...scan('rough_linen', 0.35, { rough: false }), color: c, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.3) });
  const stoneMap = blackStone();
  const M = {
    wb: std({ ...wb, color: '#b9b8bd', roughness: 0.55, metalness: 0.0, normalScale: new THREE.Vector2(0.9, 0.9) }),
    wbBoard: std({ color: '#9a9ba3', roughness: 0.5, metalness: 0, bumpMap: noiseTex(256, 7), bumpScale: 0.4, side: THREE.DoubleSide }),
    fenceSlat: std({ ...scan('black_painted_planks', 0.9), color: '#4c4c4c', roughness: 0.82 }),
    cor: std({ ...cor, roughness: 0.42, metalness: 0.35, normalScale: new THREE.Vector2(1.2, 1.2) }),
    cedarBoard: std({ ...scan('japanese_cedar_planks', 1.0), color: '#c79a73', roughness: 0.8, side: THREE.DoubleSide }),
    enamelBlack: new THREE.MeshPhysicalMaterial({ color: '#0d0d0e', roughness: 0.25, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide }),   // Weber kettle enamel, solid both sides
    charBoard: std({ ...scan('japanese_cedar_planks', 1.0, { diff: false }), color: '#1b1b1c', roughness: 0.72, side: THREE.DoubleSide }),   // black-stained shiplap: neutral black, the scan only gives faint grain
    charDark: std({ color: '#0b0b0c', roughness: 0.9 }),
    cedarDark: std({ color: '#3a2a1e', roughness: 0.9 }),
    cedar: std({ ...scan('japanese_cedar_planks', 1.0), color: '#c79a73', roughness: 0.85 }),
    roof: std({ ...roofT, roughness: 0.38, metalness: 0.45, normalScale: new THREE.Vector2(1.4, 1.4) }),
    fascia: std({ color: '#1e1d1c', roughness: 0.4, metalness: 0.4 }),
    soffit: std({ color: '#1b1c1e', roughness: 0.75 }),   // black soffit linings
    frame: std({ color: '#141414', roughness: 0.45, metalness: 0.3 }),
    glass: phys({ color: '#ffffff', roughness: 0.0, metalness: 0.0, transparent: true, opacity: 0.1, depthWrite: false, ior: 1.52, specularIntensity: 1, side: THREE.DoubleSide, envMapIntensity: 1.4 }),
    frosted: phys({ color: '#eef3f3', roughness: 0.45, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    garageDoor: std({ ...corrugate('#232120', 0.6, 1.2), roughness: 0.5, metalness: 0.3 }),
    entryDoor: std({ color: '#2b2926', roughness: 0.45, metalness: 0.3 }),
    slab: std({ color: '#9b978f', roughness: 0.9 }),
    floor: phys({ ...scan('smooth_concrete_floor', 3.0), color: '#ffffff', roughness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.12, normalScale: new THREE.Vector2(0.4, 0.4) }),
    garageFloor: std({ ...scan('smooth_concrete_floor', 3.0, { nor: false, rough: false }), color: '#d0ccc4', roughness: 0.85 }),
    wallInt: std({ ...scan('white_plaster_02', 2.0, { diff: false, rough: false }), color: '#f3f2ee', roughness: 0.9, normalScale: new THREE.Vector2(0.15, 0.15) }),
    ceiling: std({ color: '#f7f6f3', roughness: 0.95 }),
    cabBlack: std({ color: '#141414', roughness: 0.62, metalness: 0.0 }),
    kick: std({ color: '#0a0a0a', roughness: 0.8 }),
    groove: std({ color: '#050505', roughness: 0.9 }),
    stoneBlack: phys({ map: stoneMap, roughness: 0.3, clearcoat: 0.55, clearcoatRoughness: 0.08, envMapIntensity: 0.7 }),
    marbleBlack: phys({ map: blackStone('rgba(235,235,235,', '#0e0e0e', 4, 40, 0.6), roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    splash: std({ ...brickMosaic(), roughness: 0.32, metalness: 0.35 }),
    steel: std({ color: '#c9cacc', roughness: 0.28, metalness: 1.0 }),
    steelDark: std({ color: '#6c6d70', roughness: 0.35, metalness: 1.0, side: THREE.DoubleSide }),
    blackGlass: phys({ color: '#050505', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }),
    blackMetal: std({ color: '#111111', roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide }),
    glassClear: phys({ color: '#ffffff', roughness: 0.0, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
    led: std({ color: '#fff3dd', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0, roughness: 0.4 }),
    ledDim: std({ color: '#303030', emissive: new THREE.Color('#ff6a2a'), emissiveIntensity: 0, roughness: 0.4 }),
    outLight: std({ color: '#fff3dd', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0 }),
    mirror: std({ color: '#ffffff', roughness: 0.02, metalness: 1.0 }),
    tv: phys({ color: '#020202', roughness: 0.08, clearcoat: 1, emissive: new THREE.Color('#000000') }),
    tvFrame: std({ color: '#0c0c0c', roughness: 0.5, metalness: 0.3 }),
    leather: std({ color: '#b86a3e', roughness: 0.55 }),
    oak: std({ ...scan('oak_veneer_01', 1.2), color: '#ffffff', roughness: 0.55 }),
    ply: std({ ...scan('oak_veneer_01', 0.9), color: '#f0dcc0', roughness: 0.6 }),
    rusticOak: std({ ...scan('wood_table_worn', 1.6), color: '#d9c2a8', roughness: 0.6 }),
    whitePaint: std({ color: '#f1efea', roughness: 0.45 }),
    fabricCream: linen('#e8decd'),
    linenWhite: linen('#f2f0ea'),
    linenGrey: linen('#8e939a'),
    linenDark: linen('#26262b'),
    linenPink: linen('#d98b7d'),
    linenRed: linen('#a3302b'),
    rug: std({ map: rugTex(), roughness: 1 }),
    lampShade: std({ color: '#efe9df', roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0 }),
    ceramic: phys({ color: '#fbfbfa', roughness: 0.1, clearcoat: 1 }),
    ceramicMatte: std({ color: '#d8d3cb', roughness: 0.7 }),
    water: phys({ color: '#e3f0f1', roughness: 0.02, transparent: true, opacity: 0.2, depthWrite: false }),
    hexBlack: phys({ map: hexTex(), bumpMap: hexTex(), bumpScale: -2.5, roughness: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.12 }),
    terrazzo: phys({ map: terrazzoTex(), roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.25 }),
    tileDark: std({ color: '#2f2e2c', roughness: 0.55 }),
    frostFilm: std({ color: '#e9eef0', roughness: 0.6, transparent: true, opacity: 0.88 }),
    gunmetal: std({ color: '#6b665f', roughness: 0.38, metalness: 1.0 }),
    ceramicBasin: phys({ color: '#f4f4f2', roughness: 0.12, clearcoat: 1 }),
    nicheShadow: std({ color: '#bdb9b2', roughness: 0.6 }),
    plant: std({ color: '#4f6b3a', roughness: 0.9 }),
    plantGrey: std({ color: '#7d8a78', roughness: 0.95 }),
    soil: std({ map: mulch(), roughness: 1 }),
    deck: std({ ...scan('wood_floor_deck', 2.2), color: '#ffffff', roughness: 0.85 }),
    turf: std({ ...turf(), roughness: 0.97, normalScale: new THREE.Vector2(1.2, 1.2) }),
    gravel: std({ ...scan('stadium_limestone_gravel_floor', 1.6), color: '#f2efe9', roughness: 0.9 }),
    aggregate: std({ ...scan('pebble_embedded_concrete', 1.2), color: '#d9d4cb', roughness: 0.85 }),
    lawn: std({ ...scan('sparse_grass', 2.5), roughness: 0.95 }),
    fence: std({ ...scan('black_painted_planks', 1.2), color: '#5a5a5a', roughness: 0.85 }),
    shedDoor: std({ ...scan('black_painted_planks', 1.2), color: '#4a4a4a', roughness: 0.85 }),
    shedRoof: std({ ...corrugate('#1a1918', 0.0762, 0.6096), roughness: 0.45, metalness: 0.4 }),
    sleeper: std({ ...rotTex(scan('wood_planks_grey', 1.4), Math.PI / 2), roughness: 0.9 }),
    hedge: std({ color: '#3d5a2a', roughness: 1 }),
    neighbour: std({ color: '#a9a49c', roughness: 0.85, side: THREE.DoubleSide }),
    neighbourRoof: std({ color: '#3a3836', roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }),
    default: std({ color: '#ff00ff' }),
  };
  // aliases used by older keys
  Object.assign(M, { cabinet: M.cabBlack, benchtop: M.stoneBlack, timber: M.oak, white: M.whitePaint, fabric: M.fabricCream, stone: M.marbleBlack, screen: M.tv, linenRed: M.linenRed });
  return M;
}
