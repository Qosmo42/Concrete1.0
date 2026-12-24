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
 * 柳州体育中心 1:1 VR 实景旗舰地标（src/map/landmarks/LiuzhouSportsCenter.js）
 *
 * 位于河东东北核心（体育路东、东环大道西、高新三路南、高新一路北，X∈[1786..2216], Z∈[-3832..-3172]），
 * 严格对标「大美柳州 VR 全景」(`体育馆中心`) 与 `geometry.json` 实测场馆群轮廓，彻底替代 13 栋 `h=8` 扁平建筑：
 * 1. 主体育场 (`b#9769`, 204×216m)：鲜明钴蓝 (`#1258c8`) 马鞍波浪悬挑椭圆大环顶 + 24 道白色放射钢肋 +
 *    纯白弧形底层门廊与西侧礼仪大台阶 (`b#9768`) + 4 座 44m 白色高空照明灯塔 + 阶梯看台、鲜红 400m 塑胶跑道与双色条纹绿茵场；
 * 2. 西北银灰折纸室内体育馆 (`b#9386`, 94×145m)：多面折叠银炭灰大屋盖 + 通透深蓝玻璃底层柱廊；
 * 3. 东北天蓝波浪顶游泳馆 (`b#9300`, 134×96m)：五连波天蓝 (`#2c8ee0`) 曲顶 + 洁白立柱与碧蓝玻璃幕墙；
 * 4. 东南纯白展翼李宁体育馆 (`b#9772`, 108×88m)：双翼微扬洁白大屋面 + 中央采光脊带 + 李宁朱红标志腰线；
 * 5. 西南训练馆群 (`b#9803`/`9804`/`9770`) + 室外蓝绿网球/篮球场 + 连通全园的可步行花岗岩广场、入口标识碑与樟榕乔木。
 * - 严守红线：0 动态光源，<= 12 可见 Mesh，outOfPlinthVerts === 0，显式 obstacle/isThinBarrier/walkable 标记。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// 严避西侧体育路 (X=1772)、北侧高新三路 (Z=-3845)、南侧高新一路 (Z=-3156) 及东侧斜向东环大道 (X=2155..2240)
export const LIUZHOU_SPORTS_CENTER_EXCLUSION = Object.freeze({
  id: 'liuzhou-sports-center',
  name: '柳州体育中心（主体育场、体育馆、游泳馆、李宁馆）',
  stage4Dir: 'src/map/landmarks/LiuzhouSportsCenter.js',
  minX: 1786,
  maxX: 2216,
  minZ: -3834,
  maxZ: -3170,
  polygon: [
    [1786, -3834],
    [2144, -3834],
    [2216, -3170],
    [1786, -3170],
  ],
});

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
  return getOrCreateCached(PROTO_CACHE, 'liuzhouSportsCenterGeos_v1', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl10 = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    const unitCyl24 = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);

    const treeTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.0, 7);
    treeTrunkGeo.translate(0, 2.0, 0);
    const crownParts = [
      { geo: new THREE.DodecahedronGeometry(3.1, 1), pos: [0, 0.2, 0], scale: [1.16, 0.72, 1.14], color: 0x3b803f },
      { geo: new THREE.DodecahedronGeometry(2.3, 1), pos: [1.4, -0.2, 0.9], scale: [1.04, 0.66, 1.0], color: 0x4c9449 },
      { geo: new THREE.DodecahedronGeometry(2.2, 1), pos: [-1.5, -0.1, -0.8], scale: [1.02, 0.66, 1.02], color: 0x306c35 },
      { geo: new THREE.DodecahedronGeometry(2.0, 1), pos: [0.15, 1.0, -0.25], scale: [1.04, 0.62, 1.02], color: 0x5ca653 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return { unitBox, unitCyl10, unitCyl24, treeTrunkGeo, treeCrownGeo };
  });
}

function createSportsSignAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouSportsSignAtlas_v1', () => {
    const { canvas, ctx, width, height } = createScaledCanvas2D(1024, 512, 'hq');
    ctx.clearRect(0, 0, width, height);

    // 上半区 [v: 0.5..1.0]: 柳州体育中心主标志（钴蓝底白金大字）
    const gTop = ctx.createLinearGradient(0, 0, 1024, 256);
    gTop.addColorStop(0, '#0e4aa8');
    gTop.addColorStop(0.5, '#155cc8');
    gTop.addColorStop(1, '#0d449c');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1024, 12);
    ctx.fillRect(0, 244, 1024, 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 102px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('柳 州 体 育 中 心', 512, 108, 940);
    ctx.font = '700 40px "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle = '#bfe0ff';
    ctx.fillText('LIUZHOU SPORTS CENTER', 512, 194, 880);

    // 下左区 [u: 0..0.5, v: 0..0.5]: 李宁体育馆（纯白底朱红大字）
    ctx.fillStyle = '#f5f7fa';
    ctx.fillRect(0, 256, 512, 256);
    ctx.fillStyle = '#cc2028';
    ctx.fillRect(0, 256, 512, 24);
    ctx.fillRect(0, 488, 512, 24);
    ctx.font = '900 72px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#cc2028';
    ctx.fillText('李 宁 体 育 馆', 256, 366, 460);
    ctx.font = '700 30px "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle = '#394654';
    ctx.fillText('LI-NING ARENA', 256, 444, 420);

    // 下右区 [u: 0.5..1.0, v: 0..0.5]: 柳州游泳馆（天蓝底白字）
    ctx.fillStyle = '#1f82d4';
    ctx.fillRect(512, 256, 512, 256);
    ctx.strokeStyle = '#d6efff';
    ctx.lineWidth = 8;
    ctx.strokeRect(524, 268, 488, 232);
    ctx.font = '900 72px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('柳 州 游 泳 馆', 768, 366, 460);
    ctx.font = '700 30px "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle = '#ccebff';
    ctx.fillText('LIUZHOU NATATORIUM', 768, 444, 420);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    optimizeStaticCanvasTexture(tex);
    return tex;
  });
}

function getSportsMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouSportsMats_v1', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, { roughness: 0.72, metalness: 0.08 });
    solidMat.vertexColors = true;

    const roofMat = createAnimeToonMaterial(0xffffff, { roughness: 0.48, metalness: 0.18 });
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
      opacity: 0.88,
      transparent: true,
      roughness: 0.16,
      metalness: 0.24,
    });
    glassMat.vertexColors = true;

    const foliageMat = createAnimeToonMaterial(0xffffff, { roughness: 0.88, metalness: 0.0 });
    foliageMat.vertexColors = true;

    const trunkMat = createAnimeToonMaterial(0x6c513c, { roughness: 0.92, metalness: 0.0 });

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdff0ff,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      metalness: 0.06,
      vertexColors: true,
    });

    const signTex = createSportsSignAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.44,
      metalness: 0.05,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.14,
    });

    return { solidMat, roofMat, walkableMat, glassMat, foliageMat, trunkMat, emissiveMat, signMat };
  });
}

// ---------------------------------------------------------------------------
// 1. 通用实心几何与招牌辅助
// ---------------------------------------------------------------------------

function pushBox(arr, geos, x, y, z, w, h, d, color, rotY = 0) {
  if (!(w > 0.01 && h > 0.01 && d > 0.01)) return;
  arr.push({ geo: geos.unitBox, pos: [x, y, z], rot: [0, rotY, 0], scale: [w, h, d], color });
}

function pushCyl(arr, geos, x, y, z, r, h, color, seg24 = false) {
  if (!(r > 0.01 && h > 0.01)) return;
  arr.push({ geo: seg24 ? geos.unitCyl24 : geos.unitCyl10, pos: [x, y, z], scale: [r * 2, h, r * 2], color });
}

function buildQuadSlabWorld(p0, p1, p2, p3, thick, color) {
  const top = [p0, p1, p2, p3];
  const bot = top.map(([x, y, z]) => [x, y - thick, z]);
  const ax = top[1][0] - top[0][0], az = top[1][2] - top[0][2];
  const bx = top[2][0] - top[0][0], bz = top[2][2] - top[0][2];
  const t = az * bx - ax * bz >= 0 ? top : [top[0], top[3], top[2], top[1]];
  const b = az * bx - ax * bz >= 0 ? bot : [bot[0], bot[3], bot[2], bot[1]];
  const pos = [];
  const q = (a, c, d, e) => {
    pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], a[0], a[1], a[2], d[0], d[1], d[2], e[0], e[1], e[2]);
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

