import * as THREE from 'three';
import { distantAssembly, distantBikeWheel, mergeMotorcycleParts } from './MotorcycleDetail.js';
import { pressedBox, Relief, roadWheel } from './VehicleDetails.js';
import {
  applyBikeAtlas,
  bikePlate,
  bikeGauge,
  motorcycleMirrors,
  roundLamp,
  shockWinding,
} from './MotorcycleFittings.js';
import { enamel } from './VehicleFinish.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  SEGMENTS,
  getOrCreateCached,
  markShared,
  createBlobShadow,
  createGroundBeamPatch,
  safeDisposeInstance,
} from './ProceduralAssetUtils.js';

/**
 * 3 款经典复古两轮摩托车程序化精雕资产（MotorcyclesClassic v2）
 * 全面采用 ExtrudeGeometry 贝塞尔曲面壳体、LatheGeometry 旋压灯碗/排气尾段、
 * TubeGeometry 弯管车架与 4合1 芭蕉排气、以及 16 段分层胎壁 + 镂空刹车碟盘：
 * - supercub：本田 Super Cub 110（幼兽 · 经典复古弯梁）
 * - vespa：Vespa Primavera 150（维斯帕 · 意式复古踏板）
 * - cb400：本田 CB400 Super Four（红白经典四缸街车）
 *
 * 坐标系与契约（100% 兼容 EBike.js）：
 * - 前向 = +Z，地面接触 = y = 0，骑手左侧 = +X，骑手右侧 = -X
 * - root -> pitch (at rearZ) -> lean (offset -rearZ) -> frontFork (at forkZ, rotY = steer)
 * - visMeshes <= 8，shadows <= 1，uniqueMats <= 4，tris <= 5,500
 */

export const CLASSIC_MOTO_DIMS = Object.freeze({
  supercub: Object.freeze({
    width: 0.68,
    length: 1.88,
    height: 1.06,
    halfW: 0.34,
    halfL: 0.94,
    wheelBase: 1.24,
    wheelR: 0.29,
    seatY: 0.78,
    radius: 0.36,
  }),
  vespa: Object.freeze({
    width: 0.7,
    length: 1.82,
    height: 1.08,
    halfW: 0.35,
    halfL: 0.91,
    wheelBase: 1.26,
    wheelR: 0.24,
    seatY: 0.79,
    radius: 0.36,
  }),
  cb400: Object.freeze({
    width: 0.76,
    length: 2.06,
    height: 1.08,
    halfW: 0.38,
    halfL: 1.03,
    wheelBase: 1.4,
    wheelR: 0.31,
    seatY: 0.79,
    radius: 0.4,
  }),
});

const CLASSIC_RIDER_POSES = Object.freeze({
  supercub: Object.freeze({
    style: 'upright',
    seatY: 0.78,
    seatZ: -0.18,
    torsoPitch: 0.06,
    handY: 1.0,
    handZ: 0.47,
    handSpread: 0.29,
    footY: 0.27,
    footZ: 0.06,
    footSpread: 0.22,
    fpEyeY: 1.54,
    fpEyeZ: -0.08,
  }),
  vespa: Object.freeze({
    style: 'scooter',
    seatY: 0.79,
    seatZ: -0.2,
    torsoPitch: 0.03,
    handY: 1.01,
    handZ: 0.5,
    handSpread: 0.3,
    footY: 0.28,
    footZ: 0.22,
    footSpread: 0.17,
    fpEyeY: 1.55,
    fpEyeZ: -0.08,
  }),
  cb400: Object.freeze({
    style: 'street',
    seatY: 0.79,
    seatZ: -0.22,
    torsoPitch: 0.3,
    handY: 0.98,
    handZ: 0.55,
    handSpread: 0.33,
    footY: 0.33,
    footZ: -0.14,
    footSpread: 0.24,
    fpEyeY: 1.48,
    fpEyeZ: 0.0,
  }),
});

const CLASSIC_GRIPS = Object.freeze({
  supercub: Object.freeze({
    left: Object.freeze([0.26, 1.002, -0.078]),
    right: Object.freeze([-0.26, 1.002, -0.078]),
  }),
  vespa: Object.freeze({
    left: Object.freeze([0.255, 1.01, -0.067]),
    right: Object.freeze([-0.255, 1.01, -0.067]),
  }),
  cb400: Object.freeze({
    left: Object.freeze([0.295, 0.985, -0.066]),
    right: Object.freeze([-0.295, 0.985, -0.066]),
  }),
});

// ---------- 模块级原型与材质缓存池 ----------
const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const MAT_BY_LIB = new WeakMap();
let fallbackToonMat = null;
let sharedLampMat = null;
let sharedFxGlowMat = null;



function getFxGlowAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'classicMotoFxGlowAtlas', () => {
    const w = 128;
    const h = 64;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        let a = 0;
        if (x < 64) {
          const u = (x + 0.5) / 64;
          const d = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
          const t = 1 - d;
          a = t * t * (3 - 2 * t);
        } else {
          a = Math.pow(Math.max(0, Math.min(1, v)), 1.25);
        }
        const o = (y * w + x) * 4;
        data[o] = 255;
        data[o + 1] = 255;
        data[o + 2] = 255;
        data[o + 3] = Math.round(a * 255);
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.name = 'ClassicMotoFxGlowAtlas';
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

function getSharedToonMat(materials) {
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackToonMat) {
      fallbackToonMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true }));
    }
    return fallbackToonMat;
  }
  if (MAT_BY_LIB.has(materials)) return MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff);
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  MAT_BY_LIB.set(materials, m);
  return m;
}

function getSharedLampMat() {
  if (!sharedLampMat) {
    sharedLampMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
  }
  return sharedLampMat;
}

function getSharedFxGlowMat() {
  if (!sharedFxGlowMat) {
    sharedFxGlowMat = markShared(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: getFxGlowAtlasTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
  }
  return sharedFxGlowMat;
}

// ---------- 曲面精雕几何工具 ----------
const _upY = new THREE.Vector3(0, 1, 0);
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _qRod = new THREE.Quaternion();
const _mRod = new THREE.Matrix4();
const _sOne = new THREE.Vector3(1, 1, 1);

function sbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function rbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, bevel = 0.32) {
  const g = pressedBox(w, h, d, Math.min(w, h, d) * bevel);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cyl(r0, r1, len, x, y, z, rx = 0, ry = 0, rz = 0, segs = 8) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylX(r, len, x, y, z, segs = 10) {
  const g = new THREE.CylinderGeometry(r, r, len, segs);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function cylZ(r0, r1, len, x, y, z, segs = 10) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function rod(p0, p1, r0, r1 = r0, segs = 6) {
  _vA.set(p0[0], p0[1], p0[2]);
  _vB.set(p1[0], p1[1], p1[2]);
  _vDir.subVectors(_vB, _vA);
  const len = Math.max(0.002, _vDir.length());
  _vDir.divideScalar(len);
  _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
  const g = new THREE.CylinderGeometry(r1, r0, len, segs);
  if (_vDir.y < -0.9999) {
    _qRod.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    _qRod.setFromUnitVectors(_upY, _vDir);
  }
  _mRod.compose(_vMid, _qRod, _sOne);
  g.applyMatrix4(_mRod);
  return g;
}

function curvedTube(points, radius, tubularSegs = 8, radialSegs = 5) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
}

function ellip(rx, ry, rz, x, y, z, rotX = 0, rotY = 0, rotZ = 0, wSeg = 10, hSeg = 6) {
  const g = new THREE.SphereGeometry(1, wSeg, hSeg);
  g.scale(rx, ry, rz);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

/**
 * 绕 +Z 轴旋转车削（LatheGeometry）：profile 为 [[radius, localZ], ...]
 */
function latheZ(profileRZ, segs = 12, x = 0, y = 0, z = 0, rotX = 0, rotY = 0) {
  const pts = profileRZ.map(([r, lz]) => new THREE.Vector2(Math.max(0.0005, r), lz));
  if (pts[0].y > pts.at(-1).y) pts.reverse();
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateX(Math.PI / 2); // Lathe 原绕 +Y，转至 +Z
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

/**
 * 侧面轮廓挤压（Shape 坐标系：(shapeX = z 前向, shapeY = y 向上)，沿 X 轴对称挤出并带圆润倒角）。
 * 可选 deform(x, y, z) 进行二次三维收腰/鼓腹雕塑（如水滴油箱膝部内凹）。
 */
function extrudeSide(shape, width, { bevel = 0.025, bevelSize = bevel, bevelSegs = 1, curveSegs = 5, xCenter = 0, deform = null } = {}) {
  const innerDepth = Math.max(0.004, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0.0005,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: Math.min(1, bevelSegs),
    curveSegments: Math.min(5, curveSegs),
    steps: 1,
  });
  g.translate(0, 0, -innerDepth * 0.5);
  // rotateY(-PI/2): (x_s, y_s, z_s) -> (-z_s, y_s, +x_s)，即 shapeX 直接映射 +Z！
  g.rotateY(-Math.PI / 2);
  if (xCenter) g.translate(xCenter, 0, 0);
  if (typeof deform === 'function') {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const res = deform(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (res) pos.setXYZ(i, res[0], res[1], res[2]);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

/**
 * 正面轮廓挤压（Shape 坐标系：(shapeX = x 左右, shapeY = y 向上)，沿 Z 轴对称挤出，支持三维弯曲）。
 */
function extrudeFront(shape, thickness, { bevel = 0.012, bevelSize = bevel, bevelSegs = 1, curveSegs = 5, zCenter = 0, deform = null } = {}) {
  const innerDepth = Math.max(0.004, thickness - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0.0005,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: Math.min(1, bevelSegs),
    curveSegments: Math.min(5, curveSegs),
    steps: 1,
  });
  g.translate(0, 0, -innerDepth * 0.5 + zCenter);
  if (typeof deform === 'function') {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const res = deform(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (res) pos.setXYZ(i, res[0], res[1], res[2]);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

/**
 * 连续光滑弧形挡泥板（单块月牙形 ExtrudeGeometry，零方砖接缝、零 Z-fighting）。
 * startAngle / endAngle: 0 为轮顶 +Y，正值朝前 +Z，负值朝后 -Z。
 */
function smoothFender(radius, width, thickness, startAngle, endAngle, yCenter, zCenter, bevel = 0.008, segs = 10) {
  const rIn = radius - thickness * 0.5;
  const rOut = radius + thickness * 0.5;
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    const sz = zCenter + Math.sin(a) * rOut;
    const sy = yCenter + Math.cos(a) * rOut;
    if (i === 0) shape.moveTo(sz, sy);
    else shape.lineTo(sz, sy);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    const sz = zCenter + Math.sin(a) * rIn;
    const sy = yCenter + Math.cos(a) * rIn;
    shape.lineTo(sz, sy);
  }
  shape.closePath();
  return extrudeSide(shape, width, { bevel, bevelSize: bevel * 0.8, bevelSegs: 1, curveSegs: 6 });
}

function mergeParts(entries, name) {
  // With an atlas, every primitive in the batch needs intentional UVs.
  if (entries.some((e) => e.keepUv))
    for (const entry of entries) if (!entry.keepUv) setConstantUv(entry.geo, 0.08, 0.083);
  return mergeMotorcycleParts(
    entries.map((e) => ({
      geo: e.geo,
      color: e.color,
      nearOnly: e.nearOnly,
      keepAtDistance: e.keepAtDistance,
      keepUv: !!e.keepUv,
      disposeSource: true,
    })),
    { name },
  );
}

function setConstantUv(geo, u, v) {
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    arr[i * 2] = u;
    arr[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
  return geo;
}

function remapUvX(geo, uMin, uMax) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, uMin + uv.getX(i) * (uMax - uMin));
  }
  uv.needsUpdate = true;
  return geo;
}

function buildTwoBoneDynamicTemplate(groups, forkZ, name) {
  const parts = [];
  const ranges = {};
  let cursor = 0;

  for (const grp of groups) {
    const start = cursor;
    for (const item of grp.items) {
      let g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
      item.geo.dispose();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) setConstantUv(g, 0.25, 0.5);
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      }
      if (grp.boneIdx === 1) g.translate(0, 0, forkZ);

      const vCount = g.attributes.position.count;
      const skinIdx = new Uint16Array(vCount * 4);
      const skinWgt = new Float32Array(vCount * 4);
      const colArr = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        skinIdx[i * 4] = grp.boneIdx;
        skinWgt[i * 4] = 1;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWgt, 4));
      parts.push(g);
      cursor += vCount;
    }
    ranges[grp.rangeKey] = [start, cursor];
  }

  const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) for (const p of parts) p.dispose();
  geo.name = name;
  geo.computeBoundingBox();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.4), 6.0);
  return { geo, ranges };
}

function buildFxHalo(x, y, z, radius, flipRear) {
  const g = new THREE.CircleGeometry(radius, 10);
  if (flipRear) g.rotateY(Math.PI);
  g.translate(x, y, z);
  remapUvX(g, 0.02, 0.48);
  return g;
}

