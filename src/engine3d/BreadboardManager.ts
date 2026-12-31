/**
 * CircuitLoft — Modular MB-102 Breadboard Manager, Mathematical Hole Picker & Strip X-Ray
 *
 * Performance-tuned:
 * - Selective castShadow filtering (skips foam bases, internal slots & dovetail recesses)
 * - Dirty-guarded setXRayState() eliminates redundant InstancedMesh GPU uploads on pointermove
 * - Fast mathematical AABB picking for module selection (never CPU-raycasts 22k-tri hole arrays!)
 * - Returns motion dirty boolean from update(dt) to drive on-demand shadow baking
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  computeDovetailSnap,
  findNearestHoleWorld,
  getBreadboardConfig,
  getHoleWorldPosition,
  getModuleDimensions,
  parseHoleKey,
  worldToLocalXZ,
  type BreadboardHole,
  type DovetailSnapResult,
} from '../core/breadboardGeometry';
import { getCatalogDevice } from '../core/catalog';
import { traceConnectedNet } from '../core/netlist';
import {
  checkWorkbenchEntityCollision,
  computeBreadboardWorldBox,
  type WorkbenchCollisionResult,
} from '../core/workbenchCollision';
import type { BenchModule, BenchModuleKind, WireEndpoint } from '../core/types';
import { useStudioStore } from '../store/useStudioStore';
import {
  AssetLoader,
  createContactShadowPlane,
  createGhostFromTemplate,
  disposeObjectSubtree,
  getSharedContactShadowTexture,
  setGhostTint,
  updateSubtreeEnvIntensity,
} from './AssetLoader';
import type { AudioFoley } from './AudioFoley';
import type { Aabb3 } from './wireCollisionSolver';
import {
  BENCH_DESK_CENTER_Z,
  BENCH_DESK_DEPTH,
  BENCH_DESK_WIDTH,
  BENCH_MAT_CENTER_Z,
  BENCH_MAT_DEPTH,
  BENCH_MAT_WIDTH,
} from './WorkbenchEnvironment';

export type BreadboardGhostPlacement = DovetailSnapResult & {
  valid: boolean;
  collision: WorkbenchCollisionResult;
};

interface ManagedModule {
  id: string;
  kind: BenchModuleKind;
  root: THREE.Group;
  model: THREE.Group | null;
  contactShadow: THREE.Mesh;
  targetX: number;
  targetZ: number;
  targetRotY: number;
  curRotY: number;
  dropTime: number;
  dropDuration: number;
  loading: boolean;
}

interface MergedBreadboardPart {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
}

interface InstancedKindBatch {
  meshes: THREE.InstancedMesh[];
  shadowMesh: THREE.InstancedMesh;
  shadowGeo: THREE.BufferGeometry;
  shadowMat: THREE.MeshBasicMaterial;
}

/** Merge static same-material sub-meshes on a breadboard GLB (11 -> 6 draws) and restrict castShadow strictly to Mat_Breadboard_ABS */
function buildMergedBreadboardParts(rawModel: THREE.Group): MergedBreadboardPart[] {
  rawModel.updateMatrixWorld(true);
  const buckets = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();

  rawModel.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry || !obj.material) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return;
    const key = mat.name || mat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: mat, geos: [] };
      buckets.set(key, bucket);
    }
    const g = obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);
    bucket.geos.push(g);
  });

  const parts: MergedBreadboardPart[] = [];
  for (const [key, { material, geos }] of buckets.entries()) {
    if (geos.length === 0) continue;

    const stdMat = material instanceof THREE.MeshStandardMaterial ? material : null;
    const needsUv = Boolean(
      stdMat &&
        (stdMat.map ||
          stdMat.normalMap ||
          stdMat.roughnessMap ||
          stdMat.metalnessMap ||
          stdMat.aoMap ||
          stdMat.emissiveMap)
    );
    const anyIndexed = geos.some((g) => g.index !== null);
    const allIndexed = geos.every((g) => g.index !== null);
    const convertNonIndexed = anyIndexed && !allIndexed;

    const normalized: THREE.BufferGeometry[] = [];
    for (const rawGeo of geos) {
      let g = convertNonIndexed && rawGeo.index !== null ? rawGeo.toNonIndexed() : rawGeo;
      if (g !== rawGeo) rawGeo.dispose();

      if (!g.getAttribute('normal')) {
        g.computeVertexNormals();
      }
      const posAttr = g.getAttribute('position');
      if (!posAttr || posAttr.count === 0) {
        g.dispose();
        continue;
      }

      if (needsUv) {
        if (!g.getAttribute('uv')) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
        }
      } else if (g.getAttribute('uv')) {
        g.deleteAttribute('uv');
      }

      // Strip any optional non-uniform attributes (tangent/color/uv1) before mergeGeometries
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && !(needsUv && attrName === 'uv')) {
          g.deleteAttribute(attrName);
        }
      }
      normalized.push(g);
    }

    if (normalized.length === 0) continue;
    const merged = normalized.length === 1 ? normalized[0] : mergeGeometries(normalized, false);
    if (normalized.length > 1) {
      for (const g of normalized) g.dispose();
    }
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    // Strictly restrict breadboard shadow casting to the outer ABS body (cuts 5-board shadows 35 -> 1!)
    const isOuterAbsBody = material.name === 'Mat_Breadboard_ABS';
    const isFoam = material.name === 'Mat_Breadboard_Foam';

    parts.push({
      name: `BreadboardPart_${key}`,
      geometry: merged,
      material,
      castShadow: isOuterAbsBody,
      receiveShadow: !isFoam,
    });
  }

  return parts;
}

