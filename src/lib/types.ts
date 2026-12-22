// Public config types. `promo.config.ts` default-exports `defineConfig({...})`.
import type React from "react";

export type Mode = "light" | "dark";
export type TransitionName =
  | "none"
  | "cut"
  | "fade"
  | "blur"
  | "slide"
  | "wipe"
  | "scale-pop"
  | "iris"
  | "glitch"
  | "whip-pan";
export type EnergyLevel = "silent" | "low" | "mid" | "high" | "build" | "drop" | "resolve" | number;
export type MusicStyle = "lofi" | "upbeat-electronic" | "cinematic" | "playful" | "minimal-tech" | "warm-acoustic";
export type SfxPalette = "soft-ui" | "glassy" | "punchy" | "retro-8bit" | "organic";
export type SfxName =
  | "click"
  | "pop"
  | "whoosh"
  | "tick"
  | "chime"
  | "success"
  | "swell"
  | "error"
  | "type-key"
  | "riser"
  | "hit";
export type BackgroundStyle = "solid" | "gradient" | "mesh" | "grid" | "dots" | "noise" | "spotlight";

export type BrandColors = {
  bg: string;
  surface?: string;
  text: string;
  muted?: string;
  line?: string;
  primary: string;
  onPrimary?: string;
  accent?: string;
  onAccent?: string;
  success?: string;
  warn?: string;
  danger?: string;
};

export type BrandConfig = {
  name: string;
  mode?: Mode;
  colors: BrandColors;
  fonts?: { display?: string; body?: string; mono?: string };
  /** Local font files under demo-video/promo/assets (no downloads). */
  fontFiles?: { family: string; src: string; weight?: string | number; style?: string }[];
  background?: {
    style: BackgroundStyle;
    /** Extra colours for gradient/mesh (defaults derive from primary/accent). */
    colors?: string[];
    grain?: boolean;
    vignette?: boolean;
  };
  radius?: number;
  /** Required data attribution, e.g. "Data by Example API". */
  attribution?: string;
  url?: string;
  /** Asset path (assets/logo.svg) shown by <Logo/>. */
  logo?: string;
  tagline?: string;
};

export type Cue = {
  /** Seconds from the start of the scene. */
  at: number;
  sfx: SfxName;
  gainDb?: number;
  pan?: number;
  /** Semitone offset for pitched sounds. */
  pitch?: number;
  /** Name to look the cue up from the scene: `cue("deploy")`. */
  id?: string;
};

export type SceneConfig = {
  id: string;
  /** Path relative to demo-video/promo, e.g. "./scenes/hook.tsx". */
  file: string;
  durationSec: number;
  cues?: Cue[];
  transitionOut?: TransitionName;
  energy?: EnergyLevel;
  /** Seconds into the scene for its review still (default 75 % through). */
  stillAt?: number;
};

export type AudioConfig = {
  style: MusicStyle;
  key?: string;
  mode?: "major" | "minor";
  bpm?: number | "auto";
  sfxPalette: SfxPalette;
  /** Energy per scene id (a scene's own `energy` wins). */
  energy?: Record<string, EnergyLevel>;
  /** Roman numerals, one per scene (cycled), e.g. ["vi","IV","I","V"]. */
  progression?: string[];
  /** Licensed track under demo-video/promo (replaces the synthesised bed). */
  musicFile?: string;
  gains?: { music?: number; sfx?: number };
  bedLufs?: number;
  targetLufs?: number;
  truePeak?: number;
  /** Automatic whoosh/pop on scene transitions (default true). */
  transitionSfx?: boolean;
  seed?: number;
};

export type PromoConfig = {
  fps?: number;
  brand: BrandConfig;
  audio: AudioConfig;
  scenes: SceneConfig[];
};

export type Theme = {
  mode: Mode;
  name: string;
  url?: string;
  tagline?: string;
  attribution?: string;
  logo?: string;
  colors: Required<BrandColors> & { bg2: string; surface2: string };
  fonts: { display: string; body: string; mono: string };
  radius: number;
  shadow: string;
  shadowLg: string;
  background: NonNullable<BrandConfig["background"]>;
};

export type ResolvedCue = Cue & { index: number; frame: number; absFrame: number; time: number };

export type SceneProps = {
  theme: Theme;
  durationInFrames: number;
  /** This scene's cues with local frames. */
  cues: ResolvedCue[];
  /** Local frame of a cue by id (or index); -1 if missing. */
  cue: (idOrIndex: string | number) => number;
  sceneIndex: number;
};

export type SceneComponent = React.FC<SceneProps>;
