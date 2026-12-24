import { addLocalBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  safeDisposeInstance,
  measureAsset,
} from '../../../player/ProceduralAssetUtils.js';
import { getGxustFlagTexture } from '../gxust/GxustTextures.js';
import {
  LIUZHOU8Z_ATLAS_UV,
  getLiuzhou8zRoofSignTexture,
  getLiuzhou8zSignageAtlasTexture,
} from './Liuzhou8zTextures.js';
import {
  CAMPUS_PALETTES,
  emitGalleryTeachingBlock,
  emitCampusHallOrLab,
} from '../SchoolBuildingKit.js';

/**
 * 柳州市第八中学（本部 · 屏山大道 385 号）1:1 零造假实景校园构建器（Liuzhou8zCampus.js）
 *
 * 严格对照 docs/references/schools/liuzhou-8z/arcgis-liuzhou-8z.jpg、SURVEY.md 与
 * verified/01–05 全部 5 张本部实拍照片 1:1 精雕：
 * - 屏山大道 385 号南正大门 (2068.0, 1214.6)：不对称分翼流线型浅灰白混凝土悬挑大门（右翼高挑弧拱 +
 *   深绿玻璃斜角门卫室，左翼枣红拱座托起双叉牛角形弧翼）+ 激光平整花岗岩入校前坪 + 无缝咬合 38 点校园围墙
 * - #11951 第一教学楼（可玩主楼 + 17.1m 露天观景天台）：5 层白瓷砖外廊 + 赤陶玫瑰粉横条饰带 + 屋顶双小山花与红圆点 +
 *   东端圆弧楼梯塔 + 屋顶圆形金绿校徽与 3D 红字「柳 州 八 中」
 * - #11862 北侧「办公综合楼」：标志性白色圆形镂空屋顶冠环 + 底层白色弧形柱廊 + 中央双竖条深蓝玻璃幕墙 + 右翼暖明黄横带
 * - #11949 「第二教学楼」：冰蓝白立面 + 4 层亮金黄竖向百叶遮阳框「第二教学楼」
 * - 全校其余 9 栋实测建筑（东白顶体育馆 #11728、西风雨球馆 #11739、回字形西北综合楼 #11954/#11955、
 *   L 型东北楼 #11741、中排教学楼 #11950、实验楼 #11861、红顶西附楼 #11857/#11953）全部实景立体建构
 * - 东 400m 红跑道（带红白金属护栏）+ 西北 7 人绿茵场 + 南红塑胶篮球场 + 西网球场 + 半圆形礼仪升旗广场
 * - 严格性能预算：<= 16 可见网格（实际 14），0 动态光源，0 NaN 顶点，<= 700m 距离裁剪。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

const LIUZHOU8Z_RING = Object.freeze([
  [1884.2, 1049.9], [1887.6, 1056.9], [1881.3, 1111.4], [1884.6, 1113.8], [1899.8, 1115.0],
  [1909.6, 1105.4], [1912.9, 1104.2], [2000.1, 1106.4], [2003.4, 1107.6], [2005.5, 1113.6],
  [2002.3, 1175.7], [1994.6, 1180.5], [1991.4, 1208.0], [1994.6, 1212.8], [2169.1, 1215.1],
  [2171.3, 1215.1], [2174.5, 1211.6], [2173.6, 1161.5], [2170.4, 1151.1], [2173.0, 1107.3],
  [2175.0, 1103.9], [2231.1, 1106.1], [2233.3, 1103.7], [2235.5, 1045.1], [2233.3, 1041.5],
  [2230.0, 1040.3], [2136.3, 1027.4], [2134.1, 1022.6], [2138.5, 961.7], [2135.2, 955.7],
  [1948.9, 945.2], [1944.5, 947.6], [1942.3, 962.0], [1939.1, 965.6], [1894.4, 963.3],
  [1891.1, 964.5], [1890.0, 968.0], [1884.2, 1046.3],
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function sampleGroundY(mapCtx, x, z, fallback = -1.6) {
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

function localToWorldXZ(cx, cz, rotY, lx, lz) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

function createLocalCollector(originX, originY, originZ, rotY = 0) {
  const entries = [];
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const qParent = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const qLocal = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  function add(geo, colorHex, lx, ly, lz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, disposeGeo = false) {
    if (
      !Number.isFinite(lx) || !Number.isFinite(ly) || !Number.isFinite(lz) ||
      !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) ||
      Math.abs(sx) < 1e-4 || Math.abs(sy) < 1e-4 || Math.abs(sz) < 1e-4
    ) {
      return;
    }
    const wx = originX + lx * c + lz * s;
    const wz = originZ - lx * s + lz * c;
    const wy = originY + ly;
    pos.set(wx, wy, wz);
    euler.set(rx, ry, rz, 'XYZ');
    qLocal.setFromEuler(euler);
    const q = qParent.clone().multiply(qLocal);
    scl.set(sx, sy, sz);
    const matrix = new THREE.Matrix4().compose(pos, q, scl);
    entries.push({ geo, matrix, color: colorHex, _disposeGeo: disposeGeo });
  }

  function box(geos, colorHex, lx, ly, lz, w, h, d, rx = 0, ry = 0, rz = 0) {
    add(geos.box, colorHex, lx, ly, lz, w, h, d, rx, ry, rz, false);
  }

  function groundedBox(geos, colorHex, lx, yBase, lz, w, h, d, skirt = 0.85, rx = 0, ry = 0, rz = 0) {
    const totalH = h + skirt;
    add(geos.box, colorHex, lx, yBase + h * 0.5 - skirt * 0.5, lz, w, totalH, d, rx, ry, rz, false);
  }

  function cyl(geos, colorHex, lx, yBase, lz, r, h, smooth = false, rx = 0, ry = 0, rz = 0) {
    add(smooth ? geos.cyl16 : geos.cyl8, colorHex, lx, yBase + h * 0.5, lz, r, h, r, rx, ry, rz, false);
  }

  function sphere(geos, colorHex, lx, ly, lz, dia) {
    add(geos.sphere, colorHex, lx, ly, lz, dia, dia, dia, 0, 0, 0, false);
  }

  function gable(geos, colorHex, lx, yBase, lz, w, h, d, ry = 0) {
    add(geos.gable, colorHex, lx, yBase, lz, w, h, d, 0, ry, 0, false);
  }

  return { entries, add, box, groundedBox, cyl, sphere, gable };
}

function disposeTempGeos(entries) {
  for (const e of entries) {
    if (e._disposeGeo && e.geo) e.geo.dispose();
  }
}

function makeAtlasQuad(w, h, slotKey) {
  const uv = LIUZHOU8Z_ATLAS_UV[slotKey];
  const geo = new THREE.PlaneGeometry(w, h);
  if (uv) {
    const attr = geo.attributes.uv;
    attr.setXY(0, uv.u0, uv.v1);
    attr.setXY(1, uv.u1, uv.v1);
    attr.setXY(2, uv.u0, uv.v0);
    attr.setXY(3, uv.u1, uv.v0);
    attr.needsUpdate = true;
  }
  return geo;
}

function getLiuzhou8zGeos() {
  return getOrCreateCached(PROTO_CACHE, 'liuzhou8zGeos', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
    const cyl16 = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
    const taperedPole = new THREE.CylinderGeometry(0.42, 1.0, 1.0, 8, 1, false);
    const coneHorn = new THREE.CylinderGeometry(1.0, 0.24, 1.0, 8, 1, false);
    const sphere = new THREE.SphereGeometry(0.5, 10, 8);
    const torus = new THREE.TorusGeometry(1.0, 0.12, 6, 20);
    torus.rotateX(Math.PI * 0.5);

    const pShape = new THREE.Shape();
    pShape.moveTo(-0.5, 0);
    pShape.lineTo(0.5, 0);
    pShape.lineTo(0, 1);
    pShape.closePath();
    const gable = new THREE.ExtrudeGeometry(pShape, { depth: 1, bevelEnabled: false, steps: 1 });
    gable.translate(0, 0, -0.5);
    gable.rotateY(Math.PI * 0.5);
    gable.computeVertexNormals();

    const flagGeo = new THREE.BoxGeometry(2.25, 1.48, 0.045, 6, 3, 1);
    const fPos = flagGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const x = fPos.getX(i) + 1.125;
      const y = fPos.getY(i);
      const z = fPos.getZ(i);
      const u = x / 2.25;
      const wave = Math.sin(u * Math.PI * 2.2) * 0.12 * u + Math.sin(u * Math.PI * 1.1 + y * 0.8) * 0.04 * u;
      fPos.setXYZ(i, x, y, z + wave);
    }
    flagGeo.computeVertexNormals();

    return { box, cyl8, cyl16, taperedPole, coneHorn, sphere, torus, gable, flagGeo };
  });
}

function getLiuzhou8zMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhou8zMats', () => {
    // 暖阳 brightSakura + shadowLift + indirectShadowTint（绝不出现冷灰蓝死影！）
    const solidMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.24, 0.22, 0.16),
      indirectShadowTint: new THREE.Color(1.02, 0.98, 0.91),
      emissive: 0x3b3529,
      emissiveIntensity: 0.20,
      specStrength: 0.12,
      specThreshold: 0.90,
      rimStrength: 0.24,
      clayColor: 0xf2ece2,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'Liuzhou8zSolidArchVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.20, 0.18, 0.14),
      indirectShadowTint: new THREE.Color(1.01, 0.98, 0.93),
      specStrength: 0.05,
      rimStrength: 0.10,
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'Liuzhou8zWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0x326a8f,
      opacity: 0.66,
      roughness: 0.08,
      metalness: 0.22,
      envMapIntensity: 1.75,
      side: THREE.DoubleSide,
      clayColor: 0xc2d4de,
      clayOpacity: 0.42,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'Liuzhou8zGlassVC';

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: new THREE.Color(0xffcc68),
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.05,
    });
    glowMat.vertexColors = true;
    glowMat.name = 'Liuzhou8zNightGlowVC';
    glowMat.userData.skipAnimeOutline = true;

    const roofSignTex = getLiuzhou8zRoofSignTexture();
    const roofSignMat = new THREE.MeshStandardMaterial({
      map: roofSignTex,
      emissive: new THREE.Color(0xd83228),
      emissiveMap: roofSignTex,
      emissiveIntensity: 0.16,
      alphaTest: 0.28,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.34,
      metalness: 0.24,
    });
    roofSignMat.name = 'Liuzhou8zRoofRedSignMat';
    roofSignMat.userData.skipAnimeOutline = true;

    const signTex = getLiuzhou8zSignageAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe9bf),
      emissiveMap: signTex,
      emissiveIntensity: 0.08,
      roughness: 0.48,
      metalness: 0.08,
    });
    signMat.name = 'Liuzhou8zSignageAtlasMat';

    const flagMat = createAnimeToonMaterial(0xffffff, {
      map: getGxustFlagTexture(),
      emissive: 0x3b0b08,
      emissiveIntensity: 0.12,
      rimStrength: 0.26,
      clayColor: 0xd6cbc2,
    });
    flagMat.name = 'Liuzhou8zFlagMat';

    const paPulseMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    paPulseMat.name = 'Liuzhou8zPaPulseRingMat';
    paPulseMat.userData.skipAnimeOutline = true;

    const treeTrunkMat = createAnimeToonMaterial(0x735b43, { rimStrength: 0.12, clayColor: 0xc5bdb0 });
    const foliageCamphorMat = createAnimeToonMaterial(0x3a813f, { rimStrength: 0.24, clayColor: 0xd0d8ca });
    const foliageBauhiniaMat = createAnimeToonMaterial(0xd97eb4, { rimStrength: 0.26, clayColor: 0xe6d4df });

    return {
      solidMat,
      walkableMat,
      glassMat,
      glowMat,
      roofSignMat,
      signMat,
      flagMat,
      paPulseMat,
      treeTrunkMat,
      foliageCamphorMat,
      foliageBauhiniaMat,
    };
  });
}

/* ============================================================================
 * 1. 标志性南正大门（屏山大道 385 号不对称流线双翼悬挑大门 + 深绿玻璃斜角门卫室）
 *    + 激光平整花岗岩入校前坪与迎宾主道 + 东次门
 *    严格对照 verified/01_main_gate_pingshan_south.jpg！
 * ============================================================================ */