function buildHeadBeamGeo(y, z, beamLen = 5.4, coneR = 0.8) {
  const g = new THREE.ConeGeometry(coneR, beamLen, 10, 1, true);
  g.translate(0, -beamLen * 0.5, 0);
  g.rotateX(-Math.PI / 2 + 0.11);
  g.translate(0, y, z);
  remapUvX(g, 0.52, 0.98);
  return g;
}

function createDynamicColorGeometryShell(tplGeo) {
  const g = new THREE.BufferGeometry();
  g.name = tplGeo.name;
  g.setAttribute('position', tplGeo.attributes.position);
  g.setAttribute('normal', tplGeo.attributes.normal);
  if (tplGeo.attributes.uv) g.setAttribute('uv', tplGeo.attributes.uv);
  g.setAttribute('skinIndex', tplGeo.attributes.skinIndex);
  g.setAttribute('skinWeight', tplGeo.attributes.skinWeight);
  const vCount = tplGeo.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3));
  g.boundingBox = tplGeo.boundingBox;
  g.boundingSphere = tplGeo.boundingSphere;
  return g;
}

const _tmpCol = new THREE.Color();
function fillColorRange(colorAttr, range, hex, mul = 1) {
  if (!range) return;
  _tmpCol.setHex(hex);
  const r = _tmpCol.r * mul;
  const g = _tmpCol.g * mul;
  const b = _tmpCol.b * mul;
  const arr = colorAttr.array;
  for (let i = range[0]; i < range[1]; i++) {
    const o = i * 3;
    arr[o] = r;
    arr[o + 1] = g;
    arr[o + 2] = b;
  }
}

