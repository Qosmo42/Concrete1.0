/**
 * CircuitLoft — Phase 2 Burnout VFX (Sparks & Rising Smoke Plumes) + FLIR Ironbow Manager
 *
 * Performance-tuned for integrated GPUs (Intel UHD 620):
 * - Single pooled THREE.Points draw call for ALL active sparks (0 draw calls when idle)
 * - Single pooled THREE.InstancedMesh draw call for ALL rising smoke puffs (0 draw calls when idle)
 * - Zero per-frame geometry/material allocation or GC churn
 * - Lossless WeakMap-backed FLIR Ironbow material tinting & instant restore
 */

import * as THREE from 'three';
import { flirIronbowRGB } from '../core/simulation';

const MAX_SPARKS = 96;
const MAX_SMOKE_PUFFS = 120;

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  hotHue: number;
}

interface SmokePuff {
  active: boolean;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  phase: number;
  darkness: number;
}

interface SmokeEmitter {
  componentId: string;
  origin: THREE.Vector3;
  elapsed: number;
  emitAccum: number;
  plumeDuration: number;
  wispDuration: number;
}

interface SavedStandardMatState {
  colorHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  map: THREE.Texture | null;
  roughness: number;
  metalness: number;
}

function createRadialSparkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 240, 1.0)');
  grad.addColorStop(0.32, 'rgba(255, 215, 110, 0.92)');
  grad.addColorStop(0.68, 'rgba(255, 120, 24, 0.35)');
  grad.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lossless FLIR Ironbow material override manager.
 * Captures original PBR material channels in a WeakMap on first override so toggling
 * FLIR off restores all textures (ESD grid, breadboard labels, resistor color bands) intact.
 */
export class FlirMaterialManager {
  private readonly saved = new WeakMap<THREE.MeshStandardMaterial, SavedStandardMatState>();
  private readonly overridden = new Set<THREE.MeshStandardMaterial>();
  private readonly scratchColor = new THREE.Color();

  /** Apply FLIR Ironbow thermal coloration to all eligible MeshStandardMaterials in a subtree */
  applyToSubtree(root: THREE.Object3D, tempC: number, emissiveBoost = 0.28): void {
    const [r, g, b] = flirIronbowRGB(tempC);
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const hotFactor = THREE.MathUtils.clamp((tempC - 25) / 145, 0, 1);

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      if (obj.userData.skipFlirOverride || obj.userData.skipEnvUpdate) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (m.userData?.skipFlirOverride) continue;
        this.applyToMaterial(m, rn, gn, bn, hotFactor, emissiveBoost);
      }
    });
  }

  /** Apply FLIR Ironbow coloration to a single MeshStandardMaterial */
  applyToMaterial(
    mat: THREE.MeshStandardMaterial,
    rNorm: number,
    gNorm: number,
    bNorm: number,
    hotFactor: number,
    emissiveBoost = 0.28
  ): void {
    if (!this.saved.has(mat)) {
      this.saved.set(mat, {
        colorHex: mat.color.getHex(),
        emissiveHex: mat.emissive.getHex(),
        emissiveIntensity: mat.emissiveIntensity,
        map: mat.map,
        roughness: mat.roughness,
        metalness: mat.metalness,
      });
    }
    this.overridden.add(mat);

    const needsRecompile = mat.map !== null;
    if (needsRecompile) {
      mat.map = null;
    }
    this.scratchColor.setRGB(rNorm, gNorm, bNorm, THREE.SRGBColorSpace);
    mat.color.copy(this.scratchColor);
    mat.emissive.copy(this.scratchColor);
    mat.emissiveIntensity = emissiveBoost + hotFactor * 1.15;
    mat.roughness = 0.72;
    mat.metalness = 0.05;
    if (needsRecompile) {
      mat.needsUpdate = true;
    }
  }

  /** Restore every previously FLIR-tinted material cleanly to its original PBR state */
  restoreAll(): void {
    for (const mat of this.overridden) {
      const orig = this.saved.get(mat);
      if (!orig) continue;
      const needsRecompile = mat.map !== orig.map;
      mat.color.setHex(orig.colorHex);
      mat.emissive.setHex(orig.emissiveHex);
      mat.emissiveIntensity = orig.emissiveIntensity;
      mat.map = orig.map;
      mat.roughness = orig.roughness;
      mat.metalness = orig.metalness;
      if (needsRecompile) {
        mat.needsUpdate = true;
      }
      this.saved.delete(mat);
    }
    this.overridden.clear();
  }

  isActive(): boolean {
    return this.overridden.size > 0;
  }
}

export class BurnoutEffects {
  readonly group = new THREE.Group();

  // Pooled spark system (1 draw call max)
  private readonly sparks: SparkParticle[] = [];
  private readonly sparkPositions = new Float32Array(MAX_SPARKS * 3);
  private readonly sparkColors = new Float32Array(MAX_SPARKS * 3);
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkTex: THREE.CanvasTexture;
  private readonly sparkMat: THREE.PointsMaterial;
  private readonly sparkPoints: THREE.Points;