function buildLiuzhou8zGates(mapCtx, school, geos, buckets, treeSpots) {
  const mg = school?.mainGate || { x: 2068.0, z: 1214.6, rotY: -0.025, nx: -0.025, nz: 1.0, width: 19.0 };
  const gy = sampleGroundY(mapCtx, mg.x, mg.z, -1.99);

  const colSil = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGlass = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colWalk = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colSign = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGlow = createLocalCollector(mg.x, gy, mg.z, mg.rotY);

  const ARCH_CONCRETE = 0xe2e5e9;
  const ARCH_TRIM = 0xedf0f3;
  const SEAM_LINE = 0xa8b0b8;
  const BURGUNDY = 0x5c2420;
  const GUARD_GLASS = 0x1a3e2c;

  // 采样前坪与入校迎宾大道最高地形点，建绝对平整无坎连续石铺入校前坪与主通道（平滑接入屏山大道！）
  let maxAveY = gy;
  for (let d = -95; d <= 20; d += 12) {
    for (const lx of [-14, 0, 14]) {
      const p = localToWorldXZ(mg.x, mg.z, mg.rotY, lx, d);
      maxAveY = Math.max(maxAveY, sampleGroundY(mapCtx, p.x, p.z, maxAveY));
    }
  }
  const deckDy = maxAveY - gy + 0.08;
  // 门外宽阔无坎入校前坪（38m × 22m，顺滑衔接到屏山大道北侧人行道！）
  colWalk.groundedBox(geos, 0xd4d0c7, 0, deckDy, 9.5, 38.0, 0.08, 21.0, 0.90);
  colWalk.box(geos, 0xe0dcd3, 0, deckDy + 0.05, 9.5, 16.0, 0.03, 19.0);
  // 门内通向升旗广场与第一教学楼的宽阔石铺大道（lx ∈ [-12, +12], lz ∈ [-85, 0]）
  colWalk.groundedBox(geos, 0xd0ccc3, -6.0, deckDy, -44.0, 26.0, 0.08, 88.0, 0.90);
  colWalk.box(geos, 0xdcd8cf, 0, deckDy + 0.05, -44.0, 11.6, 0.03, 86.0);

  // A) 右翼（东侧，localX > 0）：巨大流线型浅灰白混凝土悬挑大弧翼 + 下嵌深绿玻璃斜角门卫室（verified/01 右侧！）
  const rightWingShape = new THREE.Shape();
  rightWingShape.moveTo(12.2, -0.8);
  rightWingShape.lineTo(12.2, 6.2);
  // 顶部宏大流畅弧线向左上方高挑悬伸至悬挑尖端 (1.6, 7.65)
  rightWingShape.quadraticCurveTo(9.8, 8.55, 1.6, 7.65);
  rightWingShape.lineTo(1.6, 7.05);
  // 下缘优雅内弧滑落回到门卫室前缘 (10.4, 2.2) 再落地
  rightWingShape.quadraticCurveTo(7.8, 6.95, 10.6, 1.9);
  rightWingShape.lineTo(10.6, -0.8);
  rightWingShape.closePath();

  const rightWingGeo = new THREE.ExtrudeGeometry(rightWingShape, {
    depth: 2.55,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 22,
  });
  rightWingGeo.translate(0, 0, -1.275);
  rightWingGeo.computeVertexNormals();
  colSil.add(rightWingGeo, ARCH_CONCRETE, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);

  // 右翼立面干挂石材分缝竖线与底檐凹槽阴影饰条
  for (const sx of [4.2, 6.6, 9.0, 11.2]) {
    const sy = sx < 7.5 ? 7.35 : 5.6;
    const sh = sx < 7.5 ? 0.62 : 2.8;
    colSil.box(geos, SEAM_LINE, sx, sy, 1.32, 0.045, sh, 0.03);
    colSil.box(geos, SEAM_LINE, sx, sy, -1.32, 0.045, sh, 0.03);
  }
  colGlow.box(geos, 0xffe6a8, 5.2, 7.08, 0, 5.4, 0.08, 0.65);

  // 右翼下方内嵌「深绿玻璃斜角门卫室」（严格避开 x ∈ [-6.4, +6.6] 13m 宽敞车行主道！）
  colSil.groundedBox(geos, 0x263830, 9.2, 0, 0, 4.6, 0.30, 3.0, 0.70);
  colSil.groundedBox(geos, 0x23382e, 9.6, 0.28, 0, 3.8, 3.25, 2.5, 0.40);
  // 正面与车道侧深绿通透玻璃幕墙 + 白色铝合金竖横窗框（复刻 verified/01 右下门卫窗！）
  colGlass.box(geos, GUARD_GLASS, 8.85, 2.05, 1.34, 4.2, 3.25, 0.14);
  colGlass.box(geos, GUARD_GLASS, 6.85, 2.05, 0, 0.14, 3.25, 2.55);
  colSil.box(geos, 0xebeff2, 8.85, 2.05, 1.42, 4.3, 0.09, 0.08);
  colSil.box(geos, 0xebeff2, 8.85, 0.38, 1.42, 4.3, 0.10, 0.08);
  for (const gx of [6.9, 8.2, 9.6, 10.9]) {
    colSil.box(geos, 0xebeff2, gx, 2.05, 1.42, 0.09, 3.3, 0.08);
  }
  // 门卫室白铝框服务小窗与外侧红金校名牌（verified/01 右下红牌！）
  colSil.box(geos, 0xf2f4f6, 9.8, 1.42, 1.45, 1.55, 1.25, 0.10);
  colGlass.box(geos, 0x224634, 9.8, 1.42, 1.50, 1.35, 1.05, 0.06);
  const bannerQuad = makeAtlasQuad(2.6, 0.86, 'gateBanner');
  colSign.add(bannerQuad, 0xffffff, 8.95, 2.75, 1.52, 1, 1, 1, 0, 0, 0, true);
  // 蓝底「屏山大道 385 号」门牌
  const addrQuad = makeAtlasQuad(1.05, 0.36, 'gateAddress');
  colSign.add(addrQuad, 0xffffff, 11.45, 2.85, 1.36, 1, 1, 1, 0, 0, 0, true);

  // B) 左翼（西侧，localX < 0）：暗枣红曲线拱座 + 向上扬起的双叉牛角形浅灰弧翼（verified/01 左侧！）
  const leftBaseShape = new THREE.Shape();
  leftBaseShape.moveTo(-12.2, -0.8);
  leftBaseShape.lineTo(-12.2, 2.9);
  leftBaseShape.quadraticCurveTo(-9.8, 3.85, -7.2, 3.45);
  leftBaseShape.quadraticCurveTo(-8.5, 2.25, -8.8, -0.8);
  leftBaseShape.closePath();
  const leftBaseGeo = new THREE.ExtrudeGeometry(leftBaseShape, {
    depth: 2.30,
    bevelEnabled: false,
    curveSegments: 16,
  });
  leftBaseGeo.translate(0, 0, -1.15);
  leftBaseGeo.computeVertexNormals();
  colSil.add(leftBaseGeo, BURGUNDY, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);

  // 标志性「双叉牛角形」前后两片流畅上扬弧翼（中央 U 型镂空月牙槽，复刻 verified/01 左侧精髓！）
  const hornShape = new THREE.Shape();
  hornShape.moveTo(-11.6, 2.25);
  hornShape.quadraticCurveTo(-8.4, 3.45, -5.2, 5.55);
  hornShape.lineTo(-4.75, 5.18);
  hornShape.quadraticCurveTo(-7.6, 2.95, -9.2, 0.0);
  hornShape.lineTo(-9.9, 0.0);
  hornShape.quadraticCurveTo(-9.1, 2.05, -11.6, 1.85);
  hornShape.closePath();
  for (const hz of [-1.05, 1.05]) {
    const hGeo = new THREE.ExtrudeGeometry(hornShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 18,
    });
    hGeo.translate(0, 0, -0.21);
    hGeo.computeVertexNormals();
    colSil.add(hGeo, ARCH_CONCRETE, 0, 0, hz, 1, 1, 1, 0, 0, 0, true);
  }
  // 连接前后双牛角弧翼的中部曲面鞍板（形成真实 3D 雕塑曲面！）
  colSil.box(geos, ARCH_TRIM, -8.4, 3.05, 0, 2.6, 0.30, 2.25, 0, 0, 0.44);
  colSil.box(geos, ARCH_CONCRETE, -10.2, 2.40, 0, 2.4, 0.28, 2.25, 0, 0, 0.28);

  // 紧贴左内柱收起态电动伸缩门银钢机头（彻底让出 12.6m 宽阔畅通车行道！）
  colSil.groundedBox(geos, 0x4b5662, -6.7, 0, 0, 0.48, 1.48, 0.56, 0.50);

  // C) 左右两侧 3D 校园米白石基 + 深灰通透铁艺围墙直接无缝咬合到左右大门翼座！（0 缝隙、0 浮空！）
  for (const side of [-1, 1]) {
    const wallStart = side * 12.15;
    const segCount = 3;
    const segW = 5.4;
    for (let s = 0; s < segCount; s++) {
      const mx = wallStart + side * ((s + 0.5) * segW);
      const px = wallStart + side * ((s + 1) * segW);
      colSil.groundedBox(geos, 0xe8e2d6, mx, 0, 0, segW, 1.10, 0.40, 0.75);
      colSil.box(geos, 0xf6f2ea, mx, 1.16, 0, segW + 0.08, 0.14, 0.50);
      colSil.box(geos, 0x344250, mx, 2.34, 0, segW, 0.08, 0.08);
      colSil.box(geos, 0x344250, mx, 1.54, 0, segW, 0.06, 0.06);
      for (let r = -2.1; r <= 2.11; r += 0.7) {
        colSil.box(geos, 0x3d4b5a, mx + r, 1.80, 0, 0.045, 1.10, 0.045);
      }
      colSil.groundedBox(geos, ARCH_CONCRETE, px, 0, 0, 0.54, 2.48, 0.54, 0.75);
      colSil.box(geos, ARCH_TRIM, px, 2.54, 0, 0.66, 0.16, 0.66);
    }
    // 门翼外侧修剪整齐的低矮绿篱与行道洋紫荆
    colSil.groundedBox(geos, 0x457d3e, wallStart + side * 8.5, 0.08, 1.4, 15.0, 0.68, 1.2, 0.45);
  }

  // 屏山大道门前两侧树冠（严格避开中央 lx ∈ [-13, +13] 视线走廊，让大门直望第一教学楼红字「柳州八中」！）
  for (const [lx, lz, kind, sc] of [
    [-19.5, 3.8, 'bauhinia', 1.18], [19.5, 3.8, 'bauhinia', 1.18],
    [-28.0, 3.5, 'camphor', 1.32], [28.0, 3.5, 'camphor', 1.32],
    [-16.5, -9.5, 'camphor', 1.25], [16.5, -9.5, 'camphor', 1.25],
    [-26.0, -14.0, 'camphor', 1.22], [24.0, -16.0, 'camphor', 1.22],
  ]) {
    const p = localToWorldXZ(mg.x, mg.z, mg.rotY, lx, lz);
    treeSpots.push({ x: p.x, z: p.z, kind, scale: sc });
  }

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.signage.push(...colSign.entries);
  buckets.glow.push(...colGlow.entries);

  // D) 东次门（(2235.1, 1056.5), rotY = 1.533, 宽 8m，朴素石柱次门，无缝咬合东围墙）
  const eg = school?.eastGate || { x: 2235.1, z: 1056.5, rotY: 1.533, width: 8.0 };
  const eGy = sampleGroundY(mapCtx, eg.x, eg.z, -1.8);
  const colEg = createLocalCollector(eg.x, eGy, eg.z, eg.rotY);
  const colEgW = createLocalCollector(eg.x, eGy, eg.z, eg.rotY);
  colEgW.groundedBox(geos, 0xd0ccc3, 0, 0.04, 0, 11.0, 0.08, 10.5, 0.75);
  for (const side of [-1, 1]) {
    colEg.groundedBox(geos, ARCH_CONCRETE, side * 4.4, 0, 0, 0.86, 3.85, 0.86, 0.75);
    colEg.box(geos, 0xc86c5c, side * 4.4, 3.96, 0, 1.06, 0.24, 1.06);
  }
  colEg.groundedBox(geos, 0xe8e4dc, -6.2, 0, -2.0, 2.6, 2.6, 2.3, 0.70);
  colEg.box(geos, 0x455364, -6.2, 2.72, -2.0, 3.0, 0.22, 2.7);
  buckets.silhouetteSolid.push(...colEg.entries);
  buckets.walkable.push(...colEgW.entries);

  // 主门传送点：站在屏山大道门前坪 14.5m 处，正对不对称双翼大门与远景屋顶红字「柳州八中」！
  const tpXZ = localToWorldXZ(mg.x, mg.z, mg.rotY, 0, 14.5);
  const tpY = sampleGroundY(mapCtx, tpXZ.x, tpXZ.z, gy);
  const tpYaw = Math.atan2(mg.x - tpXZ.x, mg.z - tpXZ.z);

  return {
    gatePos: { x: mg.x, y: gy, z: mg.z },
    gateYaw: mg.rotY,
    teleportPos: { x: +tpXZ.x.toFixed(2), y: +tpY.toFixed(2), z: +tpXZ.z.toFixed(2) },
    teleportYaw: +tpYaw.toFixed(4),
    eastGatePos: { x: eg.x, y: eGy, z: eg.z },
    eastGateYaw: eg.rotY,
  };
}

