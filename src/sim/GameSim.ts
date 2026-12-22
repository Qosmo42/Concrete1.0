import { Vector3 } from 'three';
import { EventBus } from '../core/EventBus';
import { clamp } from '../core/math';
import { Rng } from '../core/random';
import { AIM, ASSAULT, DRONES, EYE, MISSILE, MISSION_SECONDS, WASP, WAVE_NAMES, WEAPON } from './balance';
import { DroneSystem } from './DroneSystem';
import { ProjectileSystem } from './ProjectileSystem';
import { Scoreboard } from './Scoreboard';
import type { BaseHitSource, Drone, Phase, SimEvents } from './types';
import { Weapon } from './Weapon';

export interface SimInput { yawDelta: number; pitchDelta: number; firing: boolean }

const MAX_STEP = 1 / 60;

/**
 * The complete game rules, free of rendering, audio and DOM.
 * Presentation reads public state and listens on `bus`.
 */
export class GameSim {
  phase: Phase = 'running';
  time = 0;
  integrity = 100;
  wave = 0;
  readonly score = new Scoreboard();
  readonly weapon = new Weapon();
  readonly drones: DroneSystem;
  readonly projectiles: ProjectileSystem;
  readonly aim = { yaw: AIM.start.yaw as number, pitch: AIM.start.pitch as number };
  /** Spring-driven view kick, added to the aim. */
  readonly recoil = { yaw: 0, pitch: 0, yawVel: 0, pitchVel: 0 };
  /** Seconds since the mission ended. */
  endedFor = 0;

  private rng: Rng;
  private nextSquad = 0;
  private dryTimer = 0;

  constructor(readonly bus: EventBus<SimEvents>, heightAt: (x: number, z: number) => number, seed: number) {
    this.rng = new Rng(seed);
    this.drones = new DroneSystem(bus, this.rng, heightAt);
    this.projectiles = new ProjectileSystem(bus, this.rng, heightAt);
  }

  get timeLeft(): number { return Math.max(0, MISSION_SECONDS - this.time); }
  get viewYaw(): number { return this.aim.yaw + this.recoil.yaw; }
  get viewPitch(): number { return this.aim.pitch + this.recoil.pitch; }

