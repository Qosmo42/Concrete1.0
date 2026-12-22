// upbeat-electronic: four-on-the-floor, offbeat hats, claps, saw-pluck arps, supersaw pad with
// sidechain pump, offbeat saw bass, risers into drops.
import { duckFn, filterBus, gainCurve, mixInto, pingPong, reverb } from "../dsp.mjs";
import { clap, crash, hat, kick, noiseRiser, pad, sawBass, sawPluck, snare } from "../instruments.mjs";
import { rootIn, voice } from "../theory.mjs";

export default {
  id: "upbeat-electronic",
  mode: "minor",
  key: "A",
  bpm: { pref: 124, lo: 116, hi: 130 },
  loop: { major: ["I", "V", "vi", "IV"], minor: ["i", "bVI", "bIII", "bVII"] },
  end: { major: "Iadd9", minor: "iadd9" },
  dominant: { major: "V", minor: "bVII" },
  render(ctx) {
    const { rng, beat, DUR } = ctx;
    const drums = ctx.bus();
    const pads = ctx.bus();
    const plucks = ctx.bus();
    const low = ctx.bus();
    const fx = ctx.bus();
    const kicks = [];

    for (const st of ctx.steps(4)) {
      const { e, inBar } = st;
      const last = st.slot.last;
      const onBeat = inBar % 4 === 0;
      const kickOn = !last && (e >= 0.5 || (e >= 0.35 && inBar === 0));
      if (onBeat && kickOn) {
        kick(drums, st.t, { gain: 0.95, f0: 160, f1: 50, decay: 0.26, click: 0.3, drive: 1.6 });
        kicks.push(st.t);
      }
      if (!last && e >= 0.6 && (inBar === 4 || inBar === 12)) clap(drums, st.t, rng, { gain: 0.42 });
      if (!last && e >= 0.45 && inBar % 4 === 2) hat(drums, st.t, rng, { gain: 0.16, open: true, decay: 0.12, pan: 0.2 });
      if (!last && e >= 0.75 && inBar % 2 === 1) hat(drums, st.t, rng, { gain: 0.07, pan: -0.25 });
      // build: snare roll accelerating through the last bar of a build scene
      if (st.scene.energyLabel === "build" && st.t >= st.scene.t1 - ctx.bar) {
        const u = (st.t - (st.scene.t1 - ctx.bar)) / ctx.bar;
        const every = u < 0.5 ? 2 : 1;
        if (inBar % every === 0) snare(drums, st.t, rng, { gain: 0.12 + 0.25 * u, tone: 220, decay: 0.08 });
      }
    }

    // risers into drop scenes, crash on the downbeat
    ctx.scenes.forEach((s, i) => {
      if (i === 0) return;
      if (s.energyLabel === "drop" || (s.energy >= 0.95 && ctx.scenes[i - 1].energy < s.energy)) {
        noiseRiser(fx, s.t0, Math.min(ctx.bar, s.t0 - ctx.scenes[i - 1].t0), rng, { gain: 0.22 });
        crash(fx, s.t0, rng, { gain: 0.16 });
      }
    });

    // pad per slot, filter follows energy
    ctx.slots.forEach((sl) => {
      const v = voice(sl.chord.pcs, 57, 76, 4);
      pad(pads, sl.t0, v, sl.t1 - sl.t0 - 0.05, { gain: 0.11, attack: sl.last ? 0.05 : 0.15, release: sl.last ? 2.5 : 0.4, cutoffFn: (t) => 700 + 3800 * ctx.energyAt(t), voices: 3, detune: 18 });
    });

    // plucks: 16th arpeggio over chord tones
    const PAT = [0, 2, 1, 3, 2, 0, 3, 1, 0, 2, 1, 3, 2, 3, 1, 2];
    for (const st of ctx.steps(4)) {
      if (st.e < 0.55 || st.slot.last) continue;
      if (st.e < 0.75 && st.inBar % 2 === 1) continue;
      const v = voice(st.slot.chord.pcs, 69, 90, 4);
      sawPluck(plucks, st.t, v[PAT[st.inBar] % v.length], { gain: 0.1, pan: st.inBar % 2 ? 0.35 : -0.35, decay: 0.09, cutoff: 3000 + 3000 * st.e });
    }
    const last = ctx.slots[ctx.slots.length - 1];
    voice(last.chord.pcs, 69, 92, 5).forEach((m, i) => sawPluck(plucks, last.t0 + i * 0.06, m, { gain: 0.1, pan: (i - 2) * 0.25, decay: 0.5, dur: 1.5 }));

    // offbeat bass
    for (const st of ctx.steps(2)) {
      if (st.e < 0.4 || st.slot.last) continue;
      const r = rootIn(st.slot.chord.root, 33);
      if (st.i % 2 === 1) sawBass(low, st.t, r, beat * 0.42, { gain: 0.3, cutoff: 300, env: 900 + 900 * st.e });
    }

    // sidechain pump on pads + bass
    const duck = duckFn(kicks, { depth: 0.75, release: 0.16 });
    gainCurve(pads, duck);
    gainCurve(low, duckFn(kicks, { depth: 0.9, release: 0.1 }));
    const pluckWet = pingPong(plucks, beat * 0.75, 0.32, 3500);
    const roomWet = reverb(pads, { size: 0.8, damp: 0.4 });
    filterBus(fx, "hp", 200);
    const out = ctx.bus();
    mixInto(out, drums, 1);
    mixInto(out, pads, 1);
    mixInto(out, roomWet, 0.35);
    mixInto(out, plucks, 1);
    mixInto(out, pluckWet, 0.5);
    mixInto(out, low, 1);
    mixInto(out, fx, 1);
    return out;
  },
};
