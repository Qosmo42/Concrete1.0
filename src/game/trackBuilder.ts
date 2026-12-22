import * as THREE from 'three';
import type { TrackTextureSet } from './textures';
import type { SceneryProp, Track } from './types';

export interface SailboatAnim {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  baseY: number;
  phase: number;
  driftSpeed: number;
}

export interface BuiltTrack {
  group: THREE.Group;
  gantryLights: THREE.MeshStandardMaterial[];
  sailboats: SailboatAnim[];
  waterMesh: THREE.Mesh | null;
  dispose: () => void;
}

/**
 * Helper to create a clean upward-facing (+Y) ribbon BufferGeometry along track spline.
 * Winding verified: (currRight - currLeft) x (nextLeft - currLeft) points +Y.
 */
function buildRibbonGeometry(
  track: Track,
  innerOffsetFn: (i: number) => number,
  outerOffsetFn: (i: number) => number,
  yInner: number,
  yOuter: number,
  uScale: number,
  vSpacing: number,
  closed = true,
  segmentFilter?: (i: number) => boolean
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let vertCount = 0;
  const limit = closed ? n : n - 1;

  for (let i = 0; i < limit; i++) {
    if (segmentFilter && !segmentFilter(i)) continue;
    const j = (i + 1) % n;
    const s0 = samples[i];
    const s1 = samples[j];
    const in0 = innerOffsetFn(i);
    const out0 = outerOffsetFn(i);
    const in1 = innerOffsetFn(j);
    const out1 = outerOffsetFn(j);

    // Ensure "left" (smaller signed offset along right-normal) is first so cross product points +Y
    const l0 = Math.min(in0, out0);
    const r0 = Math.max(in0, out0);
    const l1 = Math.min(in1, out1);
    const r1 = Math.max(in1, out1);
    const yl0 = in0 <= out0 ? yInner : yOuter;
    const yr0 = in0 <= out0 ? yOuter : yInner;
    const yl1 = in1 <= out1 ? yInner : yOuter;
    const yr1 = in1 <= out1 ? yOuter : yInner;

    const p0x = s0.x + s0.rx * l0;
    const p0z = s0.z + s0.rz * l0;
    const p1x = s0.x + s0.rx * r0;
    const p1z = s0.z + s0.rz * r0;
    const p2x = s1.x + s1.rx * l1;
    const p2z = s1.z + s1.rz * l1;
    const p3x = s1.x + s1.rx * r1;
    const p3z = s1.z + s1.rz * r1;

    const v0 = (s0.s) / vSpacing;
    const v1 = (j === 0 ? track.totalLength : s1.s) / vSpacing;

    positions.push(
      p0x, yl0, p0z,
      p1x, yr0, p1z,
      p2x, yl1, p2z,
      p3x, yr1, p3z
    );
    uvs.push(
      0, v0 * uScale,
      1, v0 * uScale,
      0, v1 * uScale,
      1, v1 * uScale
    );
    // CCW facing +Y: (currLeft, currRight, nextLeft) & (currRight, nextRight, nextLeft)
    indices.push(
      vertCount + 0, vertCount + 1, vertCount + 2,
      vertCount + 1, vertCount + 3, vertCount + 2
    );
    vertCount += 4;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds continuous vertical guardrail walls along exact barrierHalfWidth physics offsets.
 */
function buildBarrierWall(
  track: Track,
  side: -1 | 1,
  wallHeight: number,
  colorA: string,
  colorB: string
): THREE.Mesh {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const y0 = -0.15;
  const y1 = wallHeight;
  let v = 0;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const s0 = samples[i];
    const s1 = samples[j];
    const off0 = side * s0.barrierHalfWidth;
    const off1 = side * s1.barrierHalfWidth;
    const x0 = s0.x + s0.rx * off0;
    const z0 = s0.z + s0.rz * off0;
    const x1 = s1.x + s1.rx * off1;
    const z1 = s1.z + s1.rz * off1;

    const col = Math.floor(i / 2) % 2 === 0 ? cA : cB;

    // Build both inner & outer visible faces via thickness strip so solid low-poly feel
    const thick = 0.55;
    const ox0 = s0.x + s0.rx * (off0 + side * thick);
    const oz0 = s0.z + s0.rz * (off0 + side * thick);
    const ox1 = s1.x + s1.rx * (off1 + side * thick);
    const oz1 = s1.z + s1.rz * (off1 + side * thick);

    // 4 quads (inner face, outer face, top cap) — 12 verts
    const pushQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number
    ) => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      for (let k = 0; k < 4; k++) colors.push(col.r, col.g, col.b);
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      v += 4;
    };

    if (side === 1) {
      // Inner face facing -right (toward track)
      pushQuad(x0, y0, z0, x0, y1, z0, x1, y0, z1, x1, y1, z1);
      // Outer face facing +right
      pushQuad(ox1, y0, oz1, ox1, y1, oz1, ox0, y0, oz0, ox0, y1, oz0);
      // Top cap facing +Y
      pushQuad(x0, y1, z0, ox0, y1, oz0, x1, y1, z1, ox1, y1, oz1);
    } else {
      // Inner face facing +right (toward track)
      pushQuad(x1, y0, z1, x1, y1, z1, x0, y0, z0, x0, y1, z0);
      // Outer face facing -right
      pushQuad(ox0, y0, oz0, ox0, y1, oz0, ox1, y0, oz1, ox1, y1, oz1);
      // Top cap facing +Y
      pushQuad(ox0, y1, oz0, x0, y1, z0, ox1, y1, oz1, x1, y1, z1);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.12,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTrackScene(track: Track, textures: TrackTextureSet): BuiltTrack {
  const group = new THREE.Group();
  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const regGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // 1. Broad low-poly surrounding terrain at y = -0.25 with gentle hills strictly outside road margin
  const terrainGeom = regGeom(new THREE.PlaneGeometry(980, 980, 56, 56));
  terrainGeom.rotateX(-Math.PI / 2);
  const tPos = terrainGeom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const px = tPos.getX(i);
    const pz = tPos.getZ(i);
    let y = -0.25;
    if (track.waterMinZ !== undefined && pz > track.waterMinZ - 2) {
      // Slope cleanly down into coastal bay
      const depth = Math.min(1.0, (pz - (track.waterMinZ - 2)) / 24);
      y = -0.25 - depth * 2.4;
    } else {
      // Compute rough distance to track corridor for flat trackbed
      let minDistSq = Infinity;
      for (let s = 0; s < track.samples.length; s += 4) {
        const sp = track.samples[s];
        const dx = px - sp.x;
        const dz = pz - sp.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDistSq) minDistSq = dSq;
      }
      const dist = Math.sqrt(minDistSq);
      const flatR = 32;
      if (dist > flatR) {
        const hillBlend = Math.min(1, (dist - flatR) / 95);
        const wave =
          Math.sin(px * 0.017) * Math.cos(pz * 0.015) * 9.5 +
          Math.sin((px + pz) * 0.009) * 6.0;
        const rise = Math.max(0, wave + (track.id === 'alpine' ? 5 : 2));
        y = -0.25 + rise * hillBlend * (track.id === 'tangerine' ? 1.15 : 0.85);
      }
    }
    tPos.setY(i, y);
  }
  terrainGeom.computeVertexNormals();
  const terrainMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.terrainMap,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeom, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Coastal bay water plane + sandy beach strip for Sunburst
  let waterMesh: THREE.Mesh | null = null;
  if (track.waterLevel !== null && track.waterMinZ !== undefined && textures.waterMap) {
    const sandGeom = regGeom(new THREE.PlaneGeometry(980, 34));
    sandGeom.rotateX(-Math.PI / 2);
    const sandMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xebd7ae,
        roughness: 0.95,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const sand = new THREE.Mesh(sandGeom, sandMat);
    sand.position.set(0, -0.22, track.waterMinZ - 8);
    sand.receiveShadow = true;
    group.add(sand);

    const waterGeom = regGeom(new THREE.PlaneGeometry(1100, 520));
    waterGeom.rotateX(-Math.PI / 2);
    const waterMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.waterMap,
        roughness: 0.22,
        metalness: 0.14,
        envMapIntensity: 1.2,
      })
    );
    waterMesh = new THREE.Mesh(waterGeom, waterMat);
    waterMesh.position.set(0, track.waterLevel, track.waterMinZ + 250);
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
  }

  // 2. Gravel runoff ribbon (slightly below road asphalt, out past barrierHalfWidth)
  const gravelGeom = regGeom(
    buildRibbonGeometry(
      track,
      (i) => -(track.samples[i].barrierHalfWidth + 1.8),
      (i) => track.samples[i].barrierHalfWidth + 1.8,
      -0.06,
      -0.06,
      1.0,
      12.0,
      true
    )
  );
  const gravelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gravelMap,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const gravelMesh = new THREE.Mesh(gravelGeom, gravelMat);
  gravelMesh.receiveShadow = true;
  group.add(gravelMesh);

  // 3. Road asphalt ribbon at y = 0.0
  const roadGeom = regGeom(
    buildRibbonGeometry(
      track,
      (i) => -track.samples[i].roadHalfWidth,
      (i) => track.samples[i].roadHalfWidth,
      0.0,
      0.0,
      1.0,
      18.0,
      true
    )
  );
  const roadMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphaltMap,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.06,
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeom, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 4. Raised sloped apex curbs (y = 0.02 inner -> 0.14 outer)
  const curbWidth = 1.65;
  const curbMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.curbMap,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const leftCurbGeom = regGeom(
    buildRibbonGeometry(
      track,
      (i) => -(track.samples[i].roadHalfWidth + curbWidth),
      (i) => -track.samples[i].roadHalfWidth + 0.15,
      0.13,
      0.02,
      1.0,
      6.0,
      true,
      (i) => track.samples[i].kerbSide === -1 || track.samples[i].kerbSide === 2
    )
  );
  const leftCurb = new THREE.Mesh(leftCurbGeom, curbMat);
  leftCurb.receiveShadow = true;
  group.add(leftCurb);

  const rightCurbGeom = regGeom(
    buildRibbonGeometry(
      track,
      (i) => track.samples[i].roadHalfWidth - 0.15,
      (i) => track.samples[i].roadHalfWidth + curbWidth,
      0.02,
      0.13,
      1.0,
      6.0,
      true,
      (i) => track.samples[i].kerbSide === 1 || track.samples[i].kerbSide === 2
    )
  );
  const rightCurb = new THREE.Mesh(rightCurbGeom, curbMat);
  rightCurb.receiveShadow = true;
  group.add(rightCurb);

  // 5. Painted markings: dashed centerline, checkered finish strip, starting grid boxes
  const dashMat = regMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(track.palette.roadLine),
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const dashGeom = regGeom(
    buildRibbonGeometry(
      track,
      () => -0.18,
      () => 0.18,
      0.026,
      0.026,
      1.0,
      6.0,
      true,
      (i) => i % 4 < 2
    )
  );
  group.add(new THREE.Mesh(dashGeom, dashMat));

  // Checkered start/finish line at s = 0
  const s0 = track.samples[0];
  const finishGeom = regGeom(new THREE.PlaneGeometry(s0.roadHalfWidth * 2, 4.4));
  finishGeom.rotateX(-Math.PI / 2);
  const finishMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.finishMap,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const finishMesh = new THREE.Mesh(finishGeom, finishMat);
  finishMesh.position.set(s0.x, 0.032, s0.z);
  finishMesh.rotation.y = Math.atan2(s0.tx, s0.tz);
  finishMesh.receiveShadow = true;
  group.add(finishMesh);

  // Starting grid boxes painted behind finish line
  const gridBoxGeom = regGeom(new THREE.PlaneGeometry(2.8, 0.35));
  gridBoxGeom.rotateX(-Math.PI / 2);
  const n = track.samples.length;
  for (let slot = 0; slot < 4; slot++) {
    const rowsBehind = Math.floor(slot / 2);
    const lat = slot === 0 ? -3.2 : slot % 2 === 0 ? -3.2 : 3.2;
    const idx = (n - Math.round((7.5 + rowsBehind * 8.2) / track.sampleSpacing)) % n;
    const sp = track.samples[idx];
    const bar = new THREE.Mesh(gridBoxGeom, dashMat);
    bar.position.set(sp.x + sp.rx * lat + sp.tx * 2.2, 0.031, sp.z + sp.rz * lat + sp.tz * 2.2);
    bar.rotation.y = Math.atan2(sp.tx, sp.tz);
    group.add(bar);
  }

  // 6. Animated chevron boost pads (matte graphic high-contrast so they never wash out under sun)
  const boostMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures.boostMap,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  for (const pad of track.boostPads) {
    const midS = (pad.sStart + pad.sEnd) * 0.5;
    const padLen = pad.sEnd - pad.sStart;
    const idx = Math.floor((midS / track.totalLength) * n) % n;
    const sp = track.samples[idx];
    const pGeom = regGeom(new THREE.PlaneGeometry(pad.width, padLen));
    pGeom.rotateX(-Math.PI / 2);
    pGeom.rotateY(Math.PI);
    const pMesh = new THREE.Mesh(pGeom, boostMat);
    pMesh.position.set(sp.x + sp.rx * pad.offset, 0.038, sp.z + sp.rz * pad.offset);
    pMesh.rotation.y = Math.atan2(sp.tx, sp.tz);
    group.add(pMesh);
  }

  // 7. Continuous guardrails at EXACT barrierHalfWidth physics offsets
  const wallLeft = buildBarrierWall(track, -1, 1.05, track.palette.barrierA, track.palette.barrierB);
  const wallRight = buildBarrierWall(track, 1, 1.05, track.palette.barrierA, track.palette.barrierB);
  geoms.push(wallLeft.geometry, wallRight.geometry);
  mats.push(wallLeft.material as THREE.Material, wallRight.material as THREE.Material);
  group.add(wallLeft, wallRight);

  // Corner chevron warning boards strictly outside outer barrier on sharp curves
  const signGeom = regGeom(new THREE.PlaneGeometry(3.4, 2.1));
  const signBackGeom = regGeom(new THREE.BoxGeometry(3.5, 2.2, 0.14));
  const signPostGeom = regGeom(new THREE.CylinderGeometry(0.11, 0.13, 2.8, 6));
  const signMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.chevronMap,
      roughness: 0.5,
    })
  );
  const darkMetalMat = regMat(new THREE.MeshStandardMaterial({ color: 0x1e242e, roughness: 0.65, metalness: 0.4 }));
  for (let i = 0; i < n; i += 6) {
    const sp = track.samples[i];
    if (Math.abs(sp.curvature) > 0.019) {
      const outSide = sp.curvature > 0 ? -1 : 1;
      const dist = sp.barrierHalfWidth + 1.4;
      const sx = sp.x + sp.rx * outSide * dist;
      const sz = sp.z + sp.rz * outSide * dist;
      const signGroup = new THREE.Group();
      signGroup.position.set(sx, 0, sz);
      // Face incoming traffic (roughly opposite tangent)
      signGroup.rotation.y = Math.atan2(-sp.tx, -sp.tz);
      const post = new THREE.Mesh(signPostGeom, darkMetalMat);
      post.position.y = 1.4;
      signGroup.add(post);
      const back = new THREE.Mesh(signBackGeom, darkMetalMat);
      back.position.set(0, 2.35, -0.09);
      signGroup.add(back);
      const face = new THREE.Mesh(signGeom, signMat);
      face.position.set(0, 2.35, 0.01);
      // Mirror chevron sign so arrow points into the turn from incoming traffic perspective
      if (sp.curvature > 0) face.scale.x = -1;
      signGroup.add(face);
      group.add(signGroup);
    }
  }

  // 8. Overhead Start/Finish Gantry Arch with 3D countdown signal lights
  const gantry = new THREE.Group();
  gantry.position.set(s0.x, 0, s0.z);
  gantry.rotation.y = Math.atan2(s0.tx, s0.tz);
  const span = s0.barrierHalfWidth * 2 + 1.2;
  const pillarGeom = regGeom(new THREE.BoxGeometry(1.15, 9.2, 1.15));
  for (const px of [-span * 0.5, span * 0.5]) {
    const pillar = new THREE.Mesh(pillarGeom, darkMetalMat);
    pillar.position.set(px, 4.6, 0);
    pillar.castShadow = true;
    gantry.add(pillar);
  }
  const beam = new THREE.Mesh(regGeom(new THREE.BoxGeometry(span + 1.2, 2.4, 1.3)), darkMetalMat);
  beam.position.set(0, 8.6, 0);
  beam.castShadow = true;
  gantry.add(beam);

  const bannerMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gantryBannerMap,
      roughness: 0.45,
    })
  );
  const bannerGeom = regGeom(new THREE.PlaneGeometry(span - 2.0, 2.6));
  const bannerFront = new THREE.Mesh(bannerGeom, bannerMat);
  bannerFront.position.set(0, 8.6, -0.68);
  bannerFront.rotation.y = Math.PI;
  gantry.add(bannerFront);
  const bannerBack = new THREE.Mesh(bannerGeom, bannerMat);
  bannerBack.position.set(0, 8.6, 0.68);
  gantry.add(bannerBack);

  // 3 countdown light pods mounted beneath banner facing starting grid (-Z)
  const gantryLights: THREE.MeshStandardMaterial[] = [];
  const podBox = new THREE.Mesh(regGeom(new THREE.BoxGeometry(4.8, 1.15, 0.55)), darkMetalMat);
  podBox.position.set(0, 6.75, -0.45);
  gantry.add(podBox);
  const lampGeom = regGeom(new THREE.CylinderGeometry(0.38, 0.38, 0.25, 16));
  lampGeom.rotateX(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const lMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a2a2e,
        emissive: 0x000000,
        emissiveIntensity: 0.0,
        roughness: 0.2,
      })
    );
    gantryLights.push(lMat);
    const lamp = new THREE.Mesh(lampGeom, lMat);
    // Ordered left-to-right from starting grid view (-X is right, +X is left)
    lamp.position.set(1.4 - i * 1.4, 6.75, -0.72);
    gantry.add(lamp);
  }
  group.add(gantry);

  // 9. Instanced scenery props (strictly outside barrier margin)
  const byKind = new Map<SceneryProp['kind'], SceneryProp[]>();
  for (const p of track.props) {
    const arr = byKind.get(p.kind);
    if (arr) arr.push(p);
    else byKind.set(p.kind, [p]);
  }

  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  const makeInstanced = (
    list: SceneryProp[],
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    yLocalOffset = 0,
    useColorTint = true,
    accentColor = false
  ) => {
    if (list.length === 0) return;
    regGeom(geom);
    regMat(mat);
    const im = new THREE.InstancedMesh(geom, mat, list.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      dummy.position.set(p.x, p.yOffset + yLocalOffset * p.scale, p.z);
      dummy.rotation.set(0, p.rotation, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if (useColorTint) {
        tmpCol.set(accentColor && p.accent ? p.accent : p.color);
        im.setColorAt(i, tmpCol);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  // Evergreen Pines (Alpine)
  const pines = byKind.get('pine') ?? [];
  if (pines.length > 0) {
    makeInstanced(
      pines,
      new THREE.CylinderGeometry(0.32, 0.52, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.92 }),
      true,
      1.6,
      false
    );
    makeInstanced(
      pines,
      new THREE.ConeGeometry(2.6, 5.2, 7),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      true,
      4.5,
      true
    );
    makeInstanced(
      pines,
      new THREE.ConeGeometry(1.85, 4.2, 7),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      false,
      7.1,
      true
    );
  }

  // Stone Pines (Sunburst coastal — sculpted layered umbrella puffs)
  const stonePines = byKind.get('stonepine') ?? [];
  if (stonePines.length > 0) {
    makeInstanced(
      stonePines,
      new THREE.CylinderGeometry(0.30, 0.56, 5.4, 7),
      new THREE.MeshStandardMaterial({ color: 0x7b563b, roughness: 0.92 }),
      true,
      2.7,
      false
    );
    const crownG = new THREE.DodecahedronGeometry(3.2, 0);
    crownG.scale(1.25, 0.48, 1.25);
    makeInstanced(
      stonePines,
      crownG,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      true,
      5.7,
      true
    );
    const crownTopG = new THREE.DodecahedronGeometry(2.1, 0);
    crownTopG.scale(1.2, 0.45, 1.2);
    makeInstanced(
      stonePines,
      crownTopG,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      false,
      6.7,
      true
    );
  }

  // Palms (Sunburst bayfront — slender trunks with radiating low-poly fronds)
  const palms = byKind.get('palm') ?? [];
  if (palms.length > 0) {
    makeInstanced(
      palms,
      new THREE.CylinderGeometry(0.20, 0.40, 6.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x9c7a54, roughness: 0.9 }),
      true,
      3.2,
      false
    );
    const frondAG = new THREE.BoxGeometry(5.6, 0.24, 1.05);
    makeInstanced(
      palms,
      frondAG,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }),
      true,
      6.35,
      true
    );
    const frondBG = new THREE.BoxGeometry(1.05, 0.24, 5.6);
    makeInstanced(
      palms,
      frondBG,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }),
      false,
      6.42,
      true
    );
    const palmCore = new THREE.DodecahedronGeometry(0.95, 0);
    palmCore.scale(1.2, 0.72, 1.2);
    makeInstanced(
      palms,
      palmCore,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }),
      false,
      6.55,
      true
    );
  }

  // Cacti (Tangerine desert)
  const cacti = byKind.get('cactus') ?? [];
  if (cacti.length > 0) {
    makeInstanced(
      cacti,
      new THREE.CylinderGeometry(0.45, 0.55, 4.4, 7),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      true,
      2.2,
      true
    );
    makeInstanced(
      cacti,
      new THREE.BoxGeometry(2.4, 0.55, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      false,
      2.8,
      true
    );
  }

  // Scrub bushes
  const scrubs = byKind.get('scrub') ?? [];
  if (scrubs.length > 0) {
    makeInstanced(
      scrubs,
      new THREE.DodecahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
      false,
      0.55,
      true
    );
  }

  // Boulders
  const boulders = byKind.get('boulder') ?? [];
  if (boulders.length > 0) {
    const bg = new THREE.DodecahedronGeometry(1.9, 0);
    bg.scale(1.25, 0.8, 1.0);
    makeInstanced(
      boulders,
      bg,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }),
      true,
      0.7,
      true
    );
  }

  // Desert Mesas
  const mesas = byKind.get('mesa') ?? [];
  if (mesas.length > 0) {
    makeInstanced(
      mesas,
      new THREE.CylinderGeometry(12, 22, 26, 7),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }),
      false,
      11.5,
      true
    );
  }

  // Snow-capped Alpine Peaks
  const peaks = byKind.get('peak') ?? [];
  if (peaks.length > 0) {
    makeInstanced(
      peaks,
      new THREE.ConeGeometry(28, 52, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
      false,
      24,
      true
    );
    makeInstanced(
      peaks,
      new THREE.ConeGeometry(12.2, 23, 6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.84 }),
      false,
      39,
      false
    );
  }

  // Wooden Alpine Chalets
  const chalets = byKind.get('chalet') ?? [];
  if (chalets.length > 0) {
    makeInstanced(
      chalets,
      new THREE.BoxGeometry(6.8, 4.2, 5.2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }),
      true,
      2.1,
      true
    );
    const roofG = new THREE.ConeGeometry(5.6, 3.2, 4);
    roofG.rotateY(Math.PI / 4);
    makeInstanced(
      chalets,
      roofG,
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }),
      true,
      5.5,
      false
    );
  }

  // Beach Umbrellas (Sunburst)
  const umbrellas = byKind.get('umbrella') ?? [];
  if (umbrellas.length > 0) {
    makeInstanced(
      umbrellas,
      new THREE.CylinderGeometry(0.12, 0.12, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.6 }),
      false,
      1.6,
      false
    );
    makeInstanced(
      umbrellas,
      new THREE.ConeGeometry(2.6, 0.95, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }),
      true,
      3.1,
      true
    );
  }

  // Corner Tire Stacks
  const tireStacks = byKind.get('tirestack') ?? [];
  if (tireStacks.length > 0) {
    makeInstanced(
      tireStacks,
      new THREE.CylinderGeometry(0.85, 0.85, 1.35, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      true,
      0.68,
      true
    );
  }

  // Striped red/cream grandstand awnings (Riviera Coast)
  const awnings = byKind.get('awning') ?? [];
  if (awnings.length > 0) {
    const canopyG = regGeom(new THREE.BoxGeometry(10.5, 0.45, 5.2));
    canopyG.rotateX(0.18);
    const canopyMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.awningMap,
        roughness: 0.72,
      })
    );
    const postG = regGeom(new THREE.CylinderGeometry(0.16, 0.18, 4.6, 6));
    const postMat = regMat(new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.6 }));
    const deckG = regGeom(new THREE.BoxGeometry(10.0, 1.5, 4.4));
    const deckMat = regMat(new THREE.MeshStandardMaterial({ color: 0xdfd6c3, roughness: 0.88 }));

    for (const p of awnings) {
      const ag = new THREE.Group();
      ag.position.set(p.x, p.yOffset, p.z);
      ag.rotation.y = p.rotation;
      const deck = new THREE.Mesh(deckG, deckMat);
      deck.position.set(0, 0.75, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      ag.add(deck);
      for (const px of [-4.4, 4.4]) {
        for (const pz of [-2.0, 2.0]) {
          const post = new THREE.Mesh(postG, postMat);
          post.position.set(px, 2.4, pz);
          ag.add(post);
        }
      }
      const roof = new THREE.Mesh(canopyG, canopyMat);
      roof.position.set(0, 4.7, 0);
      roof.castShadow = true;
      ag.add(roof);
      group.add(ag);
    }
  }

  // Terracotta bollards (Riviera Coast)
  const bollards = byKind.get('bollard') ?? [];
  if (bollards.length > 0) {
    makeInstanced(
      bollards,
      new THREE.CylinderGeometry(0.28, 0.36, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }),
      true,
      0.6,
      true
    );
    makeInstanced(
      bollards,
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.75 }),
      false,
      1.25,
      false
    );
  }

  // Fluttering triangular pennants (Riviera Coast)
  const pennants = byKind.get('pennant') ?? [];
  if (pennants.length > 0) {
    makeInstanced(
      pennants,
      new THREE.CylinderGeometry(0.08, 0.11, 5.2, 6),
      new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.55 }),
      true,
      2.6,
      false
    );
    const flagG = new THREE.ConeGeometry(0.95, 2.4, 3);
    flagG.rotateZ(-Math.PI / 2);
    flagG.translate(1.2, 0, 0);
    makeInstanced(
      pennants,
      flagG,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 }),
      false,
      4.5,
      true
    );
  }

  // Desert Agave clusters (Tangerine Canyon)
  const agaves = byKind.get('agave') ?? [];
  if (agaves.length > 0) {
    const bladeA = new THREE.ConeGeometry(0.65, 2.1, 4);
    bladeA.scale(1.0, 1.0, 0.45);
    makeInstanced(
      agaves,
      bladeA,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }),
      false,
      0.9,
      true
    );
    const bladeB = new THREE.ConeGeometry(0.95, 1.4, 5);
    bladeB.scale(1.3, 0.8, 1.3);
    makeInstanced(
      agaves,
      bladeB,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }),
      false,
      0.55,
      true
    );
  }

  // Timber route markers (Tangerine Canyon)
  const markers = byKind.get('marker') ?? [];
  if (markers.length > 0) {
    makeInstanced(
      markers,
      new THREE.BoxGeometry(0.32, 2.1, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
      true,
      1.05,
      true
    );
    makeInstanced(
      markers,
      new THREE.BoxGeometry(0.38, 0.48, 0.38),
      new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.55 }),
      false,
      1.85,
      false
    );
  }

  // Animated offshore sailboats for Sunburst bay
  const sailboats: SailboatAnim[] = [];
  const boatProps = byKind.get('sailboat') ?? [];
  if (boatProps.length > 0) {
    const hullG = regGeom(new THREE.BoxGeometry(2.6, 1.1, 6.2));
    const mastG = regGeom(new THREE.CylinderGeometry(0.1, 0.12, 6.8, 6));
    const sailG = regGeom(new THREE.ConeGeometry(2.2, 5.8, 3));
    sailG.scale(0.16, 1, 1);
    const hullMat = regMat(new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.48 }));
    const mastMat = regMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }));

    boatProps.forEach((p, idx) => {
      const bg = new THREE.Group();
      bg.position.set(p.x, p.yOffset, p.z);
      bg.rotation.y = p.rotation;
      const hull = new THREE.Mesh(hullG, hullMat);
      hull.position.y = 0.35;
      bg.add(hull);
      const mast = new THREE.Mesh(mastG, mastMat);
      mast.position.set(0, 3.8, 0.2);
      bg.add(mast);
      const sailMat = regMat(
        new THREE.MeshStandardMaterial({ color: p.accent ?? 0xe6392e, roughness: 0.65 })
      );
      const sail = new THREE.Mesh(sailG, sailMat);
      sail.position.set(0, 4.1, -0.5);
      bg.add(sail);
      bg.scale.setScalar(p.scale);
      group.add(bg);
      sailboats.push({
        group: bg,
        baseX: p.x,
        baseZ: p.z,
        baseY: p.yOffset,
        phase: idx * 1.3,
        driftSpeed: 1.6 + (idx % 3) * 0.7,
      });
    });
  }

  return {
    group,
    gantryLights,
    sailboats,
    waterMesh,
    dispose: () => {
      for (const g of geoms) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
