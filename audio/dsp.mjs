// Tiny DSP toolkit: buses, oscillators, filters, envelopes, reverb/delay, WAV writer.
// Pure Node, no packages. Everything renders offline at 48 kHz stereo.
import fs from "node:fs";

export const SR = 48000;
export const TAU = Math.PI * 2;

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const dbToGain = (db) => 10 ** (db / 20);
export const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Seeded RNG: returns { next() in [0,1), bi() in [-1,1), pick(arr), chance(p) }. */
export function makeRng(seed = 1) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  return { next, bi: () => next() * 2 - 1, pick: (a) => a[Math.floor(next() * a.length)], chance: (p) => next() < p, range: (a, b) => a + (b - a) * next() };
}

export const bus = (n) => [new Float32Array(n), new Float32Array(n)];
export const panGains = (p) => [Math.cos(((p + 1) * Math.PI) / 4), Math.sin(((p + 1) * Math.PI) / 4)];

/** Render mono fn(t, i) over [t0, t0+len) into a stereo bus at pan p. */
export function place(b, t0, len, p, gain, fn) {
  const N = b[0].length;
  const [gl, gr] = panGains(p);
  const s0 = Math.round(t0 * SR);
  const s1 = Math.min(N, Math.round((t0 + len) * SR));
  for (let i = Math.max(0, s0); i < s1; i++) {
    const v = fn((i - s0) / SR, i - s0) * gain;
    b[0][i] += v * gl;
    b[1][i] += v * gr;
  }
}

/** Write a mono Float32Array into a bus at t0. */
export function placeBuf(b, t0, buf, p = 0, gain = 1) {
  const N = b[0].length;
  const [gl, gr] = panGains(p);
  const s0 = Math.round(t0 * SR);
  for (let i = 0; i < buf.length; i++) {
    const k = s0 + i;
    if (k < 0) continue;
    if (k >= N) break;
    b[0][k] += buf[i] * gain * gl;
    b[1][k] += buf[i] * gain * gr;
  }
}

export function mixInto(dst, src, gain = 1) {
  for (let c = 0; c < 2; c++) for (let i = 0; i < dst[c].length; i++) dst[c][i] += src[c][i] * gain;
}

// ---------- oscillators (stateful closures; call with frequency each sample) ----------
const polyblep = (t, dt) => {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
};
export function sawOsc(phase0 = 0) {
  let ph = phase0;
  return (f) => {
    const dt = f / SR;
    ph += dt;
    if (ph >= 1) ph -= 1;
    return 2 * ph - 1 - polyblep(ph, dt);
  };
}
export function squareOsc(pw = 0.5, phase0 = 0) {
  let ph = phase0;
  return (f, w = pw) => {
    const dt = f / SR;
    ph += dt;
    if (ph >= 1) ph -= 1;
    let v = ph < w ? 1 : -1;
    v += polyblep(ph, dt);
    v -= polyblep((ph + 1 - w) % 1, dt);
    return v;
  };
}
export function sineOsc(phase0 = 0) {
  let ph = phase0;
  return (f) => {
    ph += f / SR;
    if (ph >= 1) ph -= 1;
    return Math.sin(TAU * ph);
  };
}
export function triOsc(phase0 = 0) {
  let ph = phase0;
  return (f) => {
    ph += f / SR;
    if (ph >= 1) ph -= 1;
    return 1 - 4 * Math.abs(ph - 0.5);
  };
}

// ---------- filters ----------
/** TPT state-variable filter. call(x, cutoffHz, q) -> { lp, bp, hp }. */
export function svf() {
  let ic1 = 0;
  let ic2 = 0;
  return (x, fc, q = 0.707) => {
    const g = Math.tan((Math.PI * Math.min(fc, SR * 0.45)) / SR);
    const k = 1 / q;
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = x - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    return { lp: v2, bp: v1, hp: x - k * v1 - v2 };
  };
}
export function onePoleLP(fc) {
  const a = Math.exp((-TAU * fc) / SR);
  let y = 0;
  return (x) => (y = x * (1 - a) + y * a);
}
export function onePoleHP(fc) {
  const lp = onePoleLP(fc);
  return (x) => x - lp(x);
}

