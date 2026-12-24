import * as THREE from 'three';
import { createAnimeToonMaterial } from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  safeDisposeInstance,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { mountRealisticTreeGroves } from '../urban/RealisticFoliageHelper.js';

/**
 * 柳州市实景地标：西江路 × 静兰路「30m 柳宗元花岗岩雕像」（LiuZongyuanStatue.js）
 *
 * 严格零造假 1:1 对照 verified/statue_xijiang_jinglan_30m_real.jpg 与 Wikimedia GPS 实测位置：
 * - 真实位置：西江路与静兰路交会处翠绿山丘顶，GPS 24.315031°N, 109.450744°E
 *   -> 游戏世界坐标 (X = 3930.4, Z = +107.9)，面向西北望向西江路×静兰路交叉口；
 * - 真实形制：~30m 高干挂浅灰花岗岩（#bcb9b2 / #a3a098）唐代文豪立像：
 *   - 流畅渐收圆领宽袖唐官长袍（LatheGeometry 干挂灰石层理）+ 束腰革带与玉扣
 *   - 右手胸前执圆筒书卷，左手宽袖自然垂立
 *   - 庄重蓄须面容 + 饱满唐代幞头冠帽 + 脑后标志性**光滑圆形花岗岩弧环**（零锯齿方块拼接！）
 *   - 翠绿层叠山丘基座与环山绿树 + 山脚弧形红褐石刻历史浮雕景墙与可步行观景石坪
 * - 性能预算：0 动态光源，仅 7 个可见网格（<= 8），0 NaN 顶点。
 */

const STATUE_X = 3930.4;
const STATUE_Z = 107.9;
// 局部 +Z 朝向西北（西江路×静兰路交会处方向，nx ≈ -0.732, nz ≈ -0.681）
const STATUE_ROT_Y = -2.32;

const CACHE = new Map();

function sampleGroundY(mapCtx, x, z, fallback = -2.2) {
  if (mapCtx) {
    if (typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    if (typeof mapCtx.getTerrainHeight === 'function') {
      const h = mapCtx.getTerrainHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
  }
  return fallback;
}

function makeCanvas(w, h) {
  const surf = createScaledCanvas2D(w, h);
  return surf ? surf.canvas : null;
}

function getStatueSteleTexture() {
  return getOrCreateCached(CACHE, 'liuZongyuanSteleTex', () => {
    const c = makeCanvas(512, 256);
    if (!c) {
      const t = new THREE.DataTexture(new Uint8Array([196, 192, 184, 255]), 1, 1, THREE.RGBAFormat);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }
    const ctx = c.getContext('2d');
    if (!ctx) {
      const t = new THREE.DataTexture(new Uint8Array([196, 192, 184, 255]), 1, 1, THREE.RGBAFormat);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }

    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, '#7c3f2e');
    g.addColorStop(0.5, '#8c4936');
    g.addColorStop(1, '#6f3626');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#d4aa62';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, 488, 232);
    ctx.strokeStyle = 'rgba(232, 198, 132, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(22, 22, 468, 212);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f6dc9b';
    ctx.font = '900 54px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillText('柳 宗 元 雕 像', 256, 74);

    ctx.fillStyle = '#e8c984';
    ctx.font = 'bold 20px "Songti SC", "PingFang SC", serif';
    ctx.fillText('河东先生（773—819）· 唐柳州刺史', 256, 130);

    ctx.fillStyle = 'rgba(240, 216, 165, 0.85)';
    ctx.font = '600 17px "Songti SC", "PingFang SC", serif';
    ctx.fillText('西江路与静兰路交会处 · 花岗岩巨型立像（2008年落成）', 256, 178);
    ctx.fillText('兴文教 · 凿井泉 · 释奴婢 · 植黄柑 · 德泽龙城', 256, 210);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

function getStatueMaterials() {
  return getOrCreateCached(CACHE, 'liuZongyuanMats', () => {
    const graniteMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      emissive: 0x3b3831,
      emissiveIntensity: 0.22,
      specStrength: 0.14,
      specThreshold: 0.90,
      rimStrength: 0.30,
      clayColor: 0xe8e5de,
    });
    graniteMat.vertexColors = true;
    graniteMat.name = 'LiuZongyuanGraniteVC';

    const hillMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.14,
      clayColor: 0xcfd6c6,
    });
    hillMat.vertexColors = true;
    hillMat.name = 'LiuZongyuanHillVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.06,
      rimStrength: 0.10,
      clayColor: 0xe2ddd2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'LiuZongyuanWalkableVC';

    const steleTex = getStatueSteleTexture();
    const steleMat = new THREE.MeshStandardMaterial({
      map: steleTex,
      emissive: new THREE.Color(0xffdba0),
      emissiveMap: steleTex,
      emissiveIntensity: 0.06,
      roughness: 0.48,
      metalness: 0.08,
    });
    steleMat.name = 'LiuZongyuanSteleMat';

    const trunkMat = createAnimeToonMaterial(0x6e553e, { rimStrength: 0.12, clayColor: 0xc2b8aa });
    const canopyMat = createAnimeToonMaterial(0x3f7b3e, { rimStrength: 0.24, clayColor: 0xc8d4c0 });

    return { graniteMat, hillMat, walkableMat, steleMat, trunkMat, canopyMat };
  });
}

