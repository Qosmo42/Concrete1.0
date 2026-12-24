import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { getRealisticTreeBundle } from '../urban/RealisticFoliageHelper.js';

/**
 * 柳州图书馆 1:1 VR 实景旗舰精雕地标（src/map/landmarks/LiuzhouLibrary.js）
 *
 * 严格对标「大美柳州 VR 全景」(`柳州全景·柳州图书馆`, `vr_zone_d_liuzhou_library.png`) 与
 * `geometry.json` 实测 `plaza_015` 4 栋建筑轮廓 (`b#6513`, `b#6519`, `b#6620`, `b#6582`)：
 * 1. 东向临三中路 3F 岭南现代阅览主厅 (`b#6519` + `b#6620` 东段)：洁白立面 + 醒目**橘红琉璃瓦檐口带**
 *    + 二层退凹青绿玻璃长窗 + 东北外挑现代银灰玻璃大门廊与可步行宽阔石阶 (`walkable=true`) +
 *    屋顶平台一字排开的 **4 座八角形混凝土莲花伞采光亭**；
 * 2. 西北 9F 洁白藏书楼 (`b#6513`，实景校准由虚高 72m 修正为真实 **34m**！)：
 *    纯白矩形体块 + 东倾屋顶光伏太阳能板阵 + 东立面高位红框圆形舷窗 + 居中高清竖排黑字书法**「柳 州 图 书 馆」**
 *    + 右侧竖列 5 道深色凹缝条窗；
 * 3. 中央翠绿庭院与灵魂地标**「红柱旋转楼梯塔」**：南翼平顶阅览楼 + 西翼 4 层**波浪形白色混凝土挑台绿植花池**
 *    合围出绿荫中庭，内角耸立深朱红圆柱核心 + 外绕 3D 白色螺旋楼梯与顶部深边圆亭冠；
 * 4. 严守碰撞与性能红线：0 动态光源，<= 12 可见 Mesh，全实心封闭几何，严格避让三中路 (`r#10`/`r#484`)、
 *    北侧 `r#1365`、柳州三中 (`liuzhou-3z`) 与南侧柳州银行 (`b#6509`)。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// 实测柳州图书馆局部正交坐标系（与 b#6513/b#6519/三中路 倾角 -7.53° 1:1 严格对齐）
// +u: 东向（朝三中路正门）；+v: 北向（朝柳州三中）
const ORIGIN_X = -215.5;
const ORIGIN_Z = -1615.0;
const UX = 0.99137;
const UZ = -0.13108;
const VX = -0.13108;
const VZ = -0.99137;
// Three.js rotation.y: 局部 +X -> +u (UX, UZ), 局部 -Z -> +v (VX, VZ), 局部 +Z -> -v
const LIB_ROT_Y = Math.atan2(-UZ, UX);

function uvToWorld(u, v) {
  return [ORIGIN_X + u * UX + v * VX, ORIGIN_Z + u * UZ + v * VZ];
}

// 精准排斥区（仅覆盖 b#6513 / b#6519 / b#6620 / b#6582 与图书馆前场，严避三中路、r#1365、b#6509、b#6586）
const LIBRARY_EXCLUSION_UV = [
  [-48.0, -34.5],
  [18.0, -34.5],
  [19.0, -51.0],
  [49.5, -51.0],
  [51.0, -34.0],
  [52.0, 34.0],
  [24.0, 36.5],
  [-48.0, 34.0],
];

function makeExclusion() {
  const poly = LIBRARY_EXCLUSION_UV.map(([u, v]) => {
    const [x, z] = uvToWorld(u, v);
    return [+x.toFixed(1), +z.toFixed(1)];
  });
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return Object.freeze({
    id: 'liuzhou-library',
    name: '柳州图书馆（红柱旋转塔与藏书楼）',
    stage4Dir: 'src/map/landmarks/LiuzhouLibrary.js',
    minX: Math.floor(minX),
    maxX: Math.ceil(maxX),
    minZ: Math.floor(minZ),
    maxZ: Math.ceil(maxZ),
    polygon: poly,
  });
}

export const LIUZHOU_LIBRARY_EXCLUSION = makeExclusion();

// ---------------------------------------------------------------------------
// 1. 地形采样、共享原型、材质与竖排「柳州图书馆」书法贴图
// ---------------------------------------------------------------------------

function sampleGroundY(mapCtx, x, z, fallback = -2.2) {
  if (mapCtx) {
    if (typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    if (typeof mapCtx.getTerrainHeight === 'function') {
      const y = mapCtx.getTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
  }
  return fallback;
}

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'liuzhouLibraryGeos_v2', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    const unitCyl16 = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    const octCup = new THREE.CylinderGeometry(0.5, 0.30, 1, 8);
    const unitShrub = new THREE.SphereGeometry(0.5, 10, 7);

    // 庭院与临街常绿乔木原型
    const treeTrunkGeo = new THREE.CylinderGeometry(0.20, 0.30, 3.8, 7);
    treeTrunkGeo.translate(0, 1.9, 0);
    const crownParts = [
      { geo: new THREE.DodecahedronGeometry(2.7, 1), pos: [0, 0.2, 0], scale: [1.14, 0.74, 1.12], color: 0x3b813e },
      { geo: new THREE.DodecahedronGeometry(2.1, 1), pos: [1.2, -0.15, 0.8], scale: [1.04, 0.68, 1.0], color: 0x4d9748 },
      { geo: new THREE.DodecahedronGeometry(2.0, 1), pos: [-1.3, -0.1, -0.7], scale: [1.02, 0.66, 1.02], color: 0x316e35 },
      { geo: new THREE.DodecahedronGeometry(1.8, 1), pos: [0.1, 0.95, -0.2], scale: [1.04, 0.64, 1.02], color: 0x5ca854 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return { unitBox, unitCyl8, unitCyl16, octCup, unitShrub, treeTrunkGeo, treeCrownGeo };
  });
}

function createLibrarySignAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouLibrarySignAtlas_v1', () => {
    const { canvas, ctx, width, height } = createScaledCanvas2D(1024, 1024, 'hq');
    ctx.clearRect(0, 0, width, height);

    // 左半区 [u: 0..0.5, v: 0..1.0]: 9F 藏书楼纯白东立面竖排书法「柳州图书馆」+ 顶部红框圆舷窗！
    ctx.fillStyle = '#f2f4f5';
    ctx.fillRect(0, 0, 512, 1024);

    // 高位红框圆形舷窗（对应 vr_zone_d_liuzhou_library.png 藏书楼东墙顶端经典圆窗！）
    ctx.beginPath();
    ctx.arc(256, 150, 74, 0, Math.PI * 2);
    ctx.fillStyle = '#a83428';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(256, 150, 56, 0, Math.PI * 2);
    ctx.fillStyle = '#20384b';
    ctx.fill();
    ctx.strokeStyle = '#d8dfe6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(200, 150);
    ctx.lineTo(312, 150);
    ctx.moveTo(256, 94);
    ctx.lineTo(256, 206);
    ctx.stroke();

    // 竖排经典黑字书法「柳 州 图 书 馆」（紧凑排布于上半区，确保全部五字完整露出在橘红檐口上方！）
    const chars = ['柳', '州', '图', '书', '馆'];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 106px "STXingkai", "Kaiti SC", "STKaiti", "Songti SC", "PingFang SC", serif';
    for (let i = 0; i < chars.length; i++) {
      const cy = 292 + i * 124;
      ctx.fillStyle = 'rgba(20, 24, 28, 0.20)';
      ctx.fillText(chars[i], 260, cy + 4);
      ctx.fillStyle = '#1d2228';
      ctx.fillText(chars[i], 256, cy);
    }

    // 右上区 [u: 0.5..1.0, v: 0.5..1.0]: 东门廊现代灰蓝招牌「柳州图书馆 LIUZHOU LIBRARY」
    const gTR = ctx.createLinearGradient(512, 0, 1024, 512);
    gTR.addColorStop(0, '#364656');
    gTR.addColorStop(1, '#263442');
    ctx.fillStyle = gTR;
    ctx.fillRect(512, 0, 512, 512);
    ctx.fillStyle = '#d95b2a';
    ctx.fillRect(512, 0, 512, 22);
    ctx.fillRect(512, 490, 512, 22);
    ctx.fillStyle = '#f8f9fa';
    ctx.font = '700 72px "PingFang SC", "STSong", "Microsoft YaHei", sans-serif';
    ctx.fillText('柳 州 图 书 馆', 768, 224, 460);
    ctx.fillStyle = '#d8e4ef';
    ctx.font = '600 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU LIBRARY', 768, 326, 440);

    // 右下区 [u: 0.5..1.0, v: 0..0.5]: 门前文化宣传/开放时间牌
    ctx.fillStyle = '#ece9e2';
    ctx.fillRect(512, 512, 512, 512);
    ctx.strokeStyle = '#c45228';
    ctx.lineWidth = 14;
    ctx.strokeRect(530, 530, 476, 476);
    ctx.fillStyle = '#b93f1e';
    ctx.font = '700 56px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('书 香 柳 州', 768, 700, 420);
    ctx.fillStyle = '#2d3946';
    ctx.font = '600 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('全民阅读 · 城市书房', 768, 820, 420);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    optimizeStaticCanvasTexture(tex);
    return tex;
  });
}

function getLibraryMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouLibraryMats_v1', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      roughness: 0.76,
      metalness: 0.05,
    });
    solidMat.vertexColors = true;

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    walkableMat.vertexColors = true;

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.88,
      transparent: true,
      roughness: 0.16,
      metalness: 0.22,
    });
    glassMat.vertexColors = true;

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    foliageMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x6b503b, {
      roughness: 0.92,
      metalness: 0.0,
    });

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe4b0,
      emissiveIntensity: 0.24,
      roughness: 0.44,
      metalness: 0.04,
      vertexColors: true,
    });

    const signTex = createLibrarySignAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.50,
      metalness: 0.04,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.10,
    });

    return { solidMat, walkableMat, glassMat, foliageMat, trunkMat, emissiveMat, signMat };
  });
}

// ---------------------------------------------------------------------------
// 2. 局部 (u, v, y) 几何辅助工具
// ---------------------------------------------------------------------------

function pushBoxUV(arr, geos, u, y, v, du, dy, dv, color, extraRotY = 0) {
  if (!(du > 0.01 && dy > 0.01 && dv > 0.01)) return;
  const [wx, wz] = uvToWorld(u, v);
  arr.push({
    geo: geos.unitBox,
    pos: [wx, y, wz],
    rot: [0, LIB_ROT_Y + extraRotY, 0],
    scale: [du, dy, dv],
    color,
  });
}

function pushCylUV(arr, geos, u, y, v, radius, dy, color, geoOverride = null) {
  if (!(radius > 0.01 && dy > 0.01)) return;
  const [wx, wz] = uvToWorld(u, v);
  arr.push({
    geo: geoOverride || geos.unitCyl16,
    pos: [wx, y, wz],
    rot: [0, LIB_ROT_Y, 0],
    scale: [radius * 2, dy, radius * 2],
    color,
  });
}

function pushShrubUV(arr, geos, u, y, v, rx, ry, rz, color, extraRotY = 0) {
  if (!(rx > 0.01 && ry > 0.01 && rz > 0.01)) return;
  const [wx, wz] = uvToWorld(u, v);
  arr.push({
    geo: geos.unitShrub,
    pos: [wx, y, wz],
    rot: [0, LIB_ROT_Y + extraRotY, 0],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

function buildSlopedSlabUV(u0, v0, y0, u1, v1, y1, u2, v2, y2, u3, v3, y3, thick, color) {
  const topPts = [
    [u0, y0, v0],
    [u1, y1, v1],
    [u2, y2, v2],
    [u3, y3, v3],
  ].map(([u, y, v]) => {
    const [wx, wz] = uvToWorld(u, v);
    return [wx, y, wz];
  });
  const botPts = topPts.map(([x, y, z]) => [x, y - thick, z]);

  const ax = topPts[1][0] - topPts[0][0];
  const az = topPts[1][2] - topPts[0][2];
  const bx = topPts[2][0] - topPts[0][0];
  const bz = topPts[2][2] - topPts[0][2];
  const ny = az * bx - ax * bz;
  const t = ny >= 0 ? topPts : [topPts[0], topPts[3], topPts[2], topPts[1]];
  const b = ny >= 0 ? botPts : [botPts[0], botPts[3], botPts[2], botPts[1]];

  const pos = [];
  const q = (p0, p1, p2, p3) => {
    pos.push(
      p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
      p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]
    );
  };
  q(t[0], t[1], t[2], t[3]);
  q(b[0], b[3], b[2], b[1]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    q(b[i], b[j], t[j], t[i]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return { geo, color };
}

function pushSignQuadUV(signBuf, p0, p1, p2, p3, uMin, uMax, vMin, vMax) {
  const toW = ([u, y, v]) => {
    const [wx, wz] = uvToWorld(u, v);
    return [wx, y, wz];
  };
  const q0 = toW(p0), q1 = toW(p1), q2 = toW(p2), q3 = toW(p3);
  signBuf.pos.push(
    q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], q2[0], q2[1], q2[2],
    q0[0], q0[1], q0[2], q2[0], q2[1], q2[2], q3[0], q3[1], q3[2]
  );
  signBuf.uv.push(
    uMin, vMin, uMax, vMin, uMax, vMax,
    uMin, vMin, uMax, vMax, uMin, vMax
  );
}

// ---------------------------------------------------------------------------
// 3. 柳州图书馆 4 大标志性建筑组团构建
// ---------------------------------------------------------------------------

function buildLibraryComplex(baseY, geos, buckets, signBuf, ownedGeos, treeSpots) {
  const { solid, glass, roof, thinBarriers, walkable, foliage, emissive } = buckets;

  const trackRoof = (entry) => {
    ownedGeos.push(entry.geo);
    roof.push(entry);
  };

  // 色板（严格提取自 vr_zone_d_liuzhou_library.png）
  const COL_PURE_WHITE = 0xf2f4f5;      // 藏书楼与岭南白墙
  const COL_CREAM_WALL = 0xe8e6df;      // 辅助裙房暖灰白
  const COL_ORANGE_TILE = 0xd95b26;     // 标志性橘红琉璃瓦檐口！
  const COL_CRIMSON_TOWER = 0xa32820;   // 中庭红柱旋转楼梯塔深朱红！
  const COL_TEAL_GLASS = 0x224658;      // 岭南现代青绿玻璃幕墙
  const COL_DARK_SLIT = 0x1e2c3a;       // 藏书楼条形暗窗
  const COL_GREY_ROOF = 0x5c6168;       // 平屋顶浅炭灰混凝土
  const COL_SOLAR_PANEL = 0x264466;     // 屋顶光伏太阳能板深蓝
  const COL_PORTICO_SILVER = 0x8d96a0;  // 东北现代外挑银灰大门廊
  const COL_GRANITE_PLAZA = 0xd9dce0;   // 临三中路花岗岩前广场
  const COL_GRANITE_STEP = 0xc9ced4;    // 台阶踏面
  const COL_VINE_BRIGHT = 0x4e9642;     // 波浪阳台垂吊翠绿藤蔓
  const COL_HEDGE_DEEP = 0x357838;      // 修剪灌木绿篱
  const COL_WARM_LIGHT = 0xffe2a8;      // 阅览大厅暖色灯带

  const plazaY = baseY + 0.30;
  const podiumY = baseY + 1.05;

  // --- A. 临三中路可步行花岗岩前广场 + 宽阔迎宾石阶（u ∈ [18..46], v ∈ [-33..27.5]，严格避让北侧 r#1365！）---
  pushBoxUV(walkable, geos, 32.0, (baseY + plazaY) * 0.5, -2.75, 28.0, plazaY - baseY + 0.15, 60.5, COL_GRANITE_PLAZA);
  // 临街矮绿化树池带（沿三中路 u=42.5..45.5，严避 r#1365 与中间 24m 主入口开口；+1.28m 实心芯防起跳钻入 + 内嵌 walkable 顶板 + 圆润日漫灌木球团！）
  const libGreens = [0x3b853e, 0x4fa04a, 0x64b553, 0x337637, 0x76c25b];
  const libBlossoms = [0xeb8bb0, 0xf3acc6, 0xf7e7cb];
  for (let pi = 0; pi < 3; pi++) {
    const [hv, hlen] = [[-24.5, 13.0], [-8.0, 10.5], [22.0, 8.5]][pi];
    // 实心白石花池台座（curbH=0.56m + 顶沿压边）+ 双阶实心绿篱芯（至 +1.28m > 跳跃顶点+0.24m，彻底杜绝起跳潜入！）+ 中轴竖隔板
    pushBoxUV(solid, geos, 43.8, plazaY + 0.28, hv, 2.8, 0.56, hlen, COL_CREAM_WALL);
    pushBoxUV(solid, geos, 43.8, plazaY + 0.56, hv, 2.94, 0.06, hlen + 0.12, COL_PURE_WHITE);
    pushBoxUV(solid, geos, 43.8, plazaY + 0.74, hv, 2.34, 0.44, hlen - 0.46, 0x316d35);
    pushBoxUV(solid, geos, 43.8, plazaY + 1.11, hv, 2.16, 0.34, hlen - 0.64, 0x3b7c3c);
    pushBoxUV(solid, geos, 43.8, plazaY + 0.90, hv, 0.36, 0.76, hlen - 0.64, 0x2f6833);
    // 全幅内嵌可行走顶板（藏于实心绿篱与叶团内，高处落上 100% 稳落不卡空壳！）
    pushBoxUV(walkable, geos, 43.8, plazaY + 0.92, hv, 2.52, 0.06, hlen - 0.30, 0x3d7c3f);
    // 丰盈圆润丝绒日漫灌木球团（双侧+四角严密吞没内部绿篱硬棱，零方块棱角外露！）
    const nMounds = Math.max(7, Math.round(hlen / 1.05));
    for (let m = 0; m < nMounds; m++) {
      const h1 = Math.abs(Math.sin((m * 11.7 + pi * 5.3) * 12.9898) * 43758.5453) % 1;
      const frac = (m + 0.5) / nMounds - 0.5;
      const mv = hv + frac * (hlen - 0.75);
      const rx = 0.88 + h1 * 0.18;
      const ry = 0.60 + (m % 3) * 0.06;
      const rz = 0.92 + (1 - h1) * 0.20;
      for (const sgn of [-1, 1]) {
        const su = 43.8 + sgn * (0.58 + (h1 - 0.5) * 0.14);
        pushShrubUV(foliage, geos, su, plazaY + 0.90 + (sgn > 0 ? h1 : 1 - h1) * 0.12, mv, rx, ry, rz, libGreens[(m + pi + (sgn > 0 ? 0 : 2)) % libGreens.length], h1 * Math.PI);
      }
      if (m % 2 === 0) {
        pushShrubUV(foliage, geos, 43.8, plazaY + 1.12 + h1 * 0.10, mv, rx * 0.95, ry * 0.95, rz * 0.95, libGreens[(m + pi + 1) % libGreens.length], (1 - h1) * Math.PI);
      }
      if ((m + pi) % 4 === 1) {
        pushShrubUV(foliage, geos, 43.8 + (m % 2 === 0 ? 0.35 : -0.35), plazaY + 1.48 + h1 * 0.06, mv - 0.10, 0.24, 0.18, 0.24, libBlossoms[(m + pi) % libBlossoms.length], m * 0.7);
      }
    }
  }
  // 东侧 4 级无缝可步行宽大入口花岗岩台阶（u=28.8 -> 24.4，无缝衔接到 u=24.6 大厅高台 podiumY！）
  for (let i = 0; i < 4; i++) {
    const t = (i + 1) / 4;
    const sy = plazaY + (podiumY - plazaY) * t;
    pushBoxUV(walkable, geos, 28.5 - i * 1.15, (baseY + sy) * 0.5, 1.5, 1.45, sy - baseY, 44.0, i % 2 === 0 ? COL_GRANITE_PLAZA : COL_GRANITE_STEP);
  }
  // 前场文化宣传牌（位于南入口旁，不挡视线）
  pushBoxUV(solid, geos, 37.5, plazaY + 1.3, -24.5, 0.55, 2.6, 3.6, COL_GREY_ROOF);
  pushSignQuadUV(
    signBuf,
    [37.82, plazaY + 0.35, -26.1],
    [37.82, plazaY + 0.35, -22.9],
    [37.82, plazaY + 2.45, -22.9],
    [37.82, plazaY + 2.45, -26.1],
    0.5, 1.0, 0.0, 0.5
  );

  // --- B. 东向 3F 岭南现代阅览主厅（橘红琉璃瓦檐口 + 4 座八角形采光亭 + 外挑银灰玻璃大门廊！）---
  const hallH = 11.4;
  const hallTopY = podiumY + hallH;
  // 主厅本体与高台甲板（u ∈ [3.5..24.8] 无缝衔接 4 级台阶顶！）
  pushBoxUV(walkable, geos, 14.2, (baseY + podiumY) * 0.5, -0.5, 21.4, podiumY - baseY, 58.0, COL_GRANITE_PLAZA);
  pushBoxUV(solid, geos, 13.0, podiumY + hallH * 0.5, 1.5, 18.0, hallH, 60.0, COL_PURE_WHITE);
  // 1F & 2F 临街退凹青绿玻璃长窗与白色立体凸窗肋（复刻 vr_zone_d_liuzhou_library.png 东立面多边形凸窗韵律！）
  pushBoxUV(glass, geos, 22.1, podiumY + 2.4, -8.0, 0.7, 3.6, 34.0, COL_TEAL_GLASS);
  pushBoxUV(glass, geos, 22.1, podiumY + 7.2, -8.0, 0.9, 3.4, 38.0, COL_TEAL_GLASS);
  for (let v = -26; v <= 10; v += 4.5) {
    pushBoxUV(solid, geos, 22.5, podiumY + 7.2, v, 0.95, 3.7, 0.55, COL_PURE_WHITE);
    pushBoxUV(solid, geos, 22.3, podiumY + 2.4, v, 0.65, 3.8, 0.45, COL_CREAM_WALL);
  }
  // 东厅首层暖色阅读灯带
  pushBoxUV(emissive, geos, 22.4, podiumY + 4.4, -8.0, 0.25, 0.30, 34.0, COL_WARM_LIGHT);

  // 标志性「橘红琉璃瓦檐口带」（围绕整个 3F 主厅屋顶女儿墙，vr_zone_d_liuzhou_library.png 第一眼识别色！）
  pushBoxUV(roof, geos, 22.4, hallTopY + 0.55, 1.5, 1.65, 1.35, 62.4, COL_ORANGE_TILE);
  pushBoxUV(roof, geos, 13.0, hallTopY + 0.55, -29.0, 19.8, 1.35, 1.65, COL_ORANGE_TILE);
  pushBoxUV(roof, geos, 13.0, hallTopY + 0.55, 32.0, 19.8, 1.35, 1.65, COL_ORANGE_TILE);
  pushBoxUV(roof, geos, 13.0, hallTopY + 0.12, 1.5, 17.0, 0.26, 59.0, COL_GREY_ROOF);

  // 东北外挑现代银灰玻璃大门廊（u ∈ [19..30.5], v ∈ [9..29]，悬挑主入口！）
  const portY = podiumY + 4.8;
  // 门廊双侧承重白石墩（solid obstacle=true）
  pushBoxUV(solid, geos, 29.2, podiumY + 2.4, 10.5, 1.8, 4.8, 1.8, COL_PURE_WHITE);
  pushBoxUV(solid, geos, 29.2, podiumY + 2.4, 27.5, 1.8, 4.8, 1.8, COL_PURE_WHITE);
  // 上层悬挑银灰金属玻璃体（roof 桶 obstacle=false 保证入口下方 4.8m 自由通行！）
  pushBoxUV(roof, geos, 25.0, portY + 2.4, 19.0, 11.6, 4.8, 19.2, COL_PORTICO_SILVER);
  pushBoxUV(glass, geos, 30.85, portY + 2.0, 19.0, 0.55, 3.2, 17.6, COL_TEAL_GLASS);
  for (let v = 11.5; v <= 26.5; v += 3.0) {
    pushBoxUV(roof, geos, 31.1, portY + 2.0, v, 0.35, 3.5, 0.25, COL_PURE_WHITE);
  }
  // 门廊正面「柳州图书馆」牌匾（面向 +u 三中路！）
  pushSignQuadUV(
    signBuf,
    [31.22, portY + 3.4, 12.0],
    [31.22, portY + 3.4, 26.0],
    [31.22, portY + 4.9, 26.0],
    [31.22, portY + 4.9, 12.0],
    0.5, 1.0, 0.5, 1.0
  );

  // 标志性「4 座八角形混凝土莲花伞采光亭」（亮米白倒锥外壁 + 深灰中心采光井，高对比度复刻实景！）
  for (const sv of [-17.0, -7.0, 3.0, 13.0]) {
    pushCylUV(glass, geos, 9.5, hallTopY + 1.15, sv, 2.55, 1.9, COL_TEAL_GLASS, geos.unitCyl8);
    pushCylUV(roof, geos, 9.5, hallTopY + 2.65, sv, 4.25, 1.55, 0xf0ece2, geos.octCup);
    pushCylUV(roof, geos, 9.5, hallTopY + 3.46, sv, 3.65, 0.20, COL_DARK_SLIT, geos.unitCyl8);
  }

  // --- C. 西北 9F 洁白藏书楼（b#6513: u ∈ [-43.2..+2.7], v ∈ [+10.4..+28.9], 实景校准 34.0m!）---
  const stackU = -20.2;
  const stackV = 19.6;
  const stackDu = 45.6;
  const stackDv = 18.4;
  const stackH = 34.0;
  const stackTopY = baseY + stackH;

  // 纯白矩形 9 层藏书楼主体
  pushBoxUV(solid, geos, stackU, baseY + stackH * 0.5, stackV, stackDu, stackH, stackDv, COL_PURE_WHITE);
  // 东立面（u = +2.7 面向三中路）：左侧竖排「柳州图书馆」书法 + 顶部红框圆舷窗贴图（抬高至 +14.6..33.4 完整露出全部五字！）
  pushSignQuadUV(
    signBuf,
    [2.78, baseY + 14.6, 11.4],
    [2.78, baseY + 14.6, 19.8],
    [2.78, baseY + 33.4, 19.8],
    [2.78, baseY + 33.4, 11.4],
    0.0, 0.5, 0.0, 1.0
  );
  // 东立面右侧：标志性竖列 5 道深色凹缝条窗（v = 24.4，与实景图 1:1 完全一致！）
  for (let i = 0; i < 5; i++) {
    const wy = baseY + 14.2 + i * 3.85;
    pushBoxUV(glass, geos, 2.75, wy, 24.4, 0.55, 1.15, 3.8, COL_DARK_SLIT);
    pushBoxUV(solid, geos, 2.82, wy + 0.68, 24.4, 0.45, 0.24, 4.1, COL_CREAM_WALL);
  }
  // 南/北长立面现代阅览条窗带
  for (let f = 0; f < 7; f++) {
    const fy = baseY + 6.8 + f * 3.8;
    pushBoxUV(glass, geos, stackU - 4.0, fy, stackV + stackDv * 0.5 + 0.12, stackDu - 10.0, 1.65, 0.4, COL_TEAL_GLASS);
    pushBoxUV(glass, geos, stackU - 4.0, fy, stackV - stackDv * 0.5 - 0.12, stackDu - 10.0, 1.65, 0.4, COL_TEAL_GLASS);
  }
  // 屋顶东倾坡屋面 + 3 排深蓝光伏太阳能板阵（vr_zone_d_liuzhou_library.png 标志性屋顶！）
  trackRoof(
    buildSlopedSlabUV(
      -43.2, 10.2, stackTopY + 0.4,
      -43.2, 29.0, stackTopY + 0.4,
      3.0, 29.0, stackTopY + 3.4,
      3.0, 10.2, stackTopY + 3.4,
      1.1,
      COL_GREY_ROOF
    )
  );
  // 屋顶白色女儿墙侧耳与光伏板阵列
  for (const sv of [10.4, 28.8]) {
    pushBoxUV(solid, geos, stackU, stackTopY + 1.8, sv, stackDu + 0.4, 3.2, 0.75, COL_PURE_WHITE);
  }
  for (let r = 0; r < 5; r++) {
    const su = -36.0 + r * 6.8;
    const sy = stackTopY + 1.0 + (r / 4) * 1.9;
    pushBoxUV(glass, geos, su, sy + 0.35, stackV, 5.2, 0.35, 13.8, COL_SOLAR_PANEL);
  }

  // --- D. 南翼楼 (b#6620) + 西翼波浪花池庭院楼 + 灵魂「红柱旋转楼梯塔」！---
  const wingH = 15.6;
  // 南翼楼（u ∈ [-35..4.5], v ∈ [-30.0..-16.0]）
  pushBoxUV(solid, geos, -15.2, baseY + wingH * 0.5, -23.0, 39.5, wingH, 14.0, COL_PURE_WHITE);
  pushBoxUV(roof, geos, -15.2, baseY + wingH + 0.25, -23.0, 38.4, 0.5, 12.8, COL_GREY_ROOF);
  // 南翼东端面高位标志性小红框圆窗（复刻 vr_zone_d_liuzhou_library.png 下左！）
  pushCylUV(solid, geos, 4.7, baseY + 13.2, -23.5, 1.35, 0.45, COL_CRIMSON_TOWER, geos.unitCyl16);
  // 南立面条窗带
  for (const wy of [baseY + 5.2, baseY + 9.4, baseY + 13.2]) {
    pushBoxUV(glass, geos, -15.2, wy, -30.1, 34.0, 1.9, 0.4, COL_TEAL_GLASS);
  }

  // 西翼 4 层庭院楼（u ∈ [-35..-21], v ∈ [-16.0..+10.5]）
  pushBoxUV(solid, geos, -28.0, baseY + wingH * 0.5, -2.8, 14.0, wingH, 26.5, COL_PURE_WHITE);
  pushBoxUV(roof, geos, -28.0, baseY + wingH + 0.25, -2.8, 13.0, 0.5, 25.4, COL_GREY_ROOF);
  // 面向中央庭院的 3 层「波浪形白色混凝土挑台花池 + 翠绿垂藤」（vr_zone_d_liuzhou_library.png 庭院精髓！）
  for (let fl = 1; fl <= 3; fl++) {
    const by = baseY + fl * 3.85;
    pushBoxUV(glass, geos, -20.8, by + 1.6, -2.5, 0.5, 2.2, 24.0, COL_TEAL_GLASS);
    for (let v = -12.0; v <= 7.0; v += 4.6) {
      // 波浪弧形白混凝土花池挑台
      pushCylUV(solid, geos, -20.0, by + 0.45, v, 2.25, 0.92, COL_PURE_WHITE, geos.unitCyl16);
      // 溢出阳台的圆润翠绿藤蔓灌木
      pushShrubUV(foliage, geos, -19.8, by + 1.15, v, 1.85, 0.65, 1.85, COL_VINE_BRIGHT, v * 0.2);
    }
  }

  // 中央翠绿庭院地面与花木（u ∈ [-20.5..+4.2], v ∈ [-16.0..+10.4]；草坪改入 walkable 流畅可步行 + 圆润雕塑灌木丛）
  pushBoxUV(walkable, geos, -8.2, (baseY + plazaY) * 0.5, -2.8, 25.0, plazaY - baseY + 0.1, 26.5, COL_GRANITE_PLAZA);
  pushBoxUV(walkable, geos, -7.5, plazaY + 0.04, -2.0, 14.4, 0.08, 15.4, COL_CREAM_WALL);
  pushBoxUV(walkable, geos, -7.5, plazaY + 0.09, -2.0, 13.6, 0.06, 14.6, 0x5ca84e);
  for (const [su, sv, sr] of [[-12.5, 3.2, 1.35], [-2.5, 3.0, 1.25], [-12.2, -7.0, 1.20], [-2.8, -7.2, 1.30]]) {
    pushCylUV(solid, geos, su, plazaY + 0.62, sv, sr * 0.78, 1.24, 0x357438, geos.unitCyl8);
    pushCylUV(walkable, geos, su, plazaY + 0.88, sv, sr * 0.76, 0.06, 0x3d8240, geos.unitCyl8);
    pushShrubUV(foliage, geos, su, plazaY + 0.96, sv, sr * 1.05, 0.68, sr * 1.05, 0x56a64c, su);
    pushShrubUV(foliage, geos, su + 0.42, plazaY + 1.12, sv - 0.30, sr * 0.72, 0.54, sr * 0.72, 0x73bf5a, sv);
  }

  // 灵魂雕塑核心：「红柱旋转楼梯塔」（位于庭院西南内角 u = -17.2, v = -11.5，高 19.6m！）
  const stU = -17.2;
  const stV = -11.5;
  const stH = 19.6;
  // 深朱红实心圆柱核心筒（obstacle=true）
  pushCylUV(solid, geos, stU, baseY + stH * 0.5, stV, 2.65, stH, COL_CRIMSON_TOWER, geos.unitCyl16);
  // 顶部标志性白色带深炭内凹的圆形眺望亭冠（R = 4.45m）
  pushCylUV(solid, geos, stU, baseY + stH + 0.85, stV, 4.45, 1.7, COL_PURE_WHITE, geos.unitCyl16);
  pushCylUV(roof, geos, stU, baseY + stH + 1.75, stV, 3.85, 0.26, COL_DARK_SLIT, geos.unitCyl16);
  // 3D 外绕白色螺旋楼梯踏步与弧形栏板（绕红柱旋转 2.2 圈直达屋顶平台！）
  const helixSteps = 34;
  for (let i = 0; i < helixSteps; i++) {
    const t = i / (helixSteps - 1);
    const ang = t * Math.PI * 4.4;
    const hy = baseY + 1.2 + t * (stH - 2.2);
    const hu = stU + Math.cos(ang) * 3.55;
    const hv = stV + Math.sin(ang) * 3.55;
    pushBoxUV(solid, geos, hu, hy, hv, 1.9, 0.45, 1.55, COL_PURE_WHITE, ang);
    pushBoxUV(thinBarriers, geos, stU + Math.cos(ang) * 4.35, hy + 0.55, stV + Math.sin(ang) * 4.35, 0.24, 0.95, 1.5, COL_CREAM_WALL, ang);
  }

  // --- E. 东南角低矮配套书坊/副楼（b#6582: u ∈ [21.3..46.5], v ∈ [-48.8..-37.9], 高 10.5m）---
  pushBoxUV(solid, geos, 33.9, baseY + 5.25, -43.3, 24.6, 10.5, 10.4, COL_CREAM_WALL);
  pushBoxUV(roof, geos, 33.9, baseY + 10.65, -43.3, 25.0, 0.65, 10.8, COL_ORANGE_TILE);
  for (const wy of [baseY + 3.2, baseY + 7.4]) {
    pushBoxUV(glass, geos, 33.9, wy, -38.0, 20.0, 2.2, 0.4, COL_TEAL_GLASS);
    pushBoxUV(glass, geos, 46.25, wy, -43.3, 0.4, 2.2, 7.2, COL_TEAL_GLASS);
  }

  // --- F. 精雕庭院与临街常绿樟榕乔木（严格间距 >= 7m，严避三中路、r#1365 与门廊入口）---
  const libTreesUV = [
    [-6.5, -2.5, 1.05],   // 庭院中心绿荫树
    [-10.5, 4.5, 0.95],   // 庭院北缘靠近藏书楼藤蔓
    [43.6, -28.0, 1.02],  // 东前场南端树池
    [43.6, -18.5, 0.96],  // 东前场南中树池
    [43.6, 22.0, 0.98],   // 东前场北端树池（严避 r#1365！）
    [-40.5, -18.0, 1.04], // 西南角配景树
  ];
  for (const [tu, tv, sc] of libTreesUV) {
    const [wx, wz] = uvToWorld(tu, tv);
    treeSpots.push({ x: wx, y: plazaY + 0.15, z: wz, scale: sc });
  }
}

// ---------------------------------------------------------------------------
// 4. InstancedMesh 树木与主入口导出：createLiuzhouLibrary(mapCtx, materials)
// ---------------------------------------------------------------------------

function buildInstancedTrees(spots, trunkGeo, crownGeo, trunkMat, crownMat, namePrefix, crownYOffset) {
  const count = spots.length;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  trunks.name = `${namePrefix}_Trunks`;
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.userData.obstacle = true;
  trunks.userData.walkable = false;

  const canopies = new THREE.InstancedMesh(crownGeo, crownMat, count);
  canopies.name = `${namePrefix}_Canopies`;
  canopies.castShadow = false;
  canopies.receiveShadow = true;
  canopies.userData.obstacle = false;
  canopies.userData.walkable = false;
  canopies.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const t = spots[i];
    const rot = (i * 2.39996) % (Math.PI * 2);
    dummy.position.set(t.x, t.y - 0.12, t.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, t.y + crownYOffset * t.scale, t.z);
    dummy.rotation.set(0, rot * 1.4, 0);
    dummy.scale.set(t.scale * 1.04, t.scale * 0.96, t.scale * 1.04);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

export function createLiuzhouLibrary(mapCtx, materials = null) {
  const root = new THREE.Group();
  root.name = 'LiuzhouLibraryLandmark';

  const geos = getSharedGeos();
  const mats = getLibraryMaterials();
  const baseY = sampleGroundY(mapCtx, ORIGIN_X, ORIGIN_Z, -2.2);

  const buckets = {
    solid: [],
    glass: [],
    roof: [],
    thinBarriers: [],
    walkable: [],
    foliage: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const ownedGeos = [];
  const treeSpots = [];

  buildLibraryComplex(baseY, geos, buckets, signBuf, ownedGeos, treeSpots);

  const addMerged = (entries, mat, name, opts = {}) => {
    if (!entries.length) return null;
    const geo = mergeWithVertexColors(entries);
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) {
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noOutline = true;
    }
    root.add(mesh);
    return mesh;
  };

  addMerged(buckets.solid, mats.solidMat, 'Library_MainSolid', { castShadow: true, obstacle: true, walkable: false });
  addMerged(buckets.glass, mats.glassMat, 'Library_GlassCurtain', { castShadow: false, obstacle: true, walkable: false });
  addMerged(buckets.roof, mats.solidMat, 'Library_RoofCanopies', { castShadow: true, obstacle: false, walkable: false });
  addMerged(buckets.thinBarriers, mats.solidMat, 'Library_ThinBarriers', { castShadow: false, obstacle: true, isThinBarrier: true, walkable: false });
  addMerged(buckets.walkable, mats.walkableMat, 'Library_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.foliage, mats.foliageMat, 'Library_Foliage', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive, mats.emissiveMat, 'Library_Emissive', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  for (const g of ownedGeos) g.dispose();

  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'Library_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    root.add(signMesh);
  }

  if (treeSpots.length > 0) {
    const treeBundle = getRealisticTreeBundle(materials);
    const { trunks, canopies } = buildInstancedTrees(
      treeSpots,
      treeBundle.geometries.treeTrunkGeo,
      treeBundle.geometries.treeCamphorCrownGeo,
      treeBundle.materials.treeTrunkMat,
      treeBundle.materials.treeCamphorCrownMat,
      'Library_Trees',
      0
    );
    canopies.castShadow = true;
    root.add(trunks);
    root.add(canopies);
  }

  const syncTod = (tod) => {
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';
    mats.emissiveMat.emissiveIntensity = isNight ? 1.45 : isSunset ? 0.62 : 0.24;
    mats.signMat.emissiveIntensity = isNight ? 0.80 : isSunset ? 0.36 : 0.10;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  if (materials && typeof materials.onModeChange === 'function') {
    const syncMode = (mode) => {
      if (signMesh) signMesh.visible = mode !== 'clay';
    };
    materials.onModeChange(syncMode);
    syncMode(materials.mode);
  }

  root.userData.meta = {
    name: '柳州图书馆',
    englishName: 'Liuzhou Library',
    center: { x: ORIGIN_X, z: ORIGIN_Z },
  };
  root.userData.stats = measureAsset(root);
  return root;
}
