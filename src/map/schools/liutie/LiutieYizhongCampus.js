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
  LIUTIE_ATLAS_UV,
  getLiutieGateSignTexture,
  getLiutieSignageAtlasTexture,
} from './LiutieTextures.js';
import {
  CAMPUS_PALETTES,
  emitGalleryTeachingBlock,
  emitDormitoryBlock,
  emitCampusHallOrLab,
} from '../SchoolBuildingKit.js';

/**
 * 柳州铁一中学（城站校区）1:1 零造假实景校园构建器（LiutieYizhongCampus.js）
 *
 * 严格对照 docs/references/schools/liutie-yizhong/arcgis-liutie-yizhong.jpg、
 * arcgis-liutie-grid.png、LIUTIE_SURVEY.md 与 verified/01–10 全部 10 张城站校区实拍照片 1:1 精雕：
 * - 北大门（城站路 391 号）：米白分缝石板双峰三拱正门（ExtrudeGeometry 真实猫耳双峰拱顶 + 两侧半圆人行小拱门）
 *   + 黑色立体钢桁架与金色行书「柳州铁一中」+ 10 瓣不锈钢花瓣托座 + 镜面不锈钢经纬地球仪 + 避雷针尖（8.6m×9.2m 畅通车道）
 * - 东门（次要侧门）：朴素砖石门柱 + 值班小亭 + 8.5m 敞开通道（绝不复制第二座地球仪门）
 * - #3390 南侧现代白柱长廊综合教学楼（可玩主楼 + 18.2m 实景露天观景天台）：通高白色方柱、高低错落悬挑屋顶白格栅、
 *   深灰内退墙体、中央双层玻璃中庭与天蓝色操场挡墙
 * - 1950 年代历史灵魂「铁一红色精神园」：东侧三排平行红砖红瓦双坡平房（#15115/#15195/#15193）与桂花香樟庭院
 * - #3405 经典蓝饰白砖「教学楼」（U 形双翼围合内院 + 半圆柱楼梯塔 + 竖排金字「教学楼」+ 中心大草坪/碧蓝圆池/双镜面球/银翼雕塑）
 * - #3387 西侧「办公楼」（白竖纹塔楼 + 深蓝玻璃竖带 + 钴蓝配楼 + 橙红波浪花池阳台 + 爱因斯坦铜像大道）
 * - #3560 亮天蓝顶风雨体育馆 + #3741 蓝白阶梯看台 + #3699 弧角楼 + 全校其余 10 栋实测教学/宿舍/礼堂建筑
 * - 标准 400m 红塑胶跑道 + 足球场 + 7 片绿红篮球场 + 西侧 28m 圆形石坪 + 46 顶点校园围墙与浓荫大榕树/香樟
 * - 严格性能预算：<= 22 可见网格（实际 16 常驻），0 动态光源，0 NaN 顶点，支持距离裁剪与红旗/广播脉冲动画。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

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

  function groundedBox(geos, colorHex, lx, yBase, lz, w, h, d, skirt = 0.80, rx = 0, ry = 0, rz = 0) {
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
  const uv = LIUTIE_ATLAS_UV[slotKey];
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

function getLiutieGeos() {
  return getOrCreateCached(PROTO_CACHE, 'liutieHeroGeos', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
    const cyl16 = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
    const taperedPole = new THREE.CylinderGeometry(0.40, 1.0, 1.0, 8, 1, false);
    const coneHorn = new THREE.CylinderGeometry(1.0, 0.24, 1.0, 8, 1, false);
    const sphere = new THREE.SphereGeometry(0.5, 12, 8);
    const sphereHi = new THREE.SphereGeometry(0.5, 20, 14);
    const torus = new THREE.TorusGeometry(1.0, 0.14, 6, 18);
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

    // 迎风波浪国旗原型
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

    return { box, cyl8, cyl16, taperedPole, coneHorn, sphere, sphereHi, torus, gable, flagGeo };
  });
}

function getLiutieMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liutieHeroMats', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.24, 0.22, 0.16),
      indirectShadowTint: new THREE.Color(1.02, 0.98, 0.91),
      emissive: 0x3b3529,
      emissiveIntensity: 0.20,
      specStrength: 0.12,
      specThreshold: 0.90,
      rimStrength: 0.26,
      clayColor: 0xf2ebe0,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'LiutieSolidArchVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.10,
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'LiutieWalkableVC';

    // 真实抛光镜面不锈钢材质（供北正大门 10 瓣花瓣托座地球仪 + 中心草坪双镜面圆球与双翼雕塑！）
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe8eff5,
      metalness: 0.88,
      roughness: 0.15,
      envMapIntensity: 1.8,
    });
    chromeMat.vertexColors = true;
    chromeMat.name = 'LiutieMirrorChromeVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0x3b7ca8,
      opacity: 0.64,
      roughness: 0.08,
      metalness: 0.20,
      envMapIntensity: 1.75,
      side: THREE.DoubleSide,
      clayColor: 0xc2d4de,
      clayOpacity: 0.42,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'LiutieGlassVC';

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: new THREE.Color(0xffcc68),
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.05,
    });
    glowMat.vertexColors = true;
    glowMat.name = 'LiutieNightGlowVC';
    glowMat.userData.skipAnimeOutline = true;

    const gateSignTex = getLiutieGateSignTexture();
    const gateSignMat = new THREE.MeshStandardMaterial({
      map: gateSignTex,
      emissive: new THREE.Color(0xf6ce5e),
      emissiveMap: gateSignTex,
      emissiveIntensity: 0.18,
      alphaTest: 0.28,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.28,
      metalness: 0.52,
    });
    gateSignMat.name = 'LiutieGateGoldSignMat';
    gateSignMat.userData.skipAnimeOutline = true;

    const signTex = getLiutieSignageAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe9bf),
      emissiveMap: signTex,
      emissiveIntensity: 0.08,
      roughness: 0.48,
      metalness: 0.08,
    });
    signMat.name = 'LiutieSignageAtlasMat';

    const flagMat = createAnimeToonMaterial(0xffffff, {
      map: getGxustFlagTexture(),
      emissive: 0x3b0b08,
      emissiveIntensity: 0.12,
      rimStrength: 0.26,
      clayColor: 0xd6cbc2,
    });
    flagMat.name = 'LiutieFlagMat';

    const paPulseMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    paPulseMat.name = 'LiutiePaPulseRingMat';
    paPulseMat.userData.skipAnimeOutline = true;

    const treeTrunkMat = createAnimeToonMaterial(0x735b43, { rimStrength: 0.12, clayColor: 0xc5bdb0 });
    const foliageCamphorMat = createAnimeToonMaterial(0x3a813f, { rimStrength: 0.24, clayColor: 0xd0d8ca });
    const foliageOsmanthusMat = createAnimeToonMaterial(0x528f44, { rimStrength: 0.24, clayColor: 0xd5dccf });

    return {
      solidMat,
      walkableMat,
      chromeMat,
      glassMat,
      glowMat,
      gateSignMat,
      signMat,
      flagMat,
      paPulseMat,
      treeTrunkMat,
      foliageCamphorMat,
      foliageOsmanthusMat,
    };
  });
}

/* ============================================================================
 * 1. 标志性北正大门（城站路 391 号双峰三拱门 + 10 瓣花瓣托座镜面地球仪 + 钢桁架金字「柳州铁一中」）
 *    + 次要东门（朴素砖柱侧门）
 *    严格对照 verified/01, 02, 03, 04, 05！
 * ============================================================================ */

