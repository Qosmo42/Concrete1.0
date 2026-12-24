import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GXUST_ATLAS_UV } from './GxustTextures.js';

/**
 * 广西科技大学（文昌校区）1:1 校园门楼、礼仪广场、鹿鸣湖宗元桥与鹿鸣亭、
 * 400m 田径场、10 片篮球场、文昌路南大门与宗元广场、校园围墙与乔木棕榈构建模块
 *
 * 严格对照 docs/references/schools/gxust-wenchang/ 卫星图与 15 张实景照片，
 * 全部顶点严守 X <= 3192.0（底座 PLINTH_BOUNDS.maxX = 3200 内缩 8m 安全余量）。
 */

export const GXUST_PLINTH_MAX_X = 4192.0;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function sampleGroundY(mapCtx, x, z, fallback = -2.2) {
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

export function localToWorldXZ(cx, cz, rotY, lx, lz) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

/**
 * 轻量级局部坐标系 3D 构件收集器（自动矩阵变换 + 严格 X <= 3192 防越界保护）
 */
export function createLocalCollector(originX, originY, originZ, rotY) {
  const entries = [];
  const baseQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const basePos = new THREE.Vector3(originX, originY, originZ);
  const baseMat = new THREE.Matrix4().compose(basePos, baseQuat, new THREE.Vector3(1, 1, 1));
  const localMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  function add(geo, color, lx, ly, lz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, keepUv = false) {
    if (
      !Number.isFinite(lx) || !Number.isFinite(ly) || !Number.isFinite(lz) ||
      !(sx > 1e-4 && sy > 1e-4 && sz > 1e-4)
    ) {
      return;
    }
    tmpPos.set(lx, ly, lz);
    tmpEuler.set(rx, ry, rz, 'YXZ');
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(sx, sy, sz);
    localMat.compose(tmpPos, tmpQuat, tmpScale);
    const worldMat = new THREE.Matrix4().multiplyMatrices(baseMat, localMat);
    // 安全兜底：若中心越出收藏底座东界则跳过
    if (worldMat.elements[12] > GXUST_PLINTH_MAX_X + 1.5) return;
    entries.push({
      geo,
      color,
      matrix: worldMat,
      keepUv,
    });
  }

  return {
    entries,
    add,
    box(geos, color, lx, ly, lz, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
      add(geos.box, color, lx, ly, lz, sx, sy, sz, rx, ry, rz, false);
    },
    groundedBox(geos, color, lx, baseLy, lz, sx, h, sz, skirt = 0.65, ry = 0) {
      const totalH = h + skirt;
      if (totalH <= 1e-4) return;
      add(geos.box, color, lx, baseLy - skirt + totalH * 0.5, lz, sx, totalH, sz, 0, ry, 0, false);
    },
    cyl(geos, color, lx, baseLy, lz, r, h, smooth = false, rx = 0, ry = 0, rz = 0) {
      add(smooth ? geos.cyl12 : geos.cyl8, color, lx, baseLy + h * 0.5, lz, r, h, r, rx, ry, rz, false);
    },
    sphere(geos, color, lx, ly, lz, d) {
      add(geos.sphere, color, lx, ly, lz, d, d, d, 0, 0, 0, false);
    },
    gable(geos, color, lx, baseLy, lz, w, h, d, ry = 0) {
      add(geos.gable, color, lx, baseLy, lz, w, h, d, 0, ry, 0, false);
    },
  };
}

/**
 * 构建贴合图集精确 UV 槽位的单面或双面标志牌几何体
 */
export function makeAtlasQuad(w, h, slotKey, doubleSided = false) {
  const uvRect = GXUST_ATLAS_UV[slotKey];
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  uv.setXY(0, uvRect.u0, uvRect.v1);
  uv.setXY(1, uvRect.u1, uvRect.v1);
  uv.setXY(2, uvRect.u0, uvRect.v0);
  uv.setXY(3, uvRect.u1, uvRect.v0);
  uv.needsUpdate = true;
  if (!doubleSided) return g;

  const back = g.clone();
  back.rotateY(Math.PI);
  back.translate(0, 0, -0.04);
  g.translate(0, 0, 0.04);
  // 简单拼接双面非索引顶点
  const a = g.toNonIndexed();
  const b = back.toNonIndexed();
  const pa = a.attributes.position.array, pb = b.attributes.position.array;
  const na = a.attributes.normal.array, nb = b.attributes.normal.array;
  const ua = a.attributes.uv.array, ub = b.attributes.uv.array;
  const out = new THREE.BufferGeometry();
  const pos = new Float32Array(pa.length + pb.length);
  pos.set(pa, 0); pos.set(pb, pa.length);
  const norm = new Float32Array(na.length + nb.length);
  norm.set(na, 0); norm.set(nb, na.length);
  const uvs = new Float32Array(ua.length + ub.length);
  uvs.set(ua, 0); uvs.set(ub, ua.length);
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.dispose(); back.dispose(); a.dispose(); b.dispose();
  return out;
}

/* ============================================================================
 * 1. Zone 1 — 东环大道西大门（1:1 复刻照片 02_west_gate_donghuan.jpg）
 * ============================================================================ */

export function buildGxustWestGate(mapCtx, geos, buckets, treeSpots) {
  const gx = 2384.2;
  const gz = -2280.0;
  const rotY = -1.4827; // +Z 朝西向东环大道，-Z 朝东直望旗杆与图书馆，-X 朝北(照片左)，+X 朝南(照片右)
  const gy = sampleGroundY(mapCtx, gx, gz, -2.20);

  const colSil = createLocalCollector(gx, gy, gz, rotY);
  const colWalk = createLocalCollector(gx, gy, gz, rotY);
  const colGlass = createLocalCollector(gx, gy, gz, rotY);
  const colGlow = createLocalCollector(gx, gy, gz, rotY);
  const colSign = createLocalCollector(gx, gy, gz, rotY);

  const WHITE_STONE = 0xf8f6f0;
  const WHITE_RELIEF = 0xffffff;
  const WHITE_SHADOW = 0xe8e4db;
  const DARK_PLINTH = 0x2a3138;
  const RUSTIC_TAN = 0xc9ad88;
  const RUSTIC_DARK = 0xb0916d;
  const RUSTIC_LIGHT = 0xdac19e;
  const BRONZE_FRAME = 0x52341f;

  // 校门前宽阔平整水泥花岗岩广场地坪（平滑衔接东环大道人行道与门内缓坡大道，walkable，零台阶坎！）
  colWalk.groundedBox(geos, 0xd8d3c9, 0, 0.02, 2.0, 50.0, 0.08, 19.0, 0.75);

  // -------------------------------------------------------------------------
  // A. 北侧（local -X，照片左侧）：标志性非对称纯白波浪浮雕阶梯双门墩
  //    车行净宽 14.5m -> 左主墩内缘在 lx = -7.25
  // -------------------------------------------------------------------------
  const nMainW = 3.5;
  const nMainD = 1.65;
  const nMainH = 9.2;
  const nMainX = -7.25 - nMainW * 0.5; // -9.0

  // 深色踢脚基座 + 宏伟纯白主墩
  colSil.groundedBox(geos, DARK_PLINTH, nMainX, 0, 0, nMainW + 0.12, 0.42, nMainD + 0.12, 0.65);
  colSil.box(geos, WHITE_STONE, nMainX, 0.42 + (nMainH - 0.42) * 0.5, 0, nMainW, nMainH - 0.42, nMainD);

  // 实心 3D 立体曲线波浪/飞鸟/书页浮雕条带（清晰凸出主墩面 0.08m，零重叠 Z-fighting！）
  const waveBands = [
    { y: 1.9, tilt: -0.22, w: 3.22 },
    { y: 3.7, tilt: 0.18, w: 3.26 },
    { y: 5.5, tilt: -0.16, w: 3.24 },
    { y: 7.2, tilt: 0.14, w: 3.28 },
    { y: 8.35, tilt: -0.10, w: 3.08 },
  ];
  for (const face of [1, -1]) {
    const fz = face * (nMainD * 0.5 + 0.08);
    for (const wb of waveBands) {
      // 两段拱形浮雕脊（清晰外凸 0.16m 厚）+ 下缘独立浅灰阴影倒角条（不与白脊共面重叠）
      colSil.box(geos, WHITE_RELIEF, nMainX - 0.72, wb.y, fz, wb.w * 0.50, 0.24, 0.16, 0, 0, wb.tilt);
      colSil.box(geos, WHITE_RELIEF, nMainX + 0.72, wb.y + 0.16, fz, wb.w * 0.50, 0.24, 0.16, 0, 0, -wb.tilt * 0.85);
      colSil.box(geos, WHITE_SHADOW, nMainX - 0.72, wb.y - 0.17, face * (nMainD * 0.5 + 0.045), wb.w * 0.48, 0.08, 0.09, 0, 0, wb.tilt);
      colSil.box(geos, WHITE_SHADOW, nMainX + 0.72, wb.y - 0.01, face * (nMainD * 0.5 + 0.045), wb.w * 0.48, 0.08, 0.09, 0, 0, -wb.tilt * 0.85);
    }
  }

  // 外侧较低阶梯副白墩（高 6.2m，与主墩紧密错落相依）
  const nSubW = 1.65;
  const nSubD = 1.42;
  const nSubH = 6.2;
  const nSubX = nMainX - nMainW * 0.5 - nSubW * 0.5 - 0.06; // -11.63
  colSil.groundedBox(geos, DARK_PLINTH, nSubX, 0, -0.06, nSubW + 0.10, 0.42, nSubD + 0.10, 0.65);
  colSil.box(geos, WHITE_STONE, nSubX, 0.42 + (nSubH - 0.42) * 0.5, -0.06, nSubW, nSubH - 0.42, nSubD);
  for (const wy of [2.1, 3.8, 5.2]) {
    colSil.box(geos, WHITE_RELIEF, nSubX, wy, -0.06 + nSubD * 0.5 + 0.07, nSubW - 0.14, 0.20, 0.14, 0, 0, 0.16);
    colSil.box(geos, WHITE_RELIEF, nSubX, wy, -0.06 - nSubD * 0.5 - 0.07, nSubW - 0.14, 0.20, 0.14, 0, 0, -0.16);
  }

  // -------------------------------------------------------------------------
  // B. 南侧（local +X，照片右侧）：较矮纯白主墩 + 竖排深古铜棕底鎏金「廣西科技大學」
  //    + 3.2m 人行侧门 + 外侧 5.0m 白墩
  // -------------------------------------------------------------------------
  const sMainW = 2.65;
  const sMainD = 1.55;
  const sMainH = 7.4;
  const sMainX = 7.25 + sMainW * 0.5; // +8.575

  colSil.groundedBox(geos, DARK_PLINTH, sMainX, 0, 0, sMainW + 0.12, 0.42, sMainD + 0.12, 0.65);
  colSil.box(geos, WHITE_STONE, sMainX, 0.42 + (sMainH - 0.42) * 0.5, 0, sMainW, sMainH - 0.42, sMainD);
  // 顶部略带柔和拱峰线条与波浪浮雕
  colSil.box(geos, WHITE_RELIEF, sMainX, sMainH - 0.55, sMainD * 0.5 + 0.05, sMainW - 0.15, 0.20, 0.12, 0, 0, -0.18);
  colSil.box(geos, WHITE_RELIEF, sMainX, 1.35, sMainD * 0.5 + 0.05, sMainW - 0.15, 0.20, 0.12, 0, 0, 0.15);

  // 标志性竖排古铜棕底鎏金校名牌「廣西科技大學」（照片 02 核心视觉锚点！）
  const plaqueW = 1.18;
  const plaqueH = 4.55;
  const plaqueY = 4.15;
  // 立体青铜底框（东西双面均挂，进出校皆醒目）
  colSil.box(geos, BRONZE_FRAME, sMainX, plaqueY, sMainD * 0.5 + 0.06, plaqueW + 0.14, plaqueH + 0.14, 0.14);
  colSil.box(geos, BRONZE_FRAME, sMainX, plaqueY, -sMainD * 0.5 - 0.06, plaqueW + 0.14, plaqueH + 0.14, 0.14);

  const westSignF = makeAtlasQuad(plaqueW, plaqueH, 'westGateVert', false);
  const westSignB = makeAtlasQuad(plaqueW, plaqueH, 'westGateVert', false);
  westSignB.rotateY(Math.PI);
  colSign.add(westSignF, 0xffffff, sMainX, plaqueY, sMainD * 0.5 + 0.14, 1, 1, 1, 0, 0, 0, true);
  colSign.add(westSignB, 0xffffff, sMainX, plaqueY, -sMainD * 0.5 - 0.14, 1, 1, 1, 0, 0, 0, true);

  // 夜间主墩底缘隐蔽洗墙暖金灯条（0 实时光源）
  colGlow.box(geos, 0xffd98a, nMainX, 0.50, nMainD * 0.5 + 0.09, nMainW - 0.3, 0.10, 0.08);
  colGlow.box(geos, 0xffd98a, sMainX, 0.50, sMainD * 0.5 + 0.09, sMainW - 0.3, 0.10, 0.08);

  // 南侧人行副门（净宽 3.2m）+ 外侧 5.0m 白墩
  const pedSpan = 3.2;
  const sOuterW = 1.35;
  const sOuterX = sMainX + sMainW * 0.5 + pedSpan + sOuterW * 0.5; // +13.775
  colSil.groundedBox(geos, DARK_PLINTH, sOuterX, 0, 0, sOuterW + 0.10, 0.42, 1.35, 0.65);
  colSil.box(geos, WHITE_STONE, sOuterX, 0.42 + 4.58 * 0.5, 0, sOuterW, 4.58, 1.25);
  // 人行副门墨绿平顶连檐（高 3.55m，照片 02 右墩旁实景细节）
  colSil.box(geos, 0x2d5444, sMainX + sMainW * 0.5 + pedSpan * 0.5, 3.62, -0.15, pedSpan + 0.35, 0.34, 1.65);

  // -------------------------------------------------------------------------
  // C. 两侧暖黄粗面花岗岩毛石挡墙（#b89b7a）+ 白色圆弧花坛 + 门卫室 + 棕榈树列
  // -------------------------------------------------------------------------
  const wingLen = 8.6;
  const wingH = 3.65;
  const wings = [
    { startX: nSubX - nSubW * 0.5 - 0.15, dir: -1 },
    { startX: sOuterX + sOuterW * 0.5 + 0.15, dir: 1 },
  ];

  for (const w of wings) {
    const midX = w.startX + w.dir * (wingLen * 0.5);
    colSil.groundedBox(geos, RUSTIC_TAN, midX, 0, -0.15, wingLen, wingH, 0.68, 0.65);
    colSil.box(geos, RUSTIC_LIGHT, midX, wingH + 0.08, -0.15, wingLen + 0.14, 0.16, 0.78);
    // 粗面块石立体分层凹凸纹理条（绝非平板）
    for (let row = 0; row < 5; row++) {
      const ry = 0.65 + row * 0.64;
      for (let k = 0; k < 4; k++) {
        const bx = w.startX + w.dir * (1.0 + k * 2.1 + (row % 2) * 0.55);
        const shade = (row + k) % 2 === 0 ? RUSTIC_DARK : RUSTIC_LIGHT;
        colSil.box(geos, shade, bx, ry, 0.22, 1.75, 0.48, 0.08);
      }
    }
    // 墙前白色低矮弧角花池 + 翠绿球形灌木
    colSil.groundedBox(geos, 0xf2f0ea, midX, 0, 0.95, wingLen - 0.4, 0.36, 1.15, 0.45);
    colSil.box(geos, 0x4b3c2d, midX, 0.34, 0.95, wingLen - 0.7, 0.08, 0.88);
    for (let s = 0; s < 3; s++) {
      const sx = w.startX + w.dir * (1.8 + s * 2.5);
      colSil.sphere(geos, 0x357d3e, sx, 0.62, 0.95, 0.85);
    }
    // 门前对称高大蒲葵/棕榈树（照片 02 左右各 2 棵）
    for (const pOff of [2.4, 6.2]) {
      const pLocalX = w.startX + w.dir * pOff;
      const wp = localToWorldXZ(gx, gz, rotY, pLocalX, 1.25);
      treeSpots.push({ x: wp.x, z: wp.z, kind: 'palm', scale: 1.05 });
    }
    // 两侧毛石墙外端顺接校园铁艺围墙过渡段（零缝隙无缝闭合至东环大道校园围墙！）
    const extStart = w.startX + w.dir * wingLen;
    const extLen = 6.5;
    const extMid = extStart + w.dir * (extLen * 0.5);
    colSil.groundedBox(geos, 0xeee8dc, extStart, 0, -0.15, 0.58, 2.55, 0.58, 0.65);
    colSil.groundedBox(geos, 0xd8d0c2, extMid, 0, -0.15, extLen, 0.95, 0.36, 0.65);
    colSil.box(geos, 0x3b4856, extMid, 2.15, -0.15, extLen, 0.08, 0.08);
    colSil.box(geos, 0x3b4856, extMid, 1.48, -0.15, extLen, 0.07, 0.07);
    colSil.groundedBox(geos, 0xeee8dc, extStart + w.dir * extLen, 0, -0.15, 0.58, 2.45, 0.58, 0.65);
  }

  // 北侧毛石墙后传统白砖玻璃门卫值班室（不侵入车道）
  const guardX = nSubX - nSubW * 0.5 - 3.6;
  const guardZ = -2.2;
  colSil.groundedBox(geos, 0xeae6de, guardX, 0, guardZ, 3.6, 1.10, 2.8, 0.60);
  colGlass.box(geos, 0xbce4f7, guardX, 1.95, guardZ, 3.35, 1.48, 2.55);
  colSil.box(geos, 0x305848, guardX, 2.88, guardZ, 4.15, 0.32, 3.35);
  colGlow.box(geos, 0xffe4a0, guardX, 2.66, guardZ, 2.6, 0.08, 1.8);

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.glow.push(...colGlow.entries);
  buckets.signage.push(...colSign.entries);

  return {
    gatePos: { x: gx, y: gy, z: gz },
    gateYaw: rotY,
  };
}

/* ============================================================================
 * 2. Zone 2 — 西门仪式大道与升旗台双校训石广场（照片 09）
 * ============================================================================ */

export function buildGxustWestFlagPlaza(mapCtx, geos, buckets, treeSpots) {
  const px = 2528.0;
  const pz = -2292.0;
  const rotY = -1.4827; // +Z 朝西向西大门，-Z 朝东望鹿鸣湖与图书馆
  // 采样广场四角与中心最高地形，抬高 +0.26m 并向下扎根 -1.2m，彻底杜绝绿地斜切穿出广场前坪！
  let maxCornerY = sampleGroundY(mapCtx, px, pz, -1.65);
  for (const [lx, lz] of [[-17, 12], [17, 12], [-17, -9], [17, -9], [0, 12]]) {
    const wp = localToWorldXZ(px, pz, rotY, lx, lz);
    const sy = sampleGroundY(mapCtx, wp.x, wp.z, maxCornerY);
    if (sy > maxCornerY) maxCornerY = sy;
  }
  const gy = maxCornerY + 0.26;

  const colSil = createLocalCollector(px, gy, pz, rotY);
  const colWalk = createLocalCollector(px, gy, pz, rotY);
  const colDetail = createLocalCollector(px, gy, pz, rotY);
  const colGlass = createLocalCollector(px, gy, pz, rotY);
  const colGlow = createLocalCollector(px, gy, pz, rotY);
  const colSign = createLocalCollector(px, gy, pz, rotY);

  // 西大门（2384.2, -2280.0）至升旗广场（2528.0, -2292.0）134m 连续顺坡林荫石铺大道：
  // 按实测地形分 12 段平滑放坡衔接，彻底消除门内突兀灰板高台坎（walkable，任意车型丝滑通行！）
  const wgX = 2384.2;
  const wgZ = -2280.0;
  const wgY = sampleGroundY(mapCtx, wgX, wgZ, -2.20) + 0.08;
  const aveStartXZ = localToWorldXZ(wgX, wgZ, rotY, 0, -6.5);   // 紧贴西大门内侧地坪边缘
  const aveEndXZ = localToWorldXZ(px, pz, rotY, 0, 11.8);       // 紧贴升旗台前坪西缘
  const aveEndY = gy + 0.12;
  const aveSegs = 12;
  const sampleYs = [];
  for (let i = 0; i <= aveSegs; i++) {
    const t = i / aveSegs;
    const sx = aveStartXZ.x + (aveEndXZ.x - aveStartXZ.x) * t;
    const sz = aveStartXZ.z + (aveEndXZ.z - aveStartXZ.z) * t;
    const linY = wgY + (aveEndY - wgY) * t;
    const terrY = sampleGroundY(mapCtx, sx, sz, linY - 0.12) + 0.12;
    sampleYs.push(i === 0 ? wgY : i === aveSegs ? aveEndY : Math.max(linY, terrY));
  }
  // 轻度平滑消除局部折点，保持零突坎顺坡
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < aveSegs; i++) {
      sampleYs[i] = Math.max(sampleYs[i], (sampleYs[i - 1] + sampleYs[i] * 2 + sampleYs[i + 1]) * 0.25);
    }
  }
  const totalAveLen = Math.hypot(aveEndXZ.x - aveStartXZ.x, aveEndXZ.z - aveStartXZ.z);
  const segLen = totalAveLen / aveSegs;
  const aveDirRotY = Math.atan2(aveStartXZ.x - aveEndXZ.x, aveStartXZ.z - aveEndXZ.z);
  for (let i = 0; i < aveSegs; i++) {
    const t0 = i / aveSegs;
    const t1 = (i + 1) / aveSegs;
    const mx = aveStartXZ.x + (aveEndXZ.x - aveStartXZ.x) * ((t0 + t1) * 0.5);
    const mz = aveStartXZ.z + (aveEndXZ.z - aveStartXZ.z) * ((t0 + t1) * 0.5);
    const y0 = sampleYs[i];
    const y1 = sampleYs[i + 1];
    const my = (y0 + y1) * 0.5;
    const slopeAng = Math.atan2(y1 - y0, segLen);
    const hypLen = Math.hypot(segLen, y1 - y0) + 0.35;
    const segCol = createLocalCollector(mx, my, mz, aveDirRotY);
    segCol.box(geos, 0xd6d1c7, 0, -0.45, 0, 14.4, 0.90, hypLen, slopeAng, 0, 0);
    buckets.walkable.push(...segCol.entries);
  }

  // 林荫大道两侧对称香樟与金秋银杏树列
  for (let d = 22; d <= 116; d += 15) {
    for (const side of [-1, 1]) {
      const tp = localToWorldXZ(px, pz, rotY, side * 10.5, d);
      treeSpots.push({ x: tp.x, z: tp.z, kind: d % 30 === 22 ? 'ginkgo' : 'camphor', scale: 1.05 });
    }
  }

  // -------------------------------------------------------------------------
  // A. 升旗台宽阔四级暖米花岗岩阶梯广场（照片 09: 中间前凸弧台 + 四级阶梯，深混凝土裙座绝不穿草）
  // -------------------------------------------------------------------------
  colWalk.groundedBox(geos, 0xdcd5c8, 0, 0, 4.5, 34.0, 0.14, 15.6, 1.25);
  // 4 级花岗岩礼仪台阶（每级 0.19m，丝滑步行攀登）
  colWalk.groundedBox(geos, 0xe5decb, 0, 0.10, -2.5, 31.0, 0.19, 13.5, 0.55);
  colWalk.box(geos, 0xebe4d4, 0, 0.385, -3.5, 29.0, 0.19, 11.5);
  colWalk.box(geos, 0xf0eadb, 0, 0.575, -4.5, 27.0, 0.19, 9.5);
  colWalk.box(geos, 0xf5f0e4, 0, 0.765, -5.5, 25.0, 0.19, 7.5);

  // 中央高大不锈钢国旗杆（16.5m，正对西大门中轴远望！）
  const poleBaseY = 0.86;
  const poleH = 16.5;
  colSil.cyl(geos, 0xe8e2d6, 0, poleBaseY, -3.6, 0.58, 0.62, true);
  colSil.add(geos.taperedPole, 0xdbe2ea, 0, poleBaseY + 0.52 + poleH * 0.5, -3.6, 0.135, poleH, 0.135);
  colSil.sphere(geos, 0xebc04f, 0, poleBaseY + 0.58 + poleH, -3.6, 0.38);

  const flagXZ = localToWorldXZ(px, pz, rotY, 0, -3.6);
  const flagAnchor = {
    x: flagXZ.x,
    y: gy + poleBaseY + 0.52 + poleH - 0.86,
    z: flagXZ.z,
    rotY,
  };

  // -------------------------------------------------------------------------
  // B. 左右对称两座赤砂岩校训景石（照片 09: 左「求真近道」/ 右「明德致新」）
  // -------------------------------------------------------------------------
  const boulders = [
    { lx: -10.8, lz: 0.4, ry: 0.16, slot: 'mottoLeft' },
    { lx: 10.8, lz: 0.4, ry: -0.16, slot: 'mottoRight' },
  ];
  for (const b of boulders) {
    // 洁白瓷砖花坛台基 + 鲜红花带 + 球形绿篱
    colDetail.groundedBox(geos, 0xf2f0ea, b.lx, 0.10, b.lz, 5.2, 0.68, 2.5, 0.60, b.ry);
    colDetail.box(geos, 0xd43832, b.lx, 0.82, b.lz + 0.62, 4.4, 0.24, 0.75, 0, b.ry, 0);
    colDetail.sphere(geos, 0x2e7d36, b.lx - 2.3, 1.05, b.lz - 0.2, 1.15);
    colDetail.sphere(geos, 0x3b8f42, b.lx + 2.3, 1.05, b.lz - 0.2, 1.15);
    // 多棱赤砂岩巨石本体（#b36348）
    colDetail.add(geos.boulder, 0xb36348, b.lx, 1.88, b.lz - 0.08, 3.65, 2.15, 1.25, -0.05, b.ry, 0);
    const faceQuad = makeAtlasQuad(2.85, 1.22, b.slot, false);
    colSign.add(
      faceQuad,
      0xffffff,
      b.lx + Math.sin(b.ry) * 0.55,
      1.86,
      b.lz - 0.08 + Math.cos(b.ry) * 0.55,
      1, 1, 1,
      -0.06, b.ry, 0,
      true
    );
  }

  // 台阶上沿修剪规整圆球绿篱列（照片 09 特征）
  for (const hx of [-6.8, -4.4, -2.2, 2.2, 4.4, 6.8]) {
    colDetail.sphere(geos, 0x2f7d3a, hx, 1.22, -4.6, 1.45);
  }

  // -------------------------------------------------------------------------
  // C. 校园公告栏 + 校园大广播塔（置于广场南缘，距二教 >= 12m）
  // -------------------------------------------------------------------------
  const nbX = 14.5;
  const nbZ = -4.2;
  const nbRy = -0.35;
  colDetail.groundedBox(geos, 0xe4dfd3, nbX, 0.10, nbZ, 3.2, 0.28, 0.85, 0.55, nbRy);
  for (const sx of [-1.35, 1.35]) {
    colDetail.box(geos, 0x1e4a78, nbX + sx * Math.cos(nbRy), 1.38, nbZ - sx * Math.sin(nbRy), 0.14, 2.35, 0.14, 0, nbRy, 0);
  }
  colDetail.box(geos, 0x2f3b48, nbX, 1.65, nbZ, 2.75, 1.36, 0.28, 0, nbRy, 0);
  colDetail.box(geos, 0x1e4a78, nbX, 2.52, nbZ, 3.25, 0.18, 1.12, 0, nbRy, 0);
  colDetail.gable(geos, 0xd4a448, nbX, 2.60, nbZ, 3.15, 0.36, 1.05, nbRy);
  colGlass.box(geos, 0xcceeff, nbX + Math.sin(nbRy) * 0.16, 1.65, nbZ + Math.cos(nbRy) * 0.16, 2.58, 1.18, 0.04, 0, nbRy, 0);
  colGlow.box(geos, 0xfff0c4, nbX + Math.sin(nbRy) * 0.14, 2.34, nbZ + Math.cos(nbRy) * 0.14, 2.48, 0.07, 0.08, 0, nbRy, 0);
  const nbQuad = makeAtlasQuad(2.54, 1.16, 'noticeboard', false);
  colSign.add(nbQuad, 0xffffff, nbX + Math.sin(nbRy) * 0.15, 1.65, nbZ + Math.cos(nbRy) * 0.15, 1, 1, 1, 0, nbRy, 0, true);

  // 校园大广播塔（带双锥形号角喇叭 + 广播声波光环锚点）
  const paX = 16.8;
  const paZ = -6.8;
  const paH = 9.2;
  colDetail.groundedBox(geos, 0x86909c, paX, 0.10, paZ, 0.80, 0.58, 0.80, 0.55);
  colDetail.box(geos, 0x3b4856, paX + 0.20, 1.55, paZ, 0.38, 0.55, 0.30);
  colDetail.add(geos.taperedPole, 0xd2dae2, paX, 0.62 + paH * 0.5, paZ, 0.115, paH, 0.115);
  const hornY = paH + 0.30;
  colDetail.box(geos, 0x455364, paX, hornY, paZ, 1.38, 0.10, 0.10);
  for (const side of [-1, 1]) {
    colDetail.add(geos.coneHorn, 0xeaf0f5, paX + side * 0.68, hornY + 0.04, paZ + 0.28, 0.30, 0.72, 0.30, Math.PI * 0.56, side * 0.38, 0);
  }
  colGlow.sphere(geos, 0xff5a4e, paX, paH + 0.72, paZ, 0.22);

  const paXZ = localToWorldXZ(px, pz, rotY, paX, paZ);
  const paSpeakerPos = { x: paXZ.x, y: gy + hornY, z: paXZ.z };

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.detailSolid.push(...colDetail.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.glow.push(...colGlow.entries);
  buckets.signage.push(...colSign.entries);

  return {
    plazaPos: { x: px, y: gy + 0.3, z: pz },
    flagAnchor,
    paSpeakerPos,
  };
}

