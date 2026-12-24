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
 * 柳州市人民政府 + 文昌会议中心 + 市民广场 1:1 VR 实景旗舰精雕地标（src/map/landmarks/LiuzhouCityHall.js）
 *
 * 严格对标「大美柳州 VR 全景」(`柳州全景-市政府`) 与 `geometry.json` 实测 9 栋建筑轮廓
 * (`b#10121/10126/10125/10124/10122/10123/10152/10153/10154`) 与既有水系 (`water#26`, `water#24`)：
 * 1. 市政府主楼 (`b#10121`, 118×33m, 高 ~56m)：对称白色石材格网双翼巨墩（顶沿微折角 + 内侧竖条凹窗）
 *    夹抱 12 层深青碧玻璃幕墙主立面 + 白色水平铝扣板带 + 中央深退通高玻璃中庭槽 + 深炭顶冠；
 * 2. 弧形礼仪主门厅 (`b#10126`) 与大弧形 2F 连廊：东西两翼流畅向南内凹弧线合抱至半圆形白色石材主门厅，
 *    门额居中悬挂高清红金国徽，屋顶为立体屋顶花园（椭圆形修剪绿篱 + 采光天窗 + 10 面鲜红迎风礼仪旗）；
 * 3. 东西对称 4F 院落翼楼 (`b#10125`/`b#10124`, 高 ~18.5m)：白石深青玻璃立面 + 屋顶 6×6 巨幅方格采光天窗；
 * 4. 视觉焦点——三级阶梯碧蓝叠水池 + 34m 宽三跑可步行暖砂岩礼仪大台阶（内嵌 4 块矩形修剪灌木岛）
 *    + 外侧翡翠绿静水池与双圆环黄杨模纹草坪 (`OO`)；
 * 5. 文昌会议中心 (`b#10122`, 88×46m, 高 ~24m)：飘逸弧形银白鸥翼大屋顶 + 白色交叉钢拱桁架 + 深青玻璃大厅
 *    + 北侧行政附楼 (`b#10123`/`b#10154`)；
 * 6. 市民广场（清和路以南 `Z∈[-1294..-1045]`）：嵌套于 `water#26` 护城静水池中的 106×106m
 *    陶红米白同心圆菱形石材拼花中心岛广场 + 4 座宽阔可步行石桥 + 东西 14 根民族文化白石图腾柱列阵
 *    + 东侧下沉星形花坛圆广场 + 浓荫樟榕与棕榈礼仪林（严避清和路、瑞安路、东堤路、桂中大道与 `water#24` 湖面）。
 * - 硬红线：0 动态光源，11 个可见 Mesh（<= 12），全实心封闭几何，显式 `obstacle` / `isThinBarrier` / `walkable` 标记。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// 主中轴实测基准（+X 东，+Z 南，平坦地坪 y = -2.20m）
const AXIS_X = 1216.5;
const MAIN_X0 = 1159.5;
const MAIN_X1 = 1277.0;
const MAIN_Z0 = -1439.0;
const MAIN_Z1 = -1406.5;

const WEST_W_X0 = 1066.5;
const WEST_W_X1 = 1131.0;
const WEST_W_Z0 = -1444.0;
const WEST_W_Z1 = -1393.5;

const EAST_W_X0 = 1303.5;
const EAST_W_X1 = 1361.5;
const EAST_W_Z0 = -1444.5;
const EAST_W_Z1 = -1390.0;

// 市民广场中心静水池 water#26 中心
const SQ_CX = 1214.4;
const SQ_CZ = -1198.2;

/**
 * 柳州市人民政府 + 文昌会议中心 + 市民广场统一排斥区（覆盖 gov_001/plaza_008 9 栋 h=8 建筑及广场公园，
 * 严守东堤路以东、桂中大道以西、瑞康路以南、文昌路北缘以北，避免 UrbanParks 杂树穿插精雕广场）。
 */
export const LIUZHOU_CITY_HALL_EXCLUSION = Object.freeze({
  id: 'liuzhou-city-hall',
  name: '柳州市人民政府 · 市民广场',
  stage4Dir: 'src/map/landmarks/LiuzhouCityHall.js',
  minX: 932,
  maxX: 1512,
  minZ: -1690,
  maxZ: -1038,
  polygon: [
    [938, -1690],
    [1126, -1690],
    [1126, -1536],
    [1380, -1484],
    [1512, -1480],
    [1512, -1046],
    [1024, -1038],
    [966, -1298],
    [932, -1482],
  ],
});

// ---------------------------------------------------------------------------
// 1. 地形采样与基础几何工具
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
  return getOrCreateCached(PROTO_CACHE, 'liuzhouCityHallGeos_v1', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl10 = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    const unitCyl16 = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    const unitSphere = new THREE.SphereGeometry(0.5, 10, 7);

    // 樟榕乔木原型
    const treeTrunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 4.2, 7);
    treeTrunkGeo.translate(0, 2.1, 0);
    const crownParts = [
      { geo: new THREE.DodecahedronGeometry(3.2, 1), pos: [0, 0.2, 0], scale: [1.18, 0.72, 1.15], color: 0x3b7d3e },
      { geo: new THREE.DodecahedronGeometry(2.4, 1), pos: [1.5, -0.2, 1.0], scale: [1.05, 0.68, 1.0], color: 0x4b9349 },
      { geo: new THREE.DodecahedronGeometry(2.3, 1), pos: [-1.6, -0.1, -0.9], scale: [1.04, 0.66, 1.04], color: 0x316c35 },
      { geo: new THREE.DodecahedronGeometry(2.1, 1), pos: [0.2, 1.05, -0.3], scale: [1.06, 0.64, 1.02], color: 0x5aa452 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    // 礼仪海枣棕榈树原型（粗壮棕干 + 辐射状羽叶冠）
    const palmTrunkGeo = new THREE.CylinderGeometry(0.24, 0.34, 6.2, 7);
    palmTrunkGeo.translate(0, 3.1, 0);
    const frondParts = [];
    const frondCount = 9;
    for (let i = 0; i < frondCount; i++) {
      const a = (i / frondCount) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const blade = new THREE.BoxGeometry(0.65, 0.14, 3.2);
      blade.rotateX(0.32);
      blade.translate(0, 0.15, 1.55);
      blade.rotateY(a);
      frondParts.push({ geo: blade, color: i % 2 === 0 ? 0x4e9444 : 0x3d7d37 });
      const upper = new THREE.BoxGeometry(0.55, 0.12, 2.3);
      upper.rotateX(-0.22);
      upper.translate(0, 0.65, 1.05);
      upper.rotateY(a + 0.35);
      frondParts.push({ geo: upper, color: 0x5ca44e });
    }
    const palmCrownGeo = mergeWithVertexColors(frondParts);
    for (const p of frondParts) p.geo.dispose();

    return {
      unitBox,
      unitCyl10,
      unitCyl16,
      unitSphere,
      treeTrunkGeo,
      treeCrownGeo,
      palmTrunkGeo,
      palmCrownGeo,
    };
  });
}

function pushBox(bucket, geos, x0, x1, y0, y1, z0, z1, color) {
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
  if (sx <= 0.005 || sy <= 0.005 || sz <= 0.005) return;
  bucket.push({
    geo: geos.unitBox,
    pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5],
    scale: [sx, sy, sz],
    color,
  });
}

function pushRotBox(bucket, geos, cx, cy, cz, sx, sy, sz, rotY, color) {
  bucket.push({
    geo: geos.unitBox,
    pos: [cx, cy, cz],
    rot: [0, rotY, 0],
    scale: [sx, sy, sz],
    color,
  });
}

function pushCyl(bucket, geos, x, y0, y1, z, rx, rz, color, segs = 10) {
  const h = y1 - y0;
  if (h <= 0.005) return;
  bucket.push({
    geo: segs >= 16 ? geos.unitCyl16 : geos.unitCyl10,
    pos: [x, (y0 + y1) * 0.5, z],
    scale: [rx * 2, h, rz * 2],
    color,
  });
}

function pushSphere(bucket, geos, x, y, z, rx, ry, rz, color) {
  bucket.push({
    geo: geos.unitSphere,
    pos: [x, y, z],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

/** 实心 3D 斜撑梁（从 pA 到 pB，截面宽 thickness × depth） */
function pushStrut3D(bucket, geos, a, b, thickness, color) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.05) return;
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5),
    q,
    new THREE.Vector3(thickness, len, thickness)
  );
  bucket.push({ geo: geos.unitBox, matrix: m, color });
}

// ---------------------------------------------------------------------------
// 2. 高清 1024×512 实景国徽与铭牌图集（0 Emoji）
// ---------------------------------------------------------------------------

const SIGN_UV = Object.freeze({
  emblem: { u0: 0 / 1024, u1: 256 / 1024, v0: 1 - 256 / 512, v1: 1 - 0 / 512 },
  cityHallStele: { u0: 256 / 1024, u1: 1024 / 1024, v0: 1 - 256 / 512, v1: 1 - 0 / 512 },
  conferenceSign: { u0: 0 / 1024, u1: 512 / 1024, v0: 1 - 512 / 512, v1: 1 - 256 / 512 },
  citizenSqSign: { u0: 512 / 1024, u1: 1024 / 1024, v0: 1 - 512 / 512, v1: 1 - 256 / 512 },
});

function getCityHallSignTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouCityHallSignAtlas_v1', () => {
    const surf = createScaledCanvas2D(1024, 512);
    if (!surf) {
      const tex = new THREE.DataTexture(new Uint8Array([225, 226, 228, 255]), 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
    const { canvas, ctx } = surf;
    ctx.fillStyle = '#e2e4e6';
    ctx.fillRect(0, 0, 1024, 512);

    // 1) 庄严红金中华人民共和国国徽（门厅正中，淡石底无缝融入白色曲面主门厅）
    ctx.fillStyle = '#e5e7e9';
    ctx.fillRect(0, 0, 256, 256);
    ctx.save();
    ctx.translate(128, 128);
    // 外圈金穗环与红盾
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.fillStyle = '#c8201c';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#e8bd46';
    ctx.stroke();
    // 顶部五颗金星（中星最大）
    const drawStar = (sx, sy, r) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r : r * 0.42;
        if (i === 0) ctx.moveTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
        else ctx.lineTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = '#f5d25c';
      ctx.fill();
    };
    drawStar(0, -48, 22);
    drawStar(-36, -32, 11);
    drawStar(36, -32, 11);
    drawStar(-54, -8, 11);
    drawStar(54, -8, 11);
    // 下部金色天安门剪影与齿轮基座
    ctx.fillStyle = '#f0c752';
    ctx.fillRect(-52, 8, 104, 16);
    ctx.fillRect(-42, 24, 84, 30);
    ctx.fillRect(-62, 54, 124, 14);
    ctx.fillStyle = '#c8201c';
    ctx.fillRect(-10, 34, 20, 20);
    ctx.restore();

    // 2) 柳州市人民政府汉白玉礼仪石碑
    ctx.fillStyle = '#e7e4dc';
    ctx.fillRect(256, 0, 768, 256);
    ctx.strokeStyle = '#b99c62';
    ctx.lineWidth = 6;
    ctx.strokeRect(272, 16, 736, 224);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9e261f';
    ctx.font = '900 72px "STKaiti", "Songti SC", "STZhongsong", serif';
    ctx.fillText('柳 州 市 人 民 政 府', 640, 106);
    ctx.fillStyle = '#5a564f';
    ctx.font = '700 24px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU MUNICIPAL PEOPLE\'S GOVERNMENT', 640, 182);

    // 3) 文昌会议中心横额
    ctx.fillStyle = '#243542';
    ctx.fillRect(0, 256, 512, 256);
    ctx.strokeStyle = '#c8d4de';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 270, 484, 228);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = '800 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('文 昌 会 议 中 心', 256, 362);
    ctx.fillStyle = '#9ebdd0';
    ctx.font = '600 22px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('WENCHANG CONFERENCE CENTER', 256, 430);

    // 4) 市民广场石牌
    ctx.fillStyle = '#dcd5c7';
    ctx.fillRect(512, 256, 512, 256);
    ctx.strokeStyle = '#9c5b3e';
    ctx.lineWidth = 6;
    ctx.strokeRect(526, 270, 484, 228);
    ctx.fillStyle = '#383430';
    ctx.font = '900 66px "STKaiti", "Songti SC", serif';
    ctx.fillText('柳 州 市 民 广 场', 768, 362);
    ctx.fillStyle = '#7c533e';
    ctx.font = '700 22px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU CITIZEN PLAZA', 768, 430);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

function getCityHallMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouCityHallMats_v1', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.16,
      specThreshold: 0.88,
      rimStrength: 0.18,
      shadowLift: new THREE.Color(0.16, 0.16, 0.15),
      indirectShadowTint: new THREE.Color(0.95, 0.94, 0.93),
      clayColor: 0xeae7e0,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'CityHallSolidVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.06,
      rimStrength: 0.08,
      shadowLift: new THREE.Color(0.15, 0.14, 0.12),
      indirectShadowTint: new THREE.Color(0.95, 0.93, 0.90),
      clayColor: 0xe5e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'CityHallWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.86,
      roughness: 0.14,
      metalness: 0.30,
      envMapIntensity: 1.7,
      clayColor: 0xb6cad6,
      clayOpacity: 0.45,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'CityHallGlassVC';

    // 标志性三级碧蓝叠水池高光清澈水体材质
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0x1f7e94),
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.90,
    });
    waterMat.name = 'CityHallCascadeWaterVC';

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    foliageMat.name = 'CityHallFoliageVC';
    foliageMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x634834, {
      specStrength: 0.03,
      rimStrength: 0.06,
      shadowLift: new THREE.Color(0.09, 0.07, 0.05),
      clayColor: 0xd6cfc4,
    });
    trunkMat.name = 'CityHallTrunkMat';

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffc86a),
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.08,
    });
    emissiveMat.name = 'CityHallEmissiveVC';

    const signTex = getCityHallSignTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff4dd),
      emissiveMap: signTex,
      emissiveIntensity: 0.12,
      roughness: 0.50,
      metalness: 0.06,
    });
    signMat.name = 'CityHallSignAtlasMat';

    return {
      solidMat,
      walkableMat,
      glassMat,
      waterMat,
      foliageMat,
      trunkMat,
      emissiveMat,
      signMat,
    };
  });
}

function pushSignQuad(signBuf, cx, cy, cz, nx, nz, w, h, uvRect) {
  const rx = nz, rz = -nx;
  const hw = w * 0.5, hh = h * 0.5;
  const ax = cx - rx * hw, az = cz - rz * hw;
  const bx = cx + rx * hw, bz = cz + rz * hw;
  const y0 = cy - hh, y1 = cy + hh;
  signBuf.pos.push(
    ax, y0, az, bx, y0, bz, bx, y1, bz,
    ax, y0, az, bx, y1, bz, ax, y1, az
  );
  signBuf.uv.push(
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v0, uvRect.u1, uvRect.v1,
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v1, uvRect.u0, uvRect.v1
  );
}

// ---------------------------------------------------------------------------
// 3. 柳州市人民政府建筑群（主楼 b#10121 + 弧形主门厅 b#10126 + 大弧形连廊 + 东西翼 b#10124/10125）
// ---------------------------------------------------------------------------

