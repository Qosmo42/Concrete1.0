import { Vector3 } from 'three';
import type { EventBus } from '../core/EventBus';
import { clamp, clamp01, damp, lerp, wrapAngle } from '../core/math';
import type { Rng } from '../core/random';
import { DRONES, EYE, GOLIATH, HARDPOINTS, LANCER, WASP, type DroneType } from './balance';
import type { ProjectileSystem } from './ProjectileSystem';
import type { Drone, SimEvents } from './types';

const desired = new Vector3();
const tmp = new Vector3();

/** Spawning, steering and attack behaviour for the three drone classes. */
export class DroneSystem {
  readonly drones: Drone[] = [];
  private nextId = 1;

  constructor(
    private bus: EventBus<SimEvents>,
    private rng: Rng,
    private heightAt: (x: number, z: number) => number,
  ) {}

  spawnSquad(type: DroneType, n: number): void {
    const r = this.rng;
    const lead = r.range(-0.85, 0.85);
    for (let i = 0; i < n; i++) {
      const spread = type === 'wasp' ? 0.07 : type === 'lancer' ? 0.42 : 0.5;
      const bearing = clamp(lead + (i - (n - 1) / 2) * spread, -1.05, 1.05);
      const dist = type === 'goliath' ? 620 : 540 + r.range(0, 60) + i * 14;
      const height = type === 'wasp' ? r.range(95, 160) : type === 'lancer' ? r.range(95, 150) : r.range(135, 160);
      const pos = new Vector3(Math.sin(bearing) * dist, height, -Math.cos(bearing) * dist);
      const drone: Drone = {
        id: this.nextId++, type, pos, vel: new Vector3(-pos.x, 0, -pos.z).normalize().multiplyScalar(30),
        yaw: 0, pitch: 0, roll: 0, hp: DRONES[type].hp, alive: true, age: 0,
        state: 'approach', timer: r.range(0.8, 3), attackTimer: type === 'goliath' ? 2.5 : r.range(0.6, 2),
        shotsLeft: 0, charge: 0, flash: 0, bearing,
        range: type === 'wasp' ? WASP.loiterRange + r.range(-22, 26) : type === 'lancer' ? r.range(98, 160) : GOLIATH.holdRange,
        height: type === 'wasp' ? r.range(84, 125) : type === 'lancer' ? r.range(86, 128) : r.range(104, 118),
        strafe: r.sign(), seed: r.next(), target: r.int(0, HARDPOINTS.length - 1),
      };
      drone.yaw = Math.atan2(pos.x, pos.z);
      this.drones.push(drone);
      this.bus.emit('droneSpawned', { drone });
    }
  }

  step(dt: number, missionTime: number, projectiles: ProjectileSystem, onRam: (d: Drone) => void): void {
    const aggression = clamp01(missionTime / 90);
    let diving = 0;
    for (const d of this.drones) if (d.alive && d.state === 'dive') diving++;
    const maxDiving = 2 + Math.floor(aggression * 4);

    for (const d of this.drones) {
      if (!d.alive) continue;
      d.age += dt;
      d.timer -= dt;
      d.flash = Math.max(0, d.flash - dt * 7);
      const before = tmp.copy(d.vel).clone();
      if (d.type === 'wasp') {
        if (d.state === 'loiter' && d.timer <= 0 && diving < maxDiving) {
          d.state = 'dive';
          diving++;
        }
        this.stepWasp(d, dt, onRam);
      } else if (d.type === 'lancer') this.stepLancer(d, dt, aggression, projectiles);
      else this.stepGoliath(d, dt, aggression, projectiles);

      if (!d.alive) continue;
      const floor = this.heightAt(d.pos.x, d.pos.z) + (d.type === 'goliath' ? 26 : 12);
      if (d.state !== 'dive' && d.pos.y < floor) d.vel.y += (floor - d.pos.y) * 4 * dt + 12 * dt;
      d.pos.addScaledVector(d.vel, dt);
      this.updateAttitude(d, before, dt);
    }
    for (let i = this.drones.length - 1; i >= 0; i--) if (!this.drones[i]!.alive) this.drones.splice(i, 1);
  }

