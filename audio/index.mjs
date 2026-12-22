// Audio pipeline: synthesised music bed (or a licensed file) + SFX stem from the config's cues,
// then a two-pass loudness mix.  -> out/audio/{music,sfx,mix}.wav + cues.json
import fs from "node:fs";
import path from "node:path";
import { bus, dbToGain, makeRng, reverb, mixInto, writeWav } from "./dsp.mjs";
import { renderMusic, makeMusicContext } from "./music.mjs";
import { PALETTES } from "./palettes.mjs";
import { mixAudio } from "./mix.mjs";

const TRANSITION_SFX = { fade: "whoosh", blur: "whoosh", slide: "whoosh", wipe: "whoosh", iris: "whoosh", "whip-pan": "whoosh", "scale-pop": "pop", glitch: "error" };

export function renderSfx(config, timeline, key) {
  const N = Math.round(timeline.durationSec * 48000);
  const b = bus(N);
  const pal = PALETTES[config.audio.sfxPalette];
  const rng = makeRng((config.audio.seed ?? 20251) + 99);
  const placed = [];
  const fire = (name, t, { gainDb = 0, pan = 0, pitch = 0, label }) => {
    pal[name](b, t, { gain: dbToGain(gainDb), pan, pitch, rng, key });
    placed.push({ time: +t.toFixed(3), frame: Math.round(t * timeline.fps), sfx: name, label });
  };
  if (config.audio.transitionSfx !== false) {
    timeline.scenes.forEach((s) => {
      const name = TRANSITION_SFX[s.transitionOut];
      if (!name) return;
      const boundary = s.endSec;
      const t = name === "whoosh" ? boundary - 0.22 : boundary;
      fire(name, Math.max(0, t), { gainDb: name === "whoosh" ? -3 : -5, label: `transition ${s.id} -> (${s.transitionOut})` });
    });
  }
  timeline.scenes.forEach((s) =>
    s.cues.forEach((c) => fire(c.sfx, c.time, { gainDb: c.gainDb ?? 0, pan: c.pan ?? 0, pitch: c.pitch ?? 0, label: `${s.id}${c.id ? ` · ${c.id}` : ""}` })),
  );
  const wet = reverb(b, { size: 0.7, damp: 0.45 });
  mixInto(b, wet, 0.25);
  placed.sort((a, b2) => a.time - b2.time);
  return { bus: b, cues: placed };
}

export async function generateAudio(P, config, timeline, { quiet = false } = {}) {
  const say = quiet ? () => {} : console.log;
  fs.mkdirSync(P.audioDir, { recursive: true });
  const musicWav = path.join(P.audioDir, "music.wav");
  const sfxWav = path.join(P.audioDir, "sfx.wav");
  let ctx;
  if (config.audio.musicFile) {
    ctx = makeMusicContext(config, timeline);
    say(`  music: licensed file ${config.audio.musicFile} (trimmed/padded, faded, levelled to the bed loudness)`);
  } else {
    const t0 = Date.now();
    const m = renderMusic(config, timeline);
    ctx = m.ctx;
    writeWav(musicWav, m.bus, -3);
    const whole = ctx.tempo.whole != null ? ` (${ctx.tempo.whole}/${ctx.tempo.total} scenes on whole/half bars)` : "";
    say(`  music: ${config.audio.style} · ${ctx.key.name} ${ctx.mode} · ${ctx.bpm.toFixed(2)} BPM${whole} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    say(`  chords: ${ctx.slots.map((s) => s.numeral).join(" ")}`);
  }
  const sfx = renderSfx(config, timeline, ctx.key);
  writeWav(sfxWav, sfx.bus);
  say(`  sfx: ${config.audio.sfxPalette} · ${sfx.cues.length} sounds`);
  fs.writeFileSync(path.join(P.audioDir, "cues.json"), JSON.stringify({ bpm: ctx.bpm, key: `${ctx.key.name} ${ctx.mode}`, chords: ctx.slots.map((s) => ({ t: +s.t0.toFixed(3), chord: s.numeral })), cues: sfx.cues }, null, 1) + "\n");
  const music = config.audio.musicFile ? path.resolve(P.promoDir, config.audio.musicFile) : musicWav;
  const res = mixAudio({
    music,
    sfx: sfxWav,
    out: path.join(P.audioDir, "mix.wav"),
    duration: timeline.durationSec,
    bedLufs: (config.audio.bedLufs ?? -20) + (config.audio.gains?.music ?? 0),
    sfxGainDb: config.audio.gains?.sfx ?? 0,
    targetLufs: config.audio.targetLufs ?? -14,
    truePeak: config.audio.truePeak ?? -1,
    tmp: P.cache,
  });
  say(`  mix: bed ${res.bed} LUFS -> ${res.bedTarget}; sfx ${res.sfx} LUFS -> ${res.sfxTarget}; premix ${res.premixI} LUFS -> ${res.target} LUFS, TP <= ${res.tp} dBTP`);
  return { ctx, cues: sfx.cues };
}
