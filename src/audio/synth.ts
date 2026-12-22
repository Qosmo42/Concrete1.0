import { Rng } from '../core/random';

/**
 * Offline DSP: every one-shot and loop in the game is computed here into plain
 * sample arrays. Pure functions, so they can be unit tested without Web Audio.
 */
export const RATE = 44100;
const TAU = Math.PI * 2;

const make = (sec: number): Float32Array<ArrayBuffer> => new Float32Array(Math.floor(sec * RATE));

/** One-pole low-pass with a time-varying cutoff. */
class LP {
  private y = 0;
  step(x: number, hz: number): number { return (this.y += (1 - Math.exp((-TAU * hz) / RATE)) * (x - this.y)); }
}
/** Two-pole resonator for struck-metal modes and band-passed noise. */
class BP {
  private a = 0; private b = 0;
  step(x: number, hz: number, q: number): number {
    const f = 2 * Math.sin((Math.PI * Math.min(hz, RATE / 6)) / RATE);
    const hp = x - this.a - this.b / q;
    this.b += f * hp;
    this.a += f * this.b;
    return this.b;
  }
}
function finish(b: Float32Array<ArrayBuffer>, peak = 0.9, fadeOut = 0.02): Float32Array<ArrayBuffer> {
  let m = 1e-6, mean = 0;
  for (const s of b) mean += s;
  mean /= b.length;
  const f = Math.floor(fadeOut * RATE);
  for (let i = 0; i < b.length; i++) {
    b[i] = (b[i]! - mean) * Math.min(1, i / 24) * Math.min(1, (b.length - i) / f);
    m = Math.max(m, Math.abs(b[i]!));
  }
  for (let i = 0; i < b.length; i++) b[i]! *= peak / m;
  return b;
}
/** Folds the tail over the head so a buffer loops without a seam. */
function loopable(b: Float32Array<ArrayBuffer>, fade = 0.35, peak = 0.6): Float32Array<ArrayBuffer> {
  const f = Math.floor(fade * RATE), n = b.length - f, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / f;
    out[i] = i < f ? b[i]! * Math.sqrt(t) + b[n + i]! * Math.sqrt(1 - t) : b[i]!;
  }
  let m = 1e-6;
  for (const s of out) m = Math.max(m, Math.abs(s));
  for (let i = 0; i < n; i++) out[i]! *= peak / m;
  return out;
}
const env = (t: number, decay: number): number => (t < 0 ? 0 : Math.exp(-t * decay));

function modes(t: number, list: ReadonlyArray<readonly [number, number, number]>): number {
  let s = 0;
  if (t < 0) return 0;
  for (const [hz, amp, dec] of list) s += Math.sin(TAU * hz * t) * amp * Math.exp(-t * dec);
  return s;
}

/** Layers: supersonic crack, pressure thump, propellant body, action clatter, rolling tail. */
export function gunshot(seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(0.95), body = new LP(), body2 = new LP(), hp = new LP(), tail = new LP(), tail2 = new LP();
  const tune = r.range(0.94, 1.06), clack = r.range(0.026, 0.032);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    const crack = (n - hp.step(n, 2600)) * env(t, 95) * 1.25;
    ph += (TAU * (44 + 125 * env(t, 32)) * tune) / RATE;
    const thump = Math.sin(ph) * env(t, 13) * 1.7;
    const prop = body2.step(body.step(n, 240 + 3400 * env(t, 26)), 5200) * env(t, 17) * 3;
    const mech = modes(t - clack, [[1870 * tune, 0.2, 75], [3120, 0.14, 95], [4710, 0.1, 120]]) + (t > clack ? (r.next() - 0.5) * 0.35 * env(t - clack, 170) : 0);
    const roll = tail2.step(tail.step(n, 420 + 300 * env(t, 6)), 900) * env(t, 5.2) * Math.min(1, t * 22) * 1.5;
    b[i] = Math.tanh((crack + thump + prop) * 1.7) + mech * 0.75 + roll * 0.55;
  }
  return finish(b, 0.95, 0.1);
}

