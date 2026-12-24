import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 街景物件原型（StreetscapeProps）
 *
 * 沿人行道按节奏摆放的长椅、花箱、矮柱，用于让街道“有人气、有细节”。
 * 每种物件拆成少量部件（每个部件一个合并几何 + 一个材质），按区块用 InstancedMesh 批量绘制：
 * 不管铺多少个，每个区块每个部件只多一次绘制。
 *
 * 朝向约定：物件正面朝本地 +Z，长边沿本地 X，脚底 y = 0。
 */

let _cache = null;

function box(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function cyl(rTop, rBot, h, x, y, z, segs = 10) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  g.translate(x, y, z);
  return g;
}

function merge(list) {
  const clean = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of clean) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  const m = mergeGeometries(clean, false);
  m.computeBoundingSphere();
  m.userData.shared = true;
  return m;
}

// 灌木：圆润平滑多球拼团（0 阶 Icosahedron + 平滑椭球法线，降 75% 面数仍保持饱满圆润观感）
function shrubClump(cx, cz, len, depth, height, seed) {
  const parts = [];
  const n = Math.max(3, Math.round(len / 0.42));
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < n; i++) {
    const r = 0.22 + rnd() * 0.12;
    const sy = 0.85 + rnd() * 0.3;
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1.15, sy, 1.0);
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    if (pos && nrm) {
      const rx = r * 1.15;
      const ry = r * sy;
      const rz = r;
      for (let k = 0; k < pos.count; k++) {
        let nx = pos.getX(k) / (rx * rx);
        let ny = pos.getY(k) / (ry * ry);
        let nz = pos.getZ(k) / (rz * rz);
        const l = Math.hypot(nx, ny, nz) || 1;
        nrm.setXYZ(k, nx / l, ny / l, nz / l);
      }
    }
    const x = cx - len / 2 + (i + 0.5) * (len / n) + (rnd() - 0.5) * 0.12;
    const z = cz + (rnd() - 0.5) * depth * 0.5;
    g.translate(x, height + r * 0.55, z);
    parts.push(g);
  }
  return parts;
}

function flowerDots(cx, cz, len, depth, height, seed) {
  const parts = [];
  let s = seed;
  const rnd = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  const n = Math.round(len * 7);
  for (let i = 0; i < n; i++) {
    const g = new THREE.IcosahedronGeometry(0.055 + rnd() * 0.03, 0);
    g.translate(cx - len / 2 + rnd() * len, height + 0.28 + rnd() * 0.22, cz + (rnd() - 0.5) * depth * 0.8);
    parts.push(g);
  }
  return parts;
}

// 圆角矩形 / 圆形轮廓
function roundedRectShape(w, d, r) {
  const sh = new THREE.Shape();
  const x0 = -w / 2;
  const z0 = -d / 2;
  sh.moveTo(x0 + r, z0);
  sh.lineTo(x0 + w - r, z0);
  sh.absarc(x0 + w - r, z0 + r, r, -Math.PI / 2, 0, false);
  sh.lineTo(x0 + w, z0 + d - r);
  sh.absarc(x0 + w - r, z0 + d - r, r, 0, Math.PI / 2, false);
  sh.lineTo(x0 + r, z0 + d);
  sh.absarc(x0 + r, z0 + d - r, r, Math.PI / 2, Math.PI, false);
  sh.lineTo(x0, z0 + r);
  sh.absarc(x0 + r, z0 + r, r, Math.PI, Math.PI * 1.5, false);
  return sh;
}