function buildLiutieGates(mapCtx, school, geos, buckets, treeSpots) {
  const rawMg = school?.mainGate || { x: -2620.0, z: 1444.7, rotY: -2.589, nx: -0.525, nz: -0.851, width: 17.6 };
  // 沿门面局部 +X（西南西）微调 1.6m 对准实测车行中轴并彻底避让东侧邻街商铺 #3416 的雨棚！
  const shiftedXZ = localToWorldXZ(rawMg.x, rawMg.z, rawMg.rotY, 1.6, 0);
  const mg = { ...rawMg, x: +shiftedXZ.x.toFixed(2), z: +shiftedXZ.z.toFixed(2) };
  const gy = sampleGroundY(mapCtx, mg.x, mg.z, -2.20);

  const colSil = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colChrome = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colWalk = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGateSign = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colSign = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGlow = createLocalCollector(mg.x, gy, mg.z, mg.rotY);

  const CREAM_STONE = 0xf4ebd8;
  const CREAM_TRIM = 0xfaf3e5;
  const JOINT_LINE = 0x998e7b;
  const TRUSS_DARK = 0x2f3a46;

  // 采样门前坪与校内浓荫大道全段地形最高点，抬高 +0.14m 建绝对平整连续石铺入校前坪与林荫主道（0 地形穿模、0 突坎！）
  let maxAveY = gy;
  for (let d = -68; d <= 22; d += 10) {
    const p = localToWorldXZ(mg.x, mg.z, mg.rotY, 0, d);
    maxAveY = Math.max(maxAveY, sampleGroundY(mapCtx, p.x, p.z, maxAveY));
  }
  const deckDy = maxAveY - gy + 0.10;
  // 门外宽阔平整浅灰花岗岩入校前坪（平滑向北延伸衔接城站路南侧人行道，walkable！）
  colWalk.groundedBox(geos, 0xd4d0c7, 0, deckDy, 11.5, 34.0, 0.08, 26.0, 0.85);
  colWalk.box(geos, 0xe0dcd3, 0, deckDy + 0.055, 11.5, 14.0, 0.03, 24.0);
  // 门内贯通主拱门与人行拱门的平整浓荫迎宾大道（直抵 400m 红跑道北缘！）
  colWalk.groundedBox(geos, 0xcfcac1, 0, deckDy, -38.0, 14.6, 0.08, 78.0, 0.85);
  colWalk.box(geos, 0xdad5cc, 0, deckDy + 0.055, -38.0, 11.2, 0.03, 76.0);
  // 门外左右两侧清障后的整洁退界绿带（取代原夹门茶庄/商铺位置，打造大方得体的校园门前景观！）
  for (const side of [-1, 1]) {
    colWalk.groundedBox(geos, 0x6b8f48, side * 24.0, deckDy - 0.02, 10.0, 16.0, 0.10, 20.0, 0.85);
    colSil.groundedBox(geos, 0xe8e2d5, side * 16.2, deckDy, 10.0, 0.36, 0.34, 19.5, 0.65);
  }

  // A) 主中央「双峰曲线顶半圆大拱门」（ExtrudeGeometry 1:1 真实双猫耳拱顶，净宽 8.6m × 净高 9.3m！）
  const mainShape = new THREE.Shape();
  mainShape.moveTo(-5.9, -0.75);
  mainShape.lineTo(-5.9, 9.0);
  // 左峰流畅外弧升至左猫耳尖峰 (-3.55, 11.85)
  mainShape.quadraticCurveTo(-5.65, 10.95, -3.55, 11.85);
  // 中央马鞍凹槽圆弧降至 (0, 10.15) 再对称升至右猫耳尖峰 (+3.55, 11.85)
  mainShape.quadraticCurveTo(-1.85, 10.15, 0.0, 10.15);
  mainShape.quadraticCurveTo(1.85, 10.15, 3.55, 11.85);
  // 右峰流畅外弧落回 (+5.9, 9.0)
  mainShape.quadraticCurveTo(5.65, 10.95, 5.9, 9.0);
  mainShape.lineTo(5.9, -0.75);
  mainShape.lineTo(4.3, -0.75);
  mainShape.lineTo(4.3, 5.0);
  // 内部 8.6m 宽半圆高拱洞（r = 4.3m，圆心 (0, 5.0)，拱顶净高 9.3m！）
  mainShape.absarc(0, 5.0, 4.3, 0, Math.PI, false);
  mainShape.lineTo(-4.3, -0.75);
  mainShape.closePath();

  const mainGateGeo = new THREE.ExtrudeGeometry(mainShape, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 20,
  });
  mainGateGeo.translate(0, 0, -0.88);
  mainGateGeo.computeVertexNormals();
  colSil.add(mainGateGeo, CREAM_STONE, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);

  // 米白石板横纵清晰分缝线（对照 verified/01 & 03 的网格砖缝！）
  for (const side of [-1, 1]) {
    for (let y = 0.9; y <= 8.8; y += 0.95) {
      colSil.box(geos, JOINT_LINE, side * 5.1, y, 0.94, 1.56, 0.045, 0.04);
      colSil.box(geos, JOINT_LINE, side * 5.1, y, -0.94, 1.56, 0.045, 0.04);
    }
    // 门柱底部收起态伸缩门银钢立柱（贴紧内柱壁，保留 > 8.0m 全车型畅通净宽！）
    colSil.groundedBox(geos, 0x3b4856, side * 4.12, 0, 0, 0.28, 1.48, 0.44, 0.40);
  }
  // 拱洞上方两段式内衬弧圈与双水平拉杆（对照 verified/05 近景特写！）
  for (const side of [-1, 1]) {
    const innerArc = new THREE.TorusGeometry(4.02, 0.14, 6, 14, Math.PI * 0.36);
    if (side < 0) innerArc.rotateZ(Math.PI * 0.62);
    else innerArc.rotateZ(Math.PI * 0.02);
    colSil.add(innerArc, CREAM_TRIM, 0, 5.0, 0, 1, 1, 2.2, 0, 0, 0, true);
  }
  colSil.cyl(geos, 0x727d88, 0, 9.02, 0.26, 0.06, 1.4, false, 0, 0, Math.PI * 0.5);
  colSil.cyl(geos, 0x727d88, 0, 9.02, -0.26, 0.06, 1.4, false, 0, 0, Math.PI * 0.5);

  // B) 左右对称矮半圆人行小拱门（各外伸 2.5m × 高 4.35m，与东侧 #3416 留足清晰日照间距，对照 verified/01, 02, 03！）
  for (const side of [-1, 1]) {
    const wingShape = new THREE.Shape();
    const xIn = side * 5.85;
    const xOut = side * 8.35;
    const xMid = side * 7.10;
    if (side < 0) {
      // 左侧实景（verified/01 左侧实墙挂荣誉铜牌与蓝门牌）
      wingShape.moveTo(xOut, -0.75);
      wingShape.lineTo(xOut, 1.35);
      wingShape.quadraticCurveTo(xOut + 0.25, 4.05, xIn, 4.35);
      wingShape.lineTo(xIn, -0.75);
      wingShape.closePath();
    } else {
      // 右侧实景（verified/01 右侧通透半圆人行小拱洞）
      wingShape.moveTo(xIn, -0.75);
      wingShape.lineTo(xIn, 4.35);
      wingShape.quadraticCurveTo(xOut - 0.25, 4.05, xOut, 1.35);
      wingShape.lineTo(xOut, -0.75);
      wingShape.lineTo(xMid + 0.90, -0.75);
      wingShape.lineTo(xMid + 0.90, 1.50);
      wingShape.absarc(xMid, 1.50, 0.90, 0, Math.PI, false);
      wingShape.lineTo(xMid - 0.90, -0.75);
      wingShape.closePath();
    }
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 1.45,
      bevelEnabled: false,
      curveSegments: 14,
    });
    wingGeo.translate(0, 0, -0.725);
    wingGeo.computeVertexNormals();
    colSil.add(wingGeo, CREAM_STONE, 0, 0, 0, 1, 1, 1, 0, 0, 0, true);
  }
  // 左侧翼正外墙：蓝底「城站路 391 号」门牌 + 双块深棕荣誉铜牌（verified/01 & 03 细节！）
  const addrQuad = makeAtlasQuad(0.86, 0.32, 'gateAddress');
  colSign.add(addrQuad, 0xffffff, -7.08, 2.75, 0.76, 1, 1, 1, 0, 0, 0, true);
  for (const py of [2.15, 1.52]) {
    const honQuad = makeAtlasQuad(0.96, 0.38, 'honorPlaque');
    colSign.add(honQuad, 0xffffff, -7.08, py, 0.76, 1, 1, 1, 0, 0, 0, true);
  }
  // 门后西侧紧贴小门卫值班亭（绝不侵入 8.6m 车道）
  colSil.groundedBox(geos, 0xeee6d8, 7.1, 0, -2.4, 2.5, 2.65, 2.4, 0.55);

  // 左右两侧 3D 校园米白石基 + 深灰通透铁艺围墙直接无缝咬合到三拱门两侧翼墩！（ZERO 缝隙、ZERO 悬浮孤门！）
  for (const side of [-1, 1]) {
    const wallStart = side * 8.32;
    const segCount = 5;
    const segW = 5.4;
    for (let s = 0; s < segCount; s++) {
      const mx = wallStart + side * ((s + 0.5) * segW);
      const px = wallStart + side * ((s + 1) * segW);
      // 1.15m 暖米白花岗岩底座围墙 + 压顶 + 1.25m 深灰通透铁艺竖栅栏
      colSil.groundedBox(geos, 0xede5d6, mx, 0, 0, segW, 1.15, 0.42, 0.70);
      colSil.box(geos, CREAM_TRIM, mx, 1.22, 0, segW + 0.08, 0.14, 0.52);
      colSil.box(geos, 0x323f4d, mx, 2.38, 0, segW, 0.09, 0.09);
      colSil.box(geos, 0x323f4d, mx, 1.56, 0, segW, 0.07, 0.07);
      for (let r = -2.1; r <= 2.11; r += 0.7) {
        colSil.box(geos, 0x3a4858, mx + r, 1.82, 0, 0.045, 1.12, 0.045);
      }
      // 2.58m 暖米白围墙立柱与压顶帽
      colSil.groundedBox(geos, CREAM_STONE, px, 0, 0, 0.56, 2.52, 0.56, 0.70);
      colSil.box(geos, CREAM_TRIM, px, 2.58, 0, 0.68, 0.16, 0.68);
    }
    // 门翼外侧修剪绿篱与矮景墙（复刻 verified/02 左侧规整绿篱带！）
    colSil.groundedBox(geos, 0x457d3e, wallStart + side * 10.5, 0.08, 1.45, 18.0, 0.72, 1.35, 0.45);
  }

  // C) 黑色立体金属桁架 + 立体反光金色行书「柳州铁一中」（前后双面，对照 verified/04 & 05！）
  for (const fz of [1.02, -1.02]) {
    const signDir = fz > 0 ? 1 : -1;
    colSil.box(geos, TRUSS_DARK, 0, 10.35, fz, 8.2, 0.09, 0.14);
    colSil.box(geos, TRUSS_DARK, 0, 9.48, fz, 8.2, 0.09, 0.14);
    for (let tx = -3.9; tx <= 3.91; tx += 1.3) {
      colSil.box(geos, TRUSS_DARK, tx, 9.92, fz, 0.07, 0.92, 0.10);
    }
    for (let tx = -3.25; tx <= 3.26; tx += 1.3) {
      colSil.box(geos, TRUSS_DARK, tx, 9.92, fz, 0.055, 1.15, 0.06, 0, 0, 0.62);
      colSil.box(geos, TRUSS_DARK, tx, 9.92, fz, 0.055, 1.15, 0.06, 0, 0, -0.62);
    }
    const gSign = new THREE.PlaneGeometry(7.7, 1.85);
    if (signDir < 0) gSign.rotateY(Math.PI);
    colGateSign.add(gSign, 0xffffff, 0, 9.94, fz + signDir * 0.11, 1, 1, 1, 0, 0, 0, true);
  }
  // 夜间柔和照亮校名的细微金光饰条（0 动态光源）
  colGlow.box(geos, 0xffe094, 0, 9.36, 1.02, 7.6, 0.06, 0.06);

  // D) 标志性顶部雕塑：「双不锈钢支柱 + 10 瓣花瓣托座 + 镜面经纬地球仪 + 避雷针尖」（verified/04！）
  // 双短粗不锈钢圆柱支脚从中央凹槽垂直托举
  colChrome.cyl(geos, 0xdde5ec, -0.76, 9.75, 0, 0.15, 1.55, true);
  colChrome.cyl(geos, 0xdde5ec, 0.76, 9.75, 0, 0.15, 1.55, true);
  // 托座底部碗盘
  colChrome.cyl(geos, 0xd0d9e2, 0, 11.05, 0, 1.12, 0.42, true);
  // 10 片均匀环绕上翘的抛光不锈钢花瓣托叶（verified/04 极具辨识度！）
  const petalCount = 10;
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const pr = 1.24;
    const px = Math.sin(a) * pr;
    const pz = Math.cos(a) * pr;
    // 每片花瓣微向外张开 28° 并包裹球体下半部
    const pGeo = new THREE.BoxGeometry(0.56, 1.38, 0.16);
    pGeo.rotateX(0.46);
    pGeo.rotateY(a);
    colChrome.add(pGeo, 0xe8eff5, px, 11.98, pz, 1, 1, 1, 0, 0, 0, true);
  }
  // 直径 2.45m 镜面不锈钢经纬地球仪
  colChrome.add(geos.sphereHi, 0xf2f7fc, 0, 12.68, 0, 2.45, 2.45, 2.45, 0, 0, 0, false);
  // 清晰经纬线钢环（3 条纬线 + 4 条经线，对照 verified/04 特写！）
  for (const latY of [-0.52, 0.0, 0.52]) {
    const lr = Math.sqrt(Math.max(0.1, 1.24 * 1.24 - latY * latY));
    const latRing = new THREE.TorusGeometry(lr, 0.032, 6, 20);
    latRing.rotateX(Math.PI * 0.5);
    colChrome.add(latRing, 0x9aa8b8, 0, 12.68 + latY, 0, 1, 1, 1, 0, 0, 0, true);
  }
  for (let m = 0; m < 4; m++) {
    const lonRing = new THREE.TorusGeometry(1.24, 0.032, 6, 20);
    lonRing.rotateY((m * Math.PI) / 4);
    colChrome.add(lonRing, 0x9aa8b8, 0, 12.68, 0, 1, 1, 1, 0, 0, 0, true);
  }
  // 球顶 2.45m 细长锥形不锈钢针尖
  colChrome.add(geos.taperedPole, 0xf2f7fc, 0, 13.85 + 1.22, 0, 0.09, 2.45, 0.09, 0, 0, 0, false);

  // 北大门背后与两侧浓荫大榕树群（紧贴门洞背后形成 verified/01 & 02 的苍翠拱门绿幕，并延伸成荫直通操场！）
  for (const [lx, lz, sc] of [
    [-10.5, -5.5, 1.58], [10.5, -5.5, 1.58],
    [-16.5, -6.5, 1.52], [16.5, -6.5, 1.52],
    [-23.5, -5.0, 1.45], [23.5, -5.0, 1.45],
    [-12.0, -14.0, 1.62], [12.0, -14.0, 1.62],
    [-21.0, -14.0, 1.48], [21.0, -14.0, 1.48],
  ]) {
    const p = localToWorldXZ(mg.x, mg.z, mg.rotY, lx, lz);
    treeSpots.push({ x: p.x, z: p.z, kind: 'camphor', scale: sc });
  }
  for (let d = 24; d <= 60; d += 12) {
    for (const side of [-1, 1]) {
      const p = localToWorldXZ(mg.x, mg.z, mg.rotY, side * 9.8, -d);
      treeSpots.push({ x: p.x, z: p.z, kind: 'camphor', scale: 1.38 });
    }
  }

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.chrome.push(...colChrome.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.gateSign.push(...colGateSign.entries);
  buckets.signage.push(...colSign.entries);
  buckets.glow.push(...colGlow.entries);

  // E) 东门（次要侧门，(-2447.3, 1520.1), rotY = 1.7886, 净宽 8.5m，朴素砖柱侧门，绝不复制地球仪门！）
  const eg = school?.eastGate || { x: -2447.3, z: 1520.1, rotY: 1.7886, width: 8.5 };
  const eGy = sampleGroundY(mapCtx, eg.x, eg.z, -1.63);
  const colEg = createLocalCollector(eg.x, eGy, eg.z, eg.rotY);
  const colEgW = createLocalCollector(eg.x, eGy, eg.z, eg.rotY);
  colEgW.groundedBox(geos, 0xcac6be, 0, 0.04, 0, 11.5, 0.08, 12.0, 0.70);
  for (const side of [-1, 1]) {
    colEg.groundedBox(geos, 0xe2dcd0, side * 4.65, 0, 0, 0.92, 4.15, 0.92, 0.70);
    colEg.box(geos, 0x9e4435, side * 4.65, 4.25, 0, 1.12, 0.24, 1.12);
  }
  // 东门内侧值班小岗亭
  colEg.groundedBox(geos, 0xded8cc, -6.4, 0, -2.2, 2.8, 2.7, 2.4, 0.65);
  colEg.box(geos, 0x526070, -6.4, 2.82, -2.2, 3.2, 0.22, 2.8);
  buckets.silhouetteSolid.push(...colEg.entries);
  buckets.walkable.push(...colEgW.entries);

  // 北大门传送点：位于门外城站路进校引道 14.5m 处，正对双峰地球仪三拱大门！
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
 * 2. #3390 南侧现代白柱长廊综合教学楼（可玩主楼 + 互动正门 + 18.2m 实景露天观景天台）
 *    严格对照 verified/06 & verified/07_south_main_complex_3390_colonnade.jpg！
 * ============================================================================ */

function buildLiutieSouthMainComplex3390(mapCtx, school, geos, buckets, group) {
  const cx = -2580.3;
  const cz = 1733.8;
  const rotY = -2.8858;
  const baseY = sampleGroundY(mapCtx, cx, cz, -1.70);

  const w = 139.2;
  const d = 32.0;
  const mainH = 19.5;
  const eastPergolaH = 21.7;
  const westPergolaH = 17.5;

  const colSil = createLocalCollector(cx, baseY, cz, rotY);
  const colGlass = createLocalCollector(cx, baseY, cz, rotY);
  const colWalk = createLocalCollector(cx, baseY, cz, rotY);
  const colGlow = createLocalCollector(cx, baseY, cz, rotY);

  const WHITE_COL = 0xf2f4f7;
  const CHARCOAL = 0x6b6a68;
  const GREY_WALL = 0x7d7c7a;
  const ATRIUM_GLASS = 0x5c7f96;
  const SKY_WALL = 0x55b2c7;

  // 1) 内退 5 层暖深灰混凝土主体（#6b6a68，对照 verified/07！）
  //    东+中主段（localX ∈ [-69.6, +26] -> 高 19.5m），西退台段（localX ∈ [+26, +69.6] -> 高 16.5m）
  colSil.groundedBox(geos, CHARCOAL, -21.8, 0, -1.2, 95.6, mainH, d - 3.2, 1.2);
  colSil.groundedBox(geos, GREY_WALL, 47.8, 0, -1.2, 43.6, 16.5, d - 3.6, 1.2);

  // 2) 中央双层挑高灰蓝玻璃幕墙中庭（面向操场 local +Z，verified/07 正中清晰可见！）
  for (const ax of [-18.0, 6.0]) {
    colGlass.box(geos, ATRIUM_GLASS, ax, 9.8, d * 0.5 - 1.45, 20.5, 16.2, 0.18);
    for (const fy of [5.8, 11.4, 15.6]) {
      colSil.box(geos, WHITE_COL, ax, fy, d * 0.5 - 1.38, 21.0, 0.34, 0.24);
    }
    for (const mx of [-6.5, 0, 6.5]) {
      colSil.box(geos, WHITE_COL, ax + mx, 9.8, d * 0.5 - 1.38, 0.24, 16.4, 0.24);
    }
  }
  // 其余立面窗带与白色楼层挑檐
  for (let fl = 1; fl <= 4; fl++) {
    const fy = fl * 3.85;
    colSil.box(geos, 0xd8dce2, -21.8, fy, d * 0.5 - 1.4, 95.8, 0.34, 0.55);
    colGlass.box(geos, 0x3b5368, -50.0, fy - 1.5, d * 0.5 - 1.52, 34.0, 2.0, 0.14);
    colGlass.box(geos, 0x3b5368, 47.8, fy - 1.5, d * 0.5 - 1.72, 39.0, 1.85, 0.14);
    // 南立面窗带
    colGlass.box(geos, 0x3b5368, 0, fy - 1.5, -d * 0.5 + 0.32, w - 8.0, 1.75, 0.14);
  }

  // 3) 标志性「5 层通高纯白方柱长廊 + 高低错落悬挑屋顶白格栅」（verified/06 & 07 核心地标！）
  //    北立面整排通高方柱（每 7.8m 一柱，完整贯通至悬挑格栅梁！）
  const colZ = d * 0.5 - 0.35;
  for (let lx = -68.5; lx <= 68.5; lx += 7.6) {
    const isWestLower = lx > 26.0;
    const ch = isWestLower ? westPergolaH : eastPergolaH;
    colSil.groundedBox(geos, WHITE_COL, lx, 0, colZ, 0.72, ch, 0.72, 1.1);
  }
  // 东+中段悬挑屋顶白色连廊大横梁（y = 21.7m，避开正中央 32m × 18m 开放天台区域不挡视野！）
  colSil.box(geos, WHITE_COL, -21.8, eastPergolaH, colZ, 96.4, 0.68, 1.15);
  colSil.box(geos, WHITE_COL, -21.8, eastPergolaH, -d * 0.5 + 0.45, 96.4, 0.62, 0.95);
  // 东段与中偏西屋顶白色格栅横条（严避中央天台 lx ∈ [-17.5, +17.5] 留出 100% 露天视野！）
  for (let lx = -66.0; lx <= -19.0; lx += 3.8) {
    colSil.box(geos, WHITE_COL, lx, eastPergolaH, 0, 0.34, 0.42, d - 1.0);
  }
  for (let lx = 18.5; lx <= 25.5; lx += 3.5) {
    colSil.box(geos, WHITE_COL, lx, eastPergolaH, 0, 0.34, 0.42, d - 1.0);
  }
  // 西段略降高度屋顶白框与连续格栅（y = 17.5m，复刻 verified/07 右侧高低跌落！）
  colSil.box(geos, WHITE_COL, 47.8, westPergolaH, colZ, 44.2, 0.62, 1.05);
  colSil.box(geos, WHITE_COL, 47.8, westPergolaH, -d * 0.5 + 0.45, 44.2, 0.56, 0.85);
  for (let lx = 28.0; lx <= 67.5; lx += 4.2) {
    colSil.box(geos, WHITE_COL, lx, westPergolaH, 0, 0.32, 0.38, d - 1.2);
  }
  // 卫片清晰可见的西中段屋顶圆形采光天井环（localX = +36, y = 17.5m）
  colSil.add(geos.torus, WHITE_COL, 36.0, westPergolaH, 0, 4.2, 0.55, 4.2);

  // 4) 北立面底部操场侧天蓝色/白色台阶挡墙（verified/07 & 08 底部蓝白挡墙，中央留 14m 宽敞入口通向互动正门！）
  const northEdgeY = sampleGroundY(mapCtx, -2584.3, 1717.8, -2.08);
  const edgeDy = northEdgeY - baseY;
  // 东侧挡墙段 (localX ∈ [-67.6, -7.0]) + 西侧挡墙段 (localX ∈ [+7.0, +67.6])，中央 ±7m 彻底畅通！
  colSil.groundedBox(geos, 0xebedf0, -37.3, edgeDy, d * 0.5 + 1.4, 60.6, 1.35, 0.45, 0.70);
  colSil.groundedBox(geos, 0xebedf0, 37.3, edgeDy, d * 0.5 + 1.4, 60.6, 1.35, 0.45, 0.70);
  colSil.box(geos, SKY_WALL, 37.3, edgeDy + 0.75, d * 0.5 + 1.66, 58.0, 1.25, 0.14);
  colWalk.groundedBox(geos, 0xd4d0c7, 0, edgeDy + 0.04, d * 0.5 + 2.6, w - 6.0, 0.14, 3.2, 0.70);

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.glow.push(...colGlow.entries);

  // -------------------------------------------------------------------------
  // A. #3390 北立面互动正门（doorX = -2584.3, doorZ = 1717.8, rotY = -2.8837，面向 400m 操场！）
  // -------------------------------------------------------------------------
  const tb = school?.teachingBuildingAnchor || {
    doorX: -2584.3,
    doorZ: 1717.8,
    rotY: -2.8837,
    roofX: -2580.3,
    roofZ: 1733.8,
    roofW: 32.0,
    roofD: 18.0,
    roofRotY: -2.8837,
    roofY: 18.1,
    roofSlabY: 17.8,
  };
  const doorGy = sampleGroundY(mapCtx, tb.doorX, tb.doorZ, -2.08);
  const colDW = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDP = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDG = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDL = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDS = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);

  colDW.groundedBox(geos, 0xe8e2d6, 0, 0.02, 1.35, 7.6, 0.18, 2.9, 0.70);
  colDW.box(geos, 0xf4efe4, 0, 0.28, 0.68, 6.6, 0.16, 1.55);
  colDW.box(geos, 0x9c2822, 0, 0.375, 0.85, 3.2, 0.03, 1.05);

  for (const side of [-1, 1]) {
    colDP.groundedBox(geos, WHITE_COL, side * 2.75, 0, 1.75, 0.58, 4.05, 0.58, 0.70);
    colDP.box(geos, 0x1e4a78, side * 2.75, 3.98, 1.75, 0.72, 0.18, 0.72);
  }
  colDP.box(geos, WHITE_COL, 0, 4.35, 1.08, 7.0, 0.58, 2.75);
  colDP.box(geos, 0x1e4a78, 0, 4.72, 1.08, 7.3, 0.24, 2.95);
  colDP.box(geos, 0x2b3644, 0, 1.85, 0.06, 3.6, 3.18, 0.34);
  colDG.box(geos, 0x8fd6f8, 0, 1.75, 0.16, 3.05, 2.82, 0.08);
  colDP.box(geos, 0x2b3644, 0, 1.75, 0.21, 0.09, 2.82, 0.08);
  colDP.box(geos, 0xd8ad4a, -0.20, 1.46, 0.26, 0.07, 0.56, 0.08);
  colDP.box(geos, 0xd8ad4a, 0.20, 1.46, 0.26, 0.07, 0.56, 0.08);

  colDL.box(geos, 0xccf73a, 0, 3.36, 0.24, 3.66, 0.12, 0.10);
  colDL.box(geos, 0xffe49e, -1.76, 1.80, 0.24, 0.10, 3.00, 0.10);
  colDL.box(geos, 0xffe49e, 1.76, 1.80, 0.24, 0.10, 3.00, 0.10);
  colDL.box(geos, 0xffe9b2, 0, 4.02, 1.25, 4.8, 0.08, 0.24);

  const dSignW = 6.0;
  const dSignH = 0.92;
  colDP.box(geos, 0x24303e, 0, 4.44, 2.50, dSignW + 0.18, dSignH + 0.16, 0.12);
  const dSignQuad = makeAtlasQuad(dSignW, dSignH, 'doorSign');
  colDS.add(dSignQuad, 0xffffff, 0, 4.44, 2.58, 1, 1, 1, 0, 0, 0, true);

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
  // B. #3390 露天观景天台（SchoolRooftopWalkableDeck_liutie-yizhong + SchoolRooftopParapet_liutie-yizhong）
  //    北望 400m 红跑道、50 年代红砖平房、蓝顶体育馆与柳南城站风光！0 第三人称相机遮挡！
  // -------------------------------------------------------------------------
  const roofW = clamp(Number(tb.roofW) || 32.0, 20.0, 36.0);
  const roofD = clamp(Number(tb.roofD) || 18.0, 12.0, 22.0);
  const roofRotY = Number.isFinite(tb.roofRotY) ? tb.roofRotY : -2.8837;
  const roofSlabY = Number.isFinite(tb.roofSlabY) ? tb.roofSlabY : 17.8;
  const deckTopY = Math.max((Number(tb.roofY) || 18.1) + 0.12, roofSlabY + 0.40);
  const apronH = Math.max(1.2, deckTopY - (roofSlabY - 0.85));

  const colDeck = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colParapet = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colRProp = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colRGlass = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);
  const colRGlow = createLocalCollector(tb.roofX, deckTopY, tb.roofZ, roofRotY);

  colDeck.box(geos, 0xcac6bc, 0, -apronH * 0.5, 0, roofW, apronH, roofD);
  const nxTiles = 8;
  const nzTiles = 4;
  const tw = (roofW - 1.2) / nxTiles;
  const td = (roofD - 1.2) / nzTiles;
  for (let ix = 0; ix < nxTiles; ix++) {
    for (let iz = 0; iz < nzTiles; iz++) {
      const tx = -((roofW - 1.2) * 0.5) + (ix + 0.5) * tw;
      const tz = -((roofD - 1.2) * 0.5) + (iz + 0.5) * td;
      colDeck.box(geos, (ix + iz) % 2 === 0 ? 0xd9d4ca : 0xcfc9be, tx, 0.015, tz, tw - 0.08, 0.03, td - 0.08);
    }
  }

  // 四周 1.56m 实心女儿墙 + 3D 镀锌钢安全护栏
  const hw = roofW * 0.5;
  const hd = roofD * 0.5;
  const wallT = 0.36;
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
    const postCount = Math.max(2, Math.round(s.len / 2.4));
    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount - 0.5;
      const px = s.alongX ? s.x + t * (s.len - 0.3) : s.x;
      const pz = s.alongX ? s.z : s.z + t * (s.len - 0.3);
      colParapet.box(geos, 0x485666, px, (wallH + fenceTopY) * 0.5 + 0.04, pz, 0.09, fenceTopY - wallH + 0.04, 0.09);
      if (i < postCount) {
        for (const sub of [0.33, 0.67]) {
          const ts = (i + sub) / postCount - 0.5;
          const mx = s.alongX ? s.x + ts * (s.len - 0.3) : s.x;
          const mz = s.alongX ? s.z : s.z + ts * (s.len - 0.3);
          colParapet.box(geos, 0x7e8c9c, mx, (wallH + fenceTopY) * 0.5, mz, 0.035, fenceTopY - wallH, 0.035);
        }
      }
    }
  }

  // 天台楼梯间（天台铁门）置于后东角 (-hw + 3.0, -hd + 2.6)，门朝局部 +Z（面向操场与全校！）
  const cabW = 3.4;
  const cabD = 3.0;
  const cabH = 2.75;
  const cabX = -hw + cabW * 0.5 + 1.3;
  const cabZ = -hd + cabD * 0.5 + 1.1;
  colRProp.box(geos, 0xe4dfd3, cabX, cabH * 0.5, cabZ, cabW, cabH, cabD);
  colRProp.box(geos, 0x224a74, cabX, cabH + 0.14, cabZ, cabW + 0.48, 0.28, cabD + 0.48);
  colRGlass.box(geos, 0xbfe8fc, cabX, cabH + 0.32, cabZ, cabW * 0.55, 0.12, cabD * 0.55);

  const dz = cabZ + cabD * 0.5 + 0.04;
  colRProp.box(geos, 0x3b4856, cabX, 1.15, dz, 1.28, 2.24, 0.14);
  colRProp.box(geos, 0x4c6b86, cabX, 1.12, dz + 0.05, 1.06, 2.08, 0.08);
  colRProp.box(geos, 0xd8dfe6, cabX + 0.26, 1.08, dz + 0.11, 0.38, 0.07, 0.08);
  colRGlow.box(geos, 0xccf73a, cabX, 2.38, dz + 0.08, 1.12, 0.12, 0.10);

  // 水箱、空调外机、观景长椅与暖光串灯（全置边缘，远离中央出生点与 4.4m 相机视线！）
  const tankX = cabX + cabW * 0.5 + 2.3;
  const tankZ = -hd + 2.1;
  for (const lx of [-0.5, 0.5]) {
    for (const lz of [-0.5, 0.5]) {
      colRProp.box(geos, 0x4d5966, tankX + lx, 0.42, tankZ + lz, 0.10, 0.84, 0.10);
    }
  }
  colRProp.box(geos, 0x5c6876, tankX, 0.86, tankZ, 1.28, 0.10, 1.28);
  colRProp.cyl(geos, 0xcad3dc, tankX, 0.90, tankZ, 0.68, 1.80, true);

  for (let a = 0; a < 2; a++) {
    colRProp.box(geos, 0xe4e2dc, hw - 1.35, 0.48, -2.8 - a * 1.45, 0.58, 0.78, 1.08);
  }
  for (const bx of [-9.5, 9.5]) {
    const bz = hd - 1.7;
    colRProp.box(geos, 0x3b4450, bx - 0.88, 0.24, bz, 0.12, 0.48, 0.54);
    colRProp.box(geos, 0x3b4450, bx + 0.88, 0.24, bz, 0.12, 0.48, 0.54);
    addLocalBench(group, tb.roofX, deckTopY, tb.roofZ, roofRotY, bx, 0.52, bz, 0, 2.15, '天台长椅');
    colRProp.box(geos, 0xb87640, bx, 0.48, bz, 2.15, 0.08, 0.56);
    colRProp.box(geos, 0xa86834, bx, 0.76, bz - 0.24, 2.15, 0.42, 0.08, -0.18, 0, 0);
  }
  const postX = hw - 1.6;
  const postZ = -hd + 0.85;
  colRProp.cyl(geos, 0x465260, postX, 0, postZ, 0.055, 2.85);
  colRGlow.sphere(geos, 0xff4c42, cabX, cabH + 0.95, cabZ, 0.22);
  for (let i = 1; i <= 6; i++) {
    const t = i / 7;
    const sag = Math.sin(t * Math.PI) * 0.40;
    colRGlow.sphere(geos, 0xffd982, cabX + (postX - cabX) * t, cabH + 0.18 - sag, cabZ + (postZ - cabZ) * t, 0.15);
  }

  buckets.rooftopDeck.push(...colDeck.entries);
  buckets.rooftopParapet.push(...colParapet.entries);
  buckets.detailSolid.push(...colRProp.entries);
  buckets.glass.push(...colRGlass.entries);
  buckets.glow.push(...colRGlow.entries);

  const spawnLocalX = 1.5;
  const spawnLocalZ = 4.0;
  const exitLocalX = cabX;
  const exitLocalZ = cabZ + cabD * 0.5 + 1.15;
  const spawnXZ = localToWorldXZ(tb.roofX, tb.roofZ, roofRotY, spawnLocalX, spawnLocalZ);
  const exitXZ = localToWorldXZ(tb.roofX, tb.roofZ, roofRotY, exitLocalX, exitLocalZ);

  return {
    doorPos,
    doorYaw: tb.rotY,
    rooftopSpawnPos: { x: +spawnXZ.x.toFixed(2), y: deckTopY, z: +spawnXZ.z.toFixed(2) },
    rooftopSpawnYaw: roofRotY, // 朝局部 +Z = 北偏西俯瞰 400m 跑道、红砖平房、蓝顶体育馆与教学楼群！
    rooftopExitPos: { x: +exitXZ.x.toFixed(2), y: deckTopY, z: +exitXZ.z.toFixed(2) },
    rooftopExitYaw: roofRotY + Math.PI,
    rooftopBounds: {
      cx: tb.roofX,
      cz: tb.roofZ,
      halfW: hw - 0.55,
      halfD: hd - 0.55,
      rotY: roofRotY,
      y: deckTopY,
    },
  };
}