export function explosion(seed: number, size: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(1.5 + size * 1.5), lp = new LP(), lp2 = new LP(), rumble = new LP(), rumble2 = new LP(), hp = new LP();
  const slow = 1 / (0.5 + size * 0.7);
  let ph = 0, crackle = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    const blast = lp2.step(lp.step(n, 110 + 5200 * env(t, 9 * slow)), 7000) * env(t, 4.4 * slow) * 3.4;
    ph += (TAU * (24 + (70 + 30 / size) * env(t, 9 * slow))) / RATE;
    const sub = Math.sin(ph) * env(t, 3.6 * slow) * 1.5;
    const low = rumble2.step(rumble.step(n, 95), 160) * env(t, 1.7 * slow) * Math.min(1, t * 9) * 9;
    if (r.next() < 0.0022 * env(t, 1.8 * slow)) crackle = r.range(0.2, 0.9) * r.sign();
    crackle *= 0.982;
    const debris = (crackle * n - hp.step(crackle * n, 900)) * Math.min(1, t * 5);
    b[i] = Math.tanh((blast + sub) * 1.9) * 0.9 + low * 0.7 + debris * 0.42;
  }
  return finish(b, 0.95, 0.4);
}

export function metalHit(seed: number, kind: 'hull' | 'armor' | 'weak'): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(kind === 'armor' ? 0.5 : 0.28), bp = new BP();
  const f = kind === 'hull' ? r.range(1300, 1700) : kind === 'armor' ? r.range(620, 780) : r.range(420, 520);
  const d = kind === 'armor' ? 13 : 26;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    b[i] = modes(t, [[f, 0.5, d], [f * 1.593, 0.4, d * 1.3], [f * 2.332, 0.3, d * 1.7], [f * 3.17, 0.22, d * 2.4], [f * 4.6, 0.12, d * 3]])
      + n * env(t, 130) * 0.9 + (kind === 'weak' ? Math.tanh(bp.step(n, 900 * env(t, 8) + 120, 1.5) * 3) * env(t, 13) * 1.2 : 0);
  }
  return finish(b, 0.85);
}

export function dirtHit(seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(0.35), lp = new LP();
  for (let i = 0; i < b.length; i++) { const t = i / RATE; b[i] = lp.step(r.next() * 2 - 1, 300 + 2400 * env(t, 40)) * env(t, 19) + Math.sin(TAU * 95 * t) * env(t, 32) * 0.3; }
  return finish(b, 0.7);
}

export function plasmaShot(seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(0.5), lp = new LP();
  let ph = 0, pm = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, f = 170 + 1350 * env(t, 17);
    pm += (TAU * f * 1.47) / RATE;
    ph += (TAU * f) / RATE;
    b[i] = Math.sin(ph + Math.sin(pm) * 3.2 * env(t, 9)) * env(t, 9.5) * 0.8 + lp.step(r.next() * 2 - 1, 1500) * env(t, 15) * 0.9 + Math.sin(TAU * 62 * t) * env(t, 12) * 0.6;
  }
  return finish(b, 0.8, 0.05);
}
export function chargeUp(): Float32Array<ArrayBuffer> {
  const b = make(0.75);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, k = t / 0.75;
    ph += (TAU * (190 + 700 * k * k)) / RATE;
    b[i] = (Math.sin(ph) + Math.sin(ph * 1.503) * 0.5 + Math.sin(ph * 2.01) * 0.25) * k * k * (0.7 + 0.3 * Math.sin(TAU * 28 * t));
  }
  return finish(b, 0.6);
}
export function missileLaunch(seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(1.7), bp = new BP(), lp = new LP();
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    b[i] = Math.tanh(bp.step(n, 500 + 1500 * env(t, 2.2), 0.8) * 1.1) * Math.min(1, t * 20) * env(t, 2.1) + lp.step(n, 180) * env(t, 2.6) * 3;
  }
  return finish(b, 0.8, 0.3);
}
export function steam(): Float32Array<ArrayBuffer> {
  const r = new Rng(71), b = make(1.9), bp = new BP(), lp = new LP();
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    b[i] = (bp.step(n, 5200 - 2200 * Math.min(1, t), 0.9) * 0.7 + (n - lp.step(n, 3000)) * 0.35) * Math.min(1, t * 25) * env(t, 1.7) * (0.85 + 0.15 * Math.sin(TAU * 23 * t));
  }
  return finish(b, 0.6, 0.3);
}
/** Bolt lock, bolt release and dry trigger: short sequences of struck-steel modes. */
export function mechanism(hits: ReadonlyArray<readonly [number, number, number]>, seconds: number, seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(seconds);
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = 0;
    for (const [at, pitch, amp] of hits) {
      const u = t - at;
      if (u < 0 || u > 0.4) continue;
      s += amp * (modes(u, [[410 * pitch, 0.6, 38], [1130 * pitch, 0.5, 55], [2270 * pitch, 0.35, 70], [3890 * pitch, 0.2, 95]]) + (r.next() * 2 - 1) * env(u, 190) * 0.8);
    }
    b[i] = s;
  }
  return finish(b, 0.75);
}
export function casing(seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(0.5), f = r.range(3300, 4300);
  const hits = [0, r.range(0.09, 0.13), r.range(0.19, 0.24), r.range(0.28, 0.31)];
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = 0;
    hits.forEach((h, k) => { s += modes(t - h, [[f, 0.6, 30], [f * 1.71, 0.35, 42], [f * 2.6, 0.2, 60]]) * 0.6 ** k; });
    b[i] = s;
  }
  return finish(b, 0.5);
}

