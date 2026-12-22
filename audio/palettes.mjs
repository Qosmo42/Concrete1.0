// SFX palettes. Each defines the same 11 sounds with its own character. Pitched sounds (chime,
// success, swell) use the music's key so they sit in the harmony.
// Signature: fn(bus, t, { gain, pan, pitch, rng, key })
import { mallet, mtof, perc, place, placeBuf, sawOsc, squareOsc, SR, svf, TAU, ksPluck, onePoleHP, saturate } from "./dsp.mjs";

const semis = (p) => 2 ** ((p ?? 0) / 12);
const tonic = (key, oct) => key.degree(0, oct);
const triad = (key, oct) => [0, 2, 4, 7].map((d) => key.degree(d, oct));

// ---------- shared building blocks ----------
function noiseSweep(b, t, len, rng, { gain, pan = 0, f0, f1, q = 1.2, shape = 1.5, panSweep = true }) {
  const f = svf();
  place(b, t, len, pan, gain, (x) => {
    const u = x / len;
    const fc = f0 + (f1 - f0) * Math.sin(Math.PI * u) ** shape;
    return f(rng.bi(), fc, q).bp * Math.sin(Math.PI * u) ** 2 * 2.2;
  });
  if (panSweep) return;
}
function sweepTone(b, t, len, { gain, pan = 0, f0, f1, wave = "sine", curve = 1 }) {
  let ph = 0;
  const sq = squareOsc(0.5);
  const sw = sawOsc();
  place(b, t, len, pan, gain, (x) => {
    const u = Math.min(1, x / len);
    const f = f0 * (f1 / f0) ** (u ** curve);
    ph += (TAU * f) / SR;
    const env = Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.7;
    const v = wave === "square" ? sq(f) : wave === "saw" ? sw(f) : Math.sin(ph);
    return v * env;
  });
}
const simpleBell = (b, t, m, gain, pan, decay = 0.6, inharm = 2.76) =>
  place(b, t, decay * 4, pan, gain, (x) => {
    const f = mtof(m);
    return Math.min(1, x / 0.003) * (Math.sin(TAU * f * x) * Math.exp(-x / decay) + 0.35 * Math.sin(TAU * f * inharm * x) * Math.exp(-x / (decay * 0.3)));
  });
const fmGlass = (b, t, m, gain, pan, decay = 1.1) =>
  place(b, t, decay * 4, pan, gain, (x) => {
    const f = mtof(m);
    const mod = Math.sin(TAU * f * 3.01 * x) * 1.4 * Math.exp(-x / 0.12);
    return Math.min(1, x / 0.001) * (Math.sin(TAU * f * x + mod) * Math.exp(-x / decay) + 0.25 * Math.sin(TAU * f * 4.2 * x) * Math.exp(-x / (decay * 0.25)));
  });
const square8 = (b, t, m, len, gain, pan, pw = 0.5) => {
  const o = squareOsc(pw);
  const f = mtof(m);
  place(b, t, len, pan, gain, (x) => o(f) * (x < len - 0.01 ? 1 : Math.max(0, (len - x) / 0.01)));
};
const lfsrNoise = (b, t, len, gain, pan, rate = 8000, decay = 0.08) => {
  let reg = 0x7fff;
  let held = 0;
  let acc = 0;
  place(b, t, len, pan, gain, (x) => {
    acc += rate / SR;
    while (acc >= 1) {
      acc -= 1;
      const bit = (reg ^ (reg >> 1)) & 1;
      reg = (reg >> 1) | (bit << 14);
      held = reg & 1 ? 1 : -1;
    }
    return held * perc(x, 0.001, decay);
  });
};
const wood = (b, t, f, gain, pan, rng) => {
  const flt = svf();
  place(b, t, 0.2, pan, gain, (x) => flt(x < 0.002 ? rng.bi() * 4 : 0, f, 18).bp * 0.35 + Math.sin(TAU * f * 0.5 * x) * perc(x, 0.001, 0.025) * 0.4);
};