// ===========================================================================
// 1. 本田 Super Cub 110（幼兽 · 曲面精雕经典复古弯梁）
// ===========================================================================
function getSuperCubPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'supercub_v2', () => {
    const D = CLASSIC_MOTO_DIMS.supercub;
    const R = D.wheelR; // 0.29
    const REAR_Z = -0.62;
    const FORK_Z = 0.56;
    const FRONT_AXLE_LOCAL_Z = 0.06; // world +0.62 -> wheelBase = 1.24

    const COL = {
      sky: 0x5da4d8,
      skyDeep: 0x4586b8,
      cream: 0xf7f2e7,
      creamSoft: 0xe9e1d0,
      seat: 0x7e4d2d,
      seatTrim: 0xf2ead9,
      chrome: 0xb0bac5,
      alu: 0xb7c0ca,
      dark: 0x292d35,
      tire: 0x191b20,
      emblem: 0xd94338,
    };

    // --- 1. 主车体：一体化流畅冲压弯梁 + 圆弧后轮拱（ExtrudeSide，彻底告别方砖）---
    const spineShape = new THREE.Shape();
    spineShape.moveTo(0.47, 0.84);
    spineShape.quadraticCurveTo(0.32, 0.56, 0.14, 0.48); // 经典弯梁低跨弧线
    spineShape.quadraticCurveTo(-0.02, 0.45, -0.08, 0.66); // 上扬至坐垫前缘
    spineShape.quadraticCurveTo(-0.14, 0.74, -0.34, 0.72); // 坐垫下方车身肩线
    spineShape.quadraticCurveTo(-0.62, 0.7, -0.85, 0.62); // 流线滑向车尾
    spineShape.quadraticCurveTo(-0.94, 0.55, -0.92, 0.44); // 圆润尾端
    spineShape.quadraticCurveTo(-0.84, 0.56, -0.63, 0.6); // 后轮弧拱上缘
    spineShape.quadraticCurveTo(-0.38, 0.6, -0.32, 0.36); // 后轮拱前缘下探
    spineShape.lineTo(-0.08, 0.34); // 曲轴箱上方收口
    spineShape.quadraticCurveTo(0.14, 0.34, 0.38, 0.64); // 弯梁下缘优雅曲线
    spineShape.lineTo(0.47, 0.76);
    spineShape.closePath();
    const monocoqueBodyGeo = extrudeSide(spineShape, 0.21, {
      bevel: 0.026,
      bevelSize: 0.022,
      bevelSegs: 2,
      curveSegs: 8,
      deform: (x, y, z) => {
        // 弯梁中段纤细收腰，座下饱满，车尾柔顺收窄
        let sx = 1.0;
        if (z > 0.02) sx = 0.64;
        else if (z < -0.58) sx = THREE.MathUtils.lerp(1.0, 0.76, THREE.MathUtils.clamp((-0.58 - z) / 0.34, 0, 1));
        return [x * sx, y, z];
      },
    });

    // 奶油白圆润水滴侧护板（贴合车身两侧）
    const sideCoverShape = new THREE.Shape();
    sideCoverShape.moveTo(-0.06, 0.62);
    sideCoverShape.quadraticCurveTo(-0.22, 0.65, -0.34, 0.57);
    sideCoverShape.quadraticCurveTo(-0.35, 0.45, -0.18, 0.44);
    sideCoverShape.quadraticCurveTo(-0.05, 0.45, -0.06, 0.62);
    const sideCoverGeo = extrudeSide(sideCoverShape, 0.25, { bevel: 0.018, bevelSegs: 2, curveSegs: 7 });

    // 标志性海鸥翼曲线奶油白前腿部护板（ExtrudeFront + 三维弧形包裹弯曲！）
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(-0.1, 0.84);
    shieldShape.quadraticCurveTo(0, 0.87, 0.1, 0.84);
    shieldShape.bezierCurveTo(0.24, 0.78, 0.27, 0.56, 0.24, 0.34); // 右侧饱满优雅弧翼
    shieldShape.quadraticCurveTo(0.22, 0.27, 0.14, 0.27);
    shieldShape.quadraticCurveTo(0.06, 0.31, 0, 0.32); // 底部避让引擎弧口
    shieldShape.quadraticCurveTo(-0.06, 0.31, -0.14, 0.27);
    shieldShape.quadraticCurveTo(-0.22, 0.27, -0.24, 0.34);
    shieldShape.bezierCurveTo(-0.27, 0.56, -0.24, 0.78, -0.1, 0.84); // 左侧对称弧翼
    const legShieldGeo = extrudeFront(shieldShape, 0.032, {
      bevel: 0.01,
      bevelSegs: 1,
      curveSegs: 8,
      zCenter: 0,
      deform: (x, y, z) => {
        // 沿身高后倾 + 两侧向后自然弧形包覆骑士膝盖
        const rakeZ = 0.27 + (y - 0.27) * 0.31;
        const wrapBack = -1.65 * x * x;
        const flareX = x * (1.0 + 0.06 * Math.sin(((y - 0.27) / 0.58) * Math.PI));
        return [flareX, y, z + rakeZ + wrapBack];
      },
    });

    // 复古饱满皮质单人坐垫（曲线马鞍廓形）
    const saddleShape = new THREE.Shape();
    saddleShape.moveTo(-0.01, 0.74);
    saddleShape.quadraticCurveTo(-0.17, 0.83, -0.35, 0.8);
    saddleShape.quadraticCurveTo(-0.39, 0.76, -0.35, 0.72);
    saddleShape.lineTo(-0.04, 0.71);
    saddleShape.quadraticCurveTo(0.01, 0.715, -0.01, 0.74);
    const saddleGeo = extrudeSide(saddleShape, 0.26, {
      bevel: 0.028,
      bevelSize: 0.024,
      bevelSegs: 2,
      curveSegs: 7,
      deform: (x, y, z) => {
        // 前端收窄贴合跨部，后端饱满宽阔
        const t = THREE.MathUtils.clamp((-0.01 - z) / 0.36, 0, 1);
        return [x * THREE.MathUtils.lerp(0.68, 1.04, t), y, z];
      },
    });

    // 后座可拆棕色软垫
    const pillionGeo = rbox(0.21, 0.055, 0.24, 0, 0.79, -0.58, 0, 0, 0, 0.45);

    // 镀铬尾架弯管框架（TubeGeometry，轻盈精致）
    const rackLoop = curvedTube(
      [
        [0.115, 0.75, -0.43],
        [0.12, 0.755, -0.78],
        [0.09, 0.76, -0.84],
        [-0.09, 0.76, -0.84],
        [-0.12, 0.755, -0.78],
        [-0.115, 0.75, -0.43],
      ],
      0.011,
      14,
      6
    );

    // 标志性右侧镀铬雪茄排气管（曲线前段 + LatheGeometry 锥形雪茄尾段）
    const exhaustHeader = curvedTube(
      [
        [-0.02, 0.24, 0.16],
        [-0.11, 0.2, 0.06],
        [-0.15, 0.22, -0.14],
        [-0.155, 0.26, -0.36],
      ],
      0.016,
      10,
      6
    );
    const peashooterMuffler = latheZ(
      [
        [0.016, 0.0],
        [0.026, -0.08],
        [0.042, -0.26],
        [0.042, -0.4],
        [0.024, -0.47],
        [0.016, -0.49],
      ],
      12,
      -0.155,
      0.265,
      -0.35
    );

    // 左侧流线型全封闭链条盒
    const chainCaseShape = new THREE.Shape();
    chainCaseShape.moveTo(-0.08, 0.31);
    chainCaseShape.quadraticCurveTo(-0.35, 0.34, -0.64, 0.35);
    chainCaseShape.quadraticCurveTo(-0.7, 0.29, -0.64, 0.22);
    chainCaseShape.quadraticCurveTo(-0.35, 0.23, -0.08, 0.24);
    chainCaseShape.closePath();
    const chainCaseGeo = extrudeSide(chainCaseShape, 0.048, { bevel: 0.01, bevelSegs: 1, curveSegs: 6, xCenter: 0.11 });

    const bodyEntries = [
      { geo: monocoqueBodyGeo, color: COL.sky },
      { geo: sideCoverGeo, color: COL.cream },
      { geo: legShieldGeo, color: COL.cream },
      { geo: saddleGeo, color: COL.seat },
      { geo: pillionGeo, color: COL.seat },
      // 坐垫奶油色下边饰
      { geo: curvedTube([[0.125, 0.72, -0.06], [0.138, 0.73, -0.24], [0.125, 0.725, -0.36]], 0.009, 6, 5), color: COL.seatTrim },
      { geo: curvedTube([[-0.125, 0.72, -0.06], [-0.138, 0.73, -0.24], [-0.125, 0.725, -0.36]], 0.009, 6, 5), color: COL.seatTrim },
      // 精致镀铬尾架
      { geo: rackLoop, color: COL.chrome },
      { geo: rod([0.115, 0.755, -0.56], [-0.115, 0.755, -0.56], 0.009, 0.009, 6), color: COL.chrome },
      { geo: rod([0.115, 0.755, -0.71], [-0.115, 0.755, -0.71], 0.009, 0.009, 6), color: COL.chrome },
      { geo: rod([0.11, 0.745, -0.68], [0.11, 0.45, -0.62], 0.009, 0.009, 6), color: COL.chrome },
      { geo: rod([-0.11, 0.745, -0.68], [-0.11, 0.45, -0.62], 0.009, 0.009, 6), color: COL.chrome },
      // 卧缸 110cc 发动机与圆曲轴箱盖
      { geo: ellip(0.115, 0.075, 0.12, 0, 0.28, -0.04, 0, 0, 0, 10, 6), color: COL.alu },
      { geo: cylX(0.062, 0.23, 0, 0.28, -0.05, 10), color: COL.alu },
      { geo: cylZ(0.052, 0.058, 0.14, 0, 0.29, 0.14, 10), color: COL.dark },
      { geo: cylZ(0.056, 0.056, 0.025, 0, 0.29, 0.21, 10), color: COL.alu },
      { geo: chainCaseGeo, color: COL.skyDeep },
      // 镀铬雪茄排气
      { geo: exhaustHeader, color: COL.chrome },
      { geo: peashooterMuffler, color: COL.chrome },
      // 双后镀铬减震
      { geo: rod([0.11, R, REAR_Z], [0.11, 0.62, -0.45], 0.021, 0.023, 8), color: COL.chrome },
      { geo: rod([-0.11, R, REAR_Z], [-0.11, 0.62, -0.45], 0.021, 0.023, 8), color: COL.chrome },
      // 脚踏杆与胶套
      { geo: cylX(0.015, 0.45, 0, 0.26, 0.06, 8), color: COL.dark },
      { geo: cylX(0.013, 0.085, 0.2, 0.34, -0.45, 6), color: COL.dark },
      { geo: cylX(0.013, 0.085, -0.2, 0.34, -0.45, 6), color: COL.dark },
      // 圆润复古尾灯底座与后转向柄
      { geo: latheZ([[0.022, 0.02], [0.036, -0.02], [0.038, -0.05]], 10, 0, 0.62, -0.89), color: COL.chrome },
      { geo: cylX(0.008, 0.25, 0, 0.62, -0.87, 6), color: COL.chrome },
    ];
    const cub = new Relief();
    for (const side of [-1, 1]) {
      // A vented leg shield, ivory battery cover and a pressed chaincase.
      cub.turn(
        side,
        side * 0.116,
        0.281,
        -0.031,
        [
          [0.072, 0, 0x26333e],
          [0.058, 0.009, 0xa5afb9],
          [0.047, 0.013, 0x616873],
          [0, 0.017, 0x919aa1],
        ],
        10,
      );
      cub.strip(
        [
          [side * 0.129, 0.271, -0.059],
          [side * 0.13, 0.271, -0.009],
        ],
        [0, 0.009, 0],
        0x414a52,
        side,
      );
      cub.strip(
        [
          [side * 0.124, 0.58, -0.09],
          [side * 0.132, 0.617, -0.155],
          [side * 0.14, 0.618, -0.269],
        ],
        [0, -0.018, 0],
        0x4e7c9f,
        side,
      );
      cub.strip(
        [
          [side * 0.117, 0.662, -0.467],
          [side * 0.118, 0.693, -0.547],
          [side * 0.115, 0.682, -0.789],
        ],
        [0, -0.011, 0],
        0x9cc6d9,
        side,
      );
      cub.strip(
        [
          [side * 0.106, 0.787, -0.477],
          [side * 0.107, 0.786, -0.686],
        ],
        [0, -0.009, 0],
        0xd39963,
        side,
      );
      shockWinding(cub, side * 0.11, 0.375, -0.577, 0.15, 0.079, 0.024, 0x4f5b6b);
      cub.turn(
        side,
        side * 0.135,
        0.285,
        REAR_Z,
        [
          [0.033, 0, 0x606978],
          [0.025, 0.004, 0x434c56],
          [0, 0.008, 0x999fa9],
        ],
        8,
      );
    }
    cub.turn(
      -3,
      -0.155,
      0.265,
      -0.84,
      [
        [0.022, 0, 0xa2afbf],
        [0.016, 0.007, 0x21272c],
        [0, 0.009, 0x10151b],
      ],
      9,
    );
    cub.turn(
      -3,
      0,
      0.62,
      -0.941,
      [
        [0.046, 0, 0x30383f],
        [0.042, 0.005, 0x9b9d99],
        [0.032, 0.009, 0x722739],
      ],
      10,
    );
    cub.strip(
      [
        [0.136, 0.279, -0.136],
        [0.136, 0.299, -0.611],
      ],
      [0, 0.008, 0],
      0x224761,
      1,
    );
    cub.strip(
      [
        [0.136, 0.269, -0.136],
        [0.136, 0.289, -0.59],
      ],
      [0, 0.006, 0],
      0xaac8d5,
      1,
    );
    bodyEntries.push({ geo: cub.geometry(), nearOnly: true });
    bikePlate(bodyEntries, 'supercub', 0.487, -0.944, 0.155);
    const bodyGeo = mergeParts(bodyEntries, 'SuperCubBody');

    // --- 2. 前叉与龙头：圆润车把一体壳 + Lathe 镀铬大灯碗 + 光滑奶油前泥瓦 + 精致开放式镀铬小前篮 ---
    // 流线型前叉护腿外罩
    const frontFenderGeo = smoothFender(R + 0.048, 0.135, 0.024, -0.72, 0.88, R, FRONT_AXLE_LOCAL_Z, 0.008, 12);
    // 旋压镀铬复古圆大灯壳（圆润子弹头灯碗）
    const headlightBowlGeo = latheZ(
      [
        [0.018, -0.06],
        [0.055, -0.04],
        [0.078, 0.01],
        [0.082, 0.05],
        [0.074, 0.06],
      ],
      14,
      0,
      0.98,
      0.045
    );
    // 一体化圆润天空蓝车把头罩（鸥翼流线造型）
    const nacelleShape = new THREE.Shape();
    nacelleShape.moveTo(-0.18, 0.99);
    nacelleShape.quadraticCurveTo(-0.11, 1.055, 0, 1.06);
    nacelleShape.quadraticCurveTo(0.11, 1.055, 0.18, 0.99);
    nacelleShape.quadraticCurveTo(0.14, 0.935, 0, 0.935);
    nacelleShape.quadraticCurveTo(-0.14, 0.935, -0.18, 0.99);
    const nacelleGeo = extrudeFront(nacelleShape, 0.14, { bevel: 0.024, bevelSegs: 2, curveSegs: 8, zCenter: -0.025 });

    // 精致小巧开放式奶油/镀铬前网篮（仅细框条，通透可爱绝非白砖！）
    const basketTop = curvedTube(
      [
        [0.105, 0.82, 0.09],
        [0.11, 0.82, 0.21],
        [-0.11, 0.82, 0.21],
        [-0.105, 0.82, 0.09],
        [0.105, 0.82, 0.09],
      ],
      0.007,
      8,
      4
    );
    const basketBot = curvedTube(
      [
        [0.085, 0.72, 0.1],
        [0.09, 0.72, 0.195],
        [-0.09, 0.72, 0.195],
        [-0.085, 0.72, 0.1],
        [0.085, 0.72, 0.1],
      ],
      0.007,
      8,
      4
    );

    const forkEntries = [
      // 包覆天空蓝前叉管与颈罩
      { geo: rod([0.072, R, FRONT_AXLE_LOCAL_Z], [0.06, 0.88, -0.05], 0.026, 0.03, 8), color: COL.sky },
      { geo: rod([-0.072, R, FRONT_AXLE_LOCAL_Z], [-0.06, 0.88, -0.05], 0.026, 0.03, 8), color: COL.sky },
      { geo: ellip(0.085, 0.17, 0.065, 0, 0.79, 0.005, -0.22, 0, 0, 10, 6), color: COL.sky },
      // 前胸经典镀铬飞翼横饰 + 红徽标
      { geo: rbox(0.125, 0.024, 0.022, 0, 0.81, 0.062, -0.22, 0, 0, 0.4), color: COL.chrome },
      { geo: ellip(0.026, 0.02, 0.012, 0, 0.81, 0.072, -0.22, 0, 0, 8, 5), color: COL.emblem },
      // 连续光滑弧形奶油前挡泥板
      { geo: frontFenderGeo, color: COL.cream },
      // 轻巧开放式前车篮（镀铬细框 + 4 根斜立柱）
      { geo: basketTop, keepAtDistance:true,color: COL.cream },
      { geo: basketBot, keepAtDistance:true,color: COL.cream },
      { geo: rod([0.105, 0.82, 0.21], [0.09, 0.72, 0.195], 0.006, 0.006, 5), color: COL.cream },
      { geo: rod([-0.105, 0.82, 0.21], [-0.09, 0.72, 0.195], 0.006, 0.006, 5), color: COL.cream },
      { geo: rod([0.1, 0.82, 0.095], [0.085, 0.72, 0.1], 0.006, 0.006, 5), color: COL.cream },
      { geo: rod([-0.1, 0.82, 0.095], [-0.085, 0.72, 0.1], 0.006, 0.006, 5), color: COL.cream },
      { geo: rod([0, 0.82, 0.21], [0, 0.72, 0.195], 0.006, 0.006, 5), color: COL.cream },
      // 车把一体壳 + 圆润镀铬大灯碗
      { geo: nacelleGeo, color: COL.sky },
      { geo: headlightBowlGeo, color: COL.chrome },
      // 优雅后掠镀铬车把与软胶握把
      { geo: curvedTube([[0.12, 1.0, -0.04], [0.22, 1.005, -0.065], [0.3, 1.0, -0.09]], 0.014, 6, 6), color: COL.chrome },
      { geo: curvedTube([[-0.12, 1.0, -0.04], [-0.22, 1.005, -0.065], [-0.3, 1.0, -0.09]], 0.014, 6, 6), color: COL.chrome },
      { keepAtDistance:true,geo: rod([0.21, 1.003, -0.065], [0.31, 1.0, -0.092], 0.021, 0.021, 8), color: COL.dark },
      { keepAtDistance:true,geo: rod([-0.21, 1.003, -0.065], [-0.31, 1.0, -0.092], 0.021, 0.021, 8), color: COL.dark },
      // 精致弯曲镀铬后视镜杆 + 圆润镜壳
      { keepAtDistance:true,geo: curvedTube([[0.17, 1.03, -0.05], [0.21, 1.11, -0.065], [0.245, 1.16, -0.072]], 0.006, 3, 4), color: COL.chrome },
      { keepAtDistance:true,geo: curvedTube([[-0.17, 1.03, -0.05], [-0.21, 1.11, -0.065], [-0.245, 1.16, -0.072]], 0.006, 3, 4), color: COL.chrome },
      { keepAtDistance:true,geo: ellip(0.044, 0.044, 0.016, 0.25, 1.165, -0.075, 0, 0, 0, 8, 4), color: COL.chrome },
      { keepAtDistance:true,geo: ellip(0.044, 0.044, 0.016, -0.25, 1.165, -0.075, 0, 0, 0, 8, 4), color: COL.chrome },
      // 前转向灯纤细支架
      { geo: cylX(0.008, 0.29, 0, 0.95, 0.045, 6), color: COL.chrome },
    ];
    roundLamp(forkEntries, 0.98, 0.112, 0.068);
    motorcycleMirrors(forkEntries, 0.25, 1.165, -0.089, 0.039);
    bikeGauge(forkEntries, 1, 0, 1.038, -0.084, 0.045, 1.05);
    const wire = new Relief();
    for (let k = -3; k <= 3; k++) {
      wire.strip(
        [
          [0.024 * k, 0.818, 0.211],
          [0.022 * k, 0.72, 0.196],
        ],
        [0.004, 0, 0],
        0x85786c,
        3,
      );
    }
    for (const side of [-1, 1]) {
      for (let j = 1; j <= 3; j++) {
        const t = j * 0.25,
          y = 0.72 + t * 0.1,
          x = (0.09 + t * 0.015) * side,
          z = 0.195 + t * 0.015;
        wire.strip(
          [
            [0, y, z],
            [x, y, z],
          ],
          [0, 0.004, 0],
          0xb29e7c,
          3,
        );
        wire.strip(
          [
            [x, y, z],
            [x * 0.94, y, 0.099],
          ],
          [0, 0.004, 0],
          0x9b8a71,
          side,
        );
      }
      for (let j = 1; j <= 2; j++) {
        wire.strip(
          [
            [side * 0.088, 0.722, 0.1 + j * 0.029],
            [side * 0.104, 0.818, 0.096 + j * 0.033],
          ],
          [0, 0, 0.003],
          0x947856,
          side,
        );
      }
      wire.turn(
        side,
        0.097 * side,
        R,
        FRONT_AXLE_LOCAL_Z,
        [
          [0.028, 0, 0x344557],
          [0, 0.003, 0xc0c8cf],
        ],
        8,
      );
      wire.strip(
        [
          [0.093 * side, 0.374, 0.018],
          [0.082 * side, 0.59, -0.023],
        ],
        [0, 0.012, 0.008],
        0xb8dfff,
        side,
      );
    }
    forkEntries.push({ geo: wire.geometry(), keepAtDistance: true });
    const forkGeo = mergeParts(forkEntries, 'SuperCubFork');

    const wheelGeo = roadWheel(R, 0.079, {
      bike: true,
      compact: true,
      spokes: 16,
      twist: 0.234,
      rim: 0xb7bfcb,
      edge: 0xe1e4d8,
      cap: 0x4d5a66,
      spoke: 0.043,
      dish: 0.757,
      rotor: false,
      studs: 0,
      center: 0.202,
    });

    // --- 4. 左侧边撑 ---
    const kickstandGeo = mergeParts(
      [{ geo: rod([0.11, 0.26, -0.14], [0.27, 0.01, -0.24], 0.012, 0.01, 6), color: COL.dark }],
      'SuperCubKickstand'
    );

    // --- 5. 动态灯组 ---
    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'head', boneIdx: 1, items: [{ geo: cylZ(0.068, 0.068, 0.02, 0, 0.98, 0.102, 12) }] },
        { rangeKey: 'tail', boneIdx: 0, items: [{ geo: cylZ(0.032, 0.032, 0.02, 0, 0.62, -0.942, 10) }] },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: ellip(0.022, 0.022, 0.02, 0.135, 0.62, -0.875, 0, 0, 0, 8, 5) },
            { geo: ellip(0.022, 0.022, 0.02, -0.135, 0.62, -0.875, 0, 0, 0, 8, 5) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 1,
          items: [
            { geo: ellip(0.022, 0.022, 0.02, 0.155, 0.95, 0.05, 0, 0, 0, 8, 5) },
            { geo: ellip(0.022, 0.022, 0.02, -0.155, 0.95, 0.05, 0, 0, 0, 8, 5) },
          ],
        },
      ],
      FORK_Z,
      'SuperCubLamps'
    );

    // --- 6. 叠加光锥与光晕 ---
    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 1, items: [{ geo: buildHeadBeamGeo(0.98, 0.115, 5.2, 0.76) }] },
        { rangeKey: 'headGlow', boneIdx: 1, items: [{ geo: buildFxHalo(0, 0.98, 0.12, 0.12, false) }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [
            { geo: buildFxHalo(0.135, 0.62, -0.895, 0.09, true) },
            { geo: buildFxHalo(-0.135, 0.62, -0.895, 0.09, true) },
          ],
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 1,
          items: [
            { geo: buildFxHalo(0.155, 0.95, 0.072, 0.09, false) },
            { geo: buildFxHalo(-0.155, 0.95, 0.072, 0.09, false) },
          ],
        },
      ],
      FORK_Z,
      'SuperCubFxGlow'
    );

    return {
      bodyGeo,
      forkGeo,
      frontWheelGeo: wheelGeo,
      rearWheelGeo: wheelGeo,
      kickstandGeo,
      lampsTpl,
      fxGlowTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontAxleLocalZ: FRONT_AXLE_LOCAL_Z,
      headSpotPos: [0, 0.98, 0.13],
      blobRx: 0.4,
      blobRz: 0.9,
      blobZ: -0.02,
      pillionZ: -0.58,
    };
  });
}