// 收边石：外轮廓减内轮廓，挤出 height，平躺到地面
function curbRing(outerShape, innerShape, height) {
  const sh = outerShape.clone();
  sh.holes.push(new THREE.Path(innerShape.getPoints(24).reverse()));
  const g = new THREE.ExtrudeGeometry(sh, { depth: height, bevelEnabled: false, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function flatTop(shape, y) {
  const g = new THREE.ShapeGeometry(shape, 10);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

// 立体草叶：每片一个细长三角形，随机朝向与倾斜；法线统一朝上，受光像一片草坪而不是一根根竖片
function grassBlades(inside, count, y0, seed, hMin = 0.14, hMax = 0.3) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const pos = [];
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 6) {
    guard++;
    const p = inside(rnd, rnd);
    if (!p) continue;
    const [x, z] = p;
    const a = rnd() * Math.PI;
    const w = 0.052 + rnd() * 0.038;
    const h = hMin + rnd() * (hMax - hMin);
    const lean = (rnd() - 0.5) * 0.12;
    const ca = Math.cos(a) * w;
    const sa = Math.sin(a) * w;
    pos.push(x - ca, y0, z - sa, x + ca, y0, z + sa, x + lean * Math.cos(a + 1.57), y0 + h, z + lean * Math.sin(a + 1.57));
    placed++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nrm = new Float32Array(pos.length);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

function flowerHeads(inside, count, y0, seed) {
  let s = seed;
  const rnd = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  const parts = [];
  let guard = 0;
  while (parts.length < count && guard < count * 6) {
    guard++;
    const p = inside(rnd, rnd);
    if (!p) continue;
    const g = new THREE.IcosahedronGeometry(0.05 + rnd() * 0.03, 0);
    g.translate(p[0], y0 + 0.2 + rnd() * 0.16, p[1]);
    parts.push(g);
  }
  return parts;
}

export function getStreetscapePrototypes(materials) {
  if (_cache) return _cache;
  const shared = (m) => {
    m.userData = m.userData || {};
    m.userData.shared = true;
    return m;
  };
  const toon = (hex) =>
    shared(materials && materials.createAnimeToonMaterial ? materials.createAnimeToonMaterial(hex) : new THREE.MeshToonMaterial({ color: hex }));
  const metal = (hex) =>
    shared(materials && materials.createAnimeMetalMaterial ? materials.createAnimeMetalMaterial(hex) : new THREE.MeshToonMaterial({ color: hex }));
  const blossom = (hex) =>
    shared(materials && materials.createAnimeBlossomMaterial ? materials.createAnimeBlossomMaterial(hex) : new THREE.MeshToonMaterial({ color: hex }));

  const woodMat = toon(0xb98252);
  const ironMat = metal(0x3c454f);
  const concreteMat = toon(0xd9d2c4);
  const soilMat = toon(0x6b5444);
  const shrubMat = toon(0x5daa52);
  shrubMat.flatShading = false;
  const shrubDarkMat = toon(0x3f8a45);
  shrubDarkMat.flatShading = false;
  const flowerMat = blossom(0xff9fc4);
  flowerMat.flatShading = false;
  const flowerYellowMat = blossom(0xffd86a);
  flowerYellowMat.flatShading = false;
  const bollardMat = metal(0x4a525c);
  const bollardCapMat = toon(0xf2efe6);

  // 1. 长椅：1.8m，木条座面 + 靠背，两侧铸铁框架
  const benchWood = merge([
    box(1.8, 0.045, 0.11, 0, 0.45, 0.17),
    box(1.8, 0.045, 0.11, 0, 0.45, 0.03),
    box(1.8, 0.045, 0.11, 0, 0.45, -0.11),
    box(1.8, 0.11, 0.035, 0, 0.66, -0.2),
    box(1.8, 0.11, 0.035, 0, 0.82, -0.215),
  ]);
  const benchIron = merge([
    box(0.06, 0.45, 0.06, -0.78, 0.225, 0.16),
    box(0.06, 0.45, 0.06, 0.78, 0.225, 0.16),
    box(0.06, 0.88, 0.06, -0.78, 0.44, -0.2),
    box(0.06, 0.88, 0.06, 0.78, 0.44, -0.2),
    box(0.06, 0.05, 0.46, -0.78, 0.40, -0.02),
    box(0.06, 0.05, 0.46, 0.78, 0.40, -0.02),
    box(0.06, 0.05, 0.40, -0.78, 0.62, 0.0),
    box(0.06, 0.05, 0.40, 0.78, 0.62, 0.0),
  ]);

  // 2. 长条花箱：2.2m × 0.7m，混凝土箱体 + 土面 + 灌木团 + 小花
  const planterBox = merge([
    box(2.2, 0.52, 0.08, 0, 0.26, 0.31),
    box(2.2, 0.52, 0.08, 0, 0.26, -0.31),
    box(0.08, 0.52, 0.7, -1.06, 0.26, 0),
    box(0.08, 0.52, 0.7, 1.06, 0.26, 0),
    box(2.26, 0.05, 0.12, 0, 0.545, 0.32),
    box(2.26, 0.05, 0.12, 0, 0.545, -0.32),
  ]);
  const planterSoil = merge([box(2.04, 0.04, 0.56, 0, 0.47, 0)]);
  const planterShrub = merge(shrubClump(0, 0, 1.9, 0.5, 0.48, 1771));
  const planterShrubDark = merge(shrubClump(0.1, -0.05, 1.6, 0.4, 0.52, 9123));
  const planterFlowers = merge(flowerDots(0, 0, 1.9, 0.5, 0.48, 4441));
  const planterFlowersY = merge(flowerDots(0, 0, 1.9, 0.5, 0.48, 7307));

  // 3. 矮柱一排（3 根，间距 1.4m）
  const bollardBody = merge([-1.4, 0, 1.4].map((x) => cyl(0.085, 0.1, 0.78, x, 0.39, 0, 10)));
  const bollardCap = merge([-1.4, 0, 1.4].map((x) => cyl(0.088, 0.088, 0.08, x, 0.66, 0, 10)));

  // 4. 长条草坪花坛 5.6m × 2.8m：圆角石材收边 + 草坪面 + 立体草叶 + 三色小花
  const grassMat = toon(0x6cbf55);
  grassMat.side = THREE.DoubleSide;
  const lawnMat = toon(0x58a648);
  const flowerWhiteMat = blossom(0xfff6ee);
  flowerWhiteMat.flatShading = false;
  const LW = 5.6;
  const LD = 2.8;
  const lawnOuter = roundedRectShape(LW, LD, 0.7);
  const lawnInner = roundedRectShape(LW - 0.36, LD - 0.36, 0.55);
  const insideLawn = (r1, r2) => {
    const x = (r1() - 0.5) * (LW - 0.5);
    const z = (r2() - 0.5) * (LD - 0.5);
    const ex = Math.max(0, Math.abs(x) - (LW - 0.5) / 2 + 0.5);
    const ez = Math.max(0, Math.abs(z) - (LD - 0.5) / 2 + 0.5);
    return ex * ex + ez * ez < 0.25 ? [x, z] : null;
  };
  const lawnCurb = merge([curbRing(lawnOuter, lawnInner, 0.24)]);
  const lawnTop = merge([flatTop(lawnInner, 0.2)]);
  const lawnGrass = grassBlades(insideLawn, 280, 0.2, 2207);
  lawnGrass.computeBoundingSphere();
  lawnGrass.userData.shared = true;
  const lawnFlowersP = merge(flowerHeads(insideLawn, 26, 0.2, 3301));
  const lawnFlowersY = merge(flowerHeads(insideLawn, 18, 0.2, 5519));
  const lawnFlowersW = merge(flowerHeads(insideLawn, 18, 0.2, 8803));
  const lawnShrubs = merge([...shrubClump(-LW / 2 + 0.9, 0, 0.9, 0.6, 0.2, 6151), ...shrubClump(LW / 2 - 0.9, 0, 0.9, 0.6, 0.2, 7717)]);

  // 5. 圆形树池草坪（半径 1.7m，放在景观树下）
  const RB = 1.7;
  const ringOuter = new THREE.Shape().absarc(0, 0, RB, 0, Math.PI * 2, false);
  const ringInner = new THREE.Shape().absarc(0, 0, RB - 0.2, 0, Math.PI * 2, false);
  const insideRound = (r1, r2) => {
    const a = r1() * Math.PI * 2;
    const r = Math.sqrt(r2()) * (RB - 0.3);
    return r < 0.35 ? null : [Math.cos(a) * r, Math.sin(a) * r];
  };
  const treeBedCurb = merge([curbRing(ringOuter, ringInner, 0.22)]);
  const treeBedTop = merge([flatTop(ringInner, 0.18)]);
  const treeBedGrass = grassBlades(insideRound, 180, 0.18, 9931, 0.12, 0.26);
  treeBedGrass.computeBoundingSphere();
  treeBedGrass.userData.shared = true;
  const treeBedFlowers = merge(flowerHeads(insideRound, 16, 0.18, 4447));
  const treeBedFlowersY = merge(flowerHeads(insideRound, 10, 0.18, 1213));

  // 6. 圆形树凳：八边形木坐凳围住树干，中间一圈草
  const SEAT_IN = 0.95;
  const SEAT_OUT = 1.45;
  const seatSlats = [];
  const seatLegs = [];
  for (let i = 0; i < 8; i++) {
    const th = (i / 8) * Math.PI * 2;
    for (const r of [1.02, 1.2, 1.38]) {
      const len = 2 * r * Math.tan(Math.PI / 8) + 0.02;
      const g = new THREE.BoxGeometry(len, 0.045, 0.15);
      g.translate(0, 0.46, r);
      g.rotateY(th);
      seatSlats.push(g);
    }
    const apron = new THREE.BoxGeometry(2 * SEAT_OUT * Math.tan(Math.PI / 8), 0.08, 0.03);
    apron.translate(0, 0.4, SEAT_OUT - 0.02);
    apron.rotateY(th);
    seatSlats.push(apron);
    const leg = new THREE.BoxGeometry(0.06, 0.42, 0.34);
    leg.translate(0, 0.21, 1.2);
    leg.rotateY(th + Math.PI / 8);
    seatLegs.push(leg);
  }
  const treeSeatWood = merge(seatSlats);
  const treeSeatIron = merge(seatLegs);
  const seatInsideShape = new THREE.Shape().absarc(0, 0, SEAT_IN - 0.02, 0, Math.PI * 2, false);
  const treeSeatTop = merge([flatTop(seatInsideShape, 0.12)]);
  const insideSeat = (r1, r2) => {
    const a = r1() * Math.PI * 2;
    const r = Math.sqrt(r2()) * (SEAT_IN - 0.1);
    return r < 0.3 ? null : [Math.cos(a) * r, Math.sin(a) * r];
  };
  const treeSeatGrass = grassBlades(insideSeat, 160, 0.12, 6173, 0.12, 0.24);
  treeSeatGrass.computeBoundingSphere();
  treeSeatGrass.userData.shared = true;

  // 7. 遮阳伞桌椅：圆桌 + 四把椅 + 八片双色伞面（红白 / 青白两款）
  const canopyPanels = (even) => {
    const pos = [];
    const R = 1.5;
    const yRim = 2.12;
    const yTop = 2.6;
    for (let i = 0; i < 8; i++) {
      if ((i % 2 === 0) !== even) continue;
      const a0 = (i / 8) * Math.PI * 2;
      const a1 = ((i + 1) / 8) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      // 每片分两段，中间略鼓，伞面更饱满
      const rm = R * 0.55;
      const ym = yTop - (yTop - yRim) * 0.5 + 0.04;
      const P0 = [0, yTop, 0];
      const M0 = [Math.cos(a0) * rm, ym, Math.sin(a0) * rm];
      const M1 = [Math.cos(a1) * rm, ym, Math.sin(a1) * rm];
      const E0 = [Math.cos(a0) * R, yRim, Math.sin(a0) * R];
      const E1 = [Math.cos(a1) * R, yRim, Math.sin(a1) * R];
      const Tip = [Math.cos(am) * (R + 0.04), yRim - 0.1, Math.sin(am) * (R + 0.04)];
      pos.push(...P0, ...M1, ...M0);
      pos.push(...M0, ...M1, ...E1, ...M0, ...E1, ...E0);
      pos.push(...E0, ...E1, ...Tip);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  };
  const canopyA = canopyPanels(true);
  const canopyB = canopyPanels(false);
  const cafeIronParts = [
    cyl(0.035, 0.035, 2.62, 0, 1.31, 0, 8),
    cyl(0.04, 0.04, 0.72, 0, 0.36, 0, 8),
    cyl(0.28, 0.3, 0.04, 0, 0.02, 0, 12),
  ];
  const cafeWoodParts = [cyl(0.52, 0.52, 0.045, 0, 0.75, 0, 16)];
  for (let i = 0; i < 4; i++) {
    const th = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const chair = [];
    const seat = new THREE.BoxGeometry(0.42, 0.04, 0.42);
    seat.translate(0, 0.46, 0);
    const back = new THREE.BoxGeometry(0.42, 0.34, 0.035);
    back.translate(0, 0.66, 0.2);
    chair.push(seat, back);
    for (const g of chair) {
      g.translate(0, 0, 0.92);
      g.rotateY(th);
      cafeWoodParts.push(g);
    }
    for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      const leg = new THREE.BoxGeometry(0.03, 0.46, 0.03);
      leg.translate(lx, 0.23, lz + 0.92);
      leg.rotateY(th);
      cafeIronParts.push(leg);
    }
  }
  const cafeIron = merge(cafeIronParts);
  const cafeWood = merge(cafeWoodParts);
  const canopyCreamMat = toon(0xf6efe1);
  canopyCreamMat.side = THREE.DoubleSide;
  const canopyRedMat = toon(0xe0574f);
  canopyRedMat.side = THREE.DoubleSide;
  const canopyTealMat = toon(0x39a59e);
  canopyTealMat.side = THREE.DoubleSide;
  const cafeChairMat = toon(0xd9a35e);

  // 8. 广场雕塑：花岗岩基座 + 两只交扣的黄铜圆环，四周低矮灌木
  const graniteMat = toon(0xbdb6a8);
  const brassMat = toon(0xf0c25e);
  const sculptBase = merge([box(1.3, 0.8, 1.3, 0, 0.4, 0), box(1.46, 0.08, 1.46, 0, 0.84, 0), box(1.5, 0.12, 1.5, 0, 0.06, 0)]);
  const ringA = new THREE.TorusGeometry(0.62, 0.075, 8, 28);
  ringA.translate(0, 1.52, 0);
  const ringB = new THREE.TorusGeometry(0.62, 0.075, 8, 28);
  ringB.rotateY(Math.PI / 2);
  ringB.rotateZ(0.5);
  ringB.translate(0, 1.52, 0);
  const orb = new THREE.IcosahedronGeometry(0.2, 1);
  orb.translate(0, 1.52, 0);
  const sculptBrass = merge([ringA, ringB, orb, cyl(0.05, 0.07, 0.1, 0, 0.93, 0, 8)]);
  const sculptShrubs = merge([
    ...shrubClump(0, 1.05, 1.2, 0.3, 0, 3011),
    ...shrubClump(0, -1.05, 1.2, 0.3, 0, 3517),
  ]);

  // 9. 小凉亭：方形台基 + 四柱 + 四坡攒尖顶 + 亭内两条坐凳
  const pavPostMat = toon(0x9a4b35);
  const pavRoofMat = toon(0x4c7d78);
  const pavBase = merge([box(3.6, 0.2, 3.6, 0, 0.1, 0), box(3.3, 0.06, 3.3, 0, 0.23, 0)]);
  const posts = [];
  for (const [px, pz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) posts.push(cyl(0.1, 0.11, 2.5, px, 1.5, pz, 8));
  posts.push(box(3.0, 0.14, 0.12, 0, 2.66, -1.4), box(3.0, 0.14, 0.12, 0, 2.66, 1.4), box(0.12, 0.14, 3.0, -1.4, 2.66, 0), box(0.12, 0.14, 3.0, 1.4, 2.66, 0));
  const pavPosts = merge(posts);
  const roof = new THREE.ConeGeometry(2.55, 1.15, 4, 1, false);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 2.73 + 0.575, 0);
  const finial = new THREE.ConeGeometry(0.1, 0.4, 6);
  finial.translate(0, 2.73 + 1.15 + 0.15, 0);
  const pavRoof = merge([roof, finial]);
  // 夜间暖光灯具（白天看是浅色纸灯笼 / 灯泡，夜里配合泛光与城市灯光场发亮）
  const lanternMat = shared(new THREE.MeshBasicMaterial({ color: 0xffdca6 }));
  lanternMat.name = 'PlazaLantern';
  const pavLantern = merge([cyl(0.19, 0.19, 0.34, 0, 2.3, 0, 10), cyl(0.012, 0.012, 0.38, 0, 2.66, 0, 4)]);
  const cafeBulbs = merge([0, 1, 2, 3].map((i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const g = new THREE.SphereGeometry(0.06, 6, 4);
    g.translate(Math.cos(a) * 0.55, 2.12, Math.sin(a) * 0.55);
    return g;
  }));
  const pavSeats = merge([box(2.4, 0.06, 0.38, 0, 0.66, -1.12), box(2.4, 0.06, 0.38, 0, 0.66, 1.12), box(0.1, 0.4, 0.3, -0.9, 0.46, -1.12), box(0.1, 0.4, 0.3, 0.9, 0.46, -1.12), box(0.1, 0.4, 0.3, -0.9, 0.46, 1.12), box(0.1, 0.4, 0.3, 0.9, 0.46, 1.12)]);

  _cache = {
    lawnBed: {
      radius: 3.2,
      parts: [
        { name: 'LawnCurb', geo: lawnCurb, mat: concreteMat, cast: false, obstacle: false },
        { name: 'LawnTop', geo: lawnTop, mat: lawnMat, cast: false, obstacle: false },
        { name: 'LawnGrass', geo: lawnGrass, mat: grassMat, cast: false, obstacle: false },
        { name: 'LawnShrubs', geo: lawnShrubs, mat: shrubDarkMat, cast: true, obstacle: false },
        { name: 'LawnFlowersPink', geo: lawnFlowersP, mat: flowerMat, cast: false, obstacle: false },
        { name: 'LawnFlowersYellow', geo: lawnFlowersY, mat: flowerYellowMat, cast: false, obstacle: false },
        { name: 'LawnFlowersWhite', geo: lawnFlowersW, mat: flowerWhiteMat, cast: false, obstacle: false },
      ],
    },
    treeBed: {
      radius: 1.8,
      parts: [
        { name: 'TreeBedCurb', geo: treeBedCurb, mat: concreteMat, cast: false, obstacle: false },
        { name: 'TreeBedTop', geo: treeBedTop, mat: lawnMat, cast: false, obstacle: false },
        { name: 'TreeBedGrass', geo: treeBedGrass, mat: grassMat, cast: false, obstacle: false },
        { name: 'TreeBedFlowers', geo: treeBedFlowers, mat: flowerMat, cast: false, obstacle: false },
        { name: 'TreeBedFlowersY', geo: treeBedFlowersY, mat: flowerYellowMat, cast: false, obstacle: false },
      ],
    },
    treeSeat: {
      radius: 1.5,
      parts: [
        { name: 'TreeSeatWood', geo: treeSeatWood, mat: woodMat, cast: true, obstacle: true, isThinBarrier: true },
        { name: 'TreeSeatIron', geo: treeSeatIron, mat: ironMat, cast: false, obstacle: true, isThinBarrier: true },
        { name: 'TreeSeatTop', geo: treeSeatTop, mat: lawnMat, cast: false, obstacle: false },
        { name: 'TreeSeatGrass', geo: treeSeatGrass, mat: grassMat, cast: false, obstacle: false },
      ],
    },
    cafeRed: {
      radius: 1.6,
      parts: [
        { name: 'CafeRedCanopyA', geo: canopyA, mat: canopyRedMat, cast: true, obstacle: false },
        { name: 'CafeRedCanopyB', geo: canopyB, mat: canopyCreamMat, cast: true, obstacle: false },
        { name: 'CafeRedWood', geo: cafeWood, mat: cafeChairMat, cast: true, obstacle: true, isThinBarrier: true },
        { name: 'CafeRedIron', geo: cafeIron, mat: ironMat, cast: false, obstacle: true, isThinBarrier: true },
        { name: 'CafeRedBulbs', geo: cafeBulbs, mat: lanternMat, cast: false, obstacle: false },
      ],
    },
    cafeTeal: {
      radius: 1.6,
      parts: [
        { name: 'CafeTealCanopyA', geo: canopyA, mat: canopyTealMat, cast: true, obstacle: false },
        { name: 'CafeTealCanopyB', geo: canopyB, mat: canopyCreamMat, cast: true, obstacle: false },
        { name: 'CafeTealWood', geo: cafeWood, mat: cafeChairMat, cast: true, obstacle: true, isThinBarrier: true },
        { name: 'CafeTealIron', geo: cafeIron, mat: ironMat, cast: false, obstacle: true, isThinBarrier: true },
        { name: 'CafeTealBulbs', geo: cafeBulbs, mat: lanternMat, cast: false, obstacle: false },
      ],
    },
    sculpture: {
      radius: 1.3,
      parts: [
        { name: 'SculptureBase', geo: sculptBase, mat: graniteMat, cast: true, obstacle: true },
        { name: 'SculptureBrass', geo: sculptBrass, mat: brassMat, cast: true, obstacle: true, isThinBarrier: true },
        { name: 'SculptureShrubs', geo: sculptShrubs, mat: shrubMat, cast: false, obstacle: false },
      ],
    },
    pavilion: {
      radius: 2.4,
      parts: [
        { name: 'PavilionBase', geo: pavBase, mat: graniteMat, cast: false, obstacle: false },
        { name: 'PavilionPosts', geo: pavPosts, mat: pavPostMat, cast: true, obstacle: true },
        { name: 'PavilionRoof', geo: pavRoof, mat: pavRoofMat, cast: true, obstacle: false },
        { name: 'PavilionSeats', geo: pavSeats, mat: woodMat, cast: false, obstacle: true, isThinBarrier: true },
        { name: 'PavilionLantern', geo: pavLantern, mat: lanternMat, cast: false, obstacle: false },
      ],
    },
    bench: {
      radius: 1.1,
      parts: [
        { name: 'BenchWood', geo: benchWood, mat: woodMat, cast: true, obstacle: true, isThinBarrier: true },
        { name: 'BenchIron', geo: benchIron, mat: ironMat, cast: true, obstacle: true, isThinBarrier: true },
      ],
    },
    planter: {
      radius: 1.3,
      parts: [
        { name: 'PlanterBox', geo: planterBox, mat: concreteMat, cast: true, obstacle: true },
        { name: 'PlanterSoil', geo: planterSoil, mat: soilMat, cast: false, obstacle: false },
        { name: 'PlanterShrub', geo: planterShrub, mat: shrubMat, cast: true, obstacle: false },
        { name: 'PlanterShrubDark', geo: planterShrubDark, mat: shrubDarkMat, cast: true, obstacle: false },
        { name: 'PlanterFlowers', geo: planterFlowers, mat: flowerMat, cast: false, obstacle: false },
        { name: 'PlanterFlowersY', geo: planterFlowersY, mat: flowerYellowMat, cast: false, obstacle: false },
      ],
    },
    bollards: {
      radius: 1.6,
      parts: [
        { name: 'BollardBody', geo: bollardBody, mat: bollardMat, cast: true, obstacle: true, isThinBarrier: true },
        { name: 'BollardCap', geo: bollardCap, mat: bollardCapMat, cast: false, obstacle: false },
      ],
    },
  };
  return _cache;
}