function createCollector(ox, oy, oz, rotY) {
  const entries = [];
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const qParent = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const qLocal = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  function add(geo, colorHex, lx, ly, lz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, disposeGeo = false) {
    const wx = ox + lx * c + lz * s;
    const wz = oz - lx * s + lz * c;
    const wy = oy + ly;
    pos.set(wx, wy, wz);
    euler.set(rx, ry, rz, 'XYZ');
    qLocal.setFromEuler(euler);
    const q = qParent.clone().multiply(qLocal);
    scl.set(sx, sy, sz);
    const matrix = new THREE.Matrix4().compose(pos, q, scl);
    entries.push({ geo, matrix, color: colorHex, _disposeGeo: disposeGeo });
  }

  return { entries, add };
}

function disposeTempEntries(entries) {
  for (const e of entries) {
    if (e._disposeGeo && e.geo) e.geo.dispose();
  }
}

/**
 * 构建 1:1 实景「30m 干挂浅灰花岗岩柳宗元立像」（完全对照 statue_xijiang_jinglan_30m_real.jpg）
 * 局部 Y = 0 为山丘顶花岗岩基台面，像体总高 29.2m（加 9.6m 山丘共拔地 38.8m）
 */
function build30mGraniteStatueEntries(ox, oy, oz, rotY) {
  const col = createCollector(ox, oy, oz, rotY);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl12 = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false);
  const cyl16 = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
  const sphere = new THREE.SphereGeometry(0.5, 14, 10);

  const GRANITE_LIGHT = 0xeeeae2;
  const GRANITE_MAIN = 0xe3dfd6;
  const GRANITE_MID = 0xd2cec4;
  const GRANITE_DARK = 0xbab6ac;
  const GRANITE_SCROLL = 0xf2efe8;

  // 1. 山顶八角阶梯花岗岩承像基座（y = -0.8..1.6m）
  col.add(cyl12, GRANITE_DARK, 0, 0.1, 0, 8.2, 1.8, 7.6);
  col.add(cyl12, GRANITE_MID, 0, 1.25, 0, 7.1, 0.75, 6.5);

  const by = 1.60; // 像底足部起算标高（总像高 28.4m -> 顶高 30.0m！）

  // 2. 宏伟渐收唐代宽袍大袖主体（LatheGeometry 干挂浅灰花岗岩，圆润庄重零棱角感！）
  const robePts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(5.45, 0.0),
    new THREE.Vector2(5.32, 1.8),
    new THREE.Vector2(4.95, 5.2),
    new THREE.Vector2(4.55, 9.2),
    new THREE.Vector2(4.15, 13.0),
    new THREE.Vector2(3.85, 15.2), // 束腰处
    new THREE.Vector2(4.35, 17.6),
    new THREE.Vector2(4.78, 20.6), // 宽厚双肩下缘
    new THREE.Vector2(4.35, 22.4), // 肩峰圆弧
    new THREE.Vector2(2.35, 23.3), // 领口收肩
    new THREE.Vector2(1.48, 23.8), // 颈基
    new THREE.Vector2(0.01, 23.8),
  ];
  const robeLathe = new THREE.LatheGeometry(robePts, 20);
  robeLathe.scale(1.12, 1.0, 0.72);
  robeLathe.computeVertexNormals();
  col.add(robeLathe, GRANITE_MAIN, 0, by, 0, 1, 1, 1, 0, 0, 0, true);

  // 干挂石材水平层缝韵律与前摆竖向垂褶（轻度凹凸塑造真实石雕光影，绝不突兀！）
  for (let band = 0; band < 7; band++) {
    const bh = 2.2 + band * 2.1;
    const t = bh / 15.2;
    const r = 5.25 - t * 1.25;
    col.add(cyl16, band % 2 === 0 ? GRANITE_LIGHT : GRANITE_MID, 0, by + bh, 0, r * 1.12, 0.16, r * 0.72);
  }
  for (let i = 0; i < 6; i++) {
    const a = -0.85 + (i / 5) * 1.70;
    const fx = Math.sin(a) * 4.45;
    const fz = Math.cos(a) * 3.15;
    col.add(cyl12, i % 2 === 0 ? GRANITE_LIGHT : GRANITE_MID, fx, by + 7.2, fz, 0.56, 13.8, 0.42, -0.07, 0, Math.sin(a) * 0.06);
  }

  // 3. 唐官革带与正面玉带扣（y = by + 15.2m）
  col.add(cyl16, GRANITE_DARK, 0, by + 15.25, 0, 4.38, 0.88, 2.95);
  col.add(box, GRANITE_LIGHT, 0, by + 15.28, 2.96, 1.65, 1.15, 0.45);
  // 腰前自然垂落官带
  col.add(box, GRANITE_LIGHT, 0, by + 11.4, 3.05, 0.92, 6.8, 0.36, -0.06, 0, 0);

  // 4. 宽肩广袖 + 右手胸前执书卷（严格按照片左右方位：画面左 = local -X 执卷，画面右 = local +X 垂袖！）
  // 圆润双肩过渡
  col.add(sphere, GRANITE_MAIN, -4.15, by + 20.8, -0.1, 4.4, 4.2, 3.6);
  col.add(sphere, GRANITE_MAIN, 4.15, by + 20.8, -0.1, 4.4, 4.2, 3.6);
  // 圆领领口压边
  col.add(box, GRANITE_LIGHT, 0, by + 22.8, 2.15, 3.1, 0.65, 0.95);

  // 左臂（画面右侧 local +X）：宽袖垂落，衣袖贴合长袍稳重端方
  const leftSleeve = new THREE.CylinderGeometry(1.45, 1.85, 9.8, 12);
  col.add(leftSleeve, GRANITE_MID, 4.65, by + 15.2, 0.15, 1, 1, 0.88, 0.04, 0, -0.08, true);
  col.add(sphere, GRANITE_LIGHT, 4.35, by + 10.2, 0.65, 1.75, 1.65, 1.45);

  // 右臂（画面左侧 local -X）：广袖宽垂，前臂弯肘抬于胸前，右手稳执「圆筒书卷」！
  const rightSleeve = new THREE.CylinderGeometry(1.55, 2.15, 7.6, 12);
  col.add(rightSleeve, GRANITE_MID, -4.65, by + 17.0, 0.45, 1, 1, 0.95, 0.14, 0, 0.14, true);
  // 广袖垂摆厚实石褶（贴合照片左胸垂袖体积）
  const drapeSleeve = new THREE.CylinderGeometry(1.35, 1.75, 6.4, 12);
  col.add(drapeSleeve, GRANITE_DARK, -3.55, by + 14.6, 1.65, 1.15, 1, 0.85, 0.08, 0, 0.08, true);
  // 抬至胸前的右前臂
  const forearm = new THREE.CylinderGeometry(1.05, 1.25, 4.6, 12);
  col.add(forearm, GRANITE_MAIN, -1.95, by + 18.8, 2.45, 1, 1, 0.9, 0.12, 0, Math.PI * 0.44, true);
  // 雕琢右手掌与握持书卷
  col.add(sphere, GRANITE_LIGHT, -0.35, by + 18.9, 3.15, 1.85, 1.65, 1.55);
  col.add(cyl12, GRANITE_SCROLL, -0.18, by + 19.6, 3.45, 0.62, 4.2, 0.62, 0.05, 0, -0.06);
  col.add(cyl12, GRANITE_DARK, -0.18, by + 21.75, 3.45, 0.68, 0.24, 0.68, 0.05, 0, -0.06);
  col.add(cyl12, GRANITE_DARK, -0.18, by + 17.45, 3.45, 0.68, 0.24, 0.68, 0.05, 0, -0.06);

  // 5. 庄重蓄须文豪头部与五官塑形（y = by + 23.6..27.4m）
  col.add(cyl12, GRANITE_MAIN, 0, by + 23.85, 0.12, 1.25, 1.55, 1.15);
  col.add(sphere, GRANITE_LIGHT, 0, by + 25.55, 0.28, 3.45, 4.25, 3.65);
  // 威严浓眉、挺拔鼻梁、饱满颧骨、耳廓与垂胸长髯（近远景均清晰庄重）
  col.add(box, GRANITE_DARK, 0, by + 26.05, 1.98, 2.05, 0.34, 0.48);
  col.add(box, GRANITE_LIGHT, 0, by + 25.48, 2.15, 0.46, 0.92, 0.56);
  col.add(sphere, GRANITE_MAIN, -1.72, by + 25.45, 0.18, 0.65, 1.15, 0.55);
  col.add(sphere, GRANITE_MAIN, 1.72, by + 25.45, 0.18, 0.65, 1.15, 0.55);
  col.add(box, GRANITE_DARK, 0, by + 24.75, 2.04, 1.38, 0.32, 0.40); // 上唇髭须
  const beardGeo = new THREE.CylinderGeometry(0.28, 1.12, 2.45, 10);
  beardGeo.rotateX(Math.PI);
  col.add(beardGeo, GRANITE_DARK, 0, by + 23.45, 1.88, 1, 1, 0.72, 0.08, 0, 0, true);

  // 6. 饱满唐代「幞头」官帽 + 脑后标志性**单一光滑圆形花岗岩弧环**（1:1 复刻照片 0 锯齿！）
  const capPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(1.78, 0.0),
    new THREE.Vector2(1.74, 0.72),
    new THREE.Vector2(1.56, 1.48),
    new THREE.Vector2(1.18, 1.92),
    new THREE.Vector2(0.01, 2.05),
  ];
  const capLathe = new THREE.LatheGeometry(capPts, 16);
  capLathe.scale(0.98, 1.0, 1.04);
  capLathe.computeVertexNormals();
  col.add(capLathe, GRANITE_MID, 0, by + 26.55, 0.20, 1, 1, 1, -0.05, 0, 0, true);
  col.add(cyl16, GRANITE_DARK, 0, by + 26.68, 0.22, 1.80, 0.24, 1.86);

  // 脑后标志性光滑圆形花岗岩弧环（完整对照 statue_xijiang_jinglan_30m_real.jpg 耳后圆弧剪影，零方块拼接！）
  const hoopGeo = new THREE.TorusGeometry(2.58, 0.34, 10, 28, Math.PI * 1.18);
  // 令弧环开口朝下包覆双肩上方，拱顶自然环绕脑后
  hoopGeo.rotateZ(-Math.PI * 0.09);
  col.add(hoopGeo, GRANITE_DARK, 0, by + 24.15, -0.45, 1, 1, 1, 0, 0, 0, true);

  const merged = mergeWithVertexColors(col.entries, { name: 'LiuZongyuan_GraniteStatue_Geo' });
  disposeTempEntries(col.entries);
  box.dispose();
  cyl12.dispose();
  cyl16.dispose();
  sphere.dispose();
  return merged;
}

