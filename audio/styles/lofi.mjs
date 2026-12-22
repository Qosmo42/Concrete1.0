// lofi: soft FM keys with tape wobble, dusty swung drums, round bass, vinyl crackle, low-passed.
import { filterBus, mixInto, reverb, saturateBus } from "../dsp.mjs";
import { epiano, hat, kick, snare, subBass, vinyl } from "../instruments.mjs";
import { rootIn, voice } from "../theory.mjs";

export default {
  id: "lofi",
  mode: "major",
  key: "F",
  bpm: { pref: 80, lo: 70, hi: 90 },
  loop: { major: ["IVmaj7", "iii7", "ii7", "Imaj7"], minor: ["i7", "iv7", "bVImaj7", "v7"] },
  end: { major: "Imaj9", minor: "i9" },
  dominant: { major: "V9", minor: "v7" },
  render(ctx) {
    const { rng, beat, DUR } = ctx;
    const keys = ctx.bus();
    const drums = ctx.bus();
    const low = ctx.bus();
    const tex = ctx.bus();
    const SW = 0.6;

    // keys: chord on 1 (held), stab on the swung "and" of 2; long held chords when energy is low
    for (const st of ctx.steps(2)) {
      const ch = st.slot.chord;
      const v = voice(ch.pcs, 55, 78, 5);
      const pos = st.inBar;
      const spread = (i) => i * 0.012; // slight strum
      if (st.e < 0.3) {
        if (pos === 0) v.forEach((m, i) => epiano(keys, st.t + spread(i), m, ctx.bar * 0.95, { gain: 0.11, pan: (i - 2) * 0.15, wobble: 1, bright: 0.6 }));
        continue;
      }
      if (pos === 0) v.forEach((m, i) => epiano(keys, st.t + spread(i), m, beat * 1.4, { gain: 0.12, pan: (i - 2) * 0.15, wobble: 1, bright: 0.8 }));
      if (pos === 3) v.slice(1).forEach((m, i) => epiano(keys, ctx.swing(st, 2, SW) + spread(i), m, beat * 0.6, { gain: 0.08, pan: (i - 1.5) * 0.2, wobble: 1, bright: 0.7 }));
      if (pos === 7 && rng.chance(0.5)) epiano(keys, ctx.swing(st, 2, SW), v[v.length - 1] + 2 > 82 ? v[v.length - 1] : v[v.length - 1], beat * 0.4, { gain: 0.06, pan: 0.3, wobble: 1 });
    }

    // melody fragments (pentatonic) when energy is up
    for (const st of ctx.steps(2)) {
      if (st.e < 0.6 || st.slot.last) continue;
      if (st.beatIdx % 8 === 4 && st.i % 2 === 0) {
        const notes = [4, 2, 1, 0].map((d) => ctx.key.degree(ctx.key.penta[d % 5], 5));
        notes.forEach((m, k) => epiano(keys, st.t + k * beat * 0.5 + (k % 2 ? (SW - 0.5) * beat : 0), m, beat * 0.45, { gain: 0.07, pan: 0.25, wobble: 1.4, bright: 1.1 }));
      }
    }

    // bass
    for (const st of ctx.steps(2)) {
      if (st.e < 0.3) continue;
      const r = rootIn(st.slot.chord.root, 36);
      if (st.inBar === 0) subBass(low, st.t, r, beat * 1.6, { gain: 0.32 });
      if (st.inBar === 5) subBass(low, ctx.swing(st, 2, SW), r + 7, beat * 0.7, { gain: 0.26 });
      if (st.inBar === 7 && st.e > 0.6) subBass(low, ctx.swing(st, 2, SW), r + 12, beat * 0.4, { gain: 0.18 });
    }

    // dusty drums
    for (const st of ctx.steps(2)) {
      if (st.e < 0.35 || st.slot.last) continue;
      const t = ctx.swing(st, 2, SW);
      const pos = st.inBar;
      if (pos === 0 || pos === 5) kick(drums, t, { gain: 0.7, f0: 110, f1: 46, decay: 0.28, click: 0.05 });
      if (st.e > 0.7 && pos === 3 && rng.chance(0.4)) kick(drums, t, { gain: 0.4, f0: 100, f1: 46, decay: 0.2, click: 0.03 });
      if (pos === 2 || pos === 6) snare(drums, t + 0.012, rng, { gain: 0.34, tone: 180, decay: 0.14, lp: 3200 });
      hat(drums, t, rng, { gain: 0.07 + 0.05 * rng.next(), pan: 0.25 });
    }
    // last scene: a final rolled chord that rings
    const last = ctx.slots[ctx.slots.length - 1];
    voice(last.chord.pcs, 55, 80, 6).forEach((m, i) => epiano(keys, last.t0 + i * 0.05, m, 3.5, { gain: 0.1, pan: (i - 2.5) * 0.15, wobble: 1, bright: 0.7 }));

    vinyl(tex, 0, DUR, rng, { gain: 0.5 });

    filterBus(drums, "lp", 4200);
    const wet = reverb(keys, { size: 0.84, damp: 0.5 });
    const out = ctx.bus();
    mixInto(out, keys, 1);
    mixInto(out, wet, 0.5);
    mixInto(out, low, 1);
    mixInto(out, drums, 1);
    mixInto(out, tex, 0.25);
    filterBus(out, "lp", 5200, 0.6);
    saturateBus(out, 1.4);
    return out;
  },
};
