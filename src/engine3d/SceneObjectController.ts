/**
 * CircuitLoft — Phase 14 First-Class Interactive 3D Scene Object Controller
 *
 * Manages editable physical 3D scene objects on the workbench ESD mat (`store.sceneObjects`):
 * - 5 shapes: 'cube', 'cuboid', 'sphere', 'cylinder', 'wall'
 * - Shared unit geometries (zero geometry reallocations on live dimension sliders!)
 * - Soft contact shadow + cyan/amber hover, selection & drag outline rings on y = 0
 * - Translucent ESD-mat placement ghost when placing any `obj-*` catalog item
 * - Direct 3D click-to-select & smooth ESD-mat slide-dragging triggering live HC-SR04 raycast
 * - Subtle static ultrasonic beam sightline & floating distance pill ONLY when a powered HC-SR04
 *   actually hits a placed scene object (zero continuous animation -> preserves 60 FPS!)
 */

import * as THREE from 'three';
import type { LiveSimulationResult } from '../core/contracts';
import { SCENE_OBJECT_SPECS, isSceneObjectCatalogId } from '../core/phase14Catalog';
import {
  raycastUltrasonicToSceneObjects,
  resolveHcsr04WorldPose,
} from '../core/simulation/sceneRaycast';
import { computeCandleWindState } from '../core/thermalCoolingPhysics';
import type {
  BenchModule,
  PlacedComponent,
  PlacedSceneObject,
  SceneObjectCatalogId,
  SceneObjectShape,
} from '../core/types';
import {
  checkWorkbenchEntityCollision,
  computeSceneObjectWorldBox,
  type WorkbenchCollisionResult,
} from '../core/workbenchCollision';
import { useStudioStore } from '../store/useStudioStore';
import { createContactShadowPlane } from './AssetLoader';
import type { AudioFoley } from './AudioFoley';
import {
  createCandleLightRig,
  createCursorFlashlightRig,
  disposeSceneLightRig,
  updateSceneLightRig,
  type SceneLightRig,
} from './sceneLightVisuals';
import type { Aabb3 } from './wireCollisionSolver';
import { BENCH_MAT_CENTER_Z, BENCH_MAT_DEPTH, BENCH_MAT_WIDTH } from './WorkbenchEnvironment';

interface ManagedSceneObject {
  id: string;
  shape: SceneObjectShape;
  label: string;
  root: THREE.Group;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  lightRig: SceneLightRig | null;
  contactShadow: THREE.Mesh;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  worldBox: THREE.Box3;
  lastGeoSig: string;
  lightEnabled: boolean;
}

interface UltrasonicBeamVisual {
  group: THREE.Group;
  lineMesh: THREE.Mesh;
  lineMat: THREE.MeshBasicMaterial;
  dotMesh: THREE.Mesh;
  dotMat: THREE.MeshBasicMaterial;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
  badgeSprite: THREE.Sprite;
  lastSig: string;
  lastBadgeText: string;
}

function paintDistanceBadge(canvas: HTMLCanvasElement, cm: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const label = `${cm.toFixed(1)} cm`;
  const isClose = cm < 25;
  const borderHex = isClose ? '#f87171' : '#38bdf8';
  const textHex = isClose ? '#fecaca' : '#e0f2fe';

  const pad = 8;
  const r = 16;
  ctx.fillStyle = isClose ? 'rgba(69, 10, 10, 0.94)' : 'rgba(9, 15, 28, 0.92)';
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 4;

  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.lineTo(W - pad - r, pad);
  ctx.quadraticCurveTo(W - pad, pad, W - pad, pad + r);
  ctx.lineTo(W - pad, H - pad - r);
  ctx.quadraticCurveTo(W - pad, H - pad, W - pad - r, H - pad);
  ctx.lineTo(pad + r, H - pad);
  ctx.quadraticCurveTo(pad, H - pad, pad, H - pad - r);
  ctx.lineTo(pad, pad + r);
  ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textHex;
  ctx.font = '700 32px Consolas, "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W * 0.5, H * 0.5 + 1);
}

export class SceneObjectController {
  readonly group = new THREE.Group();
  private readonly objectsGroup = new THREE.Group();
  private readonly beamsGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  // Shared unit primitives (0 allocations when user resizes objects live!)
  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitSphereGeo = new THREE.SphereGeometry(0.5, 32, 22);
  private readonly unitCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
  private readonly unitRingGeo: THREE.RingGeometry;
  private readonly unitBeamGeo: THREE.PlaneGeometry;
  private readonly unitDotGeo = new THREE.SphereGeometry(0.0022, 14, 10);

  private readonly managed = new Map<string, ManagedSceneObject>();
  private readonly beams = new Map<string, UltrasonicBeamVisual>();

  private readonly ghostMesh: THREE.Mesh;
  private readonly ghostMat: THREE.MeshStandardMaterial;
  private readonly ghostRing: THREE.Mesh;
  private lastGhostPose: {
    catalogId: SceneObjectCatalogId;
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null = null;

  private envIntensity = 0.92;
  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private activeDrag: {
    id: string;
    startX: number;
    startZ: number;
    offsetX: number;
    offsetZ: number;
    lastValidX: number;
    lastValidZ: number;
    lastSentX: number;
    lastSentZ: number;
    blocked: boolean;
    lastCollision: WorkbenchCollisionResult | null;
  } | null = null;
  private visualDirty = false;
  private disposed = false;
  private flickerTimeS = 0;
  private flickerRenderAccumS = 0;

  private readonly scratchBox = new THREE.Box3();
  private readonly scratchPt = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    private readonly audio: AudioFoley
  ) {
    this.group.name = 'SceneObjectsRoot';
    this.objectsGroup.name = 'PlacedSceneObjects';
    this.beamsGroup.name = 'UltrasonicBeamIndicators';
    this.ghostGroup.name = 'SceneObjectGhost';
    this.ghostGroup.visible = false;
    this.group.add(this.objectsGroup, this.beamsGroup, this.ghostGroup);

    this.unitRingGeo = new THREE.RingGeometry(0.86, 1.04, 36);
    this.unitRingGeo.rotateX(-Math.PI / 2);

    this.unitBeamGeo = new THREE.PlaneGeometry(0.0008, 1.0);
    this.unitBeamGeo.rotateX(-Math.PI / 2);

    this.ghostMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.32,
      roughness: 0.35,
      metalness: 0.1,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.ghostMat.userData.skipFlirOverride = true;
    this.ghostMesh = new THREE.Mesh(this.unitBoxGeo, this.ghostMat);
    this.ghostMesh.renderOrder = 18;
    this.ghostMesh.userData.skipFlirOverride = true;

    const ghostRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ghostRingMat.userData.skipFlirOverride = true;
    this.ghostRing = new THREE.Mesh(this.unitRingGeo, ghostRingMat);
    this.ghostRing.position.y = 0.00065;
    this.ghostRing.renderOrder = 16;
    this.ghostGroup.add(this.ghostMesh, this.ghostRing);

    scene.add(this.group);
  }