  /** Bearing/range/height to a world-space goal, approached with limited acceleration. */
  private steer(d: Drone, x: number, y: number, z: number, speed: number, accel: number, dt: number): void {
    desired.set(x - d.pos.x, y - d.pos.y, z - d.pos.z);
    const dist = desired.length();
    desired.multiplyScalar(Math.min(speed, dist * 1.6) / Math.max(dist, 1e-3));
    desired.sub(d.vel);
    const need = desired.length();
    if (need > 1e-4) d.vel.addScaledVector(desired, Math.min(1, (accel * dt) / need));
  }

  private stepWasp(d: Drone, dt: number, onRam: (d: Drone) => void): void {
    const w = d.age * 2.3 + d.seed * 40;
    if (d.state === 'dive') {
      const hp = HARDPOINTS[d.target]!;
      const dist = Math.hypot(hp.x - d.pos.x, hp.y - d.pos.y, hp.z - d.pos.z);
      const swirl = Math.min(9, dist * 0.09);
      this.steer(d, hp.x + Math.sin(w * 1.7) * swirl, hp.y + Math.cos(w * 1.9) * swirl * 0.7 + dist * 0.04, hp.z, 1e3, 95, dt);
      d.vel.setLength(Math.min(d.vel.length(), WASP.diveSpeed));
      d.charge = damp(d.charge, 1, 3, dt);
      if (dist < 4.5) {
        d.alive = false;
        onRam(d);
      }
      return;
    }
    // Erratic weave: offsets never repeat in step across a flock.
    const bearing = d.bearing + Math.sin(d.age * 0.55 + d.seed * 9) * 0.2;
    const wx = Math.sin(w) * 20 + Math.sin(w * 2.1 + 1) * 8;
    const wy = Math.cos(w * 1.3) * 12;
    this.steer(
      d,
      Math.sin(bearing) * d.range + Math.cos(bearing) * wx,
      d.height + wy,
      -Math.cos(bearing) * d.range + Math.sin(bearing) * wx,
      WASP.speed * (d.state === 'approach' ? 1.55 : 1), 70, dt,
    );
    if (d.state === 'approach' && Math.hypot(d.pos.x, d.pos.z) < d.range + 45) {
      d.state = 'loiter';
      d.timer = this.rng.range(0.8, 3.2);
    }
  }

  private stepLancer(d: Drone, dt: number, aggression: number, projectiles: ProjectileSystem): void {
    // Constant lateral strafing on an arc, reversing at random and when hit.
    if (d.state === 'hold') d.bearing += (d.strafe * LANCER.speed * 0.62 * dt) / d.range;
    if (Math.abs(d.bearing) > 0.95) d.strafe = -Math.sign(d.bearing);
    if (d.timer <= 0) {
      d.timer = this.rng.range(1.6, 3.6);
      if (this.rng.chance(0.6)) d.strafe *= -1;
      d.height = this.rng.range(84, 132);
    }
    this.steer(d, Math.sin(d.bearing) * d.range, d.height + Math.sin(d.age * 1.1 + d.seed * 7) * 3,
      -Math.cos(d.bearing) * d.range, LANCER.speed * (d.state === 'approach' ? 1.9 : 1), 46, dt);
    if (d.state === 'approach' && Math.hypot(d.pos.x, d.pos.z) < d.range + 40) d.state = 'hold';
    if (d.state !== 'hold') return;

    d.attackTimer -= dt;
    if (d.shotsLeft > 0) {
      d.charge = 1;
      if (d.attackTimer <= 0) {
        projectiles.fireBolt(d, d.shotsLeft % 2 ? 1 : -1);
        d.shotsLeft--;
        d.attackTimer = d.shotsLeft > 0 ? LANCER.burstGap : lerp(3.4, 2.1, aggression) + this.rng.range(0, 0.8);
      }
    } else {
      const charging = d.attackTimer < LANCER.charge;
      if (charging && d.charge < 0.02) {
        d.charge = 0.03;
        this.bus.emit('lancerCharge', { drone: d });
      }
      d.charge = charging ? clamp(1 - d.attackTimer / LANCER.charge, 0.03, 1) : damp(d.charge, 0, 8, dt);
      if (d.attackTimer <= 0) {
        d.shotsLeft = LANCER.burst;
        d.target = this.rng.int(0, HARDPOINTS.length - 1);
      }
    }
  }

