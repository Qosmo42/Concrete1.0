import { addSeat } from '../../RestSpots.js';
import { createBauhiniaBalloon } from './BauhiniaBalloon.js';
import { createNorthBeacon } from './NorthBeacon.js';
import { buildOverWaterSunsetSwing } from './RiverSwing.js';
import { createLoungers, buildRiversideLounge } from './ShoreLounges.js';
import { createBeacon, createLightRail, createLightRig, createSpot } from './SignalFixtures.js';
import * as THREE from 'three';
import { BOWL, EAST_BAYS, bowlHeight } from './ClubPlan.js';
import { band, sleeve, strip } from './TerraceKit.js';
import {
  ISLAND_FRAME,
  LUOBOZHOU_PALETTE,
  createLuobozhouBarMaterials,
  createChampagneTower,
  createStoneFireBowl,
  createBauhiniaVineGarland,
  createSignBoardMesh,
  createCocktailGlass,
  createChampagneBucket,
  boxPart,
  cylPart,
  torusPart,
  octaPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';
import { safeDisposeInstance } from '../../../player/ProceduralAssetUtils.js';

/**
 * 萝卜洲紫荆舞台、两岸休闲区与北岬灯塔。
 * 东岸五组卡座由 ShoreLounges 构建，秋千和坡道由 RiverSwing 构建。
 * 舞台前后区各自装配。沿江后台和两端台阶在 StageQuay 中，灯带与玻璃栏杆共用环廊材质。
 */

const SAND_Y = ISLAND_FRAME.RESORT_SAND_Y; // +0.22
const WATER_Y = ISLAND_FRAME.WATER_LOCAL_Y; // -2.80
const DJ_DECK_Y = ISLAND_FRAME.ZONES.westDjStage.deckY; // +0.82
const STAGE_LANDING_Y = 0.34;
const DANCE_PLAZA_Y = BOWL.floor;
const NORTH = ISLAND_FRAME.ZONES.northLighthouse;
const CLIFF_DECK_Y = NORTH.deckY;

function seededRand(seed) {
  let s = (Math.floor(seed * 9301) + 49297) % 233280;
  if (s < 0) s += 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// ---------------------------------------------------------------------------
// 定制明亮巴厘岛白漂流木手绘杯垫记忆墙贴图（0 系统 Emoji！）
// ---------------------------------------------------------------------------
function createMemoryWallCoasterTexture() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Indigo fluted backing with individually lit coasters.
  const bgGrad = ctx.createLinearGradient(0, 0, 0, 512);
  bgGrad.addColorStop(0, '#0c112b');
  bgGrad.addColorStop(0.5, '#211640');
  bgGrad.addColorStop(1, '#050b20');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 8; i++) {
    const py = i * 64;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(57,92,175,0.09)' : 'rgba(32,42,97,0.08)';
    ctx.fillRect(0, py, 1024, 64);
    ctx.fillStyle = 'rgba(65,158,180,0.15)';
    ctx.fillRect(0, py, 1024, 2);
  }

  // Backlit header.
  ctx.fillStyle = '#132040';
  ctx.fillRect(200, 22, 624, 72);
  ctx.strokeStyle = '#9c6fff';
  ctx.lineWidth = 4;
  ctx.strokeRect(206, 28, 612, 60);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d5fcff';
  ctx.font = '900 32px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('萝卜洲   /   柳江之夜杯垫墙', 512, 58);

  const coasters = [
    { x: 112, y: 186, r: 62, bg: '#ffffff', ring: '#ff8b66', title: '柳江晚风', sub: 'SUNSET 18:10', rot: -0.10 },
    { x: 266, y: 196, r: 60, bg: '#eefcfb', ring: '#38d2cf', title: '紫荆微醺', sub: 'GIN FIZZ', rot: 0.08 },
    { x: 422, y: 184, r: 64, bg: '#fff5f8', ring: '#f27b9b', title: '鸡蛋花开', sub: 'FRANGIPANI', rot: -0.06 },
    { x: 582, y: 194, r: 60, bg: '#fffbf0', ring: '#e4bc6a', title: '柳江双拱', sub: 'WENHUI', rot: 0.11 },
    { x: 738, y: 186, r: 62, bg: '#f2fbff', ring: '#38d2cf', title: '悬崖灯塔', sub: '22M CITADEL', rot: -0.09 },
    { x: 896, y: 196, r: 60, bg: '#ffffff', ring: '#ff8b66', title: '无边泳池', sub: 'POOL CLUB', rot: 0.07 },
    { x: 148, y: 368, r: 62, bg: '#fff8ef', ring: '#ff8b66', title: '篝火之夜', sub: 'BONFIRE', rot: 0.09 },
    { x: 312, y: 360, r: 64, bg: '#ffffff', ring: '#38d2cf', title: '水上别墅', sub: 'RIVER VILLA', rot: -0.08 },
    { x: 478, y: 372, r: 60, bg: '#fff4f7', ring: '#f27b9b', title: '水晶舞台', sub: 'ZIJING LIVE', rot: 0.06 },
    { x: 644, y: 362, r: 62, bg: '#fffbf0', ring: '#e4bc6a', title: '半杯落日', sub: 'MOJITO', rot: -0.11 },
    { x: 816, y: 368, r: 64, bg: '#edfbfa', ring: '#38d2cf', title: '重逢萝卜洲', sub: 'LIUZHOU', rot: 0.08 },
  ];

  for (let i = 0; i < coasters.length; i++) {
    const c = coasters[i];
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(.76,1.07);
    ctx.rotate(c.rot);
    ctx.fillStyle = 'rgba(110,92,68,0.22)';
    ctx.beginPath();
    ctx.arc(4, 6, c.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = c.ring;
    ctx.shadowBlur=11;
    ctx.fillStyle = '#131b39';
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.ring;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, c.r - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = c.ring;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -18, 12, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#e4bc6a';
    ctx.beginPath();
    ctx.arc(0, -c.r + 12, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur=0;
    ctx.fillStyle = c.bg;
    ctx.font = '900 20px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(c.title, 0, 4);
    ctx.fillStyle = c.ring;
    ctx.font = '700 12px "Georgia", sans-serif';
    ctx.fillText(c.sub, 0, 26);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 东岸五座临江卡座见 ShoreLounges.js。
function buildBeachChampagneCart(x, z, yaw, mats, obstacleBoxes) {
  const group = new THREE.Group();
  group.name = 'EastBeachChampagneCart';
  group.position.set(x, SAND_Y + 0.04, z);
  group.rotation.y = yaw;

  const white = LUOBOZHOU_PALETTE.whiteMarble || 0xfaf8f5;
  const cartParts = [
    boxPart(1.85, 0.86, 0.92, 0, 0.62, 0, white),
    boxPart(1.98, 0.09, 1.04, 0, 1.08, 0, LUOBOZHOU_PALETTE.teakLight || 0xeddab8),
    torusPart(0.32, 0.04, 6, 14, -0.78, 0.34, 0.50, LUOBOZHOU_PALETTE.brass),
    torusPart(0.32, 0.04, 6, 14, -0.78, 0.34, -0.50, LUOBOZHOU_PALETTE.brass),
    cylPart(0.03, 0.03, 1.35, 6, -0.82, 1.72, 0.42, LUOBOZHOU_PALETTE.brass),
    cylPart(0.03, 0.03, 1.35, 6, -0.82, 1.72, -0.42, LUOBOZHOU_PALETTE.brass),
    cylPart(0.03, 0.03, 1.35, 6, 0.82, 1.72, 0.42, LUOBOZHOU_PALETTE.brass),
    cylPart(0.03, 0.03, 1.35, 6, 0.82, 1.72, -0.42, LUOBOZHOU_PALETTE.brass),
    // 巴厘白与蒂芙尼青条纹精致顶篷
    boxPart(2.25, 0.14, 1.28, 0, 2.42, 0, LUOBOZHOU_PALETTE.linen),
    boxPart(2.26, 0.15, 0.36, 0, 2.43, 0, LUOBOZHOU_PALETTE.turquoise),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(cartParts, 'BaliChampagneCart'), mats.toonVertexSolid);
  mesh.castShadow = true;
  mesh.userData.obstacle = true;
  mesh.userData.isThinBarrier = true;
  group.add(mesh);

  const tower = createChampagneTower({ tiers: 4, scale: 0.78, mats });
  tower.position.set(0.05, 1.13, 0);
  const bucket = createChampagneBucket({ mats });
  bucket.position.set(-0.62, 1.13, 0.08);
  const lantern = createBeacon({ height: 0.26, mats });
  lantern.position.set(0.68, 1.13, -0.05);
  group.add(tower, bucket, lantern);

  obstacleBoxes.push({ id: 'lbz_east_champagne_cart', lx: x, lz: z, halfW: 1.05, halfL: 0.62, yaw, yMin: SAND_Y, yMax: SAND_Y + 2.4, tag: 'bar_cart' });
  return group;
}

// 精确圆形可行走面注册（原生匹配 index.js sampleSurface 的 radius 圆形精确判定，零方形拐角悬空！）
function pushCircularWalkable(walkableRects, idPrefix, lx, lz, radius, y, surfaceType = 'stone_plaza') {
  walkableRects.push({
    id: idPrefix,
    lx,
    lz,
    radius,
    halfW: radius,
    halfL: radius,
    yaw: 0,
    y,
    surfaceType,
    clampEdges: false,
  });
}

// ---------------------------------------------------------------------------
// 2. 南/北双「抬升式纯白巴厘洞石圆形篝火卡座剧场」
//    地台顶面 ly = +0.38m（高出沙地 +0.16m、高出广场 +0.12m、高出基底地形 +0.38m，彻底杜绝白地切坑！）
//    每段木座与靠背 100% 满幅实体 OBB（杜绝脚陷木凳！）、串灯杆全部移至石壁外侧 r+0.55m（杜绝灯杆穿凳！）
// ---------------------------------------------------------------------------
function buildSunkenBonfireLounge(idPrefix, cx, cz, radius, mats, walkableRects, obstacleBoxes) {
  const group = new THREE.Group();
  group.name = `SunkenBonfireLounge_${idPrefix}`;
  group.position.set(cx, 0, cz);

  const white = 0x3d5678;
  const ivory = 0x22314a;
  const upholstery = 0x596c9a;

  const terraceY = SAND_Y + 0.16; // +0.38m（完全高于基底地形 0.00、白沙 +0.22 与洞石广场 +0.26！）
  const floorR = radius * 0.58;

  // 1) 抬升式纯白大理石圆形整板地台（外圈扩展至 radius + 0.25，边缘柔和倒角台沿，彻底覆盖下方一切沙地/广场接缝！）
  const baseDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.18, radius + 0.36, 0.22, 28),
    mats.club.hearth
  );
  baseDisc.position.y = terraceY - 0.11;
  baseDisc.receiveShadow = true;
  baseDisc.userData.walkable = true;
  baseDisc.userData.obstacle = false; // collision-allow-passthrough: elevated walkable Bali limestone bonfire terrace
  group.add(baseDisc);

  // The inset is etched into the upper face, at the exact walkable height.
  pushCircularWalkable(walkableRects,`lbz_bonfire_${idPrefix}_hearth`,cx,cz,radius+.15,terraceY,'stone_plaza');

  const tierParts = [];
  const glowStripParts = [];
  const segCount = 24;
  for (let i = 0; i < segCount; i++) {
    const a0 = (i / segCount) * Math.PI * 2;
    const a1 = ((i + 1) / segCount) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const ca = Math.cos(am);
    const sa = Math.sin(am);
    // 保留西侧观江敞口与东侧迎宾宽入口（完整无挡道！）
    if (ca < -0.56) continue;
    if (ca > 0.86 && Math.abs(sa) < 0.42) continue;

    const addRingBlock = (rIn, rOut, yBot, yTop, colHex) => {
      // Closed sectors meet radially, so adjacent seats never double-draw.
      tierParts.push(band(0,0,rIn,rOut,yTop,yTop-yBot,colHex,a0+.0014,a1-.0014,2));
    };

    const r1In = floorR;
    const r1Out = floorR + 1.48;
    const r2In = r1Out + 0.08;
    const r2Out = radius;
    const seatTopY = terraceY + 0.42; // 0.80m
    const backTopY = terraceY + 0.78;
    const sittingR = r1In + (i % 2 === 0 ? 0.49 : 0.23);
    addSeat(group, ca * sittingR, seatTopY + (i % 2 === 0 ? 0.11 : 0), sa * sittingR, -Math.PI / 2 - am, '篝火看台', {
      front: true,
    }); // 1.16m
    // 纯白巴厘洞石座阶 + 浅蜜金白橡木盖板（稳落于 terraceY = +0.38m 之上！）
    addRingBlock(r1In, r1Out, terraceY - 0.02, seatTopY - 0.12, white);
    addRingBlock(r1In - 0.05, r1Out + 0.04, seatTopY - 0.12, seatTopY, upholstery);
    glowStripParts.push(
      boxPart(0.06, 0.05, (a1 - a0) * (r1In - 0.06) * 0.92, ca * (r1In - 0.06), seatTopY - 0.14, sa * (r1In - 0.06), sa>0 ? 0x42e8ff : 0xff438a, [0, -am, 0])
    );
    addRingBlock(r2In, r2Out, terraceY - 0.02, backTopY - 0.10, ivory);
    addRingBlock(r2In - 0.05, r2Out + 0.06, backTopY - 0.10, backTopY, white);

    if (i % 2 === 0) {
      const cCol = i % 4 === 0 ? LUOBOZHOU_PALETTE.turquoise : LUOBOZHOU_PALETTE.coral;
      const seatR = (r1In + r1Out) * 0.5;
      tierParts.push(
        boxPart(0.76, 0.11, 1.15, ca * seatR, seatTopY + 0.055, sa * seatR, 0x8197cb, [0, -am, 0]),
        boxPart(0.22, 0.30, 0.44, ca * (seatR + 0.46), seatTopY + 0.18, sa * (seatR + 0.46), cCol, [0, -am, 0])
      );
    }

    // 每一段圆弧木座 + 石靠背 100% 满幅注册旋转 OBB（径向覆盖 r1In..r2Out 全宽度，彻底杜绝人腿穿进木凳与靠垫！）
    const rMidFull = (r1In + r2Out) * 0.5;
    const radHalfW = (r2Out - r1In) * 0.5 + 0.06;
    const arcHalfL = (a1 - a0) * rMidFull * 0.54;
    obstacleBoxes.push({
      id: `lbz_bonfire_${idPrefix}_arc_${i}`,
      lx: cx + ca * rMidFull,
      lz: cz + sa * rMidFull,
      halfW: radHalfW,
      halfL: arcHalfL,
      yaw: -am,
      yMin: terraceY - 0.05,
      yMax: backTopY + 0.35,
      tag: 'bonfire_seating',
    });
  }

  // 5 只高定圆软墩稳落于 terraceY = +0.38m 顶面之上（底部严格 = terraceY，0 切入白地！）并全部注册独立实体 OBB
  const poufCols = [0x8197cb, LUOBOZHOU_PALETTE.turquoise, LUOBOZHOU_PALETTE.coral, 0x8197cb, LUOBOZHOU_PALETTE.bauhinia];
  for (let i = 0; i < 5; i++) {
    const a = -1.2 + i * 0.72;
    const px = Math.cos(a) * (floorR * 0.68);
    const pz = Math.sin(a) * (floorR * 0.68);
    addSeat(group, px, terraceY + 0.27, pz, -Math.PI / 2 - a, '软墩', { range: 1.15 });
    tierParts.push(
      cylPart(0.46, 0.48, 0.26, 12, px, terraceY + 0.14, pz, poufCols[i]),
      cylPart(0.49, 0.50, 0.04, 12, px, terraceY + 0.02, pz, white)
    );
    obstacleBoxes.push({
      id: `lbz_bonfire_${idPrefix}_pouf_${i}`,
      lx: cx + px,
      lz: cz + pz,
      halfW: 0.48,
      halfL: 0.48,
      yaw: 0,
      yMin: terraceY,
      yMax: terraceY + 0.95,
      tag: 'bonfire_pouf',
    });
  }

  const tierMesh = new THREE.Mesh(mergePartsWithColors(tierParts, `BaliBonfireTiers_${idPrefix}`), mats.club.metal);
  tierMesh.castShadow = true;
  tierMesh.receiveShadow = true;
  tierMesh.userData.obstacle = true;
  tierMesh.userData.isThinBarrier = true;
  group.add(tierMesh);

  if (glowStripParts.length > 0) {
    const stripMesh = new THREE.Mesh(mergePartsWithColors(glowStripParts, `BonfireGlow_${idPrefix}`), mats.glowVertexBasic);
    stripMesh.userData.obstacle = false; // collision-allow-passthrough: under-bench warm glow strip
    stripMesh.userData.skipAnimeOutline = true;
    group.add(stripMesh);
  }

  // 外圈 6 根纯白纤细高灯柱统一外移至石壁外侧 r = radius + 0.52m（独立白石底座接地，100% 零穿木凳与靠背！）
  const postAngles = [-1.95, -1.05, -0.35, 0.35, 1.05, 1.95];
  const postTops = [];
  const postParts = [];
  const poleR = radius + 0.52;
  for (let pi = 0; pi < postAngles.length; pi++) {
    const a = postAngles[pi];
    const px = Math.cos(a) * poleR;
    const pz = Math.sin(a) * poleR;
    postParts.push(
      cylPart(0.24, 0.28, 0.28, 8, px, SAND_Y + 0.14, pz, white),
      cylPart(0.08, 0.10, 4.30, 8, px, SAND_Y + 0.28 + 2.15, pz, white),
      octaPart(0.11, px, SAND_Y + 4.65, pz, 0x7686b1)
    );
    postTops.push([px, SAND_Y + 4.52, pz]);
    obstacleBoxes.push({
      id: `lbz_bonfire_${idPrefix}_pole_${pi}`,
      lx: cx + px,
      lz: cz + pz,
      halfW: 0.24,
      halfL: 0.24,
      yaw: 0,
      yMin: SAND_Y,
      yMax: SAND_Y + 4.6,
      tag: 'bonfire_pole',
    });
  }
  const postsMesh = new THREE.Mesh(mergePartsWithColors(postParts, `BonfirePoles_${idPrefix}`), mats.club.metal);
  postsMesh.userData.obstacle = true;
  postsMesh.userData.isThinBarrier = true;
  group.add(postsMesh);

  for (let i = 0; i < postTops.length - 1; i++) {
    group.add(createLightRail(postTops[i], postTops[i + 1], { bays: 8, mats }));
  }
  group.add(createLightRail(postTops[0], postTops[3], { bays: 10, mats }));
  group.add(createLightRail(postTops[2], postTops[5], { bays: 10, mats }));

  // 中央纯白雕刻巴厘石围砌篝火坑（底部稳落于 terraceY = +0.38m，零下沉穿底！）
  const pitParts = [
    band(0,0,1.092,1.56,terraceY+.46,.46,white,0,2*Math.PI,24),
    torusPart(1.48, 0.08, 6, 18, 0, terraceY + 0.46, 0, 0x7686b1, [Math.PI * 0.5, 0, 0]),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    pitParts.push(cylPart(0.08, 0.11, 1.48, 7, Math.cos(a) * 0.36, terraceY + 0.34, Math.sin(a) * 0.36, 0x5c3e26, [0.42, a, 0.56]));
  }
  const pitMesh = new THREE.Mesh(mergePartsWithColors(pitParts, `BaliWhiteFirepit_${idPrefix}`), mats.club.metal);
  pitMesh.castShadow = true;
  pitMesh.userData.obstacle = true;
  pitMesh.userData.isThinBarrier = true;
  group.add(pitMesh);

  obstacleBoxes.push({ id: `lbz_bonfire_${idPrefix}_pit`, lx: cx, lz: cz, halfW: 1.58, halfL: 1.58, yaw: 0, yMin: terraceY, yMax: terraceY + 1.15, tag: 'firepit' });

  const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.24, 0.14, 12), mats.coralNeon);
  emberBed.position.y = terraceY + 0.16;
  emberBed.userData.obstacle = false; // collision-allow-passthrough: firepit glowing ember bed
  emberBed.userData.skipAnimeOutline = true;
  group.add(emberBed);

  const flameGeo = new THREE.LatheGeometry(
    [[0.01, 0], [0.25, 0.16], [0.29, 0.40], [0.19, 0.72], [0.08, 1.00], [0.01, 1.22]].map(([rx, ry]) => new THREE.Vector2(rx, ry)),
    8
  );
  const fMatOut = new THREE.MeshBasicMaterial({ color: 0xff6229, transparent: true, opacity: 0.56, depthWrite:false });
  const fMatMid = new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.71, depthWrite:false });
  const fMatCore = new THREE.MeshBasicMaterial({ color: 0xfff0b3, transparent: true, opacity: 0.94, depthWrite:false });
  for (const m of [fMatOut, fMatMid, fMatCore]) m.userData.skipAnimeOutline = true;

  const flames = [];
  const fireGroup = new THREE.Group();
  fireGroup.position.y = terraceY + 0.22;
  const fSpecs = [
    { x: 0.0, z: 0.0, sx: 1.65, sy: 1.85, mat: fMatOut, phase: 0.0 },
    { x: 0.30, z: 0.18, sx: 1.08, sy: 1.32, mat: fMatOut, phase: 1.3 },
    { x: -0.28, z: 0.22, sx: 1.02, sy: 1.24, mat: fMatOut, phase: 2.6 },
    { x: 0.05, z: -0.30, sx: 1.06, sy: 1.36, mat: fMatOut, phase: 3.9 },
    { x: 0.02, z: 0.02, sx: 1.10, sy: 1.46, mat: fMatMid, phase: 0.7 },
    { x: -0.15, z: -0.12, sx: 0.82, sy: 1.08, mat: fMatMid, phase: 2.1 },
    { x: 0.0, z: 0.0, sx: 0.66, sy: 1.02, mat: fMatCore, phase: 4.5 },
  ];
  for (const fc of fSpecs) {
    const fm = new THREE.Mesh(flameGeo, fc.mat);
    fm.position.set(fc.x,0,fc.z);
    fm.renderOrder=fc.mat===fMatCore?3:fc.mat===fMatMid?2:1;
    fm.scale.set(fc.sx, fc.sy, fc.sx);
    fm.userData.obstacle = false; // collision-allow-passthrough: animated bonfire flame
    fm.userData.skipAnimeOutline = true;
    fireGroup.add(fm);
    flames.push({ mesh: fm, baseSx: fc.sx, baseSy: fc.sy, phase: fc.phase });
  }
  const fh1 = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 4.8), mats.warmGlowHalo);
  fh1.position.y = 0.90;
  fh1.userData.obstacle = false; // collision-allow-passthrough: bonfire glow halo
  fh1.userData.skipAnimeOutline = true;
  fh1.userData.skipPlanarReflection = true;
  fireGroup.add(fh1);
  const fh2 = fh1.clone();
  fh2.rotation.y = Math.PI * 0.5;
  fireGroup.add(fh2);
  group.add(fireGroup);

  const sparkCount = 20;
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  sparkMat.userData.skipAnimeOutline = true;
  const sparkInst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.044, 0), sparkMat, sparkCount);
  sparkInst.position.y = terraceY + 0.42;
  sparkInst.frustumCulled = false;
  sparkInst.userData.obstacle = false; // collision-allow-passthrough: rising bonfire ember sparks
  sparkInst.userData.skipAnimeOutline = true;
  sparkInst.userData.skipPlanarReflection = true;
  group.add(sparkInst);

  const sparkSeeds = Array.from({ length: sparkCount }, (_, i) => ({
    angle: (i / sparkCount) * Math.PI * 2 + i * 0.7,
    radius: 0.28 + (i % 5) * 0.16,
    speed: 0.42 + (i % 4) * 0.14,
    offset: (i * 0.37) % 1.0,
  }));

  return { group, fireGroup, flames, sparkInst, sparkSeeds, extraMats: [fMatOut, fMatMid, fMatCore, sparkMat] };
}