// ---------- palettes ----------
const softUi = {
  click: (b, t, o) => place(b, t, 0.06, o.pan, 0.5 * o.gain, (x) => Math.sin(TAU * 1400 * semis(o.pitch) * x) * perc(x, 0.0008, 0.01) + Math.sin(TAU * 600 * x) * perc(x, 0.001, 0.015) * 0.5),
  pop: (b, t, o) => {
    let ph = 0;
    place(b, t, 0.14, o.pan, 0.45 * o.gain, (x) => {
      ph += (TAU * 640 * semis(o.pitch) * (0.6 + 0.4 * Math.exp(-x / 0.02))) / SR;
      return Math.sin(ph) * perc(x, 0.002, 0.035);
    });
  },
  whoosh: (b, t, o) => noiseSweep(b, t, 0.5, o.rng, { gain: 0.35 * o.gain, pan: o.pan, f0: 400, f1: 2200 }),
  tick: (b, t, o) => place(b, t, 0.05, o.pan, 0.3 * o.gain, (x) => Math.sin(TAU * 2200 * semis(o.pitch) * x) * perc(x, 0.0005, 0.008)),
  chime: (b, t, o) => {
    const m = tonic(o.key, 6) + (o.pitch ?? 0);
    simpleBell(b, t, m, 0.22 * o.gain, o.pan - 0.1);
    simpleBell(b, t + 0.07, m + 7, 0.18 * o.gain, o.pan + 0.1, 0.8);
  },
  success: (b, t, o) => triad(o.key, 5).forEach((m, i) => simpleBell(b, t + i * 0.07, m + 12 + (o.pitch ?? 0), 0.16 * o.gain, -0.3 + i * 0.2, 0.5 + i * 0.1)),
  swell: (b, t, o) =>
    triad(o.key, 4).forEach((m, i) =>
      place(b, t, 3.2, -0.4 + i * 0.25, 0.06 * o.gain, (x) => {
        const f = mtof(m + (o.pitch ?? 0));
        const env = x < 1.2 ? (x / 1.2) ** 2 : Math.exp(-(x - 1.2) / 0.8);
        return env * (Math.sin(TAU * f * x) + 0.25 * Math.sin(TAU * 2 * f * x + 1));
      }),
    ),
  error: (b, t, o) => [0, 0.12].forEach((d) => place(b, t + d, 0.12, o.pan, 0.25 * o.gain, (x) => (Math.sin(TAU * 220 * x) + 0.3 * Math.sin(TAU * 330 * x)) * perc(x, 0.003, 0.05))),
  "type-key": (b, t, o) => {
    const f = svf();
    place(b, t, 0.04, o.pan, 0.22 * o.gain, (x) => f(o.rng.bi(), 3000 + o.rng.next() * 800, 2).bp * perc(x, 0.0005, 0.006) * 2);
  },
  riser: (b, t, o) => {
    sweepTone(b, t, 1.2, { gain: 0.14 * o.gain, pan: o.pan, f0: 300, f1: 1200, curve: 1.4 });
    noiseSweep(b, t, 1.2, o.rng, { gain: 0.16 * o.gain, f0: 500, f1: 3500 });
  },
  hit: (b, t, o) => {
    let ph = 0;
    place(b, t, 0.6, o.pan, 0.5 * o.gain, (x) => {
      ph += (TAU * (70 + 90 * Math.exp(-x / 0.04))) / SR;
      return Math.sin(ph) * perc(x, 0.002, 0.18);
    });
  },
};

