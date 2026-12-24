import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SCULTA_ASSET_IDS, SCULTA_MANIFEST, type ScultaAssetId } from './scultaManifest';

export interface ScultaCloneOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  materialOverrides?: Record<string, THREE.Material>;
  cloneMaterials?: boolean;
}

export interface ScultaAssetsStats {
  totalManifest: number;
  loadedCount: number;
  allWatertight: boolean;
  totalTris: number;
  totalBytes: number;
  loadTimeMs: number;
  ids: ScultaAssetId[];
}

function toNodeMaterial(src: THREE.Material, hasVertexColors: boolean): THREE.MeshStandardNodeMaterial {
  const std = src as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshStandardNodeMaterial({
    color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
    roughness: typeof std.roughness === 'number' ? std.roughness : 0.5,
    metalness: typeof std.metalness === 'number' ? std.metalness : 0.1,
    emissive: std.emissive ? std.emissive.clone() : new THREE.Color('#000000'),
    emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 1.0,
    transparent: Boolean(std.transparent),
    opacity: typeof std.opacity === 'number' ? std.opacity : 1.0,
    side: std.side ?? THREE.FrontSide,
    vertexColors: hasVertexColors || Boolean(std.vertexColors),
  });
  mat.name = src.name || 'sculta_mat';
  mat.userData.scultaShared = true;
  return mat;
}

function resolveAssetUrl(file: string): string {
  const metaEnv = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env;
  const baseHref = new URL(metaEnv?.BASE_URL || './', window.location.href);
  return new URL(`assets/sculta/${file}`, baseHref).href;
}

class ScultaAssetLibrary {
  private readonly loader = new GLTFLoader();
  private readonly prototypes = new Map<ScultaAssetId, THREE.Group>();
  private readonly mergedGeos = new Map<ScultaAssetId, THREE.BufferGeometry>();
  private readonly primaryMats = new Map<ScultaAssetId, THREE.MeshStandardNodeMaterial>();
  private readonly sharedGeos = new Set<THREE.BufferGeometry>();
  private readonly sharedMats = new Set<THREE.Material>();

  private loadPromise: Promise<void> | null = null;
  private loadTimeMs = 0;