/* ============================================================================
 * 2. #11951 第一教学楼（可玩主楼 + 屋顶红字「柳州八中」+ 17.1m 实景露天观景天台）
 *    严格对照 verified/01, 02, 03！
 * ============================================================================ */

function buildLiuzhou8zFirstTeaching11951(mapCtx, school, geos, buckets, group) {
  const cx = 2039.0;
  const cz = 1080.9;
  const rotY = 0.054; // local +Z 朝南正对升旗广场与屏山大道大门
  const baseY = sampleGroundY(mapCtx, cx, cz, -1.70);

  const w = 46.5;
  const d = 13.7;
  const h = 18.5;
  const floors = 5;
  const floorH = h / floors;

  const colSil = createLocalCollector(cx, baseY, cz, rotY);
  const colGlass = createLocalCollector(cx, baseY, cz, rotY);
  const colRoofSign = createLocalCollector(cx, baseY, cz, rotY);

  const WHITE_TILE = 0xf2f4f6;
  const TRIM_WHITE = 0xfafbfc;
  const ROSE_BAND = 0xc86c5c; // verified/02 & 03 标志性赤陶玫瑰粉横条饰带！
  const DARK_FRAME = 0x38434e;
  const GAL_D = 1.85;

  // 1) 落地花岗岩基座 + 内退核心教学主体（南面形成真实 3D 开放外廊纵深！）
  colSil.groundedBox(geos, 0xd4cfc5, 0, 0, 0, w + 0.45, 0.50, d + 0.45, 1.0);
  colSil.groundedBox(geos, WHITE_TILE, 0, 0.45, -GAL_D * 0.5, w - 0.12, h - 0.45, d - GAL_D, 0.40);
  for (const sx of [-1, 1]) {
    colSil.groundedBox(geos, WHITE_TILE, sx * (w * 0.5 - 1.1), 0.45, 0, 2.2, h - 0.45, d, 0.40);
  }

  // 2) 5 层真实 3D 外廊 + 标志性赤陶玫瑰粉水平饰带（#c86c5c，verified/02 & 03！）
  const southEdgeZ = d * 0.5;
  const innerWallZ = southEdgeZ - GAL_D;
  for (let fl = 0; fl < floors; fl++) {
    const fy = fl * floorH;
    if (fl > 0) {
      // 出挑外廊地板 + 实心白栏板 + 居中赤陶玫瑰粉饰带 + 深色扶手
      colSil.box(geos, TRIM_WHITE, 0, fy + 0.12, southEdgeZ - GAL_D * 0.5, w - 1.8, 0.24, GAL_D + 0.16);
      colSil.box(geos, WHITE_TILE, 0, fy + 0.68, southEdgeZ - 0.11, w - 2.0, 0.96, 0.22);
      colSil.box(geos, ROSE_BAND, 0, fy + 0.68, southEdgeZ + 0.02, w + 0.14, 0.24, 0.08);
      colSil.box(geos, DARK_FRAME, 0, fy + 1.24, southEdgeZ - 0.10, w - 1.8, 0.08, 0.08);
      // 北立面挑檐玫瑰粉横带
      colSil.box(geos, ROSE_BAND, 0, fy + 0.16, -d * 0.5 - 0.08, w + 0.14, 0.26, 0.24);
    }
    colGlass.box(geos, 0x2e4d66, 0, fy + floorH * 0.56, innerWallZ + 0.06, w - 5.2, 1.58, 0.12);
    colGlass.box(geos, 0x2e4d66, 0, fy + floorH * 0.56, -d * 0.5 - 0.06, w - 4.8, 1.58, 0.12);
  }
  // 顶层收口外廊檐板 + 通高白色结构柱
  colSil.box(geos, TRIM_WHITE, 0, h - 0.14, southEdgeZ - GAL_D * 0.5, w + 0.30, 0.28, GAL_D + 0.26);
  for (let lx = -19.5; lx <= 19.51; lx += 6.5) {
    colSil.groundedBox(geos, TRIM_WHITE, lx, 0.45, southEdgeZ - 0.18, 0.38, h - 0.55, 0.38, 0.40);
  }

  // 3) 东端标志性圆弧楼梯塔（朝向 400m 红跑道，带水平玫瑰粉环带，复刻 verified/03！）
  colSil.cyl(geos, WHITE_TILE, w * 0.5 + 1.4, 0, 0, 3.85, h + 1.15, true);
  for (let fl = 1; fl <= 4; fl++) {
    colSil.cyl(geos, ROSE_BAND, w * 0.5 + 1.4, fl * floorH + 0.55, 0, 3.96, 0.24, true);
  }
  colSil.cyl(geos, TRIM_WHITE, w * 0.5 + 1.4, h + 1.05, 0, 4.08, 0.30, true);
  // 西端小突出附翼（verified/02 左侧转角走廊）
  colSil.groundedBox(geos, WHITE_TILE, -w * 0.5 - 2.2, 0, 2.4, 4.6, h + 0.4, 9.6, 0.90);

  // 4) 标志性屋顶南立面「双浅三角山花 + 赤陶红圆点 + 镂空红字『柳 州 八 中』与圆形校徽」（verified/01, 02, 03！）
  colSil.box(geos, WHITE_TILE, 0, h + 0.48, southEdgeZ - 0.18, w + 0.2, 0.96, 0.36);
  colSil.box(geos, ROSE_BAND, 0, h + 0.42, southEdgeZ + 0.03, w + 0.22, 0.22, 0.08);
  for (const px of [-11.5, 11.5]) {
    // 浅三角山花冠顶 + 标志性玫瑰红圆点徽标
    colSil.gable(geos, WHITE_TILE, px, h + 0.94, southEdgeZ - 0.18, 9.6, 1.32, 0.42, Math.PI * 0.5);
    colSil.cyl(geos, ROSE_BAND, px, h + 1.05, southEdgeZ + 0.06, 0.42, 0.12, true, Math.PI * 0.5, 0, 0);
  }
  // 屋顶钢支架与 3D 镂空红字「柳 州 八 中」+ 圆形校徽（前后双面清晰可见！）
  for (const sx of [-13.5, -7.2, -1.0, 5.2, 11.4]) {
    colSil.box(geos, 0x62707e, sx, h + 2.35, southEdgeZ - 0.20, 0.08, 2.45, 0.08);
  }
  colSil.box(geos, 0x62707e, -1.0, h + 3.25, southEdgeZ - 0.20, 26.2, 0.08, 0.08);
  colSil.box(geos, 0x62707e, -1.0, h + 1.85, southEdgeZ - 0.20, 26.2, 0.08, 0.08);
  const rSignFront = new THREE.PlaneGeometry(25.5, 5.4);
  colRoofSign.add(rSignFront, 0xffffff, -1.0, h + 3.35, southEdgeZ + 0.05, 1, 1, 1, 0, 0, 0, true);
  const rSignBack = new THREE.PlaneGeometry(25.5, 5.4);
  rSignBack.rotateY(Math.PI);
  colRoofSign.add(rSignBack, 0xffffff, -1.0, h + 3.35, southEdgeZ - 0.42, 1, 1, 1, 0, 0, 0, true);

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.gateSign.push(...colRoofSign.entries);

  // -------------------------------------------------------------------------
  // A. #11951 南立面互动正门（doorX = 2039.2, doorZ = 1088.3, rotY = 0.054）
  // -------------------------------------------------------------------------
  const tb = school?.teachingBuildingAnchor || {
    doorX: 2039.2,
    doorZ: 1088.3,
    rotY: 0.054,
    roofX: 2039.0,
    roofZ: 1080.9,
    roofW: 26.0,
    roofD: 9.5,
    roofRotY: 0.054,
    roofY: 17.1,
    roofSlabY: 16.8,
  };
  const doorGy = sampleGroundY(mapCtx, tb.doorX, tb.doorZ, baseY);
  const colDW = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDP = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDG = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDL = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDS = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);

  colDW.groundedBox(geos, 0xe8e2d6, 0, 0.02, 1.35, 7.2, 0.18, 2.8, 0.70);
  colDW.box(geos, 0xf4efe4, 0, 0.28, 0.68, 6.2, 0.16, 1.50);
  colDW.box(geos, 0xa82824, 0, 0.375, 0.85, 3.0, 0.03, 1.00);

  for (const side of [-1, 1]) {
    colDP.groundedBox(geos, TRIM_WHITE, side * 2.65, 0, 1.70, 0.52, 3.95, 0.52, 0.70);
    colDP.box(geos, ROSE_BAND, side * 2.65, 3.88, 1.70, 0.66, 0.18, 0.66);
  }
  colDP.box(geos, TRIM_WHITE, 0, 4.25, 1.05, 6.6, 0.54, 2.65);
  colDP.box(geos, ROSE_BAND, 0, 4.58, 1.05, 6.9, 0.22, 2.85);
  colDP.box(geos, 0x2b3644, 0, 1.82, 0.06, 3.5, 3.12, 0.34);
  colDG.box(geos, 0x8fd6f8, 0, 1.72, 0.16, 2.95, 2.76, 0.08);
  colDP.box(geos, 0x2b3644, 0, 1.72, 0.21, 0.09, 2.76, 0.08);
  colDP.box(geos, 0xd8ad4a, -0.20, 1.44, 0.26, 0.07, 0.54, 0.08);
  colDP.box(geos, 0xd8ad4a, 0.20, 1.44, 0.26, 0.07, 0.54, 0.08);

  colDL.box(geos, 0xccf73a, 0, 3.30, 0.24, 3.56, 0.12, 0.10);
  colDL.box(geos, 0xffe49e, -1.72, 1.78, 0.24, 0.10, 2.92, 0.10);
  colDL.box(geos, 0xffe49e, 1.72, 1.78, 0.24, 0.10, 2.92, 0.10);

  const dSignQuad = makeAtlasQuad(5.8, 0.90, 'doorSign');
  colDP.box(geos, 0x24303e, 0, 4.32, 2.42, 6.0, 1.06, 0.12);
  colDS.add(dSignQuad, 0xffffff, 0, 4.32, 2.50, 1, 1, 1, 0, 0, 0, true);

  buckets.walkable.push(...colDW.entries);
  buckets.detailSolid.push(...colDP.entries);
  buckets.glass.push(...colDG.entries);
  buckets.glow.push(...colDL.entries);
  buckets.signage.push(...colDS.entries);

  const doorFrontXZ = localToWorldXZ(tb.doorX, tb.doorZ, tb.rotY, 0, 2.05);
  const doorPos = {
    x: +doorFrontXZ.x.toFixed(2),
    y: +sampleGroundY(mapCtx, doorFrontXZ.x, doorFrontXZ.z, doorGy).toFixed(2),
    z: +doorFrontXZ.z.toFixed(2),
  };

  // -------------------------------------------------------------------------
  // B. #11951 露天观景天台（SchoolRooftopWalkableDeck_liuzhou-8z + SchoolRooftopParapet_liuzhou-8z）
  //    北望 #11862 圆形冠环办公楼、东俯瞰 400m 跑道与南望屏山大道！0 相机穿模遮挡！
  // -------------------------------------------------------------------------
  const roofW = clamp(Number(tb.roofW) || 26.0, 18.0, 32.0);
  const roofD = clamp(Number(tb.roofD) || 9.5, 8.0, 11.5);
  const roofRotY = Number.isFinite(tb.roofRotY) ? tb.roofRotY : rotY;
  const roofSlabY = baseY + h;
  const deckTopY = +(roofSlabY + 0.30).toFixed(2);
  const apronH = 1.45;
  // 天台略北偏 0.65m 彻底避开南檐屋顶红字钢架！
  const deckXZ = localToWorldXZ(tb.roofX ?? cx, tb.roofZ ?? cz, roofRotY, 0, -0.65);

  const colDeck = createLocalCollector(deckXZ.x, deckTopY, deckXZ.z, roofRotY);
  const colParapet = createLocalCollector(deckXZ.x, deckTopY, deckXZ.z, roofRotY);
  const colRProp = createLocalCollector(deckXZ.x, deckTopY, deckXZ.z, roofRotY);
  const colRGlass = createLocalCollector(deckXZ.x, deckTopY, deckXZ.z, roofRotY);
  const colRGlow = createLocalCollector(deckXZ.x, deckTopY, deckXZ.z, roofRotY);

  colDeck.box(geos, 0xcac6bc, 0, -apronH * 0.5, 0, roofW, apronH, roofD);
  const nxTiles = 6;
  const nzTiles = 3;
  const tw = (roofW - 1.0) / nxTiles;
  const td = (roofD - 1.0) / nzTiles;
  for (let ix = 0; ix < nxTiles; ix++) {
    for (let iz = 0; iz < nzTiles; iz++) {
      const tx = -((roofW - 1.0) * 0.5) + (ix + 0.5) * tw;
      const tz = -((roofD - 1.0) * 0.5) + (iz + 0.5) * td;
      colDeck.box(geos, (ix + iz) % 2 === 0 ? 0xdad5cb : 0xd0cac0, tx, 0.015, tz, tw - 0.08, 0.03, td - 0.08);
    }
  }

  const hw = roofW * 0.5;
  const hd = roofD * 0.5;
  const wallT = 0.34;
  const wallH = 0.62;
  const fenceTopY = 1.56;
  const sides = [
    { len: roofW, x: 0, z: hd - wallT * 0.5, alongX: true },
    { len: roofW, x: 0, z: -hd + wallT * 0.5, alongX: true },
    { len: roofD - wallT * 2, x: hw - wallT * 0.5, z: 0, alongX: false },
    { len: roofD - wallT * 2, x: -hw + wallT * 0.5, z: 0, alongX: false },
  ];
  for (const s of sides) {
    const sx = s.alongX ? s.len : wallT;
    const sz = s.alongX ? wallT : s.len;
    colParapet.box(geos, 0xd8d2c6, s.x, wallH * 0.5, s.z, sx, wallH, sz);
    colParapet.box(geos, 0xeee8dc, s.x, wallH + 0.05, s.z, sx + 0.06, 0.10, sz + 0.06);
    for (const ry of [0.94, 1.25, fenceTopY]) {
      colParapet.box(geos, 0x5c6b7c, s.x, ry, s.z, s.alongX ? s.len : 0.08, 0.075, s.alongX ? 0.08 : s.len);
    }
    const postCount = Math.max(2, Math.round(s.len / 2.6));
    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount - 0.5;
      const px = s.alongX ? s.x + t * (s.len - 0.3) : s.x;
      const pz = s.alongX ? s.z : s.z + t * (s.len - 0.3);
      colParapet.box(geos, 0x485666, px, (wallH + fenceTopY) * 0.5 + 0.04, pz, 0.09, fenceTopY - wallH + 0.04, 0.09);
    }
  }

  // 天台楼梯间小屋置于西端（门朝东 +X 面向开阔天台中央，0 第三人称相机遮挡！）
  const cabW = 3.0;
  const cabD = 3.2;
  const cabH = 2.70;
  const cabX = -hw + cabW * 0.5 + 0.85;
  const cabZ = 0;
  colRProp.box(geos, 0xe8e3d8, cabX, cabH * 0.5, cabZ, cabW, cabH, cabD);
  colRProp.box(geos, ROSE_BAND, cabX, cabH + 0.14, cabZ, cabW + 0.42, 0.28, cabD + 0.42);
  colRGlass.box(geos, 0xbfe8fc, cabX, cabH + 0.32, cabZ, cabW * 0.52, 0.12, cabD * 0.52);

  const dxDoor = cabX + cabW * 0.5 + 0.04;
  colRProp.box(geos, 0x3b4856, dxDoor, 1.15, cabZ, 0.14, 2.24, 1.24);
  colRProp.box(geos, 0x4c6b86, dxDoor + 0.05, 1.12, cabZ, 0.08, 2.08, 1.04);
  colRGlow.box(geos, 0xccf73a, dxDoor + 0.08, 2.36, cabZ, 0.10, 0.12, 1.10);

  // 观景长椅（靠北缘远眺 #11862 圆形冠环！）
  for (const bx of [2.0, 8.5]) {
    const bz = -hd + 1.35;
    colRProp.box(geos, 0x3b4450, bx - 0.85, 0.24, bz, 0.12, 0.48, 0.52);
    colRProp.box(geos, 0x3b4450, bx + 0.85, 0.24, bz, 0.12, 0.48, 0.52);
    addLocalBench(group, deckXZ.x, deckTopY, deckXZ.z, roofRotY, bx, 0.52, bz, Math.PI, 2.1, '天台长椅');
    colRProp.box(geos, 0xb87640, bx, 0.48, bz, 2.1, 0.08, 0.54);
    colRProp.box(geos, 0xa86834, bx, 0.76, bz + 0.22, 2.1, 0.40, 0.08, 0.18, 0, 0);
  }

  buckets.rooftopDeck.push(...colDeck.entries);
  buckets.rooftopParapet.push(...colParapet.entries);
  buckets.detailSolid.push(...colRProp.entries);
  buckets.glass.push(...colRGlass.entries);
  buckets.glow.push(...colRGlow.entries);

  const spawnXZ = localToWorldXZ(deckXZ.x, deckXZ.z, roofRotY, 2.5, 0.6);
  const exitXZ = localToWorldXZ(deckXZ.x, deckXZ.z, roofRotY, cabX + cabW * 0.5 + 1.15, cabZ);

  return {
    doorPos,
    doorYaw: tb.rotY,
    rooftopSpawnPos: { x: +spawnXZ.x.toFixed(2), y: deckTopY, z: +spawnXZ.z.toFixed(2) },
    rooftopSpawnYaw: +(roofRotY + Math.PI).toFixed(4), // 朝北俯瞰 #11862 白色圆形冠环与校园全景！
    rooftopExitPos: { x: +exitXZ.x.toFixed(2), y: deckTopY, z: +exitXZ.z.toFixed(2) },
    rooftopExitYaw: +(roofRotY - Math.PI * 0.5).toFixed(4),
    rooftopBounds: {
      cx: +deckXZ.x.toFixed(2),
      cz: +deckXZ.z.toFixed(2),
      halfW: +(hw - 0.55).toFixed(2),
      halfD: +(hd - 0.55).toFixed(2),
      rotY: roofRotY,
      y: deckTopY,
    },
  };
}

