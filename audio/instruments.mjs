// Synthesised instruments. Each writes one note/hit into a stereo bus at time t (seconds).
import { makeRng, adsr, ksPluck, mallet, mtof, perc, place, placeBuf, sawOsc, SR, sineOsc, squareOsc, svf, TAU, triOsc, saturate, onePoleHP } from "./dsp.mjs";

// deterministic oscillator phases, so the same config always renders the same audio
const PH = makeRng(4242);
const rphase = () => PH.next();

// ---------- drums ----------
export function kick(b, t, { gain = 0.9, pan = 0, f0 = 150, f1 = 48, decay = 0.32, click = 0.25, drive = 1.2 } = {}) {
  let ph = 0;
  place(b, t, decay * 4, pan, gain, (x) => {
    const f = f1 + (f0 - f1) * Math.exp(-x / 0.035);
    ph += (TAU * f) / SR;
    const body = Math.sin(ph) * perc(x, 0.001, decay);
    const c = x < 0.004 ? (1 - x / 0.004) * click * Math.sin(TAU * 1800 * x) : 0;
    return saturate(body + c, drive);
  });
}

export function snare(b, t, rng, { gain = 0.5, pan = 0, tone = 190, decay = 0.16, lp = 7000, snap = 1 } = {}) {
  const f = svf();
  let ph = 0;
  place(b, t, decay * 5, pan, gain, (x) => {
    ph += (TAU * tone * (1 + 0.5 * Math.exp(-x / 0.01))) / SR;
    const body = Math.sin(ph) * perc(x, 0.001, 0.05) * 0.6;
    const nz = f(rng.bi(), lp, 0.7).lp * perc(x, 0.001, decay) * snap;
    return body + nz;
  });
}

export function clap(b, t, rng, { gain = 0.45, pan = 0, tone = 1300, decay = 0.12 } = {}) {
  const f = svf();
  place(b, t, 0.45, pan, gain, (x) => {
    const bursts = [0, 0.011, 0.022].reduce((s, o) => s + (x >= o && x < o + 0.009 ? 1 : 0), 0);
    const env = bursts > 0 ? 1 : x > 0.03 ? Math.exp(-(x - 0.03) / decay) : 0;
    return f(rng.bi(), tone, 1.6).bp * env * 2.2;
  });
}

export function hat(b, t, rng, { gain = 0.22, pan = 0, open = false, decay } = {}) {
  const hp = onePoleHP(6500);
  const f = svf();
  const d = decay ?? (open ? 0.22 : 0.035);
  place(b, t, d * 5, pan, gain, (x) => f(hp(rng.bi()), 10000, 0.9).bp * perc(x, 0.0008, d) * 2.5);
}

export function shaker(b, t, rng, { gain = 0.12, pan = 0, decay = 0.05 } = {}) {
  const f = svf();
  place(b, t, 0.2, pan, gain, (x) => f(rng.bi(), 5200, 1.1).bp * (x < 0.012 ? x / 0.012 : Math.exp(-(x - 0.012) / decay)) * 2);
}

/** Short high blip/click (minimal techno, UI). */
export function blipPerc(b, t, { gain = 0.25, pan = 0, f = 3200, decay = 0.006 } = {}) {
  place(b, t, decay * 8, pan, gain, (x) => Math.sin(TAU * f * x) * perc(x, 0.0003, decay));
}

export function rim(b, t, rng, { gain = 0.3, pan = 0, f = 1700 } = {}) {
  const flt = svf();
  place(b, t, 0.08, pan, gain, (x) => (Math.sin(TAU * f * x) * 0.7 + flt(rng.bi(), 2500, 2).bp * 0.6) * perc(x, 0.0005, 0.012));
}

export function taiko(b, t, rng, { gain = 0.8, pan = 0, f = 75 } = {}) {
  const flt = svf();
  let ph = 0;
  place(b, t, 1.4, pan, gain, (x) => {
    ph += (TAU * f * (1 + 0.6 * Math.exp(-x / 0.03))) / SR;
    return Math.sin(ph) * perc(x, 0.002, 0.38) + flt(rng.bi(), 400, 0.8).lp * perc(x, 0.001, 0.06) * 0.8;
  });
}

export function boom(b, t, { gain = 0.9, f = 42, decay = 1.6 } = {}) {
  let ph = 0;
  place(b, t, decay * 3, 0, gain, (x) => {
    ph += (TAU * f * (1 + 1.5 * Math.exp(-x / 0.05))) / SR;
    return saturate(Math.sin(ph) * perc(x, 0.003, decay), 1.6);
  });
}