  private getGeometryForShape(shape: SceneObjectShape): THREE.BufferGeometry {
    if (shape === 'sphere') return this.unitSphereGeo;
    if (shape === 'cylinder' || shape === 'light-candle' || shape === 'light-cursor') {
      return this.unitCylGeo;
    }
    return this.unitBoxGeo;
  }

  private getMaterialPropsForShape(shape: SceneObjectShape): { roughness: number; metalness: number } {
    if (shape === 'cylinder') return { roughness: 0.28, metalness: 0.42 };
    if (shape === 'sphere') return { roughness: 0.3, metalness: 0.08 };
    if (shape === 'wall') return { roughness: 0.32, metalness: 0.24 };
    if (shape === 'light-cursor') return { roughness: 0.34, metalness: 0.72 };
    if (shape === 'light-candle') return { roughness: 0.56, metalness: 0.04 };
    return { roughness: 0.44, metalness: 0.06 };
  }

  setEnvIntensity(intensity: number): void {
    this.envIntensity = intensity;
    for (const entry of this.managed.values()) {
      entry.mat.envMapIntensity = intensity;
      if (entry.lightRig) {
        if (entry.lightRig.kind === 'light-candle') {
          entry.lightRig.waxMat.envMapIntensity = intensity * 0.7;
        } else {
          entry.lightRig.bodyMat.envMapIntensity = intensity;
        }
      }
    }
  }

  /** Synchronize placed 3D scene objects cleanly without recreating existing meshes */
  syncFromStore(
    sceneObjects: PlacedSceneObject[],
    selectedId: string | null,
    playSound = true
  ): boolean {
    if (this.disposed) return false;
    this.selectedId = selectedId;

    const incomingIds = new Set(sceneObjects.map((o) => o.id));
    let shadowChanged = false;
    let removedAny = false;
    let addedAny = false;

    for (const [id, entry] of this.managed.entries()) {
      if (!incomingIds.has(id)) {
        if (this.activeDrag?.id === id) this.activeDrag = null;
        if (this.hoveredId === id) this.hoveredId = null;
        this.disposeEntry(entry);
        this.managed.delete(id);
        shadowChanged = true;
        removedAny = true;
      }
    }

    for (const obj of sceneObjects) {
      let entry = this.managed.get(obj.id);
      if (!entry) {
        entry = this.createEntry(obj);
        this.managed.set(obj.id, entry);
        this.objectsGroup.add(entry.root);
        shadowChanged = true;
        addedAny = true;
      }

      if (this.applyObjectProps(entry, obj)) {
        shadowChanged = true;
      }
      this.refreshEntryRing(entry);
    }

    if (playSound && addedAny) {
      this.audio.playDovetailSnap();
    } else if (playSound && removedAny) {
      this.audio.playUnplug();
    }

    if (shadowChanged) {
      this.visualDirty = true;
    }
    return shadowChanged;
  }