/* ============================================================================
 * 3. 核心地标：#11862 北侧「办公综合楼」（圆形镂空屋顶冠环 + 弧形柱廊 + 右翼明黄横带）
 *    + #11949 「第二教学楼」（亮金黄竖向百叶遮阳框）
 *    + #11728 东侧白顶体育馆 + #11739 西侧双坡大风雨球馆
 *    严格对照 verified/04, 05 与 arcgis-liuzhou-8z.jpg！
 * ============================================================================ */

function buildLiuzhou8zHeroLandmarks(mapCtx, geos, buckets, treeSpots) {
  const WHITE = 0xf2f4f7;
  const TRIM = 0xfafbfd;
  const ICE_BLUE = 0xdee8f2;
  const OCHRE = 0xe5b34c;
  const AMBER_FRAME = 0xe5a624;

  // -------------------------------------------------------------------------
  // A. #11862 办公综合楼（(2071.4, 958.9), 74.9×11.8m, 标志性白色圆形镂空屋顶冠环 + 底层弧形柱廊！）
  // -------------------------------------------------------------------------
  {
    const cx = 2071.4;
    const cz = 958.9;
    const rotY = 0.0013; // local +Z 朝南正对校园中庭与第一教学楼！
    const gy = sampleGroundY(mapCtx, cx, cz, -0.42);
    const w = 74.9;
    const d = 11.8;
    const h = 18.6;

    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    const colS = createLocalCollector(cx, gy, cz, rotY);

    // 5 层白色主体（基座深裙防坡地悬空）
    col.groundedBox(geos, 0xd4cfc5, 0, 0, 0, w + 0.5, 0.55, d + 0.5, 1.4);
    col.groundedBox(geos, WHITE, 0, 0.50, 0, w, h - 0.50, d, 0.50);
    col.box(geos, TRIM, 0, h + 0.35, 0, w + 0.5, 0.72, d + 0.5);

    // 中央微凸白色幕墙主段（lx ∈ [-11, +11]）：两侧通高深蓝玻璃竖条 + 中间四层宽幅蓝灰方格玻璃（verified/04！）
    col.groundedBox(geos, TRIM, -4.0, 0.50, d * 0.5 + 0.55, 22.0, h - 0.50, 1.2, 0.50);
    colG.box(geos, 0x20527c, -12.6, 10.2, d * 0.5 + 1.22, 2.2, 13.8, 0.14);
    colG.box(geos, 0x20527c, 4.6, 10.2, d * 0.5 + 1.22, 2.2, 13.8, 0.14);
    for (let fl = 1; fl <= 4; fl++) {
      const fy = fl * 3.45 + 0.6;
      colG.box(geos, 0x356488, -4.0, fy, d * 0.5 + 1.22, 12.2, 2.25, 0.14);
      col.box(geos, TRIM, -4.0, fy + 1.28, d * 0.5 + 1.28, 12.8, 0.30, 0.22);
    }

    // 右翼（东段 lx ∈ [+7, +37]）：复刻 verified/04 & 03 标志性暖明黄外廊横带 (#e5b34c) + 白色通高竖柱！
    for (let fl = 1; fl <= 4; fl++) {
      const fy = fl * 3.55;
      const isYellow = fl === 2 || fl === 3;
      col.box(geos, isYellow ? OCHRE : WHITE, 22.0, fy + 0.45, d * 0.5 + 0.16, 29.0, 1.05, 0.34);
      colG.box(geos, 0x2e4e68, 22.0, fy + 1.85, d * 0.5 + 0.08, 28.0, 1.55, 0.12);
    }
    for (let lx = 9.0; lx <= 36.0; lx += 5.4) {
      col.groundedBox(geos, TRIM, lx, 0.50, d * 0.5 + 0.32, 0.40, h - 0.5, 0.46, 0.50);
    }

    // 左翼（西段 lx ∈ [-37, -15]）：浅米白外廊与白色通高结构竖框
    for (let fl = 1; fl <= 4; fl++) {
      const fy = fl * 3.55;
      col.box(geos, fl === 3 ? 0xf2e4c2 : WHITE, -26.0, fy + 0.45, d * 0.5 + 0.16, 21.0, 0.96, 0.34);
      colG.box(geos, 0x2e4e68, -26.0, fy + 1.85, d * 0.5 + 0.08, 20.0, 1.55, 0.12);
    }
    for (let lx = -35.0; lx <= -17.0; lx += 6.0) {
      col.groundedBox(geos, TRIM, lx, 0.50, d * 0.5 + 0.32, 0.40, h - 0.5, 0.46, 0.50);
    }
    // 北背面整排教室窗带
    for (let fl = 1; fl <= 4; fl++) {
      colG.box(geos, 0x325068, 0, fl * 3.55 + 1.5, -d * 0.5 - 0.06, w - 6.0, 1.55, 0.12);
    }

    // 标志性「白色圆形镂空屋顶冠环」（半径 10.6m，verified/04, 05 及卫片一眼辨识的核心地标！）
    const crownX = -3.5;
    const crownZ = 0.8;
    const crownBaseY = h + 0.65;
    const crownTopY = crownBaseY + 3.1;
    // 底部圆筒机房底座
    col.cyl(geos, WHITE, crownX, crownBaseY, crownZ, 7.6, 1.65, true);
    // 上下双层洁白大圆环（外径 10.6m + 内径 7.4m）
    const outerRing = new THREE.TorusGeometry(10.6, 0.36, 8, 28);
    outerRing.rotateX(Math.PI * 0.5);
    col.add(outerRing, TRIM, crownX, crownTopY, crownZ, 1, 1.15, 1, 0, 0, 0, true);
    const innerRing = new THREE.TorusGeometry(7.3, 0.28, 6, 24);
    innerRing.rotateX(Math.PI * 0.5);
    col.add(innerRing, TRIM, crownX, crownTopY, crownZ, 1, 1.1, 1, 0, 0, 0, true);
    const midRing = new THREE.TorusGeometry(9.0, 0.20, 6, 24);
    midRing.rotateX(Math.PI * 0.5);
    col.add(midRing, TRIM, crownX, crownBaseY + 1.55, crownZ, 1, 1, 1, 0, 0, 0, true);
    // 14 根圆周立柱 + 放射状屋顶镂空格栅梁
    const spokes = 14;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const rx = crownX + Math.sin(a) * 10.2;
      const rz = crownZ + Math.cos(a) * 10.2;
      col.box(geos, TRIM, rx, crownBaseY + 1.55, rz, 0.34, 3.1, 0.34, 0, a, 0);
      const bx = crownX + Math.sin(a) * 8.9;
      const bz = crownZ + Math.cos(a) * 8.9;
      col.box(geos, TRIM, bx, crownTopY, bz, 0.26, 0.38, 3.6, 0, a, 0);
    }

    // 底层「白色弧形通高柱廊」（复刻 verified/04 & 05 前景弧形廊道与「办公综合楼」！）
    const arcSegments = 8;
    for (let i = 0; i < arcSegments; i++) {
      const t0 = i / arcSegments;
      const t1 = (i + 1) / arcSegments;
      const tm = (t0 + t1) * 0.5;
      const ang0 = -0.58 + t0 * 1.18;
      const ang1 = -0.58 + t1 * 1.18;
      const angM = (ang0 + ang1) * 0.5;
      const rad = 28.0;
      const x0 = -2.0 + Math.sin(ang0) * rad;
      const z0 = -15.5 + Math.cos(ang0) * rad;
      const x1 = -2.0 + Math.sin(ang1) * rad;
      const z1 = -15.5 + Math.cos(ang1) * rad;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const segLen = Math.hypot(x1 - x0, z1 - z0) + 0.35;
      const segRot = -angM;
      // 柱廊宽檐白挑板（高 4.4m）与方柱
      col.box(geos, ICE_BLUE, mx, 4.35, mz, segLen, 1.55, 0.55, 0, segRot, 0);
      col.groundedBox(geos, TRIM, x0, 0, z0, 0.48, 4.95, 0.48, 0.80, 0, segRot, 0);
      if (i === arcSegments - 1) {
        col.groundedBox(geos, TRIM, x1, 0, z1, 0.48, 4.95, 0.48, 0.80, 0, segRot, 0);
      }
      if (i === 5) {
        // 弧廊右偏中挂「办 公 综 合 楼」牌匾（对照 verified/04 & 05！）
        const offSign = makeAtlasQuad(5.2, 0.92, 'officeSign');
        colS.add(offSign, 0xffffff, mx, 4.38, mz + 0.34, 1, 1, 1, 0, segRot, 0, true);
      }
    }

    // verified/05 办公楼前广场的大浓荫榕树
    treeSpots.push({ x: cx + 11.5, z: cz + 23.0, kind: 'camphor', scale: 1.48 });

    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }

  // -------------------------------------------------------------------------
  // B. #11949 第二教学楼（(2038.9, 988.0), 46.6×15.8m, rotY = 1.5601，标志性亮金黄百叶框！）
  // -------------------------------------------------------------------------
  {
    const cx = 2038.9;
    const cz = 988.0;
    const rotY = 1.5601; // local +X 沿南北向，local +Z 朝西，local -Z 朝东（面对办公楼中庭！）
    const gy = sampleGroundY(mapCtx, cx, cz, -0.50);
    const w = 46.6;
    const d = 15.8;
    const h = 18.5;
    const floors = 5;
    const floorH = h / floors;

    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    const colS = createLocalCollector(cx, gy, cz, rotY);

    col.groundedBox(geos, 0xd4cfc5, 0, 0, 0, w + 0.45, 0.50, d + 0.45, 1.1);
    col.groundedBox(geos, 0xf0f4f8, 0, 0.46, 0, w, h - 0.46, d, 0.45);
    col.box(geos, ICE_BLUE, 0, h + 0.32, 0, w + 0.45, 0.65, d + 0.45);

    // 冰蓝白色外框格栅 + 5 层教学窗带（verified/04 左侧！）
    for (let fl = 0; fl < floors; fl++) {
      const fy = fl * floorH;
      for (const s of [-1, 1]) {
        col.box(geos, ICE_BLUE, 0, fy + 0.16, s * (d * 0.5 + 0.16), w + 0.2, 0.28, 0.36);
        colG.box(geos, 0x335370, 0, fy + floorH * 0.56, s * (d * 0.5 + 0.06), w - 4.0, 1.65, 0.12);
      }
    }
    for (let lx = -20.0; lx <= 20.01; lx += 5.0) {
      for (const s of [-1, 1]) {
        col.groundedBox(geos, ICE_BLUE, lx, 0.46, s * (d * 0.5 + 0.22), 0.38, h - 0.4, 0.42, 0.45);
      }
    }

    // 标志性「亮金黄色 4 层立体遮阳百叶框」（#e5a624，面向东侧中庭与南侧校园，verified/04 一眼锁定！）
    const fz = -d * 0.5 - 0.55; // 东侧主中庭面
    const frameW = 9.2;
    const frameBaseY = 3.2;
    const frameH = 13.8;
    // 外方框（左右立框 + 上下横梁 + 中竖分隔）
    col.box(geos, AMBER_FRAME, -frameW * 0.5, frameBaseY + frameH * 0.5, fz, 1.05, frameH, 0.95);
    col.box(geos, AMBER_FRAME, frameW * 0.5, frameBaseY + frameH * 0.5, fz, 1.05, frameH, 0.95);
    col.box(geos, AMBER_FRAME, 0, frameBaseY + frameH - 0.48, fz, frameW + 1.05, 0.96, 0.95);
    col.box(geos, AMBER_FRAME, 0, frameBaseY + 0.48, fz, frameW + 1.05, 0.96, 0.95);
    col.box(geos, AMBER_FRAME, 0.4, frameBaseY + frameH * 0.5, fz, 0.72, frameH, 0.85);
    // 左半水平亮金百叶条 + 右半层间横格
    for (let ly = frameBaseY + 1.3; ly < frameBaseY + frameH - 1.0; ly += 0.65) {
      col.box(geos, AMBER_FRAME, -2.1, ly, fz - 0.12, 3.9, 0.14, 0.55);
    }
    for (let fl = 1; fl <= 3; fl++) {
      col.box(geos, AMBER_FRAME, 2.5, frameBaseY + fl * 3.45, fz, 4.1, 0.42, 0.85);
    }
    // 竖排「第二教学楼」标志牌（面向东侧办公楼广场，朝向 local -Z）
    const d2Quad = makeAtlasQuad(1.35, 5.2, 'secondTeachVert');
    d2Quad.rotateY(Math.PI);
    colS.add(d2Quad, 0xffffff, -frameW * 0.5, frameBaseY + 4.4, fz - 0.52, 1, 1, 1, 0, 0, 0, true);

    // 同步在南端面（朝向第一教学楼与升旗广场）加设同款明黄竖框，让全角度均可辨认！
    col.box(geos, AMBER_FRAME, -w * 0.5 - 0.42, frameBaseY + frameH * 0.5, 0, 0.78, frameH, 7.6);
    colG.box(geos, 0x304f6b, -w * 0.5 - 0.84, frameBaseY + frameH * 0.5, 0, 0.12, frameH - 2.0, 5.4);

    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }

  // -------------------------------------------------------------------------
  // C. #11728 东侧白顶大体育馆（(2201.1, 1076.8), 42.4×37.9m，卫片纯白大跨金属屋顶！）
  // -------------------------------------------------------------------------
  {
    const cx = 2201.1;
    const cz = 1076.8;
    const rotY = -0.0189;
    const gy = sampleGroundY(mapCtx, cx, cz, -1.9);
    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    col.groundedBox(geos, 0xd4cfc5, 0, 0, 0, 43.0, 0.55, 38.5, 1.0);
    col.groundedBox(geos, 0xf0f2f5, 0, 0.50, 0, 42.4, 11.2, 37.9, 0.45);
    // 卫片纯白亮面大跨双坡金属屋顶（#f6f8fa）+ 屋脊采光带
    col.gable(geos, 0xf5f7fa, 0, 11.7, 0, 43.4, 3.2, 38.9);
    col.box(geos, 0xdce4ee, 0, 14.95, 0, 43.6, 0.28, 1.2);
    // 面向 400m 跑道（西侧）高大深蓝格栅幕墙与立柱
    colG.box(geos, 0x2c5678, -21.28, 6.2, 0, 0.14, 7.2, 30.0);
    colG.box(geos, 0x2c5678, 21.28, 6.2, 0, 0.14, 5.8, 28.0);
    for (let gz = -14; gz <= 14.1; gz += 7.0) {
      col.box(geos, TRIM, -21.38, 6.2, gz, 0.34, 7.6, 0.36);
    }
    col.box(geos, 0xc86c5c, -21.45, 10.6, 0, 0.45, 0.48, 37.2);
    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }

  // -------------------------------------------------------------------------
  // D. #11739 西侧大型双跨风雨球馆/大礼堂（(1961.7, 1058.0), 71.9×45.2m，卫片灰白+暖米双大跨屋顶！）
  // -------------------------------------------------------------------------
  {
    const cx = 1961.7;
    const cz = 1058.0;
    const rotY = -1.6098; // local +X 沿南北向（71.9m），local +Z 沿东西向（45.2m）
    const gy = sampleGroundY(mapCtx, cx, cz, -1.2);
    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    // 北跨浅灰白大屋顶（#e8edf2）+ 南跨暖米白大屋顶（#e5dfd2），精准呼应卫片双色拼接！
    col.groundedBox(geos, 0xd4cfc5, 0, 0, 0, 72.4, 0.55, 45.6, 1.1);
    col.groundedBox(geos, 0xedf0f3, -18.0, 0.50, 0, 36.0, 10.2, 44.8, 0.45);
    col.gable(geos, 0xe8edf2, -18.0, 10.7, 0, 36.6, 3.0, 45.8);
    col.groundedBox(geos, 0xf2ede4, 18.0, 0.50, 0, 35.8, 9.6, 44.8, 0.45);
    col.gable(geos, 0xe5dfd2, 18.0, 10.1, 0, 36.4, 2.8, 45.8);
    // 两侧高窗带与建筑竖挺
    for (const s of [-1, 1]) {
      colG.box(geos, 0x315472, 0, 6.4, s * 22.52, 62.0, 3.4, 0.14);
      for (let lx = -28; lx <= 28.1; lx += 8.0) {
        col.box(geos, TRIM, lx, 5.4, s * 22.62, 0.42, 9.8, 0.42);
      }
    }
    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }
}

