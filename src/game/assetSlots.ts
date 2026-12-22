/**
 * Asset slots: every model or texture Astra adds at the paths in models/ASTRA_BRIEF.md replaces its
 * placeholder automatically. The build lists what exists (virtual:asset-manifest), so missing files
 * are never requested and the placeholder simply stays.
 *
 *   models/vehicles/<name>.glb          traffic cars
 *   models/props/<name>.glb             street props (tree, lamp, hydrant, crate, barrier, bench…)
 *   models/city/<district>/landmark.glb district landmarks (moving parts by node name)
 *   models/interiors/<kind>.glb         furniture in rooms
 *   textures/city/<style>_facade.png    building facades (brick, glass, industrial, harbor, velvet)
 */
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import manifest from 'virtual:asset-manifest';
import { LANDMARKS } from './landmarks';
import { litWindowsMap } from './atmosphere';
import { normalFromImage } from './visualPass';
import type { CityWorld } from './cityWorld';
import type { BuiltPlace } from './interiors';

const BASE = import.meta.env.BASE_URL;
const have = new Set(manifest);
export const hasAsset = (p: string) => have.has(p);

const cache = new Map<string, Promise<GLTF | null>>();
function loadGltf(p: string): Promise<GLTF | null> {
  let c = cache.get(p);
  if (!c) {
    c = new GLTFLoader().loadAsync(`${BASE}${p}`).catch(() => null);
    cache.set(p, c);
  }
  return c;
}

/** Box of an object's meshes in its own local space (ignores already-hidden parts). */
function localBox(obj: THREE.Object3D): THREE.Box3 {
  obj.updateWorldMatrix(true, true);
  const inv = obj.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || !m.geometry) return;
    m.geometry.computeBoundingBox();
    tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).applyMatrix4(inv);
    box.union(tmp);
  });
  return box;
}

/**
 * Hide a placeholder's parts and put the model in its place: same height, standing on the same floor,
 * centred on it, long side turned to match.
 */
function dress(holder: THREE.Object3D, src: THREE.Object3D, keep: (o: THREE.Object3D) => boolean = () => false): THREE.Object3D | null {
  const target = localBox(holder);
  if (target.isEmpty()) return null;
  const model = src.clone(true);
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  const mb = new THREE.Box3().setFromObject(model);
  const ts = target.getSize(new THREE.Vector3());
  const ms = mb.getSize(new THREE.Vector3());
  // turn 90° if the long sides disagree
  const pivot = new THREE.Group();
  if (ts.x > ts.z * 1.2 !== ms.x > ms.z * 1.2 && Math.abs(ts.x - ts.z) > 0.3 && Math.abs(ms.x - ms.z) > 0.3) {
    model.rotation.y = Math.PI / 2;
  }
  pivot.add(model);
  const rb = new THREE.Box3().setFromObject(pivot);
  const s = ts.y / Math.max(0.01, rb.max.y - rb.min.y);
  pivot.scale.setScalar(s);
  const c = target.getCenter(new THREE.Vector3());
  const rc = rb.getCenter(new THREE.Vector3());
  pivot.position.set(c.x - rc.x * s, target.min.y - rb.min.y * s, c.z - rc.z * s);
  for (const ch of holder.children) if (!keep(ch)) ch.visible = false;
  holder.add(pivot);
  return model;
}

/** Bake a model into instanced meshes placed at [x, z, yaw, scale] spots. */
function instanced(src: THREE.Object3D, height: number, spots: number[][]): THREE.Group {
  const out = new THREE.Group();
  const root = src.clone(true);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const s = height / Math.max(0.01, box.max.y - box.min.y);
  const c = box.getCenter(new THREE.Vector3());
  const base = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  const d = new THREE.Object3D();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.clone().applyMatrix4(base.clone().multiply(m.matrixWorld));
    let mat = m.material as THREE.MeshStandardMaterial;
    if (mat.name === 'glow') {
      mat = mat.clone();
      mat.emissive = new THREE.Color('#fde68a');
      mat.emissiveIntensity = 1.4;
    }
    const im = new THREE.InstancedMesh(geo, mat, spots.length);
    im.castShadow = true;
    spots.forEach(([x, z, yaw, sc], i) => {
      d.position.set(x, 0, z);
      d.rotation.set(0, yaw, 0);
      d.scale.setScalar(sc);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    });
    out.add(im);
  });
  return out;
}

const LANDMARK_DISTRICT: Record<string, string> = {
  clock_tower: 'brick',
  ferris_wheel: 'green',
  lighthouse: 'harbor',
  power_plant: 'rail',
  apex_tower: 'midtown',
  velvet_crown: 'velvet',
};

const TRAFFIC = ['sedan', 'taxi', 'van', 'sports_car', 'sedan', 'taxi', 'bus'];
const PROP_FILE: Record<string, string> = { lamp: 'lamp', hydrant: 'hydrant', crate: 'crate', barrier: 'barrier' };

export class AssetSlots {
  private spinners: { o: THREE.Object3D; axis: 'y' | 'z'; speed: number; counter?: THREE.Object3D }[] = [];
  private hands: THREE.Object3D[] = [];