/** Filter a whole bus in place with an SVF mode and (optionally time-varying) cutoff fn(t). */
export function filterBus(b, mode, fcFn, q = 0.707) {
  for (let c = 0; c < 2; c++) {
    const f = svf();
    const x = b[c];
    for (let i = 0; i < x.length; i++) x[i] = f(x[i], typeof fcFn === "number" ? fcFn : fcFn(i / SR), q)[mode];
  }
}

export const saturate = (x, drive = 1) => Math.tanh(x * drive) / Math.tanh(drive);

export function saturateBus(b, drive = 1.5) {
  for (let c = 0; c < 2; c++) for (let i = 0; i < b[c].length; i++) b[c][i] = saturate(b[c][i], drive);
}

// ---------- envelopes ----------
/** Attack-decay-sustain-release envelope at time t for a note of length `len` (release after len). */
export function adsr(t, a, d, s, r, len) {
  if (t < 0) return 0;
  let v;
  if (t < a) v = t / a;
  else if (t < a + d) v = 1 - (1 - s) * ((t - a) / d);
  else v = s;
  if (t > len) v *= Math.max(0, 1 - (t - len) / r);
  return v;
}
export const perc = (t, a, decay) => (t < a ? t / a : Math.exp(-(t - a) / decay));

// ---------- physical-ish models ----------
/** Karplus-Strong pluck: returns a mono buffer. brightness 0..1, decay ~ seconds to -60 dB. */
export function ksPluck(f, len, { brightness = 0.6, decay = 2, rng, pickPos = 0.2 } = {}) {
  const n = Math.round(len * SR);
  const out = new Float32Array(n);
  const period = SR / f;
  const L = Math.max(2, Math.floor(period));
  const frac = period - L;
  const buf = new Float32Array(L + 1);
  // excitation: filtered noise burst with pick-position comb
  let lp = 0;
  const bright = 0.15 + 0.85 * brightness;
  for (let i = 0; i <= L; i++) {
    const r = rng ? rng.bi() : Math.random() * 2 - 1;
    lp = lp + bright * (r - lp);
    buf[i] = lp;
  }
  const pp = Math.max(1, Math.floor(L * pickPos));
  for (let i = L; i >= pp; i--) buf[i] -= buf[i - pp] * 0.5;
  const loss = Math.pow(0.001, 1 / (f * decay)); // per-period loss to reach -60 dB after `decay` s
  let idx = 0;
  let prev = 0;
  const damp = 0.5 - 0.15 * (1 - brightness);
  for (let i = 0; i < n; i++) {
    const a = buf[idx];
    const b = buf[(idx + 1) % (L + 1)];
    const cur = a + (b - a) * frac;
    const y = loss * (damp * cur + (1 - damp) * prev);
    prev = cur;
    out[i] = cur;
    buf[idx] = y;
    idx = (idx + 1) % (L + 1);
  }
  return out;
}

/** Modal/FM mallet (marimba, glock, kalimba): sum of decaying partials. */
export function mallet(f, len, partials) {
  const n = Math.round(len * SR);
  const out = new Float32Array(n);
  for (const [ratio, amp, decay] of partials) {
    const w = (TAU * f * ratio) / SR;
    for (let i = 0; i < n; i++) out[i] += Math.sin(w * i) * amp * Math.exp(-i / SR / decay);
  }
  const atk = Math.round(0.002 * SR);
  for (let i = 0; i < atk && i < n; i++) out[i] *= i / atk;
  return out;
}

