import type { Vector3 } from 'three';
import type { DroneType } from './balance';

export type Phase = 'running' | 'victory' | 'defeat';
export type Surface = 'hull' | 'armor' | 'weak' | 'city' | 'ground' | 'water' | 'deck';
export type BaseHitSource = 'wasp' | 'bolt' | 'missile';

export interface Drone {
  id: number;
  type: DroneType;
  pos: Vector3;
  vel: Vector3;
  yaw: number; pitch: number; roll: number;
  hp: number;
  alive: boolean;
  age: number;
  state: 'approach' | 'loiter' | 'dive' | 'hold';
  /** Seconds in the current state / until the next decision; meaning is per type. */
  timer: number;
  attackTimer: number;
  shotsLeft: number;
  /** 0..1 weapon charge, shown as a glow so attacks can be read in advance. */
  charge: number;
  /** 1 on hit, decays: drives the hit flash. */
  flash: number;
  bearing: number;
  range: number;
  height: number;
  strafe: number;
  seed: number;
  target: number;
}

export interface Bullet { pos: Vector3; prev: Vector3; vel: Vector3; travelled: number }
export interface Bolt { pos: Vector3; prev: Vector3; vel: Vector3; target: number; life: number }
export interface Missile { id: number; pos: Vector3; prev: Vector3; vel: Vector3; target: number; age: number; seed: number }

export interface SimEvents {
  shot: { barrel: number; pos: Vector3; dir: Vector3 };
  impact: { pos: Vector3; dir: Vector3; surface: Surface };
  hit: { drone: Drone; weak: boolean };
  droneSpawned: { drone: Drone };
  droneKilled: { drone: Drone; byPlayer: boolean; score: number };
  boltFired: { pos: Vector3; drone: Drone };
  lancerCharge: { drone: Drone };
  missileLaunched: { missile: Missile };
  missileKilled: { pos: Vector3; byPlayer: boolean };
  baseHit: { pos: Vector3; damage: number; source: BaseHitSource; hardpoint: number };
  heatWarning: object;
  overheat: object;
  weaponReady: object;
  dryFire: object;
  wave: { index: number; name: string };
  ended: { phase: 'victory' | 'defeat' };
}