  /** Swap in whatever Astra has delivered. Safe to call once at start; loads run in the background. */
  apply(city: CityWorld, places: BuiltPlace[]) {
    // ---- traffic
    const cars = TRAFFIC.filter((n) => have.has(`models/vehicles/${n}.glb`));
    if (cars.length) {
      city.traffic.forEach((t, i) => {
        void loadGltf(`models/vehicles/${cars[i % cars.length]}.glb`).then((g) => g && dress(t.mesh, g.scene));
      });
    }
    // parked / destructible street props
    for (const p of city.props) {
      const file = p.kind === 'vehicle' ? (cars.length ? `vehicles/${cars[p.id % cars.length]}` : null) : PROP_FILE[p.kind] ? `props/${PROP_FILE[p.kind]}` : null;
      if (!file || !have.has(`models/${file}.glb`)) continue;
      void loadGltf(`models/${file}.glb`).then((g) => g && !p.destroyed && dress(p.mesh, g.scene));
    }
    // instanced street trees and lamps
    const inst = (city.group.userData.instancedProps ?? city.group.children.find((c) => c.userData.instancedProps)?.userData.instancedProps ?? []) as {
      id: string;
      height: number;
      meshes: THREE.InstancedMesh[];
      spots: number[][];
    }[];
    for (const ip of inst) {
      const p = `models/props/${ip.id}.glb`;
      if (!have.has(p)) continue;
      void loadGltf(p).then((g) => {
        if (!g) return;
        const grp = instanced(g.scene, ip.height, ip.spots);
        // keep the lamp-head material for the night glow
        if (ip.id === 'lamp') grp.traverse((o) => ((o as THREE.Mesh).userData.lamp = true));
        for (const m of ip.meshes) m.visible = false;
        city.group.add(grp);
      });
    }

    // ---- landmarks
    for (const L of LANDMARKS) {
      const p = `models/city/${LANDMARK_DISTRICT[L.id]}/landmark.glb`;
      if (!have.has(p)) continue;
      const holder = city.group.children.find(
        (c) => Math.abs(c.position.x - L.x) < 0.5 && Math.abs(c.position.z - L.z) < 0.5 && c.children.length > 2,
      );
      if (!holder) continue;
      void loadGltf(p).then((g) => {
        if (!g) return;
        const m = dress(holder, g.scene);
        if (!m) return;
        m.traverse((o) => {
          const n = o.name.toLowerCase();
          if (n === 'wheel') this.spinners.push({ o, axis: 'z', speed: 0.08 });
          else if (n === 'crown') this.spinners.push({ o, axis: 'y', speed: 0.35 });
          else if (n === 'lamp') this.spinners.push({ o, axis: 'y', speed: 0.9 });
          else if (n.startsWith('hand_')) this.hands.push(o);
        });
        // cabins hang level
        const wheel = this.spinners.find((s) => s.o.name.toLowerCase() === 'wheel');
        if (wheel) m.traverse((o) => o.name.toLowerCase().startsWith('cabin_') && this.spinners.push({ o, axis: 'z', speed: 0, counter: wheel.o }));
      });
    }

    // ---- furniture
    for (const pl of places) {
      for (const fg of pl.group.children) {
        if (!fg.name.startsWith('furniture:')) continue;
        const p = `models/interiors/${fg.name.slice(10)}.glb`;
        if (!have.has(p)) continue;
        void loadGltf(p).then((g) => g && dress(fg, g.scene));
      }
    }

    // ---- facade textures (tagged materials, plus any other material drawing the same placeholder image)
    const styleOfImage = new Map<unknown, string>();
    city.group.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mat?.isMeshStandardMaterial && mat.name.startsWith('facade:') && mat.map) styleOfImage.set(mat.map.image, mat.name.slice(7));
    });
    const seen = new Set<THREE.Material>();
    city.group.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat?.isMeshStandardMaterial || seen.has(mat) || !mat.map) return;
      const style = styleOfImage.get(mat.map.image);
      if (!style) return;
      seen.add(mat);
      const p = `textures/city/${style}_facade.png`;
      if (!have.has(p)) return;
      new THREE.TextureLoader().load(`${BASE}${p}`, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        if (mat.map) tex.repeat.copy(mat.map.repeat);
        mat.map = tex;
        const night = `textures/city/${style}_facade_night.png`;
        if (have.has(night)) {
          new THREE.TextureLoader().load(`${BASE}${night}`, (em) => {
            em.colorSpace = THREE.SRGBColorSpace;
            em.wrapS = em.wrapT = THREE.RepeatWrapping;
            em.repeat.copy(tex.repeat);
            mat.emissiveMap = em;
            mat.needsUpdate = true;
          });
        } else if (mat.emissiveMap) {
          mat.emissiveMap = litWindowsMap(tex) ?? mat.emissiveMap;
        }
        // relief made from the new picture (replaced below if Astra sends a real normal map)
        const gen = normalFromImage(tex.image as HTMLImageElement);
        if (gen) {
          gen.wrapS = gen.wrapT = THREE.RepeatWrapping;
          gen.repeat.copy(tex.repeat);
        }
        mat.normalMap = gen;
        // Batch 8: relief and roughness for the facade
        for (const [suffix, apply] of [
          ['_normal', (t: THREE.Texture) => (mat.normalMap = t)],
          ['_orm', (t: THREE.Texture) => {
            mat.aoMap = mat.roughnessMap = mat.metalnessMap = t;
            mat.roughness = mat.metalness = 1;
          }],
        ] as const) {
          const extra = `textures/city/${style}_facade${suffix}.png`;
          if (!have.has(extra)) continue;
          new THREE.TextureLoader().load(`${BASE}${extra}`, (t) => {
            t.colorSpace = THREE.NoColorSpace;
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.repeat.copy(tex.repeat);
            apply(t);
            mat.needsUpdate = true;
          });
        }
        mat.needsUpdate = true;
      });
    });
  }

  update(dt: number, elapsed: number) {
    for (const s of this.spinners) {
      if (s.counter) s.o.rotation.z = -s.counter.rotation.z;
      else s.o.rotation[s.axis] += dt * s.speed;
    }
    for (const h of this.hands) h.rotation.z = -elapsed * (h.name.toLowerCase().includes('minute') ? 0.6 : 0.05);
  }
}