/* ============================================================================
 * 4. 其余 7 栋实测校园建筑（全面使用 SchoolBuildingKit.js 广西外廊/礼堂原型，0 灰平板盒！）
 * ============================================================================ */

function buildLiuzhou8zRemainingBuildings(mapCtx, geos, buckets) {
  const emit = { solid: buckets.supportBldgs, glass: buckets.glass, boxGeo: geos.box };
  const pal8zTeach = {
    ...CAMPUS_PALETTES.gxustAcademic,
    wall: 0xf2f4f6,
    trim: 0xfafbfc,
    accent: 0xc86c5c,
    parapet: 0xe8eaed,
  };
  const pal8zBlue = {
    ...CAMPUS_PALETTES.liutieCreamBlue,
    wall: 0xf0f3f7,
    accent: 0x3e6f9e,
  };
  const pal8zHall = {
    ...CAMPUS_PALETTES.campusHallModern,
    wall: 0xf2f4f6,
    accent: 0xc86c5c,
  };

  // 1) #11950 中排教学楼（紧邻第一教学楼北侧，白墙 + 赤陶玫瑰粉外廊饰带）
  emitGalleryTeachingBlock(emit, {
    cx: 2040.9, cz: 1042.9, baseY: sampleGroundY(mapCtx, 2040.9, 1042.9, -1.3),
    w: 47.6, d: 11.3, h: 18.0, rotY: -0.0294, floors: 5, slopeSkirt: 1.1,
    palette: pal8zTeach, entranceSide: 1, hasEntrance: true, hasStairwell: true,
  });

  // 2) #11861 中心庭院阶梯教室/实验楼
  emitCampusHallOrLab(emit, {
    cx: 2042.9, cz: 1019.4, baseY: sampleGroundY(mapCtx, 2042.9, 1019.4, -0.9),
    w: 24.3, d: 16.4, h: 14.0, rotY: -0.0329, floors: 4, slopeSkirt: 1.1,
    palette: pal8zBlue, entranceSide: 1, hasEntrance: true, hasLouvers: true,
  });

  // 3) #11741 东北 L 型科教/艺体楼（拆成两翼 + 卫片清晰的屋顶小花园绿坪！）
  {
    const cx = 2099.4, cz = 983.7, rotY = -0.0784;
    const gy = sampleGroundY(mapCtx, cx, cz, -0.4);
    const wingA = localToWorldXZ(cx, cz, rotY, 0, -12.0);
    const wingB = localToWorldXZ(cx, cz, rotY, 22.0, 6.5);
    emitGalleryTeachingBlock(emit, {
      cx: wingA.x, cz: wingA.z, baseY: gy, w: 58.0, d: 13.5, h: 16.0, rotY,
      floors: 4, slopeSkirt: 1.2, palette: pal8zBlue, entranceSide: 1, hasEntrance: true, hasStairwell: true,
    });
    emitGalleryTeachingBlock(emit, {
      cx: wingB.x, cz: wingB.z, baseY: gy, w: 25.0, d: 14.0, h: 13.5, rotY: rotY + Math.PI * 0.5,
      floors: 4, slopeSkirt: 1.2, palette: pal8zBlue, entranceSide: 1, hasEntrance: false, hasStairwell: false,
    });
    // 卫片右侧暖陶土色屋顶露台花园（2124, 986）
    const garden = createLocalCollector(wingB.x, gy + 13.6, wingB.z, rotY);
    garden.box(geos, 0xc8a472, 0, 0.12, 0, 12.0, 0.24, 21.0);
    garden.box(geos, 0x5c8b44, 0, 0.30, 0, 7.6, 0.20, 14.5);
    buckets.supportBldgs.push(...garden.entries);
  }

  // 4) #11955 & #11954 西北回字形教学综合楼群（北翼 + 南翼 + 东西连廊，围合真实卫片中庭天井！）
  {
    const nGy = sampleGroundY(mapCtx, 1980.6, 976.2, -0.7);
    const sGy = sampleGroundY(mapCtx, 1979.6, 995.3, -0.7);
    emitGalleryTeachingBlock(emit, {
      cx: 1980.6, cz: 970.2, baseY: nGy, w: 62.0, d: 12.2, h: 18.0, rotY: -0.04,
      floors: 5, slopeSkirt: 1.1, palette: pal8zBlue, entranceSide: 1, hasEntrance: true, hasStairwell: true,
    });
    emitGalleryTeachingBlock(emit, {
      cx: 1979.6, cz: 1002.2, baseY: sGy, w: 63.0, d: 12.2, h: 18.0, rotY: -0.04,
      floors: 5, slopeSkirt: 1.1, palette: pal8zBlue, entranceSide: -1, hasEntrance: true, hasStairwell: true,
    });
    for (const sx of [-24.8, 24.8]) {
      const p = localToWorldXZ(1980.1, 986.2, -0.04, sx, 0);
      emitGalleryTeachingBlock(emit, {
        cx: p.x, cz: p.z, baseY: nGy, w: 20.5, d: 11.2, h: 18.0, rotY: -0.04 + Math.PI * 0.5,
        floors: 5, slopeSkirt: 1.1, palette: pal8zBlue, entranceSide: sx < 0 ? 1 : -1, hasEntrance: false, hasStairwell: false,
      });
    }
  }

  // 5) #11857 西侧红顶体育附楼（卫片清晰暖红陶双坡顶！）+ #11953 侧翼连廊
  {
    const gy = sampleGroundY(mapCtx, 1893.2, 1065.3, -0.6);
    emitCampusHallOrLab(emit, {
      cx: 1893.2, cz: 1065.3, baseY: gy, w: 32.1, d: 18.8, h: 9.2, rotY: -1.6051,
      floors: 2, slopeSkirt: 1.1, palette: pal8zHall, entranceSide: 1, hasEntrance: true, hasLouvers: true,
    });
    const roofCol = createLocalCollector(1893.2, gy + 9.4, 1065.3, -1.6051);
    roofCol.gable(geos, 0xb84c3a, 0, 0, 0, 32.8, 2.4, 19.4);
    buckets.supportBldgs.push(...roofCol.entries);
  }
  emitGalleryTeachingBlock(emit, {
    cx: 1990.3, cz: 1044.6, baseY: sampleGroundY(mapCtx, 1990.3, 1044.6, -1.3),
    w: 23.1, d: 9.1, h: 8.2, rotY: 1.5531, floors: 2, slopeSkirt: 1.0,
    palette: pal8zTeach, entranceSide: 1, hasEntrance: true, hasStairwell: false,
  });
}

