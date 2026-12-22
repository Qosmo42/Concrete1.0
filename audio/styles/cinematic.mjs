// cinematic: wide pads and a sub drone, swells and risers, spiccato strings when it lifts,
// a lonely bell motif when it's quiet, taiko + sub booms only at the climax. Big hall reverb.
import { filterBus, mixInto, reverb } from "../dsp.mjs";
import { bell, boom, cymbalSwell, noiseRiser, pad, stringNote, subBass, taiko } from "../instruments.mjs";
import { rootIn, voice } from "../theory.mjs";

export default {
  id: "cinematic",
  mode: "minor",
  key: "D",
  bpm: { pref: 76, lo: 60, hi: 92 },
  loop: { major: ["I", "vi", "IV", "V"], minor: ["i", "bVI", "bIII", "bVII"] },
  end: { major: "Iadd9", minor: "iadd9" },
  dominant: { major: "IVadd9", minor: "bVIadd9" },
  render(ctx) {
    const { rng, beat } = ctx;
    const pads = ctx.bus();
    const strings = ctx.bus();
    const perc = ctx.bus();
    const low = ctx.bus();
    const motif = ctx.bus();

    ctx.slots.forEach((sl) => {
      const len = sl.t1 - sl.t0;
      const v = voice(sl.chord.pcs, 50, 74, 5);
      pad(pads, sl.t0, v, len, { gain: 0.12, attack: sl.first ? 0.9 : 1.2, release: sl.last ? 4 : 1.6, cutoffFn: (t) => 500 + 2600 * ctx.energyAt(t), voices: 3, detune: 14, width: 0.9 });
      // octave-up shimmer at high energy
      if (ctx.energyAt(sl.t0) >= 0.6) pad(pads, sl.t0, voice(sl.chord.pcs, 74, 88, 3), len, { gain: 0.05, attack: 1.5, release: 2, cutoff: 5000, voices: 2, wave: "tri" });
      subBass(low, sl.t0, rootIn(sl.chord.root, 31), len + 0.2, { gain: 0.3 + 0.15 * ctx.energyAt(sl.t0) });
    });

    // spiccato strings: 8ths when energy >= 0.55, 16ths at the climax
    for (const st of ctx.steps(4)) {
      if (st.e < 0.55 || st.slot.last) continue;
      const sixteenths = st.e >= 0.85;
      if (!sixteenths && st.i % 2 === 1) continue;
      const v = voice(st.slot.chord.pcs, 50, 66, 3);
      const m = st.inBar % 4 === 0 ? rootIn(st.slot.chord.root, 38) : v[(st.i >> (sixteenths ? 0 : 1)) % v.length];
      stringNote(strings, st.t, m, (beat / (sixteenths ? 4 : 2)) * 0.7, { gain: 0.08 + 0.04 * st.e, pan: st.i % 2 ? 0.3 : -0.3, cutoff: 1500 + 2500 * st.e });
    }

    // bell motif in quiet scenes: three notes per slot, sparse
    ctx.slots.forEach((sl) => {
      const e = ctx.energyAt(sl.t0);
      if (e >= 0.55 && !sl.last) return;
      const ns = [4, 2, 0].map((d, k) => ctx.key.degree(ctx.key.penta[(d + sl.scene) % 5], 5) + (k === 2 ? 0 : 0));
      ns.forEach((m, k) => bell(motif, sl.t0 + beat * (1 + k * 1.5), m, { gain: 0.07, pan: -0.3 + k * 0.3, decay: 2.2 }));
    });

    // swells/risers into energy jumps; taiko + boom on the climax
    ctx.scenes.forEach((s, i) => {
      if (i === 0) return;
      const prev = ctx.scenes[i - 1];
      if (s.energy - prev.energy >= 0.2 || s.energyLabel === "drop") {
        cymbalSwell(perc, s.t0, Math.min(2.5, s.t0 - prev.t0), rng, { gain: 0.14 });
        noiseRiser(perc, s.t0, Math.min(2, s.t0 - prev.t0), rng, { gain: 0.12, f0: 200, f1: 5000 });
      }
      if (s.energy >= 0.85 || s.energyLabel === "drop") boom(perc, s.t0, { gain: 0.8 });
    });
    for (const st of ctx.steps(2)) {
      if (st.e < 0.85 || st.slot.last) continue;
      const p = st.inBar;
      if (p === 0 || p === 3 || p === 4 || (p === 6 && rng.chance(0.7))) taiko(perc, st.t, rng, { gain: p === 0 ? 0.75 : 0.5, f: p === 0 ? 70 : 90, pan: p % 2 ? 0.25 : -0.2 });
    }
    // final: boom + wide tonic swell
    const last = ctx.slots[ctx.slots.length - 1];
    boom(perc, last.t0, { gain: 0.7, decay: 2.4 });

    filterBus(low, "lp", 180);
    const hall = ctx.bus();
    mixInto(hall, pads, 1);
    mixInto(hall, strings, 0.6);
    mixInto(hall, motif, 1);
    mixInto(hall, perc, 0.3);
    const wet = reverb(hall, { size: 0.9, damp: 0.3, predelay: 0.03 });
    const out = ctx.bus();
    mixInto(out, pads, 1);
    mixInto(out, strings, 1);
    mixInto(out, motif, 1);
    mixInto(out, perc, 1);
    mixInto(out, low, 1);
    mixInto(out, wet, 0.9);
    return out;
  },
};