export interface Tone { hz: number; at: number; len: number; amp?: number }
/** Soft-edged tones for interface and warning signals. */
export function tones(list: readonly Tone[], seconds: number, harmonics = 0.25, peak = 0.5): Float32Array<ArrayBuffer> {
  const b = make(seconds);
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = 0;
    for (const n of list) {
      const u = t - n.at;
      if (u < 0 || u > n.len) continue;
      const e = Math.min(1, u * 250) * Math.min(1, (n.len - u) * 60) * (n.amp ?? 1);
      s += (Math.sin(TAU * n.hz * u) + harmonics * Math.sin(TAU * n.hz * 2 * u) + harmonics * 0.6 * Math.sin(TAU * n.hz * 3 * u)) * e;
    }
    b[i] = s;
  }
  return finish(b, peak);
}
export function hornSwell(root: number, seconds: number, rise: number): Float32Array<ArrayBuffer> {
  const b = make(seconds), lp = new LP(), lp2 = new LP();
  const voices = [1, 1.004, 0.997, 1.5, 0.5, 2.002];
  const ph = voices.map(() => 0);
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, e = Math.min(1, t / rise) ** 1.5 * Math.min(1, (seconds - t) / (seconds * 0.55));
    let s = 0;
    voices.forEach((v, k) => { ph[k] = (ph[k]! + (root * v) / RATE) % 1; s += (ph[k]! * 2 - 1) * (k < 3 ? 1 : 0.55); });
    b[i] = Math.tanh(lp2.step(lp.step(s, 120 + 1500 * e * e), 2600) * 0.9) * e;
  }
  return finish(b, 0.8, 0.2);
}
/** The whole grid spinning down. */
export function powerDown(): Float32Array<ArrayBuffer> {
  const r = new Rng(9), b = make(4.2), lp = new LP();
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, f = 28 + 190 * Math.exp(-t * 1.15);
    ph = (ph + f / RATE) % 1;
    const s = ph * 2 - 1 + Math.sin(TAU * ph * 2) * 0.6;
    b[i] = lp.step(s, f * 5) * env(t, 0.65) + modes(t, [[96, 1, 1.6], [143, 0.5, 2.2]]) * 0.8 + (r.next() - 0.5) * env(t, 8);
  }
  return finish(b, 0.85, 0.8);
}