export interface HolePickResult {
  module: BenchModule;
  hole: BreadboardHole;
  worldPos: [number, number, number];
  distanceM: number;
}

export interface ExtraHoleHighlight {
  boardId: string;
  holeId: string;
  color: 'emerald' | 'amber' | 'crimson' | 'cyan';
  scale?: number;
}

const MAX_XRAY_INSTANCES = 800;

const COLOR_NET_CYAN = new THREE.Color(0x22d3ee);
const COLOR_NET_EMERALD = new THREE.Color(0x10b981);
const COLOR_HOVER_FOCUS = new THREE.Color(0xe0faff);
const COLOR_ANCHOR_AMBER = new THREE.Color(0xfbbf24);
const COLOR_SHORT_CRIMSON = new THREE.Color(0xff2e43);

export class BreadboardManager {
  readonly group = new THREE.Group();

  private readonly modulesGroup = new THREE.Group();
  private readonly instancedBatchesGroup = new THREE.Group();
  private readonly managed = new Map<string, ManagedModule>();
  private readonly mergedKindParts = new Map<BenchModuleKind, MergedBreadboardPart[]>();
  private readonly instancedBatches = new Map<BenchModuleKind, InstancedKindBatch>();
  private readonly instMatrixDummy = new THREE.Object3D();
  private readonly raycastTargets: THREE.Object3D[] = [];
  private instancingDirty = false;

  // Ghost preview for bench module placement
  private ghostGroup = new THREE.Group();
  private ghostKind: BenchModuleKind | null = null;
  private ghostMesh: THREE.Group | null = null;
  private ghostSnapBar: THREE.Mesh;
  private lastSnapResult: BreadboardGhostPlacement | null = null;
  private ghostLoadingKind: BenchModuleKind | null = null;

  // Selection frame around selected breadboard/rail
  private readonly selectionOutline: THREE.LineSegments;
  private readonly selectionOutlineMat: THREE.LineBasicMaterial;

  // Single-draw-call Strip X-Ray InstancedMesh
  private readonly xrayMesh: THREE.InstancedMesh;
  private readonly xrayMat: THREE.MeshBasicMaterial;
  private readonly xrayDummy = new THREE.Object3D();
  private extraHighlights: ExtraHoleHighlight[] = [];
  private hoveredHoleKey: string | null = null;
  private hoveredWireId: string | null = null;
  private lastXRaySig = '';
  private pulseTime = 0;