const glassy = {
  click: (b, t, o) => fmGlass(b, t, 96 + (o.pitch ?? 0), 0.16 * o.gain, o.pan, 0.06),
  pop: (b, t, o) => {
    fmGlass(b, t, 88 + (o.pitch ?? 0), 0.2 * o.gain, o.pan, 0.15);
    place(b, t, 0.05, o.pan, 0.18 * o.gain, (x) => Math.sin(TAU * 900 * x) * perc(x, 0.001, 0.01));
  },
  whoosh: (b, t, o) => {
    noiseSweep(b, t, 0.55, o.rng, { gain: 0.24 * o.gain, pan: o.pan, f0: 1500, f1: 7000, q: 2.2 });
    [0, 4, 7].forEach((d, i) => fmGlass(b, t + 0.2 + i * 0.04, tonic(o.key, 7) + d, 0.03 * o.gain, -0.4 + i * 0.4, 0.4));
  },
  tick: (b, t, o) => fmGlass(b, t, 100 + (o.pitch ?? 0), 0.12 * o.gain, o.pan, 0.04),
  chime: (b, t, o) => {
    const m = tonic(o.key, 6) + (o.pitch ?? 0);
    fmGlass(b, t, m + 12, 0.2 * o.gain, o.pan - 0.15, 1.3);
    fmGlass(b, t + 0.09, m + 19, 0.15 * o.gain, o.pan + 0.15, 1.5);
  },
  success: (b, t, o) => [0, 2, 4, 7, 9].forEach((d, i) => fmGlass(b, t + i * 0.055, o.key.degree(d, 6) + (o.pitch ?? 0), 0.12 * o.gain, -0.5 + i * 0.25, 0.9 + i * 0.15)),
  swell: (b, t, o) => {
    noiseSweep(b, t, 2.4, o.rng, { gain: 0.08 * o.gain, f0: 2000, f1: 9000, q: 3, shape: 0.6 });
    triad(o.key, 6).forEach((m, i) => place(b, t, 3, -0.3 + i * 0.2, 0.035 * o.gain, (x) => Math.sin(TAU * mtof(m) * x) * (x < 1.4 ? (x / 1.4) ** 2 : Math.exp(-(x - 1.4) / 0.7)) * (1 + 0.3 * Math.sin(TAU * 6 * x))));
  },
  error: (b, t, o) => [0, 0.1].forEach((d, i) => fmGlass(b, t + d, 70 - i + (o.pitch ?? 0), 0.18 * o.gain, o.pan, 0.25)),
  "type-key": (b, t, o) => fmGlass(b, t, 98 + Math.floor(o.rng.next() * 5), 0.06 * o.gain, o.pan + o.rng.bi() * 0.2, 0.03),
  riser: (b, t, o) => {
    noiseSweep(b, t, 1.4, o.rng, { gain: 0.12 * o.gain, f0: 1200, f1: 9000, q: 3, shape: 0.8 });
    for (let i = 0; i < 10; i++) fmGlass(b, t + i * 0.13, tonic(o.key, 6) + [0, 4, 7, 12][i % 4] + Math.floor(i / 4) * 12, 0.03 * o.gain * (0.4 + i / 10), -0.5 + (i % 5) * 0.25, 0.3);
  },
  hit: (b, t, o) => {
    fmGlass(b, t, tonic(o.key, 5), 0.18 * o.gain, 0, 1.6);
    let ph = 0;
    place(b, t, 0.5, 0, 0.35 * o.gain, (x) => {
      ph += (TAU * (60 + 70 * Math.exp(-x / 0.05))) / SR;
      return Math.sin(ph) * perc(x, 0.002, 0.2);
    });
  },
};

const punchy = {
  click: (b, t, o) => {
    place(b, t, 0.08, o.pan, 0.6 * o.gain, (x) => saturate(Math.sin(TAU * 180 * x) * perc(x, 0.0005, 0.02) + o.rng.bi() * perc(x, 0.0002, 0.003), 2));
  },
  pop: (b, t, o) => {
    let ph = 0;
    place(b, t, 0.16, o.pan, 0.55 * o.gain, (x) => {
      ph += (TAU * 420 * semis(o.pitch) * (0.4 + 0.9 * Math.exp(-x / 0.012))) / SR;
      return saturate(Math.sin(ph) * perc(x, 0.001, 0.05), 2.5);
    });
  },
  whoosh: (b, t, o) => noiseSweep(b, t, 0.32, o.rng, { gain: 0.5 * o.gain, pan: o.pan, f0: 200, f1: 3000, q: 0.9, shape: 2.5 }),
  tick: (b, t, o) => place(b, t, 0.04, o.pan, 0.4 * o.gain, (x) => saturate(Math.sin(TAU * 1600 * semis(o.pitch) * x) * perc(x, 0.0003, 0.006), 3)),
  chime: (b, t, o) => {
    const m = tonic(o.key, 5) + (o.pitch ?? 0);
    [0, 7, 12].forEach((d) => {
      const sw = sawOsc();
      const f = svf();
      place(b, t, 0.6, o.pan, 0.09 * o.gain, (x) => f(sw(mtof(m + d)), 300 + 4000 * Math.exp(-x / 0.12), 1.5).lp * perc(x, 0.002, 0.25));
    });
  },
  success: (b, t, o) =>
    [0, 4, 7, 12].forEach((d, i) => {
      const sw = sawOsc();
      const f = svf();
      const m = tonic(o.key, 5) + d + (o.pitch ?? 0);
      place(b, t + i * 0.05, 0.5, -0.3 + i * 0.2, 0.08 * o.gain, (x) => f(sw(mtof(m)), 400 + 5000 * Math.exp(-x / 0.1), 2).lp * perc(x, 0.002, 0.22));
    }),
  swell: (b, t, o) => {
    noiseSweep(b, t, 1.6, o.rng, { gain: 0.2 * o.gain, f0: 150, f1: 2500, q: 0.8, shape: 0.7 });
    sweepTone(b, t, 1.6, { gain: 0.12 * o.gain, f0: 55, f1: 110, wave: "saw" });
  },
  error: (b, t, o) => {
    const sw = sawOsc();
    place(b, t, 0.3, o.pan, 0.25 * o.gain, (x) => saturate(sw(110 - 40 * x) * perc(x, 0.002, 0.12), 3));
  },
  "type-key": (b, t, o) => place(b, t, 0.04, o.pan, 0.35 * o.gain, (x) => saturate(o.rng.bi() * perc(x, 0.0003, 0.004) + Math.sin(TAU * 240 * x) * perc(x, 0.0005, 0.01), 2)),
  riser: (b, t, o) => {
    noiseSweep(b, t, 1.0, o.rng, { gain: 0.3 * o.gain, f0: 300, f1: 6000, q: 1.5, shape: 0.6 });
    sweepTone(b, t, 1.0, { gain: 0.12 * o.gain, f0: 100, f1: 800, wave: "saw", curve: 2 });
  },
  hit: (b, t, o) => {
    let ph = 0;
    place(b, t, 0.9, 0, 0.8 * o.gain, (x) => {
      ph += (TAU * (45 + 160 * Math.exp(-x / 0.03))) / SR;
      return saturate(Math.sin(ph) * perc(x, 0.001, 0.3) + o.rng.bi() * perc(x, 0.001, 0.04) * 0.6, 2.2);
    });
  },
};

