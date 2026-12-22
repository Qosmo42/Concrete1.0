import * as THREE from 'three';
import type { BuildingCollider } from './cityWorld';

/**
 * One tall, recognisable landmark per district, so you can find your way by
 * sight. Each sits in the middle of a city block in the outer ring.
 */
export interface LandmarkDef {
  id: string;
  name: string;
  x: number;
  z: number;
  /** half-size of the ground footprint kept free of other buildings */
  r: number;
}

export const LANDMARKS: LandmarkDef[] = [
  { id: 'clock_tower', name: 'Clock Tower', x: -124, z: 25, r: 7 },
  { id: 'velvet_crown', name: 'Velvet Crown Casino', x: -124, z: -59, r: 13 },
  { id: 'apex_tower', name: 'Apex Tower', x: -74, z: -115, r: 10 },
  { id: 'ferris_wheel', name: 'Sky Wheel', x: -8, z: -115, r: 14 },
  { id: 'power_plant', name: 'Power Plant', x: 114, z: -59, r: 14 },
  { id: 'lighthouse', name: 'Lighthouse', x: 159, z: 47, r: 6 },
];

export interface BuiltLandmarks {
  update: (dt: number, elapsed: number) => void;
}

const mat = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...extra });

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(rt: number, rb: number, h: number, m: THREE.Material, seg = 12, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

export function buildLandmarks(group: THREE.Group, colliders: BuildingCollider[]): BuiltLandmarks {
  const byId = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
  const solid = (x: number, z: number, w: number, d: number, h: number) =>
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, height: h });

  // --- Clock Tower (Old Brick Quarter) -----------------------------------
  {
    const L = byId.clock_tower;
    const g = new THREE.Group();
    g.position.set(L.x, 0, L.z);
    const brick = mat('#9a3412');
    const stone = mat('#e7e5e4');
    g.add(box(9, 2, 9, stone, 0, 1, 0));
    g.add(box(7, 30, 7, brick, 0, 17, 0));
    g.add(box(8, 1, 8, stone, 0, 32.5, 0));
    g.add(box(6.4, 6, 6.4, brick, 0, 36, 0));
    // clock faces on four sides
    const face = new THREE.MeshStandardMaterial({ color: '#fefce8', emissive: '#fde68a', emissiveIntensity: 0.35 });
    const hand = mat('#1c1917');
    const hands: THREE.Object3D[] = [];
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Group();
      side.rotation.y = (i * Math.PI) / 2;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), face);
      disc.position.set(0, 36, 3.22);
      side.add(disc);
      const h = new THREE.Group();
      h.position.set(0, 36, 3.28);
      h.add(box(0.25, 1.9, 0.05, hand, 0, 0.8, 0));
      const m2 = box(0.18, 1.4, 0.05, hand, 0, 0.6, 0);
      m2.rotation.z = 0;
      const hourPivot = new THREE.Group();
      hourPivot.add(m2);
      hourPivot.rotation.z = -1.9;
      h.add(hourPivot);
      side.add(h);
      hands.push(h);
      g.add(side);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 8, 4), mat('#14532d'));
    roof.position.y = 43;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);
    group.add(g);
    solid(L.x, L.z, 7.6, 7.6, 46);
    (g.userData as { hands: THREE.Object3D[] }).hands = hands;
  }

  // --- Velvet Crown Casino (The Velvet Row) ------------------------------
  let crown: THREE.Group;
  const neon: THREE.MeshStandardMaterial[] = [];
  {
    const L = byId.velvet_crown;
    const g = new THREE.Group();
    g.position.set(L.x, 0, L.z);
    const body = mat('#3b0764', { roughness: 0.4 });
    const gold = mat('#eab308', { metalness: 0.6, roughness: 0.3 });
    g.add(box(24, 14, 20, body, 0, 7, 0));
    g.add(box(25, 0.8, 21, gold, 0, 14.4, 0));
    g.add(box(14, 10, 12, body, 0, 19.8, 0));
    // entrance canopy facing the road at +z
    g.add(box(10, 0.5, 1.4, gold, 0, 6.2, 10.7));
    g.add(box(3.2, 4.2, 0.3, mat('#1e1b4b'), 0, 2.1, 10.15));
    // neon bands
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshStandardMaterial({ color: '#f472b6', emissive: '#ec4899', emissiveIntensity: 1.4 });
      neon.push(m);
      g.add(box(24.4, 0.4, 20.4, m, 0, 3 + i * 4, 0));
    }
    // the crown on top
    crown = new THREE.Group();
    crown.position.y = 25;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4, 3, 16, 1, true), gold);
    ring.position.y = 1.5;
    crown.add(ring);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.4, 4), gold);
      spike.position.set(Math.cos(a) * 4.3, 4.6, Math.sin(a) * 4.3);
      crown.add(spike);
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.6),
        new THREE.MeshStandardMaterial({ color: '#f0abfc', emissive: '#d946ef', emissiveIntensity: 1.2 }),
      );
      gem.position.set(Math.cos(a) * 4.3, 6.6, Math.sin(a) * 4.3);
      crown.add(gem);
    }
    g.add(crown);
    group.add(g);
    solid(L.x, L.z, 24.2, 20.2, 30);
  }

  // --- Apex Tower (Midtown) ----------------------------------------------
  let beacon: THREE.MeshStandardMaterial;
  {
    const L = byId.apex_tower;
    const g = new THREE.Group();
    g.position.set(L.x, 0, L.z);
    const glass = mat('#0ea5e9', { metalness: 0.5, roughness: 0.15 });
    const frame = mat('#e2e8f0', { metalness: 0.4, roughness: 0.4 });
    const tiers = [
      { w: 16, h: 38 },
      { w: 13, h: 30 },
      { w: 10, h: 22 },
    ];
    let y = 0;
    for (const t of tiers) {
      g.add(box(t.w, t.h, t.w, glass, 0, y + t.h / 2, 0));
      g.add(box(t.w + 0.4, 0.8, t.w + 0.4, frame, 0, y + t.h, 0));
      // vertical fins
      for (const s of [-1, 1]) {
        g.add(box(0.5, t.h, 0.5, frame, (s * t.w) / 2, y + t.h / 2, t.w / 2));
        g.add(box(0.5, t.h, 0.5, frame, (s * t.w) / 2, y + t.h / 2, -t.w / 2));
      }
      y += t.h;
    }
    // the big "A" crown and spire
    g.add(cyl(0.4, 1.2, 22, frame, 8, 0, y + 11, 0));
    beacon = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 2 });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), beacon);
    tip.position.y = y + 22.6;
    g.add(tip);
    group.add(g);
    solid(L.x, L.z, 16.4, 16.4, 112);
  }

  // --- Sky Wheel (Meridian Green) ----------------------------------------
  let wheel: THREE.Group;
  const cabins: THREE.Object3D[] = [];
  {
    const L = byId.ferris_wheel;
    const g = new THREE.Group();
    g.position.set(L.x, 0, L.z);
    const steel = mat('#f8fafc', { metalness: 0.3 });
    const R = 15;
    const hubY = R + 3;
    // A-frame legs on both sides of the wheel
    for (const sz of [-1.6, 1.6]) {
      for (const sx of [-1, 1]) {
        const leg = box(0.7, hubY + 1, 0.7, steel);
        leg.position.set(sx * 4.6, hubY / 2, sz);
        leg.rotation.z = sx * 0.25;
        g.add(leg);
      }
    }
    g.add(box(4, 0.6, 6, mat('#475569'), 0, 0.3, 0));
    wheel = new THREE.Group();
    wheel.position.y = hubY;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.35, 6, 48), steel);
    wheel.add(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.2, 6, 32), steel);
    wheel.add(rim2);
    const colors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const spoke = box(0.18, R, 0.18, steel);
      spoke.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, 0);
      spoke.rotation.z = a - Math.PI / 2;
      wheel.add(spoke);
      const cabin = new THREE.Group();
      cabin.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      const pod = box(1.8, 1.6, 1.8, mat(colors[i % colors.length]));
      pod.position.y = -1.1;
      cabin.add(pod);
      wheel.add(cabin);
      cabins.push(cabin);
    }
    g.add(wheel);
    // lawn around it
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(L.r + 2, 24), mat('#4ade80'));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = 0.03;
    lawn.receiveShadow = true;
    g.add(lawn);
    group.add(g);
    solid(L.x, L.z, 10, 4.6, hubY + R + 2);
  }

  // --- Power Plant (Rail Yard) -------------------------------------------
  const smoke: { mesh: THREE.Mesh; base: THREE.Vector3; t: number }[] = [];
  {
    const L = byId.power_plant;
    const g = new THREE.Group();
    g.position.set(L.x, 0, L.z);
    const concrete = mat('#a8a29e');
    const red = mat('#b91c1c');
    g.add(box(22, 10, 14, concrete, 0, 5, 4));
    g.add(box(22.4, 0.6, 14.4, mat('#57534e'), 0, 10.2, 4));
    const smokeMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', transparent: true, opacity: 0.55, depthWrite: false });
    for (const sx of [-7, 0, 7]) {
      g.add(cyl(1.6, 2.4, 40, concrete, 14, sx, 20, -6));
      for (const band of [28, 36]) g.add(cyl(1.75, 1.75, 1.6, red, 14, sx, band, -6));
      for (let k = 0; k < 4; k++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8, 0), smokeMat);
        const base = new THREE.Vector3(L.x + sx, 41, L.z - 6);
        puff.position.copy(base);
        group.add(puff);
        smoke.push({ mesh: puff, base, t: k / 4 });
      }
    }
    group.add(g);
    solid(L.x, L.z + 4, 22.4, 14.4, 11);
    for (const sx of [-7, 0, 7]) solid(L.x + sx, L.z - 6, 4.8, 4.8, 41);
  }

  // --- Lighthouse (Harborfront) ------------------------------------------
  let lamp: THREE.Group;
  {
    const L = byId.lighthouse;
    const g = new THREE.Group();
    g.position.set(L.x, 0, L.z);
    const white = mat('#f8fafc');
    const red = mat('#dc2626');
    g.add(cyl(5, 5.6, 1.2, mat('#78716c'), 12, 0, 0.6, 0));
    const stripes = 5;
    for (let i = 0; i < stripes; i++) {
      const h = 5;
      const r0 = 3 - i * 0.25;
      g.add(cyl(r0 - 0.25, r0, h, i % 2 ? red : white, 14, 0, 1.2 + h / 2 + i * h, 0));
    }
    const topY = 1.2 + stripes * 5;
    g.add(cyl(2.4, 2.4, 0.5, mat('#1f2937'), 14, 0, topY + 0.25, 0));
    const glassM = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.6 });
    g.add(cyl(1.7, 1.7, 2.6, glassM, 12, 0, topY + 1.8, 0));
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.4, 12), red);
    cap.position.y = topY + 4.3;
    g.add(cap);
    lamp = new THREE.Group();
    lamp.position.y = topY + 1.8;
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3, 30, 12, 1, true), beamMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 15;
    lamp.add(beam);
    g.add(lamp);
    group.add(g);
    solid(L.x, L.z, 6, 6, topY + 5);
  }

  const clockHands = (group.children.find((c) => (c.userData as { hands?: unknown }).hands)?.userData as {
    hands: THREE.Object3D[];
  }).hands;

  return {
    update(dt, elapsed) {
      wheel.rotation.z += dt * 0.08;
      for (const c of cabins) c.rotation.z = -wheel.rotation.z;
      crown.rotation.y += dt * 0.35;
      lamp.rotation.y += dt * 0.9;
      for (const h of clockHands) h.rotation.z = -elapsed * 0.05;
      const pulse = 0.9 + Math.sin(elapsed * 3) * 0.6;
      neon.forEach((m, i) => (m.emissiveIntensity = 0.8 + Math.max(0, Math.sin(elapsed * 2.4 + i * 1.3)) * 1.2));
      beacon.emissiveIntensity = 1.2 + pulse;
      for (const s of smoke) {
        s.t = (s.t + dt * 0.12) % 1;
        s.mesh.position.set(s.base.x + s.t * 6, s.base.y + s.t * 14, s.base.z + s.t * 2);
        s.mesh.scale.setScalar(0.6 + s.t * 2.2);
      }
    },
  };
}