  // Scratch math objects (zero allocations in RAF)
  private readonly pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.0095);
  private readonly matPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hitVec = new THREE.Vector3();

  private envIntensity = 0.92;
  private maxAnisotropy = 4;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    private readonly audio: AudioFoley,
    maxAnisotropy: number,
    private readonly onGeometryReady?: () => void
  ) {
    this.maxAnisotropy = maxAnisotropy;
    this.group.name = 'BreadboardManager';
    this.modulesGroup.name = 'BenchModules';
    this.instancedBatchesGroup.name = 'InstancedBreadboards';
    this.modulesGroup.add(this.instancedBatchesGroup);
    this.group.add(this.modulesGroup);

    this.ghostGroup.name = 'ModuleGhost';
    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);

    const barGeo = new THREE.BoxGeometry(0.162, 0.0016, 0.0022);
    const barMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.ghostSnapBar = new THREE.Mesh(barGeo, barMat);
    this.ghostSnapBar.visible = false;
    this.ghostGroup.add(this.ghostSnapBar);

    const unitBoxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.selectionOutlineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    this.selectionOutline = new THREE.LineSegments(unitBoxEdges, this.selectionOutlineMat);
    this.selectionOutline.visible = false;
    this.selectionOutline.renderOrder = 12;
    this.group.add(this.selectionOutline);

    const ringGeo = new THREE.RingGeometry(0.00056, 0.00105, 14);
    ringGeo.rotateX(-Math.PI / 2);
    this.xrayMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.xrayMesh = new THREE.InstancedMesh(ringGeo, this.xrayMat, MAX_XRAY_INSTANCES);
    this.xrayMesh.count = 0;
    this.xrayMesh.frustumCulled = false;
    this.xrayMesh.renderOrder = 10;
    this.xrayMesh.name = 'StripXRayOverlay';
    this.group.add(this.xrayMesh);

    scene.add(this.group);
  }

  setEnvIntensity(intensity: number): void {
    this.envIntensity = intensity;
    updateSubtreeEnvIntensity(this.modulesGroup, intensity);
  }

  /** Synchronize 3D breadboard modules against Zustand store state */
  syncFromStore(modules: BenchModule[], playDropSound = true): void {
    const incomingIds = new Set(modules.map((m) => m.id));

    for (const [id, entry] of this.managed.entries()) {
      if (!incomingIds.has(id)) {
        this.modulesGroup.remove(entry.root);
        if (entry.model) {
          disposeObjectSubtree(entry.model, { disposeGeometries: false, disposeTextures: false });
        }
        entry.contactShadow.geometry.dispose();
        (entry.contactShadow.material as THREE.Material).dispose();
        this.managed.delete(id);
      }
    }

    let addedAny = false;
    for (const mod of modules) {
      let entry = this.managed.get(mod.id);
      // Guard against same-ID reuse with a different module kind during atomic lab switches
      if (entry && entry.kind !== mod.kind) {
        this.modulesGroup.remove(entry.root);
        if (entry.model) {
          disposeObjectSubtree(entry.model, { disposeGeometries: false, disposeTextures: false });
        }
        entry.contactShadow.geometry.dispose();
        (entry.contactShadow.material as THREE.Material).dispose();
        this.managed.delete(mod.id);
        entry = undefined;
      }
      if (!entry) {
        const root = new THREE.Group();
        root.name = `BenchModule_${mod.id}`;
        root.userData = { entityKind: 'module', entityId: mod.id };
        root.position.set(mod.x, mod.y + 0.018, mod.z);
        root.rotation.y = mod.rotationY;

        const dims = getModuleDimensions(mod.kind);
        const contactShadow = createContactShadowPlane(
          dims.widthM + 0.022,
          dims.depthM + 0.02,
          0,
          0,
          mod.kind === 'bb-power-rail' ? 0.6 : 0.72
        );
        root.add(contactShadow);
        this.modulesGroup.add(root);

        entry = {
          id: mod.id,
          kind: mod.kind,
          root,
          model: null,
          contactShadow,
          targetX: mod.x,
          targetZ: mod.z,
          targetRotY: mod.rotationY,
          curRotY: mod.rotationY,
          dropTime: 0,
          dropDuration: 0.28,
          loading: true,
        };
        this.managed.set(mod.id, entry);
        addedAny = true;

        void this.loadModuleGlb(entry, mod.catalogId);
      } else {
        entry.targetX = mod.x;
        entry.targetZ = mod.z;
        entry.targetRotY = mod.rotationY;
      }
    }

    if (addedAny && playDropSound) {
      this.audio.playDovetailSnap();
    }

    this.instancingDirty = true;
    this.rebuildInstancedBatches();
    this.rebuildRaycastList();
    this.refreshSelectionOutline();
    this.lastXRaySig = '';
    this.rebuildXRayInstances();
  }

  private createMergedModelGroup(entryId: string, parts: MergedBreadboardPart[]): THREE.Group {
    const group = new THREE.Group();
    group.name = `MergedBreadboard_${entryId}`;
    for (const part of parts) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.name = part.name;
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = part.receiveShadow;
      mesh.userData = {
        entityKind: 'module',
        entityId: entryId,
        sharedGeometry: true,
        sharedMaterial: true,
      };
      group.add(mesh);
    }
    return group;
  }

  private isModuleSettled(entry: ManagedModule): boolean {
    return (
      !entry.loading &&
      entry.model !== null &&
      entry.dropTime >= entry.dropDuration &&
      entry.root.position.y === 0 &&
      Math.abs(entry.targetX - entry.root.position.x) <= 1e-5 &&
      Math.abs(entry.targetZ - entry.root.position.z) <= 1e-5 &&
      Math.abs(entry.targetRotY - entry.curRotY) <= 0.0005
    );
  }

  private clearInstancedBatches(): void {
    for (const batch of this.instancedBatches.values()) {
      for (const im of batch.meshes) {
        this.instancedBatchesGroup.remove(im);
        im.dispose();
      }
      this.instancedBatchesGroup.remove(batch.shadowMesh);
      batch.shadowMesh.dispose();
      batch.shadowGeo.dispose();
      batch.shadowMat.dispose();
    }
    this.instancedBatches.clear();
  }

  /**
   * Whenever >= 2 settled breadboards share the same kind (e.g. Lab #40's 5x bb-830), batch them into
   * 6 per-material InstancedMeshes + 1 instanced ContactShadow (60 -> 7 draws, 35 -> 1 shadow call!),
   * automatically falling back to individual entry.root while dropping/animating!
   */
  private rebuildInstancedBatches(): void {
    this.instancingDirty = false;
    this.clearInstancedBatches();

    const settledByKind = new Map<BenchModuleKind, ManagedModule[]>();
    for (const entry of this.managed.values()) {
      if (
        this.isModuleSettled(entry) &&
        this.mergedKindParts.has(entry.kind)
      ) {
        let list = settledByKind.get(entry.kind);
        if (!list) {
          list = [];
          settledByKind.set(entry.kind, list);
        }
        list.push(entry);
      } else {
        entry.root.visible = true;
      }
    }

    for (const [kind, entries] of settledByKind.entries()) {
      const parts = this.mergedKindParts.get(kind);
      if (!parts || parts.length === 0 || entries.length < 2) {
        for (const entry of entries) {
          entry.root.visible = true;
        }
        continue;
      }

      const count = entries.length;
      const instanceModuleIds = entries.map((e) => e.id);
      const instMeshes: THREE.InstancedMesh[] = [];
      for (const part of parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, count);
        im.name = `Instanced_${kind}_${part.name}`;
        im.castShadow = part.castShadow;
        im.receiveShadow = part.receiveShadow;
        im.frustumCulled = false;
        im.userData = {
          entityKind: 'module',
          instanceModuleIds,
          sharedGeometry: true,
          sharedMaterial: true,
        };
        for (let i = 0; i < count; i++) {
          const e = entries[i];
          this.instMatrixDummy.position.set(e.targetX, 0, e.targetZ);
          this.instMatrixDummy.rotation.set(0, e.targetRotY, 0);
          this.instMatrixDummy.scale.set(1, 1, 1);
          this.instMatrixDummy.updateMatrix();
          im.setMatrixAt(i, this.instMatrixDummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        this.instancedBatchesGroup.add(im);
        instMeshes.push(im);
      }

      // Single instanced grounded ContactShadow plane across all settled boards of this kind
      const dims = getModuleDimensions(kind);
      const shadowGeo = new THREE.PlaneGeometry(dims.widthM + 0.022, dims.depthM + 0.02);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: getSharedContactShadowTexture(),
        transparent: true,
        opacity: kind === 'bb-power-rail' ? 0.6 : 0.72,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      shadowMat.userData.skipFlirOverride = true;
      const shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, count);
      shadowMesh.name = `InstancedContactShadow_${kind}`;
      shadowMesh.renderOrder = 1;
      shadowMesh.castShadow = false;
      shadowMesh.receiveShadow = false;
      shadowMesh.frustumCulled = false;
      shadowMesh.userData.skipEnvUpdate = true;
      shadowMesh.userData.skipFlirOverride = true;
      for (let i = 0; i < count; i++) {
        const e = entries[i];
        this.instMatrixDummy.position.set(e.targetX, 0.00022, e.targetZ);
        this.instMatrixDummy.rotation.set(0, e.targetRotY, 0);
        this.instMatrixDummy.scale.set(1, 1, 1);
        this.instMatrixDummy.updateMatrix();
        shadowMesh.setMatrixAt(i, this.instMatrixDummy.matrix);
      }
      shadowMesh.instanceMatrix.needsUpdate = true;
      this.instancedBatchesGroup.add(shadowMesh);

      this.instancedBatches.set(kind, {
        meshes: instMeshes,
        shadowMesh,
        shadowGeo,
        shadowMat,
      });

      for (const entry of entries) {
        entry.root.visible = false;
      }
    }
  }

  private async loadModuleGlb(entry: ManagedModule, catalogId: string): Promise<void> {
    const device = getCatalogDevice(catalogId);
    if (!device) return;
    try {
      let parts = this.mergedKindParts.get(entry.kind);
      if (!parts) {
        const rawModel = await AssetLoader.loadSceneClone(device.glbPath, {
          envIntensity: this.envIntensity,
          maxAnisotropy: this.maxAnisotropy,
          cloneMaterials: false,
          castShadow: true,
          receiveShadow: true,
          // Strictly restrict shadow casting to outer ABS plastic shell
          castShadowFilter: (mesh) => {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            return mats.some((m) => m?.name === 'Mat_Breadboard_ABS');
          },
        });
        if (this.disposed) {
          disposeObjectSubtree(rawModel, { disposeGeometries: false, disposeTextures: false });
          return;
        }
        // Another concurrent load for the same kind may have populated the cache while awaiting
        parts = this.mergedKindParts.get(entry.kind);
        if (!parts) {
          parts = buildMergedBreadboardParts(rawModel);
          this.mergedKindParts.set(entry.kind, parts);
        }
        disposeObjectSubtree(rawModel, { disposeGeometries: false, disposeTextures: false });
      }

      if (this.disposed || this.managed.get(entry.id) !== entry) {
        return;
      }

      const model = this.createMergedModelGroup(entry.id, parts);
      entry.root.add(model);
      entry.model = model;
      entry.loading = false;
      this.instancingDirty = true;
      this.rebuildInstancedBatches();
      this.rebuildRaycastList();
      this.onGeometryReady?.();
    } catch (err) {
      console.error(`[BreadboardManager] Failed to load GLB for ${catalogId}:`, err);
    }
  }

  private rebuildRaycastList(): void {
    this.raycastTargets.length = 0;
    for (const entry of this.managed.values()) {
      if (entry.model) {
        this.raycastTargets.push(entry.model);
      }
    }
  }

  getRaycastTargets(): THREE.Object3D[] {
    return this.raycastTargets;
  }

  getModuleGroup(id: string): THREE.Group | null {
    return this.managed.get(id)?.root ?? null;
  }

  /** Ultra-fast mathematical module picking (zero CPU triangle raycasting against 22k-tri breadboards!) */
  pickModuleFromRay(ray: THREE.Ray): BenchModule | null {
    const modules = useStudioStore.getState().modules;
    if (modules.length === 0) return null;

    const cfg = getBreadboardConfig();
    this.pickPlane.constant = -cfg.topSurfaceY * 0.5;
    const hit = ray.intersectPlane(this.pickPlane, this.hitVec);
    if (!hit) return null;

    for (let i = modules.length - 1; i >= 0; i--) {
      const mod = modules[i];
      const dims = getModuleDimensions(mod.kind);
      const [lx, lz] = worldToLocalXZ(mod, hit.x, hit.z);
      if (Math.abs(lx) <= dims.widthM * 0.52 && Math.abs(lz) <= dims.depthM * 0.54) {
        return mod;
      }
    }
    return null;
  }

  /** Sub-millimeter mathematical hole picker intersecting the exact breadboard topSurfaceY plane */
  pickHoleFromRay(ray: THREE.Ray, maxDistanceM = 0.0024): HolePickResult | null {
    const modules = useStudioStore.getState().modules;
    if (modules.length === 0) return null;

    const cfg = getBreadboardConfig();
    this.pickPlane.constant = -cfg.topSurfaceY;
    const hit = ray.intersectPlane(this.pickPlane, this.hitVec);
    if (!hit) return null;

    return findNearestHoleWorld(modules, hit.x, hit.z, maxDistanceM);
  }

  /**
   * Intersect ray with workbench surface (Y = 0) for bench module, component, or instrument placement.
   * - `area === 'mat'` (default): clamps inside the central ESD mat (`1.34 m × 0.72 m`)
   * - `area === 'desk'`: reaches the full expanded outer lab desk (`2.28 m × 1.32 m`) so instruments can sit outside the mat!
   */
  pickWorkbenchPoint(ray: THREE.Ray, area: 'mat' | 'desk' = 'mat'): THREE.Vector3 | null {
    const hit = ray.intersectPlane(this.matPlane, this.hitVec);
    if (!hit) return null;
    if (area === 'desk') {
      const marginX = BENCH_DESK_WIDTH * 0.455;
      const minZ = BENCH_DESK_CENTER_Z - BENCH_DESK_DEPTH * 0.44;
      const maxZ = BENCH_DESK_CENTER_Z + BENCH_DESK_DEPTH * 0.44;
      return new THREE.Vector3(
        THREE.MathUtils.clamp(hit.x, -marginX, marginX),
        0,
        THREE.MathUtils.clamp(hit.z, minZ, maxZ)
      );
    }
    const marginX = Math.max(0.56, BENCH_MAT_WIDTH * 0.47);
    const minZ = BENCH_MAT_CENTER_Z - BENCH_MAT_DEPTH * 0.46;
    const maxZ = BENCH_MAT_CENTER_Z + BENCH_MAT_DEPTH * 0.46;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(hit.x, -marginX, marginX),
      0,
      THREE.MathUtils.clamp(hit.z, minZ, maxZ)
    );
  }

  /** Export physical breadboard plastic body AABBs (`minY: 0, maxY: 0.0092`) so WireRouter3D never cuts horizontally through a breadboard slab */
  getObstacleAabbs(): Aabb3[] {
    const modules = useStudioStore.getState().modules;
    const out: Aabb3[] = [];
    for (const mod of modules) {
      const box = computeBreadboardWorldBox(mod.kind, mod.x, mod.z, mod.rotationY);
      out.push({
        id: mod.id,
        kind: 'module',
        minX: box.minX,
        minY: 0,
        minZ: box.minZ,
        maxX: box.maxX,
        maxY: 0.0092,
        maxZ: box.maxZ,
      });
    }
    return out;
  }

  /** Update magnetic dovetail ghost preview for placing or moving a breadboard / core / power rail (hard collision checked!) */
  updatePlacementGhost(
    kind: BenchModuleKind | null,
    ray: THREE.Ray | null,
    rotationDeg: 0 | 90 | 180 | 270,
    excludeId?: string
  ): BreadboardGhostPlacement | null {
    if (!kind || !ray) {
      this.ghostGroup.visible = false;
      this.lastSnapResult = null;
      return null;
    }

    const pt = this.pickWorkbenchPoint(ray);
    if (!pt) {
      this.ghostGroup.visible = false;
      this.lastSnapResult = null;
      return null;
    }

    if (this.ghostKind !== kind && this.ghostLoadingKind !== kind) {
      void this.ensureGhostModel(kind);
    }

    const baseRotY = (rotationDeg * Math.PI) / 180;
    const state = useStudioStore.getState();
    const snapModules = excludeId
      ? state.modules.filter((m) => m.id !== excludeId)
      : state.modules;
    const snap = computeDovetailSnap(kind, pt.x, pt.z, baseRotY, snapModules, 0.032);
    const collision = checkWorkbenchEntityCollision(
      {
        kind: 'module',
        moduleKind: kind,
        x: snap.x,
        z: snap.z,
        rotationY: snap.rotationY,
        excludeId,
        snappedToModuleId: snap.snappedToModuleId,
      },
      {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      }
    );
    const valid = !collision.blocked;
    const placement: BreadboardGhostPlacement = { ...snap, valid, collision };
    this.lastSnapResult = placement;

    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(snap.x, snap.snapped && valid ? 0.0005 : 0.004, snap.z);
    this.ghostGroup.rotation.y = snap.rotationY;

    if (this.ghostMesh) {
      if (!valid) {
        setGhostTint(this.ghostMesh, 0xff3b4e, 0.66);
      } else {
        setGhostTint(this.ghostMesh, snap.snapped ? 0x10b981 : 0x38bdf8, snap.snapped ? 0.62 : 0.46);
      }
    }

    if (valid && snap.snapped && snap.snapEdge) {
      const dims = getModuleDimensions(kind);
      this.ghostSnapBar.visible = true;
      if (snap.snapEdge === 'north') {
        this.ghostSnapBar.position.set(0, 0.006, dims.depthM / 2);
        this.ghostSnapBar.rotation.y = 0;
        this.ghostSnapBar.scale.set(1, 1, 1);
      } else if (snap.snapEdge === 'south') {
        this.ghostSnapBar.position.set(0, 0.006, -dims.depthM / 2);
        this.ghostSnapBar.rotation.y = 0;
        this.ghostSnapBar.scale.set(1, 1, 1);
      } else if (snap.snapEdge === 'east') {
        this.ghostSnapBar.position.set(-dims.widthM / 2, 0.006, 0);
        this.ghostSnapBar.rotation.y = Math.PI / 2;
        this.ghostSnapBar.scale.set(dims.depthM / 0.162, 1, 1);
      } else {
        this.ghostSnapBar.position.set(dims.widthM / 2, 0.006, 0);
        this.ghostSnapBar.rotation.y = Math.PI / 2;
        this.ghostSnapBar.scale.set(dims.depthM / 0.162, 1, 1);
      }
    } else {
      this.ghostSnapBar.visible = false;
    }

    return placement;
  }

  getLastGhostPlacement(): BreadboardGhostPlacement | null {
    return this.lastSnapResult;
  }

  hidePlacementGhost(): void {
    this.ghostGroup.visible = false;
    this.lastSnapResult = null;
  }

  private async ensureGhostModel(kind: BenchModuleKind): Promise<void> {
    const device = getCatalogDevice(kind);
    if (!device) return;
    this.ghostLoadingKind = kind;
    try {
      const gltf = await AssetLoader.loadGltf(device.glbPath);
      if (this.disposed || this.ghostLoadingKind !== kind) return;
      if (this.ghostMesh) {
        this.ghostGroup.remove(this.ghostMesh);
        disposeObjectSubtree(this.ghostMesh);
      }
      this.ghostMesh = createGhostFromTemplate(gltf.scene, 0x38bdf8, 0.48);
      this.ghostGroup.add(this.ghostMesh);
      this.ghostKind = kind;
    } catch {
      // silent
    }
  }

  /** Dirty-guarded Strip X-Ray hover state (zero redundant InstancedMesh GPU uploads!) */
  setXRayState(
    hoveredHole: WireEndpoint | null,
    hoveredWireId: string | null,
    extraHighlights: ExtraHoleHighlight[] = []
  ): void {
    const nextHoleKey = hoveredHole ? `${hoveredHole.boardId}:${hoveredHole.holeId}` : null;
    const extrasSig =
      extraHighlights.length === 0
        ? ''
        : extraHighlights
            .map((e) => `${e.boardId}:${e.holeId}:${e.color}:${e.scale ?? 1.28}`)
            .join(',');
    const sig = `${nextHoleKey ?? ''}|${hoveredWireId ?? ''}|${extrasSig}`;
    if (sig === this.lastXRaySig) return;

    this.lastXRaySig = sig;
    this.hoveredHoleKey = nextHoleKey;
    this.hoveredWireId = hoveredWireId;
    this.extraHighlights = extraHighlights;
    this.rebuildXRayInstances();
  }

  refreshSelectionOutline(): void {
    const state = useStudioStore.getState();
    if (state.selection?.kind !== 'module') {
      this.selectionOutline.visible = false;
      return;
    }
    const mod = state.modules.find((m) => m.id === state.selection?.id);
    if (!mod) {
      this.selectionOutline.visible = false;
      return;
    }
    const dims = getModuleDimensions(mod.kind);
    this.selectionOutline.scale.set(dims.widthM + 0.005, dims.heightM + 0.0025, dims.depthM + 0.005);
    this.selectionOutline.position.set(mod.x, dims.heightM * 0.5 + 0.0005, mod.z);
    this.selectionOutline.rotation.y = mod.rotationY;
    this.selectionOutline.visible = true;
  }

  rebuildXRayInstances(): void {
    const state = useStudioStore.getState();
    const modules = state.modules;
    if (modules.length === 0) {
      this.xrayMesh.count = 0;
      return;
    }

    const modById = new Map(modules.map((m) => [m.id, m]));
    let idx = 0;
    const seen = new Set<string>();

    const pushHole = (
      boardId: string,
      holeId: string,
      color: THREE.Color,
      scale = 1.0,
      yBump = 0.00024
    ) => {
      if (idx >= MAX_XRAY_INSTANCES) return;
      const mod = modById.get(boardId);
      if (!mod) return;
      const pos = getHoleWorldPosition(mod, holeId);
      if (!pos) return;
      this.xrayDummy.position.set(pos[0], pos[1] + yBump, pos[2]);
      this.xrayDummy.rotation.set(0, 0, 0);
      this.xrayDummy.scale.setScalar(scale);
      this.xrayDummy.updateMatrix();
      this.xrayMesh.setMatrixAt(idx, this.xrayDummy.matrix);
      this.xrayMesh.setColorAt(idx, color);
      idx++;
    };

    for (const h of this.extraHighlights) {
      const key = `${h.boardId}:${h.holeId}`;
      seen.add(key);
      const col =
        h.color === 'crimson'
          ? COLOR_SHORT_CRIMSON
          : h.color === 'amber'
            ? COLOR_ANCHOR_AMBER
            : h.color === 'cyan'
              ? COLOR_NET_CYAN
              : COLOR_NET_EMERALD;
      pushHole(h.boardId, h.holeId, col, h.scale ?? 1.28, 0.00032);
    }

    const netMem =
      this.hoveredHoleKey || this.hoveredWireId
        ? traceConnectedNet(state.netlist, {
            holeKey: this.hoveredHoleKey ?? undefined,
            wireId: this.hoveredWireId ?? undefined,
          })
        : null;

    if (netMem) {
      const isShortedNet = state.netlist.shortCircuits.some((sc) => sc.netId === netMem.netId);
      const netColor = isShortedNet
        ? COLOR_SHORT_CRIMSON
        : netMem.wireIds.length > 0
          ? COLOR_NET_CYAN
          : COLOR_NET_EMERALD;

      for (const hKey of netMem.holeKeys) {
        if (seen.has(hKey)) continue;
        const parsed = parseHoleKey(hKey);
        if (!parsed) continue;
        const isExactHover = hKey === this.hoveredHoleKey;
        seen.add(hKey);
        pushHole(
          parsed.boardId,
          parsed.holeId,
          isExactHover ? COLOR_HOVER_FOCUS : netColor,
          isExactHover ? 1.32 : 1.0,
          isExactHover ? 0.00034 : 0.00022
        );
      }
    }

    if (state.netlist.shortedComponentIds.length > 0) {
      const shortedSet = new Set(state.netlist.shortedComponentIds);
      for (const comp of state.components) {
        if (!shortedSet.has(comp.id)) continue;
        for (const pin of comp.pins) {
          const key = `${pin.boardId}:${pin.holeId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          pushHole(pin.boardId, pin.holeId, COLOR_SHORT_CRIMSON, 1.34, 0.00035);
        }
      }
    }

    this.xrayMesh.count = idx;
    if (idx > 0) {
      this.xrayMesh.instanceMatrix.needsUpdate = true;
      if (this.xrayMesh.instanceColor) {
        this.xrayMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  /** Advance 60fps spring animations; returns true if any shadow-casting module moved this frame */
  update(dt: number): boolean {
    this.pulseTime += dt;
    let moved = false;
    let anySettledThisTick = false;

    for (const entry of this.managed.values()) {
      const wasSettled = this.isModuleSettled(entry);
      if (entry.dropTime < entry.dropDuration) {
        entry.dropTime = Math.min(entry.dropDuration, entry.dropTime + dt);
        const u = entry.dropTime / entry.dropDuration;
        const dropOffset =
          u < 0.72
            ? 0.018 * Math.pow(1 - u / 0.72, 2.2)
            : -0.00045 * Math.sin(((u - 0.72) / 0.28) * Math.PI);
        entry.root.position.y = u >= 1 ? 0 : Math.max(0, dropOffset);
        moved = true;
      } else if (entry.root.position.y !== 0) {
        entry.root.position.y = 0;
        moved = true;
      }

      const dx = entry.targetX - entry.root.position.x;
      const dz = entry.targetZ - entry.root.position.z;
      if (Math.abs(dx) > 1e-5 || Math.abs(dz) > 1e-5) {
        const k = Math.min(1, dt * 18);
        entry.root.position.x += dx * k;
        entry.root.position.z += dz * k;
        moved = true;
      } else {
        entry.root.position.x = entry.targetX;
        entry.root.position.z = entry.targetZ;
      }

      const angleDiff = entry.targetRotY - entry.curRotY;
      if (Math.abs(angleDiff) > 0.0005) {
        entry.curRotY += angleDiff * Math.min(1, dt * 16);
        entry.root.rotation.y = entry.curRotY;
        moved = true;
      } else if (entry.curRotY !== entry.targetRotY) {
        entry.curRotY = entry.targetRotY;
        entry.root.rotation.y = entry.targetRotY;
        moved = true;
      }

      if (!wasSettled && this.isModuleSettled(entry)) {
        anySettledThisTick = true;
      }
    }

    if (anySettledThisTick || this.instancingDirty) {
      this.rebuildInstancedBatches();
    }

    if (this.xrayMesh.count > 0) {
      this.xrayMat.opacity = 0.78 + 0.2 * Math.sin(this.pulseTime * 5.2);
    }

    return moved;
  }

  hasActiveXRayPulse(): boolean {
    return this.xrayMesh.count > 0;
  }

  dispose(): void {
    this.disposed = true;
    this.clearInstancedBatches();
    for (const entry of this.managed.values()) {
      if (entry.model) {
        disposeObjectSubtree(entry.model, { disposeGeometries: false, disposeTextures: false });
      }
      entry.contactShadow.geometry.dispose();
      (entry.contactShadow.material as THREE.Material).dispose();
    }
    this.managed.clear();
    for (const parts of this.mergedKindParts.values()) {
      for (const p of parts) {
        p.geometry.dispose();
      }
    }
    this.mergedKindParts.clear();
    if (this.ghostMesh) {
      disposeObjectSubtree(this.ghostMesh);
      this.ghostMesh = null;
    }
    this.ghostSnapBar.geometry.dispose();
    (this.ghostSnapBar.material as THREE.Material).dispose();
    this.selectionOutline.geometry.dispose();
    this.selectionOutlineMat.dispose();
    this.xrayMesh.geometry.dispose();
    this.xrayMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