// ===========================================================================
// 2. Vespa Primavera 150（维斯帕 · 意式曲面精雕复古踏板）
// ===========================================================================
function getVespaPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'vespa_v2', () => {
    const D = CLASSIC_MOTO_DIMS.vespa;
    const R = D.wheelR; // 0.24
    const REAR_Z = -0.62;
    const FORK_Z = 0.58;
    const FRONT_AXLE_LOCAL_Z = 0.06; // world +0.64 -> wheelBase = 1.26

    const COL = {
      mint: 0x7fd1b9,
      mintDeep: 0x5eb29a,
      leather: 0x9e5b34,
      leatherPiping: 0xebd3b6,
      chrome: 0xb7bcb6,
      whitewall: 0xf5f1e6,
      silver: 0xbcc4ce,
      dark: 0x262a32,
      tire: 0x191b20,
      dial: 0xf7f4eb,
    };

    // --- 1. 主车体：意式流线收腰前盾 + 一体曲线踏板 + 饱满水滴蜂腰后体 ---
    // 标志性上窄下宽圆润意式前盾（ExtrudeFront + 三维凸弧塑形）
    const apronShape = new THREE.Shape();
    apronShape.moveTo(-0.115, 0.89);
    apronShape.quadraticCurveTo(0, 0.91, 0.115, 0.89);
    apronShape.bezierCurveTo(0.22, 0.78, 0.23, 0.52, 0.21, 0.27);
    apronShape.quadraticCurveTo(0.18, 0.23, 0.09, 0.23);
    apronShape.lineTo(-0.09, 0.23);
    apronShape.quadraticCurveTo(-0.18, 0.23, -0.21, 0.27);
    apronShape.bezierCurveTo(-0.23, 0.52, -0.22, 0.78, -0.115, 0.89);
    const frontApronGeo = extrudeFront(apronShape, 0.065, {
      bevel: 0.02,
      bevelSegs: 2,
      curveSegs: 8,
      zCenter: 0,
      deform: (x, y, z) => {
        // 意式优雅后倾 + 饱满前凸弧面
        const t = THREE.MathUtils.clamp((y - 0.23) / 0.67, 0, 1);
        const sweepZ = 0.44 + t * 0.15 + Math.sin(t * Math.PI) * 0.035;
        const convex = -1.35 * x * x;
        return [x, y, z + sweepZ + convex];
      },
    });

    // 标志性浮雕中轴“领带”喇叭鼻（圆润水滴状隆起）
    const tieShape = new THREE.Shape();
    tieShape.moveTo(-0.038, 0.86);
    tieShape.quadraticCurveTo(0, 0.88, 0.038, 0.86);
    tieShape.quadraticCurveTo(0.055, 0.68, 0.044, 0.53);
    tieShape.quadraticCurveTo(0, 0.47, -0.044, 0.53);
    tieShape.quadraticCurveTo(-0.055, 0.68, -0.038, 0.86);
    const hornTieGeo = extrudeFront(tieShape, 0.04, {
      bevel: 0.012,
      bevelSegs: 2,
      curveSegs: 7,
      zCenter: 0,
      deform: (x, y, z) => {
        const t = THREE.MathUtils.clamp((y - 0.23) / 0.67, 0, 1);
        const sweepZ = 0.48 + t * 0.15 + Math.sin(t * Math.PI) * 0.042;
        return [x, y, z + sweepZ - 0.9 * x * x];
      },
    });

    // 一体化光滑曲线踏板与后蜂腰车体主轮廓（ExtrudeSide 连续无拼接！）
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0.42, 0.28);
    hullShape.lineTo(0.04, 0.28); // 平踏板区
    hullShape.quadraticCurveTo(-0.04, 0.29, -0.06, 0.46); // 坐桶前立面圆弧过渡
    hullShape.quadraticCurveTo(-0.08, 0.72, -0.18, 0.73); // 坐垫下方肩线
    hullShape.quadraticCurveTo(-0.56, 0.74, -0.78, 0.66); // 经典优雅下沉弧背
    hullShape.quadraticCurveTo(-0.88, 0.6, -0.86, 0.46); // 圆润尾尖
    hullShape.quadraticCurveTo(-0.8, 0.36, -0.62, 0.34); // 尾下收拢
    hullShape.quadraticCurveTo(-0.36, 0.22, -0.12, 0.22); // 底部弧线
    hullShape.lineTo(0.38, 0.22);
    hullShape.quadraticCurveTo(0.45, 0.23, 0.42, 0.28);
    const vespaHullGeo = extrudeSide(hullShape, 0.36, {
      bevel: 0.032,
      bevelSize: 0.026,
      bevelSegs: 2,
      curveSegs: 8,
      deform: (x, y, z) => {
        // 踏板区略宽平，后段圆润收尖，呈现真正意大利一体冲压钢壳曲线
        if (z < -0.52) {
          const t = THREE.MathUtils.clamp((-0.52 - z) / 0.35, 0, 1);
          return [x * THREE.MathUtils.lerp(1.0, 0.56, t * t), y, z];
        }
        return [x, y, z];
      },
    });

    // 标志性圆润饱满水滴“黄蜂臀”双侧鼓包（光滑椭球无缝融合车尾）
    const cowlL = ellip(0.145, 0.2, 0.38, 0.13, 0.5, -0.46, -0.1, 0.09, 0, 10, 6);
    const cowlR = ellip(0.145, 0.2, 0.38, -0.13, 0.5, -0.46, -0.1, -0.09, 0, 10, 6);

    // 焦糖棕意式真皮流线马鞍坐垫（曲线廓形）
    const vespaSeatShape = new THREE.Shape();
    vespaSeatShape.moveTo(-0.02, 0.74);
    vespaSeatShape.quadraticCurveTo(-0.14, 0.82, -0.34, 0.825);
    vespaSeatShape.quadraticCurveTo(-0.56, 0.835, -0.64, 0.795);
    vespaSeatShape.quadraticCurveTo(-0.67, 0.74, -0.61, 0.72);
    vespaSeatShape.lineTo(-0.06, 0.715);
    vespaSeatShape.quadraticCurveTo(-0.01, 0.72, -0.02, 0.74);
    const vespaSeatGeo = extrudeSide(vespaSeatShape, 0.3, {
      bevel: 0.032,
      bevelSize: 0.028,
      bevelSegs: 1,
      curveSegs: 5,
      deform: (x, y, z) => {
        const t = THREE.MathUtils.clamp((-0.02 - z) / 0.62, 0, 1);
        return [x * THREE.MathUtils.lerp(0.76, 1.0, Math.sin(t * Math.PI * 0.72)), y, z];
      },
    });

    // 镀铬前盾弧形包边饰条（TubeGeometry 贴合盾缘）
    const trimL = curvedTube(
      [
        [0.12, 0.88, 0.57],
        [0.195, 0.7, 0.525],
        [0.21, 0.48, 0.465],
        [0.195, 0.26, 0.4],
      ],
      0.009,
      6,
      4
    );
    const trimR = curvedTube(
      [
        [-0.12, 0.88, 0.57],
        [-0.195, 0.7, 0.525],
        [-0.21, 0.48, 0.465],
        [-0.195, 0.26, 0.4],
      ],
      0.009,
      6,
      4
    );

    // 镀铬 U 型优雅曲线后扶手
    const grabRail = curvedTube(
      [
        [0.155, 0.76, -0.48],
        [0.16, 0.79, -0.71],
        [0.11, 0.8, -0.77],
        [-0.11, 0.8, -0.77],
        [-0.16, 0.79, -0.71],
        [-0.155, 0.76, -0.48],
      ],
      0.012,
      10,
      5
    );

    // 奶油色坐垫缝线滚边
    const pipingL = curvedTube([[0.12, 0.73, -0.07], [0.155, 0.735, -0.34], [0.14, 0.73, -0.6]], 0.009, 6, 4);
    const pipingR = curvedTube([[-0.12, 0.73, -0.07], [-0.155, 0.735, -0.34], [-0.14, 0.73, -0.6]], 0.009, 6, 4);

    const bodyEntries = [
      { geo: frontApronGeo, color: COL.mint },
      { geo: hornTieGeo, color: COL.mint },
      { geo: trimL, color: COL.chrome },
      { geo: trimR, color: COL.chrome },
      // 领带中轴三道镀铬进气饰条 + 顶部铭牌
      { geo: sbox(0.056, 0.014, 0.02, 0, 0.72, 0.625, -0.24, 0, 0), color: COL.chrome },
      { geo: sbox(0.052, 0.014, 0.02, 0, 0.675, 0.614, -0.24, 0, 0), color: COL.chrome },
      { geo: sbox(0.046, 0.014, 0.02, 0, 0.63, 0.602, -0.24, 0, 0), color: COL.chrome },
      { geo: ellip(0.022, 0.026, 0.012, 0, 0.79, 0.636, -0.24, 0, 0, 6, 4), color: COL.chrome },
      // 盾牌背面圆润储物盒
      { geo: ellip(0.15, 0.12, 0.06, 0, 0.63, 0.43, -0.2, 0, 0, 10, 6), color: COL.mintDeep },
      // 一体曲线踏板与后车体 + 饱满水滴双臀
      { geo: vespaHullGeo, color: COL.mint },
      { geo: cowlL, color: COL.mint },
      { geo: cowlR, color: COL.mint },
      // 踏板中央圆脊与防滑胶条
      { geo: ellip(0.055, 0.038, 0.21, 0, 0.285, 0.19, 0, 0, 0, 8, 6), color: COL.mint },
      { geo: sbox(0.026, 0.01, 0.34, 0.13, 0.288, 0.19), color: COL.dark },
      { geo: sbox(0.026, 0.01, 0.34, -0.13, 0.288, 0.19), color: COL.dark },
      { geo: sbox(0.026, 0.01, 0.34, 0.08, 0.288, 0.19), color: COL.dark },
      { geo: sbox(0.026, 0.01, 0.34, -0.08, 0.288, 0.19), color: COL.dark },
      // 焦糖棕意式真皮坐垫 + 滚边 + 后扶手
      { geo: vespaSeatGeo, color: COL.leather },
      { geo: pipingL, color: COL.leatherPiping },
      { geo: pipingR, color: COL.leatherPiping },
      { geo: grabRail, color: COL.chrome },
      // 左侧流线银色 CVT 传动箱 + 右侧旋压排气筒（带镀铬防烫盖）
      { geo: ellip(0.045, 0.068, 0.22, 0.125, 0.26, -0.46, 0, 0, 0, 10, 6), color: COL.silver },
      { geo: latheZ([[0.036, 0.15], [0.052, 0.06], [0.052, -0.12], [0.034, -0.17]], 10, -0.15, 0.25, -0.52), color: COL.dark },
      { geo: ellip(0.014, 0.042, 0.13, -0.2, 0.26, -0.52, 0, 0, 0, 8, 5), color: COL.chrome },
      // 圆润镀铬尾灯框与牌照泥板
      { geo: rbox(0.105, 0.095, 0.038, 0, 0.585, -0.845, 0.16, 0, 0, 0.42), color: COL.chrome },
      { geo: sbox(0.11, 0.13, 0.018, 0, 0.37, -0.84, 0.25, 0, 0), color: COL.dark },
    ];
    const vespaTrim = new Relief();
    // Follow the compound curve of each engine cowl. Cast louvers and a
    // waist highlight read even in the compact third-person camera.
    for (const sign of [-1, 1]) {
      const at = (y, z) => [
        sign *
          (0.135 +
            0.145 * Math.sqrt(Math.max(0.025, 1 - ((y - 0.5) / 0.2) ** 2 - ((z + 0.46) / 0.38) ** 2)) +
            0.081 * (z + 0.46)),
        y,
        z,
      ];
      for (let i = 0; i < 4; i++) {
        const y = 0.464 + 0.027 * i;
        const path = [at(y, -0.666 + i * 0.017), at(y + 0.009, -0.561), at(y + 0.011, -0.468 + i * 0.019)];
        vespaTrim.strip(path, [0, 0.012, 0], 0x2a5555, sign);
        vespaTrim.strip(path, [0, -0.004, 0], 0xbee1d3, sign);
      }
      vespaTrim.strip(
        [at(0.576, -0.686), at(0.617, -0.573), at(0.622, -0.428), at(0.607, -0.279)],
        [0, 0.008, 0],
        0xd4ede5,
        sign,
      );
      vespaTrim.strip(
        [
          [sign * 0.117, 0.747, -0.041],
          [sign * 0.136, 0.739, -0.198],
          [sign * 0.152, 0.741, -0.389],
          [sign * 0.15, 0.747, -0.607],
        ],
        [0, -0.012, 0],
        0xf1d1a8,
        sign,
      );
      vespaTrim.strip(
        [
          [sign * 0.154, 0.736, -0.369],
          [sign * 0.15, 0.823, -0.37],
          [sign * 0.104, 0.849, -0.37],
        ],
        [0, 0, -0.022],
        0x714022,
        sign,
      );
      vespaTrim.strip(
        [
          [sign * 0.193, 0.29, 0.341],
          [sign * 0.195, 0.29, -0.02],
          [sign * 0.189, 0.333, -0.207],
        ],
        [0, 0.013, 0],
        0x336968,
        sign,
      );
      vespaTrim.strip(
        [
          [sign * 0.197, 0.301, 0.345],
          [sign * 0.2, 0.301, -0.068],
          [sign * 0.2, 0.346, -0.226],
        ],
        [0, 0.008, 0],
        0xcee9df,
        sign,
      );
      vespaTrim.strip(
        [
          [sign * 0.195, 0.28, 0.414],
          [sign * 0.222, 0.479, 0.473],
          [sign * 0.207, 0.716, 0.535],
          [sign * 0.131, 0.874, 0.584],
        ],
        [0.011 * sign, 0.001, -0.005],
        0xdee3d5,
        3,
      );
    }
    vespaTrim.strip(
      [
        [-0.122, 0.855, -0.375],
        [0.122, 0.855, -0.375],
      ],
      [0, 0, -0.022],
      0x6a3824,
      2,
    );
    vespaTrim.bezel(0, 0.706, 0.635, 0.058, 0.188, 0.021, 0x27534e);
    for (let k = 0; k < 4; k++) vespaTrim.bezel(0, 0.645 + 0.027 * k, 0.639, 0.057, 0.01, 0.004, 0xb8c6bc);
    vespaTrim.turn(
      3,
      0,
      0.789,
      0.648,
      [
        [0.026, 0, 0x919da1],
        [0.021, 0.003, 0x215663],
        [0, 0.004, 0x59767b],
      ],
      8,
    );
    vespaTrim.surround(0, 0.583, -0.881, 0.116, 0.097, 0.025, 0.016, -0.006, 0x687982, -1);
    vespaTrim.bezel(0, 0.603, -0.888, 0.064, 0.007, 0.003, 0xff9284, -1);
    vespaTrim.bezel(0, 0.49, -0.86, 0.135, 0.027, 0.008, 0x273d37, -1);
    bodyEntries.push({ geo: vespaTrim.geometry(), nearOnly: true });
    bikePlate(bodyEntries, 'vespa', 0.391, -0.878, 0.17);
    const bodyGeo = mergeParts(bodyEntries, 'VespaBody');

    // --- 2. 前叉与龙头：圆润拱形薄荷前泥瓦 + 流线一体龙头 + 旋压镀铬圆灯圈 + 双圆镀铬后视镜 ---
    const frontFenderGeo = smoothFender(R + 0.058, 0.145, 0.034, -0.55, 1.02, R, FRONT_AXLE_LOCAL_Z, 0.014, 12);
    // 标志性一体化柔和曲线车头把壳（Headset）
    const headsetShape = new THREE.Shape();
    headsetShape.moveTo(-0.21, 1.005);
    headsetShape.quadraticCurveTo(-0.12, 1.075, 0, 1.08);
    headsetShape.quadraticCurveTo(0.12, 1.075, 0.21, 1.005);
    headsetShape.quadraticCurveTo(0.17, 0.94, 0, 0.94);
    headsetShape.quadraticCurveTo(-0.17, 0.94, -0.21, 1.005);
    const headsetGeo = extrudeFront(headsetShape, 0.15, { bevel: 0.026, bevelSegs: 2, curveSegs: 8, zCenter: -0.04 });
    // 旋压镀铬圆灯环
    const headBezelGeo = latheZ(
      [
        [0.068, -0.01],
        [0.082, 0.005],
        [0.082, 0.032],
        [0.072, 0.042],
      ],
      14,
      0,
      1.01,
      0.042
    );

    const forkEntries = [
      // 单侧银色摇臂前叉 + 镀铬小避震（右侧敞开，真维斯帕韵味）
      { geo: rod([0.052, R, FRONT_AXLE_LOCAL_Z], [0.02, 0.88, -0.05], 0.024, 0.026, 8), color: COL.silver },
      { geo: rod([0.072, R + 0.03, FRONT_AXLE_LOCAL_Z + 0.02], [0.058, 0.52, 0.02], 0.019, 0.019, 8), color: COL.chrome },
      // 饱满圆润弧形前泥瓦 + 镀铬标志冠饰
      { geo: frontFenderGeo, color: COL.mint },
      { geo: ellip(0.012, 0.018, 0.048, 0, R + 0.095, FRONT_AXLE_LOCAL_Z + 0.08, 0.25, 0, 0, 8, 5), color: COL.chrome },
      // 一体化柔和把壳 + 镀铬圆大灯圈 + 复古白表盘
      { geo: headsetGeo, color: COL.mint },
      { geo: headBezelGeo, color: COL.chrome },
      { geo: cyl(0.048, 0.048, 0.012, 0, 1.08, -0.04, -0.18, 0, 0, 12), color: COL.dial },
      // 焦糖棕手把胶套 + 镀铬把端堵头
      { keepAtDistance:true,geo: rod([0.19, 1.01, -0.052], [0.32, 1.01, -0.082], 0.022, 0.022, 8), color: COL.leather },
      { keepAtDistance:true,geo: rod([-0.19, 1.01, -0.052], [-0.32, 1.01, -0.082], 0.022, 0.022, 8), color: COL.leather },
      { geo: ellip(0.014, 0.022, 0.022, 0.325, 1.01, -0.083, 0, 0, 0, 6, 5), color: COL.chrome },
      { geo: ellip(0.014, 0.022, 0.022, -0.325, 1.01, -0.083, 0, 0, 0, 6, 5), color: COL.chrome },
      // 优雅弧形镀铬后视镜杆 + 纯圆镜壳
      { keepAtDistance:true,geo: curvedTube([[0.16, 1.05, -0.05], [0.22, 1.13, -0.065], [0.265, 1.185, -0.072]], 0.0065, 3, 4), color: COL.chrome },
      { keepAtDistance:true,geo: curvedTube([[-0.16, 1.05, -0.05], [-0.22, 1.13, -0.065], [-0.265, 1.185, -0.072]], 0.0065, 3, 4), color: COL.chrome },
      { keepAtDistance:true,geo: ellip(0.048, 0.048, 0.018, 0.27, 1.19, -0.074, 0, 0, 0, 8, 4), color: COL.chrome },
      { keepAtDistance:true,geo: ellip(0.048, 0.048, 0.018, -0.27, 1.19, -0.074, 0, 0, 0, 8, 4), color: COL.chrome },
    ];
    roundLamp(forkEntries, 1.01, 0.09, 0.07);
    motorcycleMirrors(forkEntries, 0.27, 1.19, -0.09, 0.044);
    bikeGauge(forkEntries, 1, 0, 1.09, -0.054, 0.047, 1.34);
    const trim = new Relief();
    trim.turn(
      1,
      0.09,
      R,
      FRONT_AXLE_LOCAL_Z,
      [
        [0.029, 0, 0x424d58],
        [0.02, 0.006, 0xaeb7bc],
        [0, 0.009, 0x29343b],
      ],
      10,
    );
    shockWinding(trim, 0.073, 0.295, 0.077, 0.153, -0.041, 0.022, 0x25474b);
    forkEntries.push({ geo: trim.geometry(), nearOnly: true });
    const forkGeo = mergeParts(forkEntries, 'VespaFork');

    const wheelGeo = roadWheel(R, 0.1, {
      bike: true,
      compact: true,
      spokes: 5,
      twist: 0.264,
      spoke: 0.329,
      plate: true,
      center: 0.245,
      rim: 0xabb5c1,
      inset: 0x39434d,
      cap: 0x12574d,
      dish: 0.698,
      whitewall: COL.whitewall,
      rotor: false,
      studs: 4,
    });

    // --- 4. 左侧边撑 ---
    const kickstandGeo = mergeParts(
      [{ geo: rod([0.14, 0.24, -0.08], [0.28, 0.01, -0.18], 0.012, 0.01, 6), color: COL.chrome }],
      'VespaKickstand'
    );

    // --- 5. 动态灯组 ---
    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'head', boneIdx: 1, items: [{ geo: cylZ(0.07, 0.07, 0.02, 0, 1.01, 0.08, 12) }] },
        { rangeKey: 'tail', boneIdx: 0, items: [{ geo: sbox(0.08, 0.068, 0.022, 0, 0.585, -0.868, 0.16, 0, 0) }] },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: ellip(0.018, 0.028, 0.014, 0.168, 0.55, -0.78, 0, 0.35, 0, 6, 5) },
            { geo: ellip(0.018, 0.028, 0.014, -0.168, 0.55, -0.78, 0, -0.35, 0, 6, 5) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 0,
          items: [
            { geo: ellip(0.018, 0.038, 0.014, 0.148, 0.64, 0.558, -0.24, 0.18, 0, 6, 5) },
            { geo: ellip(0.018, 0.038, 0.014, -0.148, 0.64, 0.558, -0.24, -0.18, 0, 6, 5) },
          ],
        },
      ],
      FORK_Z,
      'VespaLamps'
    );

    // --- 6. 叠加光锥与光晕 ---
    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 1, items: [{ geo: buildHeadBeamGeo(1.01, 0.095, 5.2, 0.78) }] },
        { rangeKey: 'headGlow', boneIdx: 1, items: [{ geo: buildFxHalo(0, 1.01, 0.098, 0.12, false) }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [
            { geo: buildFxHalo(0.175, 0.55, -0.805, 0.09, true) },
            { geo: buildFxHalo(-0.175, 0.55, -0.805, 0.09, true) },
          ],
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 0,
          items: [
            { geo: buildFxHalo(0.155, 0.64, 0.585, 0.09, false) },
            { geo: buildFxHalo(-0.155, 0.64, 0.585, 0.09, false) },
          ],
        },
      ],
      FORK_Z,
      'VespaFxGlow'
    );

    return {
      bodyGeo,
      forkGeo,
      frontWheelGeo: wheelGeo,
      rearWheelGeo: wheelGeo,
      kickstandGeo,
      lampsTpl,
      fxGlowTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontAxleLocalZ: FRONT_AXLE_LOCAL_Z,
      headSpotPos: [0, 1.01, 0.12],
      blobRx: 0.42,
      blobRz: 0.88,
      blobZ: -0.02,
      pillionZ: -0.5,
    };
  });
}