// ---------------------------------------------------------------------------
// 3. 西岸 Savaya Bali 11m 浅蜜金竹浪巨蛋 × 标志性透明发光水晶玻璃立方 DJ 台 × 纯白洞石多环舞池广场！
// ---------------------------------------------------------------------------
function buildSavayaBambooDomeAndDancePlaza(mats, walkableRects, walkableRamps, obstacleBoxes, animatedFireBowls) {
  const group = new THREE.Group();
  group.name = 'Zone4B_Savaya11mBambooDomeAndDancePlaza';

  // The central stage keeps its nine bamboo ribs under a tinted alloy shell.
  const steel = 0x375179,
    graphite = 0x203356;
  const silver = 0x99b1d6,
    titanium = 0x6d84ae;
  const roof = 0x314477;

  const stageCx = -21.4;
  const stageCz = -36.0;
  const stageW = 17.2;
  const stageD = 22.0;
  const stageGroup = new THREE.Group();
  stageGroup.name = 'Savaya11mBambooShellDome';
  stageGroup.position.set(stageCx, 0, stageCz);

  // Satin-tiled stage deck with light from the arch and DJ booth.
  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(stageW, 0.24, stageD), mats.club.stage);
  stageDeck.position.y = DJ_DECK_Y - 0.12;
  stageDeck.receiveShadow = true;
  stageDeck.userData.walkable = true;
  stageDeck.userData.obstacle = false; // collision-allow-passthrough: walkable Savaya concert stage deck
  stageGroup.add(stageDeck);

  walkableRects.push({
    id: 'lbz_savaya_stage_deck',
    lx: stageCx,
    lz: stageCz,
    halfW: stageW * 0.5,
    halfL: stageD * 0.5,
    yaw: 0,
    y: DJ_DECK_Y,
    surfaceType: 'wood_deck',
    clampEdges: false,
  });

  const stageBaseParts = [
    boxPart(stageW - 0.16, 0.62, stageD - 0.16, 0, DJ_DECK_Y - 0.48, 0, steel),
    // 3 级石阶踏面严格贴齐斜坡平面 y(x)（±0.02m 零陷脚！）
    boxPart(0.7, 0.36, 10.4, stageW * 0.5 + 0.34, STAGE_LANDING_Y + 0.18, 0, steel),
    boxPart(0.7, 0.24, 10.4, stageW * 0.5 + 1.0, STAGE_LANDING_Y + 0.12, 0, graphite),
    boxPart(0.7, 0.12, 10.4, stageW * 0.5 + 1.66, STAGE_LANDING_Y + 0.06, 0, steel),
  ];
  const stageBaseMesh = new THREE.Mesh(
    mergePartsWithColors(stageBaseParts, 'SavayaWhiteStageSteps'),
    mats.toonVertexSolid
  );
  stageBaseMesh.receiveShadow = true;
  stageBaseMesh.userData.walkable = true;
  stageBaseMesh.userData.obstacle = false; // collision-allow-passthrough: walkable steel stone stage steps
  stageGroup.add(stageBaseMesh);

  walkableRamps.push({
    id: 'lbz_savaya_stage_steps',
    lx: stageCx + stageW * 0.5 + 1.0,
    lz: stageCz,
    halfW: 1.05,
    halfL: 5.2,
    yaw: 0,
    yStart: DJ_DECK_Y,
    yEnd: STAGE_LANDING_Y,
    surfaceType: 'wood_stairs',
    axis: 'x',
  });

  // The front rib carries a recessed line of continuous light.
  const domeRibParts = [];
  const domeGlowParts = [];
  const ribCount = 9;
  const halfArchZ = 9.8;
  for (let r = 0; r < ribCount; r++) {
    const rt = r / (ribCount - 1);
    const archX = THREE.MathUtils.lerp(-7.6, 6.2, rt);
    const archHeight = THREE.MathUtils.lerp(5.8, 10.4, Math.pow(rt, 0.72));
    const archSpanZ = THREE.MathUtils.lerp(7.2, halfArchZ, Math.sin(rt * Math.PI * 0.72 + 0.28));
    const segs = 28;
    const isFrontRib = r === ribCount - 1;
    const ribThick = isFrontRib ? 0.36 : 0.24;

    for (const sz of [-1, 1]) {
      domeRibParts.push(boxPart(0.92, 0.8, 0.92, archX, DJ_DECK_Y + 0.4, sz * archSpanZ, steel));
    }
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const z0 = -Math.cos(a0) * archSpanZ;
      const y0 = DJ_DECK_Y + 0.5 + Math.sin(a0) * archHeight;
      const z1 = -Math.cos(a1) * archSpanZ;
      const y1 = DJ_DECK_Y + 0.5 + Math.sin(a1) * archHeight;
      const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.08;
      const pitch = Math.atan2(y1 - y0, z1 - z0);
      domeRibParts.push(
        boxPart(
          ribThick,
          ribThick * 1.15,
          segLen,
          archX,
          (y0 + y1) * 0.5,
          (z0 + z1) * 0.5,
          isFrontRib ? silver : r % 2 === 0 ? titanium : silver,
          [-pitch, 0, 0]
        )
      );
      if (r % 2 === 0 || s < 3 || s >= segs - 3) {
        domeGlowParts.push(
          boxPart(
            0.056,
            isFrontRib ? 0.12 : 0.067,
            segLen - (isFrontRib ? 0.08 : 0.19),
            archX + ribThick * 0.5 + 0.007,
            (y0 + y1) * 0.5,
            (z0 + z1) * 0.5,
            isFrontRib ? (s < 14 ? 0x53ecff : 0xff5299) : [0xa08aff, 0x45bafc, 0xff4390, 0x55edff][r % 4],
            [-pitch, 0, 0]
          )
        );
      }
    }
  }

  // Split canopy with louvred edges facing the river.
  const purlinCount = 13;
  for (let p = 1; p < purlinCount - 1; p++) {
    const a = (p / (purlinCount - 1)) * Math.PI;
    const pPts = [];
    for (let r = 0; r < ribCount; r++) {
      const rt = r / (ribCount - 1);
      const ax = THREE.MathUtils.lerp(-7.6, 6.2, rt);
      const ah = THREE.MathUtils.lerp(5.8, 10.4, Math.pow(rt, 0.72));
      const az = THREE.MathUtils.lerp(7.2, halfArchZ, Math.sin(rt * Math.PI * 0.72 + 0.28));
      pPts.push([ax, DJ_DECK_Y + 0.5 + Math.sin(a) * ah, -Math.cos(a) * az]);
    }
    for (let r = 0; r < pPts.length - 1; r++) {
      const [x0, y0, z0] = pPts[r];
      const [x1, y1, z1] = pPts[r + 1];
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0) + 0.12;
      const yaw = Math.atan2(z1 - z0, x1 - x0);
      const tilt = Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0));
      const isCrown = p >= 3 && p <= purlinCount - 4;
      domeRibParts.push(
        boxPart(
          len,
          isCrown ? 0.18 : 0.11,
          isCrown ? 2.15 : 0.15,
          (x0 + x1) * 0.5,
          (y0 + y1) * 0.5 + (isCrown ? 0.16 : 0),
          (z0 + z1) * 0.5,
          isCrown ? (r % 2 === 0 ? roof : 0x29345d) : titanium,
          [0, -yaw, tilt]
        )
      );
    }
  }

  // The LED arch reads from the gallery too. Slit lights between the side
  // louvres mark the projection of the stage without closing the side doors.
  for (const side of [-1, 1]) {
    const accent = side > 0 ? 0xff438a : 0x4edfff;
    for (let r = 0; r < ribCount; r++) {
      const t = r / (ribCount - 1),
        x = -7.6 + 13.8 * t;
      const z = side * THREE.MathUtils.lerp(7.2, halfArchZ, Math.sin(t * Math.PI * 0.72 + 0.28));
      domeGlowParts.push(boxPart(0.94, 0.036, 0.94, x, DJ_DECK_Y + 0.57, z, accent));
      if (r % 2 === 0) {
        for (let s = 0; s < 6; s++) {
          const a = ((s + 0.5) * Math.PI) / 28;
          const height = THREE.MathUtils.lerp(5.8, 10.4, Math.pow(t, 0.72));
          const angle = Math.atan2(z * Math.sin(a), height * Math.cos(a));
          domeGlowParts.push(
            boxPart(
              0.06,
              height * 0.099,
              0.055,
              x,
              DJ_DECK_Y + 0.5 + height * Math.sin(a),
              z * Math.cos(a) + side * (r === 8 ? 0.215 : 0.147),
              accent,
              [-angle, 0, 0]
            )
          );
        }
      }
    }
    domeGlowParts.push(boxPart(16.96, 0.055, 0.04, 0, DJ_DECK_Y - 0.146, side * 11, accent));
    for (let k = 0; k < 3; k++) {
      domeGlowParts.push(
        boxPart(0.029, 0.026, 4.86, 9.302 + 0.66 * k, STAGE_LANDING_Y + 0.32 - 0.12 * k, side * 2.52, accent)
      );
    }
    domeGlowParts.push(boxPart(0.034, 0.046, 5.36, 8.607, DJ_DECK_Y - 0.122, side * 8.148, accent));
  }
  const domeMesh = new THREE.Mesh(mergePartsWithColors(domeRibParts, 'SavayaBambooShell'), mats.toonVertexSolid);
  domeMesh.castShadow = true;
  domeMesh.receiveShadow = true;
  domeMesh.userData.obstacle = false; // collision-allow-passthrough: high soaring bamboo concert dome canopy (>6m)
  stageGroup.add(domeMesh);

  if (domeGlowParts.length > 0) {
    const domeGlowMesh = new THREE.Mesh(
      mergePartsWithColors(domeGlowParts, 'SavayaDomeGlowRibs'),
      mats.glowVertexBasic
    );
    domeGlowMesh.userData.obstacle = false; // collision-allow-passthrough: glowing bamboo shell LED ribs
    domeGlowMesh.userData.skipAnimeOutline = true;
    stageGroup.add(domeGlowMesh);
  }

  for (const sz of [-1, 1]) {
    obstacleBoxes.push({
      id: `lbz_savaya_buttress_${sz > 0 ? 's' : 'n'}`,
      lx: stageCx - 0.8,
      lz: stageCz + sz * 9.5,
      halfW: 7.4,
      halfL: 0.72,
      yaw: 0,
      yMin: DJ_DECK_Y,
      yMax: DJ_DECK_Y + 4.0,
      tag: 'dome_buttress',
    });
  }
  // 均衡器缩至中段，两侧各留一条直通沿江后台的通道。
  obstacleBoxes.push({
    id: 'lbz_savaya_back_shell',
    lx: stageCx - 7.35,
    lz: stageCz,
    halfW: 0.85,
    halfL: 4.68,
    yaw: 0,
    yMin: DJ_DECK_Y,
    yMax: DJ_DECK_Y + 5.2,
    tag: 'dome_buttress',
  });

  // 舞台双层光环和五盏下照筒灯。
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.14, 8, 32), mats.turquoiseGlow);
  haloRing.position.set(1.2, DJ_DECK_Y + 7.8, 0);
  haloRing.rotation.x = Math.PI * 0.5;
  haloRing.userData.obstacle = false; // collision-allow-passthrough: high overhead stage neon halo ring
  haloRing.userData.skipAnimeOutline = true;
  stageGroup.add(haloRing);

  const haloRingInner = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.08, 6, 28), mats.bauhiniaGlow);
  haloRingInner.position.set(1.2, DJ_DECK_Y + 7.55, 0);
  haloRingInner.rotation.x = Math.PI * 0.5;
  haloRingInner.userData.obstacle = false; // collision-allow-passthrough: inner stage neon halo ring
  haloRingInner.userData.skipAnimeOutline = true;
  stageGroup.add(haloRingInner);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const rl = createSpot({ radius: 0.34, height: 0.48, cordLength: 1.45, color: 0x5fddff, mats });
    rl.position.set(1.2 + Math.cos(a) * 3.1, DJ_DECK_Y + 5.65, Math.sin(a) * 3.1);
    stageGroup.add(rl);
  }

  const stageSign = createSignBoardMesh(
    {
      width: 6.4,
      height: 1.38,
      thickness: 0.12,
      doubleSided: true,
      signConfig: {
        cacheKey: 'lbz_river_stage_v1',
        width: 1024,
        height: 240,
        style: 'river_rose',
        title: '萝卜洲 · 紫荆舞台',
        subtitle: 'LIUJIANG    /    SUNSET LIVE',
      },
    },
    mats
  );
  stageSign.position.set(6.95, DJ_DECK_Y + 9.25, 0);
  stageSign.rotation.y = Math.PI * 0.5;
  stageGroup.add(stageSign);

  // =========================================================================
  // SAVAYA BALI 地标核心：发光透明水晶玻璃立方 DJ 亭（3.8m × 2.6m × 3.2m 纯白黄铜棱架 + 晶体幕墙！）
  // =========================================================================
  const cubeX = -1.6;
  const cubeW = 2.45;
  const cubeD = 4.65;
  const cubeH = 3.15;
  const cubeFrameParts = [
    // DJ deck and controls.
    boxPart(cubeW + 0.2, 0.16, cubeD + 0.2, cubeX, DJ_DECK_Y + 0.08, 0, steel),
    boxPart(1.28, 1.06, 3.8, cubeX + 0.15, DJ_DECK_Y + 0.62, 0, steel),
    boxPart(1.44, 0.1, 4.0, cubeX + 0.18, DJ_DECK_Y + 1.18, 0, 0x8fa9d5),
    // Satin frame.
    ...[
      [cubeX - cubeW * 0.5, -cubeD * 0.5],
      [cubeX + cubeW * 0.5, -cubeD * 0.5],
      [cubeX - cubeW * 0.5, cubeD * 0.5],
      [cubeX + cubeW * 0.5, cubeD * 0.5],
    ].map(([cxp, czp]) => boxPart(0.11, cubeH, 0.11, cxp, DJ_DECK_Y + cubeH * 0.5 + 0.12, czp, steel)),
    boxPart(cubeW + 0.12, 0.12, 0.12, cubeX, DJ_DECK_Y + cubeH + 0.12, -cubeD * 0.5, steel),
    boxPart(cubeW + 0.12, 0.12, 0.12, cubeX, DJ_DECK_Y + cubeH + 0.12, cubeD * 0.5, steel),
    boxPart(0.12, 0.12, cubeD + 0.12, cubeX + cubeW * 0.5, DJ_DECK_Y + cubeH + 0.12, 0, steel),
    boxPart(0.12, 0.12, cubeD + 0.12, cubeX - cubeW * 0.5, DJ_DECK_Y + cubeH + 0.12, 0, steel),
    // 黑胶唱机底座 + 混音器 + 笔记本
    boxPart(0.58, 0.1, 0.68, cubeX + 0.18, DJ_DECK_Y + 1.28, -1.1, LUOBOZHOU_PALETTE.iron),
    boxPart(0.58, 0.1, 0.68, cubeX + 0.18, DJ_DECK_Y + 1.28, 1.1, LUOBOZHOU_PALETTE.iron),
    boxPart(0.62, 0.12, 1.08, cubeX + 0.16, DJ_DECK_Y + 1.29, 0.0, 0x22272c),
    boxPart(0.04, 0.3, 0.46, cubeX - 0.18, DJ_DECK_Y + 1.58, -0.05, LUOBOZHOU_PALETTE.iron, [0, 0, 0.22]),
    // Dual speaker stacks.
    ...[-6.4, 6.4].flatMap((sz) => [
      boxPart(1.55, 0.36, 1.65, -2.4, DJ_DECK_Y + 0.18, sz, steel),
      boxPart(1.28, 4.75, 1.38, -2.4, DJ_DECK_Y + 2.72, sz, silver),
      boxPart(0.1, 4.45, 1.2, -1.74, DJ_DECK_Y + 2.72, sz, steel),
      ...[1.05, 2.05, 3.05, 4.05].flatMap((wy) => [
        torusPart(0.38, 0.045, 6, 14, -1.68, DJ_DECK_Y + wy, sz, 0x8fa9d5, [0, Math.PI * 0.5, 0]),
        cylPart(0.34, 0.18, 0.12, 12, -1.72, DJ_DECK_Y + wy, sz, 0x222b32, [0, 0, Math.PI * 0.5]),
      ]),
      boxPart(0.95, 0.42, 1.15, -2.35, DJ_DECK_Y + 5.28, sz, 0x8fa9d5),
    ]),
    // Grand piano, guitar and microphone.
    boxPart(1.95, 0.28, 1.55, 2.4, DJ_DECK_Y + 0.88, 6.2, steel),
    cylPart(0.76, 0.76, 0.28, 12, 1.55, DJ_DECK_Y + 0.88, 6.35, steel),
    boxPart(0.1, 0.82, 0.1, 3.15, DJ_DECK_Y + 0.41, 5.55, steel),
    boxPart(0.1, 0.82, 0.1, 3.15, DJ_DECK_Y + 0.41, 6.85, steel),
    boxPart(0.1, 0.82, 0.1, 1.25, DJ_DECK_Y + 0.41, 6.35, steel),
    boxPart(1.88, 0.05, 1.48, 2.2, DJ_DECK_Y + 1.38, 6.2, steel, [0.46, 0, 0]),
    cylPart(0.018, 0.018, 0.92, 6, 2.8, DJ_DECK_Y + 1.32, 5.65, 0x8fa9d5),
    boxPart(0.24, 0.05, 1.24, 3.36, DJ_DECK_Y + 0.86, 6.2, 0x262c32),
    boxPart(0.46, 0.52, 0.96, 4.15, DJ_DECK_Y + 0.26, 6.2, silver),
    cylPart(0.24, 0.28, 0.05, 10, 4.85, DJ_DECK_Y + 0.025, 3.8, steel),
    cylPart(0.018, 0.022, 1.6, 6, 4.85, DJ_DECK_Y + 0.82, 3.8, 0x8fa9d5),
    cylPart(0.22, 0.22, 0.11, 12, 4.2, DJ_DECK_Y + 0.36, 4.6, silver, [0, 0, Math.PI * 0.5 - 0.18]),
    boxPart(0.04, 0.62, 0.06, 4.3, DJ_DECK_Y + 0.96, 4.6, titanium, [0, 0, -0.18]),
  ];
  const equipMesh = new THREE.Mesh(
    mergePartsWithColors(cubeFrameParts, 'SavayaCrystalCubeEquip'),
    mats.toonVertexSolid
  );
  equipMesh.castShadow = true;
  equipMesh.userData.obstacle = true;
  equipMesh.userData.isThinBarrier = true;
  stageGroup.add(equipMesh);

  // Crystal shell.
  const cubeFrontGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, cubeH - 0.12, cubeD - 0.12), mats.club.booth);
  cubeFrontGlass.position.set(cubeX + cubeW * 0.5, DJ_DECK_Y + cubeH * 0.5 + 0.12, 0);
  cubeFrontGlass.renderOrder = 3;
  cubeFrontGlass.userData.obstacle = false; // collision-allow-passthrough: crystal cube front glass facade
  cubeFrontGlass.userData.skipAnimeOutline = true;
  const cubeTopGlass = new THREE.Mesh(new THREE.BoxGeometry(cubeW - 0.12, 0.05, cubeD - 0.12), mats.club.booth);
  cubeTopGlass.position.set(cubeX, DJ_DECK_Y + cubeH + 0.12, 0);
  cubeTopGlass.renderOrder = 3;
  cubeTopGlass.userData.obstacle = false; // collision-allow-passthrough: crystal cube glass skylight roof
  cubeTopGlass.userData.skipAnimeOutline = true;
  const cubeSideN = new THREE.Mesh(new THREE.BoxGeometry(cubeW - 0.12, cubeH - 0.12, 0.05), mats.club.booth);
  cubeSideN.position.set(cubeX, DJ_DECK_Y + cubeH * 0.5 + 0.12, -cubeD * 0.5);
  cubeSideN.renderOrder = 3;
  cubeSideN.userData.obstacle = false; // collision-allow-passthrough: crystal cube north glass wall
  cubeSideN.userData.skipAnimeOutline = true;
  const cubeSideS = cubeSideN.clone();
  cubeSideS.position.z = cubeD * 0.5;
  stageGroup.add(cubeFrontGlass, cubeTopGlass, cubeSideN, cubeSideS);

  const cubeGlowMesh = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(
          0.06,
          0.06,
          cubeD,
          cubeX + cubeW * 0.5 + 0.04,
          DJ_DECK_Y + cubeH + 0.12,
          0,
          LUOBOZHOU_PALETTE.turquoiseBright
        ),
        boxPart(
          0.06,
          0.06,
          cubeD,
          cubeX + cubeW * 0.5 + 0.04,
          DJ_DECK_Y + 0.18,
          0,
          LUOBOZHOU_PALETTE.turquoiseBright
        ),
        boxPart(
          0.06,
          cubeH,
          0.06,
          cubeX + cubeW * 0.5 + 0.04,
          DJ_DECK_Y + cubeH * 0.5 + 0.12,
          -cubeD * 0.5,
          0xff529c
        ),
        boxPart(
          0.06,
          cubeH,
          0.06,
          cubeX + cubeW * 0.5 + 0.04,
          DJ_DECK_Y + cubeH * 0.5 + 0.12,
          cubeD * 0.5,
          0xff529c
        ),
        boxPart(0.06, 0.09, 3.85, cubeX + 0.85, DJ_DECK_Y + 1.04, 0, LUOBOZHOU_PALETTE.coral),
      ],
      'SavayaCrystalEdges'
    ),
    mats.glowVertexBasic
  );
  cubeGlowMesh.userData.obstacle = false; // collision-allow-passthrough: Savaya crystal cube neon edges
  cubeGlowMesh.userData.skipAnimeOutline = true;
  stageGroup.add(cubeGlowMesh);

  obstacleBoxes.push(
    {
      id: 'lbz_savaya_dj_booth',
      lx: stageCx + cubeX,
      lz: stageCz,
      halfW: cubeW * 0.5 + 0.16,
      halfL: cubeD * 0.5 + 0.16,
      yaw: 0,
      yMin: DJ_DECK_Y,
      yMax: DJ_DECK_Y + cubeH,
      tag: 'dj_cube',
    },
    {
      id: 'lbz_savaya_speaker_n',
      lx: stageCx - 2.4,
      lz: stageCz - 6.4,
      halfW: 0.9,
      halfL: 0.92,
      yaw: 0,
      yMin: DJ_DECK_Y,
      yMax: DJ_DECK_Y + 5.4,
      tag: 'speaker_totem',
    },
    {
      id: 'lbz_savaya_speaker_s',
      lx: stageCx - 2.4,
      lz: stageCz + 6.4,
      halfW: 0.9,
      halfL: 0.92,
      yaw: 0,
      yMin: DJ_DECK_Y,
      yMax: DJ_DECK_Y + 5.4,
      tag: 'speaker_totem',
    },
    {
      id: 'lbz_savaya_grand_piano',
      lx: stageCx + 2.4,
      lz: stageCz + 6.2,
      halfW: 1.42,
      halfL: 1.12,
      yaw: 0,
      yMin: DJ_DECK_Y,
      yMax: DJ_DECK_Y + 1.6,
      tag: 'grand_piano',
    }
  );

  const turntables = [];
  for (const [tz, labelCol] of [
    [-1.1, LUOBOZHOU_PALETTE.coral],
    [1.1, LUOBOZHOU_PALETTE.turquoise],
  ]) {
    const discGroup = new THREE.Group();
    discGroup.position.set(cubeX + 0.18, DJ_DECK_Y + 1.34, tz);
    const discMesh = new THREE.Mesh(
      mergePartsWithColors(
        [
          cylPart(0.24, 0.24, 0.02, 16, 0, 0, 0, 0x181c20),
          cylPart(0.085, 0.085, 0.024, 12, 0, 0.004, 0, labelCol),
          boxPart(0.1, 0.028, 0.022, 0.07, 0.006, 0, LUOBOZHOU_PALETTE.linen),
        ],
        'SavayaVinyl'
      ),
      mats.toonVertexBright
    );
    discMesh.userData.obstacle = false; // collision-allow-passthrough: spinning turntable vinyl
    discGroup.add(discMesh);
    stageGroup.add(discGroup);
    turntables.push(discGroup);
  }

  // One thick display backed by the fixed wall. The outside face is within
  // the existing back-shell box, keeping both backstage passages open.
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.87, 9.2), mats.club.led);
  led.name = 'LiujiangStageDisplay';
  led.position.set(-6.72, DJ_DECK_Y + 2.54, 0);
  led.userData.obstacle = true;
  led.userData.isThinBarrier = true;
  led.userData.skipAnimeOutline = true;
  stageGroup.add(led);
  group.add(stageGroup);

  // The eight surrounding treads meet the original stair landing and DJ platform.
  const { x: plazaCx, z: plazaCz, inner: plazaR } = BOWL;
  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'GrandIlluminatedDancePlaza';
  plazaGroup.position.set(plazaCx, 0, plazaCz);

  // The three rings, flower projection and resin tile joints are all shaded
  // on one disc. Its 64 edge vertices coincide with the first riser.
  const danceDisc = new THREE.Mesh(new THREE.CylinderGeometry(plazaR, plazaR, 0.18, 64), mats.club.dance);
  danceDisc.position.y = DANCE_PLAZA_Y - 0.09;
  danceDisc.receiveShadow = true;
  danceDisc.userData.walkable = true;
  danceDisc.userData.obstacle = false; // collision-allow-passthrough: walkable dance floor at BOWL.floor
  plazaGroup.add(danceDisc);

  const plazaCanopy = createLightRig({ width: 2 * BOWL.mast, depth: 2 * BOWL.mast, spans: 5, mats });
  plazaCanopy.position.set(0, 9.5, 0);
  plazaGroup.add(plazaCanopy);

  const plazaMastParts = [];
  const d = BOWL.mast;
  for (const [mx, mz] of [
    [-d, -d],
    [d, -d],
    [-d, d],
    [d, d],
  ]) {
    plazaMastParts.push(
      cylPart(0.28, 0.34, 0.3, 8, mx, SAND_Y + 0.15, mz, steel),
      cylPart(0.11, 0.16, 9.04, 8, mx, SAND_Y + 0.28 + 4.52, mz, steel),
      octaPart(0.15, mx, SAND_Y + 0.28 + 9.1, mz, 0x8fa9d5)
    );
    obstacleBoxes.push({
      id: `lbz_dance_mast_${mx}_${mz}`,
      lx: plazaCx + mx,
      lz: plazaCz + mz,
      halfW: 0.3,
      halfL: 0.3,
      yaw: 0,
      yMin: SAND_Y,
      yMax: SAND_Y + 9.42,
      tag: 'dance_mast',
    });
    const fbx = Math.sign(mx) * 7.1;
    const fbz = Math.sign(mz) * 7.1;
    const fb = createStoneFireBowl({ radius: 0.52, pedestalHeight: 0.56, mats });
    const fireY = bowlHeight(Math.hypot(fbx, fbz)) + 0.27;
    plazaMastParts.push(cylPart(0.59, 0.65, 0.62, 12, fbx, fireY - 0.31, fbz, steel));
    fb.group.position.set(fbx, fireY, fbz);
    plazaGroup.add(fb.group);
    animatedFireBowls.push(fb);
    obstacleBoxes.push({
      id: `lbz_dance_firebowl_${fbx}_${fbz}`,
      lx: plazaCx + fbx,
      lz: plazaCz + fbz,
      halfW: 0.58,
      halfL: 0.58,
      yaw: 0,
      yMin: fireY - 0.62,
      yMax: fireY + 1.5,
      tag: 'fire_bowl',
    });
  }
  const plazaMasts = new THREE.Mesh(
    mergePartsWithColors(plazaMastParts, 'DancePlazaLightMasts'),
    mats.toonVertexSolid
  );
  plazaMasts.userData.obstacle = true;
  plazaMasts.userData.isThinBarrier = true;
  plazaGroup.add(plazaMasts);

  walkableRects.push({
    id: 'lbz_savaya_dance_plaza',
    lx: plazaCx,
    lz: plazaCz,
    radius: plazaR,
    halfW: plazaR,
    halfL: plazaR,
    yaw: 0,
    y: DANCE_PLAZA_Y,
    surfaceType: 'stone_plaza',
    clampEdges: false,
  });

  group.add(plazaGroup);
  return { group, turntables, haloRing };
}