  private createEntry(obj: PlacedSceneObject): ManagedSceneObject {
    const root = new THREE.Group();
    root.name = `SceneObject_${obj.shape}_${obj.id}`;
    root.userData = { entityKind: 'scene-object', entityId: obj.id };

    const props = this.getMaterialPropsForShape(obj.shape);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(obj.colorHex || '#38bdf8'),
      roughness: props.roughness,
      metalness: props.metalness,
      envMapIntensity: this.envIntensity,
    });

    const mesh = new THREE.Mesh(this.getGeometryForShape(obj.shape), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { entityKind: 'scene-object', entityId: obj.id };

    let lightRig: SceneLightRig | null = null;
    if (obj.shape === 'light-candle') {
      mesh.visible = false;
      lightRig = createCandleLightRig({
        entityId: obj.id,
        bodyColorHex: obj.colorHex || '#fef3c7',
        lightColorHex: obj.lightColorHex || '#ffb347',
        intensityLux: obj.lightIntensityLux ?? 350,
        enabled: obj.lightEnabled !== false,
        envIntensity: this.envIntensity,
        includePointLight: true,
        castShadow: true,
      });
      root.add(lightRig.group);
    } else if (obj.shape === 'light-cursor') {
      mesh.visible = false;
      lightRig = createCursorFlashlightRig({
        entityId: obj.id,
        bodyColorHex: obj.colorHex || '#334155',
        lightColorHex: obj.lightColorHex || '#e0f2fe',
        intensityLux: obj.lightIntensityLux ?? 900,
        enabled: obj.lightEnabled !== false,
        heightY: obj.y || 0.048,
        envIntensity: this.envIntensity,
        includePointLight: true,
        isPreview: false,
      });
      root.add(lightRig.group);
    }
    root.add(mesh);

    const contactShadow = createContactShadowPlane(1.0, 1.0, 0, 0, 0.58);
    contactShadow.position.y = 0.00024;
    contactShadow.visible = obj.shape !== 'light-cursor';
    contactShadow.userData.skipFlirOverride = true;
    root.add(contactShadow);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ringMat.userData.skipFlirOverride = true;
    const ring = new THREE.Mesh(this.unitRingGeo, ringMat);
    ring.position.y = 0.00062;
    ring.visible = false;
    ring.renderOrder = 15;
    ring.userData.skipFlirOverride = true;
    ring.userData.skipEnvUpdate = true;
    root.add(ring);

    return {
      id: obj.id,
      shape: obj.shape,
      label: obj.label,
      root,
      mesh,
      mat,
      lightRig,
      contactShadow,
      ring,
      ringMat,
      worldBox: new THREE.Box3(),
      lastGeoSig: '',
      lightEnabled: obj.lightEnabled !== false,
    };
  }

  private computeObjectGeoSig(obj: PlacedSceneObject, x = obj.x, z = obj.z): string {
    const [rawW, rawH, rawD] = obj.dimensionsM;
    const w = Math.max(0.004, rawW);
    const h = Math.max(0.004, rawH);
    const d = Math.max(0.004, rawD);
    const isLightEnabled = obj.lightEnabled !== false;
    const lightLux = obj.lightIntensityLux ?? (obj.shape === 'light-cursor' ? 900 : 350);
    const lightHex = obj.lightColorHex ?? (obj.shape === 'light-cursor' ? '#e0f2fe' : '#ffb347');
    return (
      `${obj.shape}|${x.toFixed(4)}|${obj.y.toFixed(4)}|${z.toFixed(4)}|` +
      `${obj.rotationY.toFixed(4)}|${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|` +
      `${obj.colorHex}|${isLightEnabled ? 1 : 0}|${Math.round(lightLux)}|${lightHex}|${obj.lightFollowCursor ? 1 : 0}`
    );
  }

  private applyObjectProps(entry: ManagedSceneObject, obj: PlacedSceneObject): boolean {
    const [rawW, rawH, rawD] = obj.dimensionsM;
    const w = Math.max(0.004, rawW);
    const h = Math.max(0.004, rawH);
    const d = Math.max(0.004, rawD);
    entry.label = obj.label;
    const isLightEnabled = obj.lightEnabled !== false;
    const lightLux = obj.lightIntensityLux ?? (obj.shape === 'light-cursor' ? 900 : 350);
    const lightHex = obj.lightColorHex ?? (obj.shape === 'light-cursor' ? '#e0f2fe' : '#ffb347');
    entry.lightEnabled = isLightEnabled;

    const sig = this.computeObjectGeoSig(obj);
    if (sig === entry.lastGeoSig) return false;
    entry.lastGeoSig = sig;

    if (entry.shape !== obj.shape) {
      entry.shape = obj.shape;
      entry.mesh.geometry = this.getGeometryForShape(obj.shape);
      const props = this.getMaterialPropsForShape(obj.shape);
      entry.mat.roughness = props.roughness;
      entry.mat.metalness = props.metalness;
    }

    entry.mat.color.set(obj.colorHex || '#38bdf8');
    entry.root.position.set(obj.x, obj.y, obj.z);
    entry.root.rotation.set(0, obj.rotationY, 0);

    if (entry.lightRig) {
      updateSceneLightRig(entry.lightRig, {
        bodyColorHex: obj.colorHex,
        lightColorHex: lightHex,
        intensityLux: lightLux,
        enabled: isLightEnabled,
        heightY: obj.y,
        envIntensity: this.envIntensity,
      });
      if (obj.shape === 'light-candle') {
        entry.contactShadow.visible = true;
        entry.contactShadow.scale.set(0.028, 1, 0.028);
        entry.ring.position.y = 0.00062;
        entry.ring.scale.set(0.017, 1, 0.017);
      } else {
        entry.contactShadow.visible = false;
        // Selection ring hovers cleanly around target spot on breadboard surface
        entry.ring.position.y = -(obj.y - 0.0108);
        entry.ring.scale.set(0.016, 1, 0.016);
      }
      entry.root.updateMatrixWorld(true);
      entry.worldBox.setFromObject(entry.lightRig.hitMesh).expandByScalar(0.004);
      // Cursor light is floating & non-shadow-casting -> never force heavy shadow-map re-bakes on mouse move!
      return obj.shape !== 'light-cursor';
    }

    if (obj.shape === 'sphere') {
      const diam = Math.max(w, h, d);
      entry.mesh.scale.set(diam, diam, diam);
      entry.mesh.position.set(0, diam * 0.5, 0);
      entry.contactShadow.scale.set(diam * 1.35, 1, diam * 1.35);
      entry.ring.scale.set(diam * 0.62, 1, diam * 0.62);
    } else if (obj.shape === 'cylinder') {
      const diam = Math.max(w, d);
      entry.mesh.scale.set(diam, h, diam);
      entry.mesh.position.set(0, h * 0.5, 0);
      entry.contactShadow.scale.set(diam * 1.35, 1, diam * 1.35);
      entry.ring.scale.set(diam * 0.64, 1, diam * 0.64);
    } else {
      entry.mesh.scale.set(w, h, d);
      entry.mesh.position.set(0, h * 0.5, 0);
      entry.contactShadow.scale.set(w * 1.35, 1, d * 1.35);
      entry.ring.scale.set(Math.max(w * 0.68, 0.014), 1, Math.max(d * 0.68, 0.014));
    }

    entry.root.updateMatrixWorld(true);
    entry.worldBox.setFromObject(entry.mesh).expandByScalar(0.003);
    return true;
  }

  private refreshEntryRing(entry: ManagedSceneObject): void {
    const isDragging = this.activeDrag?.id === entry.id;
    const isSelected = this.selectedId === entry.id;
    const isHovered = this.hoveredId === entry.id;
    const shouldShow = isDragging || isSelected || isHovered;
    if (entry.ring.visible !== shouldShow) {
      entry.ring.visible = shouldShow;
      this.visualDirty = true;
    }
    if (shouldShow) {
      const dragBlocked = isDragging && Boolean(this.activeDrag?.blocked);
      const targetHex = dragBlocked ? 0xff3b4e : isDragging ? 0xfbbf24 : isSelected ? 0x10b981 : 0x38bdf8;
      if (entry.ringMat.color.getHex() !== targetHex) {
        entry.ringMat.color.setHex(targetHex);
        this.visualDirty = true;
      }
      entry.ringMat.opacity = isDragging ? 0.96 : isSelected ? 0.92 : 0.72;
    }
  }

  setHoveredId(id: string | null): void {
    if (this.hoveredId === id) return;
    this.hoveredId = id;
    for (const entry of this.managed.values()) {
      this.refreshEntryRing(entry);
    }
  }

  setSelectedId(id: string | null): void {
    if (this.selectedId === id) return;
    this.selectedId = id;
    for (const entry of this.managed.values()) {
      this.refreshEntryRing(entry);
    }
  }

  /** Broadphase Box3-culled raycast against placed physical scene objects (optionally ignoring active cursor-following light) */
  raycastSceneObject(
    raycaster: THREE.Raycaster,
    ignoreActiveCursorLight = false
  ): { id: string; label: string } | null {
    if (this.managed.size === 0) return null;
    const storeObjs = ignoreActiveCursorLight ? useStudioStore.getState().sceneObjects : null;
    const candidates: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      if (ignoreActiveCursorLight && entry.shape === 'light-cursor' && storeObjs) {
        const rec = storeObjs.find((o) => o.id === entry.id);
        if (rec?.lightFollowCursor) continue;
      }
      if (raycaster.ray.intersectsBox(entry.worldBox)) {
        candidates.push(entry.lightRig ? entry.lightRig.hitMesh : entry.mesh);
      }
    }
    if (candidates.length === 0) return null;
    const hits = raycaster.intersectObjects(candidates, false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.entityId as string | undefined;
    if (!id) return null;
    const entry = this.managed.get(id);
    return entry ? { id, label: entry.label } : null;
  }

  /** Instant zero-allocation live 3D positioning for the cursor-following optical flashlight */
  setCursorLightPoseLive(id: string, x: number, z: number, y?: number): boolean {
    const entry = this.managed.get(id);
    if (!entry || entry.shape !== 'light-cursor' || !entry.lightRig || entry.lightRig.kind !== 'light-cursor') {
      return false;
    }
    const [cx, cz] = this.clampMatXZ(x, z);
    const nextY = y !== undefined ? THREE.MathUtils.clamp(y, 0.02, 0.16) : entry.root.position.y;
    entry.root.position.set(cx, nextY, cz);
    const beamH = Math.max(0.012, nextY - 0.0095);
    const beamR = Math.max(0.014, beamH * 0.54);
    entry.lightRig.coneMesh.scale.set(beamR, beamH, beamR);
    entry.lightRig.coneMesh.position.set(0, -beamH * 0.5, 0);
    entry.lightRig.spotMesh.scale.set(beamR * 1.25, 1, beamR * 1.25);
    entry.lightRig.spotMesh.position.set(0, -beamH + 0.0008, 0);
    entry.ring.position.y = -(nextY - 0.0108);
    entry.root.updateMatrixWorld(true);
    entry.worldBox.setFromObject(entry.lightRig.hitMesh).expandByScalar(0.004);
    this.visualDirty = true;
    return true;
  }

  /**
   * Advance natural candle flame flicker, aerodynamic fan wind-bending, proportional blowout
   * & rising post-blowout smoke trail (~30 Hz dirty cadence ONLY when a lit or smoking candle exists;
   * zero CPU/GPU wakeups when no lit/smoking candle is on the bench!).
   */
  update(dt: number): boolean {
    if (this.disposed || this.managed.size === 0) return false;
    let hasActiveCandleFx = false;
    for (const entry of this.managed.values()) {
      if (
        entry.lightRig &&
        entry.lightRig.kind === 'light-candle' &&
        (entry.lightEnabled || entry.lightRig.smokeAgeSec >= 0)
      ) {
        hasActiveCandleFx = true;
        break;
      }
    }
    if (!hasActiveCandleFx) return false;

    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.flickerTimeS += clampedDt;
    this.flickerRenderAccumS += clampedDt;
    if (this.flickerRenderAccumS < 0.033) return false;
    const stepDt = this.flickerRenderAccumS;
    this.flickerRenderAccumS = 0;

    const t = this.flickerTimeS;
    const storeState = useStudioStore.getState();
    const toExtinguishIds: string[] = [];

    for (const entry of this.managed.values()) {
      if (!entry.lightRig || entry.lightRig.kind !== 'light-candle') continue;
      const rig = entry.lightRig;
      const p = rig.flickerPhase;

      if (entry.lightEnabled) {
        const sobj = storeState.sceneObjects.find((o) => o.id === entry.id);
        const wind = sobj
          ? computeCandleWindState(
              sobj,
              storeState.components,
              storeState.simResult.motorStates,
              storeState.sceneObjects
            )
          : null;
        const wRatio = wind?.windRatio ?? 0;

        // Progressive turbulent wind flicker + natural multi-harmonic flame breath
        const turbFreq = 1.0 + Math.min(2.4, wRatio * 2.1);
        const turbAmp = 1.0 + Math.min(2.8, wRatio * 2.4);
        const flicker =
          1.0 +
          (0.065 * Math.sin(t * 9.3 * turbFreq + p) +
            0.042 * Math.sin(t * 17.7 * turbFreq + p * 1.7) +
            0.025 * Math.cos(t * 26.1 * turbFreq + p * 0.6)) *
            turbAmp;

        // Rotate world downwind vector into candle's local frame so flame always bends AWAY from the fan!
        const rotY = sobj?.rotationY ?? 0;
        const cosR = Math.cos(rotY);
        const sinR = Math.sin(rotY);
        const wDirX = wind?.windDirX ?? 0;
        const wDirZ = wind?.windDirZ ?? 0;
        const localWindX = wDirX * cosR - wDirZ * sinR;
        const localWindZ = wDirX * sinR + wDirZ * cosR;

        // Smooth downwind flame tilt (`rotation.x` pitches toward +Z, `-rotation.z` tilts toward +X)
        const bendRad = (wind?.flameBendRad ?? 0) * (0.9 + 0.14 * Math.sin(t * 21.0 + p));
        rig.flameGroup.rotation.x = localWindZ * bendRad;
        rig.flameGroup.rotation.z = -localWindX * bendRad;

        const swayX = 0.00038 * Math.sin(t * 5.8 + p * 1.3) + localWindX * Math.min(0.0042, wRatio * 0.0038);
        const swayZ = 0.00032 * Math.cos(t * 7.1 + p * 0.9) + localWindZ * Math.min(0.0042, wRatio * 0.0038);

        // Shrink & sputter flame dramatically as blowout progress climbs toward 1.0
        const sputterScale = Math.max(0.28, 1.0 - rig.blowoutProgress * 0.68);
        const windHeightScale = Math.max(0.45, 1.0 - Math.min(1, wRatio) * 0.34) * sputterScale;
        const windWidthScale = Math.max(0.55, 1.0 - Math.min(1, wRatio) * 0.22) * sputterScale;

        rig.flameGroup.position.set(swayX, 0.0384 - Math.min(0.0018, wRatio * 0.0014), swayZ);
        rig.innerFlame.scale.set(
          0.0017 * (0.97 + (flicker - 1) * 0.45) * windWidthScale,
          0.0044 * Math.max(0.4, flicker) * windHeightScale,
          0.0017 * windWidthScale
        );
        rig.outerFlame.scale.set(
          0.0033 * (0.98 + (flicker - 1) * 0.55) * windWidthScale,
          0.0074 * Math.max(0.4, flicker) * windHeightScale,
          0.0033 * windWidthScale
        );

        const lightFactor = (wind?.effectiveLightScale ?? 1.0) * sputterScale;
        rig.haloMat.opacity = Math.max(0.05, rig.baseHaloOpacity * lightFactor * (0.92 + (flicker - 1) * 0.5));
        if (rig.pointLight) {
          rig.pointLight.intensity = Math.max(
            0.02,
            rig.baseIntensity * lightFactor * (0.94 + (flicker - 1) * 0.9)
          );
        }

        // Accumulate proportional blowout energy when fan airflow crosses threshold (`windRatio >= 0.85`)
        if (wind && wind.willExtinguish) {
          rig.blowoutProgress += wind.extinguishRatePerSec * stepDt;
          if (rig.blowoutProgress >= 1.0) {
            rig.blowoutProgress = 0;
            rig.smokeAgeSec = 0.001;
            rig.smokeDriftX = localWindX;
            rig.smokeDriftZ = localWindZ;
            rig.flameGroup.visible = false;
            rig.flameGroup.rotation.set(0, 0, 0);
            if (rig.pointLight) rig.pointLight.intensity = 0;
            rig.waxMat.emissiveIntensity = 0;
            rig.smokeGroup.visible = true;
            entry.lightEnabled = false;
            toExtinguishIds.push(entry.id);
          }
        } else if (rig.blowoutProgress > 0) {
          rig.blowoutProgress = Math.max(0, rig.blowoutProgress - stepDt * 1.6);
        }
      }

      // Animate wispy rising post-blowout smoke puffs for 2.6 seconds after extinguishing
      if (rig.smokeAgeSec >= 0) {
        rig.smokeAgeSec += stepDt;
        const maxSmokeSec = 2.6;
        if (rig.smokeAgeSec >= maxSmokeSec) {
          rig.smokeAgeSec = -1;
          rig.smokeGroup.visible = false;
        } else {
          rig.smokeGroup.visible = true;
          const ageNorm = rig.smokeAgeSec / maxSmokeSec;
          rig.smokePuffs.forEach((puff, idx) => {
            const delay = idx * 0.14;
            const localT = Math.max(0, Math.min(1, (ageNorm - delay) / Math.max(0.15, 1 - delay)));
            if (localT <= 0.001 || localT >= 0.999) {
              puff.mat.opacity = 0;
              return;
            }
            const riseY = localT * 0.044;
            const drift = localT * 0.024;
            const curlX = Math.sin(t * 4.5 + puff.seed) * 0.0024 * localT + rig.smokeDriftX * drift;
            const curlZ = Math.cos(t * 3.9 + puff.seed) * 0.0024 * localT + rig.smokeDriftZ * drift;
            puff.sprite.position.set(curlX, riseY, curlZ);
            const sz = 0.0055 + localT * 0.018;
            puff.sprite.scale.set(sz, sz, 1);
            puff.mat.opacity = Math.sin(localT * Math.PI) * 0.42 * (1 - localT * 0.45);
          });
        }
      }
    }

    // Commit candle blowout cleanly to store so LDR optical physics immediately sees darkness!
    for (const id of toExtinguishIds) {
      storeState.updateSceneObject(id, { lightEnabled: false }, { skipHistory: true });
    }

    this.visualDirty = true;
    return true;
  }

  private clampMatXZ(x: number, z: number): [number, number] {
    const maxX = BENCH_MAT_WIDTH * 0.46;
    const minZ = BENCH_MAT_CENTER_Z - BENCH_MAT_DEPTH * 0.46;
    const maxZ = BENCH_MAT_CENTER_Z + BENCH_MAT_DEPTH * 0.46;
    return [THREE.MathUtils.clamp(x, -maxX, maxX), THREE.MathUtils.clamp(z, minZ, maxZ)];
  }

  /** Export rotated world AABBs of all placed 3D scene objects for WireRouter3D's obstacle solver */
  getObstacleAabbs(): Aabb3[] {
    const objs = useStudioStore.getState().sceneObjects;
    const out: Aabb3[] = [];
    for (const obj of objs) {
      // Hovering cursor flashlight floats above the breadboard and never blocks wires
      if (obj.shape === 'light-cursor') continue;
      const b = computeSceneObjectWorldBox(
        obj.x,
        obj.y,
        obj.z,
        obj.dimensionsM,
        obj.rotationY,
        obj.shape
      );
      out.push({
        id: obj.id,
        kind: 'scene-object',
        minX: b.minX,
        minY: b.minY,
        minZ: b.minZ,
        maxX: b.maxX,
        maxY: b.maxY,
        maxZ: b.maxZ,
      });
    }
    return out;
  }

  /** Begin smooth zero-jump ESD-mat slide drag on a placed Scene Object */
  beginDrag(id: string, groundWorldPt: THREE.Vector3): boolean {
    const entry = this.managed.get(id);
    if (!entry) return false;
    this.activeDrag = {
      id,
      startX: entry.root.position.x,
      startZ: entry.root.position.z,
      offsetX: groundWorldPt.x - entry.root.position.x,
      offsetZ: groundWorldPt.z - entry.root.position.z,
      lastValidX: entry.root.position.x,
      lastValidZ: entry.root.position.z,
      lastSentX: entry.root.position.x,
      lastSentZ: entry.root.position.z,
      blocked: false,
      lastCollision: null,
    };
    this.refreshEntryRing(entry);
    this.visualDirty = true;
    return true;
  }

  /** Slide dragged Scene Object across ESD mat with hard 3D collision checking (NEVER commits overlapping pose!) */
  moveDrag(groundWorldPt: THREE.Vector3): {
    moved: boolean;
    x: number;
    z: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    if (!this.activeDrag) return null;
    const entry = this.managed.get(this.activeDrag.id);
    if (!entry) return null;
    const state = useStudioStore.getState();
    const obj = state.sceneObjects.find((o) => o.id === this.activeDrag!.id);
    if (!obj) return null;

    const [nx, nz] = this.clampMatXZ(
      groundWorldPt.x - this.activeDrag.offsetX,
      groundWorldPt.z - this.activeDrag.offsetZ
    );

    const collision = checkWorkbenchEntityCollision(
      {
        kind: 'scene-object',
        x: nx,
        y: obj.y,
        z: nz,
        dimensionsM: obj.dimensionsM,
        shape: obj.shape,
        rotationY: obj.rotationY,
        excludeId: obj.id,
      },
      {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      }
    );
    const valid = !collision.blocked;
    this.activeDrag.blocked = !valid;
    this.activeDrag.lastCollision = collision;

    // Show visual cursor position even when blocked (with red ring + RED CollisionVisualizer3D boxes),
    // but ONLY commit non-overlapping poses to the store!
    entry.root.position.x = nx;
    entry.root.position.z = nz;
    entry.root.updateMatrixWorld(true);
    entry.worldBox
      .setFromObject(entry.lightRig ? entry.lightRig.hitMesh : entry.mesh)
      .expandByScalar(entry.lightRig ? 0.004 : 0.003);
    this.refreshEntryRing(entry);
    this.visualDirty = true;

    if (!valid) {
      return { moved: false, x: nx, z: nz, valid: false, collision };
    }

    this.activeDrag.lastValidX = nx;
    this.activeDrag.lastValidZ = nz;
    const dx = nx - this.activeDrag.lastSentX;
    const dz = nz - this.activeDrag.lastSentZ;
    if (dx * dx + dz * dz < 1e-7) {
      return { moved: false, x: nx, z: nz, valid: true, collision };
    }

    this.activeDrag.lastSentX = nx;
    this.activeDrag.lastSentZ = nz;
    // Mark current mesh signature so the synchronous store echo in syncFromStore skips redundant setFromObject!
    entry.lastGeoSig = this.computeObjectGeoSig(obj, nx, nz);
    // Update live coordinates without spamming Undo history on every pixel (commit 1 Undo entry in endDrag!)
    state.setSceneObjectPoseLive(this.activeDrag.id, nx, nz);
    return { moved: true, x: nx, z: nz, valid: true, collision };
  }

  endDrag(): { ended: boolean; snappedBack: boolean; moved: boolean } {
    if (!this.activeDrag) return { ended: false, snappedBack: false, moved: false };
    const { id, startX, startZ, blocked, lastValidX, lastValidZ } = this.activeDrag;
    this.activeDrag = null;
    const entry = this.managed.get(id);
    let snappedBack = false;
    if (entry) {
      if (blocked) {
        entry.root.position.x = lastValidX;
        entry.root.position.z = lastValidZ;
        entry.root.updateMatrixWorld(true);
        entry.worldBox
          .setFromObject(entry.lightRig ? entry.lightRig.hitMesh : entry.mesh)
          .expandByScalar(entry.lightRig ? 0.004 : 0.003);
        const curObj = useStudioStore.getState().sceneObjects.find((o) => o.id === id);
        if (curObj) {
          entry.lastGeoSig = this.computeObjectGeoSig(curObj, lastValidX, lastValidZ);
        }
        this.audio.playErrorBump();
        snappedBack = true;
      }
      this.refreshEntryRing(entry);
    }
    // Commit ONE single Undo snapshot from (startX, startZ) -> (lastValidX, lastValidZ) without bouncing the pose!
    const moved = Math.hypot(lastValidX - startX, lastValidZ - startZ) > 1e-4;
    if (moved) {
      const store = useStudioStore.getState();
      store.moveSceneObject(id, lastValidX, lastValidZ, undefined, undefined, {
        x: startX,
        z: startZ,
      });
    }
    this.visualDirty = true;
    return { ended: true, snappedBack, moved };
  }

  isDragging(): boolean {
    return this.activeDrag !== null;
  }

  /** Show translucent ESD-mat placement/move ghost for `obj-cube`..`obj-wall` / lights with hard 3D collision checking */
  updatePlacementGhost(
    catalogId: string,
    worldX: number,
    worldZ: number,
    rotationDeg: number,
    excludeId?: string,
    overrideDimensionsM?: [number, number, number],
    overrideY?: number
  ): {
    catalogId: SceneObjectCatalogId;
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    if (!isSceneObjectCatalogId(catalogId)) {
      this.hideGhost();
      return null;
    }
    const spec = SCENE_OBJECT_SPECS[catalogId];
    const [cx, cz] = this.clampMatXZ(worldX, worldZ);
    const rotY = (rotationDeg * Math.PI) / 180;
    const dims: [number, number, number] = overrideDimensionsM ?? spec.defaultDimensionsM;
    const [w, h, d] = dims;
    const baseY = overrideY !== undefined ? overrideY : (spec.defaultY ?? 0);

    const state = useStudioStore.getState();
    const collision = checkWorkbenchEntityCollision(
      {
        kind: 'scene-object',
        x: cx,
        y: baseY,
        z: cz,
        dimensionsM: dims,
        shape: spec.shape,
        rotationY: rotY,
        excludeId,
      },
      {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      }
    );
    const valid = !collision.blocked;

    this.ghostMesh.geometry = this.getGeometryForShape(spec.shape);
    if (spec.shape === 'sphere') {
      const diam = Math.max(w, h, d);
      this.ghostMesh.scale.set(diam, diam, diam);
      this.ghostMesh.position.set(0, diam * 0.5, 0);
      this.ghostRing.position.y = 0.00065;
      this.ghostRing.scale.set(diam * 0.64, 1, diam * 0.64);
    } else if (spec.shape === 'cylinder' || spec.shape === 'light-candle' || spec.shape === 'light-cursor') {
      const diam = Math.max(w, d);
      this.ghostMesh.scale.set(diam, h, diam);
      this.ghostMesh.position.set(0, h * 0.5, 0);
      this.ghostRing.position.y = spec.shape === 'light-cursor' ? -baseY + 0.0108 : 0.00065;
      this.ghostRing.scale.set(Math.max(diam * 0.72, 0.016), 1, Math.max(diam * 0.72, 0.016));
    } else {
      this.ghostMesh.scale.set(w, h, d);
      this.ghostMesh.position.set(0, h * 0.5, 0);
      this.ghostRing.position.y = 0.00065;
      this.ghostRing.scale.set(Math.max(w * 0.7, 0.016), 1, Math.max(d * 0.7, 0.016));
    }

    const validColor = spec.shape === 'light-candle' ? 0xffb347 : spec.shape === 'light-cursor' ? 0x7dd3fc : 0x38bdf8;
    const validEmissive = spec.shape === 'light-candle' ? 0xd97706 : 0x0284c7;
    this.ghostMat.color.setHex(valid ? validColor : 0xff3b4e);
    this.ghostMat.emissive.setHex(valid ? validEmissive : 0xe11d48);
    this.ghostMat.opacity = valid ? 0.56 : 0.68;
    const ringMat = this.ghostRing.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(valid ? (spec.isLightSource ? validColor : 0x22d3ee) : 0xff3b4e);

    this.ghostGroup.position.set(cx, baseY, cz);
    this.ghostGroup.rotation.set(0, rotY, 0);
    this.ghostGroup.visible = true;
    this.lastGhostPose = { catalogId, x: cx, z: cz, rotationY: rotY, valid, collision };
    this.visualDirty = true;
    return this.lastGhostPose;
  }

  getLastGhostPose(): {
    catalogId: SceneObjectCatalogId;
    x: number;
    z: number;
    rotationY: number;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    return this.lastGhostPose;
  }

  hideGhost(): void {
    if (this.ghostGroup.visible) {
      this.ghostGroup.visible = false;
      this.visualDirty = true;
    }
    this.lastGhostPose = null;
  }

  /**
   * Draw subtle static ultrasonic sightline & floating distance pill ONLY when a powered HC-SR04
   * physically hits a PlacedSceneObject (0 continuous animations -> preserves 60 FPS!).
   */
  syncUltrasonicBeams(
    components: PlacedComponent[],
    modules: BenchModule[],
    sceneObjects: PlacedSceneObject[],
    simResult: LiveSimulationResult,
    movingComponentId: string | null = null
  ): void {
    const activeIds = new Set<string>();

    for (const comp of components) {
      if (comp.catalogId !== 'sensor-hcsr04') continue;
      if (comp.id === movingComponentId) continue;

      const iotTel = simResult.iotTelemetry?.[comp.id];
      const powered = Boolean(iotTel?.powered) && !comp.burnedOut;
      if (!powered) continue;

      const hit = raycastUltrasonicToSceneObjects(comp, modules, sceneObjects);
      if (!hit) continue;

      activeIds.add(comp.id);
      let beam = this.beams.get(comp.id);
      if (!beam) {
        beam = this.createBeamVisual(comp.id);
        this.beams.set(comp.id, beam);
        this.beamsGroup.add(beam.group);
      }

      const pose = resolveHcsr04WorldPose(comp, modules);
      const [ox, oy, oz] = pose.origin;
      const [hx, hy, hz] = hit.hitPoint;
      const isClose = hit.distanceCm < 25;

      const sig =
        `${ox.toFixed(4)},${oy.toFixed(4)},${oz.toFixed(4)}|` +
        `${hx.toFixed(4)},${hy.toFixed(4)},${hz.toFixed(4)}|${hit.distanceCm.toFixed(1)}`;
      if (sig === beam.lastSig && beam.group.visible) continue;
      beam.lastSig = sig;
      beam.group.visible = true;

      const dx = hx - ox;
      const dz = hz - oz;
      const len = Math.max(0.005, Math.hypot(dx, dz));
      const midX = (ox + hx) * 0.5;
      const midZ = (oz + hz) * 0.5;
      const beamY = oy;
      const yaw = Math.atan2(dx, dz);

      beam.lineMesh.position.set(midX, beamY, midZ);
      beam.lineMesh.rotation.set(0, yaw, 0);
      beam.lineMesh.scale.set(1, 1, len);
      beam.lineMat.color.setHex(isClose ? 0xf87171 : 0x38bdf8);

      beam.dotMesh.position.set(hx, hy, hz);
      beam.dotMat.color.setHex(isClose ? 0xf87171 : 0x22d3ee);

      const hitObj = sceneObjects.find((o) => o.id === hit.objectId);
      const badgeY = hitObj ? hitObj.y + hitObj.dimensionsM[1] + 0.011 : hy + 0.018;
      beam.badgeSprite.position.set(hx, badgeY, hz);
      const badgeText = hit.distanceCm.toFixed(1);
      if (badgeText !== beam.lastBadgeText) {
        beam.lastBadgeText = badgeText;
        paintDistanceBadge(beam.badgeCanvas, hit.distanceCm);
        beam.badgeTex.needsUpdate = true;
      }
      this.visualDirty = true;
    }

    // Hide/remove beams for unpowered, out-of-range, or deleted HC-SR04 sensors
    for (const [id, beam] of this.beams.entries()) {
      if (!activeIds.has(id)) {
        this.disposeBeamVisual(beam);
        this.beams.delete(id);
        this.visualDirty = true;
      }
    }
  }

  private createBeamVisual(sensorId: string): UltrasonicBeamVisual {
    const group = new THREE.Group();
    group.name = `UltrasonicBeam_${sensorId}`;
    group.userData.skipFlirOverride = true;

    const lineMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    lineMat.userData.skipFlirOverride = true;
    const lineMesh = new THREE.Mesh(this.unitBeamGeo, lineMat);
    lineMesh.renderOrder = 15;
    lineMesh.userData.skipFlirOverride = true;
    lineMesh.userData.skipEnvUpdate = true;

    const dotMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    dotMat.userData.skipFlirOverride = true;
    const dotMesh = new THREE.Mesh(this.unitDotGeo, dotMat);
    dotMesh.renderOrder = 16;
    dotMesh.userData.skipFlirOverride = true;

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 224;
    badgeCanvas.height = 64;
    const badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    badgeTex.generateMipmaps = false;
    badgeTex.minFilter = THREE.LinearFilter;
    badgeTex.magFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: badgeTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    spriteMat.userData.skipFlirOverride = true;
    const badgeSprite = new THREE.Sprite(spriteMat);
    const scaleH = 0.0062;
    badgeSprite.scale.set(scaleH * (224 / 64), scaleH, 1);
    badgeSprite.renderOrder = 27;
    badgeSprite.userData.skipFlirOverride = true;

    group.add(lineMesh, dotMesh, badgeSprite);
    return {
      group,
      lineMesh,
      lineMat,
      dotMesh,
      dotMat,
      badgeCanvas,
      badgeTex,
      badgeSprite,
      lastSig: '',
      lastBadgeText: '',
    };
  }

  /** Expand fit-bench bounding box with all placed scene objects */
  expandBox(box: THREE.Box3, sceneObjects: PlacedSceneObject[]): void {
    for (const obj of sceneObjects) {
      const [w, h, d] = obj.dimensionsM;
      const hx = w * 0.5;
      const hz = d * 0.5;
      const cos = Math.cos(obj.rotationY);
      const sin = Math.sin(obj.rotationY);
      for (const [lx, lz] of [
        [-hx, -hz],
        [-hx, hz],
        [hx, -hz],
        [hx, hz],
      ] as const) {
        const wx = obj.x + lx * cos + lz * sin;
        const wz = obj.z - lx * sin + lz * cos;
        this.scratchPt.set(wx, obj.y, wz);
        box.expandByPoint(this.scratchPt);
        this.scratchPt.set(wx, obj.y + h, wz);
        box.expandByPoint(this.scratchPt);
      }
    }
  }

  getObjectWorldCenter(id: string): THREE.Vector3 | null {
    const entry = this.managed.get(id);
    if (!entry) return null;
    return entry.worldBox.getCenter(new THREE.Vector3());
  }

  consumeVisualDirty(): boolean {
    const d = this.visualDirty;
    this.visualDirty = false;
    return d;
  }

  private disposeEntry(entry: ManagedSceneObject): void {
    entry.root.parent?.remove(entry.root);
    if (entry.lightRig) {
      disposeSceneLightRig(entry.lightRig);
      entry.lightRig = null;
    }
    entry.mat.dispose();
    entry.contactShadow.geometry.dispose();
    (entry.contactShadow.material as THREE.Material).dispose();
    entry.ringMat.dispose();
  }

  private disposeBeamVisual(beam: UltrasonicBeamVisual): void {
    beam.group.parent?.remove(beam.group);
    beam.lineMat.dispose();
    beam.dotMat.dispose();
    beam.badgeSprite.material.dispose();
    beam.badgeTex.dispose();
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.managed.values()) {
      this.disposeEntry(entry);
    }
    this.managed.clear();
    for (const beam of this.beams.values()) {
      this.disposeBeamVisual(beam);
    }
    this.beams.clear();

    this.unitBoxGeo.dispose();
    this.unitSphereGeo.dispose();
    this.unitCylGeo.dispose();
    this.unitRingGeo.dispose();
    this.unitBeamGeo.dispose();
    this.unitDotGeo.dispose();
    this.ghostMat.dispose();
    (this.ghostRing.material as THREE.Material).dispose();
    this.group.parent?.remove(this.group);
  }
}
