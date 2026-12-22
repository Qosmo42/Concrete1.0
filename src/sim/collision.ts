import { Euler, Quaternion, Vector3 } from 'three';
import { DRONES } from './balance';
import type { Drone } from './types';

/** Distance along segment a→b (0..1) of first contact with a sphere, or -1. */
export function segmentSphere(a: Vector3, b: Vector3, cx: number, cy: number, cz: number, r: number): number {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const fx = a.x - cx, fy = a.y - cy, fz = a.z - cz;
  const A = dx * dx + dy * dy + dz * dz;
  const C = fx * fx + fy * fy + fz * fz - r * r;
  if (C <= 0) return 0; // starts inside
  if (A < 1e-12) return -1;
  const B = fx * dx + fy * dy + fz * dz;
  const disc = B * B - A * C;
  if (disc < 0) return -1;
  const t = (-B - Math.sqrt(disc)) / A;
  return t >= 0 && t <= 1 ? t : -1;
}

const q = new Quaternion();
const e = new Euler(0, 0, 0, 'YXZ');
const p = new Vector3();

export interface DroneHit { t: number; mult: number }

/** Swept test against a drone's oriented hit spheres. `pad` widens them as aim assistance. */
export function segmentDrone(a: Vector3, b: Vector3, d: Drone, pad: number): DroneHit | null {
  const spec = DRONES[d.type];
  if (segmentSphere(a, b, d.pos.x, d.pos.y, d.pos.z, spec.boundR + pad) < 0) return null;
  q.setFromEuler(e.set(d.pitch, d.yaw, d.roll));
  let best: DroneHit | null = null;
  for (const s of spec.hit) {
    p.set(s.x, s.y, s.z).applyQuaternion(q).add(d.pos);
    const t = segmentSphere(a, b, p.x, p.y, p.z, s.r + pad);
    if (t >= 0 && (!best || t < best.t)) best = { t, mult: s.mult };
  }
  return best;
}