// ---------------------------------------------------------------------------
// 4. 现代纯白木格栅杯垫记忆墙（彻底拆除棕色茅草小顶 -> 纯白高定巴厘现代平檐花架！）
// ---------------------------------------------------------------------------
function buildDriftwoodMemoryWall(mats, obstacleBoxes, animatedFireBowls) {
  const x = -6.75;
  const z = 4.2;
  const yaw = 0.0;
  const group = new THREE.Group();
  group.name = 'Zone4C_DriftwoodCoasterMemoryWall';
  group.position.set(x, SAND_Y + 0.04, z);
  group.rotation.y = yaw;

  const white = 0x344f78;
  const honeyBamboo = 0x255e88;
  const w = 7.4;
  const h = 2.85;
  const parts = [
    boxPart(w + 0.6, 0.30, 0.72, 0, 0.15, 0, white),
    boxPart(0.24, h + 0.32, 0.24, -w * 0.5, (h + 0.32) * 0.5, 0, white),
    boxPart(0.24, h + 0.32, 0.24, w * 0.5, (h + 0.32) * 0.5, 0, white),
    boxPart(w - 0.24, h - 0.36, 0.16, 0, 0.30 + (h - 0.36) * 0.5, 0, white),
    // 顶部现代极简纯白挑檐框 + 浅蜜金橡木格栅遮阳条（Alila 现代风格！）
    boxPart(w + 1.2, 0.20, 1.35, 0, h + 0.32, 0, white),
    boxPart(w + 1.24, 0.05, 1.38, 0, h + 0.44, 0, 0x679dc2),
    ...Array.from({ length: 13 }, (_, k) =>
      boxPart(0.10, 0.08, 1.24, -3.6 + k * 0.6, h + 0.20, 0, honeyBamboo)
    ),
  ];
  const wallMesh = new THREE.Mesh(mergePartsWithColors(parts, 'BaliMemoryWallFrame'), mats.toonVertexSolid);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  wallMesh.userData.obstacle = true;
  wallMesh.userData.extraObstacle = true;
  group.add(wallMesh);

  obstacleBoxes.push({ id: 'lbz_driftwood_memory_wall', lx: x, lz: z, halfW: w * 0.5 + 0.3, halfL: 0.46, yaw, yMin: SAND_Y, yMax: SAND_Y + h + 0.6, tag: 'memory_wall' });

  const coasterTex = createMemoryWallCoasterTexture();
  const faceMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: coasterTex });
  faceMat.userData.skipAnimeOutline = true;
  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.52, h - 0.56), faceMat);
  frontFace.position.set(0, 0.30 + (h - 0.36) * 0.5, 0.098);
  frontFace.userData.obstacle = false; // collision-allow-passthrough: coaster memory wall face
  frontFace.userData.skipAnimeOutline = true;
  group.add(frontFace);
  const backFace = frontFace.clone();
  backFace.position.z = -0.098;
  backFace.rotation.y = Math.PI;
  group.add(backFace);

  for (let i = 0; i < 6; i++) {
    const lx = -2.75 + i * 1.10;
    const jarGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.16, 8), mats.glassClear);
    jarGlass.position.set(lx, h + 0.08, 0.52);
    jarGlass.userData.obstacle = false; // collision-allow-passthrough: mason jar glass
    jarGlass.userData.skipAnimeOutline = true;
    group.add(jarGlass);
    const jarCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), mats.edisonBulb);
    jarCore.position.set(lx, h + 0.07, 0.52);
    jarCore.userData.obstacle = false; // collision-allow-passthrough: mason jar bulb
    jarCore.userData.skipAnimeOutline = true;
    group.add(jarCore);
    const jarHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), mats.warmGlowHalo);
    jarHalo.position.set(lx, h + 0.07, 0.52);
    jarHalo.userData.obstacle = false; // collision-allow-passthrough: mason jar halo
    jarHalo.userData.skipAnimeOutline = true;
    jarHalo.userData.skipPlanarReflection = true;
    group.add(jarHalo);
  }
  group.add(createBauhiniaVineGarland([-4.0, h + 0.44, 0.58], [-2.15, h + 0.46, 0.58], { sag: 0.09, clusterCount: 4, scale: 0.52, mats }));
  group.add(createBauhiniaVineGarland([2.15, h + 0.46, 0.58], [4.0, h + 0.44, 0.58], { sag: 0.09, clusterCount: 4, scale: 0.52, mats }));

  for (const sx of [-1, 1]) {
    const fb = createStoneFireBowl({ radius: 0.50, pedestalHeight: 0.52, mats });
    fb.group.position.set(sx * 4.65, 0, 0.25);
    group.add(fb.group);
    animatedFireBowls.push(fb);
    obstacleBoxes.push({ id: `lbz_memwall_firebowl_${sx > 0 ? 'e' : 'w'}`, lx: x + sx * 4.65, lz: z + 0.25, halfW: 0.55, halfL: 0.55, yaw: 0, yMin: SAND_Y, yMax: SAND_Y + 1.4, tag: 'fire_bowl' });
  }

  return { group, extraMats: [faceMat], extraTex: coasterTex };
}