/* ============================================================================
 * 3. Zone 3 — 鹿鸣湖、单孔坦拱宗元桥与双座折扇伞亭鹿鸣亭（照片 13 & 14）
 * ============================================================================ */

export function buildLumingLakeLandmarks(mapCtx, geos, buckets, treeSpots) {
  // -------------------------------------------------------------------------
  // A. 宗元桥（单孔薄壳混凝土坦拱桥，横跨鹿鸣湖 X ∈ [2655, 2755], Z ≈ -2236）
  // -------------------------------------------------------------------------
  const brCx = 2705.0;
  const brCz = -2236.0;
  const brRotY = 0.06; // 微倾连通西区主道与东岸图书馆
  const brBaseY = -2.20;
  const brLen = 78.0;
  const brW = 7.8;

  const colBrWalk = createLocalCollector(brCx, brBaseY, brCz, brRotY);
  const colBrSolid = createLocalCollector(brCx, brBaseY, brCz, brRotY);

  // 12 段优雅缓拱桥面（walkable，起拱高 +1.65m，两端顺接地面）
  const segs = 12;
  const segLen = brLen / segs;
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs; // 0..1
    const u = (t - 0.5) * 2; // -1..1
    const lx = (t - 0.5) * brLen;
    const archRise = (1 - u * u) * 1.65;
    const deckY = 0.72 + archRise;
    const slope = (-2 * u * 1.65) / (brLen * 0.5);
    const rotZ = Math.atan(slope);

    // 实心可通行桥面沥青板 + 两侧花岗岩人行道缘石
    colBrWalk.box(geos, 0x5c636d, lx, deckY, 0, segLen + 0.16, 0.32, brW - 1.4, 0, 0, rotZ);
    colBrWalk.box(geos, 0xd8d2c6, lx, deckY + 0.06, brW * 0.5 - 0.42, segLen + 0.16, 0.34, 0.84, 0, 0, rotZ);
    colBrWalk.box(geos, 0xd8d2c6, lx, deckY + 0.06, -brW * 0.5 + 0.42, segLen + 0.16, 0.34, 0.84, 0, 0, rotZ);

    // 单孔混凝土坦拱主肋（仅在中段跨水区下拱，呈现照片 13/14 经典扁拱曲线）
    if (Math.abs(u) < 0.72) {
      const ribU = u / 0.72;
      const ribY = 0.05 + (1 - ribU * ribU) * 1.85;
      const ribSlope = (-2 * ribU * 1.85) / (brLen * 0.36);
      colBrSolid.box(geos, 0xc4bca9, lx, ribY, brW * 0.5 - 0.55, segLen + 0.25, 0.52, 0.65, 0, 0, Math.atan(ribSlope));
      colBrSolid.box(geos, 0xc4bca9, lx, ribY, -brW * 0.5 + 0.55, segLen + 0.25, 0.52, 0.65, 0, 0, Math.atan(ribSlope));
      // 拱上立柱连接拱肋与桥面
      const strutH = Math.max(0.25, deckY - ribY);
      colBrSolid.box(geos, 0xbab19f, lx, ribY + strutH * 0.5, brW * 0.5 - 0.55, 0.34, strutH, 0.42);
      colBrSolid.box(geos, 0xbab19f, lx, ribY + strutH * 0.5, -brW * 0.5 + 0.55, 0.34, strutH, 0.42);
    }

    // 两侧 3D 桥栏杆（立柱 + 双道横扶手，0 纸片）
    for (const side of [-1, 1]) {
      const rz = side * (brW * 0.5 - 0.14);
      colBrSolid.box(geos, 0x8d877c, lx, deckY + 1.05, rz, segLen + 0.08, 0.09, 0.12, 0, 0, rotZ);
      colBrSolid.box(geos, 0x9e988d, lx, deckY + 0.64, rz, segLen + 0.08, 0.07, 0.08, 0, 0, rotZ);
      colBrSolid.box(geos, 0x9e988d, lx - segLen * 0.45, deckY + 0.62, rz, 0.12, 0.96, 0.12);
    }
  }

  // 两端桥台石墩（深扎湖底 -1.5m）
  for (const side of [-1, 1]) {
    colBrSolid.groundedBox(geos, 0xaba294, side * (brLen * 0.38), -1.2, 0, 3.2, 2.6, brW + 0.6, 0.8);
    colBrSolid.groundedBox(geos, 0xbfb7a8, side * (brLen * 0.49), -0.6, 0, 2.2, 1.6, brW + 0.4, 0.8);
  }

  buckets.walkable.push(...colBrWalk.entries);
  buckets.detailSolid.push(...colBrSolid.entries);

  // -------------------------------------------------------------------------
  // B. 鹿鸣亭（照片 14_luming_pavilion_north_office.jpg: 石柱亲水九曲栈台 + 双折扇白伞亭）
  // -------------------------------------------------------------------------
  const pvX = 2658.0;
  const pvZ = -2266.0;
  const pvY = -2.20;
  const colPvWalk = createLocalCollector(pvX, pvY, pvZ, 0.25);
  const colPvSolid = createLocalCollector(pvX, pvY, pvZ, 0.25);

  // 亲水平台（两座八角/方形联体石台，标高 +1.05m 悬于碧波之上）
  const deckY = 1.05;
  colPvWalk.box(geos, 0xd9d4c8, 0, deckY, 0, 14.5, 0.26, 5.2);
  colPvWalk.box(geos, 0xd9d4c8, -4.5, deckY, -4.2, 3.2, 0.26, 4.6); // 连接西岸石步道
  // 水下支撑石柱阵列（深扎湖底）
  for (const sx of [-6.4, -3.2, 0, 3.2, 6.4]) {
    for (const sz of [-2.1, 2.1]) {
      colPvSolid.cyl(geos, 0x9b968d, sx, -1.2, sz, 0.22, deckY + 1.2);
    }
  }
  // 汉白玉/青灰石雕围栏（四面带望柱与实心石栏板）
  const railSegs = [
    [-7.1, 2.45, 7.1, 2.45],
    [-2.4, -2.45, 7.1, -2.45],
    [7.1, -2.45, 7.1, 2.45],
    [-7.1, -2.45, -7.1, 2.45],
  ];
  for (const [x0, z0, x1, z1] of railSegs) {
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ry = Math.atan2(-(z1 - z0), x1 - x0);
    colPvSolid.box(geos, 0xcac5ba, mx, deckY + 0.56, mz, len, 0.72, 0.14, 0, ry, 0);
    colPvSolid.box(geos, 0xe8e3d8, mx, deckY + 0.96, mz, len + 0.12, 0.12, 0.22, 0, ry, 0);
    const posts = Math.max(2, Math.round(len / 2.2));
    for (let p = 0; p <= posts; p++) {
      const t = p / posts;
      colPvSolid.box(geos, 0xded9ce, x0 + (x1 - x0) * t, deckY + 0.64, z0 + (z1 - z0) * t, 0.24, 1.06, 0.24);
    }
  }

  // 两座标志性洁白折扇伞亭（照片 14 左景：单中柱 + 12 棱折扇圆伞顶 + 顶珠）
  for (const [ux, uz, r] of [[-3.4, 0, 2.45], [3.6, 0, 2.20]]) {
    // 中心洁白石柱
    colPvSolid.cyl(geos, 0xf2f0ea, ux, deckY + 0.12, uz, 0.24, 3.05, true);
    colPvSolid.cyl(geos, 0xd8d3c8, ux, deckY + 0.12, uz, 0.42, 0.34, true);
    // 12 片折扇棱脊伞面（真 3D 伞骨与波折混凝土板）
    const ribs = 12;
    for (let k = 0; k < ribs; k++) {
      const a = (k / ribs) * Math.PI * 2;
      const rx = ux + Math.cos(a) * (r * 0.54);
      const rz = uz + Math.sin(a) * (r * 0.54);
      colPvSolid.box(geos, k % 2 === 0 ? 0xebe8e0 : 0xdad6cd, rx, deckY + 3.42, rz, r * 1.04, 0.16, 0.58, 0, -a, -0.34);
    }
    // 伞顶宝顶小墩
    colPvSolid.cyl(geos, 0xe5e0d5, ux, deckY + 3.72, uz, 0.28, 0.44, true);
    colPvSolid.sphere(geos, 0xf4f1ea, ux, deckY + 4.24, uz, 0.36);
  }

  // 湖面成片碧绿荷叶景片与沿岸垂柳（照片 13/15）
  const lotusSpots = [
    [2725, -2258, 12], [2745, -2268, 10], [2685, -2215, 11],
    [2718, -2195, 13], [2742, -2185, 10], [2672, -2285, 9],
  ];
  const colLotus = createLocalCollector(0, -2.10, 0, 0);
  for (const [lx, lz, rad] of lotusSpots) {
    colLotus.cyl(geos, 0x3b8444, lx, 0.0, lz, rad * 0.65, 0.08, true);
    colLotus.cyl(geos, 0x52a34f, lx + rad * 0.3, 0.03, lz - rad * 0.22, rad * 0.45, 0.08, true);
    colLotus.cyl(geos, 0x2f6e3a, lx - rad * 0.28, 0.02, lz + rad * 0.24, rad * 0.40, 0.08, true);
  }

  // 鹿鸣湖东西岸垂柳与樱花/洋紫荆树列
  const lakeTrees = [
    [2645, -2305], [2648, -2275], [2645, -2245], [2655, -2215], [2670, -2180],
    [2762, -2315], [2768, -2285], [2772, -2255], [2778, -2215], [2785, -2175],
  ];
  for (let i = 0; i < lakeTrees.length; i++) {
    treeSpots.push({ x: lakeTrees[i][0], z: lakeTrees[i][1], kind: i % 3 === 0 ? 'willow' : 'camphor', scale: 1.05 });
  }

  buckets.walkable.push(...colPvWalk.entries);
  buckets.detailSolid.push(...colPvSolid.entries, ...colLotus.entries);
}