/* ============================================================================
 * 3. 经典教学楼 #3405（U 形双翼+天蓝檐饰+三半圆柱楼梯塔）+ 办公楼 #3387（橙红波浪阳台+爱因斯坦大道）
 *    + 蓝顶体育馆 #3560 + 蓝白看台 #3741 + 弧角楼 #3699
 * ============================================================================ */

function buildLiutieCoreBuildings(mapCtx, geos, buckets) {
  const WHITE = 0xeef0f2;
  const SKY_BLUE = 0x2e8bc0;
  const COBALT = 0x1b6ec2;
  const ORANGE_TILE = 0xcf6332;

  // -------------------------------------------------------------------------
  // A. #3405 经典蓝饰白砖「教学楼」（U 形双翼围合内院，1:1 复刻 verified/08 & 09！）
  // -------------------------------------------------------------------------
  {
    const cx = -2644.7;
    const cz = 1703.9;
    const rotY = -2.9217; // local +Z 朝北偏西面对中心大草坪
    const gy = sampleGroundY(mapCtx, cx, cz, -2.0);
    const h = 18.0;

    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    const colS = createLocalCollector(cx, gy, cz, rotY);

    // 北翼（66×13m，正对中心大草坪）+ 南翼（66×14.5m）+ 西侧连廊（13.5×46m），全部真实 3D 内退外廊+立柱+扶手！
    const parts = [
      { lx: 0, lz: 18.5, w: 66.0, d: 13.0, isNorthFront: true },
      { lx: 0, lz: -17.5, w: 66.0, d: 14.5, isNorthFront: false },
      { lx: 27.0, lz: 0.5, w: 13.5, d: 46.0, isNorthFront: false },
    ];
    for (const p of parts) {
      if (p.isNorthFront) {
        // 真实内退教学楼核心体（北面退进 1.9m 形成真实 3D 开放外廊阴影！）
        const galD = 1.9;
        col.groundedBox(geos, 0xd4cfc5, p.lx, 0, p.lz, p.w + 0.4, 0.48, p.d + 0.4, 0.90);
        col.groundedBox(geos, WHITE, p.lx, 0.44, p.lz - galD * 0.5, p.w - 0.12, h - 0.44, p.d - galD, 0.40);
        // 两端实体封口山墙
        for (const sx of [-1, 1]) {
          col.groundedBox(geos, WHITE, p.lx + sx * (p.w * 0.5 - 1.1), 0.44, p.lz, 2.2, h - 0.44, p.d, 0.40);
        }
        // 标志性顶部天蓝色水平檐口饰带 + 凹陷屋顶女儿墙（#2e8bc0，verified/09 一眼辨识！）
        col.box(geos, 0xf7f9fb, p.lx, h - 0.14, p.lz + p.d * 0.5 - galD * 0.5, p.w + 0.3, 0.28, galD + 0.25);
        col.box(geos, SKY_BLUE, p.lx, h - 0.38, p.lz, p.w + 0.45, 0.96, p.d + 0.45);
        col.box(geos, 0xf7f9fb, p.lx, h + 0.22, p.lz, p.w + 0.60, 0.36, p.d + 0.60);

        const edgeZ = p.lz + p.d * 0.5;
        const innerZ = edgeZ - galD;
        // 5 层真实 3D 出挑外廊地板 + 栏板 + 深色金属上扶手 + 郁郁葱葱外廊花槽 + 内壁教室玻璃窗带！
        for (let fl = 0; fl < 5; fl++) {
          const fy = fl * 3.45;
          if (fl > 0) {
            col.box(geos, 0xf7f9fb, p.lx, fy + 0.12, edgeZ - galD * 0.5, p.w - 2.0, 0.24, galD + 0.16);
            col.box(geos, 0xf4f6f8, p.lx, fy + 0.64, edgeZ - 0.12, p.w - 2.2, 0.88, 0.22);
            col.box(geos, 0x34404d, p.lx, fy + 1.24, edgeZ - 0.10, p.w - 2.0, 0.08, 0.08);
            col.box(geos, 0x3b7a38, p.lx, fy + 1.08, edgeZ + 0.08, p.w - 14.0, 0.30, 0.26);
          }
          colG.box(geos, 0x2e4e6c, p.lx, fy + 1.88, innerZ + 0.06, p.w - 4.8, 1.62, 0.12);
          colG.box(geos, 0x2e4e6c, p.lx, fy + 1.88, p.lz - p.d * 0.5 - 0.06, p.w - 4.8, 1.55, 0.12);
        }
        // 通高白色外廊结构方柱（每 6.5m 一柱，强化 3D 外廊建筑秩序感！）
        for (let cxOff = -24.0; cxOff <= 24.0; cxOff += 6.0) {
          if (Math.abs(cxOff) < 2.5) continue;
          col.groundedBox(geos, 0xf7f9fb, cxOff, 0.44, edgeZ - 0.18, 0.38, h - 0.55, 0.38, 0.40);
        }
        // 底层主入口悬挑雨棚与花岗岩迎宾台阶（正对中心草坪石板大道！）
        col.groundedBox(geos, 0xd4d0c7, 0, 0, edgeZ + 1.0, 6.4, 0.34, 2.0, 0.65);
        col.box(geos, 0xf4f6f8, 0, 3.65, edgeZ + 1.25, 6.6, 0.32, 2.5);
        col.box(geos, SKY_BLUE, 0, 3.86, edgeZ + 2.42, 6.7, 0.16, 0.20);
        for (const sx of [-2.6, 2.6]) {
          col.groundedBox(geos, 0xf7f9fb, sx, 0.32, edgeZ + 2.15, 0.32, 3.35, 0.32, 0.50);
        }
        // 三座标志性半圆柱凸出楼梯塔（端头左/中/右，verified/08 & 09！）
        for (const tx of [-29.5, 0.0, 29.5]) {
          col.cyl(geos, 0xf4f6f8, tx, 0, edgeZ + 0.55, 2.25, h + 0.85, true);
          col.cyl(geos, SKY_BLUE, tx, h - 0.35, edgeZ + 0.55, 2.38, 0.92, true);
        }
        // 中央塔楼通高蓝玻璃窗带 + 金色竖排「教 学 楼」（verified/09 正中！）
        const tSign = makeAtlasQuad(2.45, 11.4, 'teachingVert');
        colS.add(tSign, 0xffffff, 0, 9.8, edgeZ + 2.86, 1, 1, 1, 0, 0, 0, true);
        // 外廊红字校风标语「文明 友爱 勤奋 求真」
        for (const bx of [-14.5, 14.5]) {
          const ban = makeAtlasQuad(12.0, 1.15, 'mottoBanner');
          colS.add(ban, 0xffffff, bx, 10.75, edgeZ + 0.14, 1, 1, 1, 0, 0, 0, true);
        }
      } else {
        // 南翼与西连廊同样升级为真实 3D 外廊（挑板 + 栏板 + 金属扶手 + 结构柱 + 天蓝顶饰带！）
        const alongX = p.w >= p.d;
        const galD = 1.6;
        col.groundedBox(geos, 0xd4cfc5, p.lx, 0, p.lz, p.w + 0.3, 0.45, p.d + 0.3, 0.90);
        col.groundedBox(
          geos,
          WHITE,
          p.lx + (alongX ? 0 : galD * 0.5),
          0.42,
          p.lz + (alongX ? -galD * 0.5 : 0),
          alongX ? p.w : p.w - galD,
          h - 0.42,
          alongX ? p.d - galD : p.d,
          0.40
        );
        col.box(geos, SKY_BLUE, p.lx, h - 0.42, p.lz, p.w + 0.35, 0.92, p.d + 0.35);
        col.box(geos, 0xf7f9fb, p.lx, h + 0.20, p.lz, p.w + 0.5, 0.36, p.d + 0.5);
        for (let fl = 0; fl < 5; fl++) {
          const fy = fl * 3.45;
          if (alongX) {
            const ez = p.lz + p.d * 0.5;
            if (fl > 0) {
              col.box(geos, 0xf7f9fb, p.lx, fy + 0.12, ez - galD * 0.5, p.w - 1.6, 0.22, galD + 0.12);
              col.box(geos, 0xf2f4f6, p.lx, fy + 0.62, ez - 0.11, p.w - 1.8, 0.84, 0.20);
              col.box(geos, 0x34404d, p.lx, fy + 1.20, ez - 0.10, p.w - 1.6, 0.08, 0.08);
            }
            colG.box(geos, 0x314e68, p.lx, fy + 1.82, ez - galD + 0.06, p.w - 4.0, 1.55, 0.12);
            colG.box(geos, 0x314e68, p.lx, fy + 1.82, p.lz - p.d * 0.5 - 0.06, p.w - 4.0, 1.50, 0.12);
          } else {
            const ex = p.lx - p.w * 0.5;
            if (fl > 0) {
              col.box(geos, 0xf7f9fb, ex + galD * 0.5, fy + 0.12, p.lz, galD + 0.12, 0.22, p.d - 1.6);
              col.box(geos, 0xf2f4f6, ex + 0.11, fy + 0.62, p.lz, 0.20, 0.84, p.d - 1.8);
              col.box(geos, 0x34404d, ex + 0.10, fy + 1.20, p.lz, 0.08, 0.08, p.d - 1.6);
            }
            colG.box(geos, 0x314e68, ex + galD - 0.06, fy + 1.82, p.lz, 0.12, 1.55, p.d - 4.0);
            colG.box(geos, 0x314e68, p.lx + p.w * 0.5 + 0.06, fy + 1.82, p.lz, 0.12, 1.50, p.d - 4.0);
          }
        }
        if (alongX) {
          for (let x = -28; x <= 28; x += 7.0) {
            col.groundedBox(geos, 0xf7f9fb, p.lx + x, 0.42, p.lz + p.d * 0.5 - 0.16, 0.36, h - 0.5, 0.36, 0.40);
          }
        } else {
          for (let z = -18; z <= 18; z += 6.0) {
            col.groundedBox(geos, 0xf7f9fb, p.lx - p.w * 0.5 + 0.16, 0.42, p.lz + z, 0.36, h - 0.5, 0.36, 0.40);
          }
        }
      }
    }

    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }

  // -------------------------------------------------------------------------
  // B. #3387 西侧「办 公 楼」+ 钴蓝窗配楼 + 橙红波浪花池阳台翼 + 爱因斯坦铜像大道（verified/06, 08, 10！）
  // -------------------------------------------------------------------------
  {
    const cx = -2658.9;
    const cz = 1607.3;
    const rotY = -2.9435;
    const gy = sampleGroundY(mapCtx, cx, cz, -2.2);

    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    const colS = createLocalCollector(cx, gy, cz, rotY);
    const colD = createLocalCollector(cx, gy, cz, rotY);

    // 1) 东端 5 层白砖竖纹「办 公 楼」主塔（localX = -15..+5, h = 18.0m）
    col.groundedBox(geos, 0xd4cfc5, -15.5, 0, 0, 19.0, 0.45, 17.0, 0.90);
    col.groundedBox(geos, 0xf2f4f6, -15.5, 0.42, 0, 18.5, 17.58, 16.5, 0.40);
    col.box(geos, 0xdce1e6, -15.5, 18.45, 0, 19.0, 0.88, 17.0);
    col.box(geos, 0xf8fafc, -15.5, 18.96, 0, 19.2, 0.18, 17.2);
    // 标志性面向操场（local -X = 东侧）通高深蓝玻璃竖带 + 竖排金字「办 公 楼」（verified/06 右侧！）
    colG.box(geos, 0x1b528c, -24.88, 9.2, -4.6, 0.18, 16.2, 2.8);
    for (let fy = 3.6; fy <= 14.4; fy += 3.6) {
      col.box(geos, 0xf6f8fa, -24.94, fy, -4.6, 0.22, 0.20, 3.0);
    }
    const offQuad = makeAtlasQuad(2.6, 8.8, 'officeVert');
    offQuad.rotateY(-Math.PI * 0.5);
    colS.add(offQuad, 0xffffff, -24.90, 11.4, 1.8, 1, 1, 1, 0, 0, 0, true);
    // 北/南立面立体窗框分格 + 标志性橙红色遮阳框（#d46a34，verified/06 右侧清晰可见！）+ 底层橙饰入口雨棚
    for (let fl = 1; fl <= 4; fl++) {
      const fy = fl * 3.45 + 0.6;
      for (const fSide of [1, -1]) {
        const fz = fSide * 8.36;
        colG.box(geos, 0x2e4c68, -15.5, fy, fz, 13.5, 1.75, 0.14);
        col.box(geos, 0xd46a34, -22.35, fy, fz + fSide * 0.10, 0.48, 1.98, 0.36);
        col.box(geos, 0xd46a34, -8.65, fy, fz + fSide * 0.10, 0.48, 1.98, 0.36);
        col.box(geos, 0xeaece8, -15.5, fy + 0.96, fz + fSide * 0.14, 14.3, 0.22, 0.38);
        for (const mx of [-19.0, -15.5, -12.0]) {
          col.box(geos, 0x3b4754, mx, fy, fz + fSide * 0.08, 0.18, 1.82, 0.18);
        }
      }
    }
    // 办公楼北侧橙饰悬挑入口雨棚与石阶（verified/06 底层橙色门头！）
    col.groundedBox(geos, 0xd4cfc5, -15.5, 0, 9.2, 6.8, 0.32, 1.8, 0.60);
    col.box(geos, 0xf2f4f6, -15.5, 3.55, 9.65, 7.2, 0.34, 2.7);
    col.box(geos, 0xd46a34, -15.5, 3.74, 10.95, 7.3, 0.22, 0.22);
    for (const sx of [-18.3, -12.7]) {
      col.groundedBox(geos, 0xf6f8fa, sx, 0.30, 10.65, 0.32, 3.25, 0.32, 0.50);
    }

    // 2) 紧贴操场侧的 2 层白墙「钴蓝窗棂」配楼（verified/06 & 08 极其显眼的钴蓝色窗格！）
    col.groundedBox(geos, 0xf2f4f6, -22.5, 0, -12.0, 10.5, 8.2, 13.5, 0.80);
    col.box(geos, 0xd67434, -22.5, 3.3, -12.0, 11.1, 0.58, 14.1);
    col.box(geos, 0xe8ecf0, -22.5, 8.45, -12.0, 10.9, 0.50, 13.9);
    for (let gz = -17.0; gz <= -7.0; gz += 2.5) {
      colG.box(geos, COBALT, -27.85, 5.6, gz, 0.16, 2.35, 1.75);
      col.box(geos, 0xf4f6f8, -27.88, 5.6, gz + 1.25, 0.24, 2.55, 0.30);
    }

    // 3) 西/南伸展翼：3 层白砖柱 + 标志性「橙红瓷砖弧形波浪花池阳台」+ 亮蓝窗框（verified/10 右侧！）
    const wX = 11.5;
    const wLen = 34.0;
    const wD = 14.5;
    col.groundedBox(geos, 0xd4cfc5, wX, 0, 0, wLen + 0.4, 0.45, wD + 0.4, 0.85);
    col.groundedBox(geos, 0xf2f4f6, wX, 0.42, 0, wLen, 11.38, wD, 0.40);
    col.box(geos, 0xe6e8eb, wX, 12.15, 0, wLen + 0.45, 0.72, wD + 0.45);
    // 竖向白砖结构柱分隔每个波浪阳台（复刻 verified/10 清晰柱网！）
    for (let px = -15.6; px <= 15.61; px += 5.2) {
      col.groundedBox(geos, 0xf8fafc, wX + px, 0.42, -wD * 0.5 - 0.15, 0.46, 11.6, 0.46, 0.40);
    }
    for (let fl = 1; fl <= 2; fl++) {
      const fy = fl * 3.6 + 0.6;
      colG.box(geos, 0x2a76b8, wX, fy + 0.85, -wD * 0.5 - 0.08, wLen - 3.0, 1.85, 0.14);
      colG.box(geos, 0x2e587c, wX, fy + 0.85, wD * 0.5 + 0.08, wLen - 3.4, 1.65, 0.14);
      // 橙红瓷砖波浪形弧面花池阳台（每跨一个饱满半圆凸弧，1:1 复刻 verified/10！）
      for (let bx = -13.0; bx <= 13.0; bx += 5.2) {
        col.cyl(geos, ORANGE_TILE, wX + bx, fy - 0.55, -wD * 0.5 - 0.45, 2.15, 1.12, true);
        col.box(geos, 0x437c3b, wX + bx, fy + 0.65, -wD * 0.5 - 0.45, 3.2, 0.36, 0.65);
      }
    }

    // 4) 科学家雕像大道（爱因斯坦铜质半身胸像 + 蓝白竖条瓷砖花坛路缘，verified/10 左侧！）
    for (let i = 0; i < 3; i++) {
      const bx = wX - 10.0 + i * 10.0;
      const bz = -wD * 0.5 - 5.2;
      // 蓝白竖条瓷砖花坛路缘
      colD.groundedBox(geos, i % 2 === 0 ? 0xf2f4f6 : 0x2b8ac4, bx, 0.04, bz, 8.2, 0.52, 2.4, 0.50);
      colD.box(geos, 0x457d3e, bx, 0.62, bz, 7.6, 0.36, 1.85);
      // 深灰花岗岩雕像基座 + 爱因斯坦铜质半身胸像
      colD.groundedBox(geos, 0x484d54, bx - 2.6, 0.04, bz + 0.9, 0.95, 1.55, 0.95, 0.50);
      colD.box(geos, 0x5c4330, bx - 2.6, 1.82, bz + 0.9, 0.66, 0.48, 0.44);
      colD.sphere(geos, 0x6b4f39, bx - 2.6, 2.26, bz + 0.9, 0.48);
    }

    buckets.silhouetteSolid.push(...col.entries);
    buckets.detailSolid.push(...colD.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }

  // -------------------------------------------------------------------------
  // C. #3560 亮天蓝顶风雨体育馆/大礼堂（卫片极度醒目的 #3b82c4 天蓝屋顶！）
  // -------------------------------------------------------------------------
  {
    const cx = -2517.1;
    const cz = 1551.6;
    const rotY = 1.8321;
    const gy = sampleGroundY(mapCtx, cx, cz, -2.2);
    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    col.groundedBox(geos, 0xebedf0, 0, 0, 0, 56.5, 9.6, 18.4, 0.85);
    // 标志性大面积天蓝色彩钢双坡/微拱大屋顶（#3b82c4）
    col.gable(geos, 0x3b82c4, 0, 9.6, 0, 57.6, 3.2, 19.6);
    col.box(geos, 0xdde8f4, 0, 12.88, 0, 57.8, 0.26, 0.46);
    colG.box(geos, 0x2c5c82, 0, 6.2, 9.3, 48.0, 2.4, 0.14);
    colG.box(geos, 0x2c5c82, 0, 6.2, -9.3, 48.0, 2.4, 0.14);
    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }

  // -------------------------------------------------------------------------
  // D. #3741 操场东侧主席台与蓝白阶梯看台（verified/06 左侧！）
  // -------------------------------------------------------------------------
  {
    const cx = -2506.7;
    const cz = 1606.1;
    const rotY = -1.3201;
    const gy = sampleGroundY(mapCtx, cx, cz, -2.2);
    const col = createLocalCollector(cx, gy, cz, rotY);
    // 7 级蓝白分色阶梯混凝土看台（面向西侧操场）
    for (let s = 0; s < 7; s++) {
      const sh = 0.72 + s * 0.62;
      const sz = -6.5 + s * 2.1;
      col.groundedBox(geos, s % 2 === 0 ? 0x4ca6d8 : 0xeef1f4, 0, 0, sz, 25.0, sh, 2.2, 0.70);
    }
    // 主席台后背墙与轻挑雨棚
    col.groundedBox(geos, 0xe5e8ec, 0, 0, 8.2, 25.4, 7.2, 2.4, 0.80);
    col.box(geos, 0x556270, 0, 7.45, 4.8, 25.8, 0.42, 9.5, -0.08, 0, 0);
    buckets.supportBldgs.push(...col.entries);
  }

  // -------------------------------------------------------------------------
  // E. #3699 东南弧角 5 层白灰教学/宿舍楼（verified/06 & 10 左后方！升级真实立体退廊阳台！）
  // -------------------------------------------------------------------------
  {
    const cx = -2484.0;
    const cz = 1694.7;
    const rotY = 1.8007;
    const gy = sampleGroundY(mapCtx, cx, cz, -2.0);
    const col = createLocalCollector(cx, gy, cz, rotY);
    const colG = createLocalCollector(cx, gy, cz, rotY);
    col.groundedBox(geos, 0xd4cfc5, 0, 0, 0, 42.2, 0.45, 22.4, 0.90);
    col.groundedBox(geos, 0xedeff2, 0, 0.42, 0, 41.8, 18.08, 19.2, 0.40);
    // 标志性圆弧收角与挑檐女儿墙
    col.cyl(geos, 0xf2f4f7, -19.5, 0, 0, 11.2, 18.8, true);
    col.cyl(geos, 0xd0d6de, -19.5, 18.8, 0, 12.1, 0.65, true);
    col.box(geos, 0xd0d6de, 0, 18.8, 0, 42.6, 0.65, 22.8);
    // 南北双侧真实出挑退廊阳台板 + 栏板 + 深色铁艺扶手 + 立柱
    for (let fl = 0; fl < 5; fl++) {
      const fy = fl * 3.55;
      for (const s of [-1, 1]) {
        if (fl > 0) {
          col.box(geos, 0xf6f8fa, 2.0, fy + 0.12, s * 10.4, 34.8, 0.22, 1.8);
          col.box(geos, 0xe8eaed, 2.0, fy + 0.62, s * 11.15, 34.4, 0.84, 0.20);
          col.box(geos, 0x35414e, 2.0, fy + 1.22, s * 11.16, 34.6, 0.08, 0.08);
        }
        colG.box(geos, 0x344e68, 2.0, fy + 1.85, s * 9.65, 33.4, 1.65, 0.14);
      }
    }
    for (let x = -12; x <= 18; x += 6.0) {
      for (const s of [-1, 1]) {
        col.groundedBox(geos, 0xf6f8fa, x, 0.42, s * 11.05, 0.36, 18.2, 0.36, 0.40);
      }
    }
    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
  }
}

/* ============================================================================
 * 4. 1950 年代历史灵魂：「铁一红色精神园」三排红砖红瓦平房（#15115/#15195/#15193）
 * ============================================================================ */

function buildLiutieHeritageRedBrickRows(mapCtx, geos, buckets, treeSpots) {
  const rows = [
    { cx: -2478.1, cz: 1560.3, w: 37.5, d: 11.0, rotY: 0.2398, hasPlaque: false }, // #15115 北排
    { cx: -2468.4, cz: 1598.4, w: 37.1, d: 10.5, rotY: 0.2311, hasPlaque: true },  // #15195 中排（校史馆）
    { cx: -2457.0, cz: 1636.0, w: 39.5, d: 9.8, rotY: -2.9298, hasPlaque: false }, // #15193 南排
  ];

  const RED_BRICK = 0xa24636;
  const ROOF_TILE = 0xaf4f39;
  const RIDGE = 0x863626;
  const PLINTH = 0x9c9890;
  const WINDOW_FRAME = 0xf4f0e8;

  for (const r of rows) {
    const gy = sampleGroundY(mapCtx, r.cx, r.cz, -1.85);
    const col = createLocalCollector(r.cx, gy, r.cz, r.rotY);
    const colG = createLocalCollector(r.cx, gy, r.cz, r.rotY);
    const colS = createLocalCollector(r.cx, gy, r.cz, r.rotY);

    // 浅灰水泥勒脚 + 温润赤红清水砖墙（高 3.6m）
    col.groundedBox(geos, PLINTH, 0, 0, 0, r.w + 0.25, 0.65, r.d + 0.25, 0.85);
    col.box(geos, RED_BRICK, 0, 0.65 + 2.95 * 0.5, 0, r.w, 2.95, r.d);
    // 赤陶红瓦双坡人字屋顶（高 1.85m -> 总高 5.45m）+ 出挑木檐 + 屋脊红砖小烟囱
    col.gable(geos, ROOF_TILE, 0, 3.60, 0, r.w + 1.1, 1.85, r.d + 1.5);
    col.box(geos, RIDGE, 0, 5.46, 0, r.w + 1.2, 0.18, 0.34);
    for (const cxOff of [-9.5, 9.5]) {
      col.box(geos, RED_BRICK, cxOff, 5.75, 0, 0.62, 0.95, 0.62);
    }
    // 复古白色多格木窗阵列
    for (const side of [-1, 1]) {
      const fz = side * (r.d * 0.5 + 0.06);
      for (let wx = -r.w * 0.40; wx <= r.w * 0.40; wx += 4.2) {
        col.box(geos, WINDOW_FRAME, wx, 2.15, fz, 1.65, 1.48, 0.12);
        colG.box(geos, 0x334c62, wx, 2.15, fz + side * 0.04, 1.38, 1.22, 0.08);
      }
    }
    if (r.hasPlaque) {
      const pq = makeAtlasQuad(6.2, 1.15, 'redHeritage');
      colS.add(pq, 0xffffff, 0, 3.15, r.d * 0.5 + 0.14, 1, 1, 1, 0, 0, 0, true);
    }

    buckets.redBrick.push(...col.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }

  // 三排红砖平房之间的桂花与香樟静谧庭院（卫片清晰可见的行列绿树！）
  for (const rowZ of [1579, 1617]) {
    for (let tx = -2488; tx <= -2446; tx += 10.5) {
      treeSpots.push({ x: tx, z: rowZ, kind: tx % 21 === 0 ? 'camphor' : 'osmanthus', scale: 0.96 });
    }
  }
}

/* ============================================================================
 * 5. 其余 11 栋实测教学/宿舍/礼堂建筑（全面切换 SchoolBuildingKit 广西实景立体建筑，0 灰贴条平板盒！）
 * ============================================================================ */

function buildLiutieRemainingBuildings(mapCtx, geos, buckets) {
  const emit = { solid: buckets.supportBldgs, glass: buckets.glass, boxGeo: geos.box };
  const palTeach = CAMPUS_PALETTES.liutieCreamBlue;
  const palDorm = CAMPUS_PALETTES.liutieDormTerracotta;
  const palHall = CAMPUS_PALETTES.campusHallModern;

  // 辅助：将 L 形双翼精准拆成两座互相垂直的立体翼楼（绝不堵死校园内庭院！）
  const emitLShapeBlock = (b, kind) => {
    const gy = sampleGroundY(mapCtx, b.cx, b.cz, b.baseY ?? -2.2);
    const wingT = b.wingT || 13.0;
    // 主长翼（沿局部 X，靠局部 -Z 边）
    const pA = localToWorldXZ(b.cx, b.cz, b.rotY, 0, -b.d * 0.5 + wingT * 0.5);
    // 副短翼（沿局部 Z，靠局部 -X 边，避开交角重叠加翼）
    const legLen = Math.max(12.0, b.d - wingT);
    const pB = localToWorldXZ(b.cx, b.cz, b.rotY, -b.w * 0.5 + wingT * 0.5, wingT * 0.5);
    const fn = kind === 'dorm' ? emitDormitoryBlock : emitGalleryTeachingBlock;
    const pal = kind === 'dorm' ? palDorm : palTeach;
    fn(emit, {
      cx: pA.x, cz: pA.z, baseY: gy, w: b.w, d: wingT, h: b.h, rotY: b.rotY,
      slopeSkirt: 1.0, palette: pal, entranceSide: 1, hasEntrance: true,
      ...(kind === 'dorm' ? { balconyBothSides: true, hasSolarHeaters: true } : { hasStairwell: true }),
    });
    fn(emit, {
      cx: pB.x, cz: pB.z, baseY: gy, w: legLen, d: wingT, h: b.h, rotY: b.rotY + Math.PI * 0.5,
      slopeSkirt: 1.0, palette: pal, entranceSide: 1, hasEntrance: false,
      ...(kind === 'dorm' ? { balconyBothSides: true, hasSolarHeaters: true } : { hasStairwell: false }),
    });
  };

  // 1) #3388 北大门西侧科教楼（紧邻北门右校墙，mh_1 & mh_2 正面焦点！按卫片天井双翼做暖米白立体外廊教学楼！）
  {
    const cx = -2643.7, cz = 1493.5, rotY = -2.6508, h = 17.5;
    const gy = sampleGroundY(mapCtx, cx, cz, -2.2);
    const northWing = localToWorldXZ(cx, cz, rotY, 0, 10.4);
    const southWing = localToWorldXZ(cx, cz, rotY, 0, -10.4);
    emitGalleryTeachingBlock(emit, {
      cx: northWing.x, cz: northWing.z, baseY: gy, w: 59.5, d: 13.6, h, rotY,
      floors: 5, slopeSkirt: 1.0, palette: palTeach, entranceSide: 1, hasEntrance: true, hasStairwell: true, stairSide: -1,
    });
    emitGalleryTeachingBlock(emit, {
      cx: southWing.x, cz: southWing.z, baseY: gy, w: 59.5, d: 13.6, h, rotY,
      floors: 5, slopeSkirt: 1.0, palette: palTeach, entranceSide: -1, hasEntrance: true, hasStairwell: true, stairSide: 1,
    });
    // 东西两端天井连廊（围合真实中庭采光）
    const linkCol = createLocalCollector(cx, gy, cz, rotY);
    const linkG = createLocalCollector(cx, gy, cz, rotY);
    for (const sx of [-25.5, 25.5]) {
      linkCol.groundedBox(geos, palTeach.wall, sx, 0, 0, 8.2, h - 0.5, 8.0, 0.90);
      linkCol.box(geos, palTeach.trim, sx, h - 0.1, 0, 8.6, 0.36, 8.4);
      linkG.box(geos, palTeach.glass, sx + (sx > 0 ? 4.18 : -4.18), h * 0.5, 0, 0.14, h - 3.0, 5.2);
    }
    buckets.supportBldgs.push(...linkCol.entries);
    buckets.glass.push(...linkG.entries);
  }

  // 2) #3320 西侧大礼堂/艺体馆（面向西侧圆形广场，大片挑高格栅玻璃幕墙 + 水平遮阳百叶 + 大入口雨棚）
  emitCampusHallOrLab(emit, {
    cx: -2773.7, cz: 1633.6, baseY: sampleGroundY(mapCtx, -2773.7, 1633.6, -2.2),
    w: 49.2, d: 42.0, h: 12.0, rotY: 1.8224, floors: 3, slopeSkirt: 1.0,
    palette: { ...palHall, roof: 0x5e5a55, accent: 0x3b6388 }, entranceSide: 1, hasEntrance: true, hasLouvers: true,
  });

  // 3) #3389 西南 L 型学生宿舍楼（3D 阳台 + 铁艺栏杆 + 空调外机 + 屋顶太阳能热水器）
  emitLShapeBlock({ cx: -2715.1, cz: 1680.6, w: 49.1, d: 47.3, rotY: 1.7792, h: 16.0, baseY: -2.2, wingT: 13.2 }, 'dorm');

  // 4) #3401 #3390 西端 L 型附翼教学楼（暖米白外廊式教学楼）
  emitLShapeBlock({ cx: -2667.6, cz: 1765.2, w: 37.3, d: 32.7, rotY: 1.8385, h: 18.0, baseY: -0.8, wingT: 12.5 }, 'teaching');

  // 5) #3404 西北学生宿舍楼（5 层 3D 分间阳台 + 屋顶太阳能热水器阵列）
  emitDormitoryBlock(emit, {
    cx: -2735.9, cz: 1573.8, baseY: sampleGroundY(mapCtx, -2735.9, 1573.8, -2.2),
    w: 38.0, d: 19.8, h: 15.0, rotY: 0.1651, floors: 5, slopeSkirt: 1.0,
    palette: palDorm, entranceSide: 1, balconyBothSides: true, hasSolarHeaters: true,
  });

  // 6) #3698 操场北侧外廊教学综合楼（面向南侧 400m 红跑道！）
  emitGalleryTeachingBlock(emit, {
    cx: -2557.0, cz: 1516.3, baseY: sampleGroundY(mapCtx, -2557.0, 1516.3, -2.2),
    w: 43.7, d: 11.6, h: 14.5, rotY: 0.2617, floors: 4, slopeSkirt: 1.0,
    palette: palTeach, entranceSide: 1, hasEntrance: true, hasStairwell: true,
  });

  // 7) 东北三排学生/教工宿舍楼（#3679, #3745, #15247 — 紧邻三排红砖平房北侧，s123_5b 背景全面精雕！）
  for (const dm of [
    { cx: -2490.9, cz: 1483.9, w: 50.9, d: 12.0, rotY: 0.2745, h: 17.5, floors: 5 },   // #3679
    { cx: -2487.0, cz: 1497.6, w: 50.2, d: 10.8, rotY: -2.9000, h: 17.5, floors: 5 },  // #3745
    { cx: -2490.1, cz: 1512.2, w: 34.1, d: 10.8, rotY: -2.9223, h: 14.5, floors: 4 },  // #15247
  ]) {
    emitDormitoryBlock(emit, {
      cx: dm.cx, cz: dm.cz, baseY: sampleGroundY(mapCtx, dm.cx, dm.cz, -2.2),
      w: dm.w, d: dm.d, h: dm.h, rotY: dm.rotY, floors: dm.floors, slopeSkirt: 1.0,
      palette: palDorm, entranceSide: 1, balconyBothSides: true, hasSolarHeaters: true,
    });
  }

  // 8) #15984 东门内侧行政/后勤小楼 + #17398 西南设备楼
  emitCampusHallOrLab(emit, {
    cx: -2462.8, cz: 1509.1, baseY: sampleGroundY(mapCtx, -2462.8, 1509.1, -1.9),
    w: 18.0, d: 10.6, h: 7.5, rotY: 1.8181, floors: 2, slopeSkirt: 0.95,
    palette: palHall, entranceSide: 1, hasEntrance: true, hasLouvers: true,
  });
  emitCampusHallOrLab(emit, {
    cx: -2748.0, cz: 1660.6, baseY: sampleGroundY(mapCtx, -2748.0, 1660.6, -2.2),
    w: 10.3, d: 6.3, h: 4.2, rotY: -1.3447, floors: 1, slopeSkirt: 0.85,
    palette: palHall, hasEntrance: false, hasLouvers: true,
  });
}

/* ============================================================================
 * 6. 实景 400m 红塑胶跑道与足球场 + 7 片绿红篮球场 + 中心草坪/圆水池/双镜面球/升旗杆 + 西圆广场
 * ============================================================================ */

function buildLiutieSportsAndPlazas(mapCtx, school, geos, buckets, treeSpots) {
  // 1) 标准 400m 红塑胶跑道与真草足球场（(-2565.3, 1611.8), 175.4×94.7m, rotY = 1.828）
  const trX = -2565.3;
  const trZ = 1611.8;
  const trRot = 1.828;
  let trMaxY = sampleGroundY(mapCtx, trX, trZ, -2.20);
  for (const lx of [-75, 0, 75]) {
    for (const lz of [-40, 0, 40]) {
      const p = localToWorldXZ(trX, trZ, trRot, lx, lz);
      trMaxY = Math.max(trMaxY, sampleGroundY(mapCtx, p.x, p.z, trMaxY));
    }
  }
  const trY = trMaxY + 0.08;
  const colTrW = createLocalCollector(trX, trY, trZ, trRot);
  const colTrP = createLocalCollector(trX, trY, trZ, trRot);

  const TRACK_RED = 0xa64638;
  const PITCH_GREEN = 0x5c8d45;
  const PITCH_STRIPE = 0x679a4e;

  // 外圈红塑胶田径场（跑道直段 + 两端半圆弯道，带 0.85m 深裙防地形穿模！）
  colTrW.groundedBox(geos, TRACK_RED, 0, 0.02, 0, 84.0, 0.12, 92.0, 0.85);
  colTrW.cyl(geos, TRACK_RED, -42.0, -0.70, 0, 46.0, 0.84, true);
  colTrW.cyl(geos, TRACK_RED, 42.0, -0.70, 0, 46.0, 0.84, true);
  // 内圈足球场真草坪与条纹草带
  colTrW.box(geos, PITCH_GREEN, 0, 0.16, 0, 84.0, 0.06, 68.0);
  colTrW.cyl(geos, PITCH_GREEN, -42.0, 0.13, 0, 34.0, 0.06, true);
  colTrW.cyl(geos, PITCH_GREEN, 42.0, 0.13, 0, 34.0, 0.06, true);
  for (let i = -3; i <= 3; i++) {
    if (i % 2 === 0) colTrW.box(geos, PITCH_STRIPE, i * 11.5, 0.195, 0, 11.0, 0.02, 66.0);
  }
  // 白色跑道分道线 + 足球场边线与中圈
  for (const lz of [-44.5, -39.5, -35.0, 35.0, 39.5, 44.5]) {
    colTrW.box(geos, 0xf2f4f6, 0, 0.175, lz, 84.0, 0.02, 0.18);
  }
  colTrW.box(geos, 0xf4f6f8, 0, 0.21, 0, 0.22, 0.02, 66.0);
  colTrW.add(geos.torus, 0xf4f6f8, 0, 0.22, 0, 9.15, 0.08, 9.15);
  // 南北两端白色足球球门
  for (const gx of [-48.0, 48.0]) {
    colTrP.box(geos, 0xf2f4f6, gx, 1.22, -3.66, 0.12, 2.44, 0.12);
    colTrP.box(geos, 0xf2f4f6, gx, 1.22, 3.66, 0.12, 2.44, 0.12);
    colTrP.box(geos, 0xf2f4f6, gx, 2.44, 0, 0.12, 0.12, 7.44);
  }

  buckets.walkable.push(...colTrW.entries);
  buckets.detailSolid.push(...colTrP.entries);

  // 2) 东南片 4 座 + 西北片 3 座标准绿底红边篮球场（7 座，均 27.7×14.2m）
  const courts = [
    { cx: -2492.2, cz: 1641.1, rotY: 1.827 },
    { cx: -2460.3, cz: 1662.9, rotY: 1.827 },
    { cx: -2445.4, cz: 1660.2, rotY: 1.827 },
    { cx: -2430.7, cz: 1655.8, rotY: 1.827 },
    { cx: -2651.0, cz: 1564.5, rotY: 1.827 },
    { cx: -2667.5, cz: 1569.5, rotY: 1.827 },
    { cx: -2684.0, cz: 1574.5, rotY: 1.827 },
  ];
  for (const ct of courts) {
    const cy = sampleGroundY(mapCtx, ct.cx, ct.cz, -2.1) + 0.08;
    const cW = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    const cP = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    cW.groundedBox(geos, 0xb8463a, 0, 0.02, 0, 27.7, 0.10, 14.2, 0.75);
    cW.box(geos, 0x3b8658, 0, 0.135, 0, 25.0, 0.03, 12.0);
    cW.box(geos, 0xf4f6f8, 0, 0.155, 0, 0.14, 0.015, 12.0);
    for (const side of [-1, 1]) {
      cP.cyl(geos, 0x3a4858, side * 13.2, 0.12, 0, 0.08, 3.35);
      cP.box(geos, 0xf2f4f6, side * 12.4, 3.22, 0, 0.08, 1.05, 1.75);
    }
    buckets.walkable.push(...cW.entries);
    buckets.detailSolid.push(...cP.entries);
  }

  // 3) 中心大草坪 + 圆形碧蓝水池 + 双镜面不锈钢球 + 银色双翼雕塑 + 升旗杆 & 校园广播塔（verified/09！）
  const pl = school?.plazaAnchor || { x: -2645.0, z: 1650.0, rotY: 2.884 };
  let plMaxY = sampleGroundY(mapCtx, pl.x, pl.z, -2.20);
  for (const ox of [-26, 0, 22]) {
    for (const oz of [-20, 0, 20]) {
      plMaxY = Math.max(plMaxY, sampleGroundY(mapCtx, pl.x + ox, pl.z + oz, plMaxY));
    }
  }
  const plY = plMaxY + 0.08;
  const colPlW = createLocalCollector(pl.x, plY, pl.z, 0);
  const colPlD = createLocalCollector(pl.x, plY, pl.z, 0);
  const colPlChr = createLocalCollector(pl.x, plY, pl.z, 0);
  const colPlG = createLocalCollector(pl.x, plY, pl.z, 0);

  // 开阔中心大草坪（#6d9647 自然清新草绿）+ 青石板直步道通向 #3405「教学楼」（verified/09！）
  colPlW.groundedBox(geos, 0x6d9647, -8.0, 0.02, 0, 62.0, 0.10, 44.0, 0.85);
  colPlW.box(geos, 0xb8bcc2, 0, 0.145, 0, 4.6, 0.06, 44.0);
  colPlW.box(geos, 0xb8bcc2, -11.5, 0.145, -2.5, 24.0, 0.06, 4.2);

  // 圆形碧蓝景观水池（中心 (-2668.0, 1645.0) -> local (-23, -5)，直径 15m，中空石沿露出澄澈碧蓝水面！）
  const pondRim = new THREE.TorusGeometry(7.65, 0.42, 8, 24);
  pondRim.rotateX(Math.PI * 0.5);
  colPlD.add(pondRim, 0xc8c4bc, -23.0, 0.32, -5.0, 1, 0.85, 1, 0, 0, 0, true);
  // 池底清澈青碧水色（放在 walkable 层顶部上方 0.24m，航拍与平视均呈鲜明碧蓝色，不被实心石柱盖住！）
  colPlW.cyl(geos, 0x2ba4b6, -23.0, 0.14, -5.0, 7.45, 0.18, true);
  colPlG.cyl(geos, 0x56ccd8, -23.0, 0.33, -5.0, 7.35, 0.05, true);

  // verified/09 实拍草坪两颗镜面不锈钢圆球（直径 1.3m）+ 银色双翼圆弧雕塑（高 3.5m）
  colPlChr.add(geos.sphereHi, 0xf2f7fc, 8.5, 0.85, 8.0, 1.35, 1.35, 1.35);
  colPlChr.add(geos.sphereHi, 0xf2f7fc, 0.0, 0.85, 6.2, 1.35, 1.35, 1.35);
  // 银色双翼圆弧雕塑（草坪西偏中）
  colPlD.cyl(geos, 0xd4d0c8, -9.5, 0.12, 8.5, 2.2, 0.32, true);
  for (const side of [-1, 1]) {
    const wingArc = new THREE.TorusGeometry(1.75, 0.22, 8, 18, Math.PI * 0.72);
    wingArc.rotateZ(side > 0 ? -0.35 : Math.PI - 0.35);
    wingArc.rotateY(side * 0.42);
    colPlChr.add(wingArc, 0xe8eff5, -9.5 + side * 0.65, 2.15, 8.5, 1, 1.25, 1, 0, 0, 0, true);
  }

  // 升旗台国旗杆（高 15.5m）+ 校园广播塔（距步道 11m，全校广播脉冲！）
  colPlW.groundedBox(geos, 0xd8d4cc, 10.5, 0.12, -8.5, 5.2, 0.36, 5.2, 0.60);
  colPlD.cyl(geos, 0x9aa2aa, 10.5, 0.48, -8.5, 0.32, 0.24, true);
  colPlD.add(geos.taperedPole, 0xdce4ec, 10.5, 0.48 + 7.75, -8.5, 0.12, 15.5, 0.12);
  colPlD.sphere(geos, 0xe8be46, 10.5, 0.48 + 15.65, -8.5, 0.30);

  const paLx = 14.5;
  const paLz = -14.0;
  colPlD.groundedBox(geos, 0x86909c, paLx, 0.10, paLz, 0.72, 0.52, 0.72, 0.55);
  colPlD.add(geos.taperedPole, 0xd2dae2, paLx, 0.60 + 4.4, paLz, 0.10, 8.8, 0.10);
  colPlD.box(geos, 0x455364, paLx, 9.1, paLz, 1.26, 0.10, 0.10);
  for (const side of [-1, 1]) {
    colPlD.add(geos.coneHorn, 0xeaf0f5, paLx + side * 0.60, 9.14, paLz + 0.22, 0.26, 0.64, 0.26, Math.PI * 0.56, side * 0.36, 0);
  }

  buckets.walkable.push(...colPlW.entries);
  buckets.detailSolid.push(...colPlD.entries);
  buckets.chrome.push(...colPlChr.entries);
  buckets.glass.push(...colPlG.entries);

  // 4) 西侧 28m 圆形石砌小广场（(-2722.0, 1620.0)，卫片清晰可见同心圆石坪，正对 #3320 礼堂！）
  const wpY = sampleGroundY(mapCtx, -2722.0, 1620.0, -2.20) + 0.08;
  const colWp = createLocalCollector(-2722.0, wpY, 1620.0, 0);
  colWp.cyl(geos, 0xcac6be, 0, -0.65, 0, 14.2, 0.78, true);
  colWp.cyl(geos, 0xdcd8d0, 0, 0.14, 0, 10.5, 0.05, true);
  colWp.cyl(geos, 0xb5b0a6, 0, 0.17, 0, 6.2, 0.05, true);
  colWp.cyl(geos, 0xd8d4cc, 0, 0.19, 0, 3.6, 0.04, true);
  buckets.walkable.push(...colWp.entries);

  // 中心大草坪与操场边缘香樟大树
  const extraTrees = [
    { x: -2682, z: 1658, kind: 'camphor', scale: 1.25 },
    { x: -2680, z: 1630, kind: 'camphor', scale: 1.20 },
    { x: -2620, z: 1638, kind: 'camphor', scale: 1.15 },
    { x: -2622, z: 1666, kind: 'osmanthus', scale: 1.10 },
    { x: -2696, z: 1602, kind: 'camphor', scale: 1.18 },
    { x: -2722, z: 1646, kind: 'camphor', scale: 1.20 },
    { x: -2608, z: 1696, kind: 'camphor', scale: 1.22 },
    { x: -2518, z: 1682, kind: 'camphor', scale: 1.18 },
  ];
  treeSpots.push(...extraTrees);

  return {
    plazaPos: { x: pl.x, y: +(plY + 0.18).toFixed(2), z: pl.z },
    flagAnchor: { x: pl.x + 10.5, y: plY + 0.48 + 14.35, z: pl.z - 8.5, rotY: 0.35 },
    paSpeakerPos: { x: pl.x + paLx, y: plY + 9.1, z: pl.z + paLz },
  };
}

/* ============================================================================
 * 7. 46 顶点校园周界米白石柱 + 深灰通透铁艺围墙（北大门留 18m 缺口、东门留 9m 缺口）
 * ============================================================================ */

function buildLiutiePerimeterWall(mapCtx, geos, buckets) {
  const ring = [
    [-2766.6, 1654.9], [-2741.6, 1672.9], [-2736.1, 1680.0], [-2732.9, 1681.2],
    [-2719.8, 1680.0], [-2716.6, 1681.2], [-2703.5, 1703.9], [-2699.2, 1705.1],
    [-2688.3, 1702.8], [-2683.9, 1706.3], [-2677.4, 1733.8], [-2677.4, 1781.6],
    [-2676.3, 1785.2], [-2674.1, 1787.6], [-2669.8, 1787.6], [-2636.1, 1776.9],
    [-2629.6, 1780.4], [-2593.7, 1769.7], [-2412.1, 1704.1], [-2411.0, 1700.5],
    [-2430.6, 1577.4], [-2433.8, 1563.1], [-2442.5, 1541.6], [-2449.1, 1511.7],
    [-2466.5, 1465.1], [-2469.7, 1461.5], [-2474.1, 1461.5], [-2517.6, 1474.7],
    [-2578.5, 1496.1], [-2582.8, 1493.7], [-2591.3, 1427.0], [-2621.4, 1445.5],
    [-2651.4, 1464.1], [-2681.8, 1484.1], [-2682.9, 1490.1], [-2674.2, 1503.2],
    [-2674.2, 1506.8], [-2676.3, 1511.6], [-2689.4, 1516.4], [-2690.5, 1523.5],
    [-2688.3, 1536.7], [-2691.6, 1542.7], [-2743.7, 1557.0], [-2770.9, 1598.8],
    [-2776.4, 1603.5], [-2777.5, 1608.3],
  ];

  const gateGaps = [
    { x: -2621.36, z: 1445.54, r: 34.5 }, // 北正大门 + 左右各 27m 无缝衔接米白石基铁艺围墙（绝不重叠！）
    { x: -2447.3, z: 1520.1, r: 6.5 },    // 东门（留足 13m 总宽度）
  ];

  const inGap = (x, z) => {
    for (const g of gateGaps) {
      if (Math.hypot(x - g.x, z - g.z) < g.r) return true;
    }
    return false;
  };

  const col = createLocalCollector(0, 0, 0, 0);
  const colFence = createLocalCollector(0, 0, 0, 0);
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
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
      const gy = sampleGroundY(mapCtx, mx, mz, -2.0);
      col.groundedBox(geos, 0xe4ded2, mx, gy, mz, 0.36, 0.95, segLen, 0.65, 0, ang, 0);
      colFence.box(geos, 0x3b4856, mx, gy + 2.15, mz, 0.08, 0.08, segLen, 0, ang, 0);
      colFence.box(geos, 0x3b4856, mx, gy + 1.48, mz, 0.06, 0.06, segLen, 0, ang, 0);
      const px = x1 + (x2 - x1) * t0;
      const pz = z1 + (z2 - z1) * t0;
      if (!inGap(px, pz)) {
        const pgy = sampleGroundY(mapCtx, px, pz, gy);
        col.groundedBox(geos, 0xeee8dc, px, pgy, pz, 0.46, 2.38, 0.46, 0.65, 0, ang, 0);
      }
    }
  }
  buckets.detailSolid.push(...col.entries);
  buckets.perimeterFence.push(...colFence.entries);
}

