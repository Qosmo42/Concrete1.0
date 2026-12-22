// minimal-tech: gated 16th-note pulse bass, clicky euclidean percussion, sparse kicks, a delayed
// square-wave bleep motif and a dark sub drone. No chords on top: tension comes from the filter.
import { filterBus, mixInto, pingPong, reverb } from "../dsp.mjs";
import { blipPerc, bleep, hat, kick, pad, rim, sawBass, subBass } from "../instruments.mjs";
import { rootIn } from "../theory.mjs";

const euclid = (k, n) => Array.from({ length: n }, (_, i) => Math.floor(((i + 1) * k) / n) - Math.floor((i * k) / n) === 1);

export default {
  id: "minimal-tech",
  mode: "minor",
  key: "E",
  bpm: { pref: 118, lo: 108, hi: 126 },
  loop: { major: ["I", "I", "IV", "I"], minor: ["i", "i", "bVI", "iv"] },
  end: { major: "I", minor: "i" },
  dominant: { major: "V", minor: "bVII" },
  render(ctx) {
    const { rng, beat } = ctx;
    const bass = ctx.bus();
    const perc = ctx.bus();
    const lead = ctx.bus();
    const drone = ctx.bus();
    const clicks = euclid(5, 16);
    const rims = euclid(3, 8);

    for (const st of ctx.steps(4)) {
      const { e, inBar } = st;
      const last = st.slot.last;
      const r = rootIn(st.slot.chord.root, 36);
      // pulse bass: every 16th, accent pattern, filter follows energy
      if (!last && e >= 0.45) {
        const acc = inBar % 4 === 2 ? 1 : inBar % 4 === 0 ? 0.55 : 0.7;
        const oct = inBar === 14 && e > 0.6 ? 12 : 0;
        sawBass(bass, st.t, r + oct, beat / 4 * 0.55, { gain: 0.2 * acc, cutoff: 140 + 500 * e, env: 300 + 1600 * e, decay: 0.05, q: 2.2 });
      }
      // clicks
      if (!last && e >= 0.25 && clicks[inBar]) blipPerc(perc, st.t, { gain: 0.16, f: 4200 + (inBar % 3) * 900, pan: inBar % 2 ? 0.45 : -0.45, decay: 0.004 });
      if (!last && e >= 0.5 && inBar % 2 === 0 && rims[(inBar / 2) % 8]) rim(perc, st.t, rng, { gain: 0.16, f: 1600, pan: 0.2 });
      if (!last && e >= 0.6 && inBar % 2 === 1) hat(perc, st.t, rng, { gain: 0.05, decay: 0.018, pan: -0.15 });
      // kick: 1 and 3, four-on-the-floor at high energy
      const four = e >= 0.8;
      if (!last && e >= 0.45 && (inBar === 0 || inBar === 8 || (four && inBar % 4 === 0))) kick(perc, st.t, { gain: 0.85, f0: 120, f1: 44, decay: 0.24, click: 0.4, drive: 1.3 });
    }

    // bleep motif: 2-bar phrase from the minor pentatonic, through ping-pong delay
    const MOTIF = [[0, 0], [3, 2], [6, 1], [10, 3], [16, 4], [19, 2], [22, 1]];
    ctx.scenes.forEach((s) => {
      if (s.energy < 0.4 || s.index === ctx.scenes.length - 1) return;
      for (let t0 = s.t0; t0 < s.t1 - 0.1; t0 += ctx.bar * 2) {
        MOTIF.forEach(([six, deg]) => {
          const t = t0 + (six * beat) / 4;
          if (t < s.t1) bleep(lead, t, ctx.key.degree(ctx.key.penta[deg], 5), (beat / 4) * 0.8, { gain: 0.07, pan: 0.15, pw: 0.3, cutoff: 2400 + 2000 * s.energy });
        });
      }
    });

    // drone: sub + thin dark pad per slot
    ctx.slots.forEach((sl) => {
      subBass(drone, sl.t0, rootIn(sl.chord.root, 28), sl.t1 - sl.t0 + 0.3, { gain: 0.18 });
      pad(drone, sl.t0, [rootIn(sl.chord.root, 52), rootIn(sl.chord.root, 52) + 7], sl.t1 - sl.t0, { gain: 0.05, attack: 1, release: sl.last ? 3 : 1, cutoffFn: (t) => 350 + 900 * ctx.energyAt(t), voices: 2, detune: 8 });
    });
    const last = ctx.slots[ctx.slots.length - 1];
    [0, 2, 4].forEach((d, k) => bleep(lead, last.t0 + k * beat * 0.5, ctx.key.degree(ctx.key.penta[d], 5), beat * 0.5, { gain: 0.07, pan: -0.2 + k * 0.2, pw: 0.25 }));

    filterBus(bass, "hp", 35);
    const dly = pingPong(lead, beat * 0.75, 0.45, 3000);
    const wet = reverb(lead, { size: 0.78, damp: 0.5 });
    const out = ctx.bus();
    mixInto(out, bass, 1);
    mixInto(out, perc, 1);
    mixInto(out, lead, 1);
    mixInto(out, dly, 0.6);
    mixInto(out, wet, 0.3);
    mixInto(out, drone, 1);
    return out;
  },
};