/** Noise swell into time `tEnd` (riser) — used by styles before drops. */
export function noiseRiser(b, tEnd, len, rng, { gain = 0.25, f0 = 300, f1 = 8000 } = {}) {
  const f = svf();
  place(b, tEnd - len, len + 0.05, 0, gain, (x) => {
    const u = Math.min(1, x / len);
    return f(rng.bi(), f0 * (f1 / f0) ** u, 2.5).bp * u ** 2 * (x > len ? Math.exp(-(x - len) / 0.02) : 1);
  });
}

export function cymbalSwell(b, tEnd, len, rng, { gain = 0.18 } = {}) {
  const hp = onePoleHP(4000);
  place(b, tEnd - len, len + 0.02, 0, gain, (x) => hp(rng.bi()) * (x / len) ** 3);
}

export function crash(b, t, rng, { gain = 0.2, decay = 1.4 } = {}) {
  const hp = onePoleHP(3500);
  place(b, t, decay * 4, 0, gain, (x) => hp(rng.bi()) * perc(x, 0.001, decay));
}

// ---------- tonal ----------
/** FM electric piano (Rhodes-ish), with slow tape wobble. */
export function epiano(b, t, midi, dur, { gain = 0.18, pan = 0, wobble = 0, bright = 1 } = {}) {
  const f = mtof(midi);
  place(b, t, dur + 1.2, pan, gain, (x) => {
    const w = 1 + wobble * 0.004 * Math.sin(TAU * 0.6 * (t + x));
    const idx = 1.6 * bright * Math.exp(-x / 0.4) + 0.2;
    const mod = Math.sin(TAU * f * w * x) * idx;
    const tine = Math.sin(TAU * f * 7.1 * x) * 0.12 * Math.exp(-x / 0.05) * bright;
    return (Math.sin(TAU * f * w * x + mod) + tine) * adsr(x, 0.004, 1.4, 0.35, 0.5, dur);
  });
}

/** Supersaw / analog pad through a low-pass; cutoffFn(tAbs) lets energy open the filter. */
export function pad(b, t, notes, dur, { gain = 0.08, cutoff = 1800, cutoffFn, attack = 0.6, release = 0.9, detune = 12, voices = 3, width = 0.7, q = 0.8, wave = "saw" } = {}) {
  notes.forEach((m, n) => {
    for (let v = 0; v < voices; v++) {
      const det = 2 ** (((v - (voices - 1) / 2) * detune) / 1200 / Math.max(1, (voices - 1) / 2));
      const osc = wave === "saw" ? sawOsc(rphase()) : wave === "tri" ? triOsc(rphase()) : sineOsc(rphase());
      const flt = svf();
      const f = mtof(m) * det;
      const p = voices === 1 ? (n % 2 ? width : -width) * 0.5 : ((v / (voices - 1)) * 2 - 1) * width;
      place(b, t, dur + release, p, gain / voices, (x) => {
        const fc = cutoffFn ? cutoffFn(t + x) : cutoff;
        return flt(osc(f), fc, q).lp * adsr(x, attack, 0.3, 0.9, release, dur);
      });
    }
  });
}

/** Plucky filtered saw (EDM pluck). */
export function sawPluck(b, t, midi, { gain = 0.14, pan = 0, decay = 0.18, cutoff = 5000, q = 1.2, dur = 0.3 } = {}) {
  const o1 = sawOsc(rphase());
  const o2 = sawOsc(rphase());
  const flt = svf();
  const f = mtof(midi);
  place(b, t, dur + 0.3, pan, gain, (x) => {
    const fc = 200 + cutoff * Math.exp(-x / decay);
    return flt((o1(f) + o2(f * 1.006)) * 0.5, fc, q).lp * adsr(x, 0.002, decay * 2, 0.2, 0.15, dur);
  });
}

/** Filtered saw bass. */
export function sawBass(b, t, midi, dur, { gain = 0.3, cutoff = 600, env = 1400, decay = 0.12, q = 1 } = {}) {
  const o = sawOsc();
  const s = sineOsc();
  const flt = svf();
  const f = mtof(midi);
  place(b, t, dur + 0.08, 0, gain, (x) => flt(o(f) * 0.7 + s(f / 2) * 0.5, cutoff + env * Math.exp(-x / decay), q).lp * adsr(x, 0.003, 0.1, 0.8, 0.05, dur));
}

export function subBass(b, t, midi, dur, { gain = 0.35, glide = 0, drive = 1.1 } = {}) {
  const f = mtof(midi);
  let ph = 0;
  place(b, t, dur + 0.1, 0, gain, (x) => {
    ph += (TAU * f * (1 + glide * Math.exp(-x / 0.03))) / SR;
    return saturate(Math.sin(ph) + 0.15 * Math.sin(2 * ph), drive) * adsr(x, 0.006, 0.1, 0.85, 0.06, dur);
  });
}

