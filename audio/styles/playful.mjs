// playful: bouncing marimba arpeggios, pizzicato offbeat stabs, claps + snaps, staccato bouncy
// bass with octave jumps, glockenspiel sparkle at the peaks, a light shaker.
import { mixInto, reverb } from "../dsp.mjs";
import { clap, glock, kick, marimba, pizz, rim, shaker, subBass } from "../instruments.mjs";
import { rootIn, voice } from "../theory.mjs";

export default {
  id: "playful",
  mode: "major",
  key: "C",
  bpm: { pref: 112, lo: 100, hi: 124 },
  loop: { major: ["I", "V", "vi", "IV"], minor: ["i", "iv", "bVII", "bIII"] },
  end: { major: "I6", minor: "i" },
  dominant: { major: "V7", minor: "V7" },
  render(ctx) {
    const { rng, beat } = ctx;
    const mal = ctx.bus();
    const pz = ctx.bus();
    const drums = ctx.bus();
    const low = ctx.bus();
    const sparkle = ctx.bus();

    const ARP = [0, 2, 1, 2, 3, 2, 1, 2];
    for (const st of ctx.steps(2)) {
      const { e, inBar } = st;
      const ch = st.slot.chord;
      const last = st.slot.last;
      const v = voice(ch.pcs, 67, 88, 4);
      if (!last && (e >= 0.3 || inBar % 2 === 0)) marimba(mal, st.t, v[ARP[inBar] % v.length], { gain: (inBar % 4 === 0 ? 0.24 : 0.16) * (0.7 + 0.4 * e), pan: inBar % 2 ? 0.3 : -0.3 });
      // pizz offbeat stabs
      if (!last && e >= 0.4 && (inBar === 1 || inBar === 5)) voice(ch.pcs, 60, 74, 3).forEach((m, k) => pizz(pz, st.t + k * 0.008, m, rng, { gain: 0.45, pan: -0.2 + k * 0.2 }));
      // bouncy bass: root, octave blip, fifth
      if (!last && e >= 0.35) {
        const r = rootIn(ch.root, 36);
        if (inBar === 0) subBass(low, st.t, r, beat * 0.35, { gain: 0.42, glide: 0.4 });
        if (inBar === 3) subBass(low, st.t, r + 12, beat * 0.2, { gain: 0.3, glide: 0.6 });
        if (inBar === 4) subBass(low, st.t, r + 7, beat * 0.35, { gain: 0.38, glide: 0.4 });
        if (inBar === 6 && e > 0.6) subBass(low, st.t, r + 12, beat * 0.2, { gain: 0.28, glide: 0.6 });
      }
      // drums
      if (!last && e >= 0.45 && (inBar === 0 || inBar === 4)) kick(drums, st.t, { gain: 0.55, f0: 130, f1: 60, decay: 0.16, click: 0.15 });
      if (!last && e >= 0.5 && (inBar === 2 || inBar === 6)) clap(drums, st.t, rng, { gain: 0.32, tone: 1500, decay: 0.08 });
      if (!last && e >= 0.6 && inBar === 7) rim(drums, st.t, rng, { gain: 0.2, f: 2200, pan: 0.4 });
    }
    for (const st of ctx.steps(4)) if (!st.slot.last && st.e >= 0.4) shaker(drums, st.t, rng, { gain: st.inBar % 2 ? 0.06 : 0.1, pan: 0.35 });

    // glock sparkle at scene starts with energy, and a little run at the peaks
    ctx.slots.forEach((sl) => {
      const e = ctx.energyAt(sl.t0);
      if (sl.first && e >= 0.6) voice(sl.chord.pcs, 79, 96, 3).forEach((m, k) => glock(sparkle, sl.t0 + k * beat * 0.25, m, { gain: 0.09, pan: -0.3 + k * 0.3 }));
    });
    const last = ctx.slots[ctx.slots.length - 1];
    voice(last.chord.pcs, 67, 91, 5).forEach((m, k) => marimba(mal, last.t0 + k * beat * 0.25, m, { gain: 0.2, pan: -0.4 + k * 0.2, len: 1.6 }));
    glock(sparkle, last.t0 + beat * 1.25, voice(last.chord.pcs, 84, 100, 1)[0], { gain: 0.1 });

    const room = ctx.bus();
    mixInto(room, mal, 1);
    mixInto(room, pz, 1);
    mixInto(room, sparkle, 1);
    const wet = reverb(room, { size: 0.72, damp: 0.45 });
    const out = ctx.bus();
    mixInto(out, mal, 1);
    mixInto(out, pz, 1);
    mixInto(out, sparkle, 1);
    mixInto(out, drums, 1);
    mixInto(out, low, 1);
    mixInto(out, wet, 0.4);
    return out;
  },
};