function buildCityHallComplex(baseY, geos, buckets, signBuf) {
  const { solid, glass, thinBarriers, walkable, foliage, emissive } = buckets;

  const STONE_WHITE = 0xe6e8ea;
  const STONE_LIGHT = 0xd8dce0;
  const STONE_PLINTH = 0xb8b5ae;
  const STONE_DARK = 0x5c646d;
  const TEAL_GLASS = 0x1c4550;
  const ATRIUM_GLASS = 0x173742;
  const CHARCOAL_CROWN = 0x2f363d;
  const ALUMINUM_BAND = 0xeef1f4;
  const FLAG_RED = 0xdc2620;

  // 抬升礼仪台基标高（与三跑大台阶顶衔接！）
  const terraceY = baseY + 3.15; // +0.95m world
  const yFoot = baseY - 1.2;

  // 1) 主楼（b#10121，56m 高对称双石墩夹深青玻璃幕墙主楼）
  const mainTopY = terraceY + 53.5; // ~56.6m above street
  const pylonW = 24.5;
  // 底座实心台基
  pushBox(solid, geos, MAIN_X0 - 1.0, MAIN_X1 + 1.0, yFoot, terraceY + 0.2, MAIN_Z0 - 1.0, MAIN_Z1 + 1.0, STONE_PLINTH);

  // 左右双白石格网巨墩（实景最具辨识度的对称 U 形画框双书立！）
  for (const [px0, px1, innerX] of [
    [MAIN_X0, MAIN_X0 + pylonW, MAIN_X0 + pylonW],
    [MAIN_X1 - pylonW, MAIN_X1, MAIN_X1 - pylonW],
  ]) {
    // 实心主石墩体块（顶部做微退阶造型呼应照片斜切顶肩）
    pushBox(solid, geos, px0, px1, terraceY, mainTopY - 2.2, MAIN_Z0, MAIN_Z1, STONE_WHITE);
    pushBox(solid, geos, px0 + 1.2, px1 - 1.2, mainTopY - 2.2, mainTopY + 1.2, MAIN_Z0 + 0.6, MAIN_Z1 - 0.6, STONE_WHITE);
    pushBox(solid, geos, px0 - 0.35, px1 + 0.35, mainTopY - 2.5, mainTopY - 1.8, MAIN_Z0 - 0.35, MAIN_Z1 + 0.35, STONE_LIGHT);

    // 水平石材分缝装饰带（12 层建筑韵律）
    for (let fl = 1; fl <= 12; fl++) {
      const fy = terraceY + fl * 4.15;
      pushBox(solid, geos, px0 - 0.14, px1 + 0.14, fy - 0.14, fy + 0.14, MAIN_Z0 - 0.14, MAIN_Z1 + 0.14, STONE_LIGHT);
    }

    // 紧靠内侧的 12 层垂直小双联暗窗（1:1 复刻照片双石墩内侧竖向窗列！）
    const dir = innerX === px1 ? -1 : 1;
    const wx = innerX + dir * 2.8;
    for (let fl = 1; fl <= 11; fl++) {
      const wy = terraceY + fl * 4.15 + 1.6;
      pushBox(glass, geos, wx - 1.35, wx + 1.35, wy - 0.72, wy + 0.72, MAIN_Z1 - 0.35, MAIN_Z1 + 0.22, TEAL_GLASS);
      pushBox(glass, geos, wx - 1.35, wx + 1.35, wy - 0.72, wy + 0.72, MAIN_Z0 - 0.22, MAIN_Z0 + 0.35, TEAL_GLASS);
    }
  }

  // 中央深青碧玻璃幕墙主体（夹在双石墩之间，向内退进 3.2m）
  const midX0 = MAIN_X0 + pylonW;
  const midX1 = MAIN_X1 - pylonW;
  const midTopY = mainTopY - 3.6;
  const glassFrontZ = MAIN_Z1 - 2.8;
  const glassBackZ = MAIN_Z0 + 2.8;

  // 实心内核结构与深青玻璃幕墙
  pushBox(solid, geos, midX0 - 0.5, midX1 + 0.5, terraceY, midTopY - 0.5, glassBackZ + 0.5, glassFrontZ - 0.5, STONE_DARK);
  // 左右两翼玻璃幕墙 + 居中 16m 宽深退中庭玻璃槽（再内凹 2.6m）
  const slotX0 = AXIS_X - 8.2;
  const slotX1 = AXIS_X + 8.2;
  pushBox(glass, geos, midX0, slotX0, terraceY, midTopY, glassFrontZ - 0.6, glassFrontZ + 0.1, TEAL_GLASS);
  pushBox(glass, geos, slotX1, midX1, terraceY, midTopY, glassFrontZ - 0.6, glassFrontZ + 0.1, TEAL_GLASS);
  pushBox(glass, geos, slotX0, slotX1, terraceY, midTopY, glassFrontZ - 3.1, glassFrontZ - 2.3, ATRIUM_GLASS);
  // 背面整面玻璃幕墙
  pushBox(glass, geos, midX0, midX1, terraceY, midTopY, glassBackZ - 0.1, glassBackZ + 0.6, TEAL_GLASS);

  // 12 道白色水平铝扣板层间腰带 + 竖向金属立挺（贯穿左右幕墙与深槽！）
  for (let fl = 1; fl <= 12; fl++) {
    const fy = terraceY + fl * 4.0;
    if (fy > midTopY - 0.5) break;
    pushBox(solid, geos, midX0, slotX0, fy - 0.24, fy + 0.24, glassFrontZ - 0.15, glassFrontZ + 0.38, ALUMINUM_BAND);
    pushBox(solid, geos, slotX1, midX1, fy - 0.24, fy + 0.24, glassFrontZ - 0.15, glassFrontZ + 0.38, ALUMINUM_BAND);
    pushBox(solid, geos, slotX0, slotX1, fy - 0.20, fy + 0.20, glassFrontZ - 2.35, glassFrontZ - 1.92, ALUMINUM_BAND);
    pushBox(solid, geos, midX0, midX1, fy - 0.22, fy + 0.22, glassBackZ - 0.36, glassBackZ + 0.15, ALUMINUM_BAND);
  }
  for (let x = midX0 + 3.4; x < midX1 - 2.0; x += 3.4) {
    const inSlot = x > slotX0 && x < slotX1;
    const fz = inSlot ? glassFrontZ - 2.25 : glassFrontZ + 0.22;
    pushBox(solid, geos, x - 0.12, x + 0.12, terraceY, midTopY, fz - 0.14, fz + 0.14, CHARCOAL_CROWN);
  }
  // 顶部深炭灰机电冠层与柔和夜景檐线
  pushBox(solid, geos, midX0 + 1.5, midX1 - 1.5, midTopY, mainTopY - 0.6, glassBackZ + 0.5, glassFrontZ - 0.4, CHARCOAL_CROWN);
  pushBox(emissive, geos, midX0, midX1, midTopY - 0.35, midTopY + 0.12, glassFrontZ + 0.22, glassFrontZ + 0.42, 0xffe4a8);

  // 2) 东西对称 4F 院落办公翼楼（b#10125 西翼 + b#10124 东翼，屋顶带标志性 6×6 采光天窗格网！）
  const wingH = 18.2;
  const wingTopY = terraceY + wingH;
  for (const [wx0, wx1, wz0, wz1] of [
    [WEST_W_X0, WEST_W_X1, WEST_W_Z0, WEST_W_Z1],
    [EAST_W_X0, EAST_W_X1, EAST_W_Z0, EAST_W_Z1],
  ]) {
    const wcx = (wx0 + wx1) * 0.5, wcz = (wz0 + wz1) * 0.5;
    pushBox(solid, geos, wx0, wx1, yFoot, terraceY + 0.15, wz0, wz1, STONE_PLINTH);
    // 翼楼内核与深青玻璃立面
    pushBox(solid, geos, wx0 + 1.4, wx1 - 1.4, terraceY, wingTopY - 0.6, wz0 + 1.4, wz1 - 1.4, STONE_WHITE);
    pushBox(glass, geos, wx0 + 0.5, wx1 - 0.5, terraceY + 1.2, wingTopY - 2.2, wz0 + 0.5, wz1 - 0.5, TEAL_GLASS);
    // 4 层白石水平环绕飘板 + 4 角厚实白石角墩
    for (let fl = 0; fl <= 4; fl++) {
      const fy = terraceY + fl * 4.2;
      pushBox(solid, geos, wx0 - 0.3, wx1 + 0.3, fy - 0.38, fy + 0.45, wz0 - 0.3, wz1 + 0.3, STONE_WHITE);
    }
    const cw = 6.2;
    for (const cx0 of [wx0 - 0.2, wx1 - cw + 0.2]) {
      for (const cz0 of [wz0 - 0.2, wz1 - cw + 0.2]) {
        pushBox(solid, geos, cx0, cx0 + cw, terraceY, wingTopY, cz0, cz0 + cw, STONE_WHITE);
      }
    }
    // 挑檐银白坡屋面环框 + 标志性中央 6×6 深青方格采光天窗阵（VR 航拍极具辨识度！）
    pushBox(solid, geos, wx0 - 1.4, wx1 + 1.4, wingTopY - 0.3, wingTopY + 1.1, wz0 - 1.4, wz1 + 1.4, ALUMINUM_BAND);
    const sx0 = wcx - 14.5, sx1 = wcx + 14.5, sz0 = wcz - 12.5, sz1 = wcz + 12.5;
    pushBox(glass, geos, sx0, sx1, wingTopY + 0.85, wingTopY + 1.32, sz0, sz1, ATRIUM_GLASS);
    for (let i = 0; i <= 6; i++) {
      const gx = sx0 + ((sx1 - sx0) * i) / 6;
      const gz = sz0 + ((sz1 - sz0) * i) / 6;
      pushBox(solid, geos, gx - 0.24, gx + 0.24, wingTopY + 1.15, wingTopY + 1.55, sz0, sz1, ALUMINUM_BAND);
      pushBox(solid, geos, sx0, sx1, wingTopY + 1.15, wingTopY + 1.55, gz - 0.24, gz + 0.24, ALUMINUM_BAND);
    }
  }

  // 主楼与东西翼之间的 3F 连体过廊
  pushBox(solid, geos, WEST_W_X1 - 0.5, MAIN_X0 + 0.5, terraceY, terraceY + 12.5, MAIN_Z0 + 6.0, MAIN_Z1 - 6.0, STONE_WHITE);
  pushBox(glass, geos, WEST_W_X1, MAIN_X0, terraceY + 1.5, terraceY + 11.2, MAIN_Z1 - 6.2, MAIN_Z1 - 5.5, TEAL_GLASS);
  pushBox(solid, geos, MAIN_X1 - 0.5, EAST_W_X0 + 0.5, terraceY, terraceY + 12.5, MAIN_Z0 + 6.0, MAIN_Z1 - 6.0, STONE_WHITE);
  pushBox(glass, geos, MAIN_X1, EAST_W_X0, terraceY + 1.5, terraceY + 11.2, MAIN_Z1 - 6.2, MAIN_Z1 - 5.5, TEAL_GLASS);

  // 3) 标志性大弧形 2F 白色石材柱廊（从西翼经主门厅优雅内凹环抱至东翼！）
  {
    const arcSegs = 22;
    const xStart = WEST_W_X0 + 18.0; // 1084.5
    const xEnd = EAST_W_X1 - 18.0;   // 1343.5
    const arcH = 10.6;
    const arcY1 = terraceY + arcH;
    for (let i = 0; i < arcSegs; i++) {
      const t0 = i / arcSegs;
      const t1 = (i + 1) / arcSegs;
      const tm = (t0 + t1) * 0.5;
      // 跳过中央弧形主门厅内核，边缘略微咬合门厅避免侧缝
      const xm = xStart + (xEnd - xStart) * tm;
      if (Math.abs(xm - AXIS_X) < 15.2) continue;

      const xA = xStart + (xEnd - xStart) * t0;
      const xB = xStart + (xEnd - xStart) * t1;
      // 平滑向南弧线外伸（两端 z=-1388 贴翼楼，中段 z=-1378 优雅抱合门厅）
      const arcZ = (t) => -1392.0 + Math.sin(t * Math.PI) * 14.0;
      const zA = arcZ(t0), zB = arcZ(t1);
      const zm = (zA + zB) * 0.5;
      const segLen = Math.hypot(xB - xA, zB - zA);
      const rotY = -Math.atan2(zB - zA, xB - xA);

      // 连廊底座 + 深青玻璃幕墙 + 顶部白色宽檐板 + 间隔白石柱
      pushRotBox(solid, geos, xm, (yFoot + terraceY) * 0.5, zm, segLen + 0.6, terraceY - yFoot + 0.1, 7.6, rotY, STONE_PLINTH);
      pushRotBox(glass, geos, xm, terraceY + arcH * 0.45, zm, segLen + 0.2, arcH - 1.8, 5.8, rotY, TEAL_GLASS);
      pushRotBox(solid, geos, xm, arcY1 - 0.9, zm, segLen + 0.7, 1.9, 8.2, rotY, STONE_WHITE);
      pushRotBox(solid, geos, xm, arcY1 + 0.25, zm, segLen + 0.5, 0.45, 7.4, rotY, CHARCOAL_CROWN);
      // 立柱分隔
      pushRotBox(solid, geos, xA, terraceY + arcH * 0.5, zA, 1.05, arcH, 7.8, rotY, STONE_WHITE);
    }
  }

  // 4) 中央半圆形白石礼仪主门厅（b#10126，正面悬挂国徽 + 屋顶花园 + 10 面迎风红旗！）
  {
    const lobCx = AXIS_X;
    const lobZBack = MAIN_Z1 - 1.0; // -1407.5
    const lobZFront = -1374.5;
    const lobW = 40.0;
    const lobH = 14.4;
    const lobTopY = terraceY + lobH;

    // 主门厅实心底座 + 矩形后段 + 前凸半圆弧形门脸
    pushBox(solid, geos, lobCx - lobW * 0.5, lobCx + lobW * 0.5, yFoot, lobTopY, lobZBack, lobZFront - 6.0, STONE_WHITE);
    // 半圆凸出立面（12 段弧形实心立面，顶面略退 4cm 避开与后段矩形顶面共面 Z-Fighting！）
    const rFront = lobW * 0.5;
    const arcCz = lobZFront - 6.5;
    pushCyl(solid, geos, lobCx, yFoot, lobTopY - 0.04, arcCz, rFront, 8.2, STONE_WHITE, 16);
    // 顶部一圈白色石材女儿墙（前弧与后矩形顶面严格错高 4cm 零共面）
    pushCyl(solid, geos, lobCx, lobTopY + 0.02, lobTopY + 1.09, arcCz, rFront + 0.25, 8.45, STONE_LIGHT, 16);
    pushBox(solid, geos, lobCx - rFront - 0.2, lobCx + rFront + 0.2, lobTopY, lobTopY + 1.05, lobZBack, arcCz, STONE_LIGHT);

    // 底层深退庄严大门廊玻璃入口
    pushBox(glass, geos, lobCx - 12.2, lobCx + 12.2, terraceY, terraceY + 5.6, lobZFront - 1.2, lobZFront + 1.9, ATRIUM_GLASS);
    // 门厅入口双白色立柱框与遮雨檐口
    pushBox(solid, geos, lobCx - 13.8, lobCx - 12.0, terraceY, terraceY + 6.0, lobZFront - 0.5, lobZFront + 2.2, STONE_WHITE);
    pushBox(solid, geos, lobCx + 12.0, lobCx + 13.8, terraceY, terraceY + 6.0, lobZFront - 0.5, lobZFront + 2.2, STONE_WHITE);
    pushBox(solid, geos, lobCx - 14.0, lobCx + 14.0, terraceY + 5.4, terraceY + 6.3, lobZFront - 0.6, lobZFront + 2.5, ALUMINUM_BAND);

    // 门厅正南高处悬挂庄严红金「国徽」！（1:1 复刻照片视觉中心）
    pushBox(solid, geos, lobCx - 2.3, lobCx + 2.3, terraceY + 7.6, terraceY + 12.2, lobZFront + 1.35, lobZFront + 1.85, STONE_WHITE);
    pushSignQuad(signBuf, lobCx, terraceY + 9.9, lobZFront + 1.90, 0, 1, 4.3, 4.3, SIGN_UV.emblem);

    // 门厅屋顶花园（翠绿草坪 + 椭圆形修剪绿篱 + 中心浅青玻璃采光天窗 + 前缘 10 面鲜红迎风旗！）
    pushBox(foliage, geos, lobCx - 18.0, lobCx + 18.0, lobTopY + 0.05, lobTopY + 0.55, lobZBack + 2.0, arcCz + 5.0, 0x458b36);
    pushCyl(foliage, geos, lobCx, lobTopY + 0.5, lobTopY + 1.65, arcCz + 4.4, 5.8, 2.4, 0x2f6a27, 10);
    pushCyl(foliage, geos, lobCx - 11.5, lobTopY + 0.5, lobTopY + 1.55, arcCz + 2.0, 4.0, 2.2, 0x3b7d2f, 10);
    pushCyl(foliage, geos, lobCx + 11.5, lobTopY + 0.5, lobTopY + 1.55, arcCz + 2.0, 4.0, 2.2, 0x3b7d2f, 10);
    pushBox(glass, geos, lobCx - 8.5, lobCx + 8.5, lobTopY + 0.45, lobTopY + 1.25, lobZBack + 5.0, lobZBack + 12.5, 0x66c4cc);
    // 前缘弧形排布 10 面礼仪红旗（VR 照片门厅屋顶一排小红旗！）
    for (let f = 0; f < 10; f++) {
      const a = Math.PI * (0.12 + (f / 9) * 0.76);
      const fx = lobCx - Math.cos(a) * (rFront - 1.4);
      const fz = arcCz + Math.sin(a) * 6.8;
      pushCyl(solid, geos, fx, lobTopY + 0.6, lobTopY + 3.4, fz, 0.07, 0.07, 0xd8dce0);
      pushBox(solid, geos, fx, fx + 1.25, lobTopY + 2.45, lobTopY + 3.3, fz - 0.06, fz + 0.06, FLAG_RED);
    }
  }

  // 5) 文昌会议中心（b#10122，NW 侧，白色交叉钢拱桁架 + 悬浮银白鸥翼大屋顶！）+ 北行政附楼（b#10123/10154）
  {
    const cx0 = 964.0, cx1 = 1051.5, cz0 = -1573.0, cz1 = -1527.0;
    const ccx = (cx0 + cx1) * 0.5, ccz = (cz0 + cz1) * 0.5;
    const confBaseY = baseY + 1.1;
    const confH = 22.0;
    const confTopY = confBaseY + confH;

    // 实心台基与底层裙房
    pushBox(solid, geos, cx0 - 2.0, cx1 + 2.0, yFoot, confBaseY, cz0 - 2.0, cz1 + 2.0, STONE_PLINTH);
    pushBox(walkable, geos, cx0 - 3.5, cx1 + 3.5, confBaseY - 0.12, confBaseY + 0.04, cz1, cz1 + 8.0, 0xd4cfc5);
    // 内退深青蓝玻璃会议厅核心
    pushBox(solid, geos, cx0 + 4.5, cx1 - 4.5, confBaseY, confTopY - 2.2, cz0 + 3.5, cz1 - 3.5, STONE_DARK);
    pushBox(glass, geos, cx0 + 3.5, cx1 - 3.5, confBaseY + 0.5, confTopY - 2.4, cz0 + 2.5, cz1 - 2.5, TEAL_GLASS);
    // 顶部悬浮微拱银白鸥翼大屋盖（双层错落挑檐）
    pushBox(solid, geos, cx0 - 3.5, cx1 + 3.5, confTopY - 2.0, confTopY - 0.4, cz0 - 3.0, cz1 + 3.0, ALUMINUM_BAND);
    pushBox(solid, geos, cx0 + 6.0, cx1 - 6.0, confTopY - 0.4, confTopY + 1.8, cz0 + 4.0, cz1 - 4.0, STONE_WHITE);
    pushBox(solid, geos, cx0 + 18.0, cx1 - 18.0, confTopY + 1.8, confTopY + 3.2, cz0 + 10.0, cz1 - 10.0, STONE_LIGHT);

    // 标志性四面白色交叉钢拱桁架（X-arches，对应 VR 照片左上角文昌会议中心！）
    const bays = 4;
    const bayW = (cx1 - cx0 - 4.0) / bays;
    for (const fz of [cz1 - 0.8, cz0 + 0.8]) {
      for (let i = 0; i < bays; i++) {
        const bx0 = cx0 + 2.0 + i * bayW;
        const bx1 = bx0 + bayW;
        const bMid = (bx0 + bx1) * 0.5;
        pushStrut3D(solid, geos, [bx0, confBaseY, fz], [bMid, confTopY - 1.8, fz], 0.92, STONE_WHITE);
        pushStrut3D(solid, geos, [bx1, confBaseY, fz], [bMid, confTopY - 1.8, fz], 0.92, STONE_WHITE);
        pushStrut3D(solid, geos, [bx0, confTopY - 1.8, fz], [bMid, confBaseY + 6.0, fz], 0.65, STONE_LIGHT);
        pushStrut3D(solid, geos, [bx1, confTopY - 1.8, fz], [bMid, confBaseY + 6.0, fz], 0.65, STONE_LIGHT);
      }
    }
    // 南立面「文昌会议中心」铭牌
    pushBox(solid, geos, ccx - 9.0, ccx + 9.0, confBaseY + 5.2, confBaseY + 7.8, cz1 + 2.2, cz1 + 2.8, CHARCOAL_CROWN);
    pushSignQuad(signBuf, ccx, confBaseY + 6.5, cz1 + 2.84, 0, 1, 17.2, 2.3, SIGN_UV.conferenceSign);

    // 北侧行政附楼群（b#10123 / b#10154 / b#10152 / b#10153：5F 白石红檐现代院落办公楼，呼应照片左上红檐白楼！）
    const ax0 = 946.0, ax1 = 1056.0, az0 = -1675.0, az1 = -1635.0;
    const annH = 19.5;
    pushBox(solid, geos, ax0, ax1, yFoot, baseY + annH, az0, az1, STONE_WHITE);
    pushBox(glass, geos, ax0 + 3.0, ax1 - 3.0, baseY + 2.5, baseY + annH - 2.2, az1 - 0.4, az1 + 0.35, TEAL_GLASS);
    for (let fl = 1; fl <= 4; fl++) {
      pushBox(solid, geos, ax0 - 0.3, ax1 + 0.3, baseY + fl * 3.8 - 0.3, baseY + fl * 3.8 + 0.35, az0 - 0.3, az1 + 0.3, STONE_WHITE);
    }
    // 顶部红褐檐口压条（直接呼应照片左上角文昌会议中心背后的白墙红顶大楼！）
    pushBox(solid, geos, ax0 - 0.8, ax1 + 0.8, baseY + annH, baseY + annH + 1.4, az0 - 0.8, az1 + 0.8, 0xa23d32);
    pushBox(solid, geos, ax0 + 1.5, ax1 - 1.5, baseY + annH + 0.8, baseY + annH + 1.5, az0 + 1.5, az1 - 1.5, 0x7c7f84);
  }
}