/* ============================================================================
 * 5. 运动场群（东 400m 红跑道+红白护栏 + 西北绿茵场 + 南篮球场 + 西网球场）
 *    + 半圆形礼仪升旗广场、校训石与校园广播塔
 * ============================================================================ */

function buildLiuzhou8zSportsAndPlazas(mapCtx, school, geos, buckets, treeSpots) {
  // 1) 东侧标准 400m 红塑胶田径场与足球场（(2129.0, 1115.0), rotY = 1.493）
  {
    const trX = 2129.0;
    const trZ = 1115.0;
    const trRot = 1.493;
    let trMaxY = sampleGroundY(mapCtx, trX, trZ, -1.85);
    for (const lx of [-72, 0, 72]) {
      for (const lz of [-38, 0, 38]) {
        const p = localToWorldXZ(trX, trZ, trRot, lx, lz);
        trMaxY = Math.max(trMaxY, sampleGroundY(mapCtx, p.x, p.z, trMaxY));
      }
    }
    const trY = trMaxY + 0.08;
    const colTrW = createLocalCollector(trX, trY, trZ, trRot);
    const colTrP = createLocalCollector(trX, trY, trZ, trRot);

    const TRACK_RED = 0xa84739;
    const PITCH_GREEN = 0x6b944e;
    const PITCH_STRIPE = 0x76a156;

    colTrW.groundedBox(geos, TRACK_RED, 0, 0.02, 0, 82.0, 0.12, 90.0, 1.0);
    colTrW.cyl(geos, TRACK_RED, -41.0, -0.82, 0, 45.0, 0.96, true);
    colTrW.cyl(geos, TRACK_RED, 41.0, -0.82, 0, 45.0, 0.96, true);
    colTrW.box(geos, PITCH_GREEN, 0, 0.16, 0, 82.0, 0.06, 66.0);
    colTrW.cyl(geos, PITCH_GREEN, -41.0, 0.13, 0, 33.0, 0.06, true);
    colTrW.cyl(geos, PITCH_GREEN, 41.0, 0.13, 0, 33.0, 0.06, true);
    for (let i = -3; i <= 3; i++) {
      if (i % 2 === 0) colTrW.box(geos, PITCH_STRIPE, i * 11.2, 0.195, 0, 10.6, 0.02, 64.0);
    }
    for (const lz of [-43.5, -39.0, -34.5, 34.5, 39.0, 43.5]) {
      colTrW.box(geos, 0xf2f4f6, 0, 0.175, lz, 82.0, 0.02, 0.18);
    }
    colTrW.box(geos, 0xf4f6f8, 0, 0.21, 0, 0.22, 0.02, 64.0);
    colTrW.add(geos.torus, 0xf4f6f8, 0, 0.22, 0, 9.0, 0.08, 9.0);
    // 南北足球门
    for (const gx of [-47.0, 47.0]) {
      colTrP.box(geos, 0xf2f4f6, gx, 1.22, -3.66, 0.12, 2.44, 0.12);
      colTrP.box(geos, 0xf2f4f6, gx, 1.22, 3.66, 0.12, 2.44, 0.12);
      colTrP.box(geos, 0xf2f4f6, gx, 2.44, 0, 0.12, 0.12, 7.44);
    }
    // verified/03 标志性操场西缘银钢+红白相间宣传护栏（localZ = +45.8 = 西缘面向升旗广场，中间留 10m 进场口！）
    for (const [x0, x1] of [[-46, -6], [6, 46]]) {
      const midX = (x0 + x1) * 0.5;
      const len = x1 - x0;
      colTrP.box(geos, 0xd8dfe6, midX, 1.05, 45.8, len, 0.08, 0.08);
      colTrP.box(geos, 0xd8dfe6, midX, 0.18, 45.8, len, 0.08, 0.08);
      for (let rx = x0; rx <= x1 + 0.1; rx += 4.0) {
        colTrP.groundedBox(geos, 0x9aa4ae, rx, 0.08, 45.8, 0.09, 1.02, 0.09, 0.45);
        if (rx < x1 - 1.0) {
          const isRed = Math.round(rx / 4) % 2 === 0;
          colTrP.box(geos, isRed ? 0xc82b24 : 0xcbb692, rx + 2.0, 0.62, 45.8, 3.6, 0.72, 0.05);
        }
      }
    }

    buckets.walkable.push(...colTrW.entries);
    buckets.detailSolid.push(...colTrP.entries);
  }

  // 2) 西北 7 人制真草足球场（卫片左上鲜绿草坪 (1909.0, 995.2), 82×50m）
  {
    const fx = 1909.0;
    const fz = 995.2;
    const fRot = -0.116;
    const fy = sampleGroundY(mapCtx, fx, fz, -0.75) + 0.08;
    const cW = createLocalCollector(fx, fy, fz, fRot);
    const cP = createLocalCollector(fx, fy, fz, fRot);
    cW.groundedBox(geos, 0x45883e, 0, 0.02, 0, 50.0, 0.10, 80.0, 0.90);
    for (let iz = -3; iz <= 3; iz++) {
      if (iz % 2 === 0) cW.box(geos, 0x4f9646, 0, 0.13, iz * 11.0, 48.0, 0.02, 10.2);
    }
    cW.box(geos, 0xf2f4f6, 0, 0.15, 0, 46.0, 0.02, 0.18);
    cW.add(geos.torus, 0xf2f4f6, 0, 0.16, 0, 6.2, 0.06, 6.2);
    for (const gz of [-36.5, 36.5]) {
      cP.box(geos, 0xf2f4f6, -2.5, 1.05, gz, 0.10, 2.1, 0.10);
      cP.box(geos, 0xf2f4f6, 2.5, 1.05, gz, 0.10, 2.1, 0.10);
      cP.box(geos, 0xf2f4f6, 0, 2.1, gz, 5.1, 0.10, 0.10);
    }
    buckets.walkable.push(...cW.entries);
    buckets.detailSolid.push(...cP.entries);
  }

  // 3) 南侧 2 片红塑胶篮球场 + 西侧 2 片深绿网球场（严格对齐卫片！）
  const bballCourts = [
    { cx: 2041.2, cz: 1172.3, rotY: 1.466 },
    { cx: 2057.7, cz: 1173.4, rotY: 1.466 },
  ];
  for (const ct of bballCourts) {
    const cy = sampleGroundY(mapCtx, ct.cx, ct.cz, -1.9) + 0.08;
    const cW = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    const cP = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    cW.groundedBox(geos, 0xd4cfc5, 0, 0.02, 0, 27.4, 0.10, 14.9, 0.85);
    cW.box(geos, 0xc8634a, 0, 0.135, 0, 25.0, 0.03, 12.8);
    cW.box(geos, 0xf4f6f8, 0, 0.155, 0, 0.14, 0.015, 12.8);
    for (const side of [-1, 1]) {
      cP.cyl(geos, 0x3a4858, side * 13.0, 0.12, 0, 0.08, 3.35);
      cP.box(geos, 0xf2f4f6, side * 12.2, 3.22, 0, 0.08, 1.05, 1.75);
    }
    buckets.walkable.push(...cW.entries);
    buckets.detailSolid.push(...cP.entries);
  }

  const tennisCourts = [
    { cx: 1980.7, cz: 1077.2, rotY: 1.53 },
    { cx: 1999.5, cz: 1077.8, rotY: -1.612 },
  ];
  for (const ct of tennisCourts) {
    const cy = sampleGroundY(mapCtx, ct.cx, ct.cz, -1.5) + 0.08;
    const cW = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    const cP = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    cW.groundedBox(geos, 0x3c5246, 0, 0.02, 0, 24.4, 0.10, 12.3, 0.85);
    cW.box(geos, 0x2f6c4f, 0, 0.135, 0, 22.0, 0.03, 10.4);
    cW.box(geos, 0xf4f6f8, 0, 0.155, 0, 0.14, 0.015, 10.4);
    cP.box(geos, 0xd8dfe6, 0, 0.62, 0, 0.06, 0.92, 10.8);
    buckets.walkable.push(...cW.entries);
    buckets.detailSolid.push(...cP.entries);
  }

  // 4) 中心礼仪升旗广场（(2042.0, 1112.0) 位于 #11951 第一教学楼正南，卫片清晰可见半圆形几何石坪！）
  const pl = school?.plazaAnchor || { x: 2042.0, z: 1112.0, rotY: 0 };
  let plMaxY = sampleGroundY(mapCtx, pl.x, pl.z, -1.78);
  for (const ox of [-22, 0, 22]) {
    for (const oz of [-18, 0, 24]) {
      plMaxY = Math.max(plMaxY, sampleGroundY(mapCtx, pl.x + ox, pl.z + oz, plMaxY));
    }
  }
  const plY = plMaxY + 0.08;
  const colPlW = createLocalCollector(pl.x, plY, pl.z, 0);
  const colPlD = createLocalCollector(pl.x, plY, pl.z, 0);
  const colPlS = createLocalCollector(pl.x, plY, pl.z, 0);

  // 开阔浅暖灰花岗岩礼仪广场 + 卫片标志性半圆形同心圆环地铺
  colPlW.groundedBox(geos, 0xd6d2c8, 0, 0.02, 4.0, 46.0, 0.10, 52.0, 0.90);
  colPlW.cyl(geos, 0xc0bbb0, -2.0, 0.125, -8.5, 13.5, 0.035, true);
  colPlW.cyl(geos, 0xdcd8ce, -2.0, 0.145, -8.5, 9.8, 0.03, true);
  colPlW.cyl(geos, 0xa8a49c, -2.0, 0.160, -8.5, 5.2, 0.03, true);

  // 升旗台与 16m 国旗杆（verified/02 & 03 正立于第一教学楼正前方！）
  const flagLx = -2.0;
  const flagLz = -8.5;
  colPlW.groundedBox(geos, 0xddd9d0, flagLx, 0.12, flagLz, 5.4, 0.34, 5.4, 0.65);
  colPlD.cyl(geos, 0x9aa2aa, flagLx, 0.46, flagLz, 0.32, 0.24, true);
  colPlD.add(geos.taperedPole, 0xdce4ec, flagLx, 0.46 + 8.0, flagLz, 0.12, 16.0, 0.12);
  colPlD.sphere(geos, 0xe8be46, flagLx, 0.46 + 16.15, flagLz, 0.30);

  // 校训景石（求真笃学 · 知行合一，置于广场西缘绿带前不挡主轴视线）
  const msLx = -16.5;
  const msLz = 12.0;
  colPlD.groundedBox(geos, 0xb8b2a6, msLx, 0.10, msLz, 5.2, 0.48, 2.0, 0.65);
  colPlD.box(geos, 0xd4cec2, msLx, 1.55, msLz, 4.4, 2.15, 0.86);
  colPlD.box(geos, 0xe4dfd4, msLx, 2.68, msLz, 4.55, 0.22, 0.96);
  const msQuad = makeAtlasQuad(4.1, 1.55, 'mottoStone');
  colPlS.add(msQuad, 0xffffff, msLx, 1.58, msLz + 0.46, 1, 1, 1, 0, 0, 0, true);

  // 校园广播塔（距大道边缘安全距离，触发全校广播脉冲光环）
  const paLx = 15.5;
  const paLz = -10.0;
  colPlD.groundedBox(geos, 0x86909c, paLx, 0.10, paLz, 0.72, 0.52, 0.72, 0.60);
  colPlD.add(geos.taperedPole, 0xd2dae2, paLx, 0.60 + 4.4, paLz, 0.10, 8.8, 0.10);
  colPlD.box(geos, 0x455364, paLx, 9.1, paLz, 1.26, 0.10, 0.10);
  for (const side of [-1, 1]) {
    colPlD.add(geos.coneHorn, 0xeaf0f5, paLx + side * 0.60, 9.14, paLz + 0.22, 0.26, 0.64, 0.26, Math.PI * 0.56, side * 0.36, 0);
  }

  // 北侧办公楼中庭石铺广场（(2066, 988)，连接 #11862 办公综合楼与 #11949 第二教学楼，verified/04 & 05！）
  const northPlY = sampleGroundY(mapCtx, 2066, 992, -0.55) + 0.08;
  const colNP = createLocalCollector(2066, northPlY, 992, 0);
  colNP.groundedBox(geos, 0xd9d5cc, 0, 0.02, 0, 38.0, 0.10, 42.0, 0.95);

  buckets.walkable.push(...colPlW.entries, ...colNP.entries);
  buckets.detailSolid.push(...colPlD.entries);
  buckets.signage.push(...colPlS.entries);

  // verified/01 & 03 第一教学楼南侧林荫树列与西侧庭院绿树
  treeSpots.push(
    { x: 2016, z: 1118, kind: 'camphor', scale: 1.24 },
    { x: 2015, z: 1138, kind: 'camphor', scale: 1.28 },
    { x: 2016, z: 1158, kind: 'bauhinia', scale: 1.15 },
    { x: 2016, z: 1185, kind: 'camphor', scale: 1.22 },
    { x: 2070, z: 1106, kind: 'camphor', scale: 1.15 },
    { x: 2072, z: 1132, kind: 'camphor', scale: 1.12 },
    { x: 2072, z: 1154, kind: 'camphor', scale: 1.12 },
    { x: 2096, z: 1020, kind: 'camphor', scale: 1.26 },
    { x: 2140, z: 1016, kind: 'camphor', scale: 1.32 },
    { x: 2168, z: 1022, kind: 'camphor', scale: 1.28 },
    { x: 1938, z: 1002, kind: 'bauhinia', scale: 1.16 }
  );

  return {
    plazaPos: { x: pl.x, y: +(plY + 0.18).toFixed(2), z: pl.z },
    flagAnchor: { x: pl.x + flagLx, y: plY + 0.46 + 14.85, z: pl.z + flagLz, rotY: 0.35 },
    paSpeakerPos: { x: pl.x + paLx, y: plY + 9.1, z: pl.z + paLz },
  };
}

