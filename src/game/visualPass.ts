/**
 * Visual quality pass: surface relief (normal maps), grounded buildings (grime + contact shade),
 * and the slots for Astra's Batch 8 files (sky, ground textures, normal/ORM maps, base grime).
 * Everything here is cheap enough for phones: textures are made once at load, grime is 2 draw calls.
 */
import * as THREE from 'three';
import { hasAsset } from './assetSlots';
import type { BuildingCollider } from './cityWorld';

const BASE = import.meta.env.BASE_URL;

// ---------------------------------------------------------------------------
// Normal maps from the city's painted (canvas) textures
// ---------------------------------------------------------------------------

const normalCache = new Map<CanvasImageSource, THREE.CanvasTexture | null>();

/** Height = brightness; dark gaps (mortar, seams, window frames) read as grooves. */
function normalFromCanvas(src: HTMLCanvasElement, strength = 2.2): THREE.CanvasTexture | null {
  const w = src.width;
  const h = src.height;
  if (!w || !h || w * h > 1024 * 1024) return null;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const at = (x: number, y: number) => lum[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const o = (y * w + x) * 4;
      img.data[o] = (-dx / len) * 127 + 128;
      img.data[o + 1] = (dy / len) * 127 + 128;
      img.data[o + 2] = (1 / len) * 127 + 128;
      img.data[o + 3] = 255;
    }
  octx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Same relief for a loaded picture (Astra's facades when he sends no normal map). */
export function normalFromImage(img: CanvasImageSource & { width: number; height: number }): THREE.CanvasTexture | null {
  if (!img.width) return null;
  const c = document.createElement('canvas');
  const scale = Math.min(1, 512 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return normalFromCanvas(c);
}

function copyTransform(from: THREE.Texture, to: THREE.Texture) {
  to.wrapS = from.wrapS;
  to.wrapT = from.wrapT;
  to.repeat.copy(from.repeat);
  to.offset.copy(from.offset);
  to.center.copy(from.center);
  to.rotation = from.rotation;
  to.anisotropy = from.anisotropy;
  to.needsUpdate = true;
}

/** Give every painted city surface some relief, so light rakes across bricks, planks and slabs. */
export function addSurfaceDetail(root: THREE.Object3D) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const sm = m as THREE.MeshStandardMaterial;
      if (!sm.isMeshStandardMaterial || seen.has(sm) || sm.normalMap || !sm.map) continue;
      seen.add(sm);
      const img = sm.map.image as HTMLCanvasElement | undefined;
      if (!(img instanceof HTMLCanvasElement)) continue;
      if (!normalCache.has(img)) normalCache.set(img, normalFromCanvas(img));
      const base = normalCache.get(img);
      if (!base) continue;
      const n = base.clone();
      copyTransform(sm.map, n);
      sm.normalMap = n;
      sm.normalScale.set(0.9, 0.9);
      sm.needsUpdate = true;
    }
  });
}