function makeLocalPolygonPrism(pointsXZ, yBottom, yTop) {
  const shape = new THREE.Shape();
  for (let i = 0; i < pointsXZ.length; i++) {
    const [lx, lz] = pointsXZ[i];
    if (i === 0) shape.moveTo(lx, -lz);
    else shape.lineTo(lx, -lz);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, yTop - yBottom),
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建翠绿层叠山丘 + 弧形红褐石刻历史浮雕景墙 + 可步行观景石坪与台阶
 */
function buildHillAndPlazaGeos(ox, oy, oz, rotY) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl20 = new THREE.CylinderGeometry(1, 1, 1, 20, 1, false);
  const cyl24 = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false);

  // 1) 翠绿层叠自然山丘（半径 31m，高 9.6m，底部深扎 -1.2m 绝不悬空！）
  const hillCol = createCollector(ox, oy, oz, rotY);
  const hillPts = [
    new THREE.Vector2(0.01, -1.2),
    new THREE.Vector2(31.5, -1.2),
    new THREE.Vector2(30.5, 0.4),
    new THREE.Vector2(26.5, 2.8),
    new THREE.Vector2(21.5, 5.4),
    new THREE.Vector2(15.2, 7.8),
    new THREE.Vector2(10.4, 9.3),
    new THREE.Vector2(8.8, 9.65),
    new THREE.Vector2(0.01, 9.65),
  ];
  const hillLathe = new THREE.LatheGeometry(hillPts, 24);
  hillLathe.computeVertexNormals();
  hillCol.add(hillLathe, 0x568247, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);
  // 山丘中下部自然绿化缓坡台与石砌护坡边
  hillCol.add(cyl20, 0x4b743e, -9.5, 1.8, -5.5, 16.5, 4.2, 15.0);
  hillCol.add(cyl20, 0x618c4f, 10.5, 1.6, -4.0, 15.5, 3.8, 14.5);
  hillCol.add(cyl20, 0x4f7841, 0, 2.2, -12.0, 18.0, 5.0, 14.0);
  const hillGeo = mergeWithVertexColors(hillCol.entries, { name: 'LiuZongyuan_GreenHillside_Geo' });
  disposeTempEntries(hillCol.entries);

  // 2) 山脚弧形红褐石刻历史浮雕景墙（面向西江路×静兰路观景广场）
  const wallCol = createCollector(ox, oy, oz, rotY);
  const wallR = 30.2;
  const segCount = 13;
  const arcHalf = 0.72; // ±41° 优美弧形景墙
  for (let i = 0; i < segCount; i++) {
    const t = i / (segCount - 1) - 0.5;
    const a = t * arcHalf * 2;
    const wx = Math.sin(a) * wallR;
    const wz = Math.cos(a) * wallR;
    const h = 3.35 - Math.abs(t) * 1.15; // 中央高 3.35m，向两侧柔和收低至 2.75m
    const segW = (wallR * arcHalf * 2) / segCount + 0.55;
    wallCol.add(box, 0x766e66, wx, 0.25, wz, segW, 0.90, 1.35, 0, a, 0);
    wallCol.add(box, 0x8e4c38, wx, 0.70 + h * 0.5, wz, segW, h, 0.92, 0, a, 0);
    // 浮雕墙中部古铜色浅浮雕故事长卷饰带
    wallCol.add(box, 0xa87c4b, wx + Math.sin(a) * 0.46, 0.70 + h * 0.54, wz + Math.cos(a) * 0.46, segW - 0.16, h * 0.52, 0.14, 0, a, 0);
    wallCol.add(box, 0xbab3a8, wx, 0.70 + h + 0.14, wz, segW + 0.12, 0.26, 1.12, 0, a, 0);
  }
  const wallGeo = mergeWithVertexColors(wallCol.entries, { name: 'LiuZongyuan_ReliefWall_Geo' });
  disposeTempEntries(wallCol.entries);

  // 3) 可步行花岗岩观景广场 + 登台礼仪宽台阶（walkable: true）
  // 东侧沿静兰路路缘精准切角避让（彻底消除静兰路沥青/斑马线侵入广场），且三层花岗岩台面严格梯级错高 +0.06m 零共面闪烁！
  const walkCol = createCollector(ox, oy, oz, rotY);
  const outerPlazaPts = [
    [-4.2, 31.2],
    [15.5, 31.2],
    [15.5, 48.0],
    [10.5, 56.5],
    [-13.5, 56.5],
    [-12.0, 47.0],
    [-5.5, 34.5],
  ];
  const innerPlazaPts = [
    [-2.8, 33.4],
    [13.2, 33.4],
    [13.2, 47.2],
    [8.8, 54.3],
    [-11.2, 54.3],
    [-9.8, 46.2],
    [-4.2, 35.6],
  ];
  const outerGeo = makeLocalPolygonPrism(outerPlazaPts, -0.35, 0.20);
  walkCol.add(outerGeo, 0xd4d0c7, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);
  const innerGeo = makeLocalPolygonPrism(innerPlazaPts, 0.18, 0.26);
  walkCol.add(innerGeo, 0xdedad1, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);
  // 中央圆形花岗岩铭文广场徽盘（顶面 +0.32m，高于内层石坪 +0.26m 整整 6cm，彻底根治 Z-Fighting）
  walkCol.add(cyl24, 0xc9c4ba, 1.2, 0.28, 44.8, 7.8, 0.08, 7.8);
  // 浮雕墙前 3 级礼仪观景宽阶（lx ∈ [-5.3..+7.3] 完整落在切角广场内，避开静兰路路缘）
  for (let s = 0; s < 3; s++) {
    walkCol.add(
      box,
      s % 2 === 0 ? 0xd0cbc2 : 0xc6c1b7,
      1.0,
      0.33 + s * 0.16,
      34.2 - s * 1.15,
      12.6 - s * 1.2,
      0.18,
      1.25
    );
  }
  const walkGeo = mergeWithVertexColors(walkCol.entries, { name: 'LiuZongyuan_WalkablePlaza_Geo' });
  disposeTempEntries(walkCol.entries);

  box.dispose();
  cyl20.dispose();
  cyl24.dispose();
  return { hillGeo, wallGeo, walkGeo };
}