function pushSignQuadWorld(signBuf, q0, q1, q2, q3, uMin, uMax, vMin, vMax) {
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
// 2. 主体育场（b#9769）：钴蓝马鞍波浪大环顶 + 4 座灯塔 + 红色跑道与绿茵场
// ---------------------------------------------------------------------------

function buildMainStadium(baseY, geos, buckets, signBuf, ownedGeos) {
  const { solid, glass, roof, thinBarriers, walkable, emissive } = buckets;
  const trackRoof = (e) => { ownedGeos.push(e.geo); roof.push(e); };

  const CX = 1972.0;
  const CZ = -3494.0;
  const COL_COBALT = 0x1258c8;
  const COL_COBALT_LIGHT = 0x1d6de0;
  const COL_WHITE = 0xf2f5f8;
  const COL_SILVER = 0xd6dde6;
  const COL_GLASS = 0x22486c;
  const COL_TRACK = 0xb84436;
  const COL_PITCH_A = 0x358c3e;
  const COL_PITCH_B = 0x409c48;
  const COL_SEAT_BLUE = 0x2867b8;

  // 1) 体育场外围环形可步行花岗岩大台座（单块无缝椭圆环柱，彻底根除 28 段重叠盒体共面 Z-Fighting！）+ 西侧 8 级礼仪大台阶
  const deckY = baseY + 1.6;
  const trackWalkable = (e) => { ownedGeos.push(e.geo); walkable.push(e); };
  {
    const deckShape = new THREE.Shape();
    deckShape.absellipse(0, 0, 114.0, 122.0, 0, Math.PI * 2, false, 0);
    const deckHole = new THREE.Path();
    deckHole.absellipse(0, 0, 82.0, 90.0, 0, Math.PI * 2, true, 0);
    deckShape.holes.push(deckHole);
    const deckH = (deckY + 0.05) - (baseY - 0.10);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: deckH,
      bevelEnabled: false,
      curveSegments: 36,
    });
    deckGeo.rotateX(-Math.PI / 2);
    deckGeo.translate(CX, baseY - 0.10, CZ);
    deckGeo.computeVertexNormals();
    trackWalkable({ geo: deckGeo, color: 0xd4dae0 });
  }
  // 西侧宽阔可步行 8 级礼仪大台阶 (X = 1848..1864 -> 每级 0.20m 平滑登临 deckY)
  for (let i = 0; i < 8; i++) {
    const t = (i + 1) / 8;
    const sy = baseY + 0.35 + (deckY - (baseY + 0.35)) * t;
    pushBox(walkable, geos, 1848 + i * 2.1, (baseY + sy) * 0.5, CZ, 2.5, sy - baseY + 0.1, 72.0, i % 2 === 0 ? 0xd6dce2 : 0xc6cdd6);
  }

  // 2) 内场 400m 鲜红塑胶跑道 + 条纹绿茵足球场（单块挤出跑道胶囊，零 21,729m² 盒柱重叠共面！）
  const fieldY = baseY + 0.68;
  {
    const trackShape = new THREE.Shape();
    const trR = 50.0, trHalfL = 31.0;
    trackShape.moveTo(trR, -trHalfL);
    trackShape.lineTo(trR, trHalfL);
    trackShape.absarc(0, trHalfL, trR, 0, Math.PI, false);
    trackShape.lineTo(-trR, -trHalfL);
    trackShape.absarc(0, -trHalfL, trR, Math.PI, Math.PI * 2, false);
    trackShape.closePath();
    const trackGeo = new THREE.ExtrudeGeometry(trackShape, {
      depth: 0.34,
      bevelEnabled: false,
      curveSegments: 24,
    });
    trackGeo.rotateX(-Math.PI / 2);
    trackGeo.translate(CX, fieldY - 0.17, CZ);
    trackGeo.computeVertexNormals();
    trackWalkable({ geo: trackGeo, color: COL_TRACK });
  }
  // 跑道白色分道线（直道外/内线，顶面高出跑道 +0.055m 零闪烁）
  pushBox(walkable, geos, CX - 36.0, fieldY + 0.20, CZ, 0.42, 0.05, 62.0, COL_WHITE);
  pushBox(walkable, geos, CX + 36.0, fieldY + 0.20, CZ, 0.42, 0.05, 62.0, COL_WHITE);
  pushBox(walkable, geos, CX - 42.0, fieldY + 0.20, CZ, 0.42, 0.05, 62.0, COL_WHITE);
  pushBox(walkable, geos, CX + 42.0, fieldY + 0.20, CZ, 0.42, 0.05, 62.0, COL_WHITE);
  // 绿茵球场（58×92m，7 条紧密无重叠深浅草坪条纹 + 白色边线/中线/禁区/中圈，四周完整留出鲜红跑道环！）
  const stripCount = 7;
  const pitchW = 58.0, pitchL = 92.0;
  for (let s = 0; s < stripCount; s++) {
    const sz = CZ - pitchL * 0.5 + (s + 0.5) * (pitchL / stripCount);
    pushBox(walkable, geos, CX, fieldY + 0.22, sz, pitchW, 0.16, pitchL / stripCount, s % 2 === 0 ? COL_PITCH_A : COL_PITCH_B);
  }
  // 球场白线（边线、中线、双端禁区、中圈）
  pushBox(walkable, geos, CX, fieldY + 0.33, CZ, pitchW, 0.06, 0.55, COL_WHITE);
  pushBox(walkable, geos, CX - pitchW * 0.5, fieldY + 0.33, CZ, 0.55, 0.06, pitchL, COL_WHITE);
  pushBox(walkable, geos, CX + pitchW * 0.5, fieldY + 0.33, CZ, 0.55, 0.06, pitchL, COL_WHITE);
  pushBox(walkable, geos, CX, fieldY + 0.33, CZ - pitchL * 0.5, pitchW, 0.06, 0.55, COL_WHITE);
  pushBox(walkable, geos, CX, fieldY + 0.33, CZ + pitchL * 0.5, pitchW, 0.06, 0.55, COL_WHITE);
  // 南北禁区框 + 中圈白环
  for (const sgn of [-1, 1]) {
    const pz = CZ + sgn * (pitchL * 0.5 - 16.0);
    pushBox(walkable, geos, CX, fieldY + 0.33, pz, 36.0, 0.06, 0.50, COL_WHITE);
    pushBox(walkable, geos, CX - 18.0, fieldY + 0.33, CZ + sgn * (pitchL * 0.5 - 8.0), 0.50, 0.06, 16.0, COL_WHITE);
    pushBox(walkable, geos, CX + 18.0, fieldY + 0.33, CZ + sgn * (pitchL * 0.5 - 8.0), 0.50, 0.06, 16.0, COL_WHITE);
  }
  for (let c = 0; c < 16; c++) {
    const ca = (c / 16) * Math.PI * 2;
    pushBox(walkable, geos, CX + Math.cos(ca) * 9.2, fieldY + 0.33, CZ + Math.sin(ca) * 9.2, 3.8, 0.06, 0.55, COL_WHITE, -ca + Math.PI * 0.5);
  }

  // 3) 环形白色外立面柱廊 + 阶梯蓝色看台 + 标志性钴蓝马鞍波浪悬挑大环顶！
  const segs = 28;
  const rxOut = 102.0, rzOut = 110.0;
  const rxIn = 58.0, rzIn = 70.0;
  const rxWall = 94.0, rzWall = 102.0;

  // 马鞍波浪顶高程函数：东西看台高起 26.5m，南北端平滑降至 19.5m！
  const roofHAt = (ang) => baseY + 20.5 + 6.5 * Math.pow(Math.cos(ang), 2);

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const cm = Math.cos(am), sm = Math.sin(am);

    const wallH = 13.5 + 3.2 * Math.pow(cm, 2);
    const segArcLen = Math.hypot((c1 - c0) * rxWall, (s1 - s0) * rzWall);
    const wallAng = Math.atan2(-(s1 - s0) * rzWall, (c1 - c0) * rxWall);

    // 底层弧形白色外墙与通透玻璃入口带（西主入口 i=13..14 留出柱廊进深）
    const wx = CX + cm * rxWall;
    const wz = CZ + sm * rzWall;
    pushBox(solid, geos, wx, deckY + wallH * 0.5, wz, segArcLen + 1.4, wallH, 4.2, COL_WHITE, wallAng);
    pushBox(glass, geos, CX + cm * (rxWall + 2.2), deckY + wallH * 0.48, CZ + sm * (rzWall + 2.2), segArcLen * 0.72, wallH * 0.62, 0.65, COL_GLASS, wallAng);
    // 外圈立柱翼肋
    pushBox(solid, geos, CX + c0 * (rxWall + 3.0), deckY + wallH * 0.55, CZ + s0 * (rzWall + 3.0), 1.6, wallH + 2.4, 3.2, COL_SILVER, -a0);

    // 内圈阶梯看台碗（2 级蓝色看台带）
    for (let tier = 0; tier < 2; tier++) {
      const trX = rxIn + 8.0 + tier * 13.0;
      const trZ = rzIn + 8.0 + tier * 12.0;
      const ty = baseY + 3.4 + tier * 5.2;
      const tLen = Math.hypot((c1 - c0) * trX, (s1 - s0) * trZ);
      pushBox(solid, geos, CX + cm * trX, ty, CZ + sm * trZ, tLen + 1.5, 4.4, 11.5, tier === 0 ? COL_SEAT_BLUE : 0x3677c8, wallAng);
    }

    // 鲜明钴蓝马鞍波浪悬挑大环顶（实心 1.25m 厚，显式放 roof 桶 obstacle=false！）
    const yOut0 = roofHAt(a0);
    const yOut1 = roofHAt(a1);
    const yIn0 = yOut0 + 2.6;
    const yIn1 = yOut1 + 2.6;

    trackRoof(
      buildQuadSlabWorld(
        [CX + c0 * rxOut, yOut0, CZ + s0 * rzOut],
        [CX + c1 * rxOut, yOut1, CZ + s1 * rzOut],
        [CX + c1 * rxIn, yIn1, CZ + s1 * rzIn],
        [CX + c0 * rxIn, yIn0, CZ + s0 * rzIn],
        1.25,
        i % 2 === 0 ? COL_COBALT : COL_COBALT_LIGHT
      )
    );
    // 28 道白色放射状结构钢肋（视觉质感拉满！）
    trackRoof(
      buildQuadSlabWorld(
        [CX + c0 * (rxOut + 1.5), yOut0 + 0.55, CZ + s0 * (rzOut + 1.5)],
        [CX + Math.cos(a0 + 0.025) * (rxOut + 1.5), yOut0 + 0.55, CZ + Math.sin(a0 + 0.025) * (rzOut + 1.5)],
        [CX + Math.cos(a0 + 0.025) * (rxIn - 0.8), yIn0 + 0.55, CZ + Math.sin(a0 + 0.025) * (rzIn - 0.8)],
        [CX + c0 * (rxIn - 0.8), yIn0 + 0.55, CZ + s0 * (rzIn - 0.8)],
        1.5,
        COL_WHITE
      )
    );
    // 白色外檐口与内环张力梁
    pushBox(roof, geos, CX + cm * (rxOut + 0.8), (yOut0 + yOut1) * 0.5, CZ + sm * (rzOut + 0.8), segArcLen * 1.12, 1.5, 1.8, COL_WHITE, wallAng);
    pushBox(roof, geos, CX + cm * (rxIn - 0.4), (yIn0 + yIn1) * 0.5, CZ + sm * (rzIn - 0.4), segArcLen * 0.72, 1.4, 1.8, COL_WHITE, wallAng);
  }

  // 4) 4 座 44m 标志性白色高空照明灯塔（含发光 LED 泛光灯阵）
  for (const ang of [0.68, Math.PI - 0.68, Math.PI + 0.68, Math.PI * 2 - 0.68]) {
    const mx = CX + Math.cos(ang) * 97.0;
    const mz = CZ + Math.sin(ang) * 104.0;
    pushBox(solid, geos, mx, baseY + 22.0, mz, 2.8, 44.0, 2.8, COL_WHITE);
    pushBox(solid, geos, mx, baseY + 43.2, mz, 11.5, 4.8, 2.4, COL_SILVER, -ang + Math.PI * 0.5);
    pushBox(emissive, geos, mx - Math.cos(ang) * 1.4, baseY + 43.2, mz - Math.sin(ang) * 1.4, 10.6, 3.8, 0.6, 0xeef8ff, -ang + Math.PI * 0.5);
  }

  // 5) 主体育场西门额「柳州体育中心」招牌（面向体育路 -X，q1-q0 = -Z, (-Z)x(+Y) = -X！）
  pushBox(solid, geos, 1872.0, deckY + 14.5, CZ, 1.4, 5.2, 26.0, 0x0e449a);
  pushSignQuadWorld(
    signBuf,
    [1871.1, deckY + 12.1, CZ + 12.6],
    [1871.1, deckY + 12.1, CZ - 12.6],
    [1871.1, deckY + 16.9, CZ - 12.6],
    [1871.1, deckY + 16.9, CZ + 12.6],
    0.0, 1.0, 0.5, 1.0
  );
  // 东侧东环大道方向主招牌（面向 +X，q1-q0 = +Z? 校验: (+Z)x(+Y) = -X, (-Z)x(+Y) = +X!）
  // Wait: check (+Z) x (+Y) = (0,0,1) x (0,1,0) = (-1,0,0) = -X!
  // So for -X normal (facing West toward Tiyu Rd): q0->q1 is +Z (left=North -Z? Wait: standing West looking East (+X), LEFT is North (-Z), RIGHT is South (+Z)! So q0=(z=-12.6), q1=(z=+12.6) => q1-q0 = +Z => (+Z)x(+Y) = -X!!
  // AHA!! Let's fix the sign order right here!
  // West face (normal -X): standing West looking East (+X), left is -Z, right is +Z => q0 at CZ - 12.6, q1 at CZ + 12.6 => (q1-q0)=+Z => (+Z)x(+Y) = -X!
  // East face (normal +X): standing East looking West (-X), left is +Z, right is -Z => q0 at CZ + 12.6, q1 at CZ - 12.6 => (q1-q0)=-Z => (-Z)x(+Y) = +X!
  signBuf.pos.length -= 18;
  signBuf.uv.length -= 12;
  pushSignQuadWorld(
    signBuf,
    [1871.1, deckY + 12.1, CZ - 12.6],
    [1871.1, deckY + 12.1, CZ + 12.6],
    [1871.1, deckY + 16.9, CZ + 12.6],
    [1871.1, deckY + 16.9, CZ - 12.6],
    0.0, 1.0, 0.5, 1.0
  );
  pushBox(solid, geos, 2072.0, deckY + 14.5, CZ, 1.4, 5.2, 26.0, 0x0e449a);
  pushSignQuadWorld(
    signBuf,
    [2072.9, deckY + 12.1, CZ + 12.6],
    [2072.9, deckY + 12.1, CZ - 12.6],
    [2072.9, deckY + 16.9, CZ - 12.6],
    [2072.9, deckY + 16.9, CZ + 12.6],
    0.0, 1.0, 0.5, 1.0
  );

  // 外缘防撞柱
  for (let z = CZ - 34; z <= CZ + 34; z += 6.8) {
    if (Math.abs(z - CZ) < 8) continue;
    pushBox(thinBarriers, geos, 1848.0, baseY + 0.55, z, 0.36, 1.1, 0.36, 0x45505e);
  }
}