  public preload(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;

    const t0 = performance.now();
    this.loadPromise = Promise.all(
      SCULTA_ASSET_IDS.map(async (id) => {
        const entry = SCULTA_MANIFEST[id];
        const url = resolveAssetUrl(entry.file);
        const gltf = await this.loader.loadAsync(url);
        const root = gltf.scene;
        root.name = `ScultaProto_${id}`;

        // Upgrade every loaded glTF material to native three/webgpu MeshStandardNodeMaterial
        // and mark shared prototype geometries & materials so callers never double-dispose them.
        const convertedBySource = new Map<THREE.Material, THREE.MeshStandardNodeMaterial>();

        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.userData.scultaShared = true;
            this.sharedGeos.add(obj.geometry);
            const hasVColor = obj.geometry.hasAttribute('color');

            const convertOne = (m: THREE.Material): THREE.MeshStandardNodeMaterial => {
              const cached = convertedBySource.get(m);
              if (cached) return cached;
              const nodeMat = toNodeMaterial(m, hasVColor);
              convertedBySource.set(m, nodeMat);
              this.sharedMats.add(nodeMat);
              m.dispose();
              return nodeMat;
            };

            if (Array.isArray(obj.material)) {
              obj.material = obj.material.map(convertOne);
            } else if (obj.material) {
              const nodeMat = convertOne(obj.material);
              obj.material = nodeMat;
              if (!this.primaryMats.has(id)) {
                this.primaryMats.set(id, nodeMat);
              }
            }
          }
        });

        root.updateMatrixWorld(true);
        this.prototypes.set(id, root);
      })
    ).then(() => {
      this.loadTimeMs = Math.round(performance.now() - t0);
    });

    return this.loadPromise;
  }

  public isLoaded(id: ScultaAssetId): boolean {
    return this.prototypes.has(id);
  }

  public clone(id: ScultaAssetId, opts?: ScultaCloneOptions): THREE.Group {
    const proto = this.prototypes.get(id);
    if (!proto) {
      throw new Error(`[ScultaAssetLibrary] Asset "${id}" is not loaded yet. Call preloadScultaAssets() first.`);
    }

    const cloned = proto.clone(true);
    cloned.name = `Sculta_${id}`;

    const overrides = opts?.materialOverrides;
    const shouldCloneMats = opts?.cloneMaterials === true;
    const clonedMatCache = shouldCloneMats ? new Map<THREE.Material, THREE.Material>() : null;

    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;

      if (typeof opts?.castShadow === 'boolean') {
        obj.castShadow = opts.castShadow;
      }
      if (typeof opts?.receiveShadow === 'boolean') {
        obj.receiveShadow = opts.receiveShadow;
      }

      const mapMaterial = (m: THREE.Material): THREE.Material => {
        if (overrides && m.name && overrides[m.name]) {
          return overrides[m.name];
        }
        if (clonedMatCache) {
          const hit = clonedMatCache.get(m);
          if (hit) return hit;
          const copy = m.clone();
          copy.userData = { ...copy.userData, scultaShared: false };
          clonedMatCache.set(m, copy);
          return copy;
        }
        return m;
      };

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(mapMaterial);
      } else if (obj.material) {
        obj.material = mapMaterial(obj.material);
      }
    });

    return cloned;
  }

  public getMergedGeometry(id: ScultaAssetId): THREE.BufferGeometry {
    const cached = this.mergedGeos.get(id);
    if (cached) return cached;

    const proto = this.prototypes.get(id);
    if (!proto) {
      throw new Error(`[ScultaAssetLibrary] Asset "${id}" is not loaded yet.`);
    }

    proto.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    proto.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshes.push(obj);
      }
    });
    if (meshes.length === 0) {
      throw new Error(`[ScultaAssetLibrary] Asset "${id}" contains no meshes to merge.`);
    }

    const allHaveUv = meshes.every((m) => m.geometry.hasAttribute('uv'));
    const allHaveColor = meshes.every((m) => m.geometry.hasAttribute('color'));
    const anyIndexed = meshes.some((m) => m.geometry.index !== null);
    const anyNonIndexed = meshes.some((m) => m.geometry.index === null);
    const forceNonIndexed = anyIndexed && anyNonIndexed;

    const normalized: THREE.BufferGeometry[] = meshes.map((m) => {
      let g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      if (forceNonIndexed && g.index !== null) {
        const nonIdx = g.toNonIndexed();
        g.dispose();
        g = nonIdx;
      }
      if (!g.hasAttribute('normal')) {
        g.computeVertexNormals();
      }
      // Remove attributes not shared across all parts (always strip tangent for clean instancing)
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName === 'position' || attrName === 'normal') continue;
        if (attrName === 'uv' && allHaveUv) continue;
        if (attrName === 'color' && allHaveColor) continue;
        g.deleteAttribute(attrName);
      }
      return g;
    });

    const merged = normalized.length === 1 ? normalized[0] : mergeGeometries(normalized, false);
    if (!merged) {
      for (const g of normalized) g.dispose();
      throw new Error(`[ScultaAssetLibrary] Failed to merge geometries for asset "${id}".`);
    }
    if (normalized.length > 1) {
      for (const g of normalized) g.dispose();
    }

    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    merged.userData.scultaShared = true;
    this.mergedGeos.set(id, merged);
    this.sharedGeos.add(merged);
    return merged;
  }

  public getPrimaryMaterial(id: ScultaAssetId): THREE.MeshStandardNodeMaterial {
    const mat = this.primaryMats.get(id);
    if (!mat) {
      throw new Error(`[ScultaAssetLibrary] Primary material missing for asset "${id}".`);
    }
    return mat;
  }

  public getStats(): ScultaAssetsStats {
    let totalTris = 0;
    let totalBytes = 0;
    let allWatertight = true;
    for (const id of SCULTA_ASSET_IDS) {
      const entry = SCULTA_MANIFEST[id];
      totalTris += entry.tris;
      totalBytes += entry.bytes;
      if (!entry.watertight) allWatertight = false;
    }
    return {
      totalManifest: SCULTA_ASSET_IDS.length,
      loadedCount: this.prototypes.size,
      allWatertight,
      totalTris,
      totalBytes,
      loadTimeMs: this.loadTimeMs,
      ids: [...SCULTA_ASSET_IDS],
    };
  }

  public dispose(): void {
    for (const g of this.sharedGeos) {
      g.dispose();
    }
    this.sharedGeos.clear();
    this.mergedGeos.clear();

    for (const m of this.sharedMats) {
      m.dispose();
    }
    this.sharedMats.clear();
    this.primaryMats.clear();
    this.prototypes.clear();
    this.loadPromise = null;
  }
}

export const scultaAssets = new ScultaAssetLibrary();

export function preloadScultaAssets(): Promise<void> {
  return scultaAssets.preload();
}