/** Painted lawn: mottled greens and blade speckles instead of one flat colour (tile = 4 m). */
export function grassTexture(repeatX: number, repeatY: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4c8f3c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const tone = Math.random() < 0.5 ? 'rgba(98,150,60,0.35)' : 'rgba(46,96,44,0.35)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 20 + Math.random() * 50;
    for (const ox of [-256, 0, 256])
      for (const oy of [-256, 0, 256]) {
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.scale(r, r);
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
  }
  for (let i = 0; i < 2600; i++) {
    const l = 38 + Math.random() * 30;
    ctx.fillStyle = `hsla(${95 + Math.random() * 25}, 45%, ${l}%, ${0.35 + Math.random() * 0.4})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 2 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}

// ---------------------------------------------------------------------------
// Grounding: grime at the foot of every building + soft contact shade on the pavement
// ---------------------------------------------------------------------------

function grimeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(20,16,12,0.62)');
  g.addColorStop(0.18, 'rgba(25,20,16,0.38)');
  g.addColorStop(0.55, 'rgba(30,25,20,0.12)');
  g.addColorStop(1, 'rgba(30,25,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  // streaks and splashes
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256;
    const len = 10 + Math.random() * 60;
    ctx.fillStyle = `rgba(18,14,10,${0.05 + Math.random() * 0.12})`;
    ctx.fillRect(x, 128 - len, 1 + Math.random() * 3, len);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function contactTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  // dark in the middle (under the building), fading out ~2 m past the walls
  const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const dx = Math.max(0, Math.abs(x - 63.5) - 40) / 24;
      const dy = Math.max(0, Math.abs(y - 63.5) - 40) / 24;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 2) * 0.55;
      const o = (y * 128 + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 8;
      img.data[o + 3] = a * 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function addBuildingGrounding(colliders: BuildingCollider[], group: THREE.Object3D) {
  const blds = colliders.filter((b) => b.height > 4 && b.maxX - b.minX > 3 && b.maxZ - b.minZ > 3);
  if (!blds.length) return null;
  const grimeMat = new THREE.MeshBasicMaterial({ map: grimeTexture(), transparent: true, depthWrite: false, fog: true });
  // open box: 4 walls, 3 m high, sitting a hair outside the facade
  const walls = new THREE.BoxGeometry(1, 1, 1);
  walls.translate(0, 0.5, 0);
  // drop top and bottom faces (indices 8..15 in BoxGeometry's group order: +x,-x,+y,-y,+z,-z)
  const idx = walls.index!.array as ArrayLike<number>;
  const keep: number[] = [];
  for (let f = 0; f < 6; f++) if (f !== 2 && f !== 3) for (let i = 0; i < 6; i++) keep.push(idx[f * 6 + i]);
  walls.setIndex(keep);
  walls.clearGroups();
  const grime = new THREE.InstancedMesh(walls, grimeMat, blds.length);
  const contact = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, fog: true }),
    blds.length,
  );
  const d = new THREE.Object3D();
  blds.forEach((b, i) => {
    const w = b.maxX - b.minX;
    const l = b.maxZ - b.minZ;
    d.position.set((b.minX + b.maxX) / 2, 0.02, (b.minZ + b.maxZ) / 2);
    d.scale.set(w + 0.06, Math.min(3.2, b.height), l + 0.06);
    d.updateMatrix();
    grime.setMatrixAt(i, d.matrix);
    d.position.y = 0.05;
    d.scale.set(w * 1.6 + 5, 1, l * 1.6 + 5);
    d.updateMatrix();
    contact.setMatrixAt(i, d.matrix);
  });
  grime.renderOrder = 1;
  contact.renderOrder = 1;
  grime.frustumCulled = false;
  contact.frustumCulled = false;
  group.add(grime, contact);
  // Astra's grime replaces the painted one
  if (hasAsset('textures/city/base_grime.png')) {
    new THREE.TextureLoader().load(`${BASE}textures/city/base_grime.png`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      grimeMat.map = t;
      grimeMat.needsUpdate = true;
    });
  }
  return { grime, contact };
}

// ---------------------------------------------------------------------------
// Astra's Batch 8 slots
// ---------------------------------------------------------------------------

const loader = new THREE.TextureLoader();
function loadTex(path: string, color: boolean): Promise<THREE.Texture | null> {
  if (!hasAsset(path)) return Promise.resolve(null);
  return loader
    .loadAsync(`${BASE}${path}`)
    .then((t) => {
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    })
    .catch(() => null);
}

/** Swap a painted texture's picture for Astra's (every material using it updates), plus its normal/ORM maps. */
export async function applyTextureSlot(root: THREE.Object3D, painted: THREE.Texture, basePath: string) {
  const [map, normal, orm] = await Promise.all([
    loadTex(`${basePath}.png`, true),
    loadTex(`${basePath}_normal.png`, false),
    loadTex(`${basePath}_orm.png`, false),
  ]);
  if (!map && !normal && !orm) return;
  if (map) {
    painted.source = map.source;
    painted.needsUpdate = true;
  }
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const sm = m as THREE.MeshStandardMaterial;
      if (!sm.isMeshStandardMaterial || !sm.map || sm.map.source !== painted.source) continue;
      if (normal) {
        const n = normal.clone();
        copyTransform(sm.map, n);
        sm.normalMap = n;
      }
      if (orm) {
        const t = orm.clone();
        copyTransform(sm.map, t);
        sm.aoMap = t;
        sm.roughnessMap = t;
        sm.metalnessMap = t;
        sm.roughness = 1;
        sm.metalness = 1;
      }
      sm.needsUpdate = true;
    }
  });
}

export interface SkyTextures {
  day: THREE.Texture | null;
  sunset: THREE.Texture | null;
  night: THREE.Texture | null;
}

export async function loadSkyTextures(): Promise<SkyTextures> {
  const [day, sunset, night] = await Promise.all(
    ['day', 'sunset', 'night'].map((n) => {
      const p = `textures/sky/sky_${n}.jpg`;
      if (!hasAsset(p)) return Promise.resolve(null);
      return loader
        .loadAsync(`${BASE}${p}`)
        .then((t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          return t as THREE.Texture;
        })
        .catch(() => null);
    }),
  );
  return { day, sunset, night };
}

/** Distant skyline cards in a ring beyond the city (Astra's skyline_N.png). */
export function addSkylineCards(scene: THREE.Object3D) {
  const files = [1, 2, 3].map((i) => `textures/sky/skyline_${i}.png`).filter(hasAsset);
  if (!files.length) return;
  const ring = new THREE.Group();
  files.forEach((f, fi) => {
    loader.load(`${BASE}${f}`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: true, depthWrite: false, side: THREE.DoubleSide });
      for (let k = 0; k < 4; k++) {
        const a = ((fi * 4 + k) / (files.length * 4)) * Math.PI * 2;
        const card = new THREE.Mesh(new THREE.PlaneGeometry(260, 65), mat);
        card.position.set(Math.sin(a) * 270, 26, Math.cos(a) * 270 - 20);
        card.lookAt(0, 26, -20);
        ring.add(card);
      }
    });
  });
  scene.add(ring);
}