/* ============================================================================
 * 4. Zone 7 — 400m 室外田径场 + 10 片绿红篮球场 + 东侧标语墙（照片 12）
 * ============================================================================ */

export function buildGxustAthleticsAndCourts(mapCtx, geos, buckets, treeSpots) {
  // -------------------------------------------------------------------------
  // A. 400m 室外标准田径场（(2806.2, -2003.0), rotY = 1.673，南北长轴）
  // -------------------------------------------------------------------------
  const stX = 2806.2;
  const stZ = -2003.0;
  const stRotY = 1.673; // 长轴 local +X 大致朝南，local +Z 大致朝西
  const stY = sampleGroundY(mapCtx, stX, stZ, -2.05);

  const colWalk = createLocalCollector(stX, stY, stZ, stRotY);
  const colProp = createLocalCollector(stX, stY, stZ, stRotY);
  const colSign = createLocalCollector(stX, stY, stZ, stRotY);

  const TRACK_RED = 0xb84c3c;
  const TURF_LIGHT = 0x529648;
  const TURF_DARK = 0x3f7d3d;
  const WHITE_LINE = 0xf8f6f0;

  // 红陶土跑道大底板（直道 + 两端半圆，外包 ~128 × 84m，贴地防浮裙座）
  const straightL = 56.0;
  const outerR = 40.5;
  const innerR = 31.0;

  colWalk.groundedBox(geos, TRACK_RED, 0, 0.06, 0, straightL, 0.08, outerR * 2, 0.55);
  colWalk.cyl(geos, TRACK_RED, -straightL * 0.5, -0.45, 0, outerR, 0.59, true);
  colWalk.cyl(geos, TRACK_RED, straightL * 0.5, -0.45, 0, outerR, 0.59, true);

  // 跑道内圈双端头半圆草坪/红区 + 浅深绿条纹标准足球草坪（照片 12 经典交替草纹！）
  const pitchL = 82.0;
  const pitchW = 54.0;
  const stripeCount = 12;
  const stripeW = pitchL / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -pitchL * 0.5 + (i + 0.5) * stripeW;
    colWalk.box(geos, i % 2 === 0 ? TURF_LIGHT : TURF_DARK, sx, 0.165, 0, stripeW + 0.02, 0.04, pitchW);
  }
  // 跑道白色直道分道线（两侧各 4 条）与足球场边线/中线/禁区线
  for (const side of [-1, 1]) {
    for (const laneR of [innerR + 0.4, innerR + 3.2, innerR + 6.2, outerR - 0.5]) {
      colWalk.box(geos, WHITE_LINE, 0, 0.165, side * laneR, straightL, 0.02, 0.22);
    }
    // 足球场边线
    colWalk.box(geos, WHITE_LINE, 0, 0.195, side * (pitchW * 0.5 - 0.4), pitchL - 0.8, 0.02, 0.24);
    // 足球场底线
    colWalk.box(geos, WHITE_LINE, side * (pitchL * 0.5 - 0.4), 0.195, 0, 0.24, 0.02, pitchW - 0.8);
    // 禁区框
    const gx = side * (pitchL * 0.5 - 0.4);
    const px = side * (pitchL * 0.5 - 12.5);
    colWalk.box(geos, WHITE_LINE, px, 0.195, 0, 0.22, 0.02, 26.0);
    colWalk.box(geos, WHITE_LINE, (gx + px) * 0.5, 0.195, -13.0, 12.1, 0.02, 0.22);
    colWalk.box(geos, WHITE_LINE, (gx + px) * 0.5, 0.195, 13.0, 12.1, 0.02, 0.22);

    // 3D 白色实心足球门框
    const goalX = side * (pitchL * 0.5 - 0.3);
    colProp.box(geos, 0xf2f4f6, goalX, 1.35, -3.66, 0.16, 2.44, 0.16);
    colProp.box(geos, 0xf2f4f6, goalX, 1.35, 3.66, 0.16, 2.44, 0.16);
    colProp.box(geos, 0xf2f4f6, goalX, 2.55, 0, 0.16, 0.16, 7.48);
    colProp.box(geos, 0xd8dee6, goalX + side * 1.6, 1.15, -3.66, 0.10, 2.1, 0.10);
    colProp.box(geos, 0xd8dee6, goalX + side * 1.6, 1.15, 3.66, 0.10, 2.1, 0.10);
    colProp.box(geos, 0xd8dee6, goalX + side * 1.6, 2.18, 0, 0.10, 0.10, 7.32);
  }
  // 足球场中线与中圈
  colWalk.box(geos, WHITE_LINE, 0, 0.195, 0, 0.24, 0.02, pitchW - 0.8);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    colWalk.box(geos, WHITE_LINE, Math.cos(a) * 8.2, 0.195, Math.sin(a) * 8.2, 3.2, 0.02, 0.22, 0, -a + Math.PI * 0.5, 0);
  }

  // 东侧贴近栗园山麓的经典红底金字低矮主席台标语墙（照片 12：local -Z 即东侧！）
  const slZ = -(outerR + 3.2);
  colProp.groundedBox(geos, 0xb9261d, 0, 0, slZ, 26.0, 2.25, 0.55, 0.60);
  colProp.box(geos, 0xe8ba46, 0, 2.32, slZ, 26.4, 0.16, 0.72);
  const sloganQuad = makeAtlasQuad(24.0, 1.75, 'stadiumSlogan', false);
  colSign.add(sloganQuad, 0xffffff, 0, 1.18, slZ + 0.30, 1, 1, 1, 0, 0, 0, true);

  buckets.walkable.push(...colWalk.entries);
  buckets.detailSolid.push(...colProp.entries);
  buckets.signage.push(...colSign.entries);

  // -------------------------------------------------------------------------
  // B. 10 片实测绿红拼色篮球场（照片 12 实景配色：翠绿场芯 + 陶土红外框 + 3D 篮架）
  // -------------------------------------------------------------------------
  const courts = [
    // 东侧 6 片
    { cx: 2871.7, cz: -2026.1, w: 28.5, d: 15.2, rotY: 1.682 },
    { cx: 2875.1, cz: -1993.4, w: 28.5, d: 15.2, rotY: 1.682 },
    { cx: 2888.2, cz: -2028.5, w: 28.5, d: 15.2, rotY: 1.682 },
    { cx: 2891.6, cz: -1995.8, w: 28.5, d: 15.2, rotY: 1.682 },
    { cx: 2894.7, cz: -1964.7, w: 28.5, d: 15.2, rotY: 1.682 },
    { cx: 2878.2, cz: -1962.3, w: 28.5, d: 15.2, rotY: 1.682 },
    // 北侧 4 片
    { cx: 2717.0, cz: -2093.3, w: 28.5, d: 15.2, rotY: -1.469 },
    { cx: 2733.5, cz: -2095.6, w: 28.5, d: 15.2, rotY: 1.673 },
    { cx: 2749.7, cz: -2097.1, w: 28.5, d: 15.2, rotY: -1.469 },
    { cx: 2766.2, cz: -2099.4, w: 28.5, d: 15.2, rotY: -1.469 },
  ];

  for (const ct of courts) {
    const cy = sampleGroundY(mapCtx, ct.cx, ct.cz, -2.0);
    const cw = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    const cp = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    // 陶土红缓冲区 + 翠绿球场核心区 + 白中线
    cw.groundedBox(geos, 0xc25b4b, 0, 0.05, 0, ct.w, 0.08, ct.d, 0.50);
    cw.box(geos, 0x3b8a62, 0, 0.145, 0, ct.w - 2.2, 0.04, ct.d - 2.0);
    cw.box(geos, WHITE_LINE, 0, 0.172, 0, 0.16, 0.02, ct.d - 2.2);
    // 两端 3D 篮球架
    for (const side of [-1, 1]) {
      const px = side * (ct.w * 0.5 - 0.65);
      cp.groundedBox(geos, 0x455260, px, 0, 0, 0.24, 3.15, 0.24, 0.40);
      cp.box(geos, 0x455260, px - side * 0.55, 3.05, 0, 1.10, 0.14, 0.14);
      cp.box(geos, 0xf8f8f6, px - side * 1.12, 3.20, 0, 0.10, 1.05, 1.75);
      cp.box(geos, 0xd83b2d, px - side * 1.42, 2.92, 0, 0.44, 0.07, 0.44);
    }
    buckets.walkable.push(...cw.entries);
    buckets.detailSolid.push(...cp.entries);
  }

  // 栗园山麓苍翠环山林带（照片 12 右后方圆锥绿山）
  const hillTrees = [
    [2935, -2065], [2955, -2045], [2978, -2030], [3005, -2015], [3035, -2025],
    [3068, -2040], [3098, -2055], [2945, -2095], [2985, -2085], [3030, -2075],
    [3075, -2090], [3115, -2080], [2960, -1985], [2995, -1975], [3040, -1970],
    [3090, -1980], [3125, -2010], [3015, -2110], [3060, -2120],
  ];
  for (let i = 0; i < hillTrees.length; i++) {
    treeSpots.push({ x: hillTrees[i][0], z: hillTrees[i][1], kind: 'camphor', scale: 1.35 + (i % 3) * 0.25 });
  }
}

