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
 * 柳州火车站 + 12 座斜向站台雨棚 + 东广场圆形下沉广场 1:1 VR 实景旗舰地标
 * （src/map/landmarks/LiuzhouRailwayStation.js）
 *
 * 严格对标「大美柳州 VR 全景」(`柳州全景-柳州火车站`, `vr_zone_c_liuzhou_station.png`) 与
 * `geometry.json` 实测 `station_001` (`b#2532` 48,995 m² H 形跨线主站房 + 12 座 `h=8` 斜向站台雨棚
 * `b#2707..2712` / `b#2559, 2629..2633` + 东侧附楼 `b#2672/2706/2671/2628` + 东北竖向百叶玻璃综合楼
 * `b#2687`) 及 `residential_233` (`柳州站东广场`) 真实坐落与倾角：
 * 1. 凤翼银顶跨线主站房 (`b#2532`): 严格对齐实测 32.82° 跨线轴，东/西展翼梯形坡屋面 + 白色斜脊大框 +
 *    高架候车厅 16 道横向深色采光天窗脊带 + 东立面高窗采光带 + 居中醒目大红立体屋檐招牌「柳 州 站」+
 *    内倾灰色混凝土巨型门廊柱墩 + 深蓝灰通高幕墙进站厅 + 宽阔可步行花岗岩进站大台阶与双侧自动扶梯罩；
 * 2. 12 座斜向现代钢构站台雨棚 + 站台层与 7 组股道钢轨（雨棚顶棚显式 `obstacle=false`，立柱 `obstacle=true`，
 *    站台铺装与黄色安全线 `walkable=true`）；
 * 3. 柳州站东广场 (`residential_233` 精雕): 开阔可步行浅灰花岗岩大广场 + 标志性绿色斜坡花坛护栏**圆形下沉广场**
 *    （含内圈弧形廊柱、双翼外展 V 形绿篱台阶入口与中央绿岛乔木）+ 西南 4 列蓝玻璃钢构公交枢纽站台 &
 *    趣味白色**高铁车头造型驿站** + 东北斜坡深玻地下出入口雨棚 + 东北侧标志性 48m 白色密排竖向百叶深蓝玻璃综合楼 `b#2687`；
 * 4. 严守碰撞与性能红线：0 动态光源，<= 12 可见 Mesh，全实心封闭 3D 几何，严格避让 `r#645`/`r#763` 东落客环道与南站路。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// 实测 b#2532 主站房局部坐标系（与 geometry.json 16 点环严格正交，误差 < 0.2°）
// +u: 西站房 -> 东站房 -> 东广场（ESE 方向）；+v: 西南 -> 东北（沿铁路股道方向）
const ORIGIN_X = -2908.04;
const ORIGIN_Z = 599.12;
const UX = 0.84033;
const UZ = 0.54207;
const VX = 0.54207;
const VZ = -0.84033;
// Three.js Y 轴旋转：局部 +X -> +u, 局部 -Z -> +v, 局部 +Z -> -v
const STATION_ROT_Y = Math.atan2(-UZ, UX);

function uvToWorld(u, v) {
  return [ORIGIN_X + u * UX + v * VX, ORIGIN_Z + u * UZ + v * VZ];
}

// 计算排除区世界坐标多边形（严格覆盖 b#2532、12 座雨棚、b#2672/2706/2671/2628/2687/15858 及东广场，
// 严避 b#2721、b#2660、b#2661、b#2621、b#15807、b#15658 等外部街区建筑）
const MAIN_EXCLUSION_UV = [
  [-164, -112],
  [-82, -112],
  [-42, -276],
  [86, -276],
  [86, -148],
  [130, -148],
  [140, -114],
  [176, -114],
  [182, -138],
  [306, -138],
  [313, 28],
  [248, 28],
  [172, 34],
  [152, 82],
  [146, 234],
  [80, 234],
  [80, 302],
  [-40, 302],
  [-40, 110],
  [-164, 110],
];

const TOWER_2687_EXCLUSION_UV = [
  [199, 78],
  [229, 78],
  [229, 141],
  [199, 141],
];

function makeExclusionFromUV(id, name, uvRing) {
  const poly = uvRing.map(([u, v]) => {
    const [x, z] = uvToWorld(u, v);
    return [+x.toFixed(1), +z.toFixed(1)];
  });
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return Object.freeze({
    id,
    name,
    stage4Dir: 'src/map/landmarks/LiuzhouRailwayStation.js',
    minX: Math.floor(minX),
    maxX: Math.ceil(maxX),
    minZ: Math.floor(minZ),
    maxZ: Math.ceil(maxZ),
    polygon: poly,
  });
}

export const LIUZHOU_RAILWAY_STATION_EXCLUSIONS = Object.freeze([
  makeExclusionFromUV('liuzhou-railway-station', '柳州火车站（主站房、12站台雨棚与东广场）', MAIN_EXCLUSION_UV),
  makeExclusionFromUV('liuzhou-railway-station-tower', '柳州火车站东北综合办公楼', TOWER_2687_EXCLUSION_UV),
]);

// ---------------------------------------------------------------------------
// 1. 地形采样、材质与高清 Canvas 2D 招牌图集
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
  return getOrCreateCached(PROTO_CACHE, 'liuzhouStationGeos_v2', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl10 = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    const unitCyl16 = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    const unitShrub = new THREE.SphereGeometry(0.5, 10, 7);

    // 樟榕乔木原型
    const treeTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.0, 7);
    treeTrunkGeo.translate(0, 2.0, 0);
    const crownParts = [
      { geo: new THREE.DodecahedronGeometry(3.0, 1), pos: [0, 0.15, 0], scale: [1.16, 0.72, 1.14], color: 0x3a7d3e },
      { geo: new THREE.DodecahedronGeometry(2.3, 1), pos: [1.4, -0.2, 0.9], scale: [1.04, 0.66, 1.0], color: 0x4b9248 },
      { geo: new THREE.DodecahedronGeometry(2.2, 1), pos: [-1.5, -0.1, -0.8], scale: [1.02, 0.65, 1.02], color: 0x316c35 },
      { geo: new THREE.DodecahedronGeometry(2.0, 1), pos: [0.15, 1.0, -0.25], scale: [1.04, 0.62, 1.0], color: 0x5aa352 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return { unitBox, unitCyl10, unitCyl16, unitShrub, treeTrunkGeo, treeCrownGeo };
  });
}

function createStationSignAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouStationSignAtlas_v1', () => {
    const { canvas, ctx, width, height } = createScaledCanvas2D(1024, 512, 'hq');
    ctx.clearRect(0, 0, width, height);

    // 上半区 [v: 0.50..1.00]: 巨型银底红字「柳 州 站」（无缝融合于东/西展翼银灰金属前坡大檐正中！）
    const gTop = ctx.createLinearGradient(0, 0, 0, 256);
    gTop.addColorStop(0, '#b9c2cd');
    gTop.addColorStop(0.5, '#b5bec9');
    gTop.addColorStop(1, '#adb7c3');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, 1024, 256);
    // 细微金属立边接缝纹理（与站房金属屋面一致）
    ctx.strokeStyle = 'rgba(72, 84, 98, 0.10)';
    ctx.lineWidth = 2;
    for (let x = 24; x < 1024; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }

    // 醒目特大立体正红汉字「柳 州 站」（实景正红 #c41d24，从东广场地面与航拍皆极度醒目！）
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 178px "PingFang SC", "STSong", "Noto Serif SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(56, 10, 14, 0.45)';
    ctx.fillText('柳  州  站', 518, 138);
    ctx.fillStyle = '#c81c22';
    ctx.fillText('柳  州  站', 512, 130);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#991218';
    ctx.strokeText('柳  州  站', 512, 130);

    // 下左区 [u: 0..0.5, v: 0..0.5]: 深蓝底白字「进站口  DEPARTURES  售票处」
    const gBL = ctx.createLinearGradient(0, 256, 0, 512);
    gBL.addColorStop(0, '#17385c');
    gBL.addColorStop(1, '#102742');
    ctx.fillStyle = gBL;
    ctx.fillRect(0, 256, 512, 256);
    ctx.strokeStyle = '#6db5e8';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 266, 492, 236);
    ctx.fillStyle = '#f4f8fc';
    ctx.font = '700 62px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('进 站 口 · 候 车 厅', 256, 355);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = '700 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU RAILWAY STATION · DEPARTURES', 256, 434);

    // 下右区 [u: 0.5..1.0, v: 0..0.5]: 柳州站东广场 / 公交枢纽蓝底导视牌
    const gBR = ctx.createLinearGradient(512, 256, 512, 512);
    gBR.addColorStop(0, '#185996');
    gBR.addColorStop(1, '#124273');
    ctx.fillStyle = gBR;
    ctx.fillRect(512, 256, 512, 256);
    ctx.strokeStyle = '#d9ecf9';
    ctx.lineWidth = 6;
    ctx.strokeRect(522, 266, 492, 236);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 56px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('柳 州 站 东 广 场', 768, 354);
    ctx.fillStyle = '#ffd562';
    ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('公交枢纽  ·  出租车  ·  下沉广场', 768, 432);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    optimizeStaticCanvasTexture(tex);
    return tex;
  });
}

function getStationMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouStationMats_v1', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      roughness: 0.72,
      metalness: 0.08,
    });
    solidMat.vertexColors = true;

    const roofMat = createAnimeToonMaterial(0xffffff, {
      roughness: 0.56,
      metalness: 0.16,
    });
    roofMat.vertexColors = true;

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    walkableMat.vertexColors = true;

    const glassMat = createAnimeGlassMaterial(0xffffff, {
      opacity: 0.90,
      transparent: true,
      roughness: 0.16,
      metalness: 0.24,
    });
    glassMat.vertexColors = true;

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    foliageMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x6c513c, {
      roughness: 0.92,
      metalness: 0.0,
    });

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe4b2,
      emissiveIntensity: 0.28,
      roughness: 0.42,
      metalness: 0.05,
      vertexColors: true,
    });

    const signTex = createStationSignAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.44,
      metalness: 0.06,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.14,
    });

    return { solidMat, roofMat, walkableMat, glassMat, foliageMat, trunkMat, emissiveMat, signMat };
  });
}

// ---------------------------------------------------------------------------
// 2. 局部 (u, v, y) 实心几何辅助构建工具
// ---------------------------------------------------------------------------

function pushBoxUV(arr, geos, u, y, v, du, dy, dv, color, extraRotY = 0) {
  if (!(du > 0.01 && dy > 0.01 && dv > 0.01)) return;
  const [wx, wz] = uvToWorld(u, v);
  arr.push({
    geo: geos.unitBox,
    pos: [wx, y, wz],
    rot: [0, STATION_ROT_Y + extraRotY, 0],
    scale: [du, dy, dv],
    color,
  });
}