const retro = {
  click: (b, t, o) => square8(b, t, 84 + (o.pitch ?? 0), 0.03, 0.14 * o.gain, o.pan, 0.25),
  pop: (b, t, o) => {
    const sq = squareOsc(0.5);
    place(b, t, 0.09, o.pan, 0.13 * o.gain, (x) => sq(500 * semis(o.pitch) * 2 ** (x * 18)) * (1 - x / 0.09));
  },
  whoosh: (b, t, o) => lfsrNoise(b, t, 0.35, 0.12 * o.gain, o.pan, 4000, 0.12),
  tick: (b, t, o) => square8(b, t, 91 + (o.pitch ?? 0), 0.02, 0.1 * o.gain, o.pan, 0.125),
  chime: (b, t, o) => {
    const m = tonic(o.key, 6) + (o.pitch ?? 0);
    square8(b, t, m, 0.07, 0.11 * o.gain, o.pan, 0.25);
    square8(b, t + 0.07, m + 7, 0.25, 0.11 * o.gain, o.pan, 0.25);
  },
  success: (b, t, o) => [0, 4, 7, 12, 16, 19, 24].forEach((d, i) => square8(b, t + i * 0.045, tonic(o.key, 5) + d + (o.pitch ?? 0), i === 6 ? 0.3 : 0.045, 0.1 * o.gain, o.pan, 0.5)),
  swell: (b, t, o) => {
    for (let i = 0; i < 24; i++) square8(b, t + i * 0.06, tonic(o.key, 4) + [0, 4, 7][i % 3] + Math.floor(i / 6) * 2, 0.06, 0.05 * o.gain * (i / 24), o.pan, 0.25);
  },
  error: (b, t, o) => {
    const sq = squareOsc(0.5);
    place(b, t, 0.36, o.pan, 0.12 * o.gain, (x) => sq(180 - 120 * (x / 0.36)) * (Math.floor(x * 30) % 2 === 0 ? 1 : 0.5));
  },
  "type-key": (b, t, o) => square8(b, t, 76 + Math.floor(o.rng.next() * 6), 0.018, 0.07 * o.gain, o.pan, 0.125),
  riser: (b, t, o) => {
    const sq = squareOsc(0.5);
    place(b, t, 1.0, o.pan, 0.09 * o.gain, (x) => sq(150 * 2 ** (x * 2.5)) * (0.4 + 0.6 * x));
  },
  hit: (b, t, o) => {
    lfsrNoise(b, t, 0.5, 0.2 * o.gain, 0, 1500, 0.2);
    const tri = (f, x) => 1 - 4 * Math.abs(((f * x) % 1) - 0.5);
    place(b, t, 0.4, 0, 0.3 * o.gain, (x) => tri(110 * 2 ** (-x * 4), x) * perc(x, 0.001, 0.15));
  },
};