// ---------------------------------------------------------------------------
// 5. 北岸秋千与坡道见 RiverSwing.js。
// 6. 北岬观景台、玻璃栈道、夜航灯塔和系留热气球
// ---------------------------------------------------------------------------
function buildNorthCape(mats, walkableRects, walkableRamps, obstacleBoxes) {
  const { cx, cz } = NORTH;
  const group = new THREE.Group();
  group.name = 'Zone5_KarstCliffCitadelAndHotAirBalloon';

  const steel = 0x48658d,
    graphite = 0x223658,
    titanium = 0x87a7d2,
    midnight = 0x182b4e;

  const citadelGroup = new THREE.Group();
  citadelGroup.name = 'KarstCliff22mLighthouseCitadel';
  citadelGroup.position.set(cx, 0, cz);

  // (A) 保留低于步道的江岸礁石与北岬台基。
  const cliffParts = [
    cylPart(16.2, 18.6, 1.45, 18, 0, 0.65, 0, 0xe8e2d8),
    cylPart(14.95, 16.1, 1.68, 20, 0, 2.22, 0, graphite),
  ];
  const rockCols = [0xf2ede4, 0xe6dfd3, 0xdcd4c7, 0xf7f3ec, 0xd4ccc0];
  const rnd = seededRand(888);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // 大幅避让南侧宏阔扇形大石阶（sa > 0.58）与西侧透明玻璃观江栈道（ca < -0.68）！
    if (sa > 0.58 && Math.abs(ca) < 0.72) continue;
    if (ca < -0.68 && Math.abs(sa) < 0.62) continue;
    const rad = 1.65 + rnd() * 1.05;
    const sxRock = 1.15;
    const syRock = 0.62 + rnd() * 0.24;
    const maxRockHalfH = rad * syRock;
    // 确保每一块礁岩最内侧 edge >= 15.25m（绝不侵占 r=14.9m 崖顶圆盘与圆廊柱基！），且最高点 <= CLIFF_DECK_Y - 0.18m = 3.02m！
    const dist = 15.55 + rad * sxRock + rnd() * 1.2;
    const maxCenterY = CLIFF_DECK_Y - 0.18 - maxRockHalfH;
    const rockCenterY = Math.min(maxCenterY, SAND_Y + 0.55 + rnd() * 0.85);
    const g = new THREE.OctahedronGeometry(rad, 1);
    g.scale(sxRock, syRock, 1.02);
    cliffParts.push({
      geo: g,
      pos: [ca * dist, rockCenterY, sa * dist],
      rot: [rnd() * 0.18, a + rnd(), rnd() * 0.18],
      color: rockCols[i % rockCols.length],
      disposeSource: true,
    });
  }
  const cliffMesh = new THREE.Mesh(mergePartsWithColors(cliffParts, 'NorthKarstCliff'), mats.club.metal);
  cliffMesh.castShadow = true;
  cliffMesh.receiveShadow = true;
  cliffMesh.userData.obstacle = true;
  cliffMesh.userData.extraObstacle = true;
  citadelGroup.add(cliffMesh);

  // 两条系缆的绞盘共用环形护栏坐标和碰撞范围。
  const { radius: cliffRadius, sides: facets } = NORTH;
  const cliffDeck = new THREE.Mesh(new THREE.CylinderGeometry(cliffRadius, 15.1, 0.20, facets), mats.club.lookout);
  cliffDeck.position.y = CLIFF_DECK_Y - 0.10;
  cliffDeck.receiveShadow = true;
  cliffDeck.userData.walkable = true;
  cliffDeck.userData.obstacle = false; // collision-allow-passthrough: walkable cliff terrace
  citadelGroup.add(cliffDeck);

  pushCircularWalkable(walkableRects, 'lbz_cliff_citadel_deck', cx, cz, 14.8, CLIFF_DECK_Y, 'stone_plaza');
  walkableRects.push(
    { id: 'lbz_cliff_stair_top_landing', lx: cx, lz: cz + 16.0, halfW: 4.5, halfL: 2.5, yaw: 0, y: CLIFF_DECK_Y, surfaceType: 'stone_plaza', clampEdges: false }
  );

  // 台沿矮墙与防风栏杆
  const railParts = [];
  const { sides: railSegs, railR } = NORTH;
  for (let i = 0; i < railSegs; i++) {
    const a0 = (i / railSegs) * Math.PI * 2;
    const a1 = ((i + 1) / railSegs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const ca = Math.cos(am);
    const sa = Math.sin(am);
    if (sa > 0.84 && Math.abs(ca) < 0.36) continue;
    if (ca < -0.86 && Math.abs(sa) < 0.42) continue;
    const x0 = Math.cos(a0) * railR;
    const z0 = Math.sin(a0) * railR;
    const x1 = Math.cos(a1) * railR;
    const z1 = Math.sin(a1) * railR;
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const segYaw = Math.atan2(x1 - x0, z1 - z0);
    railParts.push(
      boxPart(0.32, 0.42, segLen + 0.08, (x0 + x1) * 0.5, CLIFF_DECK_Y + 0.21, (z0 + z1) * 0.5, steel, [0, segYaw, 0]),
      boxPart(0.08, 0.07, segLen + 0.06, (x0 + x1) * 0.5, CLIFF_DECK_Y + 1.04, (z0 + z1) * 0.5, titanium, [0, segYaw, 0]),
      boxPart(0.06, 0.05, segLen + 0.06, (x0 + x1) * 0.5, CLIFF_DECK_Y + 0.68, (z0 + z1) * 0.5, steel, [0, segYaw, 0]),
      cylPart(0.055, 0.065, 1.08, 6, x0, CLIFF_DECK_Y + 0.54, z0, steel)
    );
    // 每段悬崖石栏杆 1:1 旋转碰撞盒（绝不穿护栏掉下 3.2m 悬崖，且自动保留南阶梯与西玻璃栈道入口净空！）
    obstacleBoxes.push({
      id: `lbz_cliff_rail_${i}`,
      lx: cx + (x0 + x1) * 0.5,
      lz: cz + (z0 + z1) * 0.5,
      halfW: 0.22,
      halfL: segLen * 0.52,
      yaw: segYaw,
      yMin: CLIFF_DECK_Y,
      yMax: CLIFF_DECK_Y + 1.35,
      tag: 'cliff_rail',
    });
  }
  const cliffRailMesh = new THREE.Mesh(mergePartsWithColors(railParts, 'CliffRailings'), mats.club.metal);
  cliffRailMesh.userData.obstacle = true;
  cliffRailMesh.userData.isThinBarrier = true;
  citadelGroup.add(cliffRailMesh);

  // (B) 向南展开的二十级台阶。灯带直接写在踏面上。
  const stairW = 7.4;
  const stairStartZ = 18.0;
  const stairEndZ = 32.0;
  const stairSteps = 20;
  const stairBaseY = SAND_Y + 0.044; // 0.264m 与北轴大理石广场顶面完全无缝平齐！
  const stairParts = [];
  for (let i = 0; i < stairSteps; i++) {
    const tCenter = (i + 0.5) / stairSteps;
    const tNose = (i + 0.92) / stairSteps;
    const yTop = THREE.MathUtils.lerp(CLIFF_DECK_Y, stairBaseY, tNose);
    const zMid = THREE.MathUtils.lerp(stairStartZ, stairEndZ, tCenter);
    const treadD = (stairEndZ - stairStartZ) / stairSteps + 0.02;
    const hSolid = Math.max(0.12, yTop - (SAND_Y - 0.30));
    const curW = THREE.MathUtils.lerp(stairW, stairW + 2.2, tCenter * tCenter);
    stairParts.push(boxPart(curW, hSolid, treadD, 0, SAND_Y - 0.30 + hSolid * 0.5, zMid, i % 2 === 0 ? steel : graphite));
  }
  // Trim the landing against the actual polygonal lip of the lighthouse.
  const half = stairW * 0.5 + 0.2;
  const arc = [[0, cliffRadius]];
  for (let i = 1; i <= facets / 4; i++) {
    const angle = (2 * i * Math.PI) / facets;
    const x = cliffRadius * Math.sin(angle), z = cliffRadius * Math.cos(angle);
    const [x0, z0] = arc[arc.length - 1];
    if (x >= half) {
      arc.push([half, THREE.MathUtils.lerp(z0, z, (half - x0) / (x - x0))]);
      break;
    }
    arc.push([x, z]);
  }
  const lip = [...arc.slice(1).reverse().map(([x, z]) => [-x, z]), ...arc];
  stairParts.push(strip(lip, lip.map(([x]) => [x, stairStartZ]), CLIFF_DECK_Y, CLIFF_DECK_Y - (SAND_Y - 0.30), steel));
  const stairsMesh = new THREE.Mesh(mergePartsWithColors(stairParts, 'BeaconStairs'), mats.club.lookout);
  stairsMesh.receiveShadow = true;
  stairsMesh.userData.walkable = true;
  stairsMesh.userData.obstacle = false; // collision-allow-passthrough: walkable north stairs
  citadelGroup.add(stairsMesh);

  walkableRamps.push({
    id: 'lbz_cliff_grand_stairs',
    lx: cx,
    lz: cz + 25.0,
    halfW: 4.85,
    halfL: 7.0,
    yaw: 0,
    yStart: CLIFF_DECK_Y,
    yEnd: stairBaseY,
    surfaceType: 'stone_stairs',
    axis: 'z',
  });

  // 灯座、棱镜与散光罩都收在原有 0.96 米宽的墩帽及 1.8 米的碰撞高度内。
  const cheekParts = [],
    stepLights = [];
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const kt = k / 3;
      const pz = THREE.MathUtils.lerp(stairStartZ - 1.2, stairEndZ - 0.6, kt);
      const baseY = THREE.MathUtils.lerp(CLIFF_DECK_Y, SAND_Y + 0.06, kt);
      const wx = sx * (THREE.MathUtils.lerp(stairW * 0.5, stairW * 0.5 + 1.1, kt * kt) + 0.68);
      // The lamps stand outside the flared treads. Each needs a pier down
      // to grade, even where the upper landing is higher than a person.
      const foot = SAND_Y - 0.044;
      const stem = baseY - foot;
      cheekParts.push(
        cylPart(0.386, 0.463, stem + 0.014, 8, wx, foot + stem * 0.5, pz, graphite),
        boxPart(1.162, 0.092, 0.926, wx - sx * 0.116, baseY - 0.052, pz, steel),
        boxPart(0.84, 0.96, 0.84, wx, baseY + 0.48, pz, steel),
        boxPart(0.96, 0.14, 0.96, wx, baseY + 1.02, pz, graphite)
      );
      obstacleBoxes.push({
        id: `lbz_cliff_stair_pillar_${sx > 0 ? 'e' : 'w'}_${k}`,
        lx: cx + wx,
        lz: cz + pz,
        halfW: 0.48,
        halfL: 0.48,
        yaw: 0,
        yMin: foot,
        yMax: baseY + 1.8,
        tag: 'cliff_stair_pillar',
      });
      const tint = sx > 0 ? 0x57eaff : 0xff539f;
      if (stem > 0.6) {
        cheekParts.push(cylPart(0.464, 0.469, 0.186, 8, wx, foot + 0.166, pz, steel));
        stepLights.push(cylPart(0.461, 0.468, 0.043, 8, wx, foot + 0.272, pz, tint));
      }
      cheekParts.push(
        cylPart(0.308, 0.397, 0.14, 8, wx, baseY + 1.15, pz, graphite),
        cylPart(0.245, 0.296, 0.082, 8, wx, baseY + 1.25, pz, titanium),
        cylPart(0.29, 0.263, 0.094, 8, wx, baseY + 1.63, pz, graphite),
        cylPart(0.166, 0.292, 0.103, 8, wx, baseY + 1.72, pz, steel)
      );
      for (const side of [-1, 1]) {
        cheekParts.push(boxPart(0.064, 0.374, 0.08, wx + side * 0.244, baseY + 1.433, pz, titanium));
        stepLights.push(boxPart(0.036, 0.596, 0.034, wx + side * 0.294, baseY + 0.53, pz + 0.421, tint));
      }
      stepLights.push(
        cylPart(0.257, 0.26, 0.319, 8, wx, baseY + 1.443, pz, tint),
        cylPart(0.144, 0.146, 0.018, 8, wx, baseY + 1.776, pz, 0xacf7ff),
        boxPart(0.865, 0.057, 0.865, wx, baseY + 0.872, pz, 0x8861ff)
      );
    }
  }
  const cheekMesh = new THREE.Mesh(mergePartsWithColors(cheekParts, 'CliffStairCheekPillars'), mats.club.metal);
  cheekMesh.userData.obstacle = true;
  cheekMesh.userData.isThinBarrier = true;
  citadelGroup.add(cheekMesh);
  const lenses = new THREE.Mesh(mergePartsWithColors(stepLights, 'StairPrisms'), mats.glowVertexBasic);
  lenses.userData.obstacle = false; // collision-allow-passthrough: recessed LEDs and lenses inside stair bollard volumes
  lenses.userData.skipAnimeOutline = true;
  citadelGroup.add(lenses);

  // (C) 西侧悬挑玻璃栈道，顶面比圆台高 0.035 米。
  const skyGroup = new THREE.Group();
  skyGroup.name = 'WestCliffGlassSkywalk';
  const skyY = CLIFF_DECK_Y + 0.035;
  const skyDeckW = 14.5;
  const skyDeckD = 8.4;
  const skyCenterX = -20.75;

  const skyGlassFloor = new THREE.Mesh(new THREE.BoxGeometry(skyDeckW - 1.2, 0.10, skyDeckD - 1.2), mats.club.guard);
  skyGlassFloor.position.set(skyCenterX, skyY - 0.05, 0);
  skyGlassFloor.renderOrder = 3;
  skyGlassFloor.userData.walkable = true;
  skyGlassFloor.userData.obstacle = false; // collision-allow-passthrough: walkable glass skywalk floor
  skyGlassFloor.userData.skipAnimeOutline = true;
  skyGroup.add(skyGlassFloor);

  const skyFrameParts = [
    boxPart(skyDeckW, 0.24, 0.56, skyCenterX, skyY - 0.12, -skyDeckD * 0.5 + 0.28, titanium),
    boxPart(skyDeckW, 0.24, 0.56, skyCenterX, skyY - 0.12, skyDeckD * 0.5 - 0.28, titanium),
    boxPart(0.75, 0.26, skyDeckD, -27.65, skyY - 0.12, 0, titanium),
    // 金属门槛衔接悬崖圆台。
    boxPart(0.45, 0.08, skyDeckD, -13.65, skyY - 0.04, 0, titanium),
    ...[-26.0, -23.5, -21.0, -18.5, -16.0].map((bx) => boxPart(0.14, 0.16, skyDeckD - 0.6, bx, skyY - 0.16, 0, steel)),
    ...[-3.4, 3.4].map((sz) => boxPart(12.8, 0.34, 0.32, -20.2, 1.35, sz, steel, [0, 0, -0.28])),
    boxPart(skyDeckW, 0.09, 0.11, skyCenterX, skyY + 1.12, -skyDeckD * 0.5 + 0.08, titanium),
    boxPart(skyDeckW, 0.09, 0.11, skyCenterX, skyY + 1.12, skyDeckD * 0.5 - 0.08, titanium),
    boxPart(0.11, 0.09, skyDeckD, -27.95, skyY + 1.12, 0, titanium),
    cylPart(0.14, 0.18, 0.12, 8, -26.8, skyY + 0.06, -1.8, titanium),
    cylPart(0.055, 0.07, 1.35, 8, -26.8, skyY + 0.72, -1.8, steel),
    cylPart(0.09, 0.06, 0.52, 8, -26.85, skyY + 1.44, -1.8, titanium, [0, 0, Math.PI * 0.5]),
  ];
  const skyFrameMesh = new THREE.Mesh(mergePartsWithColors(skyFrameParts, 'CliffSkywalkFrame'), mats.club.metal);
  skyFrameMesh.castShadow = true;
  skyFrameMesh.userData.obstacle = false; // collision-allow-passthrough: skywalk structural beams and below-deck trusses
  skyGroup.add(skyFrameMesh);

  const skyRailN = new THREE.Mesh(new THREE.BoxGeometry(skyDeckW, 1.06, 0.05), mats.club.guard);
  skyRailN.position.set(skyCenterX, skyY + 0.56, -skyDeckD * 0.5 + 0.08);
  skyRailN.userData.obstacle = true;
  skyRailN.userData.isThinBarrier = true;
  skyRailN.userData.skipAnimeOutline = true;
  const skyRailS = skyRailN.clone();
  skyRailS.position.z = skyDeckD * 0.5 - 0.08;
  const skyRailW = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.06, skyDeckD), mats.club.guard);
  skyRailW.position.set(-27.95, skyY + 0.56, 0);
  skyRailW.userData.obstacle = true;
  skyRailW.userData.isThinBarrier = true;
  skyRailW.userData.skipAnimeOutline = true;
  skyGroup.add(skyRailN, skyRailS, skyRailW);

  const skyGlow = new THREE.Mesh(
    mergePartsWithColors(
      [
        boxPart(skyDeckW, 0.06, 0.06, skyCenterX, skyY - 0.02, -skyDeckD * 0.5 + 0.06, LUOBOZHOU_PALETTE.turquoiseBright),
        boxPart(skyDeckW, 0.06, 0.06, skyCenterX, skyY - 0.02, skyDeckD * 0.5 - 0.06, LUOBOZHOU_PALETTE.turquoiseBright),
        boxPart(0.06, 0.06, skyDeckD, -27.96, skyY - 0.02, 0, LUOBOZHOU_PALETTE.turquoiseBright),
      ],
      'SkywalkRimGlow'
    ),
    mats.glowVertexBasic
  );
  skyGlow.userData.obstacle = false; // collision-allow-passthrough: skywalk LED edge strip
  skyGlow.userData.skipAnimeOutline = true;
  skyGroup.add(skyGlow);
  citadelGroup.add(skyGroup);

  walkableRects.push({
    id: 'lbz_cliff_glass_skywalk',
    lx: cx + skyCenterX,
    lz: cz,
    halfW: skyDeckW * 0.5,
    halfL: skyDeckD * 0.5 - 0.15,
    yaw: 0,
    y: skyY,
    surfaceType: 'glass_deck',
    clampEdges: false,
  });
  obstacleBoxes.push(
    { id: 'lbz_skywalk_rail_n', lx: cx + skyCenterX, lz: cz - skyDeckD * 0.5 + 0.08, halfW: skyDeckW * 0.5, halfL: 0.16, yaw: 0, yMin: skyY, yMax: skyY + 1.4, tag: 'skywalk_rail' },
    { id: 'lbz_skywalk_rail_s', lx: cx + skyCenterX, lz: cz + skyDeckD * 0.5 - 0.08, halfW: skyDeckW * 0.5, halfL: 0.16, yaw: 0, yMin: skyY, yMax: skyY + 1.4, tag: 'skywalk_rail' },
    { id: 'lbz_skywalk_rail_w', lx: cx - 27.95, lz: cz, halfW: 0.18, halfL: skyDeckD * 0.5, yaw: 0, yMin: skyY, yMax: skyY + 1.4, tag: 'skywalk_rail' }
  );

  // (D) 双阶平台和十二柱环廊。塔身、灯室与旋转透镜由 NorthBeacon 装配。
  const towerGroup = new THREE.Group();
  towerGroup.name = 'NorthLighthouseRotunda';
  towerGroup.position.y = CLIFF_DECK_Y;

  const rotundaStepH = 0.15;
  const rotundaFloorH = 0.30; // +3.50m island-local

  // 独立标记圆亭两级石台为 walkable=true, obstacle=false（与上方立柱/塔身完全分离！）
  const rotundaFloorParts = [
    cylPart(7.65, 7.82, rotundaStepH, 28, 0, rotundaStepH * 0.5, 0, graphite),
    cylPart(7.10, 7.22, rotundaFloorH, 28, 0, rotundaFloorH * 0.5, 0, steel),
    torusPart(7.06, 0.035, 6, 28, 0, rotundaFloorH + 0.005, 0, titanium, [Math.PI * 0.5, 0, 0]),
  ];
  const rotundaFloorMesh = new THREE.Mesh(mergePartsWithColors(rotundaFloorParts, 'BeaconDais'), mats.club.lookout);
  rotundaFloorMesh.receiveShadow = true;
  rotundaFloorMesh.userData.walkable = true;
  rotundaFloorMesh.userData.obstacle = false; // collision-allow-passthrough: walkable two-step circular lighthouse rotunda dais
  towerGroup.add(rotundaFloorMesh);

  // 注册外阶 (+3.35m) 与主圆亭石台 (+3.50m) 精确 16 边形可行走面，玩家脚底 100% 严丝合缝贴合石台顶面！
  pushCircularWalkable(walkableRects, 'lbz_rotunda_step', cx, cz, 7.72, CLIFF_DECK_Y + rotundaStepH, 'stone_plaza');
  pushCircularWalkable(walkableRects, 'lbz_rotunda_floor', cx, cz, 7.12, CLIFF_DECK_Y + rotundaFloorH, 'stone_plaza');

  const detailLamps = [];
  const rotundaParts = [
    // 圆檐和栏杆与塔身共用同一套金属饰面。
    cylPart(6.85, 6.85, 0.32, 24, 0, 4.35, 0, steel),
    torusPart(6.82, 0.10, 6, 24, 0, 4.54, 0, titanium, [Math.PI * 0.5, 0, 0]),
    torusPart(6.65, 0.055, 4, 24, 0, 5.42, 0, steel, [Math.PI * 0.5, 0, 0]),
    cylPart(3.65, 3.92, 4.10, 20, 0, rotundaFloorH + 2.05, 0, steel),
    // 设备门的门柱、门楣和踏板
    boxPart(2.45, 0.14, 0.95, 0, rotundaFloorH + 0.07, 3.82, graphite),
    boxPart(0.32, 2.95, 0.42, -1.04, rotundaFloorH + 1.56, 3.74, steel),
    boxPart(0.32, 2.95, 0.42, 1.04, rotundaFloorH + 1.56, 3.74, steel),
    boxPart(0.38, 0.16, 0.48, -1.04, rotundaFloorH + 0.22, 3.74, graphite),
    boxPart(0.38, 0.16, 0.48, 1.04, rotundaFloorH + 0.22, 3.74, graphite),
    boxPart(0.38, 0.18, 0.48, -1.04, rotundaFloorH + 3.06, 3.74, graphite),
    boxPart(0.38, 0.18, 0.48, 1.04, rotundaFloorH + 3.06, 3.74, graphite),
    boxPart(2.62, 0.26, 0.58, 0, rotundaFloorH + 3.24, 3.76, steel),
    boxPart(2.74, 0.08, 0.64, 0, rotundaFloorH + 3.40, 3.76, titanium),
    // 金属双扇门、竖向把手和百叶
    boxPart(0.84, 2.52, 0.14, -0.44, rotundaFloorH + 1.40, 3.86, midnight),
    boxPart(0.84, 2.52, 0.14, 0.44, rotundaFloorH + 1.40, 3.86, midnight),
    boxPart(0.06, 2.52, 0.18, 0, rotundaFloorH + 1.40, 3.87, steel),
    boxPart(0.68, 0.72, 0.16, -0.44, rotundaFloorH + 0.68, 3.87, titanium),
    boxPart(0.68, 0.72, 0.16, 0.44, rotundaFloorH + 0.68, 3.87, titanium),
    cylPart(0.022, 0.022, 0.44, 6, -0.10, rotundaFloorH + 1.32, 3.98, titanium),
    cylPart(0.022, 0.022, 0.44, 6, 0.10, rotundaFloorH + 1.32, 3.98, titanium),
    // 门框两侧壁灯座
    boxPart(0.14, 0.34, 0.16, -1.06, rotundaFloorH + 2.08, 3.98, titanium),
    boxPart(0.14, 0.34, 0.16, 1.06, rotundaFloorH + 2.08, 3.98, titanium),
  ];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const rx = Math.cos(a) * 6.42;
    const rz = Math.sin(a) * 6.42;
    rotundaParts.push(
      sleeve(0.24, 0.28, 3.90, 10, rx, rotundaFloorH + 1.98, rz, steel),
      boxPart(0.62, 0.22, 0.62, rx, rotundaFloorH + 0.11, rz, graphite),
      boxPart(0.58, 0.22, 0.58, rx, 4.18, rz, graphite),
      sleeve(0.032, 0.036, 0.92, 6, Math.cos(a) * 6.65, 4.96, Math.sin(a) * 6.65, steel)
    );
    const ex = Math.cos(a),
      ez = Math.sin(a);
    const tint = ex < 0 ? 0xff519d : 0x53dfff;
    rotundaParts.push(
      sleeve(0.288, 0.302, 0.149, 10, rx, 0.589, rz, titanium),
      sleeve(0.289, 0.23, 0.252, 10, rx, 3.956, rz, graphite),
      boxPart(0.135, 2.696, 0.081, rx + 0.245 * ex, 2.26, rz + 0.245 * ez, graphite, [0, Math.PI / 2 - a, 0])
    );
    detailLamps.push(
      cylPart(0.291, 0.29, 0.061, 10, rx, 0.683, rz, tint),
      boxPart(0.055, 1.889, 0.047, rx + 0.282 * ex, 2.612, rz + 0.282 * ez, tint, [0, Math.PI / 2 - a, 0]),
      boxPart(0.054, 0.222, 0.047, rx + 0.282 * ex, 1.409, rz + 0.282 * ez, 0xb17aff, [0, Math.PI / 2 - a, 0])
    );
    obstacleBoxes.push({
      id: `lbz_lighthouse_rotunda_col_${i}`,
      lx: cx + rx,
      lz: cz + rz,
      halfW: 0.34,
      halfL: 0.34,
      yaw: 0,
      yMin: CLIFF_DECK_Y + rotundaFloorH,
      yMax: CLIFF_DECK_Y + 4.3,
      tag: 'rotunda_column',
    });
  }
  const rotundaMesh = new THREE.Mesh(mergePartsWithColors(rotundaParts, 'LighthouseAtrium'), mats.club.atrium);
  rotundaMesh.castShadow = true;
  rotundaMesh.receiveShadow = true;
  rotundaMesh.userData.obstacle = true;
  rotundaMesh.userData.extraObstacle = true;
  towerGroup.add(rotundaMesh);

  // Narrow beacons mark the sealed service entrance beneath the gallery.
  const signalParts = [
    ...detailLamps,
    torusPart(6.848, 0.061, 6, 48, 0, 4.267, 0, 0x45d7fc, [Math.PI / 2, 0, 0]),
    torusPart(6.578, 0.041, 6, 48, 0, 4.152, 0, 0xbb84ff, [Math.PI / 2, 0, 0]),
    boxPart(1.79, 0.074, 0.068, 0, rotundaFloorH + 2.896, 3.965, 0xa586fc),
  ];
  for (const side of [-1, 1]) {
    const color = side > 0 ? 0x54e5ff : 0xff5299;
    signalParts.push(
      boxPart(0.05, 2.12, 0.04, side * 0.745, rotundaFloorH + 1.44, 3.948, color),
      boxPart(0.052, 0.64, 0.052, side * 1.05, rotundaFloorH + 2.04, 4.088, color)
    );
    for (let j = 0; j < 3; j++)
      signalParts.push(
        boxPart(0.274, 0.052, 0.046, side * 0.363, rotundaFloorH + 1.28 + j * 0.16, 3.964, color, [
          0,
          0,
          side * 0.28,
        ])
      );
  }
  const signals = new THREE.Mesh(mergePartsWithColors(signalParts, 'BeaconLenses'), mats.glowVertexBasic);
  signals.userData.obstacle = false; // collision-allow-passthrough: inset LEDs fixed to the lighthouse drum and doorway
  signals.userData.skipAnimeOutline = true;
  towerGroup.add(signals);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rl = createSpot({ radius: 0.24, height: 0.34, cordLength: 0.45, color: 0xb584ff, mats });
    rl.position.set(Math.cos(a) * 5.2, 3.45, Math.sin(a) * 5.2);
    towerGroup.add(rl);
  }
  const lhPlaque = createSignBoardMesh(
    {
      width: 2.15,
      height: 0.56,
      thickness: 0.07,
      doubleSided: false,
      signConfig: {
        cacheKey: 'lbz_grand_lighthouse_22m_plaque_v2',
        width: 512,
        height: 150,
        style: 'river_sky',
        title: '北岬灯塔',
        subtitle: '柳江   /   22 米观景台',
      },
    },
    mats
  );
  lhPlaque.position.set(0, 3.62, 6.92);
  towerGroup.add(lhPlaque);

  const beacon = createNorthBeacon(towerGroup, mats);
  citadelGroup.add(towerGroup);
  group.add(citadelGroup);

  obstacleBoxes.push({
    id: 'lbz_grand_lighthouse_tower',
    lx: cx,
    lz: cz,
    halfW: 4.0,
    halfL: 4.0,
    yaw: 0,
    yMin: CLIFF_DECK_Y,
    yMax: CLIFF_DECK_Y + 23.0,
    tag: 'lighthouse_tower',
  });

  const balloon = createBauhiniaBalloon(group, mats);
  return { group, beacon, balloon };
}

