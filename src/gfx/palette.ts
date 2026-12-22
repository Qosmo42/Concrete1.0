import type { HullMat } from './HullBuilder';

/** Shared material vocabulary: each entry should read differently under the same light. */
export const M = {
  gunmetal: { color: 0x24272b, rough: 0.42, metal: 0.85, wear: 0.5 },
  barrel: { color: 0x1a1b1e, rough: 0.34, metal: 0.95, wear: 0.4 },
  olive: { color: 0x3b4036, rough: 0.62, metal: 0.15, wear: 0.4 },
  armour: { color: 0x4a5057, rough: 0.55, metal: 0.3, wear: 0.45 },
  armourDark: { color: 0x262a30, rough: 0.5, metal: 0.45, wear: 0.4 },
  steel: { color: 0x8a8d90, rough: 0.28, metal: 1, wear: 0.2 },
  brass: { color: 0xb8873a, rough: 0.24, metal: 1, wear: 0.15 },
  copper: { color: 0x9b5434, rough: 0.3, metal: 1, wear: 0.15 },
  rubber: { color: 0x0f1011, rough: 0.88, metal: 0, wear: 0.02 },
  concrete: { color: 0x6b6b6a, rough: 0.92, metal: 0, wear: 0.12 },
  concreteDark: { color: 0x47484b, rough: 0.9, metal: 0, wear: 0.12 },
  hazard: { color: 0xb07a1c, rough: 0.6, metal: 0.05, wear: 0.5 },
  white: { color: 0x9da2a5, rough: 0.5, metal: 0.1, wear: 0.4 },
  amberGlow: { color: 0xff8a2a, rough: 0.5, metal: 0, glow: 0.5 },
  redGlow: { color: 0xff1a0c, rough: 0.5, metal: 0, glow: 0.7 },
  coolGlow: { color: 0xbcd9ff, rough: 0.5, metal: 0, glow: 0.45 },
  cyanGlow: { color: 0x39b8ff, rough: 0.5, metal: 0, glow: 0.35 },
} satisfies Record<string, HullMat>;