/**
 * 环山半写实叶簇乔木（RealisticFoliageHelper 共享叶卡，零球形棒棒糖树，树干 obstacle=true、树冠 obstacle=false）
 */
function buildHillsideTrees(parentGroup, ox, oy, oz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const trees = [];
  const speciesCycle = ['camphor', 'banyan', 'green', 'camphor', 'green'];

  // 沿山丘腰部与后坡布置 34 棵自然高低错落亚热带绿树（避开正前方浮雕墙视线廊道！）
  const rings = [
    { r: 25.5, y: 1.75, count: 16, minAng: 0.72, maxAng: Math.PI * 2 - 0.72 },
    { r: 17.5, y: 5.15, count: 12, minAng: 0.55, maxAng: Math.PI * 2 - 0.55 },
    { r: 12.2, y: 7.05, count: 6, minAng: 1.05, maxAng: Math.PI * 2 - 1.05 },
  ];
  let seed = 1;
  for (const rg of rings) {
    for (let i = 0; i < rg.count; i++) {
      const t = rg.count > 1 ? i / (rg.count - 1) : 0.5;
      const ang = rg.minAng + t * (rg.maxAng - rg.minAng);
      const jitterR = (((seed * 37) % 11) - 5) * 0.35;
      seed++;
      const lx = Math.sin(ang) * (rg.r + jitterR);
      const lz = Math.cos(ang) * (rg.r + jitterR);
      const wx = ox + lx * c + lz * s;
      const wz = oz - lx * s + lz * c;
      const sc = 0.96 + ((seed * 19) % 7) * 0.06;
      trees.push({
        x: wx,
        y: oy + rg.y,
        z: wz,
        sx: sc,
        sy: sc * (0.94 + (seed % 3) * 0.07),
        sz: sc,
        rotY: seed * 1.17,
        species: speciesCycle[seed % speciesCycle.length],
      });
    }
  }

  return mountRealisticTreeGroves(parentGroup, trees, {
    prefix: 'LiuZongyuan_HillsideTrees',
    materialLib: null,
    castShadow: false,
    trunkObstacle: true,
    trunkExtraObstacle: true,
  });
}