const organic = {
  click: (b, t, o) => wood(b, t, 2200 * semis(o.pitch), 0.35 * o.gain, o.pan, o.rng),
  pop: (b, t, o) => {
    let ph = 0;
    place(b, t, 0.12, o.pan, 0.45 * o.gain, (x) => {
      ph += (TAU * 300 * semis(o.pitch) * (0.7 + 1.2 * Math.exp(-x / 0.008))) / SR;
      return Math.sin(ph) * perc(x, 0.003, 0.03);
    });
  },
  whoosh: (b, t, o) => {
    const f = svf();
    place(b, t, 0.6, o.pan, 0.3 * o.gain, (x) => f(o.rng.bi(), 700 + 900 * Math.sin((Math.PI * x) / 0.6), 0.6).lp * Math.sin((Math.PI * x) / 0.6) ** 2 * 1.5);
  },
  tick: (b, t, o) => wood(b, t, 3200 * semis(o.pitch), 0.22 * o.gain, o.pan, o.rng),
  chime: (b, t, o) => {
    const m = tonic(o.key, 5) + (o.pitch ?? 0);
    placeBuf(b, t, mallet(mtof(m + 12), 1.5, [[1, 1, 0.55], [5.9, 0.2, 0.04]]), o.pan, 0.22 * o.gain);
    placeBuf(b, t + 0.1, mallet(mtof(m + 19), 1.5, [[1, 1, 0.55], [5.9, 0.2, 0.04]]), o.pan + 0.2, 0.18 * o.gain);
  },
  success: (b, t, o) => [0, 2, 4, 7].forEach((d, i) => placeBuf(b, t + i * 0.08, mallet(mtof(o.key.degree(d, 5) + 12 + (o.pitch ?? 0)), 1.4, [[1, 1, 0.5], [3.93, 0.3, 0.06]]), -0.3 + i * 0.2, 0.2 * o.gain)),
  swell: (b, t, o) => {
    const f = svf();
    place(b, t, 2.4, 0, 0.12 * o.gain, (x) => f(o.rng.bi(), 500 + 700 * (x / 2.4), 0.6).lp * (x < 1.6 ? (x / 1.6) ** 2 : Math.exp(-(x - 1.6) / 0.4)) * 2);
    triad(o.key, 4).forEach((m, i) => placeBuf(b, t + 1.5 + i * 0.03, ksPluck(mtof(m), 2.5, { brightness: 0.4, decay: 2, rng: o.rng }), -0.3 + i * 0.2, 0.1 * o.gain));
  },
  error: (b, t, o) => [0, 0.14].forEach((d) => wood(b, t + d, 380, 0.4 * o.gain, o.pan, o.rng)),
  "type-key": (b, t, o) => wood(b, t, 1600 + o.rng.next() * 900, 0.16 * o.gain, o.pan + o.rng.bi() * 0.2, o.rng),
  riser: (b, t, o) => {
    const f = svf();
    place(b, t, 1.3, o.pan, 0.2 * o.gain, (x) => f(o.rng.bi(), 300 + 2500 * (x / 1.3) ** 2, 1.2).bp * (x / 1.3) ** 1.5 * 2);
    for (let i = 0; i < 8; i++) shakerTick(b, t + 0.3 + i * (0.12 - i * 0.008), 0.05 * o.gain * (0.4 + i / 8), o.rng);
  },
  hit: (b, t, o) => {
    let ph = 0;
    const flt = svf();
    place(b, t, 1.0, 0, 0.6 * o.gain, (x) => {
      ph += (TAU * (68 + 40 * Math.exp(-x / 0.03))) / SR;
      return Math.sin(ph) * perc(x, 0.002, 0.3) + flt(o.rng.bi(), 500, 0.8).lp * perc(x, 0.001, 0.05);
    });
  },
};
function shakerTick(b, t, gain, rng) {
  const hp = onePoleHP(4000);
  place(b, t, 0.06, 0.3, gain, (x) => hp(rng.bi()) * perc(x, 0.004, 0.02));
}

/** Scale a palette's level (square waves read loud at low peak; glass is quiet). */
const scaled = (pal, k, per = {}) => Object.fromEntries(Object.entries(pal).map(([n, fn]) => [n, (b, t, o) => fn(b, t, { ...o, gain: o.gain * k * (per[n] ?? 1) })]));

export const PALETTES = {
  "soft-ui": softUi,
  glassy: scaled(glassy, 1, { click: 2.2, tick: 2.4, "type-key": 3.5, pop: 1.4 }),
  punchy,
  "retro-8bit": scaled(retro, 2.2, { swell: 2, hit: 0.6 }),
  organic,
};
