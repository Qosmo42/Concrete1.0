/**
 * Hero customisation pieces for Astra's rigged hero: uniforms (Classic / Armored / Stealth), mask, cloak.
 * Built in code and measured from the model itself, so they fit all three body types.
 * If Astra adds real meshes (outfit_armored, outfit_stealth, a "mask" node, att_cloak.glb) those win.
 */
import * as THREE from 'three';
import type { HeroUniform } from '../types/game';

export interface GearLook {
  uniform: HeroUniform;
  mask: boolean;
  cloak: boolean;
  primary: string;
  secondary: string;
  accent: string;
  powered: boolean;
}

export interface GearRig {
  /** swings with movement */
  cloakPivot: THREE.Object3D | null;
}

const v = () => new THREE.Vector3();

/** Vertices of the body (world space, bind pose) inside a height band */
function band(meshes: THREE.Mesh[], y0: number, y1: number, cx = 0, halfW = Infinity) {
  const box = new THREE.Box3();
  const p = v();
  let n = 0;
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (p.y < y0 || p.y > y1 || Math.abs(p.x - cx) > halfW) continue;
      box.expandByPoint(p);
      n++;
    }
  }
  return n ? box : null;
}

/** Attach obj to a bone so it sits at worldPos, upright in the model's frame (bind pose). */
function attachAt(bone: THREE.Object3D, obj: THREE.Object3D, worldPos: THREE.Vector3, rootQuat: THREE.Quaternion) {
  bone.updateWorldMatrix(true, false);
  const want = new THREE.Matrix4().compose(worldPos, rootQuat, new THREE.Vector3(1, 1, 1));
  const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(want);
  // a holder takes the bone-space transform, so the piece keeps its own tilt and scale
  const holder = new THREE.Group();
  local.decompose(holder.position, holder.quaternion, holder.scale);
  holder.add(obj);
  bone.add(holder);
}

