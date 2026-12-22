import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import gifenc from 'gifenc';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { GIFEncoder, quantize, applyPalette } = gifenc;

const FONT_DIR = fileURLToPath(new URL('../assets/fonts/', import.meta.url));
function font(file, family) {
  try {
    GlobalFonts.registerFromPath(path.join(FONT_DIR, file), family);
  } catch (e) {
    console.warn(`[card] font ${file} not loaded: ${e.message}`);
  }
}
font('anton-latin-400-normal.woff2', 'UW Display');
for (const w of [500, 700, 800]) font(`jetbrains-mono-latin-${w}-normal.woff2`, 'UW Mono');
for (const w of [500, 800]) {
  font(`vazirmatn-arabic-${w}-normal.woff2`, 'UW Fa');
  font(`vazirmatn-latin-${w}-normal.woff2`, 'UW Fa');
}
const DISPLAY = '"UW Display", "UW Fa", Impact, sans-serif';
const MONO = '"UW Mono", "UW Fa", monospace';

export const THEMES = {
  gold: { label: 'Gold', page: '#050505', card: '#101011', ink: '#f4f1e8', muted: '#8f8c82', accent: '#F7C948', onAccent: '#111111' },
  lime: { label: 'Lime', page: '#050505', card: '#101011', ink: '#f4f1e8', muted: '#8f8c82', accent: '#C6F432', onAccent: '#111111' },
  ember: { label: 'Ember', page: '#050505', card: '#101011', ink: '#f4f1e8', muted: '#8f8c82', accent: '#FF6A1A', onAccent: '#111111' },
  ice: { label: 'Ice', page: '#050505', card: '#101011', ink: '#f4f1e8', muted: '#8f8c82', accent: '#6CD4FF', onAccent: '#0b0b0c' },
  rose: { label: 'Rose', page: '#050505', card: '#101011', ink: '#f4f1e8', muted: '#8f8c82', accent: '#FF4D6D', onAccent: '#111111' },
  paper: { label: 'Paper', page: '#c9c4b4', card: '#ece8dc', ink: '#121212', muted: '#6c685c', accent: '#E5322D', onAccent: '#ffffff' },
};
export const DEFAULT_THEME = 'gold';