  private stepGoliath(d: Drone, dt: number, aggression: number, projectiles: ProjectileSystem): void {
    const far = Math.hypot(d.pos.x, d.pos.z);
    const b = d.bearing + Math.sin(d.age * 0.13 + d.seed * 6) * 0.1;
    this.steer(d, Math.sin(b) * d.range, d.height + Math.sin(d.age * 0.6) * 2, -Math.cos(b) * d.range,
      far > d.range + 60 ? GOLIATH.speed : 10, 14, dt);
    if (d.state === 'approach' && far < d.range + 130) d.state = 'hold';
    if (d.state !== 'hold') return;
    d.attackTimer -= dt;
    if (d.shotsLeft > 0) {
      d.charge = 1;
      if (d.attackTimer <= 0) {
        projectiles.launchMissile(d, d.shotsLeft % 2 ? 1 : -1);
        d.shotsLeft--;
        d.attackTimer = d.shotsLeft > 0 ? GOLIATH.salvoGap : lerp(8, 6.2, aggression);
      }
    } else {
      d.charge = d.attackTimer < GOLIATH.telegraph ? clamp01(1 - d.attackTimer / GOLIATH.telegraph) : damp(d.charge, 0, 3, dt);
      if (d.attackTimer <= 0) d.shotsLeft = GOLIATH.salvo;
    }
  }

  /** Called when a round connects: lancers jink away from sustained fire. */
  onDamaged(d: Drone): void {
    d.flash = 1;
    if (d.type === 'lancer' && d.state === 'hold' && d.timer > 0.5 && this.rng.chance(0.22)) {
      d.strafe *= -1;
      d.timer = this.rng.range(0.9, 2);
      d.height = clamp(d.height + this.rng.sign() * 22, 84, 140);
    }
  }

  /** Bank into lateral acceleration and pitch into motion, like a thrust-vectoring airframe. */
  private updateAttitude(d: Drone, prevVel: Vector3, dt: number): void {
    const ax = (d.vel.x - prevVel.x) / dt, az = (d.vel.z - prevVel.z) / dt;
    const toBase = Math.atan2(d.pos.x - EYE.x, d.pos.z - EYE.z);
    const alongVel = Math.atan2(-d.vel.x, -d.vel.z);
    const wantYaw = d.type === 'wasp' && d.vel.lengthSq() > 25 ? alongVel : toBase;
    const yawRate = d.type === 'goliath' ? 0.8 : d.type === 'lancer' ? 3 : 9;
    d.yaw += wrapAngle(wantYaw - d.yaw) * (1 - Math.exp(-yawRate * dt));
    const rx = Math.cos(d.yaw), rz = -Math.sin(d.yaw); // local +X
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw); // local -Z
    const lateral = d.type === 'wasp' ? ax * rx + az * rz : (d.vel.x * rx + d.vel.z * rz) * 1.1;
    const forward = d.vel.x * fx + d.vel.z * fz;
    const k = d.type === 'goliath' ? 0.004 : d.type === 'lancer' ? 0.016 : 0.013;
    const maxRoll = d.type === 'goliath' ? 0.1 : d.type === 'lancer' ? 0.62 : 1.1;
    d.roll = damp(d.roll, clamp(-lateral * k, -maxRoll, maxRoll), d.type === 'goliath' ? 1 : 6, dt);
    const climb = Math.atan2(d.vel.y, Math.max(8, Math.abs(forward)));
    const wantPitch = d.type === 'wasp' ? clamp(climb - 0.12, -1.2, 0.7) : clamp(-forward * 0.006 - 0.04, -0.3, 0.15);
    d.pitch = damp(d.pitch, wantPitch, d.type === 'goliath' ? 1 : 7, dt);
  }
}