// ---- loops ----
export function waspLoop(): Float32Array<ArrayBuffer> {
  const r = new Rng(3), b = make(2.35), bp = new BP();
  const f = [176, 179.3, 184.1, 171.7], ph = f.map(() => r.next());
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = 0;
    f.forEach((hz, k) => { ph[k] = (ph[k]! + (hz * (1 + 0.012 * Math.sin(TAU * (2 + k) * 0.5 * t))) / RATE) % 1; s += Math.abs(ph[k]! * 2 - 1) * 2 - 1 + Math.sin(TAU * ph[k]! * 5) * 0.35 + Math.sin(TAU * ph[k]! * 9) * 0.16; });
    b[i] = s * 0.25 + bp.step(r.next() * 2 - 1, 2900, 1.4) * 0.14;
  }
  return loopable(b);
}
export function lancerLoop(): Float32Array<ArrayBuffer> {
  const r = new Rng(4), b = make(2.85), bp = new BP(), lp = new LP();
  let a = 0, c = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    a += (TAU * 92) / RATE; c += (TAU * (1240 + 14 * Math.sin(TAU * 0.8 * t))) / RATE;
    const chop = 0.6 + 0.4 * Math.sin(a * 0.5);
    b[i] = bp.step(n, 620, 1.2) * 0.8 * chop + lp.step(n, 220) * 1.5 + (Math.sin(a) + Math.sin(a * 2.01) * 0.6 + Math.sin(a * 3.02) * 0.3) * 0.36 + (Math.sin(c) + 0.4 * Math.sin(c * 1.5)) * 0.07;
  }
  return loopable(b);
}
export function goliathLoop(): Float32Array<ArrayBuffer> {
  const r = new Rng(5), b = make(4.35), lp = new LP(), lp2 = new LP();
  const f = [31, 31.6, 46.7, 62.4, 93.2], ph = f.map(() => r.next());
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = 0;
    f.forEach((hz, k) => { ph[k] = (ph[k]! + hz / RATE) % 1; s += (ph[k]! * 2 - 1) * (k < 3 ? 1 : 0.5); });
    const beat = 0.62 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(TAU * 3.5 * t), 2);
    b[i] = lp.step(s, 260) * beat + lp2.step(r.next() * 2 - 1, 130) * 3 * beat;
  }
  return loopable(b);
}
export function windLoop(): Float32Array<ArrayBuffer> {
  const r = new Rng(6), b = make(9), bp = new BP(), lp = new LP(), lp2 = new LP();
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE, n = r.next() * 2 - 1;
    const g = 0.55 + 0.25 * Math.sin(TAU * t * 0.23) + 0.2 * Math.sin(TAU * t * 0.41 + 1);
    b[i] = bp.step(n, 300 + 360 * g, 2.1) * g * 0.5 + lp2.step(lp.step(n, 190), 260) * 2.2 * g;
  }
  return loopable(b, 1.2);
}
/** Distant industry: transformer hum, traffic wash and occasional far-off metal. */
export function cityLoop(): Float32Array<ArrayBuffer> {
  const r = new Rng(8), b = make(13), lp = new LP(), lp2 = new LP();
  const clangs = Array.from({ length: 7 }, () => [r.range(0.5, 11), r.range(150, 420), r.range(0.02, 0.07)] as const);
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = (Math.sin(TAU * 50 * t) + 0.6 * Math.sin(TAU * 100 * t) + 0.22 * Math.sin(TAU * 150 * t)) * 0.05 * (0.8 + 0.2 * Math.sin(TAU * 0.3 * t));
    s += lp2.step(lp.step(r.next() * 2 - 1, 320), 420) * (0.9 + 0.3 * Math.sin(TAU * 0.11 * t));
    for (const [at, hz, amp] of clangs) if (t > at && t < at + 2.5) s += modes(t - at, [[hz, 1, 2], [hz * 1.51, 0.6, 2.8], [hz * 2.43, 0.4, 3.6]]) * amp;
    b[i] = s;
  }
  return loopable(b, 1.4, 0.5);
}
/** Harmonic bed for the score: a dark, beating minor cluster. */
export function padLoop(): Float32Array<ArrayBuffer> {
  const b = make(9.4), f = [55, 55.27, 82.4, 82.65, 110.1, 130.8, 130.55, 164.8], ph = f.map((_, i) => i * 0.13);
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    let s = 0;
    f.forEach((hz, k) => { ph[k] = (ph[k]! + hz / RATE) % 1; s += (ph[k]! * 2 - 1) * (k > 4 ? 0.42 : 1) * (0.7 + 0.3 * Math.sin(TAU * t * (0.11 + k * 0.023) + k)); });
    b[i] = s;
  }
  return loopable(b, 1.4, 0.5);
}
export function pulse(accent: boolean): Float32Array<ArrayBuffer> {
  const r = new Rng(accent ? 1 : 2), b = make(accent ? 0.6 : 0.2), lp = new LP();
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / RATE;
    ph += (TAU * (accent ? 46 + 60 * env(t, 40) : 110)) / RATE;
    b[i] = accent ? Math.tanh(Math.sin(ph) * 1.8) * env(t, 8) + lp.step(r.next() - 0.5, 900) * env(t, 60) : (Math.sin(ph) + lp.step(r.next() * 2 - 1, 2400)) * env(t, 34);
  }
  return finish(b, 0.8, 0.03);
}
/** Open-air impulse response: sparse building slaps over a darkening diffuse tail. */
export function impulse(seed: number): Float32Array<ArrayBuffer> {
  const r = new Rng(seed), b = make(3), lp = new LP();
  for (let i = 0; i < b.length; i++) { const t = i / RATE; b[i] = lp.step(r.next() * 2 - 1, 350 + 5200 * env(t, 2.6)) * env(t, 2.3) * Math.min(1, t * 40) * 0.5; }
  for (let k = 0; k < 9; k++) {
    const at = Math.floor(r.range(0.06, 0.95) * RATE), a = r.range(0.4, 1) * env(at / RATE, 2.2) * r.sign();
    for (let j = 0; j < 260; j++) b[at + j]! += a * (r.next() * 2 - 1) * Math.exp(-j / 60);
  }
  return finish(b, 0.5, 0.4);
}