const W = 1024;
const H = 400;
const SX = 772;
const CARD = { x: 18, y: 18, w: W - 44, h: H - 44, r: 16 };

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function seeded(seed) {
  let s = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const f = (weight, size, family) => `${weight} ${size}px ${family}`;
const spacing = (ctx, px) => { try { ctx.letterSpacing = `${px}px`; } catch {  } };

function fit(ctx, text, maxW, size, weight, family, min = 18) {
  let s = size;
  do { ctx.font = f(weight, s, family); s -= 2; } while (ctx.measureText(text).width > maxW && s > min);
  return s;
}

function marqueeText(o) {
  const word = o.kind === 'welcome' ? 'WELCOME' : 'GOODBYE';
  return `${word} /// ${o.guildName.toUpperCase()} /// MEMBER #${o.memberCount} /// `;
}

async function paintStatic(ctx, o, t) {
  const kind = o.kind;
  const g = seeded('grain');

  ctx.fillStyle = t.page;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = t.page === '#050505' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
  for (let i = 0; i < 6500; i++) ctx.fillRect(Math.floor(g() * W), Math.floor(g() * H), 1, 1);

  rrect(ctx, CARD.x + 8, CARD.y + 8, CARD.w, CARD.h, CARD.r);
  ctx.fillStyle = t.accent;
  ctx.fill();
  rrect(ctx, CARD.x, CARD.y, CARD.w, CARD.h, CARD.r);
  ctx.fillStyle = t.card;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.ink;
  ctx.stroke();

  ctx.save();
  rrect(ctx, CARD.x, CARD.y, CARD.w, CARD.h, CARD.r);
  ctx.clip();
  ctx.fillStyle = t.page === '#050505' ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
  for (let i = 0; i < 5000; i++) ctx.fillRect(Math.floor(g() * W), Math.floor(g() * H), 1, 1);

  ctx.fillStyle = t.accent;
  ctx.fillRect(CARD.x, 338, SX - CARD.x, 44);
  ctx.restore();

  const top = CARD.y, bottom = CARD.y + CARD.h;
  ctx.save();
  ctx.setLineDash([6, 7]);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(SX, top + 22); ctx.lineTo(SX, bottom - 22); ctx.stroke();
  ctx.restore();
  ctx.save();
  rrect(ctx, CARD.x, CARD.y, CARD.w, CARD.h, CARD.r);
  ctx.clip();
  for (const y of [top, bottom]) {
    ctx.beginPath(); ctx.arc(SX, y, 15, 0, Math.PI * 2);
    ctx.fillStyle = t.page; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = t.ink; ctx.stroke();
  }
  ctx.restore();

  const ax = 56, ay = 84, as = 232;
  ctx.fillStyle = t.accent;
  ctx.fillRect(ax + 10, ay + 10, as, as);
  ctx.save();
  ctx.beginPath(); ctx.rect(ax, ay, as, as); ctx.clip();
  if (o.avatar) ctx.drawImage(await loadImage(o.avatar), ax, ay, as, as);
  else { ctx.fillStyle = t.muted; ctx.fillRect(ax, ay, as, as); }
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = t.ink;
  ctx.strokeRect(ax, ay, as, as);

  const tx = 336;
  const maxW = SX - tx - 28;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  ctx.font = f(700, 14, MONO);
  spacing(ctx, 2);
  ctx.fillStyle = t.muted;
  ctx.fillText(`${kind === 'welcome' ? 'NEW MEMBER' : 'MEMBER LEFT'}  //  ${o.dateLabel ?? ''}`, tx + 22, 66);
  spacing(ctx, 0);

  const title = (o.title || (kind === 'welcome' ? 'WELCOME' : 'GOODBYE')).toUpperCase().slice(0, 14);
  fit(ctx, title, maxW, 158, 400, DISPLAY, 56);
  ctx.fillStyle = t.ink;
  ctx.fillText(title, tx - 4, 190);

  ctx.save();
  ctx.translate(tx, 226);
  ctx.rotate(-0.018);
  const size = fit(ctx, o.username.toUpperCase(), maxW - 44, 38, 400, DISPLAY, 20);
  const nw = Math.min(ctx.measureText(o.username.toUpperCase()).width + 36, maxW);
  ctx.fillStyle = t.ink;
  ctx.fillRect(0, 0, nw, size + 18);
  ctx.fillStyle = t.card;
  ctx.fillText(o.username.toUpperCase(), 18, size + 4);
  ctx.restore();

  ctx.font = f(700, 16, MONO);
  spacing(ctx, 1);
  ctx.fillStyle = t.muted;
  const srv = `${kind === 'welcome' ? 'ENTERING' : 'LEFT'} :: ${o.guildName.toUpperCase()}`;
  fit(ctx, srv, maxW, 16, 700, MONO, 11);
  ctx.fillText(srv, tx, 312);
  spacing(ctx, 0);

  const cx = (SX + CARD.x + CARD.w) / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = t.muted;
  ctx.font = f(700, 14, MONO);
  spacing(ctx, 3);
  ctx.fillText(kind === 'welcome' ? 'ADMIT ONE' : 'VOIDED', cx, 70);
  ctx.fillText('MEMBER', cx, 112);
  spacing(ctx, 0);

  const num = `#${o.memberCount}`;
  fit(ctx, num, 190, 104, 400, DISPLAY, 40);
  ctx.fillStyle = t.accent;
  ctx.fillText(num, cx, 200);

  const r = seeded(`${o.username}${o.memberCount}`);
  const bx = SX + 32, bw = CARD.x + CARD.w - SX - 64, by = 232, bh = 80;
  ctx.fillStyle = t.ink;
  let x = bx;
  while (x < bx + bw - 6) {
    const w = 2 + Math.floor(r() * 4);
    ctx.fillRect(x, by, Math.min(w, bx + bw - x), bh);
    x += w + 2 + Math.floor(r() * 3);
  }
  if (kind !== 'welcome') {
    ctx.strokeStyle = t.accent; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(bx - 6, by + bh + 4); ctx.lineTo(bx + bw + 6, by - 4); ctx.stroke();
  }
  ctx.font = f(500, 12, MONO);
  spacing(ctx, 2);
  ctx.fillStyle = t.muted;
  ctx.fillText(`UW-${String(o.memberCount).padStart(5, '0')}`, cx, 336);
  spacing(ctx, 0);
  ctx.font = f(800, 12, MONO);
  spacing(ctx, 3);
  ctx.fillStyle = t.ink;
  ctx.fillText('UNIQUE WELCOME', cx, 364);
  spacing(ctx, 0);
  ctx.textAlign = 'left';

  return { bx, bw, by, bh };
}

function paintDynamic(ctx, o, t, geo, phase, mq) {

  ctx.beginPath();
  ctx.arc(336 + 7, 61, 6, 0, Math.PI * 2);
  ctx.fillStyle = phase < 0.5 ? t.accent : `${t.accent}44`;
  ctx.fill();

  ctx.save();
  ctx.beginPath(); ctx.rect(CARD.x, 338, SX - CARD.x, 44); ctx.clip();
  ctx.fillStyle = t.onAccent;
  ctx.font = f(800, 17, MONO);
  spacing(ctx, 2);
  ctx.textBaseline = 'alphabetic';
  const off = -phase * mq.period;
  for (let x = off; x < SX; x += mq.period) ctx.fillText(mq.text, x, 366);
  spacing(ctx, 0);
  ctx.restore();

  const sx = geo.bx - 10 + phase * (geo.bw + 20);
  ctx.fillStyle = t.accent;
  ctx.fillRect(sx, geo.by - 10, 3, geo.bh + 20);
  ctx.fillStyle = `${t.accent}55`;
  ctx.fillRect(sx - 7, geo.by - 10, 7, geo.bh + 20);
}

async function prepare(o) {
  const t = THEMES[o.theme] ?? THEMES[DEFAULT_THEME];
  const opts = { kind: 'welcome', ...o };
  const base = createCanvas(W, H);
  const bctx = base.getContext('2d');
  const geo = await paintStatic(bctx, opts, t);

  const m = createCanvas(10, 10).getContext('2d');
  m.font = f(800, 17, MONO);
  spacing(m, 2);
  const text = marqueeText(opts);
  const mq = { text, period: Math.ceil(m.measureText(text).width) };
  return { opts, t, base, geo, mq };
}

export async function renderCard(o) {
  const { opts, t, base, geo, mq } = await prepare(o);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(base, 0, 0);
  paintDynamic(ctx, opts, t, geo, 0.35, mq);
  return canvas.toBuffer('image/png');
}

export async function renderAnimatedCard(o, { frames = 28, delay = 60 } = {}) {
  const { opts, t, base, geo, mq } = await prepare(o);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const raw = [];
  for (let i = 0; i < frames; i++) {
    ctx.drawImage(base, 0, 0);
    paintDynamic(ctx, opts, t, geo, i / frames, mq);
    raw.push(new Uint8Array(ctx.getImageData(0, 0, W, H).data));
    await new Promise((r) => setImmediate(r));
  }
  const pick = [raw[0], raw[Math.floor(frames / 2)]];
  const sample = new Uint8Array(pick.reduce((n, a) => n + a.length, 0));
  let off = 0;
  for (const a of pick) { sample.set(a, off); off += a.length; }
  const palette = quantize(sample, 256, { format: 'rgb444' });

  const gif = GIFEncoder();
  for (const data of raw) {
    gif.writeFrame(applyPalette(data, palette, 'rgb444'), W, H, { palette, delay, repeat: 0 });
    await new Promise((r) => setImmediate(r));
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

export async function fetchAvatar(user) {
  try {
    const url = user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });
    const res = await fetch(url);
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return undefined;
  }
}
