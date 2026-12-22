import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getDistrictAt } from '../data/districts';
import type { DistrictId } from '../types/game';
import type { BuildingCollider, CivilianEntity, TrafficCar } from './cityWorld';
import type { CityTextures } from './textures';

/**
 * Grows the hand-made downtown into a dense, broad city:
 * a street grid out to ±180 m, procedural blocks styled per district (merged into a few
 * draw calls for phones), a skyline ring on the horizon, street trees and lamps,
 * extra traffic and pedestrians.
 */

export const CITY_RADIUS = 180;
const SHORE_Z = 58;

interface Ctx {
  group: THREE.Group;
  colliders: BuildingCollider[];
  roads: { x: number; z: number; w: number; d: number }[];
  traffic: TrafficCar[];
  civilians: CivilianEntity[];
  rand: () => number;
  textures: CityTextures;
  /** circles nothing may be built on (NPCs, doors, quest spots) */
  protectedSpots: { x: number; z: number; r: number }[];
  buildCivilian: (rand: () => number) => {
    root: THREE.Group;
    leftLeg: THREE.Object3D;
    rightLeg: THREE.Object3D;
    leftArm: THREE.Object3D;
    rightArm: THREE.Object3D;
  };
}

type Style = 'brick' | 'glass' | 'industrial' | 'harbor' | 'velvet';

const STYLE_BY_DISTRICT: Record<DistrictId, Style> = {
  brick_quarter: 'brick',
  midtown: 'glass',
  rail_yard: 'industrial',
  harborfront: 'harbor',
  meridian_green: 'brick',
  velvet_row: 'velvet',
};

/** Box whose UVs repeat the facade texture every tileW × tileH metres. */
function facadeBox(w: number, h: number, d: number, tileW: number, tileH: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [0, 0],
    [0, 0],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      const [fw, fh] = dims[f];
      if (fw === 0) uv.setXY(i, 0.02, 0.02); // roof/floor: flat colour from a texture corner
      else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(fw / tileW)), uv.getY(i) * Math.max(1, Math.round(fh / tileH)));
    }
  }
  return g;
}

function velvetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a1b3d';
  g.fillRect(0, 0, 128, 128);
  const cols = ['#f472b6', '#22d3ee', '#facc15', '#1e1b2e'];
  for (let y = 10; y < 120; y += 30) {
    for (let x = 10; x < 120; x += 28) {
      g.fillStyle = cols[(x + y) % 4];
      g.fillRect(x, y, 16, 18);
    }
  }
  g.fillStyle = '#ec4899';
  g.fillRect(0, 0, 128, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function expandCity(ctx: Ctx) {
  const { group, colliders, roads, rand, textures } = ctx;
  const R = CITY_RADIUS;

  // ------------------------------------------------------------------ ground
  const groundTex = textures.plazaTileMap.clone();
  groundTex.repeat.set(48, 32);
  groundTex.needsUpdate = true;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * R + 40, R + SHORE_Z + 40),
    new THREE.MeshStandardMaterial({ map: groundTex, color: '#d6d3d1', roughness: 0.9 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, (SHORE_Z + 8 - R - 20) / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // ------------------------------------------------------------------ roads
  const newRoads: { x: number; z: number; len: number; axis: 'x' | 'z' }[] = [];
  const ns = (x: number, z0: number, z1: number) => newRoads.push({ x, z: (z0 + z1) / 2, len: z1 - z0, axis: 'z' });
  const ew = (z: number, x0: number, x1: number) => newRoads.push({ x: (x0 + x1) / 2, z, len: x1 - x0, axis: 'x' });
  for (const z of [-26, 14, 36]) {
    ew(z, -R, -84);
    ew(z, 84, R);
  }
  ew(-92, -R, R);
  ew(-138, -R, R);
  ns(-48, -R, -70);
  ns(32, -R, -71);
  for (const x of [-100, -148, 90, 138]) ns(x, -R, SHORE_Z);

  const roadGeos: THREE.BufferGeometry[] = [];
  const lineGeos: THREE.BufferGeometry[] = [];
  for (const r of newRoads) {
    const g = new THREE.PlaneGeometry(10.5, r.len);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (r.len / 12));
    g.rotateX(-Math.PI / 2);
    if (r.axis === 'x') g.rotateY(Math.PI / 2);
    g.translate(r.x, r.axis === 'x' ? 0.05 : 0.045, r.z);
    roadGeos.push(g);
    // sidewalk curb strips
    for (const side of [-1, 1]) {
      const curb = new THREE.BoxGeometry(r.axis === 'x' ? r.len : 0.4, 0.16, r.axis === 'x' ? 0.4 : r.len);
      curb.translate(r.x + (r.axis === 'z' ? side * 5.45 : 0), 0.08, r.z + (r.axis === 'x' ? side * 5.45 : 0));
      lineGeos.push(curb);
    }
    roads.push({ x: r.x, z: r.z, w: r.axis === 'x' ? r.len : 10.5, d: r.axis === 'x' ? 10.5 : r.len });
  }
  const asphalt = textures.asphaltMap.clone();
  asphalt.repeat.set(1, 1);
  asphalt.needsUpdate = true;
  const roadMesh = new THREE.Mesh(mergeGeometries(roadGeos), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.85 }));
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  const curbMesh = new THREE.Mesh(mergeGeometries(lineGeos), new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.8 }));
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // ------------------------------------------------------------------ lots
  const isRoad = (x: number, z: number, hw: number, hd: number, pad: number) =>
    roads.some((r) => Math.abs(x - r.x) < hw + r.w / 2 + pad && Math.abs(z - r.z) < hd + r.d / 2 + pad);
  const isBuilt = (x: number, z: number, hw: number, hd: number, pad: number) =>
    colliders.some((b) => x + hw + pad > b.minX && x - hw - pad < b.maxX && z + hd + pad > b.minZ && z - hd - pad < b.maxZ);
  const isProtected = (x: number, z: number, hw: number, hd: number) =>
    ctx.protectedSpots.some((p) => Math.abs(x - p.x) < hw + p.r && Math.abs(z - p.z) < hd + p.r);
  const inPark = (x: number, z: number) => x > -44 && x < 46 && z > -88 && z < -28;
  const nearPlaza = (x: number, z: number) => Math.hypot(x, z) < 20;

  const geos: Record<Style, THREE.BufferGeometry[]> = { brick: [], glass: [], industrial: [], harbor: [], velvet: [] };
  const roofGeos: THREE.BufferGeometry[] = [];
  const neonGeos: THREE.BufferGeometry[] = [];
  const awningGeos: THREE.BufferGeometry[] = [];
  const TILE: Record<Style, [number, number]> = {
    brick: [7, 7],
    glass: [9, 14],
    industrial: [8, 8],
    harbor: [6, 4],
    velvet: [6, 6],
  };

  const place = (x: number, z: number, w: number, d: number) => {
    const district = getDistrictAt(x, z);
    const style = STYLE_BY_DISTRICT[district.id];
    let h: number;
    switch (style) {
      case 'glass':
        h = 22 + rand() * 46;
        break;
      case 'industrial':
        h = 7 + rand() * 8;
        break;
      case 'harbor':
        h = 6 + rand() * 5;
        break;
      case 'velvet':
        h = 10 + rand() * 18;
        break;
      default:
        h = 8 + rand() * 9;
    }
    // further from the centre → taller skyline in midtown, lower elsewhere
    if (style === 'glass' && Math.hypot(x, z) > 120) h *= 0.8;
    const [tw, th] = TILE[style];
    const g = facadeBox(w, h, d, tw, th);
    g.translate(x, h / 2, z);
    geos[style].push(g);

    // roof cap + rooftop clutter
    const cap = new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4);
    cap.translate(x, h + 0.2, z);
    roofGeos.push(cap);
    if (rand() < 0.6) {
      const ac = new THREE.BoxGeometry(1.6, 1.0, 1.2);
      ac.translate(x + (rand() - 0.5) * (w - 3), h + 0.9, z + (rand() - 0.5) * (d - 3));
      roofGeos.push(ac);
    }
    if (style === 'brick' && rand() < 0.35) {
      const tank = new THREE.CylinderGeometry(1.1, 1.1, 2.0, 8);
      tank.translate(x + w * 0.2, h + 2.4, z - d * 0.2);
      roofGeos.push(tank);
      const cone = new THREE.ConeGeometry(1.25, 0.9, 8);
      cone.translate(x + w * 0.2, h + 3.85, z - d * 0.2);
      roofGeos.push(cone);
    }
    if (style === 'glass' && h > 40) {
      const crown = facadeBox(w * 0.6, h * 0.2, d * 0.6, tw, th);
      crown.translate(x, h + h * 0.1, z);
      geos.glass.push(crown);
      h *= 1.2;
    }
    if (style === 'velvet') {
      const sign = new THREE.BoxGeometry(Math.min(w * 0.7, 6), 1.2, 0.3);
      sign.translate(x, 4 + rand() * 4, z + d / 2 + 0.2);
      neonGeos.push(sign);
      const sign2 = new THREE.BoxGeometry(0.3, 4, 1.4);
      sign2.translate(x + w / 2 + 0.2, h * 0.6, z);
      neonGeos.push(sign2);
    }
    if (style === 'brick' && rand() < 0.5) {
      const aw = new THREE.BoxGeometry(w * 0.7, 0.25, 1.6);
      aw.translate(x, 3.1, z + d / 2 + 0.8);
      awningGeos.push(aw);
    }
    colliders.push({ minX: x - w / 2 - 0.35, maxX: x + w / 2 + 0.35, minZ: z - d / 2 - 0.35, maxZ: z + d / 2 + 0.35, height: h + 1 });
  };

  // Fill every city block: rows of buildings along both streets of the block, so
  // each street gets a continuous facade like a real downtown.
  const xs = [-R, -148, -100, -48, 32, 90, 138, R];
  const zs = [-R, -138, -92, -26, 14, 36, SHORE_Z];
  const GAP = 5.25 + 2.6; // half road + sidewalk
  const tryLot = (x: number, z: number, w: number, d: number) => {
    const hw = w / 2;
    const hd = d / 2;
    if (z + hd > SHORE_Z - 4) return;
    if (inPark(x, z) || nearPlaza(x, z)) return;
    if (isRoad(x, z, hw, hd, 2.0)) return;
    if (isBuilt(x, z, hw, hd, 1.2)) return;
    if (isProtected(x, z, hw, hd)) return;
    place(x, z, w, d);
  };
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const bx0 = xs[i] + (i === 0 ? 4 : GAP);
      const bx1 = xs[i + 1] - (i + 1 === xs.length - 1 ? 4 : GAP);
      const bz0 = zs[j] + (j === 0 ? 4 : GAP);
      const bz1 = zs[j + 1] - GAP;
      const bw = bx1 - bx0;
      const bd = bz1 - bz0;
      if (bw < 8 || bd < 8) continue;
      const depth = Math.min(bd >= 26 ? 12 : bd, 9 + rand() * 5);
      const rows = bd >= depth * 2 + 3 ? [bz0 + depth / 2, bz1 - depth / 2] : [(bz0 + bz1) / 2];
      for (const rz of rows) {
        let x = bx0;
        while (x < bx1 - 6) {
          const w = Math.min(bx1 - x, 8 + rand() * 7);
          if (w < 6) break;
          tryLot(x + w / 2, rz, w - 0.6, rows.length === 1 ? Math.min(bd, depth) : depth);
          x += w + (rand() < 0.15 ? 4 : 0.6); // the odd alley
        }
      }
      // fill what's left inside the block
      for (let fx = bx0 + 6; fx < bx1 - 5; fx += 12) {
        for (let fz = bz0 + 6; fz < bz1 - 5; fz += 12) {
          tryLot(fx + (rand() - 0.5) * 2, fz + (rand() - 0.5) * 2, 9 + rand() * 3, 9 + rand() * 3);
        }
      }
      // a column of buildings down the long sides of wide blocks
      if (bd > 40 && bw > 24) {
        for (const cx of [bx0 + 6, bx1 - 6]) {
          let z = bz0 + depth + 2;
          while (z < bz1 - depth - 8) {
            const d = 9 + rand() * 5;
            tryLot(cx, z + d / 2, 11, d - 0.6);
            z += d + 0.6;
          }
        }
      }
    }
  }

  const styleMat: Record<Style, THREE.Material> = {
    brick: new THREE.MeshStandardMaterial({ map: repeatable(textures.brickFacadeMap), roughness: 0.78 }),
    glass: new THREE.MeshStandardMaterial({ map: repeatable(textures.glassTowerMap), roughness: 0.3, metalness: 0.4 }),
    industrial: new THREE.MeshStandardMaterial({ map: repeatable(textures.industrialMetalMap), roughness: 0.55, metalness: 0.45 }),
    harbor: new THREE.MeshStandardMaterial({ map: repeatable(textures.harborWoodMap), color: '#7dd3fc', roughness: 0.7 }),
    velvet: new THREE.MeshStandardMaterial({ map: velvetTexture(), roughness: 0.5, emissive: '#ffffff', emissiveMap: velvetTexture(), emissiveIntensity: 0.35 }),
  };
  (Object.keys(geos) as Style[]).forEach((st) => {
    if (!geos[st].length) return;
    styleMat[st].name = `facade:${st}`;
    const m = new THREE.Mesh(mergeGeometries(geos[st]), styleMat[st]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });
  if (roofGeos.length) {
    const roofs = new THREE.Mesh(mergeGeometries(roofGeos.map(stripToBasic)), new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.8 }));
    roofs.castShadow = true;
    group.add(roofs);
  }
  if (neonGeos.length) {
    group.add(new THREE.Mesh(mergeGeometries(neonGeos), new THREE.MeshStandardMaterial({ color: '#f472b6', emissive: '#ec4899', emissiveIntensity: 1.6 })));
  }
  if (awningGeos.length) {
    group.add(new THREE.Mesh(mergeGeometries(awningGeos), new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.7 })));
  }

  // ------------------------------------------------------------------ skyline ring (no collision)
  const skyGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    const rr = R + 30 + rand() * 40;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr - 40;
    if (z > SHORE_Z + 20) continue; // keep the sea open to the south
    const w = 14 + rand() * 16;
    const h = 30 + rand() * 90;
    const g = facadeBox(w, h, w, 9, 14);
    g.translate(x, h / 2, z);
    skyGeos.push(g);
  }
  const sky = new THREE.Mesh(
    mergeGeometries(skyGeos),
    new THREE.MeshStandardMaterial({ map: repeatable(textures.glassTowerMap), color: '#7d8bb8', roughness: 0.6, fog: true, name: 'skyline' }),
  );
  group.add(sky);

  // ------------------------------------------------------------------ street trees and lamps
  const treeSpots: [number, number][] = [];
  const lampSpots: [number, number, number][] = [];
  for (const r of newRoads) {
    const n = Math.floor(r.len / 13);
    for (let i = 0; i < n; i++) {
      const t = -r.len / 2 + 6 + i * 13;
      for (const side of [-1, 1]) {
        const x = r.axis === 'z' ? r.x + side * 7 : r.x + t;
        const z = r.axis === 'z' ? r.z + t : r.z + side * 7;
        if (z > SHORE_Z - 2 || isBuilt(x, z, 0.6, 0.6, 0.4)) continue;
        if (isRoad(x, z, 0.3, 0.3, 0)) continue;
        if (i % 2 === 0) treeSpots.push([x, z]);
        else lampSpots.push([x, z, r.axis === 'z' ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : side > 0 ? Math.PI : 0]);
      }
    }
  }
  const dummy = new THREE.Object3D();
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.28, 2.4, 6), new THREE.MeshStandardMaterial({ color: '#78350f' }), treeSpots.length);
  const crown = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.5, 0), new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.85 }), treeSpots.length);
  crown.castShadow = true;
  treeSpots.forEach(([x, z], i) => {
    const s = 0.85 + rand() * 0.35;
    dummy.position.set(x, 1.2 * s, z);
    dummy.scale.setScalar(s);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 3.1 * s, z);
    dummy.updateMatrix();
    crown.setMatrixAt(i, dummy.matrix);
  });
  group.add(trunk, crown);

  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 6), new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5 }), lampSpots.length);
  const head = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.5, 0.18, 1.1),
    new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#fde68a', emissiveIntensity: 0.8 }),
    lampSpots.length,
  );
  lampSpots.forEach(([x, z, yaw], i) => {
    dummy.scale.setScalar(1);
    dummy.rotation.set(0, yaw, 0);
    dummy.position.set(x, 2.5, z);
    dummy.updateMatrix();
    pole.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x + Math.sin(yaw) * 0.5, 5, z + Math.cos(yaw) * 0.5);
    dummy.updateMatrix();
    head.setMatrixAt(i, dummy.matrix);
  });
  group.add(pole, head);
  // spots for Astra's props/tree.glb (assetSlots swaps these instanced placeholders)
  group.userData.instancedProps = [
    { id: 'tree', height: 4.6, meshes: [trunk, crown], spots: treeSpots.map(([x, z], i) => [x, z, i * 2.4, 1]) },
    { id: 'lamp', height: 5.1, meshes: [pole, head], spots: lampSpots.map(([x, z, yaw]) => [x, z, yaw, 1]) },
  ];


  // ------------------------------------------------------------------ traffic on the new streets
  const carColors = ['#ef4444', '#f8fafc', '#0ea5e9', '#22c55e', '#facc15', '#1e293b', '#a855f7', '#f97316', '#64748b', '#14b8a6'];
  const carRoutes: { axis: 'x' | 'z'; lane: number; dir: 1 | -1; min: number; max: number }[] = [
    { axis: 'x', lane: -94.2, dir: 1, min: -R, max: R },
    { axis: 'x', lane: -89.8, dir: -1, min: -R, max: R },
    { axis: 'x', lane: -140.2, dir: 1, min: -R, max: R },
    { axis: 'x', lane: -135.8, dir: -1, min: -R, max: R },
    { axis: 'z', lane: -102.2, dir: 1, min: -R, max: SHORE_Z },
    { axis: 'z', lane: -97.8, dir: -1, min: -R, max: SHORE_Z },
    { axis: 'z', lane: 87.8, dir: 1, min: -R, max: SHORE_Z },
    { axis: 'z', lane: 92.2, dir: -1, min: -R, max: SHORE_Z },
    { axis: 'z', lane: 135.8, dir: 1, min: -R, max: SHORE_Z },
    { axis: 'z', lane: -145.8, dir: -1, min: -R, max: SHORE_Z },
  ];
  const bodyGeo = new THREE.BoxGeometry(1.85, 0.7, 3.6);
  const cabinGeo = new THREE.BoxGeometry(1.55, 0.58, 1.85);
  const cabinMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.5 });
  carRoutes.forEach((cr, idx) => {
    for (let k = 0; k < 2; k++) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: carColors[(idx * 2 + k) % carColors.length], roughness: 0.32, metalness: 0.42 }));
      body.position.y = 0.55;
      body.castShadow = true;
      const cabin = new THREE.Mesh(cabinGeo, cabinMat);
      cabin.position.set(0, 1.12, -0.15);
      car.add(body, cabin);
      const t = cr.min + ((k + rand()) / 2) * (cr.max - cr.min);
      if (cr.axis === 'x') {
        car.position.set(t, 0.05, cr.lane);
        car.rotation.y = cr.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        car.position.set(cr.lane, 0.05, t);
        car.rotation.y = cr.dir > 0 ? 0 : Math.PI;
      }
      group.add(car);
      ctx.traffic.push({ mesh: car, axis: cr.axis, laneCoord: cr.lane, direction: cr.dir, speed: 11 + rand() * 4, limit: R, min: cr.min, max: cr.max });
    }
  });

  // ------------------------------------------------------------------ more people on the sidewalks
  let added = 0;
  for (const r of newRoads) {
    if (added >= 36) break;
    const n = Math.max(1, Math.floor(r.len / 70));
    for (let i = 0; i < n && added < 36; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const t0 = -r.len / 2 + rand() * r.len * 0.6;
      const t1 = t0 + 14 + rand() * 20;
      const a = r.axis === 'z' ? new THREE.Vector3(r.x + side * 6.6, 0, r.z + t0) : new THREE.Vector3(r.x + t0, 0, r.z + side * 6.6);
      const b = r.axis === 'z' ? new THREE.Vector3(r.x + side * 6.6, 0, r.z + t1) : new THREE.Vector3(r.x + t1, 0, r.z + side * 6.6);
      if (a.z > SHORE_Z - 2 || b.z > SHORE_Z - 2) continue;
      const built = ctx.buildCivilian(rand);
      built.root.position.copy(a);
      group.add(built.root);
      ctx.civilians.push({
        mesh: built.root,
        leftLeg: built.leftLeg,
        rightLeg: built.rightLeg,
        leftArm: built.leftArm,
        rightArm: built.rightArm,
        position: a.clone(),
        waypointA: a,
        waypointB: b,
        goingToB: true,
        speed: 2 + rand(),
        phase: rand() * Math.PI * 2,
        cheerTimer: 0,
        fleeTimer: 0,
      });
      added++;
    }
  }
}

function repeatable(t: THREE.Texture): THREE.Texture {
  const c = t.clone();
  c.wrapS = c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(1, 1);
  c.needsUpdate = true;
  return c;
}

/** Cylinders/cones and boxes share position/normal/uv; drop anything else so they merge. */
function stripToBasic(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
  return ng;
}