// ---------------------------------------------------------------------------
// 4. 市政府南前场视觉焦点：34m 宽三跑可步行大台阶 + 三级阶梯碧蓝叠水池 + 双环模纹绿坪
// ---------------------------------------------------------------------------

function buildCascadingPoolsAndStairs(baseY, geos, buckets, signBuf, palmSpots, treeSpots) {
  const { solid, thinBarriers, walkable, water, foliage } = buckets;

  const terraceY = baseY + 3.15;
  const plazaY = baseY + 0.14; // -2.06m
  const yFoot = baseY - 1.0;

  const SANDSTONE_A = 0xdad2c0;
  const SANDSTONE_B = 0xcec4b0;
  const WHITE_MARBLE = 0xe8e6e0;
  const TERRACOTTA_TRIM = 0xa83b32;
  const AQUA_TOP = 0x52d4e8;
  const AQUA_MID = 0x36bdd4;
  const AQUA_LOW = 0x26a4be;
  const EMERALD_BASIN = 0x388e6e;
  const FOAM_WHITE = 0xeaf8fc;

  // 1) 上层大礼仪平台（紧贴弧形主门厅与东西弧廊前，Z ∈ [-1388, -1356]）
  pushBox(solid, geos, 1068.0, 1364.0, yFoot, terraceY - 0.16, -1388.0, -1356.0, 0xb8b4ac);
  pushBox(walkable, geos, 1068.0, 1364.0, terraceY - 0.16, terraceY, -1388.0, -1356.0, SANDSTONE_A);
  // 弧形红色礼仪边道（还原照片主门厅前两侧醒目砖红色弯道带！）
  pushBox(walkable, geos, 1072.0, 1188.0, terraceY - 0.04, terraceY + 0.03, -1373.0, -1370.4, TERRACOTTA_TRIM);
  pushBox(walkable, geos, 1245.0, 1360.0, terraceY - 0.04, terraceY + 0.03, -1373.0, -1370.4, TERRACOTTA_TRIM);

  // 2) 中央 34m 宽三跑可步行暖砂岩礼仪大台阶（Z = -1356 -> -1322，每级踏高 0.15m，顺畅可走！）
  const stairX0 = AXIS_X - 17.5; // 1199.0
  const stairX1 = AXIS_X + 17.5; // 1234.0
  const totalSteps = 20;
  const stairZ0 = -1356.0;
  const stairZ1 = -1322.0;
  const stepDz = (stairZ1 - stairZ0) / totalSteps;

  // 台阶实体底层支撑与 20 级平滑可步行踏步（中间含两处宽大缓冲歇台）
  for (let s = 0; s < totalSteps; s++) {
    const sz0 = stairZ0 + s * stepDz;
    const sz1 = sz0 + stepDz + 0.06;
    const syTop = terraceY - ((s + 1) / totalSteps) * (terraceY - plazaY);
    pushBox(walkable, geos, stairX0, stairX1, yFoot, syTop, sz0, sz1, s % 2 === 0 ? SANDSTONE_A : SANDSTONE_B);
  }
  // 嵌入台阶内的 4 块矩形白石框修剪绿篱岛（实心绿篱芯 + 内嵌 walkable 顶板防跳陷 + 有机日漫灌木叶团！）
  const chGreens = [0x3d8840, 0x52a34c, 0x357838, 0x6ab855];
  const chBlossoms = [0xeb8bb0, 0xf3aec7, 0xf7e7cb];
  for (const sgn of [-1, 1]) {
    const hx = AXIS_X + sgn * 8.4;
    for (const [hz0, hz1, hy] of [
      [-1351.0, -1344.5, terraceY - 0.9],
      [-1336.5, -1325.5, plazaY + 0.55],
    ]) {
      pushBox(solid, geos, hx - 1.85, hx + 1.85, yFoot, hy + 0.48, hz0, hz1, WHITE_MARBLE);
      pushBox(solid, geos, hx - 1.62, hx + 1.62, hy + 0.44, hy + 0.96, hz0 + 0.22, hz1 - 0.22, 0x337037);
      pushBox(solid, geos, hx - 1.56, hx + 1.56, hy + 0.92, hy + 1.26, hz0 + 0.28, hz1 - 0.28, 0x3b7d3c);
      pushBox(solid, geos, hx - 0.18, hx + 0.18, hy + 0.44, hy + 1.26, hz0 + 0.30, hz1 - 0.30, 0x2e6833);
      pushBox(walkable, geos, hx - 1.64, hx + 1.64, hy + 0.90, hy + 0.96, hz0 + 0.20, hz1 - 0.20, 0x418641);
      const lenZ = hz1 - hz0;
      const nM = Math.max(4, Math.round(lenZ / 1.55));
      for (let m = 0; m < nM; m++) {
        const mz = hz0 + 0.7 + ((m + 0.5) / nM) * (lenZ - 1.4);
        const mx = hx + (m % 2 === 0 ? 0.38 : -0.38);
        pushSphere(foliage, geos, mx, hy + 1.08 + (m % 2) * 0.08, mz, 0.98, 0.54, 1.02, chGreens[m % chGreens.length]);
        if (m % 3 === 1) pushSphere(foliage, geos, mx - 0.18, hy + 1.50, mz + 0.15, 0.26, 0.18, 0.26, chBlossoms[m % chBlossoms.length]);
      }
    }
  }
  // 台阶底部宽阔棋盘格前坪（Z ∈ [-1322, -1313]，严守清和路 Z=-1308 北缘！）
  pushBox(walkable, geos, 1054.0, 1378.0, yFoot, plazaY, -1322.0, -1313.5, SANDSTONE_B);
  for (let x = 1060; x <= 1372; x += 12) {
    pushBox(walkable, geos, x - 0.45, x + 0.45, plazaY - 0.02, plazaY + 0.025, -1321.5, -1314.0, 0x9b8c76);
  }

  // 3) 东西对称「三级阶梯碧蓝叠水池」（Z ∈ [-1356..-1322] × 每侧宽 ~56m！）
  //    所有外围叠水石壁高度 >= 0.48m（obstacle=true），严格符合碰撞硬门禁！
  for (const sgn of [-1, 1]) {
    const innerEdge = AXIS_X + sgn * 18.0; // 贴台阶边
    const tierSpan = (xA, xB) => (xA < xB ? [xA, xB] : [xB, xA]);

    // 第一阶（高层 L 形叠水平台 + 方形浅碧镜池）
    const [t1x0, t1x1] = tierSpan(innerEdge, innerEdge + sgn * 46.0);
    const t1Y = terraceY - 0.55;
    pushBox(solid, geos, t1x0, t1x1, yFoot, t1Y, -1356.0, -1344.0, WHITE_MARBLE);
    pushBox(water, geos, t1x0 + 1.4, t1x1 - 1.4, t1Y - 0.12, t1Y + 0.05, -1354.5, -1345.2, AQUA_TOP);
    // 溢流白色水帘唇边
    pushBox(water, geos, t1x0 + 1.0, t1x1 - 1.0, t1Y - 0.85, t1Y + 0.06, -1345.2, -1344.4, FOAM_WHITE);
    // 上层观景花坛岛（实心白石台 + 双阶实心绿篱芯至+1.26m + walkable 顶板 + 圆润灌木叶团，彻底防走入/跳入！）
    const [i1x0, i1x1] = tierSpan(innerEdge + sgn * 4.0, innerEdge + sgn * 28.0);
    pushBox(solid, geos, i1x0, i1x1, t1Y - 0.2, terraceY + 0.15, -1355.5, -1347.5, WHITE_MARBLE);
    pushBox(solid, geos, i1x0 + 0.8, i1x1 - 0.8, terraceY + 0.10, terraceY + 0.96, -1354.7, -1348.3, 0x337037);
    pushBox(solid, geos, i1x0 + 0.9, i1x1 - 0.9, terraceY + 0.92, terraceY + 1.26, -1354.6, -1348.4, 0x3b7d3c);
    pushBox(walkable, geos, i1x0 + 0.75, i1x1 - 0.75, terraceY + 0.90, terraceY + 0.96, -1354.75, -1348.25, 0x418641);
    const spanX = i1x1 - i1x0 - 2.4;
    const nIm = Math.max(6, Math.round(spanX / 2.2));
    for (let m = 0; m < nIm; m++) {
      const mx = i1x0 + 1.2 + ((m + 0.5) / nIm) * spanX;
      const mz = -1351.5 + (m % 2 === 0 ? 0.75 : -0.75);
      pushSphere(foliage, geos, mx, terraceY + 1.10 + (m % 2) * 0.08, mz, 1.48, 0.56, 1.42, chGreens[m % chGreens.length]);
    }

    // 第二阶（中层碧蓝宽叠水池）
    const [t2x0, t2x1] = tierSpan(innerEdge, innerEdge + sgn * 56.0);
    const t2Y = terraceY - 1.45;
    pushBox(solid, geos, t2x0, t2x1, yFoot, t2Y, -1344.0, -1333.0, WHITE_MARBLE);
    pushBox(water, geos, t2x0 + 1.2, t2x1 - 1.2, t2Y - 0.12, t2Y + 0.05, -1343.2, -1334.0, AQUA_MID);
    pushBox(water, geos, t2x0 + 1.0, t2x1 - 1.0, t2Y - 0.78, t2Y + 0.06, -1334.0, -1333.2, FOAM_WHITE);

    // 第三阶（下层最宽碧蓝大水池）
    const [t3x0, t3x1] = tierSpan(innerEdge, innerEdge + sgn * 66.0);
    const t3Y = plazaY + 0.52;
    pushBox(solid, geos, t3x0, t3x1, yFoot, t3Y, -1333.0, -1322.2, WHITE_MARBLE);
    pushBox(water, geos, t3x0 + 1.2, t3x1 - 1.2, t3Y - 0.14, t3Y + 0.05, -1332.2, -1323.4, AQUA_LOW);
    // 池边低栏杆/石压顶（isThinBarrier）
    pushBox(thinBarriers, geos, t3x0, t3x1, t3Y, t3Y + 0.28, -1323.1, -1322.2, WHITE_MARBLE);

    // 外侧大面积翡翠绿静水镜池（环抱三级碧蓝叠水池外翼，对应照片两侧翠绿大水镜！）
    const [gX0, gX1] = tierSpan(innerEdge + sgn * 66.0, innerEdge + sgn * 94.0);
    pushBox(solid, geos, gX0, gX1, yFoot, plazaY + 0.50, -1356.0, -1322.2, WHITE_MARBLE);
    pushBox(water, geos, gX0 + 1.0, gX1 - 1.0, plazaY + 0.36, plazaY + 0.52, -1355.0, -1323.4, EMERALD_BASIN);

    // 最外侧双圆环黄杨模纹草坪 (`OO`) — 外草坪 walkable=true，双环黄杨配实心核+walkable顶板+雕塑叶冠（零穿模！）
    const [lX0, lX1] = tierSpan(innerEdge + sgn * 95.0, innerEdge + sgn * 126.0);
    const lCx = (lX0 + lX1) * 0.5;
    pushBox(walkable, geos, lX0, lX1, yFoot, plazaY + 0.08, -1358.0, -1322.0, 0x6ba649);
    for (const cz of [-1347.5, -1331.0]) {
      pushCyl(solid, geos, lCx, plazaY + 0.08, plazaY + 1.24, cz, 6.2, 6.2, 0x337234, 16);
      pushBox(solid, geos, lCx - 0.20, lCx + 0.20, plazaY + 0.08, plazaY + 1.24, cz - 5.8, cz + 5.8, 0x2e6833);
      pushCyl(walkable, geos, lCx, plazaY + 0.86, plazaY + 0.92, cz, 6.15, 6.15, 0x458d42, 16);
      pushCyl(foliage, geos, lCx, plazaY + 0.96, plazaY + 1.28, cz, 3.8, 3.8, 0x72ad4e, 16);
      for (let m = 0; m < 12; m++) {
        const a = (m / 12) * Math.PI * 2;
        pushSphere(foliage, geos, lCx + Math.cos(a) * 4.8, plazaY + 1.08 + (m % 2) * 0.08, cz + Math.sin(a) * 4.8, 1.48, 0.56, 1.48, chGreens[m % chGreens.length]);
      }
    }

    // 弧廊前海枣棕榈礼仪树列 + 外缘常绿大乔木
    for (let k = 0; k < 5; k++) {
      const px = innerEdge + sgn * (12.0 + k * 15.5);
      palmSpots.push({ x: px, y: terraceY, z: -1366.5, scale: 0.92 + (k % 2) * 0.10 });
    }
    treeSpots.push({ x: lCx + sgn * 12.0, y: plazaY, z: -1356.0, scale: 1.24 });
    treeSpots.push({ x: lCx + sgn * 14.0, y: plazaY, z: -1374.0, scale: 1.28 });
    treeSpots.push({ x: lCx + sgn * 10.0, y: plazaY, z: -1392.0, scale: 1.22 });
  }

  // 前坪东侧「柳州市人民政府」汉白玉礼仪石碑
  const stX = AXIS_X + 26.0, stZ = -1317.5;
  pushBox(solid, geos, stX - 4.8, stX + 4.8, yFoot, plazaY + 0.55, stZ - 1.1, stZ + 1.1, WHITE_MARBLE);
  pushBox(solid, geos, stX - 4.2, stX + 4.2, plazaY + 0.55, plazaY + 3.05, stZ - 0.55, stZ + 0.55, 0xe7e4dc);
  pushSignQuad(signBuf, stX, plazaY + 1.80, stZ + 0.58, 0, 1, 7.8, 2.25, SIGN_UV.cityHallStele);
}

