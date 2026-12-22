// Runtime validation of promo.config.ts (zod). Errors name the exact field.
import { z } from "zod";
import { SFX_NAMES, TRANSITIONS, ENERGY_LEVELS } from "../src/timeline.mjs";

export const MUSIC_STYLES = ["lofi", "upbeat-electronic", "cinematic", "playful", "minimal-tech", "warm-acoustic"];
export const SFX_PALETTES = ["soft-ui", "glassy", "punchy", "retro-8bit", "organic"];
const NOTES = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"];

const hex = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "must be a hex colour like #1a2b3c");
const energy = z.union([z.enum(Object.keys(ENERGY_LEVELS)), z.number().min(0).max(1)]);

const cue = z.object({
  at: z.number().min(0),
  sfx: z.enum(SFX_NAMES),
  gainDb: z.number().min(-40).max(12).optional(),
  pan: z.number().min(-1).max(1).optional(),
  pitch: z.number().min(-24).max(24).optional(),
  id: z.string().optional(),
});

const scene = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-_]*$/i, "letters, digits, - and _ only"),
    file: z.string().min(1),
    durationSec: z.number().min(0.5).max(30),
    cues: z.array(cue).optional(),
    transitionOut: z.enum(TRANSITIONS).optional(),
    energy: energy.optional(),
    stillAt: z.number().min(0).optional(),
  })
  .superRefine((s, ctx) => {
    for (const [i, c] of (s.cues ?? []).entries()) {
      if (c.at > s.durationSec) ctx.addIssue({ code: "custom", path: ["cues", i, "at"], message: `cue at ${c.at}s is after the scene ends (${s.durationSec}s)` });
    }
    if (s.stillAt != null && s.stillAt > s.durationSec) ctx.addIssue({ code: "custom", path: ["stillAt"], message: "after the scene ends" });
  });

export const configSchema = z
  .object({
    fps: z.number().int().min(24).max(60).optional(),
    brand: z.object({
      name: z.string().min(1),
      mode: z.enum(["light", "dark"]).optional(),
      colors: z.object({
        bg: hex,
        surface: hex.optional(),
        text: hex,
        muted: hex.optional(),
        line: hex.optional(),
        primary: hex,
        onPrimary: hex.optional(),
        accent: hex.optional(),
        onAccent: hex.optional(),
        success: hex.optional(),
        warn: hex.optional(),
        danger: hex.optional(),
      }),
      fonts: z.object({ display: z.string().optional(), body: z.string().optional(), mono: z.string().optional() }).optional(),
      fontFiles: z.array(z.object({ family: z.string(), src: z.string(), weight: z.union([z.string(), z.number()]).optional(), style: z.string().optional() })).optional(),
      background: z
        .object({
          style: z.enum(["solid", "gradient", "mesh", "grid", "dots", "noise", "spotlight"]),
          colors: z.array(hex).optional(),
          grain: z.boolean().optional(),
          vignette: z.boolean().optional(),
        })
        .optional(),
      radius: z.number().min(0).max(64).optional(),
      attribution: z.string().optional(),
      url: z.string().optional(),
      logo: z.string().optional(),
      tagline: z.string().optional(),
    }),
    audio: z.object({
      style: z.enum(MUSIC_STYLES),
      key: z.enum(NOTES).optional(),
      mode: z.enum(["major", "minor"]).optional(),
      bpm: z.union([z.literal("auto"), z.number().min(50).max(180)]).optional(),
      sfxPalette: z.enum(SFX_PALETTES),
      energy: z.record(z.string(), energy).optional(),
      progression: z.array(z.string()).min(1).optional(),
      musicFile: z.string().optional(),
      gains: z.object({ music: z.number().min(-24).max(12).optional(), sfx: z.number().min(-24).max(12).optional() }).optional(),
      bedLufs: z.number().min(-36).max(-10).optional(),
      targetLufs: z.number().min(-24).max(-9).optional(),
      truePeak: z.number().min(-6).max(0).optional(),
      transitionSfx: z.boolean().optional(),
      seed: z.number().int().optional(),
    }),
    scenes: z.array(scene).min(1, "add at least one scene (write scenes/*.tsx, then list them here)").max(20),
  })
  .superRefine((c, ctx) => {
    const ids = new Set();
    c.scenes.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["scenes", i, "id"], message: `duplicate scene id "${s.id}"` });
      ids.add(s.id);
    });
  });

export function validateConfig(raw) {
  const r = configSchema.safeParse(raw);
  if (r.success) return r.data;
  const lines = r.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new Error(`promo.config.ts is invalid:\n${lines.join("\n")}`);
}