// ---------------------------------------------------------------------------
// 7. 导出工厂：createBeachCabanasAndStage
// ---------------------------------------------------------------------------
export function createBeachCabanasAndStage({ mats: sharedMats = null } = {}) {
  const ownsMats = !sharedMats;
  const mats = sharedMats || createLuobozhouBarMaterials();

  const group = new THREE.Group();
  group.name = 'LuobozhouBeachCabanasAndStage';

  const walkableRects = [];
  const walkableRamps = [];
  const obstacleBoxes = [];
  const animatedFireBowls = [];
  const ownedExtraMats = [];
  const ownedExtraTextures = [];

  // 东岸卡座间保留 z=-15…-9 的过道直通水屋。
  const eastGroup = new THREE.Group();
  eastGroup.name = 'Zone3_EastLuxuryBeachClubStrip';
  const cabanaSpecs = EAST_BAYS;
  const builtCabanas = [];
  for (let i = 0; i < cabanaSpecs.length; i++) {
    const built = buildRiversideLounge(cabanaSpecs[i], i, mats, walkableRects, obstacleBoxes);
    eastGroup.add(built.group);
    builtCabanas.push(built);
  }
  for (let i = 1; i < builtCabanas.length - 1; i++) {
    eastGroup.add(createLightRail(builtCabanas[i].northHook, builtCabanas[i + 1].southHook, { bays: 11, mats }));
  }

  const eastDaybeds = [
    { x: 30.2, z: 4.5, yaw: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.turquoise },
    { x: 30.2, z: -3.5, yaw: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.coral },
    { x: 30.4, z: -22.5, yaw: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.turquoise },
    { x: 30.4, z: -31.0, yaw: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.coral },
    { x: 30.2, z: -46.5, yaw: -Math.PI * 0.5, col: LUOBOZHOU_PALETTE.turquoise },
    { x: 29.4, z: -61.0, yaw: -Math.PI * 0.45, col: LUOBOZHOU_PALETTE.coral },
  ];
  for (let i = 0; i < eastDaybeds.length; i++) {
    const db = eastDaybeds[i];
    const set = createLoungers({ width: 2.15, depth: 2.25, withParasol: true, accentColor: db.col, mats });
    set.position.set(db.x, SAND_Y, db.z);
    set.rotation.y = db.yaw;
    eastGroup.add(set);
    obstacleBoxes.push({ id: `lbz_east_daybed_${i}`, lx: db.x, lz: db.z, halfW: 1.22, halfL: 1.22, yaw: db.yaw, yMin: SAND_Y, yMax: SAND_Y + 0.95, tag: 'beach_daybed' });
  }
  eastGroup.add(buildBeachChampagneCart(21.5, -5.8, -0.35, mats, obstacleBoxes));
  group.add(eastGroup);

  // 2) Zone 4C：纯白木格栅杯垫记忆墙庭院
  const memoryWall = buildDriftwoodMemoryWall(mats, obstacleBoxes, animatedFireBowls);
  group.add(memoryWall.group);
  ownedExtraMats.push(...memoryWall.extraMats);
  if (memoryWall.extraTex) ownedExtraTextures.push(memoryWall.extraTex);

  // 3) Zone 4B：Savaya 11m 浅蜜金竹穹 × 水晶玻璃立方 DJ 剧场 × 纯白洞石圆形舞池
  const savaya = buildSavayaBambooDomeAndDancePlaza(mats, walkableRects, walkableRamps, obstacleBoxes, animatedFireBowls);
  group.add(savaya.group);

  // 4) Zone 4A：南北双纯白石灰岩下沉篝火卡座
  const bonfireSouth = buildSunkenBonfireLounge('south', -17.0, -9.0, 8.2, mats, walkableRects, obstacleBoxes);
  const bonfireNorth = buildSunkenBonfireLounge('north', -16.5, -64.0, 7.8, mats, walkableRects, obstacleBoxes);
  group.add(bonfireSouth.group, bonfireNorth.group);
  ownedExtraMats.push(...bonfireSouth.extraMats, ...bonfireNorth.extraMats);
  const bonfires = [bonfireSouth, bonfireNorth];

  // 5) Zone 5B：北西临江双人落日秋千
  const swing = buildOverWaterSunsetSwing(mats, walkableRects, walkableRamps, obstacleBoxes);
  group.add(swing.group);

  // 6) 北岬夜航灯塔、临江栈道与紫荆热气球
  const citadel = buildNorthCape(mats, walkableRects, walkableRamps, obstacleBoxes);
  group.add(citadel.group);

  const _sparkDummy = new THREE.Object3D();
  let curNightMix = 0;
  let curClayMode = false;

  function setNightMix(nightMix = 0) {
    curNightMix = THREE.MathUtils.clamp(Number(nightMix) || 0, 0, 1);
    if (ownsMats) mats.setNightMix(curNightMix);
    citadel.beacon.setNightMix(curNightMix);
    const fireScale = THREE.MathUtils.lerp(0.86, 1.24, curNightMix);
    for (let i = 0; i < bonfires.length; i++) bonfires[i].fireGroup.scale.set(1, fireScale, 1);
  }

  function setClayMode(isClay = false) {
    curClayMode = Boolean(isClay);
    if (ownsMats) mats.setClayMode(curClayMode);
    citadel.beacon.setClayMode(curClayMode);
    for (let i = 0; i < bonfires.length; i++) {
      bonfires[i].fireGroup.visible = !curClayMode;
      bonfires[i].sparkInst.visible = !curClayMode;
    }
  }

  function update(dt = 0.016, elapsed = 0, nightMix = curNightMix, beatState = null) {
    const nm = THREE.MathUtils.clamp(Number(nightMix ?? curNightMix) || 0, 0, 1);
    if (Math.abs(nm - curNightMix) > 0.002) setNightMix(nm);

    for (let i = 0; i < animatedFireBowls.length; i++) animatedFireBowls[i].update(elapsed);

    if (!curClayMode) {
      for (let b = 0; b < bonfires.length; b++) {
        const bf = bonfires[b];
        for (let i = 0; i < bf.flames.length; i++) {
          const f = bf.flames[i];
          const flick = Math.sin(elapsed * 7.8 + f.phase + b) * 0.14 + Math.cos(elapsed * 12.4 + f.phase * 1.7) * 0.08;
          f.mesh.scale.set(f.baseSx * (1.0 - flick * 0.25), f.baseSy * (1.0 + flick), f.baseSx * (1.0 - flick * 0.22));
          f.mesh.rotation.z = Math.sin(elapsed * 4.2 + f.phase) * 0.12;
        }
        for (let i = 0; i < bf.sparkSeeds.length; i++) {
          const sp = bf.sparkSeeds[i];
          const life = (elapsed * sp.speed + sp.offset) % 1.0;
          const a = sp.angle + life * 2.8;
          const r = sp.radius + life * 0.65;
          const sc = Math.sin(life * Math.PI) * (0.75 + curNightMix * 0.55);
          _sparkDummy.position.set(Math.cos(a) * r, life * 3.3, Math.sin(a) * r);
          _sparkDummy.rotation.set(elapsed * 2 + i, elapsed * 3, 0);
          _sparkDummy.scale.setScalar(Math.max(0.001, sc));
          _sparkDummy.updateMatrix();
          bf.sparkInst.setMatrixAt(i, _sparkDummy.matrix);
        }
        bf.sparkInst.instanceMatrix.needsUpdate = true;
      }
    }

    const kick = beatState ? THREE.MathUtils.clamp(Number(beatState.kickPulse) || 0, 0, 1) : 0;
    const drop = beatState ? THREE.MathUtils.clamp(Number(beatState.dropIntensity) || 0, 0, 1) : 0;
    const ttSpeed = 1 + drop * 1.15 + (beatState?.isBuildingUp ? 0.65 : 0);
    for (let i = 0; i < savaya.turntables.length; i++) {
      savaya.turntables[i].rotation.y = elapsed * (i === 0 ? 1.85 : -1.65) * ttSpeed;
    }
    if (savaya.haloRing) {
      const haloSc = 1 + Math.sin(elapsed * 2.2) * 0.018 + kick * 0.085 + drop * 0.12;
      savaya.haloRing.scale.set(haloSc, haloSc, 1 + kick * 0.14);
      savaya.haloRing.rotation.z = elapsed * (0.28 + drop * 0.9);
    }

    swing.swingPivot.rotation.z = Math.sin(elapsed * 1.18) * 0.135;

    if (ownsMats) mats.club.update(dt, elapsed, beatState);
    citadel.beacon.update(elapsed);
    citadel.balloon.update(elapsed);
  }

  function dispose() {
    for (let i = 0; i < ownedExtraMats.length; i++) ownedExtraMats[i].dispose();
    for (let i = 0; i < ownedExtraTextures.length; i++) ownedExtraTextures[i].dispose();
    if (ownsMats) mats.dispose();
    safeDisposeInstance(group);
  }

  setNightMix(0);

  return {
    group,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
    update,
    setNightMix,
    setClayMode,
    dispose,
  };
}
