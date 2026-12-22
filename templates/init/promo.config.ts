// Promo config: brand, audio and the scene list. One source of truth for the video AND the audio:
// scene lengths and cue times here drive both the animation (scenes get `cue("id")`) and where
// every sound lands. Loaded by the promo-kit CLI with esbuild: keep it plain data (no React).
//
// Fill it from STORYBOARD.md (approved first). Delete these comments when done.
import { defineConfig } from "promo-kit";

export default defineConfig({
  brand: {
    name: "TODO product name",
    // light or dark: pick from the product's real UI
    mode: "light",
    // Real tokens from the app (CSS variables, Tailwind config, design docs). Hex only.
    colors: {
      bg: "#ffffff",
      text: "#111111",
      primary: "#3355ff",
      // accent, surface, muted, line, success, warn, danger are optional (derived if missing)
    },
    // Installed/system font stacks; or local files via fontFiles: [{ family, src: "assets/x.woff2" }]
    fonts: { display: "system-ui, sans-serif", body: "system-ui, sans-serif", mono: "ui-monospace, monospace" },
    background: { style: "gradient" }, // solid | gradient | mesh | grid | dots | noise | spotlight (+ grain, vignette)
    // attribution: "Data by …",       // required data attribution, if the rules ask for one
    // url: "example.com",
    // tagline: "One line that says what it does",
    // logo: "assets/logo.svg",
  },
  audio: {
    // lofi | upbeat-electronic | cinematic | playful | minimal-tech | warm-acoustic
    style: "warm-acoustic",
    // soft-ui | glassy | punchy | retro-8bit | organic
    sfxPalette: "soft-ui",
    // key: "G", mode: "major", bpm: "auto",   // auto = scene lengths land on whole bars
    // energy per scene id: silent | low | mid | high | build | drop | resolve | 0..1
    // energy: { hook: "low", proof: "build", climax: "drop", end: "resolve" },
    // musicFile: "assets/licensed-track.wav",  // swaps in a licensed track
    // gains: { music: 0, sfx: 0 },
  },
  // 5–9 scenes, 30–40 s total. `file` is relative to this folder.
  // cues: [{ at: seconds-from-scene-start, sfx: "click"|"pop"|"whoosh"|"tick"|"chime"|"success"|"swell"|"error"|"type-key"|"riser"|"hit", id?, gainDb?, pan?, pitch? }]
  // transitionOut: none | cut | fade | blur | slide | wipe | scale-pop | iris | glitch | whip-pan
  scenes: [
    // { id: "hook", file: "./scenes/hook.tsx", durationSec: 4, transitionOut: "blur", cues: [{ at: 0.4, sfx: "pop", id: "title" }] },
  ],
});