  // Pooled smoke puff system (1 instanced draw call max)
  private readonly puffs: SmokePuff[] = [];
  private readonly emitters = new Map<string, SmokeEmitter>();
  private readonly smokeGeo: THREE.IcosahedronGeometry;
  private readonly smokeMat: THREE.MeshBasicMaterial;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly puffColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.group.name = 'BurnoutEffects';

    // 1. Initialize spark pool
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.5,
        hotHue: 0,
      });
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkColors, 3));
    this.sparkGeo.setDrawRange(0, 0);

    this.sparkTex = createRadialSparkTexture();
    this.sparkMat = new THREE.PointsMaterial({
      size: 0.0085,
      sizeAttenuation: true,
      map: this.sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.name = 'BurnoutSparks';
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.visible = false;
    this.sparkPoints.renderOrder = 22;
    this.group.add(this.sparkPoints);

    // 2. Initialize rising smoke puff instanced pool
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      this.puffs.push({
        active: false,
        ownerId: '',
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1.5,
        baseScale: 1,
        phase: 0,
        darkness: 0.35,
      });
    }
    this.smokeGeo = new THREE.IcosahedronGeometry(0.0036, 1);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, MAX_SMOKE_PUFFS);
    this.smokeMesh.name = 'BurnoutSmokePlume';
    this.smokeMesh.count = 0;
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.visible = false;
    this.smokeMesh.renderOrder = 20;
    this.smokeMesh.userData.skipFlirOverride = true;
    this.smokeMesh.userData.skipEnvUpdate = true;
    this.group.add(this.smokeMesh);

    scene.add(this.group);
  }

  /** Trigger a brief golden-white spark burst + rising ~8s smoke plume for a newly burned component */
  triggerBurnoutBurst(componentId: string, worldPos: THREE.Vector3): void {
    // Spawn 24 crisp golden-white sparks erupting upward and outward
    let spawned = 0;
    for (let i = 0; i < MAX_SPARKS && spawned < 24; i++) {
      const sp = this.sparks[i];
      if (sp.active) continue;

      const angle = Math.random() * Math.PI * 2;
      const speed = 0.08 + Math.random() * 0.24;
      sp.active = true;
      sp.x = worldPos.x + (Math.random() - 0.5) * 0.003;
      sp.y = worldPos.y + 0.002 + Math.random() * 0.003;
      sp.z = worldPos.z + (Math.random() - 0.5) * 0.003;
      sp.vx = Math.cos(angle) * speed;
      sp.vy = 0.14 + Math.random() * 0.26;
      sp.vz = Math.sin(angle) * speed;
      sp.age = 0;
      sp.life = 0.34 + Math.random() * 0.34;
      sp.hotHue = Math.random();
      spawned++;
    }

    // Immediate initial dark-gray puff burst right at the burnout instant
    for (let k = 0; k < 4; k++) {
      this.spawnSmokePuff(componentId, worldPos, 0.24 + k * 0.05, 1.0 + k * 0.16);
    }

    // Register ~8 s billowing smoke plume + ~10 s subtle residual wisp
    this.emitters.set(componentId, {
      componentId,
      origin: worldPos.clone(),
      elapsed: 0,
      emitAccum: 0,
      plumeDuration: 8.0,
      wispDuration: 18.0,
    });
  }

  /** Stop & clear smoke for a specific component (called on repair or delete) */
  clearComponentEffect(componentId: string): void {
    this.emitters.delete(componentId);
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      if (this.puffs[i].active && this.puffs[i].ownerId === componentId) {
        this.puffs[i].active = false;
      }
    }
  }

  /** Clear all active emitters, sparks & smoke (called on Repair All / New Project / Auto-Build Lab) */
  clearAllEffects(): void {
    this.emitters.clear();
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks[i].active = false;
    }
    this.sparkGeo.setDrawRange(0, 0);
    this.sparkPoints.visible = false;
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      this.puffs[i].active = false;
    }
    this.smokeMesh.count = 0;
    this.smokeMesh.visible = false;
  }

  private spawnSmokePuff(
    ownerId: string,
    origin: THREE.Vector3,
    darkness: number,
    scaleMult: number
  ): void {
    // Reuse first free slot, or recycle the oldest puff if pool is saturated
    let targetIdx = -1;
    let oldestAge = -1;
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      if (!this.puffs[i].active) {
        targetIdx = i;
        break;
      }
      if (this.puffs[i].age > oldestAge) {
        oldestAge = this.puffs[i].age;
        targetIdx = i;
      }
    }
    if (targetIdx < 0) return;

    const p = this.puffs[targetIdx];
    p.active = true;
    p.ownerId = ownerId;
    p.x = origin.x + (Math.random() - 0.5) * 0.0028;
    p.y = origin.y + 0.002 + Math.random() * 0.002;
    p.z = origin.z + (Math.random() - 0.5) * 0.0028;
    p.vx = (Math.random() - 0.5) * 0.006;
    p.vy = 0.022 + Math.random() * 0.016;
    p.vz = (Math.random() - 0.5) * 0.006;
    p.age = 0;
    p.life = 1.6 + Math.random() * 0.9;
    p.baseScale = (0.75 + Math.random() * 0.45) * scaleMult;
    p.phase = Math.random() * Math.PI * 2;
    p.darkness = darkness;
  }

  /** Advance spark & smoke simulation in 60fps loop (zero allocations!) */
  update(dt: number): void {
    // 1. Advance active smoke emitters
    for (const [cid, em] of this.emitters.entries()) {
      em.elapsed += dt;
      if (em.elapsed >= em.wispDuration) {
        this.emitters.delete(cid);
        continue;
      }

      const inMainPlume = em.elapsed < em.plumeDuration;
      const interval = inMainPlume
        ? THREE.MathUtils.lerp(0.11, 0.24, em.elapsed / em.plumeDuration)
        : 0.95;

      em.emitAccum += dt;
      if (em.emitAccum >= interval) {
        em.emitAccum = 0;
        const darkness = inMainPlume
          ? THREE.MathUtils.lerp(0.24, 0.46, em.elapsed / em.plumeDuration)
          : 0.58;
        const scaleMult = inMainPlume
          ? THREE.MathUtils.lerp(1.05, 0.72, em.elapsed / em.plumeDuration)
          : 0.48;
        this.spawnSmokePuff(em.componentId, em.origin, darkness, scaleMult);
      }
    }

    // 2. Update sparks
    let activeSparks = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparks[i];
      if (!sp.active) continue;

      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.active = false;
        continue;
      }

      sp.vy -= 1.65 * dt; // Gravity
      const drag = Math.max(0, 1 - dt * 2.4);
      sp.vx *= drag;
      sp.vz *= drag;
      sp.x += sp.vx * dt;
      sp.y = Math.max(0.0096, sp.y + sp.vy * dt);
      sp.z += sp.vz * dt;

      const t = sp.age / sp.life;
      const fade = 1 - t * t;
      const base = activeSparks * 3;
      this.sparkPositions[base] = sp.x;
      this.sparkPositions[base + 1] = sp.y;
      this.sparkPositions[base + 2] = sp.z;

      // White-hot core -> golden yellow -> ember orange
      this.sparkColors[base] = fade;
      this.sparkColors[base + 1] = fade * THREE.MathUtils.lerp(0.95, 0.32, t);
      this.sparkColors[base + 2] = fade * THREE.MathUtils.lerp(0.65, 0.04, Math.min(1, t * 1.8));
      activeSparks++;
    }

    this.sparkPoints.visible = activeSparks > 0;
    if (activeSparks > 0) {
      this.sparkGeo.setDrawRange(0, activeSparks);
      (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Update smoke puffs (packed into single InstancedMesh draw call)
    let activePuffs = 0;
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      const p = this.puffs[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }

      const t = p.age / p.life;
      const curl = Math.sin(p.age * 3.4 + p.phase) * 0.004;
      p.x += (p.vx + curl) * dt;
      p.y += p.vy * (1 - t * 0.35) * dt;
      p.z += (p.vz + Math.cos(p.age * 2.9 + p.phase) * 0.003) * dt;

      // Smooth billow growth then gentle shrink-fade to 0
      const grow = Math.min(1, t * 4.5);
      const shrink = t > 0.58 ? 1 - (t - 0.58) / 0.42 : 1;
      const scale = p.baseScale * (0.55 + t * 1.75) * grow * Math.max(0.001, shrink);

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.phase + p.age * 0.8, p.phase * 0.5 + p.age * 0.6, 0);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(activePuffs, this.dummy.matrix);

      // Shade from warm soot gray near origin to cooler soft wisp aloft
      const shade = THREE.MathUtils.lerp(p.darkness, 0.68, t);
      this.puffColor.setRGB(shade, shade, shade * 1.03);
      this.smokeMesh.setColorAt(activePuffs, this.puffColor);
      activePuffs++;
    }

    this.smokeMesh.count = activePuffs;
    this.smokeMesh.visible = activePuffs > 0;
    if (activePuffs > 0) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) {
        this.smokeMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  /** Returns true whenever any sparks, smoke puffs, or active emitters require animation rendering */
  hasActiveEffects(): boolean {
    return this.emitters.size > 0 || this.sparkPoints.visible || this.smokeMesh.visible;
  }

  dispose(): void {
    this.emitters.clear();
    this.sparkGeo.dispose();
    this.sparkTex.dispose();
    this.sparkMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