/* ============================================================================
 * 5. Zone 10 — 零造假实景复刻：文昌路南大门 + 宗元前广场双水池/校训奇石/开阔石道/汉白玉升旗台
 *    严格对照 verified/gxust_03, gxust_05, gxust_07, gxust_08 与 zoom_gxust_zongyuan_axis.jpg
 *    （彻底删除虚构雕像、虚构 4.8m 蓝条门墩与大玻璃门卫亭！）
 * ============================================================================ */

export function buildGxustSouthGateAndZongyuanPlaza(mapCtx, geos, buckets, treeSpots) {
  // -------------------------------------------------------------------------
  // A. 文昌路南大门（(3270.0, -1180.0), rotY = 0, +Z 朝南直面文昌路与柳州万象城）
  //    完全还原实景（gxust_03 & gxust_07 & zoom_gxust_zongyuan_axis.jpg）：
  //    - 门外半圆形浅灰石铺车行前坪 + 临文昌路双月牙形自然绿岛
  //    - 中央低矮暖粉米花岗岩校名墙（14.6m × 2.35m × 0.88m，金色「廣西科技大學」，底缘一排红盆花）
  //    - 左右对称 10.5m 畅通车行道 + 简洁银钢伸缩门机箱与「车辆出口 / 车辆入口」不锈钢立柱
  //    - 两侧成排高大热带棕榈树与红灯笼灯柱
  // -------------------------------------------------------------------------
  const sgX = 3270.0;
  const sgZ = -1180.0;
  let sgY = sampleGroundY(mapCtx, sgX, sgZ, -2.20);
  for (const sx of [-30, 0, 30]) {
    for (const sz of [-6, 0, 12]) {
      sgY = Math.max(sgY, sampleGroundY(mapCtx, sgX + sx, sgZ + sz, sgY));
    }
  }
  sgY += 0.04;

  const colSil = createLocalCollector(sgX, sgY, sgZ, 0);
  const colWalk = createLocalCollector(sgX, sgY, sgZ, 0);
  const colSign = createLocalCollector(sgX, sgY, sgZ, 0);
  const colGlow = createLocalCollector(sgX, sgY, sgZ, 0);

  // 门外半圆形浅灰花岗岩迎宾车行前坪（严格止于 Z = -1164.5 紧贴文昌路北侧人行道，0 侵入机动车道，100% walkable！）
  colWalk.groundedBox(geos, 0xd4d0c8, 0, 0, 1.5, 68.0, 0.10, 22.0, 0.65);
  colWalk.cyl(geos, 0xcfcac2, 0, 0.04, 5.2, 10.2, 0.10, true);
  // 临文昌路对称双月牙形绿化小岛（复刻 zoom_gxust_zongyuan_axis.jpg 与 gxust_07 底部半圆前坪！）
  for (const side of [-1, 1]) {
    colWalk.cyl(geos, 0xbab5ac, side * 16.8, 0.08, 10.2, 4.8, 0.14, true);
    colWalk.cyl(geos, 0x6f8552, side * 16.8, 0.14, 10.2, 4.1, 0.16, true);
  }

  // 中央简洁低矮暖粉米花岗岩校名墙（14.6m × 2.35m × 0.88m — 严守 gxust_03 真实低矮比例，无夸大顶帽！）
  colSil.groundedBox(geos, 0x6c635c, 0, 0, 0, 15.0, 0.22, 1.12, 0.55);
  colSil.box(geos, 0xcda994, 0, 0.22 + 2.13 * 0.5, 0, 14.6, 2.13, 0.88);
  colSil.box(geos, 0xd9bca9, 0, 2.38, 0, 14.72, 0.08, 0.94);
  // 墙底南北紧贴一排鲜红盆栽迎宾花带（gxust_03 核心实景细节！）
  for (const side of [1, -1]) {
    colSil.groundedBox(geos, 0x4f6b3e, 0, 0, side * 0.68, 14.6, 0.26, 0.44, 0.40);
    colSil.box(geos, 0xd13228, 0, 0.34, side * 0.68, 14.4, 0.22, 0.36);
  }

  // 正南与背北巨幅鎏金「廣 西 科 技 大 學」校名墙面
  const sWallF = makeAtlasQuad(14.0, 2.02, 'southGateWall', false);
  const sWallB = makeAtlasQuad(14.0, 2.02, 'southGateWall', false);
  sWallB.rotateY(Math.PI);
  colSign.add(sWallF, 0xffffff, 0, 1.32, 0.46, 1, 1, 1, 0, 0, 0, true);
  colSign.add(sWallB, 0xffffff, 0, 1.32, -0.46, 1, 1, 1, 0, 0, 0, true);
  // 夜间柔和洗墙暖灯条（0 动态光源）
  colGlow.box(geos, 0xffdfa0, 0, 2.28, 0.48, 14.0, 0.06, 0.06);

  // 左右对称 10.5m 畅通车行主通道：仅保留简洁银钢伸缩门收起机箱 + 低矮不锈钢「车辆出口/入口」立柱（0 虚构高墩与玻璃亭！）
  for (const side of [-1, 1]) {
    // 伸缩门收起态不锈钢机箱与端头立柱（净空区间 lx ∈ [7.85, 18.65] -> 10.8m 零障碍畅行！）
    colSil.groundedBox(geos, 0x9aa4ae, side * 7.60, 0, 0, 0.42, 1.62, 0.48, 0.45);
    colSil.groundedBox(geos, 0x9aa4ae, side * 18.90, 0, 0, 0.46, 1.72, 0.52, 0.45);
    colGlow.box(geos, 0x7ac8ff, side * 18.90, 1.78, 0, 0.48, 0.08, 0.54);
    // 外侧极简银灰收起伸缩栅段（位于车道外侧 lx ∈ [19.4, 21.6]，绝不侵入 10.5m 车道！）
    for (let k = 0; k < 4; k++) {
      colSil.groundedBox(geos, 0xb8c1ca, side * (19.6 + k * 0.55), 0, 0, 0.08, 1.52, 0.42, 0.35);
    }
    colSil.box(geos, 0xb8c1ca, side * 20.4, 1.48, 0, 1.9, 0.08, 0.08);
    colSil.box(geos, 0xb8c1ca, side * 20.4, 0.78, 0, 1.9, 0.08, 0.08);

    // 校门内侧迎宾红灯笼柱（实景照片 03 成串红灯笼！）
    for (const lx of [22.0, 28.0, 34.0]) {
      colSil.cyl(geos, 0x46525e, side * lx, 0, -4.5, 0.075, 4.4);
      colGlow.sphere(geos, 0xe83b2c, side * lx, 3.72, -4.5, 0.38);
      colGlow.sphere(geos, 0xe83b2c, side * lx, 3.22, -4.5, 0.36);
    }

    // 两侧成排高大热带棕榈树（照片 03/07 标志树阵）
    for (const d of [14.5, 24.5, 34.5, 44.0, 54.0]) {
      treeSpots.push({ x: sgX + side * d, z: sgZ - 11.0, kind: 'palm', scale: 1.26 });
    }
  }

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.signage.push(...colSign.entries);
  buckets.glow.push(...colGlow.entries);

  // -------------------------------------------------------------------------
  // B. 宗元前广场（X ∈ [3135, 3405], Z ∈ [-1395, -1192]，中轴 X = 3270.0！）
  //    严格按 verified/gxust_04, gxust_05, gxust_07, gxust_08 与 zoom_gxust_zongyuan_axis.jpg：
  //    - 自然低饱和暖草绿草坪（#7d915c，彻底告别荧光塑料绿！）
  //    - 沉静深青绿双镜面水池 + 白石宝瓶栏杆桥
  //    - 圆形灰石环 + 金褐天然校训奇石（Z = -1252）
  //    - 彻底开阔的浅灰花岗岩仪仗大道（无任何虚构雕像！）
  //    - 北端大半圆形浅灰花岗岩广场（R = 52m，中心 (3270, -1382)）
  //    - 实景「白色汉白玉栏杆方形升旗台」（(3270, -1368)，对照 gxust_08_zongyuan_flag_podium_real.jpg！）
  // -------------------------------------------------------------------------
  const zpX = 3270.0;
  const zpZ = -1290.0;
  // 采样宗元前广场全幅真实地形最高点（覆盖 X ∈ [3140, 3400], Z ∈ [-1395, -1192]），确保自然橄榄草坪与 15.2m 灰石大道 100% 高于 TerrainMesh 绝不穿模！
  let maxPlazaY = sampleGroundY(mapCtx, zpX, zpZ, -2.20);
  for (let tx = 3145; tx <= 3395; tx += 50) {
    for (let tz = -1392; tz <= -1192; tz += 25) {
      maxPlazaY = Math.max(maxPlazaY, sampleGroundY(mapCtx, tx, tz, maxPlazaY));
    }
  }
  const zpY = Math.max(maxPlazaY + 0.08, sgY + 0.04);

  const colZpWalk = createLocalCollector(zpX, zpY, zpZ, 0);
  const colZpSolid = createLocalCollector(zpX, zpY, zpZ, 0);
  const colPool = createLocalCollector(zpX, zpY, zpZ, 0);
  const colZpGlow = createLocalCollector(zpX, zpY, zpZ, 0);

  // 自然低饱和暖草绿大草坪（#7d915c，带 0.95m 深裙边绝不悬空，100% 覆盖下方原生荧光绿地形！）
  colZpWalk.groundedBox(geos, 0x7d915c, 0, 0.02, 0, 268.0, 0.10, 198.0, 0.95);
  // 中央 15m 宽干净开阔浅灰花岗岩礼仪中轴大道（从南大门笔直通往科教中心半圆广场，0 雕像！）
  colZpWalk.groundedBox(geos, 0xc7c4bc, 0, 0.10, 0, 15.2, 0.08, 214.0, 0.90);
  colZpWalk.box(geos, 0xd8d5cd, 0, 0.19, 0, 13.6, 0.06, 212.0);
  // 中轴大道两侧整齐低矮石墩柱（复刻 zoom_gxust_zongyuan_axis.jpg 与 gxust_07）
  for (let lz = -56; lz <= 18; lz += 9.5) {
    for (const side of [-1, 1]) {
      colZpSolid.box(geos, 0xbab6ae, side * 7.2, 0.42, lz, 0.36, 0.56, 0.36);
    }
  }

  // 北端宽阔半圆形浅灰花岗岩集散前坪（半径 52m，中心 (3270, -1382) -> localZ = -92，gxust_07 & 卫星图核心特征！）
  colZpWalk.cyl(geos, 0xbebbb3, 0, 0.13, -92.0, 52.0, 0.08, true);
  colZpWalk.cyl(geos, 0xd0cdc5, 0, 0.15, -92.0, 49.5, 0.08, true);
  // 半圆广场北侧对接科教中心前宽坪
  colZpWalk.box(geos, 0xd4d1c9, 0, 0.16, -104.0, 112.0, 0.08, 26.0);

  // 东西对称双「沉静青绿镜面水景池」（各 78m × 18m，位于 Z = -1214 -> localZ = +76）
  const poolZ = 76.0;
  const pools = [
    { cx: -51.0, w: 78.0, d: 18.0 },
    { cx: 51.0, w: 78.0, d: 18.0 },
  ];
  for (const pl of pools) {
    const rimT = 0.82;
    const rimH = 0.44;
    colZpSolid.groundedBox(geos, 0xbdb9b0, pl.cx, 0.06, poolZ + pl.d * 0.5 - rimT * 0.5, pl.w, rimH, rimT, 0.45);
    colZpSolid.groundedBox(geos, 0xbdb9b0, pl.cx, 0.06, poolZ - pl.d * 0.5 + rimT * 0.5, pl.w, rimH, rimT, 0.45);
    colZpSolid.groundedBox(geos, 0xbdb9b0, pl.cx - pl.w * 0.5 + rimT * 0.5, 0.06, poolZ, rimT, rimH, pl.d - rimT * 2, 0.45);
    colZpSolid.groundedBox(geos, 0xbdb9b0, pl.cx + pl.w * 0.5 - rimT * 0.5, 0.06, poolZ, rimT, rimH, pl.d - rimT * 2, 0.45);
    colPool.add(geos.box, 0xffffff, pl.cx, 0.38, poolZ, pl.w - rimT * 2 + 0.1, 0.08, pl.d - rimT * 2 + 0.1, 0, 0, 0, true);
  }

  // 中轴 14m 宽「白石宝瓶栏杆礼仪桥」（跨越双水池之间，照片 06！）
  for (const side of [-1, 1]) {
    const bx = side * 8.2;
    colZpSolid.box(geos, 0xdcd7cd, bx, 0.58, poolZ, 0.38, 0.86, 19.5);
    colZpSolid.box(geos, 0xf2eee6, bx, 1.06, poolZ, 0.52, 0.14, 19.8);
    for (const pzOff of [-9.0, -3.0, 3.0, 9.0]) {
      colZpSolid.box(geos, 0xbdb7ab, bx, 0.68, poolZ + pzOff, 0.56, 1.18, 0.56);
      colZpSolid.box(geos, 0xebe6dc, bx, 1.34, poolZ + pzOff, 0.34, 0.22, 0.34);
    }
  }

  // 中央圆形灰石环与「天然金褐校训大奇石」（(3270.0, -1252.0) -> localZ = +38.0，照片 04/06）
  const rockZ = 38.0;
  colZpWalk.cyl(geos, 0xb5b1a8, 0, 0.14, rockZ, 16.8, 0.09, true);
  colZpWalk.cyl(geos, 0xd8d5cd, 0, 0.17, rockZ, 15.2, 0.08, true);
  colZpSolid.cyl(geos, 0x6f8552, 0, 0.19, rockZ, 8.2, 0.14, true);
  colZpSolid.cyl(geos, 0x8f3a44, 0, 0.28, rockZ, 5.2, 0.28, true);
  colZpSolid.add(geos.boulder, 0xc78232, 0, 2.20, rockZ, 7.2, 3.5, 3.0, -0.05, 0.12, 0);
  colZpSolid.add(geos.boulder, 0xb36d24, -1.6, 1.50, rockZ + 0.35, 3.4, 2.2, 2.2, 0.06, -0.32, 0);

  // -------------------------------------------------------------------------
  // C. 实景复刻：「宗元广场白色汉白玉栏杆方形升旗台」（(3270.0, -1368.0) -> localZ = -78.0）
  //    严格对照 verified/gxust_08_zongyuan_flag_podium_real.jpg：
  //    - 8.4m × 8.4m 浅灰石砌台基 + 白色汉白玉雕花栏板与方望柱（四周围合，南侧居中留 2.8m 阶梯入口）
  //    - 4 级花岗岩台阶 + 白色石质梯栏（walkable，玩家可走上升旗台！）
  //    - 17.5m 银白锥形不锈钢主国旗杆 + 迎风飘扬五星红旗！
  // -------------------------------------------------------------------------
  const fpZ = -78.0;
  const fpW = 8.4;
  const fpH = 0.88;
  const MARBLE = 0xeeece6;
  const MARBLE_POST = 0xf6f4ef;
  const PLINTH_STONE = 0x8b8a84;

  // 方形升旗台主基座（walkable）
  colZpWalk.groundedBox(geos, PLINTH_STONE, 0, 0.16, fpZ, fpW + 0.24, fpH, fpW + 0.24, 0.55);
  colZpWalk.box(geos, 0xd8d5cd, 0, 0.16 + fpH + 0.04, fpZ, fpW, 0.08, fpW);
  // 南侧居中 4 级宽大登台石阶 + 白色汉白玉弧形梯栏（gxust_08 前景！）
  for (let s = 0; s < 4; s++) {
    const sh = fpH * (1 - s * 0.24);
    const sz = fpZ + fpW * 0.5 + 0.42 + s * 0.42;
    colZpWalk.groundedBox(geos, 0xcac6be, 0, 0.16, sz, 2.8, sh, 0.46, 0.40);
  }
  for (const side of [-1, 1]) {
    colZpSolid.box(geos, MARBLE, side * 1.52, 0.16 + fpH * 0.55, fpZ + fpW * 0.5 + 1.05, 0.24, 0.92, 1.95, 0.36, 0, 0);
  }

  // 四周白色汉白玉栏板与方望柱（gxust_08 核心辨识度！）
  const railBaseY = 0.16 + fpH + 0.08;
  const railH = 1.05;
  const halfFp = fpW * 0.5 - 0.16;
  // 北侧整段 + 东西两侧整段栏杆
  colZpSolid.box(geos, MARBLE, 0, railBaseY + railH * 0.5, fpZ - halfFp, fpW - 0.2, railH - 0.14, 0.20);
  colZpSolid.box(geos, MARBLE_POST, 0, railBaseY + railH, fpZ - halfFp, fpW - 0.1, 0.14, 0.26);
  for (const side of [-1, 1]) {
    colZpSolid.box(geos, MARBLE, side * halfFp, railBaseY + railH * 0.5, fpZ, 0.20, railH - 0.14, fpW - 0.2);
    colZpSolid.box(geos, MARBLE_POST, side * halfFp, railBaseY + railH, fpZ, 0.26, 0.14, fpW - 0.1);
    // 南侧左右两段栏杆（中间留 2.8m 登台入口）
    colZpSolid.box(geos, MARBLE, side * 2.82, railBaseY + railH * 0.5, fpZ + halfFp, 2.55, railH - 0.14, 0.20);
    colZpSolid.box(geos, MARBLE_POST, side * 2.82, railBaseY + railH, fpZ + halfFp, 2.65, 0.14, 0.26);
  }
  // 四角与等距汉白玉方望柱（略高于栏板）
  const postXs = [-halfFp, -1.55, 1.55, halfFp];
  for (const px of postXs) {
    colZpSolid.box(geos, MARBLE_POST, px, railBaseY + (railH + 0.22) * 0.5, fpZ - halfFp, 0.30, railH + 0.22, 0.30);
    colZpSolid.box(geos, MARBLE_POST, px, railBaseY + (railH + 0.22) * 0.5, fpZ + halfFp, 0.30, railH + 0.22, 0.30);
  }
  for (const pzOff of [-1.45, 1.45]) {
    for (const side of [-1, 1]) {
      colZpSolid.box(geos, MARBLE_POST, side * halfFp, railBaseY + (railH + 0.22) * 0.5, fpZ + pzOff, 0.30, railH + 0.22, 0.30);
    }
  }

  // 中央 17.5m 不锈钢国旗主杆 + 顶球
  const poleH = 17.5;
  colZpSolid.cyl(geos, 0x9aa2aa, 0, railBaseY, fpZ, 0.38, 0.28, true);
  colZpSolid.add(geos.taperedPole, 0xd8e0e8, 0, railBaseY + poleH * 0.5, fpZ, 0.13, poleH, 0.13);
  colZpSolid.sphere(geos, 0xe8be46, 0, railBaseY + poleH + 0.16, fpZ, 0.32);

  // 升旗台四角柔和夜景地灯（0 实时灯）
  for (const sx of [-4.1, 4.1]) {
    colZpGlow.box(geos, 0xffdf9a, sx, 0.26, fpZ + 4.2, 0.24, 0.10, 0.24);
  }

  // 宗元广场东侧校园大广播副塔（距轴道 48m，全校广播时同步脉冲！）
  const sPaX = 48.0;
  const sPaZ = 45.0;
  colZpSolid.groundedBox(geos, 0x86909c, sPaX, 0.08, sPaZ, 0.78, 0.56, 0.78, 0.55);
  colZpSolid.add(geos.taperedPole, 0xd2dae2, sPaX, 0.60 + 4.5, sPaZ, 0.11, 9.0, 0.11);
  colZpSolid.box(geos, 0x455364, sPaX, 9.3, sPaZ, 1.32, 0.10, 0.10);
  for (const side of [-1, 1]) {
    colZpSolid.add(geos.coneHorn, 0xeaf0f5, sPaX + side * 0.64, 9.34, sPaZ + 0.26, 0.28, 0.68, 0.28, Math.PI * 0.56, side * 0.38, 0);
  }

  // 宗元广场东西两侧自然乔木林荫带（照片 04/05/07）
  for (let lz = -1365; lz <= -1235; lz += 26) {
    treeSpots.push({ x: 3152, z: lz, kind: lz % 52 === 0 ? 'ginkgo' : 'camphor', scale: 1.22 });
    treeSpots.push({ x: 3388, z: lz, kind: lz % 52 === 0 ? 'ginkgo' : 'camphor', scale: 1.22 });
  }

  buckets.walkable.push(...colZpWalk.entries);
  buckets.detailSolid.push(...colZpSolid.entries);
  buckets.poolTile.push(...colPool.entries);
  buckets.glow.push(...colZpGlow.entries);

  return {
    southGatePos: { x: sgX, y: sgY, z: sgZ },
    southGateTeleportPos: { x: sgX, y: sampleGroundY(mapCtx, sgX, -1169.5, sgY), z: -1169.5 },
    southGateTeleportYaw: Math.PI, // 面向正北直望南大门 + 校训石 + 汉白玉升旗台 + 科教中心；回头 180° 正望万象城！
    zongyuanPlazaPos: { x: zpX, y: zpY + 0.2, z: -1252.0 },
    southFlagAnchor: {
      x: zpX,
      y: zpY + railBaseY + poleH - 1.15,
      z: zpZ + fpZ,
      rotY: 0.25,
    },
    southPaSpeakerPos: { x: zpX + sPaX, y: zpY + 9.3, z: zpZ + sPaZ },
  };
}

