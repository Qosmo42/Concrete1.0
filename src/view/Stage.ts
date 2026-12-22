import { DirectionalLight, PerspectiveCamera, PointLight, Scene, Fog, Vector3, WebGLRenderer, type IUniform } from 'three';
import { damp, lerp, smoothstep } from '../core/math';
import { Beams } from '../fx/Beams';
import { Debris } from '../fx/Debris';
import { Effects } from '../fx/Effects';
import { MuzzleFlash } from '../fx/MuzzleFlash';
import { Particles } from '../fx/Particles';
import { SUN_COLOR, SUN_DIR, SUN_INTENSITY } from '../gfx/lighting';
import { createHullMaterial } from '../gfx/materials';
import { createDetailTexture, createParticleAtlas, createWaterNormals } from '../gfx/textures';
import { Pipeline } from '../render/Pipeline';
import { EYE } from '../sim/balance';
import type { GameSim } from '../sim/GameSim';
import { Base } from '../world/Base';
import { City } from '../world/City';
import type { CityLayout } from '../world/cityLayout';
import { Sky } from '../world/Sky';
import { createDebrisGeometries } from './DroneModels';
import { DroneView } from './DroneView';
import { WeaponModel } from './WeaponModel';

const FOV = 60, ZOOM_FOV = 38;
const TITLE_POS = new Vector3(8.5, 77.5, 1.5);
const tmp = new Vector3();

