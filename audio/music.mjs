// Music bed: builds a harmonic/energy context from the timeline and hands it to a style.
import { bus, makeRng, SR } from "./dsp.mjs";
import { chooseBpm, makeKey, parseNumeral } from "./theory.mjs";
import lofi from "./styles/lofi.mjs";
import upbeat from "./styles/upbeat-electronic.mjs";
import cinematic from "./styles/cinematic.mjs";
import playful from "./styles/playful.mjs";
import minimal from "./styles/minimal-tech.mjs";
import acoustic from "./styles/warm-acoustic.mjs";

export const STYLES = { lofi, "upbeat-electronic": upbeat, cinematic, playful, "minimal-tech": minimal, "warm-acoustic": acoustic };

export function makeMusicContext(config, timeline) {
  const style = STYLES[config.audio.style];
  const mode = config.audio.mode ?? style.mode;
  const key = makeKey(config.audio.key ?? style.key, mode);
  const lengths = timeline.scenes.map((s) => s.endSec - s.startSec);
  const auto = config.audio.bpm == null || config.audio.bpm === "auto";
  const tempo = auto ? chooseBpm(lengths, timeline.fps, style.bpm) : { bpm: config.audio.bpm, whole: null, total: lengths.length };
  const bpm = tempo.bpm;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const DUR = timeline.durationSec;
  const N = Math.round(DUR * SR);
  const rng = makeRng(config.audio.seed ?? 20251);
  const snap = (t) => Math.round(t / beat) * beat;

  // energy curve (build scenes ramp from the previous level towards 0.95)
  const scenes = timeline.scenes.map((s, i) => ({ ...s, t0: i === 0 ? 0 : snap(s.startSec), t1: i === timeline.scenes.length - 1 ? DUR : snap(s.endSec) }));
  const energyAt = (t) => {
    const i = Math.max(0, scenes.findLastIndex((s) => t >= s.t0));
    const s = scenes[i];
    if (s.energyLabel === "build") {
      const prev = i > 0 ? scenes[i - 1].energy : 0.3;
      const u = Math.min(1, (t - s.t0) / Math.max(0.1, s.t1 - s.t0));
      return prev + (0.95 - prev) * u;
    }
    return s.energy;
  };
  const sceneAt = (t) => scenes[Math.max(0, scenes.findLastIndex((s) => t >= s.t0))];

  // harmonic slots: one per scene start, plus a change every 2 bars inside long scenes
  const userProg = config.audio.progression;
  const loop = style.loop[mode];
  const slots = [];
  let li = 0;
  scenes.forEach((s, i) => {
    const last = i === scenes.length - 1;
    let t = s.t0;
    let first = true;
    while (t < s.t1 - 0.01) {
      const remaining = s.t1 - t;
      const len = !userProg && !last && remaining >= bar * 3.5 ? bar * 2 : remaining;
      let numeral;
      if (userProg) numeral = userProg[i % userProg.length];
      else if (last) numeral = style.end[mode];
      else numeral = loop[li++ % loop.length];
      slots.push({ t0: t, t1: t + len, numeral, scene: i, first, last });
      first = false;
      t += len;
    }
  });
  if (!userProg && slots.length >= 2) {
    const pen = slots.findLastIndex((s) => !s.last);
    if (pen >= 0) slots[pen].numeral = style.dominant[mode];
  }
  slots.forEach((s) => Object.assign(s, { chord: parseNumeral(key, s.numeral) }));
  const slotAt = (t) => slots[Math.max(0, slots.findLastIndex((s) => t >= s.t0 - 1e-6))];

  /** Grid steps (div per beat) over the whole piece: { t, i, inBar, beatIdx, e, slot, scene }. */
  const steps = (div, from = 0, to = DUR) => {
    const dt = beat / div;
    const out = [];
    for (let i = Math.ceil(from / dt - 1e-6); i * dt < to - 1e-6; i++) {
      const t = i * dt;
      out.push({ t, i, inBar: i % (div * 4), beatIdx: Math.floor(i / div), e: energyAt(t), slot: slotAt(t), scene: sceneAt(t) });
    }
    return out;
  };
  const swing = (st, div, amount) => (st.i % 2 === 1 ? st.t + (amount - 0.5) * (beat / div) * 2 : st.t);

  return { style, key, mode, bpm, beat, bar, DUR, N, rng, tempo, scenes, slots, energyAt, sceneAt, slotAt, steps, swing, bus: () => bus(N) };
}

export function renderMusic(config, timeline) {
  const ctx = makeMusicContext(config, timeline);
  const b = ctx.style.render(ctx);
  // gentle global fade so the bed never starts or stops abruptly
  const N = ctx.N;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const g = Math.min(1, t / 0.15) * Math.min(1, Math.max(0, (ctx.DUR - t) / 2.2));
    b[0][i] *= g;
    b[1][i] *= g;
  }
  return { bus: b, ctx };
}