// ---------- effects ----------
/** Freeverb-style stereo reverb; returns a new bus containing only the wet signal. */
export function reverb(b, { size = 0.82, damp = 0.35, width = 1, predelay = 0.012 } = {}) {
  const N = b[0].length;
  const out = bus(N);
  const combsMs = [25.3, 26.9, 28.9, 30.7, 32.2, 33.8, 35.3, 36.7];
  const apMs = [12.6, 10.0, 7.7, 5.1];
  const pd = Math.round(predelay * SR);
  [0, 1].forEach((ch) => {
    const spread = ch ? 0.52 : 0;
    const combs = combsMs.map((ms) => ({ buf: new Float32Array(Math.round(((ms + spread) * SR) / 1000)), i: 0, lp: 0 }));
    const aps = apMs.map((ms) => ({ buf: new Float32Array(Math.round(((ms + spread) * SR) / 1000)), i: 0 }));
    const x = b[0].map((v, i) => (v + b[1][i]) * 0.5);
    const y = out[ch];
    for (let n = 0; n < N; n++) {
      const inp = n >= pd ? x[n - pd] * 0.15 : 0;
      let s = 0;
      for (const c of combs) {
        const o = c.buf[c.i];
        c.lp = o * (1 - damp) + c.lp * damp;
        c.buf[c.i] = inp + c.lp * size;
        c.i = (c.i + 1) % c.buf.length;
        s += o;
      }
      for (const a of aps) {
        const o = a.buf[a.i];
        const v = -s + o;
        a.buf[a.i] = s + o * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        s = v;
      }
      y[n] = s;
    }
  });
  if (width < 1) {
    for (let n = 0; n < N; n++) {
      const m = (out[0][n] + out[1][n]) * 0.5;
      out[0][n] = m + (out[0][n] - m) * width;
      out[1][n] = m + (out[1][n] - m) * width;
    }
  }
  return out;
}

/** Ping-pong delay; returns the wet bus. */
export function pingPong(b, time, fb = 0.35, lpHz = 4000) {
  const N = b[0].length;
  const out = bus(N);
  const d = Math.round(time * SR);
  const lpL = onePoleLP(lpHz);
  const lpR = onePoleLP(lpHz);
  for (let n = 0; n < N; n++) {
    const inL = b[0][n] + b[1][n];
    const fromR = n >= d ? out[1][n - d] : 0;
    const fromL = n >= d ? out[0][n - d] : 0;
    out[0][n] = lpL(inL * 0.5 + fromR * fb);
    out[1][n] = lpR(fromL * fb + (n >= d ? 0 : 0));
  }
  return out;
}

/** Multiply a bus by a gain curve fn(t). */
export function gainCurve(b, fn) {
  for (let i = 0; i < b[0].length; i++) {
    const g = fn(i / SR);
    b[0][i] *= g;
    b[1][i] *= g;
  }
}

/** Sidechain-style ducking envelope from trigger times: returns fn(t) -> gain. */
export function duckFn(times, { depth = 0.7, attack = 0.005, release = 0.18 } = {}) {
  const ts = [...times].sort((a, b) => a - b);
  let k = 0;
  return (t) => {
    while (k + 1 < ts.length && ts[k + 1] <= t) k++;
    if (ts.length === 0 || t < ts[0]) return 1;
    const dt = t - ts[k];
    const env = dt < attack ? dt / attack : Math.exp(-(dt - attack) / release);
    return 1 - depth * env;
  };
}

export function peak(b) {
  let p = 0;
  for (const ch of b) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

/** 32-bit float WAV. If peakDb is given the bus is normalised to it; else it's only clip-protected. */
export function writeWav(file, b, peakDb) {
  const N = b[0].length;
  const p = peak(b);
  let g = 1;
  if (peakDb != null && p > 0) g = dbToGain(peakDb) / p;
  else if (p > 0.98) g = 0.98 / p;
  const buf = Buffer.alloc(44 + N * 8);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + N * 8, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20); // IEEE float
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 8, 28);
  buf.writeUInt16LE(8, 32);
  buf.writeUInt16LE(32, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(N * 8, 40);
  for (let i = 0; i < N; i++) {
    buf.writeFloatLE(b[0][i] * g, 44 + i * 8);
    buf.writeFloatLE(b[1][i] * g, 44 + i * 8 + 4);
  }
  fs.writeFileSync(file, buf);
  return g;
}