/** Owns scenes, cameras and every visual system, and turns sim state into a frame. */
export class Stage {
  readonly world = new Scene();
  readonly weaponScene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1.6, 0.8, 16000);
  readonly weaponCam = new PerspectiveCamera(FOV, 1.6, 0.05, 30);
  readonly pipeline: Pipeline;
  readonly effects: Effects;
  readonly drones: DroneView;
  readonly stats: Record<string, unknown>;
  zoom = 0;
  shakeEnabled = true;

  private city: City;
  private base: Base;
  private weapon: WeaponModel;
  private flash: MuzzleFlash;
  private weaponLight = new PointLight(0xffa55a, 0, 8, 1.5);
  private sun = new DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  private weaponKey: DirectionalLight;
  private heat: IUniform<number> = { value: 0 };
  private glow: IUniform<number> = { value: 1 };
  private pixelScale: IUniform<number> = { value: 800 };
  private time = 0;
  private frame = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private victoryFlash = 0;
  private damagePulse = 0;

  constructor(readonly renderer: WebGLRenderer, layout: CityLayout) {
    const sky = new Sky(renderer);
    const detail = createDetailTexture(), water = createWaterNormals();
    this.pipeline = new Pipeline(renderer);

    this.city = new City(renderer, layout, water, this.pixelScale);
    this.base = new Base(detail, this.glow);
    const droneMat = createHullMaterial({ detail, scale: 0.35, normalStrength: 0.2, instanced: true });
    this.drones = new DroneView(droneMat);
    const particles = new Particles(createParticleAtlas()), beams = new Beams();
    const debris = new Debris(createDebrisGeometries(), droneMat, layout.heightAt);
    this.effects = new Effects(particles, beams, debris, this.drones, layout.heightAt);

    this.world.environment = sky.environment;
    this.world.environmentIntensity = 1.35;
    this.world.fog = new Fog(0x000000); // values unused: enables the patched atmosphere chunks
    this.sun.position.copy(SUN_DIR).multiplyScalar(120).add(new Vector3(0, 66, -18));
    this.sun.target.position.set(0, 66, -18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -58, right: 58, top: 26, bottom: -20, near: 10, far: 240 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.08;
    this.sun.shadow.autoUpdate = false;
    this.world.add(sky.mesh, this.city.group, this.base.group, this.drones.group, debris.group, particles.mesh, beams.mesh, this.sun, this.sun.target, ...this.effects.lights);

    this.weapon = new WeaponModel(detail, this.heat, this.glow);
    this.flash = new MuzzleFlash([0, 1].map((i) => this.weapon.muzzle(i, new Vector3())));
    this.weapon.root.add(this.flash.group);
    const key = new DirectionalLight(SUN_COLOR, SUN_INTENSITY * 1.1);
    key.position.copy(SUN_DIR).multiplyScalar(6).add(tmp.set(EYE.x, EYE.y, EYE.z));
    key.target.position.set(EYE.x, EYE.y - 0.3, EYE.z);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -2.8, right: 2.8, top: 1.5, bottom: -1.2, near: 1, far: 12 });
    key.shadow.bias = -0.0015;
    key.shadow.normalBias = 0.006;
    this.weaponScene.environment = sky.environment;
    this.weaponScene.environmentIntensity = 1.5;
    this.weaponScene.add(this.weapon.root, key, key.target, this.weaponLight);
    key.shadow.autoUpdate = false;
    this.weaponKey = key;
    this.pipeline.shareMultisamplePass(this.world, sky.mesh);

    this.stats = { cityTriangles: this.city.triangles, baseTriangles: this.base.triangles, weaponTriangles: this.weapon.triangles, droneTriangles: this.drones.triangles };
  }

  bind(bus: import('../core/EventBus').EventBus<import('../sim/types').SimEvents>): void {
    this.effects.bind(bus);
    bus.on('shot', ({ barrel }) => {
      this.weapon.fire(barrel);
      this.flash.fire(barrel);
      this.weaponLight.position.copy(this.weapon.muzzle(barrel, tmp)).setZ(-2.15).setY(-0.1).applyQuaternion(this.weapon.root.quaternion).add(this.weapon.root.position);
      this.weaponLight.intensity = 11;
    });
    bus.on('baseHit', ({ damage }) => { if (damage > 0) this.damagePulse = Math.min(1, this.damagePulse + damage * 0.14 + 0.08); });
    bus.on('ended', ({ phase }) => { if (phase === 'victory') this.victoryFlash = 1; });
  }

  /** Builds every shader variant up front so nothing hitches mid-mission. */
  async warmUp(): Promise<void> {
    // Programs are keyed by output encoding, so compile against the HDR target they will draw to.
    this.pipeline.bindSceneTarget();
    await this.renderer.compileAsync(this.world, this.camera);
    await this.renderer.compileAsync(this.weaponScene, this.weaponCam);
    // One full frame with every (still empty) instance pool visible uploads all buffers and textures.
    // Sample count is baked into native pipelines, so warm the fallback the governor may pick too.
    const { width, height } = this.pipeline;
    for (const samples of [2, 4]) {
      this.pipeline.resize(width, height, 1, samples);
      this.sun.shadow.needsUpdate = this.weaponKey.shadow.needsUpdate = true;
      this.pipeline.render(this.world, this.camera, this.weaponScene, this.weaponCam, 0);
    }
  }

  resize(w: number, h: number, scale: number, samples?: number): void {
    this.camera.aspect = this.weaponCam.aspect = w / h;
    this.pipeline.resize(w, h, scale, samples);
  }
  reset(): void {
    this.effects.clear();
    this.city.power = 1.1;
    this.victoryFlash = this.damagePulse = 0;
    this.heat.value = 0;
    this.zoom = 0;
  }

  /**
   * @param dt simulation-scaled seconds
   * @param intro 0 = title camera, 1 = at the gun
   */
  render(dt: number, sim: GameSim | null, o: { intro: number; firing: boolean; zoom: boolean; menu: number }): void {
    this.time += dt;
    this.frame++;
    this.zoom = damp(this.zoom, o.zoom ? 1 : 0, 11, dt);
    this.effects.update(dt, sim);
    this.drones.update(sim?.drones.drones ?? [], sim?.projectiles.missiles ?? [], this.time);
    this.city.update(this.time);
    this.base.update(dt);

    this.updateGrid(dt, sim);
    this.updateCamera(dt, sim, o.intro);

    const seated = o.intro > 0.02 && sim !== null;
    if (seated) this.updateWeapon(dt, sim, o);

    const fov = lerp(FOV, ZOOM_FOV, this.zoom);
    this.camera.fov = this.weaponCam.fov = fov;
    this.camera.updateProjectionMatrix();
    this.weaponCam.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.weaponCam.position.copy(this.camera.position);
    this.weaponCam.quaternion.copy(this.camera.quaternion);
    this.pixelScale.value = this.pipeline.height / (2 * Math.tan((fov * Math.PI) / 360));
    this.weaponKey.shadow.needsUpdate = seated;
    if (this.frame % 4 === 1) this.sun.shadow.needsUpdate = true; // only the radar moves

    const p = this.pipeline.params;
    this.damagePulse = damp(this.damagePulse, 0, 2.6, dt);
    this.victoryFlash = damp(this.victoryFlash, 0, 1.6, dt);
    const low = sim ? smoothstep(35, 0, sim.integrity) : 0;
    p.damage = Math.min(1, this.damagePulse * 0.85 + low * (0.3 + 0.08 * Math.sin(this.time * 5)));
    p.aberration = Math.min(1, this.damagePulse * 0.8);
    p.flash = this.victoryFlash * this.victoryFlash * 1.6;
    p.heat = seated ? this.heat.value : 0;
    p.menu = o.menu;
    p.blackout = sim?.phase === 'defeat' ? smoothstep(0.2, 3, sim.endedFor) : 0;
    this.pipeline.render(this.world, this.camera, seated ? this.weaponScene : null, this.weaponCam, this.time);
  }

  /** The station feeds the city: damage browns out districts, defeat takes everything. */
  private updateGrid(dt: number, sim: GameSim | null): void {
    let target = 1.1;
    if (sim) target = sim.phase === 'defeat' ? -0.1 : sim.phase === 'victory' ? 1.1 : 0.38 + (sim.integrity / 100) * 0.72;
    const rate = sim?.phase === 'defeat' ? 0.42 : 0.3;
    const cur = this.city.power;
    this.city.power = cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), rate * dt);
    const flicker = sim && sim.integrity < 40 && Math.sin(this.time * 31) * Math.sin(this.time * 7.3) > 0.55 ? 0.35 : 1;
    this.glow.value = sim?.phase === 'defeat' ? Math.max(0.04, 1 - sim.endedFor * 1.2) : flicker;
  }

  private updateCamera(dt: number, sim: GameSim | null, intro: number): void {
    const cam = this.camera, k = smoothstep(0, 1, intro);
    const drift = Math.sin(this.time * 0.07) * 0.1;
    const yaw = lerp(-0.3 + drift, sim?.viewYaw ?? 0, k), pitch = lerp(0.015 + Math.sin(this.time * 0.11) * 0.012, sim?.viewPitch ?? 0, k);
    cam.position.set(lerp(TITLE_POS.x, EYE.x, k), lerp(TITLE_POS.y, EYE.y, k), lerp(TITLE_POS.z, EYE.z, k));
    cam.rotation.set(pitch, -yaw, 0, 'YXZ');
    if (!this.shakeEnabled || dt === 0) return;
    const s = this.effects.trauma ** 2, t = this.time * 31;
    if (s > 1e-4) {
      const n = (a: number): number => Math.sin(t * a + a * 9) * 0.6 + Math.sin(t * a * 1.71 + a) * 0.4;
      cam.rotation.x += n(1.1) * s * 0.02;
      cam.rotation.y += n(0.93) * s * 0.02;
      cam.rotation.z += n(1.27) * s * 0.03;
    }
  }

  private updateWeapon(dt: number, sim: GameSim, o: { intro: number; firing: boolean }): void {
    const w = this.weapon, inv = dt > 0 ? 1 / dt : 0;
    w.root.position.copy(this.camera.position);
    w.root.rotation.set(sim.viewPitch, -sim.viewYaw, 0, 'YXZ');
    w.root.translateY(-(1 - smoothstep(0.35, 1, o.intro)) * 0.9);
    const active = o.firing && !sim.weapon.overheated && sim.phase === 'running';
    w.update(dt, (sim.aim.yaw - this.lastYaw) * inv, (sim.aim.pitch - this.lastPitch) * inv, active, this.time, this.zoom);
    if (dt > 0) { this.lastYaw = sim.aim.yaw; this.lastPitch = sim.aim.pitch; }
    this.flash.update(dt);
    this.weaponLight.intensity *= Math.exp(-dt * 34);
    if (this.weaponLight.intensity < 0.05) this.weaponLight.intensity = 0; // exactly zero skips its shading
    this.heat.value = damp(this.heat.value, sim.weapon.overheated ? 1 : sim.weapon.heat, sim.weapon.heat > this.heat.value ? 8 : 1.6, dt);
  }
}