export function buildHeroGear(
  body: THREE.Object3D,
  bones: Map<string, THREE.Object3D>,
  look: GearLook,
): GearRig {
  const rig: GearRig = { cloakPivot: null };
  body.updateWorldMatrix(true, true);
  const rootQuat = new THREE.Quaternion();
  body.getWorldQuaternion(rootQuat);
  const S = new THREE.Vector3();
  body.getWorldScale(S);
  const k = S.y; // gear is sized in metres of the final hero

  const meshes: THREE.Mesh[] = [];
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.visible && !/^outfit_courier/.test(m.name)) meshes.push(m);
  });
  const wp = (name: string) => {
    const b = bones.get(name);
    if (!b) return null;
    b.updateWorldMatrix(true, false);
    return b.getWorldPosition(v());
  };
  const head = wp('Head');
  const head0 = wp('Head');
  // top of the head: the highest point of the body above the Head bone (hair included, so trim a little)
  const crown = head0 ? band(meshes, head0.y, 99, head0.x, 0.15 * k) : null;
  const top = crown && head0 ? new THREE.Vector3(head0.x, head0.y + (crown.max.y - head0.y) * 0.9, head0.z) : null;
  const neck = wp('Neck');
  const spine2 = wp('Spine2');
  const hips = wp('Hips');

  const suit = new THREE.Color(look.primary);
  const trim = new THREE.Color(look.secondary);
  const glow = new THREE.Color(look.powered ? look.accent : '#64748b');
  const mat = (c: THREE.Color, metal = 0.1, rough = 0.6) => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough });
  const glowMat = () => new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: look.powered ? 1.1 : 0 });

  // ---------------- Mask: a domino band across the eyes, with glowing lenses
  if (look.mask && head && top && bones.get('Head')) {
    const h = top.y - head.y;
    const eyeY = head.y + h * 0.3;
    const b = band(meshes, eyeY - 0.015 * k, eyeY + 0.015 * k, head.x, 0.16 * k);
    if (b) {
      const c = b.getCenter(v());
      const rx = (b.max.x - b.min.x) / 2;
      const rz = (b.max.z - b.min.z) / 2;
      const g = new THREE.Group();
      const geo = new THREE.SphereGeometry(1, 28, 4, Math.PI / 2 - 1.75, 3.5, Math.PI / 2 - 0.28, 0.56);
      const strip = new THREE.Mesh(geo, mat(trim.clone().multiplyScalar(0.55), 0.2, 0.45));
      (strip.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      strip.scale.set(rx * 1.08, 0.085 * k, rz * 1.1);
      g.add(strip);
      for (const sx of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), glowMat());
        const x = sx * rx * 0.36;
        const z = rz * 1.1 * Math.sqrt(1 - 0.36 * 0.36);
        lens.position.set(x, 0.002 * k, z);
        lens.scale.set(0.026 * k, 0.012 * k, 0.006 * k);
        lens.rotation.y = Math.atan2(x, z);
        g.add(lens);
      }
      attachAt(bones.get('Head')!, g, new THREE.Vector3(c.x, eyeY, c.z), rootQuat);
    }
  }

  // Torso measurements (shoulders, back, chest)
  // only the torso: arms in the bind pose would widen it
  const chestBand = spine2 ? band(meshes, spine2.y - 0.04 * k, spine2.y + 0.06 * k, spine2.x, 0.2 * k) : null;

  // ---------------- Cloak: hangs from the shoulders, swings when you move
  if (look.cloak && neck && chestBand && bones.get('Spine2')) {
    const shoulderW = Math.min(chestBand.max.x - chestBand.min.x, 0.62 * k);
    const knee = wp('LeftLeg');
    const len = knee ? Math.max(0.6 * k, neck.y - knee.y) : 0.9 * k;
    const backZ = chestBand.min.z - 0.03 * k;
    const cols = 8;
    const rows = 10;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const w = shoulderW * (0.62 + 0.5 * t);
      for (let c = 0; c <= cols; c++) {
        const s = c / cols - 0.5;
        const x = s * w;
        // edges wrap forward around the body, the hem falls slightly back
        pos.push(x, -t * len, s * s * 0.18 * k * (1 + t) - t * 0.05 * k);
      }
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: trim, roughness: 0.85, side: THREE.DoubleSide }));
    cloth.castShadow = true;
    // a clasp at each shoulder in your glow colour
    const pivot = new THREE.Group();
    pivot.add(cloth);
    for (const sx of [-1, 1]) {
      const clasp = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * k, 0.03 * k, 0.015 * k, 12), glowMat());
      clasp.rotation.x = Math.PI / 2;
      clasp.position.set(sx * shoulderW * 0.3, -0.02 * k, 0.012 * k);
      pivot.add(clasp);
    }
    attachAt(bones.get('Spine2')!, pivot, new THREE.Vector3((chestBand.min.x + chestBand.max.x) / 2, neck.y - 0.02 * k, backZ), rootQuat);
    rig.cloakPivot = pivot;
  }

  // ---------------- Uniforms
  if (look.uniform === 'armored' && chestBand && spine2 && bones.get('Spine2')) {
    const w = (chestBand.max.x - chestBand.min.x) * 0.72;
    const cx = (chestBand.min.x + chestBand.max.x) / 2;
    const plateMat = mat(trim.clone().lerp(new THREE.Color('#cbd5e1'), 0.35), 0.65, 0.3);
    const plate = new THREE.Group();
    const chest = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24 * k, 0.05 * k), plateMat);
    plate.add(chest);
    const ab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.12 * k, 0.04 * k), plateMat);
    ab.position.y = -0.19 * k;
    ab.position.z = -0.012 * k;
    plate.add(ab);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * k, 0.035 * k, 0.012 * k, 6), glowMat());
    core.rotation.x = Math.PI / 2;
    core.position.z = 0.03 * k;
    plate.add(core);
    attachAt(bones.get('Spine2')!, plate, new THREE.Vector3(cx, spine2.y + 0.01 * k, chestBand.max.z + 0.005 * k), rootQuat);
    // shoulder pads
    for (const side of ['Left', 'Right']) {
      const arm = wp(`${side}Arm`);
      const bone = bones.get(`${side}Arm`);
      if (!arm || !bone) continue;
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.085 * k, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), plateMat);
      pad.scale.set(1.15, 0.75, 1);
      attachAt(bone, pad, arm.clone().add(new THREE.Vector3(0, 0.03 * k, 0)), rootQuat);
    }
    // shin guards
    for (const side of ['Left', 'Right']) {
      const knee = wp(`${side}Leg`);
      const foot = wp(`${side}Foot`);
      const bone = bones.get(`${side}Leg`);
      if (!knee || !foot || !bone) continue;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.1 * k, (knee.y - foot.y) * 0.75, 0.035 * k), plateMat);
      attachAt(bone, guard, new THREE.Vector3(knee.x, (knee.y + foot.y) / 2 + 0.03 * k, knee.z + 0.065 * k), rootQuat);
    }
  }

  if ((look.uniform === 'stealth' || look.uniform === 'armored') && hips && bones.get('Hips')) {
    const hb = band(meshes, hips.y - 0.02 * k, hips.y + 0.05 * k, hips.x, 0.22 * k);
    if (hb) {
      const c = hb.getCenter(v());
      const rx = (hb.max.x - hb.min.x) / 2;
      const rz = (hb.max.z - hb.min.z) / 2;
      const belt = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.055 * k, 24, 1, true), mat(new THREE.Color('#111827'), 0.2, 0.7));
      (ring.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      ring.scale.set(rx * 1.06, 1, rz * 1.1);
      belt.add(ring);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07 * k, 0.05 * k, 0.015 * k), glowMat());
      buckle.position.z = rz * 1.1;
      belt.add(buckle);
      if (look.uniform === 'stealth') {
        for (const a of [-1.2, -0.7, 0.7, 1.2]) {
          const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.06 * k, 0.07 * k, 0.04 * k), mat(new THREE.Color('#1f2937'), 0.1, 0.8));
          pouch.position.set(Math.sin(a) * rx * 1.12, -0.01 * k, Math.cos(a) * rz * 1.14);
          pouch.rotation.y = a;
          belt.add(pouch);
        }
      }
      attachAt(bones.get('Hips')!, belt, new THREE.Vector3(c.x, hips.y + 0.015 * k, c.z), rootQuat);
    }
  }

  if (look.uniform === 'stealth' && chestBand && spine2 && bones.get('Spine2')) {
    // diagonal strap across the chest
    const w = chestBand.max.x - chestBand.min.x;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045 * k, w * 1.05, 0.02 * k), mat(new THREE.Color('#111827'), 0.2, 0.7));
    strap.rotation.z = 0.75;
    attachAt(bones.get('Spine2')!, strap, new THREE.Vector3((chestBand.min.x + chestBand.max.x) / 2, spine2.y - 0.02 * k, chestBand.max.z + 0.008 * k), rootQuat);
  }

  return rig;
}

/** Stealth suits are dark and matte; the colours you picked become the trim. */
export function uniformColors(uniform: HeroUniform, primary: string, secondary: string) {
  if (uniform !== 'stealth') return { primary, secondary };
  const p = new THREE.Color(primary).lerp(new THREE.Color('#0b1020'), 0.72);
  return { primary: `#${p.getHexString()}`, secondary };
}
