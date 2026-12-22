/** Every gameplay tuning value. Units: metres, seconds, radians. */
import { DEG } from '../core/math';

export const MISSION_SECONDS = 90;

/** Installation deck height and the gunner's eye point. */
export const DECK_Y = 70;
export const GUN_DECK_Y = 74;
export const EYE = { x: 0, y: GUN_DECK_Y + 2, z: 0 } as const;

export const AIM = {
  yawLimit: 66 * DEG,
  pitchMin: -20 * DEG,
  pitchMax: 58 * DEG,
  start: { yaw: 4 * DEG, pitch: 3 * DEG },
} as const;

export const WEAPON = {
  roundsPerSecond: 15,
  damage: 17,
  muzzleVelocity: 1100,
  range: 1100,
  spread: 0.0016,
  heatPerShot: 0.0142,
  coolRate: 0.42,
  coolDelay: 0.22,
  overheatCoolRate: 0.34,
  overheatRelease: 0.2,
  warnAt: 0.72,
  recoilKick: 0.0034,
  recoilSide: 0.0016,
  muzzles: [
    { x: -0.47, y: -0.36, z: -2.6 },
    { x: 0.47, y: -0.36, z: -2.6 },
  ],
} as const;

export type DroneType = 'wasp' | 'lancer' | 'goliath';

export interface HitSphere { x: number; y: number; z: number; r: number; mult: number }

export interface DroneSpec {
  hp: number;
  score: number;
  /** Local space: forward is -Z. Tested in order of proximity along the shot. */
  hit: readonly HitSphere[];
  boundR: number;
}

export const DRONES: Record<DroneType, DroneSpec> = {
  wasp: { hp: 28, score: 100, boundR: 2.6, hit: [{ x: 0, y: 0, z: 0, r: 2.1, mult: 1 }] },
  lancer: {
    hp: 84, score: 300, boundR: 7,
    hit: [
      { x: 0, y: 0, z: -0.5, r: 2.5, mult: 1 },
      { x: -4, y: 0, z: 0.5, r: 2.1, mult: 1 },
      { x: 4, y: 0, z: 0.5, r: 2.1, mult: 1 },
    ],
  },
  goliath: {
    hp: 600, score: 1500, boundR: 20,
    hit: [
      { x: 0, y: -3.2, z: -7, r: 3.2, mult: 2.2 }, // exposed reactor eye
      { x: 0, y: 0, z: 0, r: 7.5, mult: 0.7 },
      { x: -11, y: 0.5, z: -4, r: 4.4, mult: 0.8 },
      { x: 11, y: 0.5, z: -4, r: 4.4, mult: 0.8 },
      { x: -10, y: 0.5, z: 7, r: 4.4, mult: 0.8 },
      { x: 10, y: 0.5, z: 7, r: 4.4, mult: 0.8 },
    ],
  },
};

export const WASP = { speed: 46, diveSpeed: 60, loiterRange: 118, damage: 4 } as const;
export const LANCER = { speed: 40, burst: 5, burstGap: 0.14, charge: 0.75, boltSpeed: 135, boltDamage: 0.7 } as const;
export const GOLIATH = { speed: 40, holdRange: 178, salvo: 4, telegraph: 1.3, salvoGap: 0.32 } as const;
export const MISSILE = { speed: 62, damage: 3, score: 50, hitR: 1.9, turn: 1.5 } as const;

export const STREAK = { window: 3.2, killsPerStep: 3, maxMultiplier: 5 } as const;

/** Places on the installation that enemies aim for; world geometry is built around these. */
export const HARDPOINTS: ReadonlyArray<{ x: number; y: number; z: number }> = [
  { x: -15, y: 71.5, z: -17 },
  { x: 14, y: 71.5, z: -18 },
  { x: -5, y: 70.4, z: -21 },
  { x: 7, y: 70.4, z: -20 },
  { x: -30, y: 59, z: -36 },
  { x: 28, y: 59, z: -38 },
  { x: 2, y: 58, z: -44 },
  { x: 11, y: 71, z: -9 },
  { x: -10, y: 71, z: -9 },
];

export interface SquadSpec { t: number; type: DroneType; n: number; wave: number }

/** The assault timeline: hand-authored so intensity builds, breathes, then peaks. */
export const ASSAULT: readonly SquadSpec[] = [
  { t: 0.5, type: 'wasp', n: 3, wave: 1 },
  { t: 5, type: 'wasp', n: 3, wave: 1 },
  { t: 10, type: 'wasp', n: 4, wave: 1 },
  { t: 14, type: 'lancer', n: 1, wave: 2 },
  { t: 18, type: 'wasp', n: 4, wave: 2 },
  { t: 22, type: 'lancer', n: 2, wave: 2 },
  { t: 27, type: 'wasp', n: 5, wave: 2 },
  { t: 32, type: 'goliath', n: 1, wave: 3 },
  { t: 37, type: 'wasp', n: 4, wave: 3 },
  { t: 42, type: 'lancer', n: 2, wave: 3 },
  { t: 48, type: 'wasp', n: 6, wave: 4 },
  { t: 52, type: 'lancer', n: 3, wave: 4 },
  { t: 57, type: 'wasp', n: 5, wave: 4 },
  { t: 61, type: 'goliath', n: 1, wave: 4 },
  { t: 65, type: 'lancer', n: 2, wave: 5 },
  { t: 68, type: 'wasp', n: 7, wave: 5 },
  { t: 72, type: 'goliath', n: 1, wave: 5 },
  { t: 75, type: 'lancer', n: 3, wave: 5 },
  { t: 78, type: 'wasp', n: 7, wave: 5 },
  { t: 83, type: 'wasp', n: 6, wave: 5 },
];

export const WAVE_NAMES = ['', 'SCOUT SWARM', 'GUNSHIP ESCORT', 'SIEGE PLATFORM', 'COMBINED ASSAULT', 'FINAL PUSH'] as const;