/** Square/pulse lead (chiptune-ish bleeps). */
export function bleep(b, t, midi, dur, { gain = 0.1, pan = 0, pw = 0.5, cutoff = 3500 } = {}) {
  const o = squareOsc(pw);
  const flt = svf();
  const f = mtof(midi);
  place(b, t, dur + 0.05, pan, gain, (x) => flt(o(f), cutoff, 0.8).lp * adsr(x, 0.002, 0.05, 0.6, 0.04, dur));
}

export function marimba(b, t, midi, { gain = 0.22, pan = 0, len = 1.2 } = {}) {
  const f = mtof(midi);
  placeBuf(b, t, mallet(f, len, [[1, 1, 0.42], [3.93, 0.32, 0.07], [9.2, 0.08, 0.02]]), pan, gain);
}

export function glock(b, t, midi, { gain = 0.1, pan = 0, len = 1.8 } = {}) {
  const f = mtof(midi);
  placeBuf(b, t, mallet(f, len, [[1, 1, 0.9], [2.76, 0.4, 0.3], [5.4, 0.2, 0.12], [8.9, 0.08, 0.05]]), pan, gain);
}

export function kalimba(b, t, midi, { gain = 0.16, pan = 0, len = 1.4 } = {}) {
  const f = mtof(midi);
  placeBuf(b, t, mallet(f, len, [[1, 1, 0.55], [5.9, 0.22, 0.04], [13.1, 0.06, 0.015]]), pan, gain);
}

/** Bell (FM) for cinematic motifs and chimes. */
export function bell(b, t, midi, { gain = 0.12, pan = 0, decay = 1.6 } = {}) {
  const f = mtof(midi);
  place(b, t, decay * 4, pan, gain, (x) => {
    const mod = Math.sin(TAU * f * 3.5 * x) * 2.2 * Math.exp(-x / (decay * 0.3));
    return Math.sin(TAU * f * x + mod) * perc(x, 0.002, decay);
  });
}

export function pizz(b, t, midi, rng, { gain = 0.3, pan = 0 } = {}) {
  placeBuf(b, t, ksPluck(mtof(midi), 0.7, { brightness: 0.75, decay: 0.35, rng }), pan, gain);
}

export function guitar(b, t, midi, rng, { gain = 0.28, pan = 0, decay = 2.4, brightness = 0.55, len = 2.5 } = {}) {
  const raw = ksPluck(mtof(midi), len, { brightness, decay, rng, pickPos: 0.18 });
  // body resonance: gentle low-mid bump
  const flt = svf();
  for (let i = 0; i < raw.length; i++) raw[i] = raw[i] * 0.8 + flt(raw[i], 220, 1.2).bp * 0.6;
  placeBuf(b, t, raw, pan, gain);
}

export function uprightBass(b, t, midi, rng, { gain = 0.45, len = 1.2 } = {}) {
  const raw = ksPluck(mtof(midi), len, { brightness: 0.25, decay: 0.9, rng, pickPos: 0.3 });
  const flt = svf();
  for (let i = 0; i < raw.length; i++) raw[i] = flt(raw[i], 900, 0.7).lp;
  placeBuf(b, t, raw, 0, gain);
}

/** Short bowed-string note (spiccato ostinato): saws through a low-pass with a soft attack. */
export function stringNote(b, t, midi, dur, { gain = 0.08, pan = 0, cutoff = 2200 } = {}) {
  const o1 = sawOsc(rphase());
  const o2 = sawOsc(rphase());
  const flt = svf();
  const f = mtof(midi);
  place(b, t, dur + 0.25, pan, gain, (x) => {
    const vib = 1 + 0.003 * Math.sin(TAU * 5.2 * x) * Math.min(1, x / 0.3);
    return flt((o1(f * vib) + o2(f * vib * 1.004)) * 0.5, cutoff, 0.7).lp * adsr(x, 0.03, 0.1, 0.75, 0.2, dur);
  });
}

/** Soft sine organ for gentle glue. */
export function organ(b, t, notes, dur, { gain = 0.05, attack = 0.4 } = {}) {
  notes.forEach((m, i) => {
    const f = mtof(m);
    place(b, t, dur + 0.6, i % 2 ? 0.3 : -0.3, gain, (x) => (Math.sin(TAU * f * x) + 0.3 * Math.sin(TAU * 2 * f * x)) * adsr(x, attack, 0.2, 0.9, 0.6, dur));
  });
}

/** Vinyl crackle + hiss over [t0, t1). */
export function vinyl(b, t0, t1, rng, { gain = 0.05 } = {}) {
  const hp = onePoleHP(1500);
  const flt = svf();
  place(b, t0, t1 - t0, 0, gain, () => {
    const hiss = flt(rng.bi(), 6000, 0.5).lp * 0.12;
    const pop = rng.chance(0.00035) ? rng.bi() * 3 : 0;
    const crk = rng.chance(0.004) ? rng.bi() * 0.7 : 0;
    return hp(hiss + pop + crk);
  });
}