// ===========================================================================
// 3. 本田 CB400 Super Four（红白经典四缸街车 · 曲面雕塑重制版）
// ===========================================================================
function getCB400Prototype() {
  return getOrCreateCached(PROTO_CACHE, 'cb400_v2', () => {
    const D = CLASSIC_MOTO_DIMS.cb400;
    const R = D.wheelR; // 0.31
    const REAR_Z = -0.7;
    const FORK_Z = 0.62;
    const FRONT_AXLE_LOCAL_Z = 0.08; // world +0.70 -> wheelBase = 1.40

    const COL = {
      white: 0xf4f5f7,
      crimson: 0xcf2e2e,
      gold: 0xdca834,
      rimGold: 0xc99c3c,
      chrome: 0xa0aeb5,
      alu: 0x8393a2,
      engDark: 0x333842,
      frame: 0x22262e,
      seat: 0x1a1d24,
      tire: 0x17191e,
      dial: 0xf7f8fa,
    };

    // --- 1. 真正雕塑感圆润水滴油箱（饱满圆肩 + 顶部弓脊 + 骑士膝部收腰内凹！）---
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.04, 0.77);
    tankShape.quadraticCurveTo(0.02, 0.91, 0.18, 0.985); // 前隆起弓背
    tankShape.quadraticCurveTo(0.36, 1.01, 0.47, 0.94); // 饱满油箱前肩
    tankShape.quadraticCurveTo(0.51, 0.88, 0.46, 0.81); // 前端收口
    tankShape.quadraticCurveTo(0.28, 0.77, 0.06, 0.74); // 油箱底缘
    tankShape.quadraticCurveTo(-0.02, 0.735, -0.04, 0.77);
    const tankDeform = (x, y, z) => {
      // 水滴形宽度分布：中前部饱满 (z=0.30)，向坐垫自然收窄形成膝部夹持曲线
      const t = THREE.MathUtils.clamp((z + 0.04) / 0.54, 0, 1);
      const bulge = 0.56 + 0.54 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.88);
      // 顶部圆拱柔和收拢
      const topT = THREE.MathUtils.clamp((y - 0.86) / 0.16, 0, 1);
      const crown = 1.0 - 0.28 * topT * topT;
      return [x * bulge * crown, y, z];
    };
    const tankWhiteGeo = extrudeSide(tankShape, 0.34, {
      bevel: 0.042,
      bevelSize: 0.036,
      bevelSegs: 2,
      curveSegs: 9,
      deform: tankDeform,
    });

    // 油箱顶部绯红经典拉花罩（紧贴油箱曲面的薄弧壳）
    const tankRedShape = new THREE.Shape();
    tankRedShape.moveTo(0.01, 0.86);
    tankRedShape.quadraticCurveTo(0.18, 0.995, 0.38, 0.995);
    tankRedShape.quadraticCurveTo(0.475, 0.96, 0.485, 0.9);
    tankRedShape.quadraticCurveTo(0.3, 0.895, 0.05, 0.835);
    tankRedShape.closePath();
    const tankRedGeo = extrudeSide(tankRedShape, 0.352, {
      bevel: 0.022,
      bevelSize: 0.016,
      bevelSegs: 1,
      curveSegs: 8,
      deform: tankDeform,
    });

    // 油箱两侧金色流线腰线（TubeGeometry 紧贴油箱侧面）
    const goldStripeL = curvedTube([[0.115, 0.83, 0.04], [0.17, 0.875, 0.24], [0.162, 0.895, 0.43]], 0.01, 6, 4);
    const goldStripeR = curvedTube([[-0.115, 0.83, 0.04], [-0.17, 0.875, 0.24], [-0.162, 0.895, 0.43]], 0.01, 6, 4);

    // 标志性上翘流线鸭尾整流罩（ExtrudeSide，彻底告别方形尾块！）
    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.46, 0.77);
    tailShape.quadraticCurveTo(-0.68, 0.84, -0.94, 0.86); // 上翘锐利鸭尾顶线
    tailShape.quadraticCurveTo(-0.98, 0.82, -0.94, 0.76); // 尾灯收口
    tailShape.quadraticCurveTo(-0.74, 0.71, -0.46, 0.69); // 底部流畅上收
    tailShape.closePath();
    const tailCowlGeo = extrudeSide(tailShape, 0.25, {
      bevel: 0.024,
      bevelSize: 0.02,
      bevelSegs: 1,
      curveSegs: 4,
      deform: (x, y, z) => {
        const t = THREE.MathUtils.clamp((-0.46 - z) / 0.5, 0, 1);
        return [x * THREE.MathUtils.lerp(1.0, 0.7, t), y, z];
      },
    });
    // 鸭尾绯红赛车条纹
    const tailStripeL = curvedTube([[0.128, 0.765, -0.52], [0.115, 0.805, -0.74], [0.095, 0.825, -0.92]], 0.014, 5, 4);
    const tailStripeR = curvedTube([[-0.128, 0.765, -0.52], [-0.115, 0.805, -0.74], [-0.095, 0.825, -0.92]], 0.014, 5, 4);

    // 阶梯式轮廓双人街车坐垫（前低兜臀，后略翘）
    const cbSeatShape = new THREE.Shape();
    cbSeatShape.moveTo(-0.02, 0.78);
    cbSeatShape.quadraticCurveTo(-0.18, 0.75, -0.34, 0.79); // 骑手低坐窝
    cbSeatShape.quadraticCurveTo(-0.48, 0.85, -0.68, 0.855); // 后座微抬
    cbSeatShape.quadraticCurveTo(-0.72, 0.81, -0.68, 0.78);
    cbSeatShape.lineTo(-0.04, 0.72);
    cbSeatShape.closePath();
    const cbSeatGeo = extrudeSide(cbSeatShape, 0.27, {
      bevel: 0.028,
      bevelSize: 0.024,
      bevelSegs: 1,
      curveSegs: 4,
      deform: (x, y, z) => {
        const t = THREE.MathUtils.clamp((-0.02 - z) / 0.68, 0, 1);
        return [x * THREE.MathUtils.lerp(0.74, 0.96, Math.sin(t * Math.PI * 0.75)), y, z];
      },
    });

    // 4-into-1 优雅弯曲亮铬芭蕉头段排气（4 根独立弯管从四缸前排弧形下探汇入右侧尾段！）
    const headerPipes = [-0.11, -0.038, 0.038, 0.11].map((hx, idx) =>
      curvedTube(
        [
          [hx, 0.56, 0.34],
          [hx * 1.05, 0.42, 0.42 - Math.abs(hx) * 0.2],
          [hx * 0.82, 0.23, 0.31],
          [-0.08 - idx * 0.01, 0.21, 0.02],
          [-0.145, 0.24, -0.18],
        ],
        0.0155,
        7,
        4
      )
    );
    // 旋压亮铬大口径上扬锥形炮筒尾段（LatheGeometry 金属渐变口径）
    const megaphoneGeo = latheZ(
      [
        [0.028, 0.0],
        [0.036, -0.1],
        [0.056, -0.42],
        [0.058, -0.58],
        [0.044, -0.62],
        [0.028, -0.63],
      ],
      10,
      0,
      0,
      0
    );
    megaphoneGeo.rotateX(0.32); // 运动上扬角
    megaphoneGeo.rotateY(0.11); // 微微外撇避开后轮
    megaphoneGeo.translate(-0.15, 0.245, -0.18);

    // 真正外露 4 缸圆柱缸体阵列（告别灰方块！）
    const engineEntries = [];
    for (const cx of [-0.11, -0.037, 0.037, 0.11]) {
      engineEntries.push({ geo: cyl(0.036, 0.034, 0.22, cx, 0.56, 0.23, 0.22, 0, 0, 7), color: COL.alu });
      engineEntries.push({ geo: cyl(0.04, 0.04, 0.042, cx, 0.56, 0.23, 0.22, 0, 0, 7), color: COL.engDark });
    }

    // 后镀铬扶手
    const cbGrabRail = curvedTube(
      [
        [0.125, 0.85, -0.68],
        [0.11, 0.89, -0.86],
        [-0.11, 0.89, -0.86],
        [-0.125, 0.85, -0.68],
      ],
      0.011,
      8,
      4
    );

    const bodyEntries = [
      // 雕塑油箱 + 绯红罩 + 金腰线 + 镀铬油箱盖
      { geo: tankWhiteGeo, color: COL.white },
      { geo: tankRedGeo, color: COL.crimson },
      { geo: goldStripeL, color: COL.gold },
      { geo: goldStripeR, color: COL.gold },
      { geo: cyl(0.035, 0.035, 0.016, 0, 0.99, 0.29, -0.08, 0, 0, 8), color: COL.chrome },
      // 上翘鸭尾 + 阶梯坐垫 + 镀铬后扶手
      { geo: tailCowlGeo, color: COL.white },
      { geo: tailStripeL, color: COL.crimson },
      { geo: tailStripeR, color: COL.crimson },
      { geo: cbSeatGeo, color: COL.seat },
      { geo: cbGrabRail, color: COL.chrome },
      // 双摇篮黑色钢管车架 + 铝制后平叉
      { geo: curvedTube([[0.07, 0.85, 0.5], [0.095, 0.52, 0.44], [0.1, 0.28, 0.3], [0.11, 0.3, -0.16]], 0.016, 7, 4), color: COL.frame },
      { geo: curvedTube([[-0.07, 0.85, 0.5], [-0.095, 0.52, 0.44], [-0.1, 0.28, 0.3], [-0.11, 0.3, -0.16]], 0.016, 7, 4), color: COL.frame },
      { geo: rod([0.085, 0.72, 0.0], [0.105, 0.76, -0.66], 0.014, 0.014, 5), color: COL.frame },
      { geo: rod([-0.085, 0.72, 0.0], [-0.105, 0.76, -0.66], 0.014, 0.014, 5), color: COL.frame },
      { geo: rod([0.11, 0.34, -0.16], [0.125, R, REAR_Z], 0.023, 0.021, 5), color: COL.alu },
      { geo: rod([-0.11, 0.34, -0.16], [-0.125, R, REAR_Z], 0.023, 0.021, 5), color: COL.alu },
      // 外露直列四缸发动机 + 抛光缸头盖 + 圆离合边盖 + 前散热器
      ...engineEntries,
      { geo: sbox(0.32, 0.05, 0.16, 0, 0.67, 0.25, 0.22, 0, 0), color: COL.chrome },
      { geo: ellip(0.14, 0.095, 0.16, 0, 0.35, 0.07, 0, 0, 0, 8, 5), color: COL.engDark },
      { geo: cylX(0.082, 0.36, 0, 0.35, 0.07, 10), color: COL.alu },
      { geo: cylX(0.056, 0.375, 0, 0.35, 0.07, 8), color: COL.chrome },
      { geo: sbox(0.3, 0.19, 0.04, 0, 0.58, 0.43, -0.22, 0, 0), color: COL.frame },
      // 4-into-1 弯曲亮铬芭蕉管 + 锥形炮筒尾段
      ...headerPipes.map((geo) => ({ geo, color: COL.chrome })),
      { geo: megaphoneGeo, color: COL.chrome },
      // 侧护板（三角弧形过渡）
      { geo: ellip(0.11, 0.095, 0.15, 0, 0.62, -0.16, 0, 0, 0, 8, 6), color: COL.frame },
      // Showa 双后减震 + 标志性金色外挂氮气瓶
      { geo: rod([0.135, R + 0.02, REAR_Z + 0.03], [0.13, 0.72, -0.46], 0.024, 0.024, 8), color: COL.frame },
      { geo: rod([-0.135, R + 0.02, REAR_Z + 0.03], [-0.13, 0.72, -0.46], 0.024, 0.024, 8), color: COL.frame },
      { geo: cyl(0.023, 0.023, 0.125, 0.155, 0.65, -0.53, -0.35, 0, 0, 10), color: COL.gold },
      { geo: cyl(0.023, 0.023, 0.125, -0.155, 0.65, -0.53, -0.35, 0, 0, 10), color: COL.gold },
      // 脚踏与牌照泥板
      { geo: cylX(0.014, 0.11, 0.21, 0.33, -0.14, 6), color: COL.alu },
      { geo: cylX(0.014, 0.11, -0.21, 0.33, -0.14, 6), color: COL.alu },
      { geo: cylX(0.013, 0.095, 0.2, 0.42, -0.48, 6), color: COL.alu },
      { geo: cylX(0.013, 0.095, -0.2, 0.42, -0.48, 6), color: COL.alu },
      { geo: sbox(0.12, 0.16, 0.02, 0, 0.6, -0.95, 0.34, 0, 0), color: COL.frame },
      { geo: cylX(0.009, 0.29, 0, 0.72, -0.91, 6), color: COL.frame },
    ];
    const cast = new Relief();
    // Fill the centre of the frame with an inclined four-cylinder block,
    // twin shock springs and removable covers on both sides.
    bodyEntries.push({ geo: sbox(0.312, 0.229, 0.24, 0, 0.548, 0.182, 0.215), color: 0x343a41 });
    bodyEntries.push({ geo: sbox(0.253, 0.126, 0.186, 0, 0.433, 0.167), color: 0x242930 });
    bodyEntries.push({ geo: rod([0, 0.38, -0.052], [0, 0.71, -0.189], 0.032, 0.045), color: 0x252a34 });
    for (const side of [-1, 1]) {
      cast.turn(
        side,
        0.186 * side,
        0.35,
        0.07,
        [
          [0.075, 0, 0x353f4d],
          [0.066, 0.007, 0x8998a6],
          [0.056, 0.012, 0x3c474f],
          [0, 0.015, 0x4a5563],
        ],
        12,
      );
      cast.strip(
        [
          [0.202 * side, 0.35, 0.029],
          [0.202 * side, 0.35, 0.109],
        ],
        [0, 0.009, 0],
        0xb7b8b6,
        side,
      );
      for (let j = 0; j < 7; j++) {
        const y = 0.463 + 0.028 * j,
          z = 0.046 + j * 0.006;
        cast.strip(
          [
            [0.158 * side, y, z],
            [0.158 * side, y, z + 0.224],
          ],
          [0, 0.009, 0.003],
          0x88909a,
          side,
        );
      }
      const panel = [
        [0.126, 0.717, -0.069],
        [0.123, 0.731, -0.36],
        [0.129, 0.548, -0.244],
        [0.136, 0.496, -0.047],
      ].map(([x, y, z]) => [x * side, y, z]);
      cast.face(panel, 0x202935, side, [1.7, 1.2, 0.63, 0.6]);
      cast.strip(
        [
          [0.144 * side, 0.628, -0.114],
          [0.144 * side, 0.659, -0.287],
        ],
        [0, -0.02, 0],
        0xc3312d,
        side,
      );
      cast.strip(
        [
          [0.144 * side, 0.647, -0.112],
          [0.144 * side, 0.677, -0.292],
        ],
        [0, -0.007, 0],
        0xf0cb84,
        side,
      );
      cast.strip(
        [
          [0.136 * side, 0.46, -0.087],
          [0.134 * side, 0.731, -0.41],
        ],
        [0, 0.014, -0.055],
        0x414956,
        side,
      );
      shockWinding(cast, side * 0.133, 0.384, -0.642, 0.229, 0.124, 0.026, 0xd2ba79, 9);
      cast.turn(
        side,
        0.143 * side,
        0.309,
        -0.7,
        [
          [0.035, 0, 0x444951],
          [0.023, 0.003, 0xb4bdc9],
          [0, 0.006, 0x5e6972],
        ],
        8,
      );
      cast.strip(
        [
          [0.148 * side, 0.758, -0.47],
          [0.14 * side, 0.765, -0.7],
          [0.065 * side, 0.79, -0.914],
        ],
        [0, 0.015, 0],
        0x791f24,
        side,
      );
      cast.strip(
        [
          [0.145 * side, 0.823, 0.05],
          [0.178 * side, 0.839, 0.25],
          [0.181 * side, 0.853, 0.39],
        ],
        [0, 0.028, 0.008],
        0x5f1c2a,
        side,
      );
    }
    cast.surround(0, 0.789, -0.987, 0.192, 0.091, 0.026, 0.019, 0.012, 0x332730, -1);
    cast.bezel(0, 0.805, -1.011, 0.113, 0.008, 0.003, 0xee675e, -1);
    cast.turn(
      -3,
      -0.215,
      0.443,
      -0.778,
      [
        [0.037, 0, 0xa1a9b2],
        [0.028, 0.006, 0x1c242e],
        [0, 0.005, 0x10141b],
      ],
      10,
    );
    bodyEntries.push({ geo: cast.geometry(), nearOnly: true });
    bikePlate(bodyEntries, 'cb400', 0.613, -0.989, 0.28);
    const bodyGeo = mergeParts(bodyEntries, 'CB400Body');

    // --- 2. 前叉与龙头：单块光滑运动前泥瓦 + Lathe 经典黑碗铬圈圆大灯 + 倾斜双炮筒铬表 + 弯曲街车把 ---
    const cbFrontFenderGeo = smoothFender(R + 0.042, 0.14, 0.022, -0.68, 0.72, R, FRONT_AXLE_LOCAL_Z, 0.008, 12);
    // 旋压经典子弹头圆大灯黑碗 + 亮铬灯圈
    const cbHeadBucketGeo = latheZ(
      [
        [0.015, -0.095],
        [0.068, -0.068],
        [0.094, -0.01],
        [0.096, 0.032],
      ],
      14,
      0,
      0.88,
      0.095
    );
    const cbHeadRingGeo = latheZ(
      [
        [0.088, 0.026],
        [0.1, 0.035],
        [0.098, 0.058],
        [0.086, 0.064],
      ],
      14,
      0,
      0.88,
      0.095
    );

    // 一体弯曲镀铬街车把
    const cbHandlebar = curvedTube(
      [
        [-0.35, 0.98, -0.07],
        [-0.2, 0.995, -0.055],
        [-0.08, 0.96, -0.075],
        [0.08, 0.96, -0.075],
        [0.2, 0.995, -0.055],
        [0.35, 0.98, -0.07],
      ],
      0.0135,
      10,
      5
    );

    const forkEntries = [
      // 双正立亮铬内管 + 银铝下外筒 + 三星联板
      { geo: rod([0.095, 0.56, 0.01], [0.095, 0.95, -0.085], 0.021, 0.021, 8), color: COL.chrome },
      { geo: rod([-0.095, 0.56, 0.01], [-0.095, 0.95, -0.085], 0.021, 0.021, 8), color: COL.chrome },
      { geo: rod([0.095, R, FRONT_AXLE_LOCAL_Z], [0.095, 0.58, 0.0], 0.028, 0.026, 8), color: COL.alu },
      { geo: rod([-0.095, R, FRONT_AXLE_LOCAL_Z], [-0.095, 0.58, 0.0], 0.028, 0.026, 8), color: COL.alu },
      // 金色前双刹车卡钳
      { geo: sbox(0.036, 0.07, 0.052, 0.082, R - 0.02, FRONT_AXLE_LOCAL_Z - 0.12, 0.2, 0, 0), color: COL.gold },
      { geo: sbox(0.036, 0.07, 0.052, -0.082, R - 0.02, FRONT_AXLE_LOCAL_Z - 0.12, 0.2, 0, 0), color: COL.gold },
      { geo: sbox(0.24, 0.028, 0.072, 0, 0.94, -0.08), color: COL.alu },
      { geo: sbox(0.24, 0.032, 0.072, 0, 0.74, -0.03), color: COL.frame },
      // 单块光滑珍珠白前挡泥板（零重叠零闪烁！）
      { geo: cbFrontFenderGeo, color: COL.white },
      // 经典圆灯碗 + 亮铬圈
      { geo: cbHeadBucketGeo, color: COL.frame },
      { geo: cbHeadRingGeo, color: COL.chrome },
      // 双倾斜炮筒镀铬仪表 + 白表盘
      { geo: cyl(0.044, 0.038, 0.085, 0.064, 1.025, 0.045, 0.65, 0, 0, 10), color: COL.chrome },
      { geo: cyl(0.044, 0.038, 0.085, -0.064, 1.025, 0.045, 0.65, 0, 0, 10), color: COL.chrome },
      { geo: cyl(0.038, 0.038, 0.01, 0.064, 1.05, 0.014, 0.65, 0, 0, 10), color: COL.dial },
      { geo: cyl(0.038, 0.038, 0.01, -0.064, 1.05, 0.014, 0.65, 0, 0, 10), color: COL.dial },
      // 一体弯曲街车把 + 黑胶握把
      { geo: cbHandlebar, color: COL.chrome },
      { keepAtDistance:true,geo: rod([0.23, 0.99, -0.06], [0.36, 0.98, -0.072], 0.022, 0.022, 8), color: COL.seat },
      { keepAtDistance:true,geo: rod([-0.23, 0.99, -0.06], [-0.36, 0.98, -0.072], 0.022, 0.022, 8), color: COL.seat },
      // 双圆镀铬后视镜
      { keepAtDistance:true,geo: curvedTube([[0.22, 1.0, -0.06], [0.26, 1.08, -0.075], [0.295, 1.135, -0.082]], 0.0065, 3, 4), color: COL.chrome },
      { keepAtDistance:true,geo: curvedTube([[-0.22, 1.0, -0.06], [-0.26, 1.08, -0.075], [-0.295, 1.135, -0.082]], 0.0065, 3, 4), color: COL.chrome },
      { keepAtDistance:true,geo: ellip(0.046, 0.046, 0.016, 0.3, 1.14, -0.084, 0, 0, 0, 8, 4), color: COL.chrome },
      { keepAtDistance:true,geo: ellip(0.046, 0.046, 0.016, -0.3, 1.14, -0.084, 0, 0, 0, 8, 4), color: COL.chrome },
      // 前转向灯支架
      { geo: cylX(0.009, 0.32, 0, 0.85, 0.08, 6), color: COL.frame },
    ];
    roundLamp(forkEntries, 0.88, 0.16, 0.086);
    motorcycleMirrors(forkEntries, 0.3, 1.14, -0.097, 0.042);
    for (const side of [-1, 1]) {
      bikeGauge(forkEntries, side === 1 ? 0 : 2, 0.064 * side, 1.063, 0.016, 0.04, 0.891);
      forkEntries.push({ geo: cyl(0.031, 0.031, 0.024, 0.095 * side, 0.576, 0.005, -0.252), color: 0x262b33 });
    }
    const forkGeo = mergeParts(forkEntries, 'CB400Fork');

    const wheelStyle = {
      bike: true,
      compact: true,
      spokes: 6,
      twist: 0.14,
      rim: 0xc59545,
      edge: 0xf4cf84,
      cap: 0x373d47,
      spoke: 0.17,
      dish: 0.77,
      studs: 4,
    };
    const frontWheelGeo = roadWheel(R, 0.105, { ...wheelStyle, rotor: 'both' });
    const rearWheelGeo = roadWheel(R, 0.135, wheelStyle);

    // --- 4. 左侧边撑 ---
    const kickstandGeo = mergeParts(
      [{ geo: rod([0.13, 0.29, -0.14], [0.3, 0.01, -0.26], 0.013, 0.011, 6), color: COL.frame }],
      'CB400Kickstand'
    );

    // --- 5. 动态灯组 ---
    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'head', boneIdx: 1, items: [{ geo: cylZ(0.086, 0.086, 0.02, 0, 0.88, 0.15, 12) }] },
        { rangeKey: 'tail', boneIdx: 0, items: [{ geo: sbox(0.145, 0.056, 0.028, 0, 0.79, -0.989, -0.18, 0, 0) }] },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: ellip(0.022, 0.022, 0.024, 0.16, 0.72, -0.915, 0, 0, 0, 8, 5) },
            { geo: ellip(0.022, 0.022, 0.024, -0.16, 0.72, -0.915, 0, 0, 0, 8, 5) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 1,
          items: [
            { geo: ellip(0.022, 0.022, 0.024, 0.17, 0.85, 0.085, 0, 0, 0, 8, 5) },
            { geo: ellip(0.022, 0.022, 0.024, -0.17, 0.85, 0.085, 0, 0, 0, 8, 5) },
          ],
        },
      ],
      FORK_Z,
      'CB400Lamps'
    );

    // --- 6. 叠加光锥与光晕 ---
    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 1, items: [{ geo: buildHeadBeamGeo(0.88, 0.165, 6.0, 0.88) }] },
        { rangeKey: 'headGlow', boneIdx: 1, items: [{ geo: buildFxHalo(0, 0.88, 0.168, 0.14, false) }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [
            { geo: buildFxHalo(0.16, 0.72, -0.94, 0.095, true) },
            { geo: buildFxHalo(-0.16, 0.72, -0.94, 0.095, true) },
          ],
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 1,
          items: [
            { geo: buildFxHalo(0.17, 0.85, 0.11, 0.095, false) },
            { geo: buildFxHalo(-0.17, 0.85, 0.11, 0.095, false) },
          ],
        },
      ],
      FORK_Z,
      'CB400FxGlow'
    );

    return {
      bodyGeo,
      forkGeo,
      frontWheelGeo,
      rearWheelGeo,
      kickstandGeo,
      lampsTpl,
      fxGlowTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontAxleLocalZ: FRONT_AXLE_LOCAL_Z,
      headSpotPos: [0, 0.88, 0.175],
      blobRx: 0.46,
      blobRz: 1.0,
      blobZ: -0.02,
      pillionZ: -0.54,
    };
  });
}