// ---------------------------------------------------------------------------
// 3. 三大配套旗舰场馆（银灰折纸体育馆 b#9386 / 天蓝游泳馆 b#9300 / 李宁馆 b#9772）+ 训练馆与球场
// ---------------------------------------------------------------------------

function buildCompanionArenasAndPark(baseY, geos, buckets, signBuf, ownedGeos, treeSpots) {
  const { solid, glass, roof, walkable, foliage } = buckets;
  const trackRoof = (e) => { ownedGeos.push(e.geo); roof.push(e); };

  const COL_WHITE = 0xf2f5f8;
  const COL_SILVER_A = 0x9aa4b0;
  const COL_SILVER_B = 0x7c8795;
  const COL_SKY_A = 0x2c8ee0;
  const COL_SKY_B = 0x40a4f0;
  const COL_LINING_RED = 0xcc2028;
  const COL_GLASS = 0x254c6e;
  const COL_PLAZA = 0xd6dce2;
  const COL_COURT_BLUE = 0x2a76b8;
  const COL_COURT_GREEN = 0x3b8c5a;

  const plazaY = baseY + 0.35;

  // 全园连通可步行花岗岩广场底坪（严格落在排除区内，零越界！）
  pushBox(walkable, geos, 1966.0, (baseY + plazaY) * 0.5, -3502.0, 344.0, plazaY - baseY + 0.1, 646.0, COL_PLAZA);

  // --- A. 西北银灰折纸室内体育馆（b#9386: cx=1851.3, cz=-3725.1, 94×144m）---
  const ax = 1851.3, az = -3725.1, aw = 88.0, ad = 138.0, aWallH = 14.0;
  pushBox(solid, geos, ax, baseY + aWallH * 0.5, az, aw - 6.0, aWallH, ad - 6.0, 0x4b5563);
  pushBox(glass, geos, ax, baseY + aWallH * 0.52, az, aw - 3.6, aWallH * 0.72, ad - 3.6, COL_GLASS);
  for (let dz = -60; dz <= 60; dz += 12) {
    pushBox(solid, geos, ax - aw * 0.5 + 1.0, baseY + aWallH * 0.55, az + dz, 1.8, aWallH + 1.0, 1.8, COL_WHITE);
    pushBox(solid, geos, ax + aw * 0.5 - 1.0, baseY + aWallH * 0.55, az + dz, 1.8, aWallH + 1.0, 1.8, COL_WHITE);
  }
  // 多面折纸银灰大屋盖（错峰防 Z-fighting + 清晰白色折脊梁）
  const ridgeZ = [az - ad * 0.52, az - ad * 0.18, az + ad * 0.18, az + ad * 0.52];
  const ridgeH = [baseY + 19.0, baseY + 24.4, baseY + 24.4, baseY + 19.0];
  for (let i = 0; i < 3; i++) {
    const z0 = ridgeZ[i], z1 = ridgeZ[i + 1];
    const y0 = ridgeH[i], y1 = ridgeH[i + 1];
    // 西半折面（止于 ax - 0.6 避开中脊重面）
    trackRoof(buildQuadSlabWorld([ax - aw * 0.54, baseY + 14.8, z0], [ax - aw * 0.54, baseY + 14.8, z1], [ax - 0.6, y1, z1], [ax - 0.6, y0, z0], 1.15, i % 2 === 0 ? COL_SILVER_A : COL_SILVER_B));
    // 东半折面（起于 ax + 0.6 避开中脊重面）
    trackRoof(buildQuadSlabWorld([ax + 0.6, y0, z0], [ax + 0.6, y1, z1], [ax + aw * 0.54, baseY + 14.8, z1], [ax + aw * 0.54, baseY + 14.8, z0], 1.15, i % 2 === 0 ? COL_SILVER_B : COL_SILVER_A));
  }
  // 白色通长折脊采光带
  pushBox(roof, geos, ax, baseY + 24.8, az, 2.8, 1.5, ad * 0.40, COL_WHITE);

  // --- B. 东北天蓝波浪顶游泳馆（b#9300: cx=2058, cz=-3750, 126×94m）---
  const nx = 2056.0, nz = -3750.0, nw = 122.0, nd = 92.0, nWallH = 11.5;
  pushBox(solid, geos, nx, baseY + nWallH * 0.5, nz, nw - 5.0, nWallH, nd - 5.0, COL_WHITE);
  pushBox(glass, geos, nx, baseY + nWallH * 0.52, nz, nw - 2.6, nWallH * 0.68, nd - 2.6, 0x2674a6);
  for (let dx = -54; dx <= 54; dx += 12) {
    pushBox(solid, geos, nx + dx, baseY + nWallH * 0.55, nz - nd * 0.5 + 1.0, 1.6, nWallH + 0.8, 1.6, COL_WHITE);
    pushBox(solid, geos, nx + dx, baseY + nWallH * 0.55, nz + nd * 0.5 - 1.0, 1.6, nWallH + 0.8, 1.6, COL_WHITE);
  }
  // 五连波天蓝弧顶（实心多段曲板，极具现代游泳馆辨识度！）
  const waves = 5;
  const segW = (nw + 6.0) / waves;
  for (let w = 0; w < waves; w++) {
    const xL = nx - (nw + 6.0) * 0.5 + w * segW;
    const xM = xL + segW * 0.5;
    const xR = xL + segW;
    const yEdge = baseY + 13.0;
    const yCrest = baseY + 18.6;
    trackRoof(buildQuadSlabWorld([xL, yEdge, nz - nd * 0.52], [xL, yEdge, nz + nd * 0.52], [xM, yCrest, nz + nd * 0.52], [xM, yCrest, nz - nd * 0.52], 1.0, COL_SKY_A));
    trackRoof(buildQuadSlabWorld([xM, yCrest, nz - nd * 0.52], [xM, yCrest, nz + nd * 0.52], [xR, yEdge, nz + nd * 0.52], [xR, yEdge, nz - nd * 0.52], 1.0, COL_SKY_B));
    pushBox(roof, geos, xM, yCrest + 0.3, nz, 1.1, 0.8, nd + 4.0, COL_WHITE);
  }
  // 游泳馆北侧看板（面向高新三路 -Z，站北看南左为 +X 右为 -X => (+X -> -X) x (+Y) = -Z!）
  // Verify: (-1,0,0) x (0,1,0) = (0,0,-1) = -Z!
  pushSignQuadWorld(
    signBuf,
    [nx + 10.5, baseY + 8.0, nz - nd * 0.5 - 0.3],
    [nx - 10.5, baseY + 8.0, nz - nd * 0.5 - 0.3],
    [nx - 10.5, baseY + 12.2, nz - nd * 0.5 - 0.3],
    [nx + 10.5, baseY + 12.2, nz - nd * 0.5 - 0.3],
    0.5, 1.0, 0.0, 0.5
  );

  // --- C. 东南纯白展翼「李宁体育馆」（b#9772: cx=2130, cz=-3248, 108×86m）---
  const lx = 2128.0, lz = -3248.0, lw = 104.0, ld = 84.0, lWallH = 13.5;
  pushBox(solid, geos, lx, baseY + lWallH * 0.5, lz, lw - 6.0, lWallH, ld - 6.0, COL_WHITE);
  pushBox(glass, geos, lx, baseY + lWallH * 0.52, lz, lw - 3.0, lWallH * 0.65, ld - 3.0, COL_GLASS);
  // 李宁标志朱红横带
  pushBox(solid, geos, lx, baseY + lWallH - 0.8, lz, lw - 1.8, 1.4, ld - 1.8, COL_LINING_RED);
  // 双翼展翅纯白大屋顶 + 中央采光脊
  trackRoof(buildQuadSlabWorld([lx - lw * 0.55, baseY + 15.8, lz - ld * 0.54], [lx - lw * 0.55, baseY + 15.8, lz + ld * 0.54], [lx - 6.0, baseY + 21.5, lz + ld * 0.54], [lx - 6.0, baseY + 21.5, lz - ld * 0.54], 1.15, COL_WHITE));
  trackRoof(buildQuadSlabWorld([lx + 6.0, baseY + 21.5, lz - ld * 0.54], [lx + 6.0, baseY + 21.5, lz + ld * 0.54], [lx + lw * 0.55, baseY + 15.8, lz + ld * 0.54], [lx + lw * 0.55, baseY + 15.8, lz - ld * 0.54], 1.15, COL_WHITE));
  pushBox(glass, geos, lx, baseY + 21.2, lz, 12.2, 1.0, ld + 2.0, COL_GLASS);
  // 李宁体育馆南侧招牌（面向高新一路 +Z，站南看北左为 -X 右为 +X => (+X) x (+Y) = +Z!）
  // Verify: (1,0,0) x (0,1,0) = (0,0,1) = +Z!
  pushSignQuadWorld(
    signBuf,
    [lx - 11.0, baseY + 8.5, lz + ld * 0.5 + 0.3],
    [lx + 11.0, baseY + 8.5, lz + ld * 0.5 + 0.3],
    [lx + 11.0, baseY + 12.8, lz + ld * 0.5 + 0.3],
    [lx - 11.0, baseY + 12.8, lz + ld * 0.5 + 0.3],
    0.0, 0.5, 0.0, 0.5
  );

  // --- D. 西南综合训练馆群（b#9803 / b#9804 / b#9770）+ 3 片室外网球/篮球场 ---
  const halls = [
    { x: 1834.0, z: -3302.0, w: 58.0, d: 72.0, h: 15.5 },
    { x: 1862.0, z: -3210.0, w: 92.0, d: 34.0, h: 14.0 },
    { x: 1923.0, z: -3312.0, w: 40.0, d: 44.0, h: 13.5 },
  ];
  for (const h of halls) {
    pushBox(solid, geos, h.x, baseY + h.h * 0.5, h.z, h.w, h.h, h.d, COL_WHITE);
    pushBox(glass, geos, h.x, baseY + h.h * 0.52, h.z, h.w + 0.4, h.h * 0.44, h.d - 6.0, COL_GLASS);
    // 现代银灰金属顶 + 居中采光带，突出主体育场钴蓝顶与游泳馆天蓝波浪顶主角地位
    pushBox(roof, geos, h.x, baseY + h.h + 0.55, h.z, h.w + 1.2, 1.1, h.d + 1.2, 0x627386);
    pushBox(roof, geos, h.x, baseY + h.h + 1.20, h.z, h.w * 0.42, 0.65, h.d * 0.68, 0xcad3dc);
  }
  // 园区大型绿地景观坪（丰富体育中心东/西/北广场绿化层次，严避建筑与球场）
  const lawns = [
    [1818, -3565, 36, 95],
    [1818, -3422, 36, 95],
    [1942, -3720, 48, 128],
    [2118, -3575, 42, 92],
    [2118, -3415, 42, 92],
  ];
  for (const [lx0, lz0, lw0, ld0] of lawns) {
    pushBox(walkable, geos, lx0, plazaY + 0.06, lz0, lw0, 0.12, ld0, 0x529c56);
  }
  // 3 片室外运动球场（位于南中广场 X ∈ [1958..2058], Z ∈ [-3295..-3210]，内外区严格错高 5cm 零共面）
  for (let c = 0; c < 3; c++) {
    const cx = 1974.0 + c * 32.0;
    const cz = -3252.0;
    pushBox(walkable, geos, cx, plazaY + 0.06, cz, 26.0, 0.10, 44.0, COL_COURT_GREEN);
    pushBox(walkable, geos, cx, plazaY + 0.125, cz, 19.0, 0.07, 36.0, COL_COURT_BLUE);
  }

  // 园区绿带树池与精选樟榕乔木（严避场馆、球场与四围主路）
  const sportsTrees = [
    [1812, -3595, 1.18], [1812, -3560, 1.15], [1812, -3425, 1.16], [1812, -3390, 1.18],
    [1942, -3650, 1.12], [1942, -3790, 1.16], [1995, -3640, 1.14],
    [2115, -3610, 1.16], [2115, -3550, 1.14], [2115, -3430, 1.16], [2115, -3370, 1.12],
    [1940, -3192, 1.18], [1985, -3192, 1.15], [2030, -3192, 1.16],
  ];
  for (const [tx, tz, sc] of sportsTrees) {
    pushBox(solid, geos, tx, plazaY + 0.25, tz, 3.2, 0.50, 3.2, 0xb8c0ca);
    pushBox(foliage, geos, tx, plazaY + 0.52, tz, 2.7, 0.16, 2.7, 0x3b803f);
    treeSpots.push({ x: tx, y: plazaY + 0.45, z: tz, scale: sc });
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

export function createLiuzhouSportsCenter(mapCtx, materials = null) {
  const root = new THREE.Group();
  root.name = 'LiuzhouSportsCenterLandmark';

  const geos = getSharedGeos();
  const mats = getSportsMaterials();
  const baseY = sampleGroundY(mapCtx, 1972, -3494, -2.2);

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

  buildMainStadium(baseY, geos, buckets, signBuf, ownedGeos);
  buildCompanionArenasAndPark(baseY, geos, buckets, signBuf, ownedGeos, treeSpots);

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

  addMerged(buckets.solid, mats.solidMat, 'SportsCenter_MainSolid', { castShadow: true, obstacle: true, walkable: false });
  addMerged(buckets.glass, mats.glassMat, 'SportsCenter_CurtainGlass', { castShadow: false, obstacle: true, walkable: false });
  addMerged(buckets.roof, mats.roofMat, 'SportsCenter_SculptedRoofs', { castShadow: true, obstacle: false, walkable: false });
  addMerged(buckets.thinBarriers, mats.solidMat, 'SportsCenter_ThinBarriers', { castShadow: false, obstacle: true, isThinBarrier: true, walkable: false });
  addMerged(buckets.walkable, mats.walkableMat, 'SportsCenter_WalkablePlazas', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.foliage, mats.foliageMat, 'SportsCenter_Foliage', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive, mats.emissiveMat, 'SportsCenter_Floodlights', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  for (const g of ownedGeos) g.dispose();

  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'SportsCenter_SignageAtlas';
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
      'SportsCenter_Trees',
      0
    );
    canopies.castShadow = true;
    root.add(trunks);
    root.add(canopies);
  }

  const syncTod = (tod) => {
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';
    mats.emissiveMat.emissiveIntensity = isNight ? 1.85 : isSunset ? 0.72 : 0.28;
    mats.signMat.emissiveIntensity = isNight ? 0.88 : isSunset ? 0.42 : 0.14;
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
    name: '柳州体育中心',
    englishName: 'Liuzhou Sports Center',
    center: { x: 1972, z: -3494 },
  };
  root.userData.stats = measureAsset(root);
  return root;
}
