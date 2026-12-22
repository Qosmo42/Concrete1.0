// warm-acoustic: Karplus-Strong guitar (Travis-style fingerpicking, a strum on each new scene),
// light shaker, soft kick thumps, plucked upright bass, a quiet organ underneath. Small room.
import { mixInto, reverb } from "../dsp.mjs";
import { guitar, kick, organ, shaker, uprightBass } from "../instruments.mjs";
import { rootIn, voice } from "../theory.mjs";

export default {
  id: "warm-acoustic",
  mode: "major",
  key: "G",
  bpm: { pref: 92, lo: 80, hi: 104 },
  loop: { major: ["I", "IVadd9", "vi7", "Vsus4"], minor: ["i", "bVII", "bVI", "v"] },
  end: { major: "Iadd9", minor: "iadd9" },
  dominant: { major: "V", minor: "bVII" },
  render(ctx) {
    const { rng, beat } = ctx;
    const gtr = ctx.bus();
    const perc = ctx.bus();
    const low = ctx.bus();
    const glue = ctx.bus();

    // fingerpicking: thumb alternates root/fifth on beats, fingers fill the off-8ths
    for (const st of ctx.steps(2)) {
      const { e, inBar } = st;
      const ch = st.slot.chord;
      if (st.slot.last) continue;
      const r = rootIn(ch.root, 40);
      const treble = voice(ch.pcs, 59, 76, 3);
      if (inBar % 2 === 0) {
        const thumb = (inBar / 2) % 2 === 0 ? r : r + 7 > 52 ? r - 5 : r + 7;
        guitar(gtr, st.t, thumb, rng, { gain: 0.3, pan: -0.15, decay: 1.8, brightness: 0.45 });
      } else if (e >= 0.25) {
        const m = treble[[2, 1, 2, 0][(inBar >> 1) % 4] % treble.length];
        guitar(gtr, st.t + rng.range(0, 0.008), m, rng, { gain: 0.22, pan: 0.2, decay: 1.6, brightness: 0.6 });
      }
    }
    // strum on each scene's first chord (down-strum, 6 strings)
    ctx.slots.forEach((sl) => {
      if (!sl.first) return;
      const notes = [rootIn(sl.chord.root, 40), ...voice(sl.chord.pcs, 47, 72, 5)];
      notes.forEach((m, k) => guitar(gtr, sl.t0 + k * 0.018, m, rng, { gain: 0.2, pan: -0.3 + k * 0.12, decay: sl.last ? 4 : 2.2, brightness: 0.55, len: sl.last ? 4.5 : 2.5 }));
    });

    for (const st of ctx.steps(4)) {
      if (st.slot.last) continue;
      if (st.e >= 0.4) shaker(perc, st.t + (st.i % 2 ? 0.01 : 0), rng, { gain: st.inBar % 4 === 2 ? 0.1 : 0.055, pan: 0.3 });
      if (st.e >= 0.55 && (st.inBar === 0 || st.inBar === 8)) kick(perc, st.t, { gain: 0.42, f0: 95, f1: 50, decay: 0.2, click: 0.02, drive: 1 });
    }
    for (const st of ctx.steps(1)) {
      if (st.slot.last || st.e < 0.5) continue;
      const r = rootIn(st.slot.chord.root, 31);
      const b = st.inBar;
      if (b === 0) uprightBass(low, st.t, r, rng, { gain: 0.5 });
      if (b === 2) uprightBass(low, st.t, r + 7, rng, { gain: 0.4 });
      if (b === 3 && st.e > 0.7) uprightBass(low, st.t + beat * 0.5, r + 5, rng, { gain: 0.3, len: 0.6 });
    }
    ctx.slots.forEach((sl) => organ(glue, sl.t0, voice(sl.chord.pcs, 55, 72, 3), sl.t1 - sl.t0, { gain: 0.035, attack: 0.8 }));

    const wet = reverb(gtr, { size: 0.7, damp: 0.55, predelay: 0.008 });
    const out = ctx.bus();
    mixInto(out, gtr, 1);
    mixInto(out, wet, 0.45);
    mixInto(out, perc, 1);
    mixInto(out, low, 1);
    mixInto(out, glue, 1);
    return out;
  },
};