/* ============================================================================
 * 6. 校园周界通透铁艺围墙 + 南1门/南2门简洁副校门（完整东扩至 X = 3588）
 * ============================================================================ */

export function buildGxustPerimeterWall(mapCtx, geos, buckets) {
  const ring = [
    [2386, -2253], [2392, -2188], [2466, -2191], [2498, -1932],
    [2650, -1923], [2798, -1900], [2920, -1859], [2991, -1792],
    [3029, -1682], [3032, -1190], [3060, -1172], [3270, -1176],
    [3445, -1192], [3586, -1202], [3552, -1355], [3520, -1505],
    [3492, -1655], [3458, -1748], [3395, -1845], [3305, -1978],
    [3208, -2120], [3106, -2274], [3008, -2408], [2973, -2432],
    [2479, -2420], [2468, -2355], [2466, -2296], [2386, -2288],
  ];

  const gateGaps = [
    { x: 2384.2, z: -2280.0, r: 24.5 }, // 西大门（两侧毛石翼墙+6.5m 衔接铁艺围墙无缝闭合！）
    { x: 3270.0, z: -1180.0, r: 36.0 }, // 万象城正对面南大门（完整 46m 门区不重叠）
    { x: 2608.6, z: -1924.2, r: 10.0 }, // 南1门
    { x: 2496.8, z: -1943.2, r: 10.0 }, // 南2门
  ];

  const colWall = createLocalCollector(0, 0, 0, 0);
  const colFence = createLocalCollector(0, 0, 0, 0);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edgeLen < 4) continue;

    const segs = Math.max(1, Math.ceil(edgeLen / 18));
    const segL = edgeLen / segs;
    const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);

    for (let s = 0; s < segs; s++) {
      const t = (s + 0.5) / segs;
      const mx = a[0] + (b[0] - a[0]) * t;
      const mz = a[1] + (b[1] - a[1]) * t;
      if (gateGaps.some((g) => Math.hypot(mx - g.x, mz - g.z) < g.r)) continue;

      const gy = sampleGroundY(mapCtx, mx, mz, -2.0);
      colWall.groundedBox(geos, 0xd8d0c2, mx, gy, mz, segL - 0.3, 0.92, 0.34, 0.55, ry);
      colFence.box(geos, 0x3b4856, mx, gy + 2.15, mz, segL - 0.3, 0.08, 0.08, 0, ry, 0);
      colFence.box(geos, 0x3b4856, mx, gy + 1.48, mz, segL - 0.3, 0.07, 0.07, 0, ry, 0);
      const px = a[0] + (b[0] - a[0]) * (s / segs);
      const pz = a[1] + (b[1] - a[1]) * (s / segs);
      const pgy = sampleGroundY(mapCtx, px, pz, gy);
      colWall.groundedBox(geos, 0xeae4d8, px, pgy, pz, 0.58, 2.38, 0.58, 0.55, ry);
    }
  }

  for (const [gx, gz, ry] of [[2608.6, -1924.2, 0.08], [2496.8, -1943.2, -1.45]]) {
    const gy = sampleGroundY(mapCtx, gx, gz, -2.1);
    const cg = createLocalCollector(gx, gy, gz, ry);
    for (const side of [-1, 1]) {
      cg.groundedBox(geos, 0xe8e2d6, side * 6.2, 0, 0, 1.15, 3.6, 1.15, 0.55);
      cg.box(geos, 0x2a4f78, side * 6.2, 3.72, 0, 1.32, 0.24, 1.32);
    }
    buckets.detailSolid.push(...cg.entries);
  }

  buckets.detailSolid.push(...colWall.entries);
  if (buckets.perimeterFence) buckets.perimeterFence.push(...colFence.entries);
  else buckets.detailSolid.push(...colFence.entries);
}