export function createLiuZongyuanStatueLayer({ mapCtx = null } = {}) {
  const group = new THREE.Group();
  group.name = 'LiuZongyuanStatueLayer';

  const baseY = sampleGroundY(mapCtx, STATUE_X, STATUE_Z, -2.2);
  const mats = getStatueMaterials();

  // 1. 30m 干挂浅灰花岗岩柳宗元立像（坐落于山顶 y = baseY + 9.4m）
  const statueGeo = build30mGraniteStatueEntries(STATUE_X, baseY + 9.4, STATUE_Z, STATUE_ROT_Y);
  const statueMesh = new THREE.Mesh(statueGeo, mats.graniteMat);
  statueMesh.name = 'LiuZongyuan_GraniteStatue';
  statueMesh.castShadow = true;
  statueMesh.receiveShadow = true;
  statueMesh.matrixAutoUpdate = false;
  statueMesh.updateMatrix();
  statueMesh.userData.walkable = false;
  statueMesh.userData.obstacle = true;
  group.add(statueMesh);

  // 2. 翠绿山丘 + 弧形浮雕景墙 + 可步行观景石坪
  const { hillGeo, wallGeo, walkGeo } = buildHillAndPlazaGeos(STATUE_X, baseY, STATUE_Z, STATUE_ROT_Y);

  const hillMesh = new THREE.Mesh(hillGeo, mats.hillMat);
  hillMesh.name = 'LiuZongyuan_GreenHillside';
  hillMesh.castShadow = false;
  hillMesh.receiveShadow = true;
  hillMesh.matrixAutoUpdate = false;
  hillMesh.updateMatrix();
  hillMesh.userData.walkable = false;
  hillMesh.userData.obstacle = true;
  group.add(hillMesh);

  const wallMesh = new THREE.Mesh(wallGeo, mats.graniteMat);
  wallMesh.name = 'LiuZongyuan_ReliefWall';
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  wallMesh.matrixAutoUpdate = false;
  wallMesh.updateMatrix();
  wallMesh.userData.walkable = false;
  wallMesh.userData.obstacle = true;
  group.add(wallMesh);

  const walkMesh = new THREE.Mesh(walkGeo, mats.walkableMat);
  walkMesh.name = 'LiuZongyuan_WalkablePlaza';
  walkMesh.castShadow = false;
  walkMesh.receiveShadow = true;
  walkMesh.matrixAutoUpdate = false;
  walkMesh.updateMatrix();
  walkMesh.userData.walkable = true;
  walkMesh.userData.obstacle = false;
  group.add(walkMesh);

  // 3. 浮雕墙正中碑铭牌（面向观景石坪）
  const steleW = 6.2;
  const steleH = 2.85;
  const steleGeo = new THREE.PlaneGeometry(steleW, steleH);
  const steleMesh = new THREE.Mesh(steleGeo, mats.steleMat);
  steleMesh.name = 'LiuZongyuan_StelePlaque';
  const fwdX = Math.sin(STATUE_ROT_Y);
  const fwdZ = Math.cos(STATUE_ROT_Y);
  steleMesh.position.set(STATUE_X + fwdX * 30.82, baseY + 2.45, STATUE_Z + fwdZ * 30.82);
  steleMesh.rotation.y = STATUE_ROT_Y;
  steleMesh.matrixAutoUpdate = false;
  steleMesh.updateMatrix();
  steleMesh.userData.walkable = false;
  steleMesh.userData.obstacle = false;
  group.add(steleMesh);

  // 4. 环山半写实叶簇绿树（RealisticFoliageHelper 共享叶卡）
  const foliageRes = buildHillsideTrees(group, STATUE_X, baseY, STATUE_Z, STATUE_ROT_Y);
  if (foliageRes.extraObstacles.length > 0) {
    group.userData.extraObstacleMeshes = foliageRes.extraObstacles;
  }

  // 传送观景点：位于观景石坪中央（距山心 50.5m 处，正好落于圆形花岗岩徽盘上），正对 30m 花岗岩立像与红褐浮雕墙！
  const tpDist = 50.5;
  const tpX = STATUE_X + fwdX * tpDist;
  const tpZ = STATUE_Z + fwdZ * tpDist;
  const tpY = sampleGroundY(mapCtx, tpX, tpZ, baseY) + 0.32;
  const teleportYaw = Math.atan2(STATUE_X - tpX, STATUE_Z - tpZ);

  let lastNight = -1;
  function update(_dt = 0.016, nightFactor = 0) {
    const nf = Math.max(0, Math.min(1, Number.isFinite(nightFactor) ? nightFactor : 0));
    if (Math.abs(nf - lastNight) > 0.02) {
      lastNight = nf;
      mats.steleMat.emissiveIntensity = 0.06 + nf * 0.42;
      mats.graniteMat.emissiveIntensity = 0.22 * (1 - nf * 0.70);
    }
  }

  const metrics = measureAsset(group);
  const meta = {
    id: 'liu-zongyuan-statue',
    name: '柳宗元雕像（静兰路）',
    shortName: '柳宗元雕像',
    district: '鱼峰区',
    crafted: true,
    pos: { x: STATUE_X, y: baseY, z: STATUE_Z },
    teleportPos: { x: +tpX.toFixed(2), y: +tpY.toFixed(2), z: +tpZ.toFixed(2) },
    teleportYaw: +teleportYaw.toFixed(4),
  };

  const stats = {
    meshes: metrics.meshes,
    visibleMeshes: metrics.visMeshes,
    tris: metrics.tris,
    lights: metrics.lights,
    uniqueMats: metrics.uniqueMats,
    uniqueGeos: metrics.uniqueGeos,
  };

  return {
    group,
    meta,
    stats,
    update,
    dispose() {
      safeDisposeInstance(group, { removeFromParent: true });
    },
  };
}
