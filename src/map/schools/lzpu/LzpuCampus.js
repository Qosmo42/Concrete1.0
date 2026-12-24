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
  LZPU_ATLAS_UV,
  getLzpuGateWallTexture,
  getLzpuSignageAtlasTexture,
} from './LzpuTextures.js';
import {
  CAMPUS_PALETTES,
  emitGalleryTeachingBlock,
  emitDormitoryBlock,
  emitCampusHallOrLab,
} from '../SchoolBuildingKit.js';

/**
 * 柳州职业技术大学（社湾校区 · 社湾路 28 号）1:1 零造假实景校园构建器（LzpuCampus.js）
 *
 * 严格对照 docs/references/schools/lzpu-a/arcgis-lzpu-a.jpg、SURVEY.md 与
 * verified/01–05 全部 5 张社湾校区实拍照片 1:1 精雕（严禁混入官塘校区斜拉拱门与棕红砖立面！）：
 * - 社湾路 28 号正大门 (2857.0, 1345.3)：白色纹理大理石校名景墙 + 银灰墨绿镶边横带 + 3D 大红行书「柳州职业技术大学」+
 *   无缝咬合浅暖黄砖柱黑色铁艺围墙 + 盛放粉紫洋紫荆花树 + 激光平整花岗岩入校前坪与畅通大道
 * - #12334 A 区行政教学综合楼（可玩主楼 + 露天观景天台）：6 层纯白蓝饰回字形现代行政教学楼，面向西南礼仪广场
 * - #14652 社湾体育馆（半山 +36.7m）：卫片标志性亮天蓝金属大屋顶 + 深灰挑檐 + 浅灰石板大门厅竖金字「体 育 馆」+
 *   浅天蓝楼梯翼 + 面向 400m 跑道的 5 大格栅高窗立面 + 深埋山坡毛石基座
 * - #14691 社湾图书馆主楼（7 层纯白方格窗阵立面 + 两侧通高蓝绿玻璃转角带 + 宏阔石阶 + 黄腊石「图书馆」）
 * - 其余全部 40 栋实测建筑（西北 A 区 6 层纯白+天蓝檐学生宿舍群 + 教学楼群 + 东南山谷实训楼群）全面采用
 *   SchoolBuildingKit.js 实景立体建构 + 自适应喀斯特山坡深基座（0 悬空、0 灰平板盒！）
 * - 400m 山谷红跑道 + 暖石阶梯看台 + 3 片蓝底网球场 + 4 片北篮球场 + 东南圆形螺旋草坪广场 + A 区升旗校训广场
 * - 严格性能预算：<= 16 可见网格（实际 14），0 动态光源，0 NaN 顶点，<= 700m 距离裁剪。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

const LZPU_RING = Object.freeze([
  [2779.4, 1541.1], [2781.6, 1544.7], [3041.1, 1771.1], [3124.0, 1830.7], [3122.9, 1836.7],
  [3062.9, 1940.7], [3061.8, 1946.7], [3066.2, 1950.3], [3164.7, 1994.0], [3320.0, 1988.0],
  [3460.0, 1988.0], [3572.4, 1988.0], [3570.0, 1940.8], [3565.6, 1938.4], [3498.0, 1927.8],
  [3447.8, 1906.5], [3432.6, 1898.1], [3429.3, 1891.0], [3454.4, 1845.5], [3455.5, 1838.3],
  [3454.4, 1832.4], [3399.8, 1797.8], [3365.0, 1758.5], [3322.4, 1719.2], [3270.1, 1682.2],
  [3209.0, 1660.9], [3186.1, 1657.3], [3163.2, 1657.4], [3148.0, 1667.0], [3143.6, 1668.2],
  [3070.5, 1617.0], [3038.9, 1581.2], [3012.8, 1543.0], [3012.8, 1538.2], [3022.6, 1528.7],
  [3024.7, 1523.9], [3012.8, 1476.1], [3058.5, 1304.0], [3058.5, 1299.2], [3056.4, 1295.6],
  [3053.1, 1294.4], [2993.1, 1289.8], [2964.8, 1289.8], [2911.3, 1292.3], [2908.1, 1295.9],
  [2907.0, 1325.8], [2904.8, 1329.4], [2901.5, 1330.6], [2878.6, 1329.4], [2839.4, 1358.2],
  [2836.1, 1357.0], [2822.0, 1345.1], [2816.5, 1348.7], [2803.4, 1371.4], [2800.2, 1391.7],
  [2794.7, 1494.5], [2791.4, 1507.6], [2779.4, 1536.3],
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function sampleGroundY(mapCtx, x, z, fallback = -2.0) {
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

/**
 * 喀斯特山谷坡地专用：采样建筑轮廓中心与四角高程，返回稳妥锚定标高与防悬空深毛石裙座高度！
 */