  /** Yaw is positive to the right; forward is -Z. */
  aimDirection(out: Vector3): Vector3 {
    const p = this.viewPitch, y = this.viewYaw;
    return out.set(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
  }

  step(dt: number, input: SimInput): void {
    this.aim.yaw = clamp(this.aim.yaw + input.yawDelta, -AIM.yawLimit, AIM.yawLimit);
    this.aim.pitch = clamp(this.aim.pitch + input.pitchDelta, AIM.pitchMin, AIM.pitchMax);
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, MAX_STEP);
      this.substep(h, input.firing);
      left -= h;
    }
  }

  private substep(dt: number, trigger: boolean): void {
    this.stepRecoil(dt);
    const running = this.phase === 'running';
    if (running) {
      this.time += dt;
      this.score.step(dt);
      this.runDirector();
      this.stepWeapon(dt, trigger);
    } else {
      this.endedFor += dt;
      this.weapon.step(dt, false);
    }

    this.drones.step(dt, this.time, this.projectiles, (d) => {
      this.bus.emit('droneKilled', { drone: d, byPlayer: false, score: 0 });
      this.damageBase(d.pos.clone(), WASP.damage, 'wasp', d.target);
    });
    this.projectiles.step(dt, this.drones.drones, {
      roundConnected: () => { if (this.phase === 'running') this.score.hits++; },
      droneHit: (d, dmg, weak) => this.damageDrone(d, dmg, weak),
      missileShotDown: (pos) => {
        if (this.phase === 'running') {
          this.score.missiles++;
          this.score.score += MISSILE.score;
        }
        this.bus.emit('missileKilled', { pos, byPlayer: true });
      },
      baseHit: (pos, dmg, source, hp) => this.damageBase(pos, dmg, source, hp),
    });

    if (this.phase === 'running' && this.time >= MISSION_SECONDS) this.end('victory');
  }

  private stepRecoil(dt: number): void {
    const r = this.recoil;
    const k = 190, c = 21;
    r.pitchVel += (-k * r.pitch - c * r.pitchVel) * dt;
    r.yawVel += (-k * r.yaw - c * r.yawVel) * dt;
    r.pitch += r.pitchVel * dt;
    r.yaw += r.yawVel * dt;
  }

  private runDirector(): void {
    while (this.nextSquad < ASSAULT.length && ASSAULT[this.nextSquad]!.t <= this.time) {
      const s = ASSAULT[this.nextSquad++]!;
      if (s.wave !== this.wave) {
        this.wave = s.wave;
        this.bus.emit('wave', { index: s.wave, name: WAVE_NAMES[s.wave]! });
      }
      this.drones.spawnSquad(s.type, s.n);
    }
  }

  private stepWeapon(dt: number, trigger: boolean): void {
    const r = this.weapon.step(dt, trigger);
    for (let i = 0; i < r.shots; i++) this.fireRound();
    if (r.warning) this.bus.emit('heatWarning', {});
    if (r.overheat) this.bus.emit('overheat', {});
    if (r.ready) this.bus.emit('weaponReady', {});
    this.dryTimer -= dt;
    if (trigger && this.weapon.overheated && !r.overheat && this.dryTimer <= 0) {
      this.dryTimer = 0.35;
      this.bus.emit('dryFire', {});
    }
  }

  private fireRound(): void {
    const barrel = this.weapon.barrel;
    this.weapon.barrel = 1 - barrel;
    this.score.shots++;

    const dir = this.aimDirection(new Vector3());
    const right = new Vector3(Math.cos(this.viewYaw), 0, Math.sin(this.viewYaw));
    const up = new Vector3().crossVectors(right, dir);
    const m = WEAPON.muzzles[barrel]!;
    const origin = new Vector3(EYE.x, EYE.y, EYE.z)
      .addScaledVector(right, m.x).addScaledVector(up, m.y).addScaledVector(dir, -m.z);

    // Barrels converge on the line of sight, with a tight random cone.
    const a = this.rng.range(0, Math.PI * 2), s = WEAPON.spread * Math.sqrt(this.rng.next());
    const aimPoint = new Vector3(EYE.x, EYE.y, EYE.z).addScaledVector(dir, 260);
    const shot = aimPoint.sub(origin).normalize()
      .addScaledVector(right, Math.cos(a) * s).addScaledVector(up, Math.sin(a) * s).normalize();

    this.projectiles.fireBullet(origin, shot);
    this.recoil.pitchVel += WEAPON.recoilKick * 26 * (0.8 + this.rng.next() * 0.4);
    this.recoil.yawVel += WEAPON.recoilSide * 26 * (this.rng.next() * 2 - 1);
    this.bus.emit('shot', { barrel, pos: origin, dir: shot });
  }

  private damageDrone(d: Drone, damage: number, weak: boolean): void {
    if (!d.alive) return;
    d.hp -= damage;
    this.drones.onDamaged(d);
    this.bus.emit('hit', { drone: d, weak });
    if (d.hp > 0) return;
    d.alive = false;
    let gained = 0;
    if (this.phase === 'running') {
      this.score.kills[d.type]++;
      gained = this.score.award(DRONES[d.type].score);
    }
    this.bus.emit('droneKilled', { drone: d, byPlayer: true, score: gained });
  }

  private damageBase(pos: Vector3, damage: number, source: BaseHitSource, hardpoint: number): void {
    const dealt = this.phase === 'running' ? damage : 0;
    this.integrity = Math.max(0, this.integrity - dealt);
    this.bus.emit('baseHit', { pos, damage: dealt, source, hardpoint });
    if (this.phase === 'running' && this.integrity <= 0) this.end('defeat');
  }

  private end(phase: 'victory' | 'defeat'): void {
    this.phase = phase;
    if (phase === 'victory') {
      const b = this.score.bonuses(this.integrity);
      this.score.score += b.integrity + b.accuracy;
      // The grid discharges: everything hostile in the air is burned out.
      for (const d of this.drones.drones) if (d.alive) {
        d.alive = false;
        this.bus.emit('droneKilled', { drone: d, byPlayer: false, score: 0 });
      }
      for (const m of this.projectiles.missiles.splice(0)) this.bus.emit('missileKilled', { pos: m.pos, byPlayer: false });
      this.projectiles.bolts.length = 0;
    }
    this.bus.emit('ended', { phase });
  }
}
