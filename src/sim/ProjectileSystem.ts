import { Euler, Quaternion, Vector3 } from 'three';
import type { EventBus } from '../core/EventBus';
import type { Rng } from '../core/random';
import { HARDPOINTS, LANCER, MISSILE, WEAPON } from './balance';
import { segmentDrone, segmentSphere } from './collision';
import type { Bolt, Bullet, Drone, Missile, SimEvents } from './types';

const q = new Quaternion();
const e = new Euler(0, 0, 0, 'YXZ');
const v = new Vector3();
const HARD = HARDPOINTS.map((h) => new Vector3(h.x, h.y, h.z));

export interface ProjectileCallbacks {
  droneHit(d: Drone, damage: number, weak: boolean): void;
  missileShotDown(pos: Vector3): void;
  baseHit(pos: Vector3, damage: number, source: 'bolt' | 'missile', hardpoint: number): void;
  roundConnected(): void;
}

/** Player rounds, enemy plasma bolts and guided missiles. All collisions are swept. */
export class ProjectileSystem {
  readonly bullets: Bullet[] = [];
  readonly bolts: Bolt[] = [];
  readonly missiles: Missile[] = [];
  private nextMissile = 1;

  constructor(
    private bus: EventBus<SimEvents>,
    private rng: Rng,
    private heightAt: (x: number, z: number) => number,
  ) {}

  fireBullet(origin: Vector3, dir: Vector3): void {
    this.bullets.push({ pos: origin.clone(), prev: origin.clone(), vel: dir.clone().multiplyScalar(WEAPON.muzzleVelocity), travelled: 0 });
  }

  fireBolt(d: Drone, side: number): void {
    const pos = new Vector3(side * 1.35, -0.75, -3.4).applyQuaternion(q.setFromEuler(e.set(d.pitch, d.yaw, d.roll))).add(d.pos);
    const j = 2.2;
    const aim = v.copy(HARD[d.target]!).add(new Vector3(this.rng.range(-j, j), this.rng.range(-0.4, 0.8), this.rng.range(-j, j)));
    const vel = aim.sub(pos).normalize().multiplyScalar(LANCER.boltSpeed).clone();
    this.bolts.push({ pos, prev: pos.clone(), vel, target: d.target, life: 8 });
    this.bus.emit('boltFired', { pos: pos.clone(), drone: d });
  }

  launchMissile(d: Drone, side: number): void {
    const pos = new Vector3(side * 6.2, 3, -1).applyQuaternion(q.setFromEuler(e.set(d.pitch, d.yaw, d.roll))).add(d.pos);
    const vel = new Vector3(side * 16 + this.rng.range(-5, 5), 30, this.rng.range(-4, 10));
    const missile: Missile = {
      id: this.nextMissile++, pos, prev: pos.clone(), vel,
      target: this.rng.int(0, HARDPOINTS.length - 1), age: 0, seed: this.rng.next(),
    };
    this.missiles.push(missile);
    this.bus.emit('missileLaunched', { missile });
  }

  step(dt: number, drones: readonly Drone[], cb: ProjectileCallbacks): void {
    this.stepMissiles(dt, cb);
    this.stepBolts(dt, cb);
    this.stepBullets(dt, drones, cb);
  }

  private stepBullets(dt: number, drones: readonly Drone[], cb: ProjectileCallbacks): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      b.prev.copy(b.pos);
      b.vel.y -= 4 * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.travelled += WEAPON.muzzleVelocity * dt;
      const pad = 0.3 + Math.min(b.travelled, 300) * 0.0035;

      let bestT = 2, target: Drone | null = null, mult = 1, missile = -1;
      for (const d of drones) {
        if (!d.alive) continue;
        const h = segmentDrone(b.prev, b.pos, d, d.type === 'goliath' ? 0.2 : pad);
        if (h && h.t < bestT) { bestT = h.t; target = d; mult = h.mult; }
      }
      for (let m = 0; m < this.missiles.length; m++) {
        const p = this.missiles[m]!.pos;
        const t = segmentSphere(b.prev, b.pos, p.x, p.y, p.z, MISSILE.hitR + pad);
        if (t >= 0 && t < bestT) { bestT = t; missile = m; target = null; }
      }

      if (bestT <= 1) {
        const at = b.prev.clone().lerp(b.pos, bestT);
        cb.roundConnected();
        if (missile >= 0) {
          const pos = this.missiles[missile]!.pos.clone();
          this.missiles.splice(missile, 1);
          cb.missileShotDown(pos);
        } else if (target) {
          const weak = mult > 1;
          this.bus.emit('impact', { pos: at, dir: b.vel.clone().normalize(), surface: weak ? 'weak' : mult < 1 ? 'armor' : 'hull' });
          cb.droneHit(target, WEAPON.damage * mult, weak);
        }
        this.bullets.splice(i, 1);
        continue;
      }

      const hit = this.terrainHit(b);
      if (hit || b.travelled > WEAPON.range) this.bullets.splice(i, 1);
    }
  }

  private terrainHit(b: Bullet): boolean {
    const steps = 4;
    for (let s = 1; s <= steps; s++) {
      v.copy(b.prev).lerp(b.pos, s / steps);
      const h = this.heightAt(v.x, v.z);
      if (v.y <= h) {
        const onDeck = h > 40 && Math.abs(v.x) < 50 && v.z > -62;
        this.bus.emit('impact', {
          pos: v.clone(), dir: b.vel.clone().normalize(),
          surface: h < -1 ? 'water' : onDeck ? 'deck' : h > 2 ? 'city' : 'ground',
        });
        return true;
      }
    }
    return false;
  }

  private stepBolts(dt: number, cb: ProjectileCallbacks): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!;
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      const h = HARD[b.target]!;
      const reached = segmentSphere(b.prev, b.pos, h.x, h.y, h.z, 3) >= 0 || b.pos.z > h.z;
      if (reached) {
        cb.baseHit(b.pos.clone(), LANCER.boltDamage, 'bolt', b.target);
        this.bolts.splice(i, 1);
      } else if (b.life <= 0) this.bolts.splice(i, 1);
    }
  }

  private stepMissiles(dt: number, cb: ProjectileCallbacks): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i]!;
      m.age += dt;
      m.prev.copy(m.pos);
      const h = HARD[m.target]!;
      const dist = m.pos.distanceTo(h);
      if (m.age > 0.55) {
        // Boost, loft, then corkscrew in; the corkscrew tightens near the target.
        const wob = Math.min(20, dist * 0.12);
        const a = m.age * 3.4 + m.seed * 6.28;
        v.copy(h);
        v.x += Math.cos(a) * wob;
        v.y += Math.sin(a) * wob + dist * 0.16;
        v.sub(m.pos).normalize().multiplyScalar(MISSILE.speed);
        const k = 1 - Math.exp(-MISSILE.turn * Math.min(2.4, m.age) * dt);
        m.vel.lerp(v, k);
        m.vel.setLength(Math.min(MISSILE.speed, 34 + m.age * 18));
      }
      m.pos.addScaledVector(m.vel, dt);
      if (segmentSphere(m.prev, m.pos, h.x, h.y, h.z, 3) >= 0 || m.age > 16) {
        cb.baseHit(m.pos.clone(), MISSILE.damage, 'missile', m.target);
        this.missiles.splice(i, 1);
      }
    }
  }
}