function sampleFootprintElevation(mapCtx, cx, cz, w, d, rotY, fallback = -2.0) {
  const cY = sampleGroundY(mapCtx, cx, cz, fallback);
  let minY = cY;
  let maxY = cY;
  const hw = w * 0.48;
  const hd = d * 0.48;
  for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) {
    const p = localToWorldXZ(cx, cz, rotY, lx, lz);
    const y = sampleGroundY(mapCtx, p.x, p.z, cY);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const baseY = cY + (maxY - cY) * 0.45;
  const slopeSkirt = clamp((baseY - minY) + 3.6, 3.8, 16.0);
  return { baseY, minY, maxY, slopeSkirt };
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

  function groundedBox(geos, colorHex, lx, yBase, lz, w, h, d, skirt = 1.2, rx = 0, ry = 0, rz = 0) {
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
  const uv = LZPU_ATLAS_UV[slotKey];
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

function getLzpuGeos() {
  return getOrCreateCached(PROTO_CACHE, 'lzpuShewanGeos', () => {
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

function getLzpuMaterials() {
  return getOrCreateCached(MAT_CACHE, 'lzpuShewanMats', () => {
    // 暖阳 brightSakura + shadowLift + indirectShadowTint（杜绝冷灰蓝阴暗！）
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
    solidMat.name = 'LzpuSolidArchVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.20, 0.18, 0.14),
      indirectShadowTint: new THREE.Color(1.01, 0.98, 0.93),
      specStrength: 0.05,
      rimStrength: 0.10,
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'LzpuWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0x2f688d,
      opacity: 0.66,
      roughness: 0.08,
      metalness: 0.22,
      envMapIntensity: 1.75,
      side: THREE.DoubleSide,
      clayColor: 0xc2d4de,
      clayOpacity: 0.42,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'LzpuGlassVC';

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: new THREE.Color(0xffcc68),
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.05,
    });
    glowMat.vertexColors = true;
    glowMat.name = 'LzpuNightGlowVC';
    glowMat.userData.skipAnimeOutline = true;

    const gateWallTex = getLzpuGateWallTexture();
    const gateWallMat = new THREE.MeshStandardMaterial({
      map: gateWallTex,
      emissive: new THREE.Color(0xfff0d4),
      emissiveMap: gateWallTex,
      emissiveIntensity: 0.12,
      roughness: 0.34,
      metalness: 0.08,
    });
    gateWallMat.name = 'LzpuShewanMarbleGateSignMat';

    const signTex = getLzpuSignageAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe9bf),
      emissiveMap: signTex,
      emissiveIntensity: 0.08,
      roughness: 0.46,
      metalness: 0.08,
    });
    signMat.name = 'LzpuSignageAtlasMat';

    const flagMat = createAnimeToonMaterial(0xffffff, {
      map: getGxustFlagTexture(),
      emissive: 0x3b0b08,
      emissiveIntensity: 0.12,
      rimStrength: 0.26,
      clayColor: 0xd6cbc2,
    });
    flagMat.name = 'LzpuFlagMat';

    const paPulseMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    paPulseMat.name = 'LzpuPaPulseRingMat';
    paPulseMat.userData.skipAnimeOutline = true;

    const treeTrunkMat = createAnimeToonMaterial(0x735b43, { rimStrength: 0.12, clayColor: 0xc5bdb0 });
    const foliageCamphorMat = createAnimeToonMaterial(0x3a813f, { rimStrength: 0.24, clayColor: 0xd0d8ca });
    const foliageBauhiniaMat = createAnimeToonMaterial(0xd97eb4, { rimStrength: 0.28, clayColor: 0xe6d4df });

    return {
      solidMat,
      walkableMat,
      glassMat,
      glowMat,
      gateWallMat,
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
 * 1. 社湾路 28 号正大门（白色纹理大理石校名景墙「柳州职业技术大学」+ 浅黄砖柱黑铁艺围墙 + 洋紫荆花墙）
 *    + 激光平整入校前坪与迎宾林荫主道 + 东南次门
 *    严格对照 verified/01_shewan_main_gate_wall_bauhinia.jpg（0 官塘斜拉拱门！）
 * ============================================================================ */

function buildLzpuGates(mapCtx, school, geos, buckets, treeSpots) {
  const mg = school?.mainGate || { x: 2857.0, z: 1345.3, rotY: -2.507, nx: -0.592, nz: -0.806, width: 18.0 };
  const gy = sampleGroundY(mapCtx, mg.x, mg.z, -2.20);

  const colSil = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGlass = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colWalk = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGateSign = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colSign = createLocalCollector(mg.x, gy, mg.z, mg.rotY);
  const colGlow = createLocalCollector(mg.x, gy, mg.z, mg.rotY);

  const MARBLE_WHITE = 0xebedf0;
  const MARBLE_CAP = 0xf5f7f9;
  const BUFF_BRICK = 0xcbb896;   // verified/01 标志性浅暖黄砖柱与低矮砖墙！
  const BUFF_CAP = 0xdfd2b8;
  const IRON_DARK = 0x262d34;
  const GRANITE_DARK = 0x3b444d;

  // 采样门前坪与入校迎宾大道全段最高点，建激光平整无坎入校前坪 + 校内直通礼仪大道！
  let maxAveY = gy;
  for (let d = -76; d <= 20; d += 10) {
    for (const lx of [-12, 0, 12]) {
      const p = localToWorldXZ(mg.x, mg.z, mg.rotY, lx, d);
      maxAveY = Math.max(maxAveY, sampleGroundY(mapCtx, p.x, p.z, maxAveY));
    }
  }
  const deckDy = maxAveY - gy + 0.08;
  // 门外宽阔无坎浅灰花岗岩入校前坪（36m × 22m，顺滑接入社湾路！）
  colWalk.groundedBox(geos, 0xd4d0c7, 0, deckDy, 9.5, 36.0, 0.08, 22.0, 1.0);
  colWalk.box(geos, 0xe0dcd3, 0, deckDy + 0.05, 9.5, 14.0, 0.03, 20.0);
  // 门内宽阔平整校园林荫大道（穿过 11.4m 大门净宽直抵 A 区礼仪广场！）
  colWalk.groundedBox(geos, 0xcfcac1, 0, deckDy, -44.0, 15.2, 0.08, 92.0, 1.0);
  colWalk.box(geos, 0xdcd8cf, 0, deckDy + 0.05, -44.0, 11.0, 0.03, 90.0);

  // A) 右翼（localX ∈ [+5.8, +14.8]）：1:1 复刻 verified/01「白色纹理大理石校名景墙」
  //    宽 9.0m × 高 3.55m × 厚 0.90m + 黑色花岗岩压脚 + 顶帽 + 前后双面高清晰大理石红字「柳州职业技术大学」
  const wallCx = 10.3;
  const wallW = 9.0;
  const wallH = 3.55;
  colSil.groundedBox(geos, GRANITE_DARK, wallCx, 0, 0, wallW + 0.24, 0.34, 1.04, 0.95);
  colSil.box(geos, MARBLE_WHITE, wallCx, 0.34 + wallH * 0.5, 0, wallW, wallH, 0.88);
  colSil.box(geos, MARBLE_CAP, wallCx, 0.34 + wallH + 0.08, 0, wallW + 0.22, 0.16, 1.02);
  // 景墙正面与背面高清晰「柳州职业技术大学」大理石景墙贴图（前后均清晰可读！）
  const frontWallPlane = new THREE.PlaneGeometry(wallW - 0.06, wallH - 0.04);
  colGateSign.add(frontWallPlane, 0xffffff, wallCx, 0.34 + wallH * 0.5, 0.455, 1, 1, 1, 0, 0, 0, true);
  const backWallPlane = new THREE.PlaneGeometry(wallW - 0.06, wallH - 0.04);
  backWallPlane.rotateY(Math.PI);
  colGateSign.add(backWallPlane, 0xffffff, wallCx, 0.34 + wallH * 0.5, -0.455, 1, 1, 1, 0, 0, 0, true);
  // 夜间柔和照亮景墙的暖色暗槽灯带（0 动态光源！）
  colGlow.box(geos, 0xffe4a6, wallCx, 0.34 + wallH - 0.05, 0.48, wallW - 0.8, 0.06, 0.06);

  // B) 左翼（localX ∈ [-14.2, -5.8]）：对称白大理石侧翼矮景墙 + 后置门卫值班亭（彻底让出 11.4m 中央车行主道！）
  const leftCx = -9.8;
  colSil.groundedBox(geos, GRANITE_DARK, leftCx, 0, 0, 8.2, 0.34, 0.98, 0.95);
  colSil.box(geos, MARBLE_WHITE, leftCx, 0.34 + 2.85 * 0.5, 0, 8.0, 2.85, 0.84);
  colSil.box(geos, 0x244038, leftCx, 2.15, 0.44, 7.8, 0.10, 0.04);
  colSil.box(geos, 0x244038, leftCx, 1.35, 0.44, 7.8, 0.10, 0.04);
  colSil.box(geos, MARBLE_CAP, leftCx, 0.34 + 2.85 + 0.08, 0, 8.2, 0.16, 0.96);
  const addrQuad = makeAtlasQuad(2.4, 0.84, 'gateAddr');
  colSign.add(addrQuad, 0xffffff, leftCx + 1.8, 1.75, 0.46, 1, 1, 1, 0, 0, 0, true);

  // 门卫室藏于左翼景墙内侧 (lx = -9.6, lz = -2.8)，完全不占车行通道！
  colSil.groundedBox(geos, 0xeaeef2, -9.6, 0, -2.8, 4.4, 2.95, 2.8, 0.85);
  colSil.box(geos, 0x4c8fd6, -9.6, 3.05, -2.8, 4.8, 0.24, 3.2);
  colGlass.box(geos, 0x2a587a, -7.35, 1.72, -2.8, 0.14, 1.65, 2.1);
  colGlass.box(geos, 0x2a587a, -9.6, 1.72, -1.35, 3.4, 1.65, 0.14);

  // 车道两侧安全明黄警示防撞墩（verified/01 左侧黄色小桩，严格贴边留足 10.6m 畅通净宽！）
  for (const bx of [-5.5, 5.5]) {
    colSil.groundedBox(geos, 0xefc02a, bx, 0.04, 0.6, 0.34, 0.82, 0.34, 0.50);
    colSil.groundedBox(geos, 0xefc02a, bx, 0.04, -1.6, 0.34, 0.82, 0.34, 0.50);
  }

  // C) 左右两侧 1:1 复刻 verified/01「浅暖黄砖柱 (#cbb896) + 黑色铁艺竖栅栏围墙」直接无缝咬合到景墙两端！
  const leftEnd = -13.8;
  const rightEnd = 14.8;
  for (const [startX, dir] of [[leftEnd, -1], [rightEnd, 1]]) {
    const segCount = 4;
    const segW = 4.6;
    for (let s = 0; s < segCount; s++) {
      const mx = startX + dir * ((s + 0.5) * segW);
      const px = startX + dir * ((s + 1) * segW);
      // 1.05m 浅暖黄砖基墙 + 压顶 + 1.30m 黑色铁艺竖栅栏
      colSil.groundedBox(geos, BUFF_BRICK, mx, 0, 0, segW, 1.02, 0.38, 0.85);
      colSil.box(geos, BUFF_CAP, mx, 1.08, 0, segW + 0.08, 0.12, 0.46);
      colSil.box(geos, IRON_DARK, mx, 2.30, 0, segW, 0.08, 0.08);
      colSil.box(geos, IRON_DARK, mx, 1.48, 0, segW, 0.06, 0.06);
      for (let r = -1.8; r <= 1.81; r += 0.6) {
        colSil.box(geos, IRON_DARK, mx + r, 1.72, 0, 0.045, 1.16, 0.045);
      }
      // 浅暖黄砖砌围墙立柱（2.52m 高）
      colSil.groundedBox(geos, BUFF_BRICK, px, 0, 0, 0.58, 2.48, 0.58, 0.85);
      colSil.box(geos, BUFF_CAP, px, 2.54, 0, 0.68, 0.16, 0.68);
    }
  }

  // verified/01 标志性盛放洋紫荆花树丛（紧贴右翼黄砖黑铁艺围墙内外，一眼就是柳州春天社湾校门！）
  for (const [lx, lz, kind, sc] of [
    [16.2, -1.6, 'bauhinia', 1.38], [21.5, -1.8, 'bauhinia', 1.45],
    [26.8, -1.4, 'bauhinia', 1.32], [18.5, 3.2, 'bauhinia', 1.15],
    [-16.2, -2.0, 'bauhinia', 1.32], [-22.0, -2.2, 'camphor', 1.35],
    [-11.5, -18.0, 'camphor', 1.28], [11.5, -18.0, 'bauhinia', 1.25],
    [-11.5, -34.0, 'camphor', 1.30], [11.5, -34.0, 'camphor', 1.28],
    [-11.5, -50.0, 'bauhinia', 1.22], [11.5, -50.0, 'camphor', 1.30],
  ]) {
    const p = localToWorldXZ(mg.x, mg.z, mg.rotY, lx, lz);
    treeSpots.push({ x: p.x, z: p.z, kind, scale: sc });
  }

  buckets.silhouetteSolid.push(...colSil.entries);
  buckets.glass.push(...colGlass.entries);
  buckets.walkable.push(...colWalk.entries);
  buckets.gateSign.push(...colGateSign.entries);
  buckets.signage.push(...colSign.entries);
  buckets.glow.push(...colGlow.entries);

  // D) 东南门（(3566.3, 1938.8), rotY = 2.642, 宽 12m，同款白大理石校名墙次门）
  const seg = school?.southeastGate || { x: 3566.3, z: 1938.8, rotY: 2.642, width: 12.0 };
  const sGy = sampleGroundY(mapCtx, seg.x, seg.z, 10.0);
  const colSe = createLocalCollector(seg.x, sGy, seg.z, seg.rotY);
  const colSeW = createLocalCollector(seg.x, sGy, seg.z, seg.rotY);
  const colSeSign = createLocalCollector(seg.x, sGy, seg.z, seg.rotY);
  colSeW.groundedBox(geos, 0xd0ccc3, 0, 0.04, 0, 16.0, 0.08, 14.0, 2.4);
  colSe.groundedBox(geos, MARBLE_WHITE, 8.2, 0, 0, 6.2, 3.1, 0.80, 2.4);
  colSe.groundedBox(geos, BUFF_BRICK, -7.2, 0, 0, 1.0, 3.3, 1.0, 2.4);
  colSe.groundedBox(geos, 0xeaeef2, -9.2, 0, -2.4, 3.2, 2.7, 2.5, 2.4);
  const seWallPlane = new THREE.PlaneGeometry(6.0, 2.8);
  colSeSign.add(seWallPlane, 0xffffff, 8.2, 1.55, 0.42, 1, 1, 1, 0, 0, 0, true);
  buckets.silhouetteSolid.push(...colSe.entries);
  buckets.walkable.push(...colSeW.entries);
  buckets.gateSign.push(...colSeSign.entries);

  // 主门传送点：站在社湾路前坪 14.5m 处，正对白色大理石「柳州职业技术大学」景墙与洋紫荆花墙！
  const tpXZ = localToWorldXZ(mg.x, mg.z, mg.rotY, 0, 14.5);
  const tpY = sampleGroundY(mapCtx, tpXZ.x, tpXZ.z, gy);
  const tpYaw = Math.atan2(mg.x - tpXZ.x, mg.z - tpXZ.z);

  return {
    gatePos: { x: mg.x, y: gy, z: mg.z },
    gateYaw: mg.rotY,
    teleportPos: { x: +tpXZ.x.toFixed(2), y: +tpY.toFixed(2), z: +tpXZ.z.toFixed(2) },
    teleportYaw: +tpYaw.toFixed(4),
    southeastGatePos: { x: seg.x, y: sGy, z: seg.z },
    southeastGateYaw: seg.rotY,
  };
}

/* ============================================================================
 * 2. #12334 A 区行政教学综合楼（可玩主楼 + 露天观景天台，面向西南礼仪广场）
 *    严格对照 verified/01 背景教学楼与 arcgis-lzpu-a.jpg 西北回字形核心楼！
 * ============================================================================ */

function buildLzpuMainAdminComplex12334(mapCtx, school, geos, buckets, group) {
  const cx = 2978.3;
  const cz = 1365.1;
  const rotY = -0.6102; // local +Z 朝西南正对礼仪广场与社湾大道！
  const elev = sampleFootprintElevation(mapCtx, cx, cz, 61.5, 51.1, rotY, -1.9);
  const baseY = elev.baseY;

  const w = 61.5;
  const d = 51.1;
  const h = 21.0; // 6 层现代纯白蓝饰行政教学楼
  const wingT = 13.0;

  const emit = { solid: buckets.silhouetteSolid, glass: buckets.glass, boxGeo: geos.box };
  const palLzpuMain = {
    ...CAMPUS_PALETTES.gxustAcademic,
    wall: 0xf3f5f8,
    trim: 0xfbfcfd,
    accent: 0x5c96d4,
    parapet: 0xe6ecf2,
  };

  // 四周回字形 4 栋立体外廊翼楼（南主立面 + 北翼 + 西翼 + 东翼）
  const southW = localToWorldXZ(cx, cz, rotY, 0, d * 0.5 - wingT * 0.5);
  const northW = localToWorldXZ(cx, cz, rotY, 0, -d * 0.5 + wingT * 0.5);
  const westW = localToWorldXZ(cx, cz, rotY, -w * 0.5 + wingT * 0.5, 0);
  const eastW = localToWorldXZ(cx, cz, rotY, w * 0.5 - wingT * 0.5, 0);

  emitGalleryTeachingBlock(emit, {
    cx: southW.x, cz: southW.z, baseY, w, d: wingT, h, rotY,
    floors: 6, slopeSkirt: elev.slopeSkirt, palette: palLzpuMain, entranceSide: 1, hasEntrance: false, hasStairwell: true,
  });
  emitGalleryTeachingBlock(emit, {
    cx: northW.x, cz: northW.z, baseY, w, d: wingT, h, rotY,
    floors: 6, slopeSkirt: elev.slopeSkirt, palette: palLzpuMain, entranceSide: -1, hasEntrance: true, hasStairwell: true,
  });
  const sideLen = Math.max(12, d - wingT * 2 + 1.0);
  emitGalleryTeachingBlock(emit, {
    cx: westW.x, cz: westW.z, baseY, w: sideLen, d: wingT, h, rotY: rotY + Math.PI * 0.5,
    floors: 6, slopeSkirt: elev.slopeSkirt, palette: palLzpuMain, entranceSide: 1, hasEntrance: false, hasStairwell: false,
  });
  emitGalleryTeachingBlock(emit, {
    cx: eastW.x, cz: eastW.z, baseY, w: sideLen, d: wingT, h, rotY: rotY + Math.PI * 0.5,
    floors: 6, slopeSkirt: elev.slopeSkirt, palette: palLzpuMain, entranceSide: -1, hasEntrance: false, hasStairwell: false,
  });

  // 中央通高中庭承托桥体（支撑 (2978.3, 1365.1) 实景露天观景天台，零悬空！）+ 屋顶白色花架（verified/01 背景细节！）
  const colMid = createLocalCollector(cx, baseY, cz, rotY);
  const colMidG = createLocalCollector(cx, baseY, cz, rotY);
  colMid.groundedBox(geos, 0xedf1f5, 0, 0, 0, 32.0, h, 18.0, elev.slopeSkirt);
  colMidG.box(geos, 0x3b76a0, 0, h * 0.5, 9.08, 26.0, h - 3.0, 0.14);
  colMidG.box(geos, 0x3b76a0, 0, h * 0.5, -9.08, 26.0, h - 3.0, 0.14);
  // verified/01 背景教学楼顶标志性白色露天柱列花架（置于北翼屋顶不挡天台视野！）
  for (let px = -22; px <= 22.1; px += 4.4) {
    colMid.box(geos, 0xfafbfc, px, h + 1.65, -d * 0.5 + 3.5, 0.34, 2.8, 0.34);
  }
  colMid.box(geos, 0xfafbfc, 0, h + 3.05, -d * 0.5 + 3.5, 45.0, 0.34, 0.65);
  buckets.silhouetteSolid.push(...colMid.entries);
  buckets.glass.push(...colMidG.entries);

  // -------------------------------------------------------------------------
  // A. #12334 西南主入口正门（doorX = 2964.0, doorZ = 1385.5, rotY = -0.6529）
  // -------------------------------------------------------------------------
  const tb = school?.teachingBuildingAnchor || {
    doorX: 2964.0,
    doorZ: 1385.5,
    rotY: -0.6529,
    roofX: 2978.3,
    roofZ: 1365.1,
    roofW: 28.0,
    roofD: 14.0,
    roofRotY: -0.6102,
    roofY: 19.4,
    roofSlabY: 19.1,
  };
  const doorGy = sampleGroundY(mapCtx, tb.doorX, tb.doorZ, baseY);
  const colDW = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDP = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDG = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDL = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);
  const colDS = createLocalCollector(tb.doorX, doorGy, tb.doorZ, tb.rotY);

  colDW.groundedBox(geos, 0xe8e2d6, 0, 0.02, 1.35, 7.6, 0.18, 2.9, 1.2);
  colDW.box(geos, 0xf4efe4, 0, 0.28, 0.68, 6.6, 0.16, 1.55);
  colDW.box(geos, 0x245a8c, 0, 0.375, 0.85, 3.2, 0.03, 1.05);

  for (const side of [-1, 1]) {
    colDP.groundedBox(geos, 0xf8fafc, side * 2.75, 0, 1.75, 0.56, 4.05, 0.56, 1.2);
    colDP.box(geos, 0x4c8fd6, side * 2.75, 3.98, 1.75, 0.70, 0.18, 0.70);
  }
  colDP.box(geos, 0xf8fafc, 0, 4.35, 1.08, 7.0, 0.56, 2.75);
  colDP.box(geos, 0x4c8fd6, 0, 4.70, 1.08, 7.3, 0.24, 2.95);
  colDP.box(geos, 0x2b3644, 0, 1.85, 0.06, 3.6, 3.18, 0.34);
  colDG.box(geos, 0x8fd6f8, 0, 1.75, 0.16, 3.05, 2.82, 0.08);
  colDP.box(geos, 0x2b3644, 0, 1.75, 0.21, 0.09, 2.82, 0.08);
  colDP.box(geos, 0xd8ad4a, -0.20, 1.46, 0.26, 0.07, 0.56, 0.08);
  colDP.box(geos, 0xd8ad4a, 0.20, 1.46, 0.26, 0.07, 0.56, 0.08);

  colDL.box(geos, 0xccf73a, 0, 3.36, 0.24, 3.66, 0.12, 0.10);
  colDL.box(geos, 0xffe49e, -1.76, 1.80, 0.24, 0.10, 3.00, 0.10);
  colDL.box(geos, 0xffe49e, 1.76, 1.80, 0.24, 0.10, 3.00, 0.10);

  const dSignQuad = makeAtlasQuad(6.0, 0.92, 'doorSign');
  colDP.box(geos, 0x24303e, 0, 4.42, 2.50, 6.2, 1.08, 0.12);
  colDS.add(dSignQuad, 0xffffff, 0, 4.42, 2.58, 1, 1, 1, 0, 0, 0, true);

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
  // B. #12334 露天观景天台（SchoolRooftopWalkableDeck_lzpu-a + SchoolRooftopParapet_lzpu-a）
  //    360° 俯瞰喀斯特翠峰、社湾白蓝宿舍群、社湾路大门与山谷 400m 运动场！
  // -------------------------------------------------------------------------
  const roofW = clamp(Number(tb.roofW) || 28.0, 20.0, 32.0);
  const roofD = clamp(Number(tb.roofD) || 14.0, 10.0, 18.0);
  const roofRotY = Number.isFinite(tb.roofRotY) ? tb.roofRotY : rotY;
  const roofSlabY = baseY + h;
  const deckTopY = +(roofSlabY + 0.30).toFixed(2);
  const apronH = 1.65;

  const colDeck = createLocalCollector(tb.roofX ?? cx, deckTopY, tb.roofZ ?? cz, roofRotY);
  const colParapet = createLocalCollector(tb.roofX ?? cx, deckTopY, tb.roofZ ?? cz, roofRotY);
  const colRProp = createLocalCollector(tb.roofX ?? cx, deckTopY, tb.roofZ ?? cz, roofRotY);
  const colRGlass = createLocalCollector(tb.roofX ?? cx, deckTopY, tb.roofZ ?? cz, roofRotY);
  const colRGlow = createLocalCollector(tb.roofX ?? cx, deckTopY, tb.roofZ ?? cz, roofRotY);

  colDeck.box(geos, 0xcac6bc, 0, -apronH * 0.5, 0, roofW, apronH, roofD);
  const nxTiles = 7;
  const nzTiles = 4;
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

  // 天台楼梯间置于东北背角 (-hw + 2.6, -hd + 2.2)，门朝 +Z（西南面向喀斯特群峰与礼仪大道！）
  const cabW = 3.2;
  const cabD = 3.0;
  const cabH = 2.72;
  const cabX = -hw + cabW * 0.5 + 1.0;
  const cabZ = -hd + cabD * 0.5 + 1.0;
  colRProp.box(geos, 0xe8ecf0, cabX, cabH * 0.5, cabZ, cabW, cabH, cabD);
  colRProp.box(geos, 0x4c8fd6, cabX, cabH + 0.14, cabZ, cabW + 0.44, 0.28, cabD + 0.44);
  colRGlass.box(geos, 0xbfe8fc, cabX, cabH + 0.32, cabZ, cabW * 0.52, 0.12, cabD * 0.52);

  const dzDoor = cabZ + cabD * 0.5 + 0.04;
  colRProp.box(geos, 0x3b4856, cabX, 1.15, dzDoor, 1.26, 2.24, 0.14);
  colRProp.box(geos, 0x4c6b86, cabX, 1.12, dzDoor + 0.05, 1.06, 2.08, 0.08);
  colRGlow.box(geos, 0xccf73a, cabX, 2.38, dzDoor + 0.08, 1.12, 0.12, 0.10);

  for (const bx of [-6.0, 6.0]) {
    const bz = hd - 1.5;
    colRProp.box(geos, 0x3b4450, bx - 0.85, 0.24, bz, 0.12, 0.48, 0.52);
    colRProp.box(geos, 0x3b4450, bx + 0.85, 0.24, bz, 0.12, 0.48, 0.52);
    addLocalBench(group, tb.roofX ?? cx, deckTopY, tb.roofZ ?? cz, roofRotY, bx, 0.52, bz, 0, 2.1, '天台长椅');
    colRProp.box(geos, 0xb87640, bx, 0.48, bz, 2.1, 0.08, 0.54);
    colRProp.box(geos, 0xa86834, bx, 0.76, bz - 0.22, 2.1, 0.40, 0.08, -0.18, 0, 0);
  }

  buckets.rooftopDeck.push(...colDeck.entries);
  buckets.rooftopParapet.push(...colParapet.entries);
  buckets.detailSolid.push(...colRProp.entries);
  buckets.glass.push(...colRGlass.entries);
  buckets.glow.push(...colRGlow.entries);

  const rCx = tb.roofX ?? cx;
  const rCz = tb.roofZ ?? cz;
  const spawnXZ = localToWorldXZ(rCx, rCz, roofRotY, 2.0, 2.4);
  const exitXZ = localToWorldXZ(rCx, rCz, roofRotY, cabX, cabZ + cabD * 0.5 + 1.15);

  return {
    doorPos,
    doorYaw: tb.rotY,
    rooftopSpawnPos: { x: +spawnXZ.x.toFixed(2), y: deckTopY, z: +spawnXZ.z.toFixed(2) },
    rooftopSpawnYaw: +roofRotY.toFixed(4),
    rooftopExitPos: { x: +exitXZ.x.toFixed(2), y: deckTopY, z: +exitXZ.z.toFixed(2) },
    rooftopExitYaw: +(roofRotY + Math.PI).toFixed(4),
    rooftopBounds: {
      cx: rCx,
      cz: rCz,
      halfW: +(hw - 0.55).toFixed(2),
      halfD: +(hd - 0.55).toFixed(2),
      rotY: roofRotY,
      y: deckTopY,
    },
  };
}

/* ============================================================================
 * 3. 社湾核心地标：#14652 亮天蓝顶体育馆（verified/03 & 04）+ #14691 7 层纯白方格图书馆（verified/04 & 05）
 * ============================================================================ */

function buildLzpuValleyHeroes(mapCtx, geos, buckets) {
  const WHITE = 0xf4f6f9;
  const SKY_ROOF = 0x4c8fd6;
  const PALE_SKY = 0x9ac8e8;
  const SLATE_EAVE = 0x49535e;
  const STONE_TILE = 0xd5d7da;

  // -------------------------------------------------------------------------
  // A. #14652 社湾体育馆（(3129.0, 1945.1), 85.0×63.0m, rotY = -0.5074, 半山 +36.7m！）
  //    严格复刻 verified/03（浅灰石板大门厅竖金字「体 育 馆」+ 天蓝楼梯翼 + 高耸灰砖片墙）
  //    与 verified/04（深灰大挑檐 + 天蓝上带 + 5 大深蓝格栅幕墙窗洞）+ 卫片标志性亮天蓝金属大屋顶！
  // -------------------------------------------------------------------------
  {
    const cx = 3129.0;
    const cz = 1945.1;
    const rotY = -0.5074;
    const w = 85.0;
    const d = 63.0;
    const h = 15.8;
    const elev = sampleFootprintElevation(mapCtx, cx, cz, w, d, rotY, 36.7);
    const col = createLocalCollector(cx, elev.baseY, cz, rotY);
    const colG = createLocalCollector(cx, elev.baseY, cz, rotY);
    const colS = createLocalCollector(cx, elev.baseY, cz, rotY);

    // 1) 深埋喀斯特山坡实心毛石护坡基座（防任何角落悬空！）
    col.groundedBox(geos, 0x7d7a74, 0, 0, 0, w + 1.4, 0.85, d + 1.4, Math.max(6.5, elev.slopeSkirt + 2.0));
    // 2) 体育馆白墙主殿（下层白墙 + 上层标志性浅天蓝高窗带 #9ac8e8 + 顶部深灰大悬挑檐口）
    col.groundedBox(geos, WHITE, 0, 0.80, 0, w, 10.6, d, 0.60);
    col.box(geos, PALE_SKY, 0, 13.0, 0, w + 0.4, 3.2, d + 0.4);
    // 深灰宽挑檐带（verified/04 顶部深灰大屋檐！）
    col.box(geos, SLATE_EAVE, 0, 15.65, 0, w + 4.4, 1.65, d + 4.4);
    // 卫片超级醒目的大面积亮天蓝金属微拱双坡屋顶（#4c8fd6）
    col.gable(geos, SKY_ROOF, 0, 16.45, 0, w + 2.8, 3.2, d + 2.8);
    col.box(geos, 0xcfe2f5, 0, 19.72, 0, w + 3.0, 0.28, 1.4);

    // 3) 面向 400m 跑道（local -Z = 东北面）复刻 verified/04 上图的 5 大巨型深蓝方格幕墙窗 + 顶层连续高窗带！
    const trackZ = -d * 0.5;
    for (let i = -2; i <= 2; i++) {
      const wx = i * 13.5;
      colG.box(geos, 0x223c58, wx, 6.2, trackZ - 0.10, 7.6, 7.8, 0.16);
      // 窗格十字细铝挺
      col.box(geos, 0xc8d2dc, wx, 6.2, trackZ - 0.16, 0.16, 7.8, 0.10);
      col.box(geos, 0xc8d2dc, wx, 6.2, trackZ - 0.16, 7.6, 0.16, 0.10);
    }
    colG.box(geos, 0x294866, 0, 14.1, trackZ - 0.24, w - 8.0, 1.85, 0.14);

    // 4) 东入口立面（local +X）1:1 复刻 verified/03「浅灰分缝石板门厅 + 竖金字『体 育 馆』+ 天蓝楼梯翼 + 巨型灰砖片墙」！
    const frontX = w * 0.5;
    // 突出浅灰分缝石板门厅体量
    col.groundedBox(geos, STONE_TILE, frontX + 1.8, 0.80, -4.0, 4.4, 15.2, 11.2, elev.slopeSkirt);
    // 竖排金色「体 育 馆」正立面大字（面向东侧广场！）
    const gymQuad = makeAtlasQuad(5.2, 11.4, 'gymVert');
    gymQuad.rotateY(Math.PI * 0.5);
    colS.add(gymQuad, 0xffffff, frontX + 4.06, 9.2, -4.0, 1, 1, 1, 0, 0, 0, true);
    // 左侧浅天蓝内退楼梯翼 + 高耸灰砖阶梯片墙（verified/03 左侧极具建筑雕塑感！）
    col.groundedBox(geos, PALE_SKY, frontX + 0.6, 0.80, 6.2, 2.8, 13.8, 8.6, elev.slopeSkirt);
    col.groundedBox(geos, 0x9aa0a6, frontX + 3.4, 0.80, 11.2, 2.4, 18.8, 4.2, elev.slopeSkirt);
    // 右侧巨型深蓝方格玻璃大窗（verified/03 右上！）
    colG.box(geos, 0x223d5a, frontX + 0.12, 9.4, -17.5, 0.16, 8.8, 12.2);
    col.box(geos, 0xd4dae0, frontX + 0.18, 9.4, -17.5, 0.14, 8.8, 0.22);
    col.box(geos, 0xd4dae0, frontX + 0.18, 9.4, -17.5, 0.14, 0.22, 12.2);

    buckets.silhouetteSolid.push(...col.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }

  // -------------------------------------------------------------------------
  // B. #14691 社湾图书馆主楼（(3279.8, 1830.0), 54.6×27.4m, rotY = 2.5373, 7 层纯白方格窗阵！）
  //    严格复刻 verified/05_shewan_library_tower_karst.jpg & verified/04 下图黄腊石「图书馆」！
  // -------------------------------------------------------------------------
  {
    const cx = 3279.8;
    const cz = 1830.0;
    const rotY = 2.5373;
    const w = 54.6;
    const d = 27.4;
    const h = 26.2; // 7 层挺拔纯白方格主塔
    const elev = sampleFootprintElevation(mapCtx, cx, cz, w, d, rotY, 20.1);
    const col = createLocalCollector(cx, elev.baseY, cz, rotY);
    const colG = createLocalCollector(cx, elev.baseY, cz, rotY);
    const colS = createLocalCollector(cx, elev.baseY, cz, rotY);
    const colW = createLocalCollector(cx, elev.baseY, cz, rotY);

    // 1) 深基座与 7 层纯白核心塔体
    col.groundedBox(geos, 0xcac6be, 0, 0, 0, w + 0.9, 1.2, d + 0.9, Math.max(5.5, elev.slopeSkirt + 1.5));
    col.groundedBox(geos, WHITE, 0, 1.15, 0, w, h - 1.15, d, 0.65);
    // 顶部纯白实墙冠顶与中央竖向格栅窗（verified/05 顶层标志！）
    col.box(geos, 0xfafbfd, 0, h + 1.55, 0, w + 0.4, 3.1, d + 0.4);
    for (let gx = -3.6; gx <= 3.61; gx += 1.2) {
      col.box(geos, 0xd8dfe6, gx, h + 1.55, d * 0.5 + 0.25, 0.24, 2.2, 0.26);
    }

    // 2) 标志性「6×6 深凹纯白混凝土方格立面网格 + 两侧通高蓝绿玻璃转角带」（前后两立面均做立体格栅！）
    for (const side of [1, -1]) {
      const fz = side * (d * 0.5);
      // 两侧通高蓝绿玻璃幕墙转角竖带（verified/05 清晰可见的左右青蓝玻璃带！）
      colG.box(geos, 0x326f86, -w * 0.42, 13.6, fz + side * 0.08, 4.8, 21.5, 0.16);
      colG.box(geos, 0x326f86, w * 0.42, 13.6, fz + side * 0.08, 4.8, 21.5, 0.16);
      // 中央深凹整片暗蓝幕墙底板 + 凸出 0.65m 的立体纯白横竖方格肋网（6 列 × 6 层！）
      colG.box(geos, 0x224158, 0, 13.8, fz + side * 0.05, 34.0, 20.4, 0.14);
      for (let fl = 0; fl <= 6; fl++) {
        col.box(geos, 0xfafbfd, 0, 3.6 + fl * 3.4, fz + side * 0.36, 35.2, 0.44, 0.72);
      }
      for (let colIdx = 0; colIdx <= 6; colIdx++) {
        const lx = -17.1 + colIdx * 5.7;
        col.box(geos, 0xfafbfd, lx, 13.8, fz + side * 0.36, 0.44, 20.8, 0.72);
      }
    }

    // 3) 入口宽大花岗岩大台阶 + 井格采光雨棚 + 楼额「图 书 馆」+ 右侧黄腊石「图书馆」（verified/04 & 05！）
    const frontZ = d * 0.5;
    for (let st = 0; st < 5; st++) {
      colW.groundedBox(geos, 0xd8d4cc, 0, 0.22 * st, frontZ + 2.0 + (4 - st) * 0.85, 16.5, 0.24, 1.0, 2.8);
    }
    // 台阶两侧阶梯绿篱
    for (const sx of [-9.4, 9.4]) {
      col.groundedBox(geos, 0x437a3b, sx, 0.25, frontZ + 3.6, 2.2, 1.15, 5.2, 2.5);
    }
    // 现代井格采光悬挑雨棚（verified/04 下图白灰井格天窗雨棚！）
    col.box(geos, 0xeaeef2, 0, 4.35, frontZ + 2.4, 17.5, 0.68, 4.6);
    colG.box(geos, 0x8fd2f0, 0, 4.72, frontZ + 2.4, 13.0, 0.12, 2.6);
    const libQuad = makeAtlasQuad(12.8, 1.65, 'libFascia');
    colS.add(libQuad, 0xffffff, 0, 4.38, frontZ + 4.76, 1, 1, 1, 0, 0, 0, true);
    // 右侧标志性「黄腊景石『图书馆』」（verified/04 右下！）
    col.groundedBox(geos, 0xd6b064, 11.2, 0, frontZ + 4.8, 2.4, 2.9, 1.25, 2.2);
    const stoneQuad = makeAtlasQuad(2.1, 1.1, 'libStone');
    colS.add(stoneQuad, 0xffffff, 11.2, 1.75, frontZ + 5.46, 1, 1, 1, 0, 0, 0, true);

    buckets.silhouetteSolid.push(...col.entries);
    buckets.walkable.push(...colW.entries);
    buckets.glass.push(...colG.entries);
    buckets.signage.push(...colS.entries);
  }
}

/* ============================================================================
 * 4. 其余全部 40 栋实测校舍（100% SchoolBuildingKit.js 广西纯白+天蓝校园风貌 + 山坡深裙座！）
 * ============================================================================ */

function buildLzpuRemaining40Buildings(mapCtx, geos, buckets) {
  const emit = { solid: buckets.supportBldgs, glass: buckets.glass, boxGeo: geos.box };

  // 严格对照 verified/02 社湾山谷全景：纯白外墙 + 天蓝色屋顶女儿墙/阳台饰带 (#6aa0d8)！
  const palShewanDorm = {
    ...CAMPUS_PALETTES.gxustDormWarm,
    wall: 0xf4f6f9,
    trim: 0xfbfcfd,
    accent: 0x6aa0d8, // 社湾全景铁证：天蓝色檐口/阳台/山墙饰带！
    parapet: 0x7cb0e0,
    plinth: 0xc2c6cc,
    roof: 0xd0d5dc,
  };
  const palShewanTeach = {
    ...CAMPUS_PALETTES.gxustAcademic,
    wall: 0xf3f5f8,
    trim: 0xfbfcfd,
    accent: 0x5c94cc,
    parapet: 0xe6ecf2,
  };
  const palShewanHall = {
    ...CAMPUS_PALETTES.campusHallModern,
    wall: 0xf2f5f8,
    accent: 0x4c84bc,
  };

  // A) 西北 A 区学生宿舍群（15 栋：6 层纯白墙体 + 天蓝色女儿墙与阳台饰带 + 屋顶太阳能热水器阵列！）
  const nwDorms = [
    { cx: 2893.8, cz: 1480.3, w: 56.5, d: 11.2, rotY: -0.8869, h: 19.2, floors: 6 }, // #12307
    { cx: 2869.1, cz: 1494.7, w: 37.6, d: 10.6, rotY: 2.2202,  h: 19.2, floors: 6 }, // #12308
    { cx: 2942.0, cz: 1500.7, w: 43.3, d: 11.5, rotY: 2.1575,  h: 19.2, floors: 6 }, // #12309
    { cx: 2851.7, cz: 1518.3, w: 39.3, d: 10.9, rotY: 2.1990,  h: 19.2, floors: 6 }, // #12310
    { cx: 2901.6, cz: 1531.0, w: 31.4, d: 10.4, rotY: -0.1442, h: 19.2, floors: 6 }, // #12327
    { cx: 2834.9, cz: 1405.1, w: 48.8, d: 14.7, rotY: 2.5484,  h: 19.2, floors: 6 }, // #12329
    { cx: 2824.6, cz: 1408.6, w: 22.1, d: 7.9,  rotY: 2.5335,  h: 16.0, floors: 5 }, // #12330
    { cx: 2829.5, cz: 1544.1, w: 34.1, d: 18.0, rotY: -0.8748, h: 19.2, floors: 6 }, // #12331
    { cx: 3006.5, cz: 1446.0, w: 41.5, d: 14.0, rotY: 1.3241,  h: 16.0, floors: 5 }, // #14683
    { cx: 2991.5, cz: 1497.2, w: 33.9, d: 11.4, rotY: 2.3114,  h: 19.2, floors: 6 }, // #14693
    { cx: 3015.9, cz: 1402.1, w: 44.1, d: 11.7, rotY: -1.8581, h: 16.0, floors: 5 }, // #14955
    { cx: 3032.1, cz: 1357.1, w: 44.7, d: 8.8,  rotY: -1.8359, h: 13.0, floors: 4 }, // #15194
    { cx: 2829.3, cz: 1438.8, w: 39.7, d: 8.8,  rotY: -0.6369, h: 13.0, floors: 4 }, // #15316
    { cx: 2960.0, cz: 1541.8, w: 34.1, d: 12.4, rotY: 2.9474,  h: 16.0, floors: 5 }, // #15346
    { cx: 2842.4, cz: 1392.6, w: 40.6, d: 10.3, rotY: -0.5625, h: 16.0, floors: 5 }, // #15480
  ];
  for (const dm of nwDorms) {
    const elev = sampleFootprintElevation(mapCtx, dm.cx, dm.cz, dm.w, dm.d, dm.rotY, -1.8);
    emitDormitoryBlock(emit, {
      cx: dm.cx, cz: dm.cz, baseY: elev.baseY, w: dm.w, d: dm.d, h: dm.h, rotY: dm.rotY,
      floors: dm.floors, slopeSkirt: elev.slopeSkirt, palette: palShewanDorm,
      entranceSide: 1, balconyBothSides: dm.d >= 10.0, hasSolarHeaters: true,
    });
  }

  // B) 西北 A 区教学/门翼/后勤楼群（11 栋；其中 #12332 微东北移 4.2m 确保正门迎宾主道 100% 畅通！）
  const nwAcademic = [
    { cx: 2902.8, cz: 1345.3, w: 27.5, d: 10.7, rotY: 2.7381,  h: 18.0, floors: 5, kind: 'teach' }, // #12325
    { cx: 2920.6, cz: 1334.0, w: 17.0, d: 10.6, rotY: -0.3739, h: 16.0, floors: 5, kind: 'teach' }, // #12326
    { cx: 2872.5, cz: 1346.2, w: 10.2, d: 9.2,  rotY: -0.8319, h: 14.0, floors: 4, kind: 'hall'  }, // #12332 (退让主道)
    { cx: 2894.1, cz: 1362.8, w: 27.2, d: 7.8,  rotY: 2.7666,  h: 16.0, floors: 5, kind: 'teach' }, // #12333
    { cx: 3019.5, cz: 1308.0, w: 46.5, d: 11.0, rotY: 2.9708,  h: 17.5, floors: 5, kind: 'teach' }, // #14690
    { cx: 2992.5, cz: 1375.6, w: 28.0, d: 12.5, rotY: -1.8236, h: 14.5, floors: 4, kind: 'teach' }, // #15387
    { cx: 2807.9, cz: 1491.7, w: 28.4, d: 22.0, rotY: 2.4917,  h: 11.5, floors: 3, kind: 'hall'  }, // #12328 (A区食堂)
    { cx: 3006.2, cz: 1519.2, w: 13.3, d: 11.2, rotY: -1.2657, h: 10.5, floors: 3, kind: 'hall'  }, // #16357
    { cx: 2816.5, cz: 1354.0, w: 15.6, d: 7.6,  rotY: -2.2104, h: 7.5,  floors: 2, kind: 'hall'  }, // #16822
    { cx: 2887.3, cz: 1444.1, w: 12.6, d: 9.2,  rotY: 0.6387,  h: 10.5, floors: 3, kind: 'hall'  }, // #16865
    { cx: 2809.5, cz: 1367.8, w: 11.6, d: 6.6,  rotY: -2.1780, h: 7.2,  floors: 2, kind: 'hall'  }, // #17329
  ];
  for (const b of nwAcademic) {
    const elev = sampleFootprintElevation(mapCtx, b.cx, b.cz, b.w, b.d, b.rotY, -1.9);
    if (b.kind === 'teach') {
      emitGalleryTeachingBlock(emit, {
        cx: b.cx, cz: b.cz, baseY: elev.baseY, w: b.w, d: b.d, h: b.h, rotY: b.rotY,
        floors: b.floors, slopeSkirt: elev.slopeSkirt, palette: palShewanTeach,
        entranceSide: 1, hasEntrance: b.w >= 16, hasStairwell: b.w >= 24,
      });
    } else {
      emitCampusHallOrLab(emit, {
        cx: b.cx, cz: b.cz, baseY: elev.baseY, w: b.w, d: b.d, h: b.h, rotY: b.rotY,
        floors: b.floors, slopeSkirt: elev.slopeSkirt, palette: palShewanHall,
        entranceSide: 1, hasEntrance: b.w >= 14, hasLouvers: true,
      });
    }
  }

  // C) 东南山谷实训/教学/宿舍楼群（14 栋：高差 +10m..+38m，全部配深毛石山坡基座！）
  const seValleyBldgs = [
    { cx: 3216.0, cz: 1983.6, w: 80.1, d: 20.0, rotY: -0.5402, h: 20.5, floors: 6, kind: 'teach' }, // #14651
    { cx: 3508.4, cz: 1953.7, w: 58.9, d: 22.0, rotY: -0.2190, h: 24.0, floors: 7, kind: 'teach' }, // #14654
    { cx: 3329.4, cz: 1983.9, w: 46.6, d: 15.0, rotY: -0.4184, h: 17.5, floors: 5, kind: 'teach' }, // #14655
    { cx: 3393.7, cz: 1966.5, w: 50.2, d: 14.2, rotY: 2.8708,  h: 19.0, floors: 5, kind: 'teach' }, // #14667
    { cx: 3213.6, cz: 1684.0, w: 78.7, d: 16.0, rotY: 0.1433,  h: 21.0, floors: 6, kind: 'dorm'  }, // #14688
    { cx: 3259.6, cz: 1720.9, w: 44.3, d: 11.9, rotY: -3.0935, h: 19.2, floors: 6, kind: 'dorm'  }, // #14689
    { cx: 3331.0, cz: 1863.5, w: 55.0, d: 18.0, rotY: 2.6110,  h: 19.5, floors: 5, kind: 'teach' }, // #14692
    { cx: 3297.7, cz: 1741.5, w: 19.7, d: 10.1, rotY: -3.1314, h: 16.0, floors: 5, kind: 'dorm'  }, // #14698
    { cx: 3417.9, cz: 1838.6, w: 45.4, d: 20.0, rotY: -0.0150, h: 20.5, floors: 6, kind: 'teach' }, // #14699
    { cx: 3328.1, cz: 1765.5, w: 29.9, d: 10.6, rotY: -0.0167, h: 13.5, floors: 4, kind: 'dorm'  }, // #15451
    { cx: 3358.8, cz: 1794.7, w: 28.2, d: 9.7,  rotY: -0.0249, h: 16.0, floors: 5, kind: 'dorm'  }, // #15641
    { cx: 3563.5, cz: 1976.3, w: 26.2, d: 10.6, rotY: -1.7735, h: 10.5, floors: 3, kind: 'hall'  }, // #15691
    { cx: 3113.4, cz: 1809.6, w: 21.4, d: 11.3, rotY: -0.5893, h: 7.5,  floors: 2, kind: 'hall'  }, // #15770 (看台后配楼)
    { cx: 3272.2, cz: 1701.8, w: 13.8, d: 10.6, rotY: 0.0073,  h: 10.5, floors: 3, kind: 'hall'  }, // #16383
  ];
  for (const b of seValleyBldgs) {
    const elev = sampleFootprintElevation(mapCtx, b.cx, b.cz, b.w, b.d, b.rotY, 18.0);
    if (b.kind === 'dorm') {
      emitDormitoryBlock(emit, {
        cx: b.cx, cz: b.cz, baseY: elev.baseY, w: b.w, d: b.d, h: b.h, rotY: b.rotY,
        floors: b.floors, slopeSkirt: elev.slopeSkirt, palette: palShewanDorm,
        entranceSide: 1, balconyBothSides: b.d >= 10.0, hasSolarHeaters: true,
      });
    } else if (b.kind === 'teach') {
      emitGalleryTeachingBlock(emit, {
        cx: b.cx, cz: b.cz, baseY: elev.baseY, w: b.w, d: b.d, h: b.h, rotY: b.rotY,
        floors: b.floors, slopeSkirt: elev.slopeSkirt, palette: palShewanTeach,
        entranceSide: 1, hasEntrance: true, hasStairwell: b.w >= 26,
      });
    } else {
      emitCampusHallOrLab(emit, {
        cx: b.cx, cz: b.cz, baseY: elev.baseY, w: b.w, d: b.d, h: b.h, rotY: b.rotY,
        floors: b.floors, slopeSkirt: elev.slopeSkirt, palette: palShewanHall,
        entranceSide: 1, hasEntrance: true, hasLouvers: true,
      });
    }
  }
}

/* ============================================================================
 * 5. 山谷 400m 红跑道与暖石看台 + 3 片蓝底网球场 + 4 片北篮球场
 *    + A 区礼仪升旗校训广场 + 东南标志性圆形螺旋草坪广场（verified/02 & 卫片！）
 * ============================================================================ */

function buildLzpuSportsAndPlazas(mapCtx, school, geos, buckets, treeSpots) {
  // 1) 山谷 400m 标准红塑胶跑道 + 绿草足球场 + 暖石阶梯看台（(3145.9, 1762.8), rotY = 2.552）
  {
    const trX = 3145.9;
    const trZ = 1762.8;
    const trRot = 2.552;
    const elev = sampleFootprintElevation(mapCtx, trX, trZ, 172.0, 92.0, trRot, 18.0);
    const trY = elev.maxY + 0.08;
    const skirt = Math.max(5.0, (trY - elev.minY) + 2.5);
    const colTrW = createLocalCollector(trX, trY, trZ, trRot);
    const colTrP = createLocalCollector(trX, trY, trZ, trRot);

    const TRACK_RED = 0xa84638;
    const PITCH_GREEN = 0x5c8f46;
    const PITCH_STRIPE = 0x679d50;
    const RETAIN_STONE = 0xa6a298;
    const RETAIN_CAP = 0xc8c4ba;

    // 1) 山坡暖灰毛石/混凝土挡土墙台基（[-skirt-0.24, -0.24]，绝不用红色塑胶向下拉长！）+ 顶部浅石压顶线脚（[-0.24, 0.00]）
    colTrP.groundedBox(geos, RETAIN_STONE, 0, -0.24, 0, 82.4, 0.01, 90.4, skirt);
    colTrP.cyl(geos, RETAIN_STONE, -41.0, -skirt - 0.24, 0, 45.2, skirt, true);
    colTrP.cyl(geos, RETAIN_STONE, 41.0, -skirt - 0.24, 0, 45.2, skirt, true);
    colTrP.box(geos, RETAIN_CAP, 0, -0.12, 0, 82.8, 0.24, 90.8);
    colTrP.cyl(geos, RETAIN_CAP, -41.0, -0.24, 0, 45.4, 0.24, true);
    colTrP.cyl(geos, RETAIN_CAP, 41.0, -0.24, 0, 45.4, 0.24, true);

    // 2) 顶部 0.28m 轻薄砖红塑胶跑道面层（[0.00, +0.28]）+ 绿色条纹真草足球场（[+0.28, +0.34]）
    colTrW.box(geos, TRACK_RED, 0, 0.14, 0, 82.0, 0.28, 90.0);
    colTrW.cyl(geos, TRACK_RED, -41.0, 0.0, 0, 45.0, 0.28, true);
    colTrW.cyl(geos, TRACK_RED, 41.0, 0.0, 0, 45.0, 0.28, true);
    colTrW.box(geos, PITCH_GREEN, 0, 0.31, 0, 82.0, 0.06, 66.0);
    colTrW.cyl(geos, PITCH_GREEN, -41.0, 0.28, 0, 33.0, 0.06, true);
    colTrW.cyl(geos, PITCH_GREEN, 41.0, 0.28, 0, 33.0, 0.06, true);
    for (let i = -3; i <= 3; i++) {
      if (i % 2 === 0) colTrW.box(geos, PITCH_STRIPE, i * 11.2, 0.345, 0, 10.6, 0.02, 64.0);
    }
    for (const lz of [-43.5, -39.0, -34.5, 34.5, 39.0, 43.5]) {
      colTrW.box(geos, 0xf2f4f6, 0, 0.295, lz, 82.0, 0.02, 0.18);
    }
    colTrW.box(geos, 0xf4f6f8, 0, 0.355, 0, 0.22, 0.02, 64.0);
    colTrW.add(geos.torus, 0xf4f6f8, 0, 0.365, 0, 9.0, 0.08, 9.0);
    for (const gx of [-47.0, 47.0]) {
      colTrP.box(geos, 0xf2f4f6, gx, 1.44, -3.66, 0.12, 2.44, 0.12);
      colTrP.box(geos, 0xf2f4f6, gx, 1.44, 3.66, 0.12, 2.44, 0.12);
      colTrP.box(geos, 0xf2f4f6, gx, 2.66, 0, 0.12, 0.12, 7.44);
    }
    // 西南侧暖砖石阶梯看台（verified/04 上图清晰可见暖红棕石阶看台！）
    for (let s = 0; s < 6; s++) {
      const sh = 0.65 + s * 0.56;
      const sz = -46.8 - s * 1.45;
      colTrP.groundedBox(geos, RETAIN_STONE, 0, -0.24, sz, 66.0, 0.24, 1.5, skirt);
      colTrP.box(geos, s % 2 === 0 ? 0xb58662 : 0xc9a07d, 0, sh * 0.5, sz, 66.0, sh, 1.5);
    }

    buckets.walkable.push(...colTrW.entries);
    buckets.detailSolid.push(...colTrP.entries);
  }

  // 2) 3 片蓝底网球场（紧贴体育馆与跑道之间，深灰石挡墙基座 + 轻薄蓝色面层！）
  const tennisCourts = [
    { cx: 3130.8, cz: 1859.3, rotY: -2.053 },
    { cx: 3146.9, cz: 1868.4, rotY: 1.089 },
    { cx: 3163.1, cz: 1877.4, rotY: -2.053 },
  ];
  for (const ct of tennisCourts) {
    const elev = sampleFootprintElevation(mapCtx, ct.cx, ct.cz, 24.3, 11.4, ct.rotY, 24.0);
    const cy = elev.maxY + 0.08;
    const cW = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    const cP = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    cP.groundedBox(geos, 0xa6a298, 0, -0.10, 0, 24.6, 0.20, 11.7, Math.max(3.5, elev.slopeSkirt));
    cW.box(geos, 0x3b6592, 0, 0.04, 0, 24.3, 0.16, 11.4);
    cW.box(geos, 0x2d7ab8, 0, 0.135, 0, 21.8, 0.03, 9.6);
    cW.box(geos, 0xf4f6f8, 0, 0.155, 0, 0.14, 0.015, 9.6);
    cP.box(geos, 0xd8dfe6, 0, 0.62, 0, 0.06, 0.92, 10.0);
    buckets.walkable.push(...cW.entries);
    buckets.detailSolid.push(...cP.entries);
  }

  // 3) 西北 A 区北缘 4 片绿红标准篮球场（(2920..2970, 1305.5)）
  const bballCourts = [
    { cx: 2920.4, cz: 1305.3, rotY: 1.546 },
    { cx: 2936.7, cz: 1305.6, rotY: 1.546 },
    { cx: 2953.5, cz: 1305.7, rotY: 1.546 },
    { cx: 2969.8, cz: 1306.1, rotY: 1.546 },
  ];
  for (const ct of bballCourts) {
    const cy = sampleGroundY(mapCtx, ct.cx, ct.cz, -2.0) + 0.08;
    const cW = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    const cP = createLocalCollector(ct.cx, cy, ct.cz, ct.rotY);
    cP.groundedBox(geos, 0xa6a298, 0, -0.02, 0, 31.1, 0.04, 15.7, 1.4);
    cW.box(geos, 0xb8463a, 0, 0.06, 0, 30.8, 0.12, 15.4);
    cW.box(geos, 0x3b8658, 0, 0.135, 0, 27.6, 0.03, 13.0);
    cW.box(geos, 0xf4f6f8, 0, 0.155, 0, 0.14, 0.015, 13.0);
    for (const side of [-1, 1]) {
      cP.cyl(geos, 0x3a4858, side * 14.2, 0.12, 0, 0.08, 3.35);
      cP.box(geos, 0xf2f4f6, side * 13.4, 3.22, 0, 0.08, 1.05, 1.75);
    }
    buckets.walkable.push(...cW.entries);
    buckets.detailSolid.push(...cP.entries);
  }

  // 4) A 区中心礼仪升旗与校训广场（(2912.0, 1418.0)，正对 #12334 行政教学楼与社湾主大道！）
  const pl = school?.plazaAnchor || { x: 2912.0, z: 1418.0, rotY: -2.507 };
  let plMaxY = sampleGroundY(mapCtx, pl.x, pl.z, -2.0);
  for (const ox of [-20, 0, 20]) {
    for (const oz of [-20, 0, 20]) {
      plMaxY = Math.max(plMaxY, sampleGroundY(mapCtx, pl.x + ox, pl.z + oz, plMaxY));
    }
  }
  const plY = plMaxY + 0.08;
  const colPlW = createLocalCollector(pl.x, plY, pl.z, pl.rotY || -2.507);
  const colPlD = createLocalCollector(pl.x, plY, pl.z, pl.rotY || -2.507);
  const colPlS = createLocalCollector(pl.x, plY, pl.z, pl.rotY || -2.507);

  colPlW.groundedBox(geos, 0xd8d4ca, 0, 0.02, 0, 38.0, 0.10, 42.0, 1.2);
  colPlW.cyl(geos, 0xc7c3b8, 0, 0.125, 0, 11.5, 0.04, true);
  colPlW.cyl(geos, 0xdfdbd2, 0, 0.15, 0, 7.6, 0.03, true);

  // 白石升旗台与 16.5m 国旗杆
  const flagLx = 0;
  const flagLz = -5.0;
  colPlW.groundedBox(geos, 0xe2ded5, flagLx, 0.12, flagLz, 5.6, 0.38, 5.6, 0.85);
  colPlD.cyl(geos, 0x9aa2aa, flagLx, 0.50, flagLz, 0.34, 0.24, true);
  colPlD.add(geos.taperedPole, 0xdce4ec, flagLx, 0.50 + 8.25, flagLz, 0.12, 16.5, 0.12);
  colPlD.sphere(geos, 0xe8be46, flagLx, 0.50 + 16.65, flagLz, 0.30);

  // 校训景石（志当高 · 学当勤 · 能必强 · 技必精）
  const msLx = 12.5;
  const msLz = 8.5;
  colPlD.groundedBox(geos, 0xb8b2a6, msLx, 0.10, msLz, 5.4, 0.48, 2.0, 0.85);
  colPlD.box(geos, 0xd6d0c4, msLx, 1.55, msLz, 4.6, 2.15, 0.88);
  colPlD.box(geos, 0xe5e0d6, msLx, 2.68, msLz, 4.75, 0.22, 0.98);
  const msQuad = makeAtlasQuad(4.3, 1.55, 'mottoStone');
  colPlS.add(msQuad, 0xffffff, msLx, 1.58, msLz + 0.46, 1, 1, 1, 0, 0, 0, true);

  // 校园广播塔
  const paLx = -12.0;
  const paLz = -8.0;
  colPlD.groundedBox(geos, 0x86909c, paLx, 0.10, paLz, 0.72, 0.52, 0.72, 0.85);
  colPlD.add(geos.taperedPole, 0xd2dae2, paLx, 0.60 + 4.4, paLz, 0.10, 8.8, 0.10);
  colPlD.box(geos, 0x455364, paLx, 9.1, paLz, 1.26, 0.10, 0.10);
  for (const side of [-1, 1]) {
    colPlD.add(geos.coneHorn, 0xeaf0f5, paLx + side * 0.60, 9.14, paLz + 0.22, 0.26, 0.64, 0.26, Math.PI * 0.56, side * 0.36, 0);
  }

  buckets.walkable.push(...colPlW.entries);
  buckets.detailSolid.push(...colPlD.entries);
  buckets.signage.push(...colPlS.entries);

  // 5) 东南标志性「圆形螺旋草坪石径广场」（(3408.0, 1928.0)，verified/02 左侧 & 卫片右下超级醒目！）
  {
    const cx = 3408.0;
    const cz = 1928.0;
    const elev = sampleFootprintElevation(mapCtx, cx, cz, 44.0, 44.0, 0, 14.0);
    const cy = elev.maxY + 0.08;
    const colC = createLocalCollector(cx, cy, cz, 0);
    const sk = Math.max(4.0, elev.slopeSkirt);
    colC.cyl(geos, 0xd9d5cb, 0, -sk + 0.12, 0, 21.5, sk + 0.04, true);
    colC.cyl(geos, 0x5d8d44, 0, 0.16, 0, 16.5, 0.06, true);
    colC.cyl(geos, 0xdcd8ce, 0, 0.19, 0, 10.2, 0.06, true);
    colC.cyl(geos, 0x67984c, 0, 0.22, 0, 6.2, 0.06, true);
    colC.cyl(geos, 0xe2ded5, 0, 0.25, 0, 2.4, 0.06, true);
    buckets.walkable.push(...colC.entries);
  }

  // 校园林荫道与东南广场洋紫荆/香樟点缀
  treeSpots.push(
    { x: 2940, z: 1416, kind: 'camphor', scale: 1.32 },
    { x: 2954, z: 1442, kind: 'bauhinia', scale: 1.24 },
    { x: 2925, z: 1456, kind: 'camphor', scale: 1.28 },
    { x: 2888, z: 1408, kind: 'bauhinia', scale: 1.22 },
    { x: 3060, z: 1625, kind: 'camphor', scale: 1.38 },
    { x: 3092, z: 1665, kind: 'bauhinia', scale: 1.26 },
    { x: 3175, z: 1712, kind: 'camphor', scale: 1.35 },
    { x: 3245, z: 1775, kind: 'bauhinia', scale: 1.28 },
    { x: 3365, z: 1912, kind: 'camphor', scale: 1.34 },
    { x: 3442, z: 1930, kind: 'bauhinia', scale: 1.26 },
    { x: 3408, z: 1892, kind: 'camphor', scale: 1.30 }
  );

  const flagWorld = localToWorldXZ(pl.x, pl.z, pl.rotY || -2.507, flagLx, flagLz);
  const paWorld = localToWorldXZ(pl.x, pl.z, pl.rotY || -2.507, paLx, paLz);

  return {
    plazaPos: { x: pl.x, y: +(plY + 0.18).toFixed(2), z: pl.z },
    flagAnchor: { x: flagWorld.x, y: plY + 0.50 + 15.35, z: flagWorld.z, rotY: 0.35 },
    paSpeakerPos: { x: paWorld.x, y: plY + 9.1, z: paWorld.z },
  };
}

/* ============================================================================
 * 6. 58 顶点闭合 3D 校园围墙（浅暖黄砖柱 + 黑铁艺围栏，无缝咬合社湾正门与东南门！）
 * ============================================================================ */

function buildLzpuPerimeterWall(mapCtx, geos, buckets) {
  const gateGaps = [
    { x: 2857.0, z: 1345.3, r: 32.5 }, // 社湾主门 + 左右各 18.4m 黄砖铁艺围墙段
    { x: 3566.3, z: 1938.8, r: 12.5 }, // 东南门
  ];
  const inGap = (x, z) => {
    for (const g of gateGaps) {
      if (Math.hypot(x - g.x, z - g.z) < g.r) return true;
    }
    return false;
  };

  const col = createLocalCollector(0, 0, 0, 0);
  const colFence = createLocalCollector(0, 0, 0, 0);
  for (let i = 0; i < LZPU_RING.length; i++) {
    const [x1, z1] = LZPU_RING[i];
    const [x2, z2] = LZPU_RING[(i + 1) % LZPU_RING.length];
    const dist = Math.hypot(x2 - x1, z2 - z1);
    if (dist < 1.8) continue;
    const steps = Math.max(1, Math.round(dist / 10.5));
    const ang = Math.atan2(x2 - x1, z2 - z1);
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const mx = x1 + (x2 - x1) * ((t0 + t1) * 0.5);
      const mz = z1 + (z2 - z1) * ((t0 + t1) * 0.5);
      if (inGap(mx, mz)) continue;
      const segLen = dist / steps;
      const gy = sampleGroundY(mapCtx, mx, mz, 0);
      col.groundedBox(geos, 0xcbb896, mx, gy, mz, 0.38, 1.02, segLen, 2.2, 0, ang, 0);
      colFence.box(geos, 0x262d34, mx, gy + 2.25, mz, 0.08, 0.08, segLen, 0, ang, 0);
      colFence.box(geos, 0x262d34, mx, gy + 1.50, mz, 0.06, 0.06, segLen, 0, ang, 0);
      const px = x1 + (x2 - x1) * t0;
      const pz = z1 + (z2 - z1) * t0;
      if (!inGap(px, pz)) {
        const pgy = sampleGroundY(mapCtx, px, pz, gy);
        col.groundedBox(geos, 0xcbb896, px, pgy, pz, 0.52, 2.45, 0.52, 2.2, 0, ang, 0);
      }
    }
  }
  buckets.detailSolid.push(...col.entries);
  buckets.perimeterFence.push(...colFence.entries);
}

/* ============================================================================
 * 7. 实例化校园香樟与盛放洋紫荆树群（3 个 InstancedMesh）
 * ============================================================================ */

function buildLzpuInstancedTrees(mapCtx, treeSpots, mats) {
  const group = new THREE.Group();
  group.name = 'LzpuInstancedTrees';
  if (!treeSpots.length) return group;

  const camphors = treeSpots.filter((t) => t.kind !== 'bauhinia');
  const bauhinias = treeSpots.filter((t) => t.kind === 'bauhinia');

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 3.6, 6);
  trunkGeo.translate(0, 1.8, 0);
  const crownGeo = new THREE.DodecahedronGeometry(2.55, 1);
  crownGeo.scale(1.12, 0.78, 1.12);
  crownGeo.translate(0, 4.85, 0);

  const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunkMat, treeSpots.length);
  trunks.name = 'Lzpu_TreeTrunksInst';
  trunks.userData.walkable = false;
  trunks.userData.obstacle = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    const gy = sampleGroundY(mapCtx, t.x, t.z, -1.8);
    const sc = t.scale || 1.0;
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, i * 1.29, 0);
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
      const gy = sampleGroundY(mapCtx, t.x, t.z, -1.8);
      const sc = t.scale || 1.0;
      dummy.position.set(t.x, gy, t.z);
      dummy.rotation.set(0, i * 0.91, 0);
      dummy.scale.set(sc, sc * (0.92 + (i % 3) * 0.08), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (isPink) {
        col.setHSL(0.89 + (i % 3) * 0.015, 0.56, 0.72 + (i % 2) * 0.05);
      } else {
        col.setHSL(0.32 + (i % 4) * 0.015, 0.36, 0.35 + (i % 3) * 0.04);
      }
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  mountCrowns(camphors, mats.foliageCamphorMat, 'Lzpu_CamphorCrownsInst', false);
  mountCrowns(bauhinias, mats.foliageBauhiniaMat, 'Lzpu_BauhiniaCrownsInst', true);
  return group;
}

/* ============================================================================
 * 8. 主工厂：createLzpuCampus
 * ============================================================================ */

export function createLzpuCampus({ mapCtx = null, school } = {}) {
  const group = new THREE.Group();
  group.name = 'PublicSchoolCampus_lzpu-a';

  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'SchoolSilhouette_lzpu-a';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'SchoolDetail_lzpu-a';

  group.add(silhouetteGroup, detailGroup);

  const geos = getLzpuGeos();
  const mats = getLzpuMaterials();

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

  const gateRes = buildLzpuGates(mapCtx, school, geos, buckets, treeSpots);
  const tbRes = buildLzpuMainAdminComplex12334(mapCtx, school, geos, buckets, group);
  buildLzpuValleyHeroes(mapCtx, geos, buckets);
  buildLzpuRemaining40Buildings(mapCtx, geos, buckets);
  const plazaRes = buildLzpuSportsAndPlazas(mapCtx, school, geos, buckets, treeSpots);
  buildLzpuPerimeterWall(mapCtx, geos, buckets);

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

  mountMerged(silhouetteGroup, buckets.silhouetteSolid, mats.solidMat, 'Lzpu_SilhouetteGatesAndHeroes', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.supportBldgs, mats.solidMat, 'Lzpu_CampusSupportBuildings', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.gateSign, mats.gateWallMat, 'Lzpu_ShewanMarbleGateWallMesh', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: false, keepUv: true,
  });
  mountMerged(silhouetteGroup, buckets.signage, mats.signMat, 'Lzpu_SignageAtlasMesh', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: false, keepUv: true,
  });

  mountMerged(detailGroup, buckets.walkable, mats.walkableMat, 'Lzpu_WalkableGroundAndSports', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopDeck, mats.walkableMat, 'SchoolRooftopWalkableDeck_lzpu-a', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false,
  });
  mountMerged(detailGroup, buckets.rooftopParapet, mats.solidMat, 'SchoolRooftopParapet_lzpu-a', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.detailSolid, mats.solidMat, 'Lzpu_CampusDetailProps', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(detailGroup, buckets.perimeterFence, mats.solidMat, 'Lzpu_PerimeterFenceRails', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.glass, mats.glassMat, 'Lzpu_GlassCurtains', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.glow, mats.glowMat, 'Lzpu_NightGlowAccents', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });

  const treesGroup = buildLzpuInstancedTrees(mapCtx, treeSpots, mats);
  detailGroup.add(treesGroup);

  // 动态件 1：迎风飘扬五星红旗（A 区礼仪广场 16.5m 国旗杆）
  const flagPivot = new THREE.Group();
  flagPivot.name = 'SchoolFlagPivot_lzpu-a';
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = 'SchoolFlagMesh_lzpu-a';
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  detailGroup.add(flagPivot);

  // 动态件 2：校园广播声波脉冲光环
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = 'SchoolPaPulseRing_lzpu-a';
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(paPulseRing);

  // 校区边界范围（<= 700m 距离裁剪，0 远景 GPU 开销！）
  const bboxMinX = 2770, bboxMaxX = 3585, bboxMinZ = 1280, bboxMaxZ = 2005;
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
      mats.gateWallMat.emissiveIntensity = 0.12 + nf * 0.45;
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
    id: school?.id || 'lzpu-a',
    districtId: school?.districtId || 'school_001',
    name: school?.name || '柳州职业技术大学',
    shortName: school?.shortName || '柳州职大',
    englishName: school?.englishName || 'LIUZHOU POLYTECHNIC UNIVERSITY',
    tier: school?.tier || 'university',
    district: school?.district || '鱼峰区',
    crafted: true,
    flagship: true,
    gateStyle: 'lzpu-shewan-1to1',
    motto: school?.motto || '志当高，学当勤，能必强，技必精',
    founded: school?.founded || '1972年',
    landmarkTag: school?.landmarkTag || '社湾路28号 · 白大理石校名墙 · 喀斯特谷体育馆与图书馆',
    trivia: school?.trivia || '',
    palette: school?.palette || {},
    gatePos: gateRes.gatePos,
    gateYaw: gateRes.gateYaw,
    teleportPos: gateRes.teleportPos,
    teleportYaw: gateRes.teleportYaw,
    southeastGatePos: gateRes.southeastGatePos,
    southeastGateYaw: gateRes.southeastGateYaw,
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
