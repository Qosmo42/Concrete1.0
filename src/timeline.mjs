// Shared timing model. Plain JS (no types) so the Node CLI/audio engine and the browser bundle
// import the exact same code: one source of truth for scene boundaries and cue frames.

export const DEFAULT_FPS = 30;

/** Overlap (frames) a scene's `transitionOut` spends crossing into the next scene. */
export const TRANSITION_FRAMES = {
  none: 0,
  cut: 0,
  fade: 12,
  blur: 12,
  slide: 14,
  wipe: 14,
  "scale-pop": 12,
  iris: 16,
  glitch: 10,
  "whip-pan": 10,
};

export const TRANSITIONS = Object.keys(TRANSITION_FRAMES);

/** Named energy levels -> 0..1. A number in config is used as-is. */
export const ENERGY_LEVELS = {
  silent: 0,
  low: 0.3,
  mid: 0.55,
  high: 0.8,
  build: 0.65,
  drop: 1,
  resolve: 0.4,
};

export const SFX_NAMES = [
  "click",
  "pop",
  "whoosh",
  "tick",
  "chime",
  "success",
  "swell",
  "error",
  "type-key",
  "riser",
  "hit",
];

const defaultEnergy = (i, n) => {
  if (i === n - 1) return "resolve";
  if (i === 0) return "low";
  if (i === n - 2) return "high";
  return i < n / 2 ? "mid" : "high";
};

/**
 * Resolve a validated config into frames.
 * Scene i occupies [from, from + durationInFrames); it keeps rendering `overlap` extra frames while
 * it transitions out, and scene i+1 enters during those same frames.
 */
export function buildTimeline(config) {
  const fps = config.fps ?? DEFAULT_FPS;
  const n = config.scenes.length;
  const energyMap = config.audio?.energy ?? {};
  let acc = 0;
  const scenes = config.scenes.map((s, index) => {
    const from = Math.round(acc * fps);
    acc += s.durationSec;
    const to = Math.round(acc * fps);
    const last = index === n - 1;
    const transitionOut = last ? "none" : s.transitionOut ?? "blur";
    const overlap = last ? 0 : TRANSITION_FRAMES[transitionOut] ?? 0;
    const energyRaw = s.energy ?? energyMap[s.id] ?? defaultEnergy(index, n);
    const energy = typeof energyRaw === "number" ? energyRaw : ENERGY_LEVELS[energyRaw] ?? 0.5;
    const cues = (s.cues ?? []).map((c, k) => {
      const frame = Math.round(c.at * fps);
      return {
        ...c,
        index: k,
        frame,
        absFrame: from + frame,
        time: (from + frame) / fps,
      };
    });
    return {
      id: s.id,
      index,
      file: s.file,
      from,
      durationInFrames: to - from,
      startSec: from / fps,
      endSec: to / fps,
      overlap,
      transitionOut,
      transitionIn: "none",
      inFrames: 0,
      energy,
      energyLabel: typeof energyRaw === "string" ? energyRaw : null,
      cues,
      stillAt: s.stillAt,
    };
  });
  for (let i = 1; i < scenes.length; i++) {
    scenes[i].transitionIn = scenes[i - 1].transitionOut;
    scenes[i].inFrames = scenes[i - 1].overlap;
  }
  const totalFrames = Math.round(acc * fps);
  return { fps, totalFrames, durationSec: totalFrames / fps, scenes };
}

/** Frame used for a scene's review still: `stillAt` seconds into the scene, else 75 % through (entrances settled). */
export function stillFrame(scene, fps) {
  const local = scene.stillAt != null ? Math.round(scene.stillAt * fps) : Math.round(scene.durationInFrames * 0.75);
  return scene.from + Math.min(scene.durationInFrames - 1, Math.max(0, local));
}