/* ============================================================================
 * 6. 38 顶点闭合 3D 校园围墙（南正大门无缝咬合、东次门精准留口）
 * ============================================================================ */

function buildLiuzhou8zPerimeterWall(mapCtx, geos, buckets) {
  const gateGaps = [
    { x: 2068.0, z: 1214.6, r: 28.0 }, // 南正大门 + 左右各 16.2m 无缝围墙段（绝不重叠！）
    { x: 2235.1, z: 1056.5, r: 5.2 },  // 东次门
  ];
  const inGap = (x, z) => {
    for (const g of gateGaps) {
      if (Math.hypot(x - g.x, z - g.z) < g.r) return true;
    }
    return false;
  };

  const col = createLocalCollector(0, 0, 0, 0);
  const colFence = createLocalCollector(0, 0, 0, 0);
  for (let i = 0; i < LIUZHOU8Z_RING.length; i++) {
    const [x1, z1] = LIUZHOU8Z_RING[i];
    const [x2, z2] = LIUZHOU8Z_RING[(i + 1) % LIUZHOU8Z_RING.length];
    const dist = Math.hypot(x2 - x1, z2 - z1);
    if (dist < 1.5) continue;
    const steps = Math.max(1, Math.round(dist / 7.5));
    const ang = Math.atan2(x2 - x1, z2 - z1);
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const mx = x1 + (x2 - x1) * ((t0 + t1) * 0.5);
      const mz = z1 + (z2 - z1) * ((t0 + t1) * 0.5);
      if (inGap(mx, mz)) continue;
      const segLen = dist / steps;
      const gy = sampleGroundY(mapCtx, mx, mz, -1.5);
      col.groundedBox(geos, 0xe8e2d6, mx, gy, mz, 0.36, 1.05, segLen, 0.80, 0, ang, 0);
      colFence.box(geos, 0x344250, mx, gy + 2.25, mz, 0.08, 0.08, segLen, 0, ang, 0);
      colFence.box(geos, 0x344250, mx, gy + 1.55, mz, 0.06, 0.06, segLen, 0, ang, 0);
      const px = x1 + (x2 - x1) * t0;
      const pz = z1 + (z2 - z1) * t0;
      if (!inGap(px, pz)) {
        const pgy = sampleGroundY(mapCtx, px, pz, gy);
        col.groundedBox(geos, 0xe2e5e9, px, pgy, pz, 0.48, 2.45, 0.48, 0.80, 0, ang, 0);
      }
    }
  }
  buckets.detailSolid.push(...col.entries);
  buckets.perimeterFence.push(...colFence.entries);
}