// ---------------------------------------------------------------------------
// 5. 市民广场（清和路以南：同心圆菱形中心岛 + 4 桥 + 14 根民族文化图腾柱 + 东侧星形下沉广场）
// ---------------------------------------------------------------------------

function buildCitizenSquare(baseY, geos, buckets, signBuf, palmSpots, treeSpots) {
  const { solid, thinBarriers, walkable, foliage, emissive } = buckets;

  const yFoot = baseY - 1.2;
  const islandY = baseY + 0.94; // -1.26m（高出 water#26 -2.14m 约 0.88m，确保 560m 航拍绝无深度穿透水色！）
  const plazaY = baseY + 0.14;  // -2.06m

  const CREAM_STONE = 0xdfd8ca;
  const WARM_SAND = 0xd3c4ab;
  const TERRACOTTA = 0xb45c43;
  const DARK_SLATE = 0x5c6066;
  const TOTEM_WHITE = 0xebe9e3;
  const BRONZE_RING = 0x8e6b3f;

  // 1) 市民广场中央 106×106m 同心圆菱形拼花岛广场（嵌于 water#26 [1142.5..1286.3, -1269.9..-1126.6] 之中！）
  const halfIsl = 52.0;
  // 岛周实心护岸挡墙 + 可步行主坪
  pushBox(solid, geos, SQ_CX - halfIsl - 0.9, SQ_CX + halfIsl + 0.9, yFoot, islandY - 0.08, SQ_CZ - halfIsl - 0.9, SQ_CZ + halfIsl + 0.9, 0x9c9890);
  pushBox(walkable, geos, SQ_CX - halfIsl, SQ_CX + halfIsl, islandY - 0.10, islandY, SQ_CZ - halfIsl, SQ_CZ + halfIsl, CREAM_STONE);

  // 标志性「旋转菱形 + 陶红米白同心圆」礼仪拼花（清晰复刻 VR 市民广场航拍图案！）
  pushRotBox(walkable, geos, SQ_CX, islandY + 0.012, SQ_CZ, 66.0, 0.03, 66.0, Math.PI * 0.25, WARM_SAND);
  pushRotBox(walkable, geos, SQ_CX, islandY + 0.024, SQ_CZ, 58.0, 0.03, 58.0, Math.PI * 0.25, TERRACOTTA);
  pushCyl(walkable, geos, SQ_CX, islandY + 0.025, islandY + 0.055, SQ_CZ, 32.0, 32.0, CREAM_STONE, 16);
  pushCyl(walkable, geos, SQ_CX, islandY + 0.04, islandY + 0.072, SQ_CZ, 24.0, 24.0, TERRACOTTA, 16);
  pushCyl(walkable, geos, SQ_CX, islandY + 0.055, islandY + 0.088, SQ_CZ, 16.5, 16.5, CREAM_STONE, 16);
  pushCyl(walkable, geos, SQ_CX, islandY + 0.07, islandY + 0.105, SQ_CZ, 8.5, 8.5, DARK_SLATE, 16);

  // 中心礼仪铜鼓雕塑基座与光环（柳州民族文化焦点，0 动态光源）
  pushCyl(solid, geos, SQ_CX, islandY + 0.08, islandY + 1.15, SQ_CZ, 4.4, 4.4, WARM_SAND, 16);
  pushCyl(solid, geos, SQ_CX, islandY + 1.15, islandY + 3.4, SQ_CZ, 2.6, 2.2, BRONZE_RING, 16);
  pushCyl(emissive, geos, SQ_CX, islandY + 3.4, islandY + 3.85, SQ_CZ, 2.75, 2.75, 0xffd27a, 16);

  // 岛边缘 4 段转角石栏杆（留出四面宽阔桥口，isThinBarrier=true）
  const brHalf = 10.5;
  for (const sgn of [-1, 1]) {
    const ez = SQ_CZ + sgn * (halfIsl - 0.35);
    pushBox(thinBarriers, geos, SQ_CX - halfIsl, SQ_CX - brHalf, islandY, islandY + 0.72, ez - 0.32, ez + 0.32, TOTEM_WHITE);
    pushBox(thinBarriers, geos, SQ_CX + brHalf, SQ_CX + halfIsl, islandY, islandY + 0.72, ez - 0.32, ez + 0.32, TOTEM_WHITE);
    const ex = SQ_CX + sgn * (halfIsl - 0.35);
    pushBox(thinBarriers, geos, ex - 0.32, ex + 0.32, islandY, islandY + 0.72, SQ_CZ - halfIsl, SQ_CZ - brHalf, TOTEM_WHITE);
    pushBox(thinBarriers, geos, ex - 0.32, ex + 0.32, islandY, islandY + 0.72, SQ_CZ + brHalf, SQ_CZ + halfIsl, TOTEM_WHITE);
  }

  // 2) 四座跨静水池宽阔可步行礼仪石桥（北接市政府、南接湖滨步道、东接星形下沉广场、西接西公园 + 岸端 5 级平滑踏步）
  const moatHalf = 74.5; // water#26 半径 ~72m
  const bridgeSpecs = [
    { bx0: SQ_CX - brHalf, bx1: SQ_CX + brHalf, bz0: SQ_CZ - moatHalf, bz1: SQ_CZ - halfIsl + 1.0, alongZ: true, dir: -1 },  // 北桥
    { bx0: SQ_CX - brHalf, bx1: SQ_CX + brHalf, bz0: SQ_CZ + halfIsl - 1.0, bz1: SQ_CZ + moatHalf, alongZ: true, dir: 1 },   // 南桥
    { bx0: SQ_CX - moatHalf, bx1: SQ_CX - halfIsl + 1.0, bz0: SQ_CZ - brHalf, bz1: SQ_CZ + brHalf, alongZ: false, dir: -1 }, // 西桥
    { bx0: SQ_CX + halfIsl - 1.0, bx1: SQ_CX + moatHalf, bz0: SQ_CZ - brHalf, bz1: SQ_CZ + brHalf, alongZ: false, dir: 1 },  // 东桥
  ];
  for (const br of bridgeSpecs) {
    const { bx0, bx1, bz0, bz1, alongZ, dir } = br;
    pushBox(solid, geos, bx0, bx1, yFoot, islandY - 0.14, bz0, bz1, 0x98948c);
    pushBox(walkable, geos, bx0, bx1, islandY - 0.14, islandY, bz0, bz1, WARM_SAND);
    // 岸端 5 级平滑可步行石阶（每级高 0.16m，无缝从 plazaY 升至 islandY）
    const stCount = 5;
    const stRun = 0.72;
    for (let s = 0; s < stCount; s++) {
      const sy = islandY - ((s + 1) / stCount) * (islandY - plazaY);
      if (alongZ) {
        const zEdge = dir < 0 ? bz0 : bz1;
        const szA = zEdge + dir * s * stRun;
        const szB = szA + dir * (stRun + 0.06);
        pushBox(walkable, geos, bx0, bx1, yFoot, sy, Math.min(szA, szB), Math.max(szA, szB), s % 2 === 0 ? CREAM_STONE : WARM_SAND);
      } else {
        const xEdge = dir < 0 ? bx0 : bx1;
        const sxA = xEdge + dir * s * stRun;
        const sxB = sxA + dir * (stRun + 0.06);
        pushBox(walkable, geos, Math.min(sxA, sxB), Math.max(sxA, sxB), yFoot, sy, bz0, bz1, s % 2 === 0 ? CREAM_STONE : WARM_SAND);
      }
    }
    // 两侧低矮白石桥栏
    if (alongZ) {
      pushBox(thinBarriers, geos, bx0 - 0.45, bx0 + 0.15, islandY, islandY + 0.78, bz0, bz1, TOTEM_WHITE);
      pushBox(thinBarriers, geos, bx1 - 0.15, bx1 + 0.45, islandY, islandY + 0.78, bz0, bz1, TOTEM_WHITE);
    } else {
      pushBox(thinBarriers, geos, bx0, bx1, islandY, islandY + 0.78, bz0 - 0.45, bz0 + 0.15, TOTEM_WHITE);
      pushBox(thinBarriers, geos, bx0, bx1, islandY, islandY + 0.78, bz1 - 0.15, bz1 + 0.45, TOTEM_WHITE);
    }
  }

  // 3) 静水池外圈石材环湖步道（四条干净贴地可步行步道，外缘无缝衔接广场公园）
  pushBox(walkable, geos, 1126.0, 1304.0, yFoot, plazaY, -1291.0, -1270.0, CREAM_STONE); // 北礼仪入口坪
  pushBox(walkable, geos, 1126.0, 1304.0, yFoot, plazaY, -1126.5, -1104.0, CREAM_STONE); // 南湖滨步道
  pushBox(walkable, geos, 1122.0, 1142.5, yFoot, plazaY, -1272.0, -1124.0, CREAM_STONE); // 西图腾柱廊道
  pushBox(walkable, geos, 1286.5, 1308.0, yFoot, plazaY, -1272.0, -1124.0, CREAM_STONE); // 东图腾柱廊道

  // 市民广场东入口迎宾牌石（面对桂中大道 & Shot 3 视角！）
  const sqSignX = 1412.0, sqSignZ = -1198.0;
  pushBox(solid, geos, sqSignX - 1.2, sqSignX + 1.2, yFoot, plazaY + 3.2, sqSignZ - 4.6, sqSignZ + 4.6, 0xdcd5c7);
  pushSignQuad(signBuf, sqSignX + 1.24, plazaY + 1.85, sqSignZ, 1, 0, 8.4, 2.35, SIGN_UV.citizenSqSign);

  // 4) 东西对称 14 根民族文化白石图腾柱（每侧 7 根，高 8.8m，VR 市民广场最具地标感立面！）
  for (const tx of [1132.5, 1296.5]) {
    for (let i = 0; i < 7; i++) {
      const tz = -1260.0 + i * 20.6;
      if (Math.abs(tz - SQ_CZ) < 11.5) continue; // 避开东西石桥口
      // 方形基座 + 浮雕石柱身 + 双青铜环箍 + 暖光灯冠
      pushBox(solid, geos, tx - 1.35, tx + 1.35, yFoot, plazaY + 1.15, tz - 1.35, tz + 1.35, WARM_SAND);
      pushCyl(solid, geos, tx, plazaY + 1.15, plazaY + 7.6, tz, 0.72, 0.62, TOTEM_WHITE, 10);
      pushCyl(solid, geos, tx, plazaY + 3.2, plazaY + 3.6, tz, 0.84, 0.84, BRONZE_RING, 10);
      pushCyl(solid, geos, tx, plazaY + 5.8, plazaY + 6.2, tz, 0.80, 0.80, BRONZE_RING, 10);
      pushCyl(solid, geos, tx, plazaY + 7.6, plazaY + 8.3, tz, 0.96, 0.96, TOTEM_WHITE, 10);
      pushSphere(emissive, geos, tx, plazaY + 8.75, tz, 0.46, 0.46, 0.46, 0xffe096);
    }
  }

  // 5) 东翼标志性「阶梯星形圆形下沉广场」（中心 (1364, -1198), R=34m — Shot 3 正前方醒目实景！）
  {
    const ex = 1364.0, ez = SQ_CZ;
    pushCyl(walkable, geos, ex, yFoot, plazaY + 0.08, ez, 34.0, 34.0, CREAM_STONE, 16);
    pushCyl(walkable, geos, ex, plazaY + 0.06, plazaY + 0.14, ez, 27.0, 27.0, TERRACOTTA, 16);
    pushCyl(walkable, geos, ex, plazaY + 0.12, plazaY + 0.20, ez, 20.5, 20.5, WARM_SAND, 16);
    // 8 角几何星形拼花（两块正交 45° 陶红方砖）
    pushRotBox(walkable, geos, ex, plazaY + 0.22, ez, 22.0, 0.04, 22.0, 0, TERRACOTTA);
    pushRotBox(walkable, geos, ex, plazaY + 0.225, ez, 22.0, 0.04, 22.0, Math.PI * 0.25, TERRACOTTA);
    pushCyl(walkable, geos, ex, plazaY + 0.24, plazaY + 0.30, ez, 9.5, 9.5, CREAM_STONE, 16);
    // 环周对称修剪花坛与棕榈柱阵（实心石池+实心灌木芯+可行走顶板+有机叶团与碎花，杜绝跳入！）
    const starGreens = [0x459241, 0x5eb14e, 0x397c3c, 0x74c15b];
    const starFlowers = [0xeb8bb0, 0xf3aec7, 0xf7e7cb];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const fx = ex + Math.cos(a) * 30.5;
      const fz = ez + Math.sin(a) * 30.5;
      pushCyl(solid, geos, fx, plazaY, plazaY + 0.52, fz, 2.4, 2.4, TOTEM_WHITE, 10);
      pushCyl(solid, geos, fx, plazaY + 0.48, plazaY + 1.26, fz, 2.12, 2.12, 0x357438, 10);
      pushCyl(walkable, geos, fx, plazaY + 0.88, plazaY + 0.94, fz, 2.18, 2.18, 0x418641, 10);
      for (let m = 0; m < 7; m++) {
        const ma = (m / 7) * Math.PI * 2 + k * 0.5;
        pushSphere(foliage, geos, fx + Math.cos(ma) * 1.15, plazaY + 1.08 + (m % 2) * 0.06, fz + Math.sin(ma) * 1.15, 0.92, 0.54, 0.92, starGreens[(m + k) % starGreens.length]);
      }
      pushSphere(foliage, geos, fx, plazaY + 1.36, fz, 0.62, 0.42, 0.62, starGreens[k % starGreens.length]);
      pushSphere(foliage, geos, fx + 0.25, plazaY + 1.56, fz - 0.15, 0.30, 0.22, 0.30, starFlowers[k % starFlowers.length]);
    }
    // 东西连接轴道直通桂中大道西缘
    pushBox(walkable, geos, 1306.0, 1416.0, yFoot, plazaY + 0.04, ez - 9.0, ez + 9.0, CREAM_STONE);
  }

  // 6) 市民广场东西两侧浓荫公园草坪 + 樟榕与棕榈林（严格避开 water#24 湖区与四面道路，间距 >= 12m）
  // 西侧公园绿地 (X ∈ [1005..1115], Z ∈ [-1284..-1122])
  pushBox(foliage, geos, 1004.0, 1118.0, yFoot, plazaY - 0.02, -1286.0, -1118.0, 0x5c9a42);
  // 东侧北部与中南绿地（避开 x>1420 的 water#24 东湖湾）
  pushBox(foliage, geos, 1312.0, 1495.0, yFoot, plazaY - 0.02, -1288.0, -1248.0, 0x5c9a42);
  pushBox(foliage, geos, 1312.0, 1412.0, yFoot, plazaY - 0.02, -1158.0, -1114.0, 0x5c9a42);
  // 沿湖陶红色健身步道带（VR 照片南湖岸醒目特征！）
  pushBox(walkable, geos, 1060.0, 1390.0, yFoot, plazaY + 0.04, -1108.0, -1103.0, TERRACOTTA);

  // 礼仪棕榈树阵（北入口与东西中轴）
  for (const px of [1155, 1178, 1250, 1273]) {
    palmSpots.push({ x: px, y: plazaY, z: -1283.0, scale: 1.05 });
    palmSpots.push({ x: px, y: plazaY, z: -1115.0, scale: 1.02 });
  }
  for (const pz of [-1216, -1180]) {
    palmSpots.push({ x: 1404, y: plazaY, z: pz, scale: 1.06 });
    palmSpots.push({ x: 1320, y: plazaY, z: pz, scale: 1.02 });
  }

  // 西翼与东翼常绿樟榕林（均匀间距 >= 14m，零重叠）
  const groveCoords = [
    // 西公园（安全在东堤路东侧 & water#24 北侧）
    [1024, -1272, 1.24], [1052, -1274, 1.28], [1082, -1272, 1.20], [1106, -1270, 1.18],
    [1020, -1242, 1.26], [1048, -1238, 1.22], [1084, -1240, 1.24],
    [1024, -1208, 1.22], [1060, -1204, 1.28], [1096, -1206, 1.20],
    [1028, -1172, 1.26], [1062, -1168, 1.22], [1098, -1170, 1.24],
    [1036, -1134, 1.20], [1072, -1132, 1.26], [1104, -1136, 1.18],
    // 东北公园（清和路以南、桂中大道以西）
    [1326, -1274, 1.22], [1356, -1276, 1.28], [1388, -1274, 1.24],
    [1422, -1276, 1.26], [1456, -1274, 1.22], [1488, -1272, 1.18],
    [1468, -1248, 1.24], [1494, -1242, 1.18],
    // 东南公园（安全西于 water#24 东湖湾，位于 Shot 3 左侧前景！）
    [1326, -1146, 1.22], [1358, -1142, 1.26], [1392, -1146, 1.20],
    [1336, -1122, 1.18], [1372, -1120, 1.22],
    // 桂中大道西侧南角草坪衬景树（严避 w#24 与 Shot 3 (1500,-1032) 站位）
    [1492, -1140, 1.20], [1492, -1104, 1.18], [1488, -1066, 1.16],
  ];
  for (const [gx, gz, sc] of groveCoords) {
    treeSpots.push({ x: gx, y: plazaY, z: gz, scale: sc });
  }
}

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
    dummy.position.set(t.x, t.y - 0.16, t.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, t.y + crownYOffset * t.scale, t.z);
    dummy.rotation.set(0, rot * 1.4, 0);
    dummy.scale.set(t.scale * 1.04, t.scale * 0.98, t.scale * 1.04);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