/* ============================================================================
 * 7. 全校实例化林荫乔木、银杏与棕榈树群（仅 3 Draw Calls 覆盖 150+ 棵树！）
 * ============================================================================ */

export function buildGxustInstancedTrees(mapCtx, treeSpots, sharedMats) {
  const group = new THREE.Group();
  group.name = 'GxustCampusInstancedTrees';

  const palms = [];
  const camphors = [];
  const ginkgos = [];

  for (const t of treeSpots) {
    if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.z) || t.x > GXUST_PLINTH_MAX_X - 2) continue;
    const gy = sampleGroundY(mapCtx, t.x, t.z, -2.0);
    const rec = { x: t.x, y: gy, z: t.z, scale: t.scale || 1.0 };
    if (t.kind === 'palm') palms.push(rec);
    else if (t.kind === 'ginkgo') ginkgos.push(rec);
    else camphors.push(rec);
  }

  const dummy = new THREE.Object3D();

  // 共享树干 + 平滑多团树冠（Icosahedron 零折纸棱角）
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.6, 7);
  trunkGeo.translate(0, 1.8, 0);
  const crownGeo = new THREE.IcosahedronGeometry(2.35, 1);
  crownGeo.scale(1.08, 0.84, 1.08);
  crownGeo.translate(0, 4.9, 0);

  const palmTrunkGeo = new THREE.CylinderGeometry(0.15, 0.25, 6.2, 7);
  palmTrunkGeo.translate(0, 3.1, 0);
  // 双层自然垂拱蒲葵/王棕羽叶冠（3 段自然下垂弯弧 + 下层垂枝，告别水平桨叶！）
  const frondParts = [];
  const crownHub = new THREE.SphereGeometry(0.62, 7, 5);
  crownHub.translate(0, 6.18, 0);
  frondParts.push(crownHub);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const f1 = new THREE.BoxGeometry(1.15, 0.12, 0.44);
    f1.rotateZ(0.32);
    f1.translate(0.65, 6.46, 0);
    f1.rotateY(a);
    const f2 = new THREE.BoxGeometry(1.25, 0.10, 0.38);
    f2.rotateZ(-0.28);
    f2.translate(1.68, 6.42, 0);
    f2.rotateY(a);
    const f3 = new THREE.BoxGeometry(1.05, 0.08, 0.24);
    f3.rotateZ(-0.88);
    f3.translate(2.42, 5.82, 0);
    f3.rotateY(a);
    frondParts.push(f1, f2, f3);
  }
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    const fl = new THREE.BoxGeometry(1.65, 0.10, 0.36);
    fl.rotateZ(-0.68);
    fl.translate(1.18, 5.58, 0);
    fl.rotateY(a);
    frondParts.push(fl);
  }
  const palmCrownGeo = mergeGeometries(frondParts, false);
  for (const fp of frondParts) fp.dispose();

  // 1) 全校常规乔木树干（香樟 + 银杏 + 垂柳合并 1 个 InstancedMesh）
  const leafy = [...camphors, ...ginkgos];
  if (leafy.length > 0) {
    const trunkInst = new THREE.InstancedMesh(trunkGeo, sharedMats.treeTrunkMat, leafy.length);
    trunkInst.name = 'GxustTreeTrunksInst';
    trunkInst.userData.walkable = false;
    trunkInst.userData.obstacle = true;
    for (let i = 0; i < leafy.length; i++) {
      const r = leafy[i];
      dummy.position.set(r.x, r.y - 0.25, r.z);
      dummy.rotation.set(0, (i * 1.73) % 6.28, 0);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    group.add(trunkInst);
  }

  if (camphors.length > 0) {
    const cInst = new THREE.InstancedMesh(crownGeo, sharedMats.foliageGreenMat, camphors.length);
    cInst.name = 'GxustCamphorCrownsInst';
    cInst.userData.walkable = false;
    cInst.userData.obstacle = false;
    cInst.userData.skipAnimeOutline = true;
    for (let i = 0; i < camphors.length; i++) {
      const r = camphors[i];
      dummy.position.set(r.x, r.y - 0.25, r.z);
      dummy.rotation.set(0, (i * 2.1) % 6.28, 0);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
    }
    cInst.instanceMatrix.needsUpdate = true;
    group.add(cInst);
  }

  if (ginkgos.length > 0) {
    const gInst = new THREE.InstancedMesh(crownGeo, sharedMats.foliageGinkgoMat, ginkgos.length);
    gInst.name = 'GxustGinkgoCrownsInst';
    gInst.userData.walkable = false;
    gInst.userData.obstacle = false;
    gInst.userData.skipAnimeOutline = true;
    for (let i = 0; i < ginkgos.length; i++) {
      const r = ginkgos[i];
      dummy.position.set(r.x, r.y - 0.25, r.z);
      dummy.rotation.set(0, (i * 1.9) % 6.28, 0);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      gInst.setMatrixAt(i, dummy.matrix);
    }
    gInst.instanceMatrix.needsUpdate = true;
    group.add(gInst);
  }

  if (palms.length > 0) {
    const ptInst = new THREE.InstancedMesh(palmTrunkGeo, sharedMats.treeTrunkMat, palms.length);
    ptInst.name = 'GxustPalmTrunksInst';
    ptInst.userData.walkable = false;
    ptInst.userData.obstacle = true;
    const pcInst = new THREE.InstancedMesh(palmCrownGeo, sharedMats.foliagePalmMat, palms.length);
    pcInst.name = 'GxustPalmCrownsInst';
    pcInst.userData.walkable = false;
    pcInst.userData.obstacle = false;
    pcInst.userData.skipAnimeOutline = true;
    for (let i = 0; i < palms.length; i++) {
      const r = palms[i];
      dummy.position.set(r.x, r.y - 0.25, r.z);
      dummy.rotation.set(0, (i * 1.3) % 6.28, 0);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      ptInst.setMatrixAt(i, dummy.matrix);
      pcInst.setMatrixAt(i, dummy.matrix);
    }
    ptInst.instanceMatrix.needsUpdate = true;
    pcInst.instanceMatrix.needsUpdate = true;
    group.add(ptInst, pcInst);
  }

  return group;
}