/* ============================================================================
 * 8. 实例化校园浓荫大榕树、香樟与桂花树（3 个 InstancedMesh）
 * ============================================================================ */

function buildLiutieInstancedTrees(mapCtx, treeSpots, mats) {
  const group = new THREE.Group();
  group.name = 'LiutieInstancedTrees';
  if (!treeSpots.length) return group;

  const camphors = treeSpots.filter((t) => t.kind !== 'osmanthus');
  const osmanthus = treeSpots.filter((t) => t.kind === 'osmanthus');

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 3.6, 6);
  trunkGeo.translate(0, 1.8, 0);
  const crownGeo = new THREE.DodecahedronGeometry(2.6, 1);
  crownGeo.scale(1.12, 0.78, 1.12);
  crownGeo.translate(0, 4.9, 0);

  const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunkMat, treeSpots.length);
  trunks.name = 'Liutie_TreeTrunksInst';
  trunks.userData.walkable = false;
  trunks.userData.obstacle = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    const gy = sampleGroundY(mapCtx, t.x, t.z, -2.1);
    const sc = t.scale || 1.0;
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, i * 1.31, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  group.add(trunks);

  const mountCrowns = (list, mat, name) => {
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
      const gy = sampleGroundY(mapCtx, t.x, t.z, -2.1);
      const sc = t.scale || 1.0;
      dummy.position.set(t.x, gy, t.z);
      dummy.rotation.set(0, i * 0.97, 0);
      dummy.scale.set(sc, sc * (0.92 + (i % 3) * 0.08), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.32 + (i % 4) * 0.015, 0.36, 0.35 + (i % 3) * 0.04);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  mountCrowns(camphors, mats.foliageCamphorMat, 'Liutie_CamphorCrownsInst');
  mountCrowns(osmanthus, mats.foliageOsmanthusMat, 'Liutie_OsmanthusCrownsInst');
  return group;
}