// ---------------------------------------------------------------------------
// 6. 主入口导出：createLiuzhouCityHall(mapCtx, materials)
//    挂载至 src/main.js LandmarksLayer（自动接入 WorldCollision / MeshObstacleGrid / OpenSpaceMapper）
// ---------------------------------------------------------------------------

export function createLiuzhouCityHall(mapCtx, materials = null) {
  const root = new THREE.Group();
  root.name = 'LiuzhouCityHallLandmark';

  const geos = getSharedGeos();
  const mats = getCityHallMaterials();
  const baseY = sampleGroundY(mapCtx, AXIS_X, -1350, -2.2);

  const buckets = {
    solid: [],
    glass: [],
    thinBarriers: [],
    walkable: [],
    water: [],
    foliage: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const palmSpots = [];
  const treeSpots = [];

  buildCityHallComplex(baseY, geos, buckets, signBuf);
  buildCascadingPoolsAndStairs(baseY, geos, buckets, signBuf, palmSpots, treeSpots);
  buildCitizenSquare(baseY, geos, buckets, signBuf, palmSpots, treeSpots);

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

  addMerged(buckets.solid, mats.solidMat, 'CityHall_MainSolid', { castShadow: true, obstacle: true, walkable: false });
  addMerged(buckets.glass, mats.glassMat, 'CityHall_CurtainGlass', { castShadow: false, obstacle: true, walkable: false });
  addMerged(buckets.thinBarriers, mats.solidMat, 'CityHall_ThinBarriers', { castShadow: false, obstacle: true, isThinBarrier: true, walkable: false });
  addMerged(buckets.walkable, mats.walkableMat, 'CityHall_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.water, mats.waterMat, 'CityHall_CascadeWater', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.foliage, mats.foliageMat, 'CityHall_Foliage', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive, mats.emissiveMat, 'CityHall_Emissive', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'CityHall_SignageAtlas';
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
      'CityHall_Trees',
      0
    );
    canopies.castShadow = true;
    root.add(trunks);
    root.add(canopies);
  }
  if (palmSpots.length > 0) {
    const { trunks, canopies } = buildInstancedTrees(
      palmSpots, geos.palmTrunkGeo, geos.palmCrownGeo, mats.trunkMat, mats.foliageMat, 'CityHall_Palms', 5.85
    );
    root.add(trunks);
    root.add(canopies);
  }

  const syncTod = (tod) => {
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';
    mats.emissiveMat.emissiveIntensity = isNight ? 1.55 : isSunset ? 0.68 : 0.25;
    mats.signMat.emissiveIntensity = isNight ? 0.85 : isSunset ? 0.42 : 0.12;
    mats.waterMat.emissiveIntensity = isNight ? 0.42 : 0.18;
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
    name: '柳州市人民政府 · 市民广场',
    englishName: 'Liuzhou Municipal Government & Citizen Plaza',
    center: { x: AXIS_X, z: -1395 },
    citizenSquareCenter: { x: SQ_CX, z: SQ_CZ },
  };
  root.userData.stats = measureAsset(root);
  return root;
}