// ===========================================================================
// 共享摩托车实例装配器（100% 兼容 EBike 契约）
// ===========================================================================
function parseFactoryArgs(arg0, arg1) {
  let materials = null;
  let opts = {};
  if (
    arg0 &&
    typeof arg0 === 'object' &&
    typeof arg0.createAnimeToonMaterial !== 'function' &&
    ('isRemote' in arg0 || 'materials' in arg0 || 'lod' in arg0)
  ) {
    opts = arg0;
    materials = opts.materials || null;
  } else {
    materials = arg0 || null;
    opts = arg1 && typeof arg1 === 'object' ? arg1 : {};
  }
  return { materials, opts };
}

function assembleClassicMotorcycle(id, rootName, proto, dims, riderPose, arg0, arg1) {
  const { materials, opts } = parseFactoryArgs(arg0, arg1);
  const isRemote = Boolean(opts.isRemote);

  const toonMat = enamel(getSharedToonMat(materials));
  applyBikeAtlas(toonMat);
  const lampMat = getSharedLampMat();
  const wheelR = dims.wheelR;

  const root = new THREE.Group();
  root.name = rootName;

  const pitch = new THREE.Group();
  pitch.position.set(0, 0, proto.rearZ);
  root.add(pitch);

  const lean = new THREE.Bone();
  lean.position.set(0, 0, -proto.rearZ);
  pitch.add(lean);

  const frontFork = new THREE.Bone();
  frontFork.position.set(0, 0, proto.forkZ);
  lean.add(frontFork);

  // 1. 主车体（唯一实时阴影投射件 shadows = 1）
  const bodyMesh = new THREE.Mesh(proto.bodyGeo, toonMat);
  bodyMesh.name = `${rootName}Body`;
  bodyMesh.castShadow = !isRemote;
  bodyMesh.receiveShadow = true;
  lean.add(bodyMesh);

  // 2. 前叉与龙头
  const forkMesh = new THREE.Mesh(proto.forkGeo, toonMat);
  forkMesh.name = `${rootName}Fork`;
  forkMesh.castShadow = false;
  forkMesh.receiveShadow = true;
  frontFork.add(forkMesh);

  // 3-4. 前后车轮（中心在 y = wheelR，轮胎底缘严格贴地 y = 0）
  const frontWheel = new THREE.Mesh(proto.frontWheelGeo, toonMat);
  frontWheel.name = `${rootName}FrontWheel`;
  frontWheel.position.set(0, wheelR, proto.frontAxleLocalZ);
  frontWheel.castShadow = false;
  frontWheel.receiveShadow = true;
  frontFork.add(frontWheel);

  const rearWheel = new THREE.Mesh(proto.rearWheelGeo, toonMat);
  rearWheel.name = `${rootName}RearWheel`;
  rearWheel.position.set(0, wheelR, proto.rearZ);
  rearWheel.castShadow = false;
  rearWheel.receiveShadow = true;
  lean.add(rearWheel);

  // 5. 停车边撑
  const kickstand = new THREE.Mesh(proto.kickstandGeo, toonMat);
  kickstand.name = `${rootName}Kickstand`;
  kickstand.castShadow = false;
  kickstand.receiveShadow = true;
  root.add(kickstand);

  // 6. 2 骨骼 SkinnedMesh 动态灯组
  root.updateMatrixWorld(true);
  const lampBones = [lean, frontFork];
  const lampsGeo = createDynamicColorGeometryShell(proto.lampsTpl.geo);
  const lampsMesh = new THREE.SkinnedMesh(lampsGeo, lampMat);
  lampsMesh.name = `${rootName}Lamps`;
  lampsMesh.castShadow = false;
  lampsMesh.receiveShadow = false;
  lampsMesh.frustumCulled = false;
  lampsMesh.bind(new THREE.Skeleton(lampBones));
  lean.add(lampsMesh);

  // 7. 灯光特效
  let fxGlowMesh = null;
  let fxGlowGeo = null;
  let headSpot = null;
  let groundBeam = null;

  if (!isRemote) {
    fxGlowGeo = createDynamicColorGeometryShell(proto.fxGlowTpl.geo);
    fxGlowMesh = new THREE.SkinnedMesh(fxGlowGeo, getSharedFxGlowMat());
    fxGlowMesh.name = `${rootName}FxGlow`;
    fxGlowMesh.castShadow = false;
    fxGlowMesh.receiveShadow = false;
    fxGlowMesh.frustumCulled = false;
    fxGlowMesh.visible = false;
    fxGlowMesh.userData.skipAnimeOutline = true;
    fxGlowMesh.userData.keepWorldLayer = true;
    // Both skins have the same bind pose and owner. One skeleton also
    // means one bone texture to release when this bike leaves the LRU.
    fxGlowMesh.bind(lampsMesh.skeleton, lampsMesh.bindMatrix);
    lean.add(fxGlowMesh);

    headSpot = new THREE.SpotLight(0xfff1cc, 0, 28, Math.PI * 0.22, 0.55, 1.4);
    headSpot.position.set(proto.headSpotPos[0], proto.headSpotPos[1], proto.headSpotPos[2]);
    headSpot.castShadow = false;
    headSpot.visible = false;
    const headSpotTarget = new THREE.Object3D();
    headSpotTarget.position.set(0, 0.0, 10.5);
    headSpotTarget.userData.keepWorldLayer = true;
    frontFork.add(headSpot, headSpotTarget);
    headSpot.target = headSpotTarget;
  } else {
    groundBeam = createGroundBeamPatch(2.3, 6.8, 0xfff1cc, 0.30, { y: 0.03 });
    groundBeam.position.set(0, 0.03, 0.16);
    groundBeam.visible = false;
    groundBeam.userData.keepWorldLayer = true;
    frontFork.add(groundBeam);
  }

  // 8. 车底假影贴片
  const blobShadow = createBlobShadow(proto.blobRx, proto.blobRz, 0.38);
  blobShadow.position.set(0, 0.02, proto.blobZ);
  blobShadow.visible = false;
  root.add(blobShadow);

  // 座位挂点
  const riderMount = new THREE.Group();
  riderMount.name = 'RiderMount';
  riderMount.position.set(0, 0, riderPose.seatZ);
  lean.add(riderMount);

  const pillionMount = new THREE.Group();
  pillionMount.name = 'PillionMount';
  pillionMount.position.set(0, 0, proto.pillionZ);
  lean.add(pillionMount);

  const seatDeltaY = Number((riderPose.seatY - 0.8).toFixed(3));
  const seats = [
    {
      id: 0,
      name: '驾驶位',
      role: 'driver',
      mount: riderMount,
      occupantOffsetY: seatDeltaY,
      eyeOffset: new THREE.Vector3(0, riderPose.fpEyeY, riderPose.fpEyeZ - riderPose.seatZ),
    },
    {
      id: 1,
      name: '后座',
      role: 'passenger',
      mount: pillionMount,
      occupantOffsetY: seatDeltaY,
      eyeOffset: new THREE.Vector3(0, riderPose.fpEyeY - 0.02, 0.02),
    },
  ];

  // ---------- 车灯与双闪控制 ----------
  const HAZARD_PERIOD = 0.74;
  const HAZARD_ON_TIME = 0.38;
  const lightState = { headlightsOn: false, braking: false, hazardsOn: false, hazardClock: 0, isNight: false, lod: 0 };
  let lastLightSig = '';

  const lampProxies = {
    head: { color: new THREE.Color(0x6e737a) },
    tail: { color: new THREE.Color(0x6e1f1c) },
    hazard: { color: new THREE.Color(0x52300a) },
  };

  function applyLights() {
    const on = lightState.headlightsOn;
    const night = lightState.isNight;
    const brake = lightState.braking;
    const hazardLit = lightState.hazardsOn && lightState.hazardClock < HAZARD_ON_TIME;
    const lod = lightState.lod;

    const sig = `${on ? 1 : 0}|${night ? 1 : 0}|${brake ? 1 : 0}|${hazardLit ? 1 : 0}|${lod}`;
    if (sig === lastLightSig) return;
    lastLightSig = sig;

    const headHex = on ? 0xfff7d8 : 0xb5c5c7;
    const tailHex = brake ? 0xff1e14 : on ? 0xff3b30 : night ? 0xb92528 : 0x841f23;
    const hazardHex = hazardLit ? 0xffaa18 : 0x52300a;

    lampProxies.head.color.setHex(headHex);
    lampProxies.tail.color.setHex(tailHex);
    lampProxies.hazard.color.setHex(hazardHex);

    const lc = lampsGeo.attributes.color;
    const lr = proto.lampsTpl.ranges;
    fillColorRange(lc, lr.head, headHex);
    fillColorRange(lc, lr.tail, tailHex);
    fillColorRange(lc, lr.hazardRear, hazardHex);
    fillColorRange(lc, lr.hazardFront, hazardHex);
    lc.needsUpdate = true;

    if (fxGlowMesh && fxGlowGeo) {
      const anyFx = on || hazardLit;
      fxGlowMesh.visible = anyFx;
      if (anyFx) {
        const fc = fxGlowGeo.attributes.color;
        const fr = proto.fxGlowTpl.ranges;
        fillColorRange(fc, fr.headBeam, 0xfff5d6, on ? (night ? 0.22 : 0.09) : 0);
        fillColorRange(fc, fr.headGlow, 0xfff8dc, on ? (night ? 0.56 : 0.28) : 0);
        const hMul = hazardLit ? (night ? 0.88 : 0.65) : 0;
        fillColorRange(fc, fr.hazardGlowRear, 0xffb830, hMul);
        fillColorRange(fc, fr.hazardGlowFront, 0xffb830, hMul);
        fc.needsUpdate = true;
      }
    }

    if (headSpot) {
      const spotIntensity = on && lod === 0 ? (night ? 18.0 : 4.5) : 0;
      const spotActive = spotIntensity > 0.01;
      headSpot.visible = spotActive;
      headSpot.intensity = spotActive ? spotIntensity : 0;
    }

    if (groundBeam) {
      groundBeam.visible = on;
    }
  }

  function setHeadlights(on) {
    lightState.headlightsOn = Boolean(on);
    applyLights();
  }
  function getHeadlights() {
    return lightState.headlightsOn;
  }
  function setBraking(on) {
    lightState.braking = Boolean(on);
    applyLights();
  }
  function setHazards(on) {
    const next = Boolean(on);
    if (next && !lightState.hazardsOn) lightState.hazardClock = 0;
    lightState.hazardsOn = next;
    applyLights();
  }
  function getHazards() {
    return lightState.hazardsOn;
  }
  function updateLights(dt, optsIn = null) {
    if (optsIn && typeof optsIn === 'object') {
      if (typeof optsIn.headlightsOn === 'boolean') lightState.headlightsOn = optsIn.headlightsOn;
      if (typeof optsIn.braking === 'boolean') lightState.braking = optsIn.braking;
      if (typeof optsIn.hazardsOn === 'boolean') {
        if (optsIn.hazardsOn && !lightState.hazardsOn) lightState.hazardClock = 0;
        lightState.hazardsOn = optsIn.hazardsOn;
      }
      if (typeof optsIn.isNight === 'boolean') lightState.isNight = optsIn.isNight;
    }
    if (lightState.hazardsOn && Number.isFinite(dt) && dt > 0) {
      lightState.hazardClock = (lightState.hazardClock + dt) % HAZARD_PERIOD;
    }
    applyLights();
  }

  function setLod(level) {
    const lv = level === 'lod1' || level === 'lod2' || level >= 1 ? 1 : 0;
    lightState.lod = lv;
    const isLod0 = lv === 0;
    bodyMesh.castShadow = !isRemote && isLod0;
    bodyMesh.geometry = isLod0 ? proto.bodyGeo : distantAssembly(proto.bodyGeo);
    forkMesh.geometry = isLod0 ? proto.forkGeo : distantAssembly(proto.forkGeo);
    frontWheel.geometry = isLod0 ? proto.frontWheelGeo : distantBikeWheel(proto.frontWheelGeo, wheelR, id);
    rearWheel.geometry = isLod0 ? proto.rearWheelGeo : distantBikeWheel(proto.rearWheelGeo, wheelR, id);
    blobShadow.visible = !isRemote && !isLod0;
    applyLights();
    return lv;
  }

  function update(dt, stateIn = null) {
    if (stateIn && typeof stateIn === 'object') {
      if (typeof stateIn.steer === 'number') frontFork.rotation.y = stateIn.steer;
      if (typeof stateIn.lean === 'number') lean.rotation.z = stateIn.lean;
      if (typeof stateIn.wheelie === 'number') pitch.rotation.x = -stateIn.wheelie;
      if (typeof stateIn.wheelRot === 'number') {
        frontWheel.rotation.x = stateIn.wheelRot;
        rearWheel.rotation.x = stateIn.wheelRot;
      } else if (typeof stateIn.speed === 'number' && Number.isFinite(dt)) {
        const dRot = (stateIn.speed * dt) / wheelR;
        frontWheel.rotation.x += dRot;
        rearWheel.rotation.x += dRot;
      }
      if (typeof stateIn.parked === 'boolean') kickstand.visible = stateIn.parked;
    }
    updateLights(dt, stateIn);
  }

  let disposed = false;
  function detachSharedShellAttrs(geo) {
    if (!geo) return;
    geo.deleteAttribute('position');
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    // 在 safeDisposeInstance 调用 dispose() 前剥离共享原型属性，避免 gl.deleteBuffer() 销毁其他活跃摩托车共享 VBO
    detachSharedShellAttrs(lampsGeo);
    detachSharedShellAttrs(fxGlowGeo);
    safeDisposeInstance(root);
    lampsMesh.skeleton?.dispose?.();
  }

  applyLights();
  if (Number.isFinite(opts.lod) && opts.lod > 0) setLod(opts.lod);

  bodyMesh.userData.skipAnimeOutline = false;
  forkMesh.userData.skipAnimeOutline = false;
  frontWheel.userData.skipAnimeOutline = false;
  rearWheel.userData.skipAnimeOutline = false;
  kickstand.userData.skipAnimeOutline = false;
  lampsMesh.userData.skipAnimeOutline = false;

  return {
    id,
    group: root,
    dims: { ...dims },
    riderPose: { ...riderPose },
    handlebarGrips: CLASSIC_GRIPS[id] || null,
    isMotorcycle: true,
    lod0Group: frontFork,
    blobShadow,
    parts: {
      pitch,
      lean,
      frontFork,
      frontWheel,
      rearWheel,
      kickstand,
      riderMount,
      pillionMount,
      headBeam: fxGlowMesh || groundBeam,
      headGlow: fxGlowMesh,
      headSpot,
      hazardGlows: fxGlowMesh ? [fxGlowMesh] : [],
      groundBeam,
    },
    seats,
    lights: {
      head: lampProxies.head,
      tail: lampProxies.tail,
      hazard: lampProxies.hazard,
      spot: headSpot,
      beam: fxGlowMesh || groundBeam,
    },
    setHeadlights,
    getHeadlights,
    setBraking,
    setHazards,
    getHazards,
    updateLights,
    setLod,
    update,
    dispose,
  };
}

export function createSuperCub(arg0, arg1) {
  return assembleClassicMotorcycle(
    'supercub',
    'SuperCub',
    getSuperCubPrototype(),
    CLASSIC_MOTO_DIMS.supercub,
    CLASSIC_RIDER_POSES.supercub,
    arg0,
    arg1
  );
}

export function createVespa(arg0, arg1) {
  return assembleClassicMotorcycle(
    'vespa',
    'Vespa',
    getVespaPrototype(),
    CLASSIC_MOTO_DIMS.vespa,
    CLASSIC_RIDER_POSES.vespa,
    arg0,
    arg1
  );
}

export function createCB400(arg0, arg1) {
  return assembleClassicMotorcycle(
    'cb400',
    'CB400',
    getCB400Prototype(),
    CLASSIC_MOTO_DIMS.cb400,
    CLASSIC_RIDER_POSES.cb400,
    arg0,
    arg1
  );
}

export const classicMotoFactories = Object.freeze({
  supercub: createSuperCub,
  vespa: createVespa,
  cb400: createCB400,
});