/* ============================================================================
 * 7. 实例化校园香樟与柳州洋紫荆树群（3 个 InstancedMesh）
 * ============================================================================ */

function buildLiuzhou8zInstancedTrees(mapCtx, treeSpots, mats) {
  const group = new THREE.Group();
  group.name = 'Liuzhou8zInstancedTrees';
  if (!treeSpots.length) return group;

  const camphors = treeSpots.filter((t) => t.kind !== 'bauhinia');
  const bauhinias = treeSpots.filter((t) => t.kind === 'bauhinia');

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 3.6, 6);
  trunkGeo.translate(0, 1.8, 0);
  const crownGeo = new THREE.DodecahedronGeometry(2.55, 1);
  crownGeo.scale(1.12, 0.78, 1.12);
  crownGeo.translate(0, 4.85, 0);

  const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunkMat, treeSpots.length);
  trunks.name = 'Liuzhou8z_TreeTrunksInst';
  trunks.userData.walkable = false;
  trunks.userData.obstacle = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    const gy = sampleGroundY(mapCtx, t.x, t.z, -1.6);
    const sc = t.scale || 1.0;
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, i * 1.27, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  group.add(trunks);

  const mountCrowns = (list, mat, name, isPink) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(crownGeo, mat, list.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.walkable = false;
    mesh.userData.obstacle = false;
    const col = new THREE.Color();
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const gy = sampleGroundY(mapCtx, t.x, t.z, -1.6);
      const sc = t.scale || 1.0;
      dummy.position.set(t.x, gy, t.z);
      dummy.rotation.set(0, i * 0.93, 0);
      dummy.scale.set(sc, sc * (0.92 + (i % 3) * 0.08), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (isPink) {
        col.setHSL(0.90 + (i % 3) * 0.015, 0.56, 0.72 + (i % 2) * 0.05);
      } else {
        col.setHSL(0.32 + (i % 4) * 0.015, 0.36, 0.35 + (i % 3) * 0.04);
      }
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  mountCrowns(camphors, mats.foliageCamphorMat, 'Liuzhou8z_CamphorCrownsInst', false);
  mountCrowns(bauhinias, mats.foliageBauhiniaMat, 'Liuzhou8z_BauhiniaCrownsInst', true);
  return group;
}

/* ============================================================================
 * 8. 主工厂：createLiuzhou8zCampus
 * ============================================================================ */

export function createLiuzhou8zCampus({ mapCtx = null, school } = {}) {
  const group = new THREE.Group();
  group.name = 'PublicSchoolCampus_liuzhou-8z';

  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'SchoolSilhouette_liuzhou-8z';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'SchoolDetail_liuzhou-8z';

  group.add(silhouetteGroup, detailGroup);

  const geos = getLiuzhou8zGeos();
  const mats = getLiuzhou8zMaterials();

  const buckets = {
    silhouetteSolid: [],
    supportBldgs: [],
    walkable: [],
    rooftopDeck: [],
    rooftopParapet: [],
    detailSolid: [],
    perimeterFence: [],
    glass: [],
    glow: [],
    gateSign: [],
    signage: [],
  };

  const treeSpots = [];

  const gateRes = buildLiuzhou8zGates(mapCtx, school, geos, buckets, treeSpots);
  const tbRes = buildLiuzhou8zFirstTeaching11951(mapCtx, school, geos, buckets, group);
  buildLiuzhou8zHeroLandmarks(mapCtx, geos, buckets, treeSpots);
  buildLiuzhou8zRemainingBuildings(mapCtx, geos, buckets);
  const plazaRes = buildLiuzhou8zSportsAndPlazas(mapCtx, school, geos, buckets, treeSpots);
  buildLiuzhou8zPerimeterWall(mapCtx, geos, buckets);

  function mountMerged(parent, entries, mat, name, opts = {}) {
    if (!entries || entries.length === 0) return null;
    if (opts.keepUv) {
      for (const e of entries) {
        e.keepUv = true;
        e.bakeVertexColor = false;
      }
    }
    const mergedGeo = mergeWithVertexColors(entries, { name: `${name}_Geo` });
    disposeTempGeos(entries);
    if (!mergedGeo) return null;
    const mesh = new THREE.Mesh(mergedGeo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) mesh.userData.skipAnimeOutline = true;
    parent.add(mesh);
    return mesh;
  }

  mountMerged(silhouetteGroup, buckets.silhouetteSolid, mats.solidMat, 'Liuzhou8z_SilhouetteGatesAndHeroes', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.supportBldgs, mats.solidMat, 'Liuzhou8z_CampusSupportBuildings', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.gateSign, mats.roofSignMat, 'Liuzhou8z_RoofRedSignMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true, keepUv: true,
  });
  mountMerged(silhouetteGroup, buckets.signage, mats.signMat, 'Liuzhou8z_SignageAtlasMesh', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: false, keepUv: true,
  });

  mountMerged(detailGroup, buckets.walkable, mats.walkableMat, 'Liuzhou8z_WalkableGroundAndSports', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopDeck, mats.walkableMat, 'SchoolRooftopWalkableDeck_liuzhou-8z', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopParapet, mats.solidMat, 'SchoolRooftopParapet_liuzhou-8z', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.detailSolid, mats.solidMat, 'Liuzhou8z_CampusDetailProps', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(detailGroup, buckets.perimeterFence, mats.solidMat, 'Liuzhou8z_PerimeterFenceRails', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.glass, mats.glassMat, 'Liuzhou8z_GlassCurtains', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.glow, mats.glowMat, 'Liuzhou8z_NightGlowAccents', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });

  const treesGroup = buildLiuzhou8zInstancedTrees(mapCtx, treeSpots, mats);
  detailGroup.add(treesGroup);

  // 动态件 1：迎风飘扬五星红旗（第一教学楼前 16m 国旗杆）
  const flagPivot = new THREE.Group();
  flagPivot.name = 'SchoolFlagPivot_liuzhou-8z';
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = 'SchoolFlagMesh_liuzhou-8z';
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  detailGroup.add(flagPivot);

  // 动态件 2：校园广播声波脉冲光环
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = 'SchoolPaPulseRing_liuzhou-8z';
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(paPulseRing);

  // 校区边界范围（<= 700m 距离裁剪，0 远景 GPU 开销！）
  const bboxMinX = 1875, bboxMaxX = 2245, bboxMinZ = 940, bboxMaxZ = 1235;
  let elapsed = 0;
  let lastNight = -1;
  let pulseTimer = 0;

  function triggerBroadcastPulse(durationSec = 9.0) {
    pulseTimer = Math.max(pulseTimer, durationSec);
    return true;
  }

  function update(dt = 0.016, nightFactor = 0, cameraPos = null, isBroadcastActive = false) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    elapsed += safeDt;
    const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);

    if (Math.abs(nf - lastNight) > 0.01) {
      lastNight = nf;
      mats.solidMat.emissiveIntensity = 0.20 * (1 - nf * 0.72);
      mats.glowMat.emissiveIntensity = 0.35 + nf * 1.45;
      mats.signMat.emissiveIntensity = 0.08 + nf * 0.50;
      mats.roofSignMat.emissiveIntensity = 0.16 + nf * 0.68;
    }

    let visible = true;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      const dx = cameraPos.x < bboxMinX ? bboxMinX - cameraPos.x : cameraPos.x > bboxMaxX ? cameraPos.x - bboxMaxX : 0;
      const dz = cameraPos.z < bboxMinZ ? bboxMinZ - cameraPos.z : cameraPos.z > bboxMaxZ ? cameraPos.z - bboxMaxZ : 0;
      const edgeDist = Math.hypot(dx, dz);
      visible = edgeDist <= 700;
    }

    group.visible = visible;
    silhouetteGroup.visible = visible;
    detailGroup.visible = visible;

    if (visible) {
      const phase = elapsed * 2.1;
      flagPivot.rotation.y = plazaRes.flagAnchor.rotY + Math.sin(phase) * 0.16 + Math.sin(phase * 2.3) * 0.05;
      flagMesh.rotation.z = Math.sin(phase * 1.6) * 0.035;

      const pulsing = Boolean(isBroadcastActive) || pulseTimer > 0;
      if (pulseTimer > 0) pulseTimer = Math.max(0, pulseTimer - safeDt);
      if (pulsing) {
        paPulseRing.visible = true;
        const p = (elapsed * 1.45) % 1.0;
        const s = 0.7 + p * 4.5;
        paPulseRing.scale.set(s, s, s);
        paPulseRing.rotation.x = Math.sin(elapsed * 2.4) * 0.28;
        paPulseRing.rotation.z = Math.cos(elapsed * 1.9) * 0.28;
      } else if (paPulseRing.visible) {
        paPulseRing.visible = false;
      }
    } else if (pulseTimer > 0) {
      pulseTimer = Math.max(0, pulseTimer - safeDt);
    }
  }

  const meta = {
    id: school?.id || 'liuzhou-8z',
    districtId: school?.districtId || 'school_002',
    name: school?.name || '柳州市第八中学',
    shortName: school?.shortName || '柳州八中',
    englishName: school?.englishName || 'LIUZHOU NO.8 MIDDLE SCHOOL',
    tier: school?.tier || 'middle_school',
    district: school?.district || '鱼峰区',
    crafted: true,
    flagship: true,
    gateStyle: 'liuzhou-8z-1to1',
    motto: school?.motto || '求真笃学，知行合一',
    founded: school?.founded || '1963年',
    landmarkTag: school?.landmarkTag || '双翼悬挑南大门 · 屋顶红字教学楼 · 圆形冠环办公楼',
    trivia: school?.trivia || '',
    palette: school?.palette || {},
    gatePos: gateRes.gatePos,
    gateYaw: gateRes.gateYaw,
    teleportPos: gateRes.teleportPos,
    teleportYaw: gateRes.teleportYaw,
    eastGatePos: gateRes.eastGatePos,
    eastGateYaw: gateRes.eastGateYaw,
    plazaPos: plazaRes.plazaPos,
    paSpeakerPos: plazaRes.paSpeakerPos,
    doorPos: tbRes.doorPos,
    doorYaw: tbRes.doorYaw,
    rooftopSpawnPos: tbRes.rooftopSpawnPos,
    rooftopSpawnYaw: tbRes.rooftopSpawnYaw,
    rooftopExitPos: tbRes.rooftopExitPos,
    rooftopExitYaw: tbRes.rooftopExitYaw,
    rooftopBounds: tbRes.rooftopBounds,
  };

  const assetMetrics = measureAsset(group);

  return {
    id: meta.id,
    group,
    meta,
    update,
    triggerBroadcastPulse,
    metrics: assetMetrics,
    stats: assetMetrics,
    dispose() {
      safeDisposeInstance(group, { removeFromParent: true });
    },
  };
}
