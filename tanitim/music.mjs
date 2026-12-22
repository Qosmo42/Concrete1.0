// Tanıtım müziği: koddan sentezlenir (telif yok). Süre ve vurgular kaydın sahne zamanlarından okunur
// (out/timeline.json): açılışta logo vuruşu, her sahne başında hafif zil, kapanışta geniş akor. Çıktı: out/music.wav
import fs from 'fs';

const T = JSON.parse(fs.readFileSync('out/timeline.json', 'utf8'));
const DUR = Math.max(...T.frames) + 0.2;
const at = (name) => { const m = T.marks.find((x) => x.name === name); return m ? m.t : null; };
const cues = T.marks.filter((m) => !['giris', 'son'].includes(m.name)).map((m) => m.t);
const outroAt = at('kapanis') ?? DUR - 3;

const SR = 44100, N = Math.ceil(SR * DUR);
const L = new Float32Array(N), R = new Float32Array(N);
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const add = (t0, buf, g = 1, pan = 0) => { const i0 = Math.round(t0 * SR); const gl = g * Math.min(1, 1 - pan), gr = g * Math.min(1, 1 + pan); for (let i = 0; i < buf.length && i0 + i < N; i++) if (i0 + i >= 0) { L[i0 + i] += buf[i] * gl; R[i0 + i] += buf[i] * gr; } };
const gen = (dur, f) => { const n = Math.round(dur * SR), b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = f(i / SR); return b; };

const BPM = 112, BEAT = 60 / BPM, BAR = BEAT * 4;
const kick = gen(0.4, (t) => Math.sin(2 * Math.PI * (48 * t + (95 / 30) * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 8));
const hat = (() => { let lp = 0; return gen(0.05, (t) => { const n = rnd(); lp += 0.6 * (n - lp); return (n - lp) * Math.exp(-t * 90); }); })();
const snap = (() => { let lp = 0; return gen(0.18, (t) => { const n = rnd(); const hp = n - lp; lp += 0.3 * (n - lp); return hp * Math.exp(-t * 22); }); })();
const crash = (() => { let lp = 0; return gen(2.2, (t) => { const n = rnd(); lp += 0.18 * (n - lp); return (n - lp) * Math.exp(-t * 2.4) * 0.7; }); })();
const boom = gen(2.4, (t) => Math.sin(2 * Math.PI * (40 * t + 3 * (1 - Math.exp(-t * 6)))) * Math.exp(-t * 1.5) + rnd() * 0.15 * Math.exp(-t * 6));
const bell = (m, d = 1.2) => gen(d, (t) => { const f = mtof(m); return (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.01 * t) * Math.exp(-t * 5)) * Math.exp(-t * 3.2); });
const pluck = (m, d = 0.35) => gen(d, (t) => { const f = mtof(m); return (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 14)) * Math.exp(-t * 8); });
const bass = (m, d) => { let lp = 0; return gen(d, (t) => { const f = mtof(m); const s = (((t * f) % 1) * 2 - 1) * 0.5 + Math.sin(2 * Math.PI * f * t); lp += 0.07 * (s - lp); return lp * Math.min(1, t / 0.006) * Math.exp(-t * 2.2); }); };
function pad(t0, notes, dur, g, bright = 0.05) {
  let sl = 0, sr = 0;
  const n = Math.round(dur * SR), i0 = Math.round(t0 * SR);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR, env = Math.min(1, t / 0.6) * Math.min(1, (dur - t) / 0.8);
    let a = 0, b = 0; notes.forEach((m) => { const f = mtof(m); a += ((t * f * 1.003) % 1) * 2 - 1; b += ((t * f * 0.997) % 1) * 2 - 1; });
    sl += bright * (a - sl); sr += bright * (b - sr);
    L[i0 + i] += (sl / notes.length) * env * g; R[i0 + i] += (sr / notes.length) * env * g;
  }
}

// Akorlar: C – Am – F – G (aydınlık, ürün tanıtımı)
const CH = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
const ROOT = [36, 33, 41, 43];
const ARP = [[72, 76, 79, 76], [69, 72, 76, 72], [65, 69, 72, 69], [67, 71, 74, 71]];
const grooveStart = at('fabrika') ?? 4;

// Açılış: logo vuruşu + yumuşak zemin
add(0.15, boom, 0.6); add(0.15, crash, 0.25);
[72, 76, 79, 84].forEach((m, k) => add(0.5 + k * 0.18, bell(m), 0.12, k % 2 ? 0.3 : -0.3));
pad(0, CH[0], grooveStart + 0.5, 0.2, 0.03);
// Ritim: fabrika turundan kapanışa kadar
for (let t = grooveStart, bar = 0; t < outroAt - 0.01; t += BAR, bar++) {
  const c = bar % 4;
  pad(t, CH[c], Math.min(BAR, outroAt - t) + 0.3, 0.16);
  for (let b = 0; b < 4; b++) {
    const tb = t + b * BEAT;
    if (tb >= outroAt) break;
    add(tb, kick, 0.75);
    if (b % 2 === 1) add(tb, snap, 0.22, 0.05);
    add(tb + BEAT / 2, hat, 0.09, 0.25); add(tb + BEAT / 4, hat, 0.04, -0.2); add(tb + (3 * BEAT) / 4, hat, 0.04, -0.2);
    add(tb, bass(ROOT[c], BEAT * 0.9), 0.38);
    if (bar % 8 >= 2) { add(tb, pluck(ARP[c][b]), 0.07, -0.3); add(tb + BEAT / 2, pluck(ARP[c][(b + 2) % 4] + 12), 0.04, 0.3); }
  }
}
// Sahne geçişleri: hafif zil + çan
cues.filter((t) => t > grooveStart && t < outroAt - 0.5).forEach((t) => { add(t, crash, 0.12); add(t, bell(84, 0.8), 0.05, 0.2); });
// Kapanış: davul durur, geniş akor + logo vuruşu
add(outroAt, boom, 0.5); add(outroAt, crash, 0.25);
pad(outroAt, [48, 60, 64, 67, 72], DUR - outroAt, 0.28, 0.04);
[72, 76, 79, 84].forEach((m, k) => add(outroAt + 0.3 + k * 0.2, bell(m, 1.6), 0.11, k % 2 ? 0.3 : -0.3));

// Mastering
let peak = 0;
for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.15); R[i] = Math.tanh(R[i] * 1.15); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const g = 0.89 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  const t = i / SR, fade = Math.min(1, t / 0.05) * Math.min(1, (DUR - t) / 1.5);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g * fade)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g * fade)) * 32767), 46 + i * 4);
}
fs.writeFileSync('out/music.wav', buf);
console.log('✓ out/music.wav', DUR.toFixed(1), 'sn ·', cues.length, 'sahne vurgusu');