function pushCylUV(arr, geos, u, y, v, radius, dy, color, segs16 = false) {
  if (!(radius > 0.01 && dy > 0.01)) return;
  const [wx, wz] = uvToWorld(u, v);
  arr.push({
    geo: segs16 ? geos.unitCyl16 : geos.unitCyl10,
    pos: [wx, y, wz],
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
    rot: [0, STATION_ROT_Y + extraRotY, 0],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

/**
 * 构建闭合实心斜坡屋面板/棱柱（给定底面 4 点 (u,v,y) 与顶面 4 点 (u,v,y)，保证零纸片、外法线正确）
 */
function buildSolidQuadSlab(u0, v0, y0, u1, v1, y1, u2, v2, y2, u3, v3, y3, thick, color) {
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

  // 确保顶面绕向朝 +Y
  const ax = topPts[1][0] - topPts[0][0];
  const az = topPts[1][2] - topPts[0][2];
  const bx = topPts[2][0] - topPts[0][0];
  const bz = topPts[2][2] - topPts[0][2];
  const ny = az * bx - ax * bz;
  const t = ny >= 0 ? topPts : [topPts[0], topPts[3], topPts[2], topPts[1]];
  const b = ny >= 0 ? botPts : [botPts[0], botPts[3], botPts[2], botPts[1]];

  const pos = [];
  const pushQuad = (p0, p1, p2, p3) => {
    pos.push(
      p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
      p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]
    );
  };

  // 顶面 (+Y)
  pushQuad(t[0], t[1], t[2], t[3]);
  // 底面 (-Y)
  pushQuad(b[0], b[3], b[2], b[1]);
  // 四周侧面
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushQuad(b[i], b[j], t[j], t[i]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return { geo, color };
}

/**
 * 构建带实心斜切多边形的垂直挤出体（给定 (u,v) 环、底标高 y0、顶标高 y1）
 */
function buildSolidPolygonPrismUV(uvRing, y0, y1, color) {
  const pts = uvRing.map(([u, v]) => uvToWorld(u, v));
  const shape = new THREE.Shape();
  // Shape 放在 XZ 平面：rotateX(-PI/2) 将 (x, y) 映射到 (x, 0, -y)，所以 Shape y = -z
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
  shape.closePath();

  const h = Math.max(0.05, y1 - y0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  return { geo, color };
}

/**
 * 向招牌贴图网格推入双面或单面倾斜四边形（UV 区域 [uMin..uMax, vMin..vMax]）
 */
function pushSignQuadUV(signBuf, p0, p1, p2, p3, uMin, uMax, vMin, vMax) {
  const w0 = [...uvToWorld(p0[0], p0[2]), p0[1]];
  const w1 = [...uvToWorld(p1[0], p1[2]), p1[1]];
  const w2 = [...uvToWorld(p2[0], p2[2]), p2[1]];
  const w3 = [...uvToWorld(p3[0], p3[2]), p3[1]];
  // w0=(x,z,y) -> [x, y, z]
  const q0 = [w0[0], w0[2], w0[1]];
  const q1 = [w1[0], w1[2], w1[1]];
  const q2 = [w2[0], w2[2], w2[1]];
  const q3 = [w3[0], w3[2], w3[1]];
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
// 3. 模块 A：凤翼银顶跨线主站房（东站房 + 高架候车厅 + 西站房）
// ---------------------------------------------------------------------------

function buildMainStationBuilding(baseY, geos, buckets, signBuf, ownedGeos) {
  const { solid, glass, roof, thinBarriers, walkable, emissive } = buckets;

  const trackSolid = (entry) => {
    ownedGeos.push(entry.geo);
    solid.push(entry);
  };
  const trackRoof = (entry) => {
    ownedGeos.push(entry.geo);
    roof.push(entry);
  };
  const trackWalk = (entry) => {
    ownedGeos.push(entry.geo);
    walkable.push(entry);
  };

  // 色板（严格提取自 vr_zone_c_liuzhou_station.png）
  const COL_SILVER_ROOF = 0xb5bec9;      // 主站房银灰金属屋面
  const COL_SILVER_DARK = 0x95a0ae;      // 屋面次级坡面与檐底
  const COL_WHITE_FASCIA = 0xe8edf3;     // 白色斜脊大框与檐口包边
  const COL_CONCRETE_PIER = 0xcbd2da;    // 巨型梯形混凝土门廊柱墩
  const COL_DARK_MULLION = 0x3b4858;     // 幕墙深钢框与檐底阴影带
  const COL_GLASS_CONCOURSE = 0x20354a;  // 进站大厅深蓝灰玻璃幕墙
  const COL_GLASS_SKYLIGHT = 0x1c2c3c;   // 采光天窗深玻璃
  const COL_GRANITE_LIGHT = 0xd6dbe0;    // 进站平台与大台阶花岗岩
  const COL_GRANITE_STEP = 0xc5ccd3;     // 台阶踏面浅灰
  const COL_WARM_GLOW = 0xffdf9e;        // 进站口暖色灯带

  const plazaY = baseY + 0.90;
  const deckY = baseY + 3.05;
  const eaveY = baseY + 17.4;

  // --- A1. 东站房高台基座、宽阔进站大台阶（可步行！）与两侧自动扶梯罩 ---
  // 东站房主高台甲板（外挑至 u=172 供旅客进出站与落客步行）
  trackWalk(
    buildSolidPolygonPrismUV(
      [
        [80, -109],
        [133, -109],
        [163, -44],
        [173, -42],
        [173, 42],
        [163, 44],
        [133, 109],
        [80, 109],
      ],
      baseY - 0.6,
      deckY,
      COL_GRANITE_LIGHT
    )
  );
  // 站房高台侧缘矮挡墙（除正面大台阶开口 v∈[-17..17] 外）
  pushBoxUV(solid, geos, 172.6, (plazaY + deckY) * 0.5, 29.5, 1.0, deckY - plazaY, 25.0, COL_CONCRETE_PIER);
  pushBoxUV(solid, geos, 172.6, (plazaY + deckY) * 0.5, -29.5, 1.0, deckY - plazaY, 25.0, COL_CONCRETE_PIER);
  pushBoxUV(thinBarriers, geos, 172.6, deckY + 0.55, 29.5, 0.22, 1.1, 24.4, COL_DARK_MULLION);
  pushBoxUV(thinBarriers, geos, 172.6, deckY + 0.55, -29.5, 0.22, 1.1, 24.4, COL_DARK_MULLION);

  // 32m 宽中央可步行花岗岩进站大台阶（u=173..185，12 级缓坡流畅登临 deckY）
  const stairSteps = 12;
  const uStepStart = 185.0;
  const uStepEnd = 173.0;
  const stepDu = (uStepStart - uStepEnd) / stairSteps;
  for (let i = 0; i < stairSteps; i++) {
    const t = (i + 1) / stairSteps;
    const topY = plazaY + (deckY - plazaY) * t;
    const uCenter = uStepStart - (i + 0.5) * stepDu;
    pushBoxUV(
      walkable,
      geos,
      uCenter,
      (baseY + topY) * 0.5,
      0,
      stepDu + 0.14,
      topY - baseY,
      32.0,
      i % 2 === 0 ? COL_GRANITE_LIGHT : COL_GRANITE_STEP
    );
  }
  // 台阶两侧栏杆与标志性斜坡玻璃扶梯罩（v = ±18.2m，与实景图完全一致！）
  for (const side of [-1, 1]) {
    const sv = side * 18.0;
    pushBoxUV(solid, geos, 179.0, (plazaY + deckY) * 0.5 + 0.3, sv, 13.5, 2.2, 2.8, COL_CONCRETE_PIER);
    pushBoxUV(glass, geos, 179.0, deckY + 1.25, sv, 12.6, 2.1, 2.4, COL_GLASS_CONCOURSE);
    trackRoof(
      buildSolidQuadSlab(
        172.4, sv - 1.7, deckY + 2.6,
        185.8, sv - 1.7, plazaY + 2.8,
        185.8, sv + 1.7, plazaY + 2.8,
        172.4, sv + 1.7, deckY + 2.6,
        0.35,
        COL_WHITE_FASCIA
      )
    );
    // 台阶中段不锈钢扶手
    pushBoxUV(thinBarriers, geos, 179.0, (plazaY + deckY) * 0.5 + 0.55, side * 5.4, 12.2, 1.0, 0.14, COL_WHITE_FASCIA);
  }

  // --- A2. 东/西站房对称实心建筑本体、深退蓝玻进站大厅与巨型门廊柱墩 ---
  const buildHeadhouseBody = (dir) => {
    // dir = +1 东站房，dir = -1 西站房
    const uInner = dir * 82.0;
    const uCoreOuter = dir * 147.0;
    const uWingOuter = dir * 124.0;
    const floorBase = dir > 0 ? deckY : baseY - 0.5;
    const wallH = eaveY - floorBase;
    const wallMidY = floorBase + wallH * 0.5;

    // 1) 主进站大厅深退玻璃幕墙体（v∈[-40..40]）
    const hallCenterU = (uInner + uCoreOuter) * 0.5;
    const hallSpanU = Math.abs(uCoreOuter - uInner);
    pushBoxUV(solid, geos, hallCenterU, wallMidY, 0, hallSpanU - 1.6, wallH, 76.0, COL_CONCRETE_PIER);
    // 面向广场一侧通高深蓝灰玻璃幕墙（微退檐下营造强烈进深阴影）
    const glassU = dir * 147.2;
    pushBoxUV(glass, geos, glassU, floorBase + wallH * 0.52, 0, 1.8, wallH * 0.86, 72.0, COL_GLASS_CONCOURSE);
    // 幕墙竖向银灰立梃与水平横梁
    for (let v = -34; v <= 34; v += 6.8) {
      pushBoxUV(solid, geos, glassU + dir * 0.5, floorBase + wallH * 0.52, v, 0.55, wallH * 0.88, 0.55, COL_DARK_MULLION);
    }
    for (const fy of [0.34, 0.66]) {
      pushBoxUV(solid, geos, glassU + dir * 0.55, floorBase + wallH * fy, 0, 0.65, 0.65, 73.0, COL_WHITE_FASCIA);
    }
    // 进站厅首层暖色迎宾灯带与门楣「进站口」横幅（东站房正面）
    pushBoxUV(emissive, geos, glassU + dir * 0.7, floorBase + 4.4, 0, 0.35, 0.42, 44.0, COL_WARM_GLOW);
    if (dir > 0) {
      pushSignQuadUV(
        signBuf,
        [153.4, deckY + 6.4, -13.0],
        [153.4, deckY + 6.4, 13.0],
        [153.4, deckY + 9.4, 13.0],
        [153.4, deckY + 9.4, -13.0],
        0.0, 0.5, 0.0, 0.5
      );
    }

    // 2) 南北两翼退台裙房（v∈[40..104] 与 [-104..-40]，带横条深色窗带）
    for (const side of [-1, 1]) {
      const wingCenterU = (uInner + uWingOuter) * 0.5;
      const wingSpanU = Math.abs(uWingOuter - uInner);
      const wv = side * 71.5;
      pushBoxUV(solid, geos, wingCenterU, wallMidY, wv, wingSpanU, wallH - 0.6, 62.0, COL_CONCRETE_PIER);
      // 翼楼外立面两道水平蓝玻长窗带
      for (const wy of [floorBase + 4.6, floorBase + 10.0]) {
        pushBoxUV(glass, geos, uWingOuter + dir * 0.4, wy, wv, 1.2, 3.0, 56.0, COL_GLASS_CONCOURSE);
      }
      // 翼楼外端山墙窗带（v = ±103）
      pushBoxUV(glass, geos, wingCenterU, floorBase + 6.2, side * 102.8, wingSpanU * 0.74, 3.2, 1.0, COL_GLASS_CONCOURSE);
      pushBoxUV(glass, geos, wingCenterU, floorBase + 11.2, side * 102.8, wingSpanU * 0.74, 2.8, 1.0, COL_GLASS_CONCOURSE);
    }

    // 3) 6 座标志性巨型梯形门廊承重柱墩（支撑大悬挑凤翼屋檐，与实景图 1:1 呼应！）
    const pierSpecs = [
      { u: dir * 153.6, v: -22.5, du: 5.2, dv: 5.8 },
      { u: dir * 153.6, v: 22.5, du: 5.2, dv: 5.8 },
      { u: dir * 150.2, v: -41.5, du: 4.8, dv: 5.2 },
      { u: dir * 150.2, v: 41.5, du: 4.8, dv: 5.2 },
      { u: dir * 129.0, v: -96.0, du: 4.6, dv: 6.4 },
      { u: dir * 129.0, v: 96.0, du: 4.6, dv: 6.4 },
    ];
    for (const p of pierSpecs) {
      pushBoxUV(solid, geos, p.u, wallMidY, p.v, p.du, wallH + 0.4, p.dv, COL_CONCRETE_PIER);
      // 深色底座踢脚线
      pushBoxUV(solid, geos, p.u, floorBase + 0.9, p.v, p.du + 0.4, 1.8, p.dv + 0.4, COL_DARK_MULLION);
    }
    // 门廊上方贯穿全立面的水平承重托梁（深灰檐底纵梁）
    pushBoxUV(solid, geos, dir * 153.2, eaveY - 1.1, 0, 5.0, 2.2, 86.0, COL_CONCRETE_PIER);

    // 4) 凤翼银顶立体多折坡大屋盖（全实心 0.9–1.3m 厚，显式 obstacle=false 屋顶桶！）
    const uFrontEave = dir * 161.2;
    const uWingEave = dir * 133.5;
    const uBackJoin = dir * 80.0;
    const uClerestory = dir * 124.0;
    const vFrontHalf = 42.5;
    const vWingHalf = 109.5;
    const vCrownHalf = 30.5;
    const yFrontEave = eaveY + 0.6;
    const yWingTip = eaveY + 1.5;
    const yCrownLow = eaveY + 7.2;
    const yCrownHigh = eaveY + 10.6;

    // 4a. 底层宽阔悬挑水平银灰檐口框（沿 6 边形真实轮廓兜底封口，彻底杜绝缝隙）
    trackRoof(
      buildSolidPolygonPrismUV(
        [
          [uBackJoin, -vWingHalf],
          [uWingEave, -vWingHalf],
          [uFrontEave, -vFrontHalf],
          [uFrontEave, vFrontHalf],
          [uWingEave, vWingHalf],
          [uBackJoin, vWingHalf],
        ],
        eaveY - 0.55,
        eaveY + 0.65,
        COL_DARK_MULLION
      )
    );
    // 白色外檐口包边条（正面 + 两斜肩）
    pushBoxUV(roof, geos, uFrontEave, eaveY + 0.35, 0, 1.5, 1.35, vFrontHalf * 2 + 1.0, COL_WHITE_FASCIA);
    for (const side of [-1, 1]) {
      const midU = (uFrontEave + uWingEave) * 0.5;
      const midV = side * (vFrontHalf + vWingHalf) * 0.5;
      const duSpan = uWingEave - uFrontEave;
      const dvSpan = side * (vWingHalf - vFrontHalf);
      const edgeLen = Math.hypot(duSpan, dvSpan);
      const ang = Math.atan2(dvSpan, duSpan);
      pushBoxUV(roof, geos, midU, eaveY + 0.75, midV, edgeLen, 1.35, 1.5, COL_WHITE_FASCIA, ang);
      pushBoxUV(roof, geos, (uBackJoin + uWingEave) * 0.5, eaveY + 0.9, side * vWingHalf, Math.abs(uWingEave - uBackJoin), 1.35, 1.5, COL_WHITE_FASCIA);
    }

    // 4b. 中央梯形迎宾大坡屋面（「柳 州 站」红字依托面！）
    trackRoof(
      buildSolidQuadSlab(
        uFrontEave, -vFrontHalf, yFrontEave,
        uFrontEave, vFrontHalf, yFrontEave,
        uClerestory, vCrownHalf, yCrownLow,
        uClerestory, -vCrownHalf, yCrownLow,
        1.1,
        COL_SILVER_ROOF
      )
    );

    // 4c. 标志性两条 V 形粗壮白色斜脊大梁（从正面折角斜拉至高窗顶冠）
    for (const side of [-1, 1]) {
      const vA = side * vFrontHalf;
      const vB = side * vCrownHalf;
      const ribW = 2.6;
      trackRoof(
        buildSolidQuadSlab(
          uFrontEave, vA - ribW * 0.5, yFrontEave + 0.65,
          uFrontEave, vA + ribW * 0.5, yFrontEave + 0.65,
          uClerestory, vB + ribW * 0.5, yCrownLow + 0.75,
          uClerestory, vB - ribW * 0.5, yCrownLow + 0.75,
          1.2,
          COL_WHITE_FASCIA
        )
      );
      // 翼楼外展斜坡屋面（从斜脊大梁平滑展翼至南北翼端！）
      trackRoof(
        buildSolidQuadSlab(
          uFrontEave, vA, yFrontEave,
          uWingEave, side * vWingHalf, yWingTip,
          uBackJoin, side * vWingHalf, yWingTip + 2.2,
          uClerestory, vB, yCrownLow,
          1.1,
          COL_SILVER_DARK
        )
      );
      // 翼楼后斜过渡坡面（完美衔接到高架候车厅屋顶）
      trackRoof(
        buildSolidQuadSlab(
          uClerestory, vB, yCrownLow,
          uBackJoin, side * vWingHalf, yWingTip + 2.2,
          uBackJoin, side * 62.0, yCrownLow + 0.4,
          uBackJoin, side * 25.0, yCrownHigh,
          1.1,
          COL_SILVER_ROOF
        )
      );
    }

    // 4d. 屋顶高窗采光带（14 格律动深色天窗，实景图标志特征！）
    const clU = dir * 120.5;
    pushBoxUV(roof, geos, clU, (yCrownLow + yCrownHigh) * 0.5, 0, 8.5, yCrownHigh - yCrownLow, vCrownHalf * 2 + 12, COL_CONCRETE_PIER);
    pushBoxUV(glass, geos, clU + dir * 4.35, (yCrownLow + yCrownHigh) * 0.5, 0, 0.6, yCrownHigh - yCrownLow - 0.9, vCrownHalf * 2 + 8, COL_GLASS_SKYLIGHT);
    for (let v = -32; v <= 32; v += 5.3) {
      pushBoxUV(roof, geos, clU + dir * 4.5, (yCrownLow + yCrownHigh) * 0.5, v, 0.7, yCrownHigh - yCrownLow - 0.3, 0.65, COL_WHITE_FASCIA);
    }
    // 高窗顶盖白色檐框与衔接坡面
    trackRoof(
      buildSolidQuadSlab(
        uClerestory + dir * 1.5, -vCrownHalf - 6, yCrownHigh,
        uClerestory + dir * 1.5, vCrownHalf + 6, yCrownHigh,
        uBackJoin, 26.5, yCrownHigh + 1.4,
        uBackJoin, -26.5, yCrownHigh + 1.4,
        1.1,
        COL_WHITE_FASCIA
      )
    );

    // 4e. 标志性巨幅红色「柳 州 站」屋檐主招牌（紧密贴合银灰前坡屋面，极高远近辨识度！）
    const signU0 = dir * 150.2;
    const signU1 = dir * 147.2;
    const signY0 = yFrontEave + 2.3;
    const signY1 = signY0 + 7.2;
    const signHalfV = 20.5;
    // 紧贴背面的同色银灰实心基板（零纸片、无突兀暗框！）
    pushBoxUV(roof, geos, (signU0 + signU1) * 0.5 - dir * 0.45, (signY0 + signY1) * 0.5, 0, 0.75, 6.8, signHalfV * 2 + 0.2, COL_SILVER_ROOF);
    for (const sv of [-16, -6, 6, 16]) {
      pushBoxUV(roof, geos, signU0 - dir * 1.2, signY0 - 0.6, sv, 0.65, 2.6, 0.65, COL_SILVER_DARK);
    }
    if (dir > 0) {
      pushSignQuadUV(
        signBuf,
        [signU0 + 0.15, signY0, -signHalfV],
        [signU0 + 0.15, signY0, signHalfV],
        [signU1 + 0.15, signY1, signHalfV],
        [signU1 + 0.15, signY1, -signHalfV],
        0.0, 1.0, 0.5, 1.0
      );
    } else {
      pushSignQuadUV(
        signBuf,
        [signU0 - 0.15, signY0, signHalfV],
        [signU0 - 0.15, signY0, -signHalfV],
        [signU1 - 0.15, signY1, -signHalfV],
        [signU1 - 0.15, signY1, signHalfV],
        0.0, 1.0, 0.5, 1.0
      );
    }
  };

  buildHeadhouseBody(1);
  buildHeadhouseBody(-1);

  // --- A3. 中央高架跨线候车厅（u ∈ [-82.5..81.0], v ∈ [-61.5..61.5]）---
  const bridgeBottomY = baseY + 10.6;
  const bridgeTopY = eaveY + 1.2;
  const bridgeMidY = (bridgeBottomY + bridgeTopY) * 0.5;
  const bridgeH = bridgeTopY - bridgeBottomY;

  // 高架候车厅本体箱梁（净空 10.6m 以上，铁路股道与站台流畅穿行其下！）
  pushBoxUV(roof, geos, -0.7, bridgeMidY, 0, 165.0, bridgeH, 121.0, COL_CONCRETE_PIER);
  // 候车厅南北两侧俯瞰股道的通长玻璃幕墙
  for (const side of [-1, 1]) {
    pushBoxUV(glass, geos, -0.7, bridgeMidY + 0.3, side * 61.0, 160.0, bridgeH - 2.0, 1.2, COL_GLASS_CONCOURSE);
    for (let u = -74; u <= 74; u += 12.0) {
      pushBoxUV(roof, geos, u, bridgeMidY, side * 61.4, 0.7, bridgeH - 0.8, 0.7, COL_WHITE_FASCIA);
    }
  }
  // 跨线候车厅下方承重桥墩（精准落在站台轴线上，绝不挡股道！）
  const platformUs = [-27.4, -7.8, 12.3, 31.3, 51.5, 72.5];
  for (const pu of platformUs) {
    for (const pv of [-42, -14, 14, 42]) {
      pushBoxUV(solid, geos, pu, baseY + 5.6, pv, 2.2, 11.4, 2.4, COL_CONCRETE_PIER);
    }
  }

  // 高架候车厅两侧大坡度银灰屋翼（v ∈ [25..62] & [-62..-25]）
  const spineHalfV = 25.0;
  const ridgeY = eaveY + 11.8;
  for (const side of [-1, 1]) {
    trackRoof(
      buildSolidQuadSlab(
        -83.5, side * 62.5, bridgeTopY + 0.6,
        82.5, side * 62.5, bridgeTopY + 0.6,
        82.5, side * spineHalfV, ridgeY,
        -83.5, side * spineHalfV, ridgeY,
        1.15,
        COL_SILVER_ROOF
      )
    );
    // 两侧白色大纵脊梁与白色外檐口
    pushBoxUV(roof, geos, -0.5, ridgeY + 0.45, side * spineHalfV, 212.0, 1.5, 2.6, COL_WHITE_FASCIA);
    pushBoxUV(roof, geos, -0.5, bridgeTopY + 0.65, side * 62.5, 167.0, 1.3, 1.8, COL_WHITE_FASCIA);
  }

  // 中央下凹采光天窗脊带（16 道深蓝玻璃横向采光天窗 + 白色横肋，vr_zone_c_liuzhou_station.png 灵魂识别点！）
  pushBoxUV(glass, geos, -0.5, ridgeY - 0.5, 0, 198.0, 1.0, spineHalfV * 2 - 2.6, COL_GLASS_SKYLIGHT);
  for (let i = 0; i < 16; i++) {
    const tu = -92 + i * 12.2;
    // 白色横跨钢桁梁
    pushBoxUV(roof, geos, tu, ridgeY + 0.35, 0, 2.4, 1.3, spineHalfV * 2 - 1.2, COL_WHITE_FASCIA);
    // 深色天窗遮阳百叶条
    pushBoxUV(roof, geos, tu + 6.1, ridgeY + 0.15, 0, 4.6, 0.45, spineHalfV * 2 - 3.6, COL_DARK_MULLION);
  }
}

// ---------------------------------------------------------------------------
// 4. 模块 B：12 座斜向现代站台雨棚 + 站台层 + 7 组股道钢轨
// ---------------------------------------------------------------------------

function buildPlatformCanopiesAndTracks(baseY, geos, buckets) {
  const { solid, roof, walkable, tracks } = buckets;

  const COL_PLATFORM_DECK = 0xcfd4da;
  const COL_PLATFORM_CURB = 0x9aa2ac;
  const COL_SAFETY_YELLOW = 0xe8b830;
  const COL_CANOPY_ROOF = 0xbec6d0;
  const COL_CANOPY_TRIM = 0xe4e9ef;
  const COL_CANOPY_RIB = 0x8994a2;
  const COL_STEEL_COL = 0x5c6876;
  const COL_BALLAST = 0x5e6268;
  const COL_RAIL_STEEL = 0x2c323a;

  // 12 座实测雨棚精确 (u, v) 参数（与 b#2707..2712 & b#2559, 2629..2633 1:1 吻合）
  const canopies = [
    // NE 6 座（v > 61）
    { u0: -33.5, u1: -21.2, v0: 62.0, v1: 294.0 },
    { u0: -14.2, u1: -1.6,  v0: 62.0, v1: 294.0 },
    { u0: 6.2,   u1: 18.2,  v0: 62.0, v1: 288.0 },
    { u0: 25.6,  u1: 36.4,  v0: 62.0, v1: 278.0 },
    { u0: 45.8,  u1: 55.4,  v0: 62.0, v1: 268.0 },
    { u0: 65.5,  u1: 77.2,  v0: 62.0, v1: 257.0 },
    // SW 6 座（v < -61）
    { u0: -32.6, u1: -21.5, v0: -268.0, v1: -62.0 },
    { u0: -13.0, u1: -1.6,  v0: -260.0, v1: -62.0 },
    { u0: 7.0,   u1: 17.9,  v0: -260.0, v1: -62.0 },
    { u0: 25.7,  u1: 37.4,  v0: -260.0, v1: -62.0 },
    { u0: 46.5,  u1: 58.1,  v0: -260.0, v1: -62.0 },
    { u0: 67.1,  u1: 80.5,  v0: -230.0, v1: -62.0 },
  ];

  const platH = 1.25;
  const canopyY = baseY + 8.6;

  for (const c of canopies) {
    const cu = (c.u0 + c.u1) * 0.5;
    const du = c.u1 - c.u0;
    const cv = (c.v0 + c.v1) * 0.5;
    const dv = c.v1 - c.v0;

    // 1) 抬高可步行站台板 + 两侧黄色安全盲道边线
    pushBoxUV(walkable, geos, cu, baseY + platH * 0.5, cv, du - 0.8, platH, dv, COL_PLATFORM_DECK);
    pushBoxUV(solid, geos, cu, baseY + platH * 0.46, cv, du - 1.2, platH * 0.9, dv - 0.4, COL_PLATFORM_CURB);
    for (const side of [-1, 1]) {
      pushBoxUV(walkable, geos, cu + side * (du * 0.5 - 0.9), baseY + platH + 0.03, cv, 0.34, 0.06, dv - 1.2, COL_SAFETY_YELLOW);
    }

    // 2) 现代流线悬挑银白站台雨棚（显式放 roof 桶 obstacle=false）
    pushBoxUV(roof, geos, cu, canopyY, cv, du + 0.4, 0.62, dv, COL_CANOPY_ROOF);
    // 两侧白色翻边檐口
    for (const side of [-1, 1]) {
      pushBoxUV(roof, geos, cu + side * (du * 0.5 + 0.12), canopyY + 0.14, cv, 0.38, 0.78, dv, COL_CANOPY_TRIM);
    }
    // 中央浅暗脊带 + 每 18m 一组横向钢肋与中轴钢柱（立柱放 solid 桶 obstacle=true！）
    pushBoxUV(roof, geos, cu, canopyY + 0.34, cv, 1.8, 0.24, dv - 2.0, COL_CANOPY_RIB);

    const nCols = Math.max(4, Math.round(dv / 26));
    for (let i = 0; i < nCols; i++) {
      const pv = c.v0 + 12 + (i / Math.max(1, nCols - 1)) * (dv - 24);
      pushBoxUV(solid, geos, cu, baseY + platH + (canopyY - baseY - platH) * 0.5, pv, 0.65, canopyY - baseY - platH, 0.75, COL_STEEL_COL);
      // 顶托悬臂横梁
      pushBoxUV(roof, geos, cu, canopyY - 0.45, pv, du - 0.8, 0.42, 0.52, COL_CANOPY_TRIM);
    }
  }

  // 7 条贯通铁路股道碎石道床与双股钢轨（含站房高架桥下穿行区段）
  const trackCorridorUs = [-40.5, -17.8, 2.3, 21.8, 41.2, 61.2, 83.2];
  for (let i = 0; i < trackCorridorUs.length; i++) {
    const tu = trackCorridorUs[i];
    const vMin = i === 6 ? -220 : -266;
    const vMax = i === 6 ? 250 : 292;
    const cv = (vMin + vMax) * 0.5;
    const dv = vMax - vMin;
    // 道床碎石带
    pushBoxUV(tracks, geos, tu, baseY + 0.12, cv, 7.6, 0.24, dv, COL_BALLAST);
    // 双线四根深钢轨
    for (const trackOff of [-1.95, 1.95]) {
      pushBoxUV(tracks, geos, tu + trackOff - 0.72, baseY + 0.29, cv, 0.16, 0.16, dv, COL_RAIL_STEEL);
      pushBoxUV(tracks, geos, tu + trackOff + 0.72, baseY + 0.29, cv, 0.16, 0.16, dv, COL_RAIL_STEEL);
    }
  }
}

// ---------------------------------------------------------------------------
// 5. 模块 C：柳州站东广场 + 标志性绿色斜坡圆形下沉广场 + 公交枢纽 & 高铁造型驿站
// ---------------------------------------------------------------------------

function buildEastSquareAndTransitHub(baseY, geos, buckets, signBuf, ownedGeos, treeSpots) {
  const { solid, glass, roof, thinBarriers, walkable, foliage, emissive } = buckets;

  const trackSolid = (entry) => {
    ownedGeos.push(entry.geo);
    solid.push(entry);
  };
  const trackWalk = (entry) => {
    ownedGeos.push(entry.geo);
    walkable.push(entry);
  };
  const trackFoliage = (entry) => {
    ownedGeos.push(entry.geo);
    foliage.push(entry);
  };

  const COL_PLAZA_GRANITE = 0xd3d8de;
  const COL_PLAZA_BAND = 0xbec5cd;
  const COL_PLAZA_CURB = 0xadb5be;
  const COL_ROTUNDA_WALL = 0xc4cbd4;
  const COL_ROTUNDA_INNER = 0x26384b;
  const COL_HEDGE_BRIGHT = 0x458e44;
  const COL_HEDGE_DEEP = 0x357636;
  const COL_BLUE_GLASS = 0x3282b8;
  const COL_BUS_GREEN = 0x2f9b6e;
  const COL_BUS_WHITE = 0xf0f4f8;
  const COL_TRAIN_WHITE = 0xf4f7fb;
  const COL_TRAIN_BLUE = 0x1d70b8;
  const COL_DARK_STEEL = 0x3a4654;

  const plazaY = baseY + 0.90;
  const sunkenY = baseY + 0.14;

  // 圆形下沉广场圆心（严居 residential_233 黄金视觉中心，从 Pose 4 直视站房正中！）
  const rotU = 242.0;
  const rotV = -22.0;
  const rotInnerR = 16.5;
  const rotOuterR = 21.0;

  // --- C1. 东广场可步行浅灰花岗岩主台面（避开圆形下沉广场开孔，精准衔接 r#645 与南站路）---
  const uMin = 172.0;
  const uMax = 307.0;
  const vMin = -73.0;
  const vMax = 24.0;

  // 将大广场围绕圆形下沉井切分为 4 大块矩形 + 4 个角部过渡扇块（100% 平整无缝、圆井完整镂空！）
  // 西区（站房大台阶与圆井之间 u ∈ [172..rotU-rotInnerR]）
  pushBoxUV(walkable, geos, (uMin + (rotU - rotInnerR)) * 0.5, (baseY + plazaY) * 0.5, (vMin + vMax) * 0.5, (rotU - rotInnerR) - uMin, plazaY - baseY, vMax - vMin, COL_PLAZA_GRANITE);
  // 东区（圆井以东至东广场边缘 u ∈ [rotU+rotInnerR..uMax]，留出 V 形下沉入口槽！）
  pushBoxUV(walkable, geos, ((rotU + rotInnerR) + uMax) * 0.5, (baseY + plazaY) * 0.5, (vMin + (rotV - 10.5)) * 0.5, uMax - (rotU + rotInnerR), plazaY - baseY, (rotV - 10.5) - vMin, COL_PLAZA_GRANITE);
  pushBoxUV(walkable, geos, ((rotU + rotInnerR) + uMax) * 0.5, (baseY + plazaY) * 0.5, ((rotV + 10.5) + vMax) * 0.5, uMax - (rotU + rotInnerR), plazaY - baseY, vMax - (rotV + 10.5), COL_PLAZA_GRANITE);
  // V 形下沉通道东侧前坪（u ∈ [rotU+34..uMax], v ∈ [rotV-10.5..rotV+10.5]）
  pushBoxUV(walkable, geos, ((rotU + 34.0) + uMax) * 0.5, (baseY + plazaY) * 0.5, rotV, uMax - (rotU + 34.0), plazaY - baseY, 21.2, COL_PLAZA_GRANITE);
  // 北区（圆井以北 v ∈ [rotV+rotInnerR..vMax]）
  pushBoxUV(walkable, geos, rotU, (baseY + plazaY) * 0.5, ((rotV + rotInnerR) + vMax) * 0.5, rotInnerR * 2 + 0.4, plazaY - baseY, vMax - (rotV + rotInnerR), COL_PLAZA_GRANITE);
  // 南区（圆井以南 v ∈ [vMin..rotV-rotInnerR]）
  pushBoxUV(walkable, geos, rotU, (baseY + plazaY) * 0.5, (vMin + (rotV - rotInnerR)) * 0.5, rotInnerR * 2 + 0.4, plazaY - baseY, (rotV - rotInnerR) - vMin, COL_PLAZA_GRANITE);

  // 广场表面装饰深灰石材网格分隔条（提升大广场精致尺度感）
  for (const gu of [194, 214, 278, 296]) {
    pushBoxUV(walkable, geos, gu, plazaY + 0.018, (vMin + vMax) * 0.5, 0.75, 0.04, vMax - vMin - 2.0, COL_PLAZA_BAND);
  }
  for (const gv of [-56, 8]) {
    pushBoxUV(walkable, geos, 238, plazaY + 0.018, gv, 128, 0.04, 0.75, COL_PLAZA_BAND);
  }

  // 东广场外缘 3 级柔和浅灰花岗岩可步行缓阶（无缝过渡 Pose 4 站前人行道与南站路，无刺眼暗条纹！）
  const edgeSteps = 3;
  for (let i = 0; i < edgeSteps; i++) {
    const t = 1 - (i + 1) / (edgeSteps + 1);
    const sy = baseY + (plazaY - baseY) * t;
    const stepCol = i === 0 ? 0xd0d6dc : i === 1 ? 0xcad0d7 : 0xc4cbd2;
    // 东缘（面对 Pose 4 与南站路）
    pushBoxUV(walkable, geos, uMax + 0.6 + i * 1.15, (baseY + sy) * 0.5, (vMin + vMax) * 0.5, 1.25, sy - baseY, vMax - vMin, stepCol);
    // 北缘（面对 r#645 站前环道）
    pushBoxUV(walkable, geos, (uMin + uMax) * 0.5, (baseY + sy) * 0.5, vMax + 0.5 + i * 0.95, uMax - uMin, sy - baseY, 1.05, stepCol);
    // 南缘（衔接西南公交枢纽）
    pushBoxUV(walkable, geos, (uMin + uMax) * 0.5, (baseY + sy) * 0.5, vMin - 0.5 - i * 0.95, uMax - uMin, sy - baseY, 1.05, stepCol);
  }

  // 东广场东北角与东南角精雕入口石碑导视牌（严避 Pose 4 站位 u=303, v=34！）
  pushBoxUV(solid, geos, 298.0, plazaY + 1.4, 15.0, 0.85, 2.8, 6.2, COL_DARK_STEEL);
  pushSignQuadUV(
    signBuf,
    [298.48, plazaY + 0.45, 12.1],
    [298.48, plazaY + 0.45, 17.9],
    [298.48, plazaY + 2.65, 17.9],
    [298.48, plazaY + 2.65, 12.1],
    0.5, 1.0, 0.0, 0.5
  );

  // --- C2. 灵魂焦点：圆形绿篱下沉广场（实景 1:1 标志造型！）---
  // 1) 下沉广场圆形底坪（sunkenY = baseY + 0.14m，干净高于平地形，绝不穿地形！）
  const segs = 28;
  const floorRing = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    floorRing.push([rotU + Math.cos(a) * (rotInnerR + 0.6), rotV + Math.sin(a) * (rotInnerR + 0.6)]);
  }
  trackWalk(buildSolidPolygonPrismUV(floorRing, baseY - 0.15, sunkenY, COL_PLAZA_GRANITE));
  // 下沉广场东向出口平整延伸地坪（连接下行阶梯）
  pushBoxUV(walkable, geos, rotU + rotInnerR + 8.5, (baseY + sunkenY) * 0.5, rotV, 18.0, sunkenY - baseY + 0.15, 19.0, COL_PLAZA_GRANITE);

  // 2) 圆井内圈弧形廊柱立面 + 护栏石墙 + 绿色斜坡草皮护坡圈（开口朝 +u 东南方向 [-26°..+26°]）
  const openHalfAng = 0.45; // ~26 deg
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    // 归一化到 [-PI, PI]
    const normAm = Math.atan2(Math.sin(am), Math.cos(am));
    if (Math.abs(normAm) < openHalfAng) continue; // 东向 V 形大入口留空

    const uIn0 = rotU + Math.cos(a0) * rotInnerR;
    const vIn0 = rotV + Math.sin(a0) * rotInnerR;
    const uIn1 = rotU + Math.cos(a1) * rotInnerR;
    const vIn1 = rotV + Math.sin(a1) * rotInnerR;

    const uMid0 = rotU + Math.cos(a0) * (rotInnerR + 1.2);
    const vMid0 = rotV + Math.sin(a0) * (rotInnerR + 1.2);
    const uMid1 = rotU + Math.cos(a1) * (rotInnerR + 1.2);
    const vMid1 = rotV + Math.sin(a1) * (rotInnerR + 1.2);

    const uOut0 = rotU + Math.cos(a0) * rotOuterR;
    const vOut0 = rotV + Math.sin(a0) * rotOuterR;
    const uOut1 = rotU + Math.cos(a1) * rotOuterR;
    const vOut1 = rotV + Math.sin(a1) * rotOuterR;

    // 实心白色石材圆环内墙 + 护栏顶（高出广场 1.05m，obstacle=true 防止误坠下沉井！）
    trackSolid(
      buildSolidPolygonPrismUV(
        [
          [uIn0, vIn0],
          [uIn1, vIn1],
          [uMid1, vMid1],
          [uMid0, vMid0],
        ],
        sunkenY,
        plazaY + 1.05,
        COL_ROTUNDA_WALL
      )
    );
    // 内圈下沉商业/地铁换乘暗窗凹龛
    const um = (uIn0 + uIn1) * 0.5 - Math.cos(am) * 0.25;
    const vm = (vIn0 + vIn1) * 0.5 - Math.sin(am) * 0.25;
    pushBoxUV(glass, geos, um, (sunkenY + plazaY) * 0.5, vm, 0.55, plazaY - sunkenY - 0.12, 2.2, COL_ROTUNDA_INNER, am);

    // 外圈标志性翠绿斜坡草篱护坡（从 plazaY+1.02 斜铺落回广场面，与 vr_zone_c_liuzhou_station.png 如出一辙！）
    trackFoliage(
      buildSolidQuadSlab(
        uMid0, vMid0, plazaY + 1.02,
        uMid1, vMid1, plazaY + 1.02,
        uOut1, vOut1, plazaY + 0.16,
        uOut0, vOut0, plazaY + 0.16,
        0.52,
        i % 2 === 0 ? COL_HEDGE_BRIGHT : COL_HEDGE_DEEP
      )
    );
    // 实心矮石护坡底座 + 阶梯实心绿篱核 + 顶面 walkable，杜绝跳入护坡中空！
    trackSolid(
      buildSolidPolygonPrismUV(
        [
          [uMid0, vMid0],
          [uMid1, vMid1],
          [uOut1, vOut1],
          [uOut0, vOut0],
        ],
        plazaY - 0.1,
        plazaY + 0.56,
        COL_PLAZA_CURB
      )
    );
    const uH0 = (uMid0 + uOut0) * 0.5;
    const vH0 = (vMid0 + vOut0) * 0.5;
    const uH1 = (uMid1 + uOut1) * 0.5;
    const vH1 = (vMid1 + vOut1) * 0.5;
    trackSolid(
      buildSolidPolygonPrismUV(
        [
          [uMid0, vMid0],
          [uMid1, vMid1],
          [uH1, vH1],
          [uH0, vH0],
        ],
        plazaY + 0.42,
        plazaY + 0.92,
        COL_HEDGE_DEEP
      )
    );
    const wSlip = buildSolidQuadSlab(
      uMid0, vMid0, plazaY + 0.96,
      uMid1, vMid1, plazaY + 0.96,
      uOut1, vOut1, plazaY + 0.22,
      uOut0, vOut0, plazaY + 0.22,
      0.08,
      COL_HEDGE_DEEP
    );
    ownedGeos.push(wSlip.geo);
    walkable.push(wSlip);
  }

  // 3) 标志性 V 形外展双翼绿篱挡墙（从圆形缺口向东南外展 18m，夹抱宽阔可步行下沉阶梯！）
  for (const side of [-1, 1]) {
    const aJoin = side * openHalfAng;
    const uStartIn = rotU + Math.cos(aJoin) * rotInnerR;
    const vStartIn = rotV + Math.sin(aJoin) * rotInnerR;
    const uStartOut = rotU + Math.cos(aJoin) * rotOuterR;
    const vStartOut = rotV + Math.sin(aJoin) * rotOuterR;
    const uTip = rotU + 33.5;
    const vTip = rotV + side * 19.5;
    const vTipInner = rotV + side * 10.6;

    // 实心石材翼墙
    trackSolid(
      buildSolidPolygonPrismUV(
        [
          [uStartIn, vStartIn],
          [uTip, vTipInner],
          [uTip + 0.8, vTipInner + side * 1.4],
          [uStartIn + 0.8, vStartIn + side * 1.5],
        ],
        sunkenY,
        plazaY + 0.92,
        COL_ROTUNDA_WALL
      )
    );
    // 外展斜坡三角翠绿草坪翼
    trackFoliage(
      buildSolidQuadSlab(
        uStartIn + 0.6, vStartIn + side * 1.2, plazaY + 0.96,
        uTip + 0.4, vTipInner + side * 1.2, plazaY + 0.42,
        uTip + 0.2, vTip, plazaY + 0.12,
        uStartOut, vStartOut, plazaY + 0.16,
        0.46,
        COL_HEDGE_BRIGHT
      )
    );
  }

  // 4) 宽阔可步行下沉大台阶（从广场 u=rotU+34 缓步直下至下沉广场圆心坪！）
  const rotSteps = 7;
  for (let i = 0; i < rotSteps; i++) {
    const t = (i + 1) / (rotSteps + 1);
    const sy = sunkenY + (plazaY - sunkenY) * t;
    const su = rotU + 19.5 + i * 2.1;
    pushBoxUV(walkable, geos, su, (baseY + sy) * 0.5, rotV, 2.25, sy - baseY + 0.1, 16.0 + i * 0.7, i % 2 === 0 ? COL_PLAZA_GRANITE : COL_PLAZA_BAND);
  }

  // 5) 下沉广场正中央椭圆绿岛与乔木（实心石池+双阶实心灌木芯至+1.26m+全幅可行走顶板防跳陷+圆润日漫灌木球冠！）
  pushCylUV(solid, geos, rotU - 1.0, sunkenY + 0.34, rotV, 4.8, 0.68, COL_ROTUNDA_WALL, true);
  pushCylUV(solid, geos, rotU - 1.0, sunkenY + 0.96, rotV, 4.52, 0.60, COL_HEDGE_DEEP, true);
  pushBoxUV(solid, geos, rotU - 1.0, sunkenY + 0.88, rotV, 0.42, 0.76, 8.6, 0x2f6833);
  pushBoxUV(solid, geos, rotU - 1.0, sunkenY + 0.88, rotV, 8.6, 0.76, 0.42, 0x2f6833);
  pushCylUV(walkable, geos, rotU - 1.0, sunkenY + 0.92, rotV, 4.56, 0.08, COL_HEDGE_BRIGHT, true);
  const stGreens = [0x479443, 0x5eb14e, 0x3b7f3e, 0x74c15b];
  for (let m = 0; m < 14; m++) {
    const a = (m / 14) * Math.PI * 2;
    const radOut = m % 2 === 0 ? 3.2 : 2.1;
    pushShrubUV(foliage, geos, rotU - 1.0 + Math.cos(a) * radOut, sunkenY + 1.06 + (m % 2) * 0.12, rotV + Math.sin(a) * radOut, 1.38, 0.62, 1.38, stGreens[m % stGreens.length], a);
  }
  const [islandWx, islandWz] = uvToWorld(rotU - 1.0, rotV);
  treeSpots.push({ x: islandWx, y: sunkenY + 0.68, z: islandWz, scale: 1.05 });

  // --- C3. 东广场东北侧通透斜坡蓝玻地下出入口雨棚 + 东南地铁/车库小雨棚 ---
  // 东北斜坡蓝玻雨棚（采用通透矮石基座+玻璃斜顶，确保 Pose 4 直视下沉圆环与柳州站无遮挡！）
  pushBoxUV(solid, geos, 267.0, plazaY + 0.58, 15.0, 22.0, 1.16, 6.2, COL_ROTUNDA_WALL);
  pushBoxUV(glass, geos, 267.0, plazaY + 2.05, 15.0, 22.6, 1.85, 6.6, COL_BLUE_GLASS);
  for (let u = 257; u <= 277; u += 4.0) {
    pushBoxUV(roof, geos, u, plazaY + 3.05, 15.0, 0.36, 0.36, 7.0, COL_DARK_STEEL);
  }
  // 东南小型蓝玻电梯/地铁出入口亭（u∈[274..294], v∈[-60..-48]）
  pushBoxUV(solid, geos, 284.0, plazaY + 0.75, -54.0, 13.5, 1.5, 5.2, COL_ROTUNDA_WALL);
  pushBoxUV(glass, geos, 284.0, plazaY + 2.25, -54.0, 14.2, 1.6, 5.8, COL_BLUE_GLASS);

  // --- C4. 东广场西缘趣味「白色高铁车头造型驿站」（vr_zone_c_liuzhou_station.png 左侧经典打卡点！）---
  const trU = 212.0;
  const trV = -56.0;
  pushBoxUV(solid, geos, trU, plazaY + 1.75, trV, 14.5, 3.5, 3.8, COL_TRAIN_WHITE);
  // 流线车头锥鼻（朝 +u 面向东广场）
  trackSolid(
    buildSolidQuadSlab(
      trU + 7.2, trV - 1.9, plazaY + 3.5,
      trU + 7.2, trV + 1.9, plazaY + 3.5,
      trU + 11.4, trV + 1.2, plazaY + 1.5,
      trU + 11.4, trV - 1.2, plazaY + 1.5,
      1.5,
      COL_TRAIN_WHITE
    )
  );
  // 蓝色高铁腰线与深色驾驶舱挡风玻璃
  pushBoxUV(solid, geos, trU + 0.8, plazaY + 1.15, trV, 16.0, 0.42, 3.92, COL_TRAIN_BLUE);
  pushBoxUV(glass, geos, trU + 1.4, plazaY + 2.35, trV, 12.6, 0.95, 3.90, COL_ROTUNDA_INNER);
  pushBoxUV(glass, geos, trU + 8.6, plazaY + 2.35, trV, 3.0, 0.9, 2.9, COL_ROTUNDA_INNER);

  // --- C5. 西南公交枢纽站场（u ∈ [184..296], v ∈ [-134..-77]，4 列蓝玻钢构候车廊 + 柳州公交）---
  pushBoxUV(walkable, geos, 240.0, baseY + 0.14, -106.0, 114.0, 0.28, 56.0, 0x7b828a);
  const bayVs = [-84.0, -98.0, -112.0, -126.0];
  for (let b = 0; b < bayVs.length; b++) {
    const bv = bayVs[b];
    const bLen = b === 0 ? 52.0 : 44.0;
    const bU = 238.0;
    // 抬高候车岛台（walkable=true）
    pushBoxUV(walkable, geos, bU, baseY + 0.36, bv, bLen, 0.44, 3.4, COL_PLAZA_GRANITE);
    // 蓝玻钢构候车雨棚（overhead roof 桶）
    pushBoxUV(roof, geos, bU, baseY + 4.35, bv, bLen + 1.2, 0.28, 4.4, COL_BLUE_GLASS);
    pushBoxUV(roof, geos, bU, baseY + 4.45, bv - 2.1, bLen + 1.4, 0.34, 0.28, COL_ROTUNDA_WALL);
    pushBoxUV(roof, geos, bU, baseY + 4.45, bv + 2.1, bLen + 1.4, 0.34, 0.28, COL_ROTUNDA_WALL);
    // 钢立柱（solid 桶 obstacle=true）
    for (let u = bU - bLen * 0.42; u <= bU + bLen * 0.42 + 0.1; u += 10.5) {
      pushBoxUV(solid, geos, u, baseY + 2.4, bv, 0.38, 3.9, 0.38, COL_DARK_STEEL);
    }
    // 每条公交道停靠 1~2 辆柳州白绿涂装城市公交车（solid 桶）
    if (b < 3) {
      const busU = bU - 8.0 + b * 11.0;
      const busV = bv - 4.4;
      pushBoxUV(solid, geos, busU, baseY + 1.65, busV, 11.4, 2.7, 2.55, COL_BUS_WHITE);
      pushBoxUV(solid, geos, busU, baseY + 0.95, busV, 11.48, 1.05, 2.60, COL_BUS_GREEN);
      pushBoxUV(glass, geos, busU, baseY + 2.1, busV, 10.6, 0.95, 2.62, COL_ROTUNDA_INNER);
    }
  }

  // 广场边缘防撞安全石柱（thinBarriers 桶，isThinBarrier=true）
  for (let v = -68; v <= 18; v += 7.2) {
    if (Math.abs(v - rotV) < 12) continue;
    pushBoxUV(thinBarriers, geos, uMax - 1.2, plazaY + 0.45, v, 0.36, 0.9, 0.36, COL_DARK_STEEL);
  }
  for (let u = 186; u <= 300; u += 8.8) {
    pushBoxUV(thinBarriers, geos, u, plazaY + 0.45, vMax - 1.0, 0.36, 0.9, 0.36, COL_DARK_STEEL);
  }

  // 广场精选樟榕礼仪树池（严格间距 >= 8.5m，避开 Pose 4 视线走廊与全部车行道！）
  const squareTreeUVs = [
    // 西北缘树阵（站房北翼前）
    [186, 16, 1.10], [202, 16, 1.15], [218, 16, 1.12], [234, 16, 1.15],
    // 西南缘公交枢纽绿带（圆井西南侧与高铁驿站北侧）
    [194, -42, 1.18], [206, -34, 1.14], [190, -64, 1.20], [230, -64, 1.16],
    [252, -64, 1.14], [270, -64, 1.10],
    // 东北地下出口两翼绿岛
    [248, 14, 1.08], [286, 14, 1.12],
    // 东广场南角公交枢纽隔离树
    [194, -84, 1.12], [286, -84, 1.10], [286, -112, 1.12],
  ];
  for (let ti = 0; ti < squareTreeUVs.length; ti++) {
    const [tu, tv, sc] = squareTreeUVs[ti];
    const ty = tv < -74 ? baseY + 0.28 : plazaY;
    // 石材树池围边 + 全幅可行走树池顶面（h=0.48m 可平顺步上坐憩，彻底杜绝 3×3m 树池跳入空壳！）+ 圆润低矮灌木丛点缀
    pushBoxUV(solid, geos, tu, ty + 0.24, tv, 3.0, 0.48, 3.0, COL_PLAZA_CURB);
    pushBoxUV(walkable, geos, tu, ty + 0.48, tv, 2.96, 0.06, 2.96, 0x4b4238);
    for (let m = 0; m < 5; m++) {
      const a = (m / 5) * Math.PI * 2 + 0.4;
      pushShrubUV(foliage, geos, tu + Math.cos(a) * 0.82, ty + 0.66 + (m % 2) * 0.06, tv + Math.sin(a) * 0.82, 0.62, 0.38, 0.62, (m + ti) % 2 === 0 ? COL_HEDGE_BRIGHT : COL_HEDGE_DEEP, a);
    }
    const [wx, wz] = uvToWorld(tu, tv);
    treeSpots.push({ x: wx, y: ty + 0.45, z: wz, scale: sc });
  }
}

// ---------------------------------------------------------------------------
// 6. 模块 D：东北标志性白色竖向百叶玻璃综合楼 (b#2687) + 站房南北铁路运营附楼
// ---------------------------------------------------------------------------

function buildStationOfficeTowerAndAnnexes(baseY, geos, buckets) {
  const { solid, glass, roof, emissive } = buckets;

  const COL_NAVY_GLASS = 0x172b42;
  const COL_FIN_WHITE = 0xedf2f7;
  const COL_SILVER_WALL = 0xcfd6de;
  const COL_DARK_ROOF = 0x3b4450;
  const COL_WARM_STRIP = 0xffe0a3;

  // --- D1. 柳州站东北综合办公楼（b#2687: u∈[203.7..224.7], v∈[82.6..136.5], 高 48m）---
  // vr_zone_c_liuzhou_station.png 右前景标志性地标：深蓝镜面玻璃幕墙 + 密排立体白色竖向铝百叶肋条！
  const twU = 214.2;
  const twV = 109.5;
  const twDu = 20.6;
  const twDv = 53.0;
  const twH = 48.0;

  // 底层深灰石材基座与主玻璃幕墙核心体
  pushBoxUV(solid, geos, twU, baseY + 2.4, twV, twDu + 0.6, 5.2, twDv + 0.6, COL_DARK_ROOF);
  pushBoxUV(glass, geos, twU, baseY + 4.8 + (twH - 4.8) * 0.5, twV, twDu, twH - 4.8, twDv, COL_NAVY_GLASS);
  // 内部实心结构核心（确保远景实心不透明且碰撞 100% 扎实）
  pushBoxUV(solid, geos, twU, baseY + twH * 0.5, twV, twDu - 1.4, twH - 0.6, twDv - 1.4, 0x243446);

  // 标志性密排 3D 白色竖向百叶肋条（沿东西两个 53m 宽立面每 2.1m 一条通高白肋，极具实景辨识度！）
  for (let v = twV - twDv * 0.48; v <= twV + twDv * 0.48 + 0.1; v += 2.15) {
    for (const sideU of [-1, 1]) {
      pushBoxUV(
        solid,
        geos,
        twU + sideU * (twDu * 0.5 + 0.28),
        baseY + 4.8 + (twH - 6.0) * 0.5,
        v,
        0.58,
        twH - 6.0,
        0.34,
        COL_FIN_WHITE
      );
    }
  }
  // 南北端面竖向白肋（面向站前广场一侧清晰可见！）
  for (let u = twU - twDu * 0.44; u <= twU + twDu * 0.44 + 0.1; u += 2.3) {
    for (const sideV of [-1, 1]) {
      pushBoxUV(
        solid,
        geos,
        u,
        baseY + 4.8 + (twH - 6.0) * 0.5,
        twV + sideV * (twDv * 0.5 + 0.28),
        0.34,
        twH - 6.0,
        0.58,
        COL_FIN_WHITE
      );
    }
  }
  // 白色粗壮顶部冠框 + 屋顶深灰设备间 + 夜景柔光顶檐线
  pushBoxUV(solid, geos, twU, baseY + twH + 0.85, twV, twDu + 1.2, 1.7, twDv + 1.2, COL_FIN_WHITE);
  pushBoxUV(solid, geos, twU, baseY + twH + 2.4, twV, twDu * 0.56, 2.2, twDv * 0.62, COL_DARK_ROOF);
  pushBoxUV(emissive, geos, twU, baseY + twH - 0.2, twV, twDu + 1.35, 0.35, twDv + 1.35, COL_WARM_STRIP);

  // --- D2. 东北与西南匹配站房风格的铁路运营附楼（b#2672 / b#2706+2671 / b#2628）---
  const annexes = [
    // b#2672（东站房北翼紧邻附楼）
    { u: 112.0, v: 128.0, du: 54.0, dv: 36.0, h: 16.5 },
    // b#2706 / b#2671（北侧铁路调度综合楼）
    { u: 108.0, v: 192.0, du: 46.0, dv: 56.0, h: 18.0 },
    // b#2628（东站房南翼紧邻行包/运营楼）
    { u: 104.0, v: -126.0, du: 40.0, dv: 33.0, h: 22.0 },
  ];
  for (const a of annexes) {
    pushBoxUV(solid, geos, a.u, baseY + a.h * 0.5, a.v, a.du, a.h, a.dv, COL_SILVER_WALL);
    // 水平深色玻璃窗带
    const floors = Math.max(3, Math.floor(a.h / 4.2));
    for (let f = 0; f < floors; f++) {
      const fy = baseY + 2.8 + f * 4.0;
      if (fy + 1.4 > baseY + a.h - 1.2) break;
      pushBoxUV(glass, geos, a.u, fy, a.v, a.du + 0.32, 1.8, a.dv - 3.0, COL_NAVY_GLASS);
      pushBoxUV(glass, geos, a.u, fy, a.v, a.du - 3.0, 1.8, a.dv + 0.32, COL_NAVY_GLASS);
    }
    // 白色檐口冠与浅灰设备间
    pushBoxUV(roof, geos, a.u, baseY + a.h + 0.45, a.v, a.du + 0.8, 0.9, a.dv + 0.8, COL_FIN_WHITE);
    pushBoxUV(roof, geos, a.u, baseY + a.h + 1.8, a.v, a.du * 0.45, 1.8, a.dv * 0.45, COL_DARK_ROOF);
  }
}

// ---------------------------------------------------------------------------
// 7. InstancedMesh 树木批量构建（树干 solid obstacle=true，树冠 obstacle=false）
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
    dummy.position.set(t.x, t.y - 0.14, t.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, t.y + crownYOffset * t.scale, t.z);
    dummy.rotation.set(0, rot * 1.35, 0);
    dummy.scale.set(t.scale * 1.04, t.scale * 0.96, t.scale * 1.04);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

// ---------------------------------------------------------------------------
// 8. 主入口导出：createLiuzhouRailwayStation(mapCtx, materials)
//    挂载至 src/main.js LandmarksLayer（自动接入 WorldCollision / MeshObstacleGrid / OpenSpaceMapper）
// ---------------------------------------------------------------------------

export function createLiuzhouRailwayStation(mapCtx, materials = null) {
  const root = new THREE.Group();
  root.name = 'LiuzhouRailwayStationLandmark';

  const geos = getSharedGeos();
  const mats = getStationMaterials();
  const baseY = sampleGroundY(mapCtx, -2740, 720, -2.2);

  const buckets = {
    solid: [],
    glass: [],
    roof: [],
    thinBarriers: [],
    walkable: [],
    tracks: [],
    foliage: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const ownedGeos = [];
  const treeSpots = [];

  buildMainStationBuilding(baseY, geos, buckets, signBuf, ownedGeos);
  buildPlatformCanopiesAndTracks(baseY, geos, buckets);
  buildEastSquareAndTransitHub(baseY, geos, buckets, signBuf, ownedGeos, treeSpots);
  buildStationOfficeTowerAndAnnexes(baseY, geos, buckets);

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

  addMerged(buckets.solid, mats.solidMat, 'Station_MainSolid', { castShadow: true, obstacle: true, walkable: false });
  addMerged(buckets.glass, mats.glassMat, 'Station_CurtainGlass', { castShadow: false, obstacle: true, walkable: false });
  addMerged(buckets.roof, mats.roofMat, 'Station_RoofOverhangs', { castShadow: true, obstacle: false, walkable: false });
  addMerged(buckets.thinBarriers, mats.solidMat, 'Station_ThinBarriers', { castShadow: false, obstacle: true, isThinBarrier: true, walkable: false });
  addMerged(buckets.walkable, mats.walkableMat, 'Station_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.tracks, mats.solidMat, 'Station_RailTracks', { castShadow: false, obstacle: false, walkable: true, skipOutline: true });
  addMerged(buckets.foliage, mats.foliageMat, 'Station_Foliage', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive, mats.emissiveMat, 'Station_Emissive', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  // 释放临时合并前的定制斜坡/多边形 BufferGeometry
  for (const g of ownedGeos) g.dispose();

  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'Station_SignageAtlas';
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
      'Station_Trees',
      0
    );
    canopies.castShadow = true;
    root.add(trunks);
    root.add(canopies);
  }

  const syncTod = (tod) => {
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';
    mats.emissiveMat.emissiveIntensity = isNight ? 1.55 : isSunset ? 0.68 : 0.26;
    mats.signMat.emissiveIntensity = isNight ? 0.92 : isSunset ? 0.45 : 0.14;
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

  const [eastSqX, eastSqZ] = uvToWorld(242, -22);
  root.userData.meta = {
    name: '柳州火车站 · 东广场',
    englishName: 'Liuzhou Railway Station & East Square',
    center: { x: ORIGIN_X, z: ORIGIN_Z },
    eastSquareCenter: { x: +eastSqX.toFixed(1), z: +eastSqZ.toFixed(1) },
  };
  root.userData.stats = measureAsset(root);
  return root;
}