/* ============================================================================
 * 9. 主工厂：createLiutieYizhongCampus
 * ============================================================================ */

export function createLiutieYizhongCampus({ mapCtx = null, school } = {}) {
  const group = new THREE.Group();
  group.name = 'PublicSchoolCampus_liutie-yizhong';

  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'SchoolSilhouette_liutie-yizhong';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'SchoolDetail_liutie-yizhong';

  group.add(silhouetteGroup, detailGroup);

  const geos = getLiutieGeos();
  const mats = getLiutieMaterials();

  const buckets = {
    silhouetteSolid: [],
    chrome: [],
    redBrick: [],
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

  // 1:1 装配全校 20 栋建筑、两大校门、运动场与历史红砖庭院
  const gateRes = buildLiutieGates(mapCtx, school, geos, buckets, treeSpots);
  const tbRes = buildLiutieSouthMainComplex3390(mapCtx, school, geos, buckets, group);
  buildLiutieCoreBuildings(mapCtx, geos, buckets);
  buildLiutieHeritageRedBrickRows(mapCtx, geos, buckets, treeSpots);
  buildLiutieRemainingBuildings(mapCtx, geos, buckets);
  const plazaRes = buildLiutieSportsAndPlazas(mapCtx, school, geos, buckets, treeSpots);
  buildLiutiePerimeterWall(mapCtx, geos, buckets);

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

  // --- 远景天际线与校门组（<= 1400m 可见）---
  mountMerged(silhouetteGroup, buckets.silhouetteSolid, mats.solidMat, 'Liutie_SilhouetteGatesAndHeroes', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.chrome, mats.chromeMat, 'Liutie_MainGateChromeGlobe', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(silhouetteGroup, buckets.redBrick, mats.solidMat, 'Liutie_HeritageRedBrickRows', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.supportBldgs, mats.solidMat, 'Liutie_CampusSupportBuildings', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.gateSign, mats.gateSignMat, 'Liutie_MainGateSignMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true, keepUv: true,
  });
  mountMerged(silhouetteGroup, buckets.signage, mats.signMat, 'Liutie_SignageAtlasMesh', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: false, keepUv: true,
  });

  // --- 近中景细部与可行走面（<= 950m 可见）---
  mountMerged(detailGroup, buckets.walkable, mats.walkableMat, 'Liutie_WalkableGroundAndSports', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopDeck, mats.walkableMat, 'SchoolRooftopWalkableDeck_liutie-yizhong', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopParapet, mats.solidMat, 'SchoolRooftopParapet_liutie-yizhong', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.detailSolid, mats.solidMat, 'Liutie_CampusDetailProps', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(detailGroup, buckets.perimeterFence, mats.solidMat, 'Liutie_PerimeterFenceRails', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.glass, mats.glassMat, 'Liutie_GlassCurtains', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.glow, mats.glowMat, 'Liutie_NightGlowAccents', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });

  // 实例化浓荫乔木群
  const treesGroup = buildLiutieInstancedTrees(mapCtx, treeSpots, mats);
  detailGroup.add(treesGroup);

  // 动态件 1：迎风飘扬五星红旗（中心草坪 15.5m 国旗杆）
  const flagPivot = new THREE.Group();
  flagPivot.name = 'SchoolFlagPivot_liutie-yizhong';
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = 'SchoolFlagMesh_liutie-yizhong';
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  detailGroup.add(flagPivot);

  // 动态件 2：校园广播声波脉冲光环
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = 'SchoolPaPulseRing_liutie-yizhong';
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(paPulseRing);

  // 校区边界范围（距离裁剪，完整涵盖 城站路北退界前坪、#3320 西礼堂至东围墙）
  const bboxMinX = -2805, bboxMaxX = -2408, bboxMinZ = 1405, bboxMaxZ = 1792;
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
      mats.gateSignMat.emissiveIntensity = 0.18 + nf * 0.72;
    }

    let showSil = true;
    let showDet = true;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      const dx = cameraPos.x < bboxMinX ? bboxMinX - cameraPos.x : cameraPos.x > bboxMaxX ? cameraPos.x - bboxMaxX : 0;
      const dz = cameraPos.z < bboxMinZ ? bboxMinZ - cameraPos.z : cameraPos.z > bboxMaxZ ? cameraPos.z - bboxMaxZ : 0;
      const edgeDist = Math.hypot(dx, dz);
      showSil = edgeDist <= 1400;
      showDet = edgeDist <= 950;
    }

    group.visible = showSil;
    silhouetteGroup.visible = showSil;
    detailGroup.visible = showSil && showDet;

    if (showSil && showDet) {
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
    id: school?.id || 'liutie-yizhong',
    districtId: school?.districtId || 'school_002',
    name: school?.name || '柳州铁一中学(城站校区)',
    shortName: school?.shortName || '柳州铁一中',
    englishName: school?.englishName || 'LIUZHOU RAILWAY NO.1 HIGH SCHOOL',
    tier: school?.tier || 'high_school',
    district: school?.district || '柳南区',
    crafted: true,
    gateStyle: 'liutie-yizhong-1to1',
    motto: school?.motto || '立德、启智、明道、笃行',
    founded: school?.founded || '1946年',
    landmarkTag: school?.landmarkTag || '地球仪三拱校门 · 50年代红砖平房 · 红色精神园',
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
    dispose() {
      safeDisposeInstance(group, { removeFromParent: true });
    },
  };
}
