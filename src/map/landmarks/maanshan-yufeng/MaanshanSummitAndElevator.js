import * as THREE from 'three';
import { addBench, mountRestSpots } from '../../RestSpots.js';
import {
  TIER1_DECK_Y, TEA_BAR_Y, AMPHI_Y_A, AMPHI_Y_B, AMPHI_Y_C, LINGYUN_FLOOR_Y,
  AMPHITHEATER, TERRACE_STAIRS,
} from './SummitTerraces.js';
import {
  resolveMaanshanYufengDatums,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  makeLocalFrame,
  pushBatteredBrickBox,
  pushKarstRock,
  ensureCCW,
} from './MaanshanYufengKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 马鞍山云端风景圣地 · 三层观景剧场 × 绝壁观光电梯 × 北门岭南广场
 * (`src/map/landmarks/maanshan-yufeng/MaanshanSummitAndElevator.js`)
 *
 * 五大标志性云端风景区：
 * 1. 升级北门迎宾广场 (`(-260, 1255)`) + 新中式青铜暖石磨砂玻璃观光电梯大厅 (`(-252.5, 1244.5)`) +
 *    层叠石花坛与「马鞍山公园 · 登顶看亮灯」迎宾石碑 + 北西绝壁嵌岩全景玻璃竖井塔 (`(-336, 1384)`)；
 * 2. 一层 178.6m 悬挑半圆形双层青绿玻璃观景台 (`(-290, 1424)`, R=11.8m) + 暖金轮廓灯带 +
 *    两台精雕铜钢观景望远镜 + 「马鞍山顶 · 178.6m 绝壁观景台」铭碑 + 西向无缝对接缆车换乘连廊 (`(-314, 1428)`)；
 * 3. 北沿绝壁标志性发光「爱在柳州」双心打卡门 (`(-273.5, 1424.5)`, yaw=0.22) + 4 张云端观景木长椅；
 * 4. 「云顶茶寮」柳州山顶油茶与手打紫荆柠檬茶玻璃木构茶室 (`(-258, 1432)`, y=178.8m) +
 *    悬挑江景木露台 + 3 组阳伞圆桌椅 + 暖琥珀爱迪生串灯（0 实时光源）+ 铜壶茶台；
 * 5. 二层马鞍山脊三阶弧形观灯木看台剧场 (`(-274, 1448)`, y=179.6..181.2m) +
 *    东南肩重檐翘角「凌云阁」观景大亭 (`(-256, 1455)`) + 19:30 观灯台石碑 (`(-280, 1426.5)`)；
 *    北向 270° 视野 100% 通透无遮挡，直望风情港音乐喷泉、文惠桥与地王大厦。
 */

function createMaterialCollectors(keys) {
  const map = {};
  for (const k of keys) {
    map[k] = createCollector();
  }
  return map;
}

function flushCollectors(group, collectors, materialLib, specs) {
  for (const spec of specs) {
    const col = collectors[spec.key];
    if (!col || col.isEmpty()) continue;
    const geo = col.toGeometry();
    if (!geo) continue;
    const mat = typeof spec.mat === 'string' ? materialLib.get(spec.mat) : spec.mat;
    const mesh = addMeshWithEdges(group, geo, mat, materialLib, {
      name: spec.name,
      castShadow: spec.castShadow !== false,
      receiveShadow: spec.receiveShadow !== false,
      edges: spec.edges !== false,
      softEdges: Boolean(spec.softEdges),
      edgeAngle: spec.edgeAngle ?? 26,
      renderOrder: spec.renderOrder,
      walkable: spec.walkable === true,
      obstacle: spec.obstacle === true,
      isThinBarrier: spec.isThinBarrier === true,
    });
    if (mesh && spec.skipAnimeOutline) {
      mesh.userData.skipAnimeOutline = true;
    }
  }
}

/**
 * 采样圆盘周边地形高程极值，用于保证陡坡基础深埋零悬空。
 */
function sampleFootprintElevation(sampleGround, cx, cz, radius, rings = 2, radialSamples = 8) {
  const centerY = sampleGround(cx, cz);
  let minY = centerY;
  let maxY = centerY;
  let sumY = centerY;
  let count = 1;
  for (let rIdx = 1; rIdx <= rings; rIdx++) {
    const r = (radius * rIdx) / rings;
    for (let i = 0; i < radialSamples; i++) {
      const ang = (i / radialSamples) * Math.PI * 2;
      const h = sampleGround(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r);
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      sumY += h;
      count++;
    }
  }
  return { centerY, minY, maxY, avgY: sumY / count };
}

/**
 * 生成正 N 边形 2D 轮廓环（+Y 俯视 CCW）。
 */
function makeRegularPolygonRing(cx, cz, radius, sides, yaw = 0) {
  const ring = [];
  const startAng = (sides % 2 === 0 ? Math.PI / sides : -Math.PI * 0.5) + yaw;
  for (let i = 0; i < sides; i++) {
    const ang = startAng - (i / sides) * Math.PI * 2;
    ring.push([cx + Math.cos(ang) * radius, cz + Math.sin(ang) * radius]);
  }
  return ensureCCW(ring);
}

/**
 * 在局部坐标系下压入实心多边形板块。
 */
function pushLocalExtrudedPolygon(collector, frame, localRing, y0, y1, opts = {}) {
  const worldRing = localRing.map(([lx, lz]) => frame.xz(lx, lz));
  collector.pushExtrudedPolygon(worldRing, y0, y1, opts);
}

/**
 * 将局部坐标系 `makeLocalFrame(cx, cz, frameYaw)` 的 `-Z` 朝向换算为玩家/镜头世界 `yaw`：
 * `PlayerController` 约定 `forward = (sin(yaw), cos(yaw))`，而局部 `-Z` 为 `(-sin(frameYaw), -cos(frameYaw))`，
 * 故朝向局部 `-Z`（北向百里柳江全景）的精确偏航角为 `atan2(-sin(frameYaw), -cos(frameYaw))`。
 */
function facingFromLocalNegZ(frameYaw) {
  return Math.atan2(-Math.sin(frameYaw), -Math.cos(frameYaw));
}

/**
 * 无共面闪面（Zero Z-fighting）的台间石步梯构建器：
 * - 连接两块已有平台（`y0 -> y1`）时仅生成中间 `N - 1` 级踏步，绝不生成与上下木/石平台同 `Y` 共面的顶/底踏板；
 * - 梯帮挡墙（cheek walls）与踏板留出 6mm 侧向错缝并在高端按 `cheekEndPullback` 回退，杜绝切入弧形木台边缘闪面。
 */
function buildFlushStairFlight(collector, opts) {
  if (!collector || !opts || !opts.start || !opts.end) return;
  const sx = opts.start[0];
  const sz = opts.start[1];
  const ex = opts.end[0];
  const ez = opts.end[1];
  const y0 = opts.y0;
  const y1 = opts.y1;
  const width = opts.width ?? 3.6;

  const dx = ex - sx;
  const dz = ez - sz;
  const runLen = Math.hypot(dx, dz);
  if (runLen < 0.05 || !Number.isFinite(y0) || !Number.isFinite(y1)) return;

  const totalRise = y1 - y0;
  const riserTarget = opts.riserHeight ?? 0.16;
  const riserCount = Math.max(
    2,
    opts.stepCount ?? Math.round(Math.abs(totalRise) / Math.max(0.08, riserTarget))
  );
  const drawSteps = riserCount - 1;

  const dirX = dx / runLen;
  const dirZ = dz / runLen;
  const yaw = Math.atan2(dirX, dirZ);
  const treadLen = runLen / drawSteps;
  const stepRise = totalRise / riserCount;
  const solidBase = opts.solidBase !== false;
  const minY = Math.min(y0, y1);
  const baseY = opts.baseY !== undefined ? opts.baseY : minY - 0.15;
  const slabThickness = opts.slabThickness ?? 0.36;

  for (let i = 0; i < drawSteps; i++) {
    const uMid = (i + 0.5) / drawSteps;
    const cx = sx + dx * uMid;
    const cz = sz + dz * uMid;
    const topY = y0 + stepRise * (i + 1);
    const botY = solidBase ? baseY : Math.min(topY - slabThickness, y0 + stepRise * i - slabThickness * 0.6);
    const h = Math.max(0.05, topY - botY);
    collector.pushBox(cx, botY + h * 0.5, cz, width, h, Math.max(0.06, treadLen - 0.002), yaw);
  }

  const cheekW = opts.cheekWidth ?? 0;
  if (cheekW > 0.02) {
    const cheekH = opts.cheekHeight ?? 0.24;
    const startInset = Math.max(0, opts.cheekStartInset ?? 0.02);
    const endPullback = Math.max(0, opts.cheekEndPullback ?? 0.06);
    const effRun = runLen - startInset - endPullback;
    if (effRun > 0.08) {
      const rightX = -dirZ;
      const rightZ = dirX;
      const cheekTread = effRun / drawSteps;
      for (const side of [-1, 1]) {
        const off = side * (width * 0.5 + 0.006 + cheekW * 0.5);
        for (let i = 0; i < drawSteps; i++) {
          const distAlong = startInset + (i + 0.5) * cheekTread;
          const cx = sx + dirX * distAlong + rightX * off;
          const cz = sz + dirZ * distAlong + rightZ * off;
          const topY = y0 + stepRise * (i + 1) + cheekH;
          const botY = solidBase ? baseY : y0 + stepRise * i - slabThickness * 0.5;
          const h = Math.max(0.08, topY - botY);
          collector.pushBox(cx, botY + h * 0.5, cz, cheekW, h, Math.max(0.06, cheekTread - 0.002), yaw);
        }
      }
    }
  }
}

/**
 * 构建饱满 3D 传统大红灯笼（挂绳 + 金盖 + 红灯腹 + 金底穗）。
 */
function pushLantern(redCol, goldCol, metalCol, x, topY, z, radius = 0.24, dropH = 0.58) {
  if (metalCol) {
    metalCol.pushCylinder(x, topY - dropH * 0.24, z, 0.018, 0.018, dropH * 0.24, 6);
  }
  const bodyTop = topY - dropH * 0.24;
  const bodyH = radius * 1.48;
  const bodyBot = bodyTop - bodyH;
  if (goldCol) {
    goldCol.pushCylinder(x, bodyTop - 0.04, z, radius * 0.54, radius * 0.42, 0.07, 10);
    goldCol.pushCylinder(x, bodyBot - 0.05, z, radius * 0.36, radius * 0.50, 0.07, 10);
    goldCol.pushCylinder(x, bodyBot - 0.24, z, 0.028, 0.048, 0.20, 8);
  }
  if (redCol) {
    const h1 = bodyH * 0.26;
    const h2 = bodyH * 0.48;
    const h3 = bodyH * 0.26;
    redCol.pushCylinder(x, bodyBot, z, radius * 0.52, radius * 0.94, h1, 10);
    redCol.pushCylinder(x, bodyBot + h1, z, radius * 0.94, radius * 0.94, h2, 10);
    redCol.pushCylinder(x, bodyBot + h1 + h2, z, radius * 0.94, radius * 0.52, h3, 10);
  }
}

/**
 * 构建 3D 攒尖亭顶宝顶葫芦（金顶）。
 */
function pushPagodaFinial(goldCol, cx, baseY, cz, scale = 1.0) {
  if (!goldCol) return;
  const s = scale;
  goldCol.pushCylinder(cx, baseY, cz, 0.34 * s, 0.26 * s, 0.16 * s, 10);
  goldCol.pushCylinder(cx, baseY + 0.16 * s, cz, 0.24 * s, 0.30 * s, 0.22 * s, 10);
  goldCol.pushCylinder(cx, baseY + 0.38 * s, cz, 0.30 * s, 0.14 * s, 0.24 * s, 10);
  goldCol.pushCylinder(cx, baseY + 0.62 * s, cz, 0.12 * s, 0.20 * s, 0.16 * s, 10);
  goldCol.pushCylinder(cx, baseY + 0.78 * s, cz, 0.20 * s, 0.03 * s, 0.34 * s, 10);
}

/**
 * 构建精巧爱迪生梨形暖光灯珠（纯 3D 多段棱柱，0 实时光源、0 球体泥团）。
 */
function pushEdisonBulb(bulbCol, wireCol, x, yTop, z, radius = 0.082) {
  if (wireCol) {
    wireCol.pushCylinder(x, yTop - 0.16, z, 0.012, 0.012, 0.16, 6);
    wireCol.pushCylinder(x, yTop - 0.21, z, 0.034, 0.028, 0.05, 8);
  }
  if (bulbCol) {
    const bTop = yTop - 0.21;
    bulbCol.pushCylinder(x, bTop - 0.06, z, radius * 0.85, radius * 0.42, 0.06, 8);
    bulbCol.pushCylinder(x, bTop - 0.14, z, radius, radius * 0.85, 0.08, 8);
    bulbCol.pushCylinder(x, bTop - 0.19, z, radius * 0.32, radius, 0.05, 8);
  }
}

/**
 * 在石花坛中构建层次轻盈的动漫风格叶片丛（薄折面叶瓣，杜绝球状泥团树）。
 */
function pushPlanterLeafCluster(leafCol, cx, baseY, cz, scale = 1.0, seed = 1) {
  if (!leafCol) return;
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + seed * 0.61;
    const tilt = 0.42 + ((i * 37 + seed * 17) % 10) * 0.035;
    const len = (0.62 + ((i * 23 + seed) % 5) * 0.09) * scale;
    const w = 0.16 * scale;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const px = -dz;
    const pz = dx;
    const p0 = [cx + dx * 0.08 * scale, baseY, cz + dz * 0.08 * scale];
    const pMidL = [
      cx + dx * len * 0.56 + px * w,
      baseY + Math.cos(tilt) * len * 0.62,
      cz + dz * len * 0.56 + pz * w,
    ];
    const pMidR = [
      cx + dx * len * 0.56 - px * w,
      baseY + Math.cos(tilt) * len * 0.62,
      cz + dz * len * 0.56 - pz * w,
    ];
    const pTip = [
      cx + dx * len * 1.05,
      baseY + Math.cos(tilt) * len * 0.84,
      cz + dz * len * 1.05,
    ];
    // 双面微厚折叶，正反皆可受光
    leafCol.pushTri(p0, pMidR, pTip);
    leafCol.pushTri(p0, pTip, pMidL);
    leafCol.pushTri(p0, pTip, pMidR);
    leafCol.pushTri(p0, pMidL, pTip);
  }
}

/**
 * 高清 Canvas 2D 新中式 / 复古吉卜力风景区铭牌纹理生成器（0 系统 Emoji）。
 */
function makeScenicPlaqueTexture({
  title,
  subtitle = '',
  style = 'neoBronze',
  width = 768,
  height = 224,
}) {
  const surf = createScaledCanvas2D(width, height);
  if (!surf) return null;
  const { canvas: c, ctx } = surf;

  const themes = {
    neoBronze: {
      bgTop: '#1d2428',
      bgBot: '#13191c',
      borderOuter: '#d9b05f',
      borderInner: 'rgba(232, 198, 126, 0.55)',
      accentBar: '#d59f54',
      titleColor: '#faf0da',
      subColor: '#e9c87a',
      cornerMark: '#e2b969',
    },
    limestoneCarved: {
      bgTop: '#efe7d5',
      bgBot: '#e2d7c1',
      borderOuter: '#4c463c',
      borderInner: '#8a7a62',
      accentBar: '#8c693a',
      titleColor: '#252c2b',
      subColor: '#55493a',
      cornerMark: '#7d623c',
    },
    cedarTeaBar: {
      bgTop: '#442b1d',
      bgBot: '#2e1c13',
      borderOuter: '#e5bc6a',
      borderInner: 'rgba(242, 212, 146, 0.48)',
      accentBar: '#d59f54',
      titleColor: '#fff5df',
      subColor: '#f3d184',
      cornerMark: '#ebca7d',
    },
    lingnanIndigo: {
      bgTop: '#213748',
      bgBot: '#152532',
      borderOuter: '#e6bd64',
      borderInner: 'rgba(240, 206, 128, 0.55)',
      accentBar: '#e6bd64',
      titleColor: '#fbe198',
      subColor: '#f2e4c2',
      cornerMark: '#f0ca76',
    },
    bauhiniaHeart: {
      bgTop: '#3c1e30',
      bgBot: '#271321',
      borderOuter: '#f5a5c8',
      borderInner: 'rgba(246, 210, 146, 0.65)',
      accentBar: '#f59ec4',
      titleColor: '#fff4f8',
      subColor: '#f7c5dc',
      cornerMark: '#efd08a',
    },
  };
  const th = themes[style] || themes.neoBronze;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, th.bgTop);
  grad.addColorStop(1, th.bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 细微石纹/木纹水平层次
  ctx.fillStyle = style === 'limestoneCarved' ? 'rgba(110, 96, 76, 0.045)' : 'rgba(255, 240, 210, 0.03)';
  for (let y = 12; y < height; y += 16) {
    ctx.fillRect(0, y, width, 4);
  }

  // 上下装饰金边
  ctx.fillStyle = th.accentBar;
  ctx.fillRect(0, 0, width, 8);
  ctx.fillRect(0, height - 8, width, 8);

  // 新中式双回纹框线
  ctx.strokeStyle = th.borderOuter;
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 16, width - 28, height - 32);
  ctx.strokeStyle = th.borderInner;
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 26, width - 48, height - 52);

  // 四角新中式云角折线
  const cm = 22;
  ctx.strokeStyle = th.cornerMark;
  ctx.lineWidth = 3;
  const corners = [
    [24, 26, 1, 1],
    [width - 24, 26, -1, 1],
    [24, height - 26, 1, -1],
    [width - 24, height - 26, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * cm, cy);
    ctx.lineTo(cx + sx * cm, cy + sy * 10);
    ctx.lineTo(cx + sx * 10, cy + sy * 10);
    ctx.lineTo(cx + sx * 10, cy + sy * cm);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (subtitle) {
    const titleSize = title.length > 12 ? 42 : 50;
    ctx.fillStyle = th.titleColor;
    ctx.font = `700 ${titleSize}px "Songti SC", "STSong", "PingFang SC", "Microsoft YaHei", serif`;
    ctx.fillText(title, width * 0.5, height * 0.39);

    // 精致水平分隔细线
    ctx.strokeStyle = th.borderInner;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(width * 0.20, height * 0.57);
    ctx.lineTo(width * 0.80, height * 0.57);
    ctx.stroke();

    const subSize = subtitle.length > 22 ? 24 : 28;
    ctx.fillStyle = th.subColor;
    ctx.font = `600 ${subSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    ctx.fillText(subtitle, width * 0.5, height * 0.74);
  } else {
    ctx.fillStyle = th.titleColor;
    ctx.font = `700 60px "Songti SC", "STSong", "PingFang SC", "Microsoft YaHei", serif`;
    ctx.fillText(title, width * 0.5, height * 0.51);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/**
 * 将带 YXZ 欧拉旋转的实体方框压入收集器（供铭牌背框合批降 Draw Calls）。
 */
function pushTransformedBox(col, cx, cy, cz, sx, sy, sz, yaw = 0, pitch = 0) {
  if (!col) return;
  if (Math.abs(pitch) < 1e-6) {
    col.pushBox(cx, cy, cz, sx, sy, sz, yaw);
    return;
  }
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
  const m = new THREE.Matrix4().makeRotationFromEuler(euler);
  const v = new THREE.Vector3();
  const pt = (lx, ly, lz) => {
    v.set(lx, ly, lz).applyMatrix4(m);
    return [cx + v.x, cy + v.y, cz + v.z];
  };
  const p000 = pt(-hx, -hy, -hz);
  const p100 = pt(hx, -hy, -hz);
  const p110 = pt(hx, hy, -hz);
  const p010 = pt(-hx, hy, -hz);
  const p001 = pt(-hx, -hy, hz);
  const p101 = pt(hx, -hy, hz);
  const p111 = pt(hx, hy, hz);
  const p011 = pt(-hx, hy, hz);
  col.pushQuad(p010, p011, p111, p110);
  col.pushQuad(p000, p100, p101, p001);
  col.pushQuad(p001, p101, p111, p011);
  col.pushQuad(p100, p000, p010, p110);
  col.pushQuad(p101, p100, p110, p111);
  col.pushQuad(p000, p001, p011, p010);
}

/**
 * 构建单 Mesh 双面/单面精致动漫材质招牌（背框合批进共享收集器，双面图文合为 1 Mesh，大幅节省 Draw Calls）。
 */
function addScenicSignPlaque(parent, materialLib, opts) {
  const {
    name,
    w,
    h,
    d = 0.14,
    tex,
    x,
    y,
    z,
    yaw = 0,
    pitch = 0,
    doubleSided = true,
    frameCol = null,
    frameMat = null,
    dayEmissive = 0.22,
    nightEmissive = 0.92,
    obstacle = false,
    isThinBarrier = false,
  } = opts;

  if (frameCol) {
    pushTransformedBox(frameCol, x, y, z, w + 0.14, h + 0.14, d, yaw, pitch);
  } else {
    const backingMat = frameMat || materialLib.get('fqMetalDark');
    const backingMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.14, d), backingMat);
    backingMesh.name = `${name || 'Maanshan_ScenicPlaque'}_Frame`;
    backingMesh.position.set(x, y, z);
    backingMesh.rotation.order = 'YXZ';
    backingMesh.rotation.y = yaw;
    backingMesh.rotation.x = pitch;
    backingMesh.castShadow = true;
    backingMesh.receiveShadow = true;
    backingMesh.userData.walkable = false;
    backingMesh.userData.obstacle = Boolean(obstacle);
    if (isThinBarrier && obstacle) backingMesh.userData.isThinBarrier = true;
    parent.add(backingMesh);
  }

  let faceMat = null;
  let faceMesh = null;
  if (tex) {
    faceMat = materialLib.createAnimeToonMaterial(0xffffff, {
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: dayEmissive,
      nightEmissiveIntensity: nightEmissive,
      clayColor: 0xe6e0d4,
    });
    const hw = w * 0.5;
    const hh = h * 0.5;
    const zf = d * 0.5 + 0.014;
    const pos = [
      -hw, -hh, zf,
       hw, -hh, zf,
       hw,  hh, zf,
      -hw,  hh, zf,
    ];
    const norm = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    const uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    const idx = [0, 1, 2, 0, 2, 3];
    if (doubleSided) {
      const zb = -zf;
      pos.push(
         hw, -hh, zb,
        -hw, -hh, zb,
        -hw,  hh, zb,
         hw,  hh, zb
      );
      norm.push(0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(4, 5, 6, 4, 6, 7);
    }
    const faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    faceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    faceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    faceGeo.setIndex(idx);
    faceGeo.computeBoundingBox();
    faceGeo.computeBoundingSphere();

    faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.name = name || 'Maanshan_ScenicPlaque';
    faceMesh.position.set(x, y, z);
    faceMesh.rotation.order = 'YXZ';
    faceMesh.rotation.y = yaw;
    faceMesh.rotation.x = pitch;
    faceMesh.castShadow = false;
    faceMesh.receiveShadow = false;
    faceMesh.userData.walkable = false;
    faceMesh.userData.obstacle = false;
    faceMesh.userData.skipAnimeOutline = true;
    parent.add(faceMesh);
  }

  return { mesh: faceMesh, faceMat };
}

/**
 * 构建精雕铜钢双筒观景望远镜（底座法兰 + 立柱 + 投币环 + 黄铜俯仰叉架 + 双筒镜身 + 物镜遮光罩）。
 */
function pushSightseeingTelescope(col, wx, deckY, wz, yaw) {
  const frame = makeLocalFrame(wx, wz, yaw);
  // 圆形阶梯铸钢底座与锥柱（thinMetalRail -> obstacle=true, isThinBarrier=true）
  frame.cyl(col.thinMetalRail, 0, deckY, 0, 0.30, 0.26, 0.08, 12);
  frame.cyl(col.thinMetalRail, 0, deckY + 0.08, 0, 0.16, 0.11, 0.24, 12);
  frame.cyl(col.thinMetalRail, 0, deckY + 0.32, 0, 0.085, 0.072, 0.94, 10);
  // 投币控制箱体
  frame.box(col.thinMetalRail, 0, deckY + 0.88, 0.06, 0.20, 0.24, 0.16);
  // 黄铜旋转承座与 U 型叉臂（整体高于 1.22m 安全护栏，视觉上舒展凌空俯瞰柳江）
  frame.cyl(col.thinBrass, 0, deckY + 1.26, 0, 0.095, 0.085, 0.08, 10);
  frame.box(col.thinBrass, 0, deckY + 1.34, 0, 0.30, 0.05, 0.10);
  frame.box(col.thinBrass, -0.14, deckY + 1.45, 0, 0.045, 0.20, 0.08);
  frame.box(col.thinBrass, 0.14, deckY + 1.45, 0, 0.045, 0.20, 0.08);

  // 双筒望远镜身（沿局部 -Z 朝北微俯 5° 俯瞰柳江与城景）
  const pivotY = deckY + 1.53;
  const barrelPitch = -0.08;
  const dirZ = -Math.cos(barrelPitch);
  const dirY = Math.sin(barrelPitch);
  for (const sx of [-0.085, 0.085]) {
    const pBack = frame.pt(sx, pivotY - dirY * 0.18, -dirZ * 0.18);
    const pMid = frame.pt(sx, pivotY + dirY * 0.18, dirZ * 0.18);
    const pFront = frame.pt(sx, pivotY + dirY * 0.36, dirZ * 0.36);
    col.thinBrass.pushTube(pBack, pMid, 0.052, 10);
    col.thinMetalRail.pushTube(pMid, pFront, 0.064, 10);
    // 黄铜物镜收口金环与护眼目镜
    const pHood = frame.pt(sx, pivotY + dirY * 0.41, dirZ * 0.41);
    col.thinBrass.pushTube(pFront, pHood, 0.069, 10);
    const pEye = frame.pt(sx, pivotY - dirY * 0.24, -dirZ * 0.24);
    col.thinMetalRail.pushTube(pBack, pEye, 0.034, 8);
  }
  // 镜桥中央连梁与调焦旋钮
  frame.box(col.thinBrass, 0, pivotY, -0.02, 0.22, 0.06, 0.14);
  frame.cyl(col.thinBrass, 0, pivotY + 0.03, 0.02, 0.032, 0.032, 0.06, 8);
}

/**
 * 构建云端观景暖木长椅（暗青铜腿架 + 暖杉木条坐板 + 微倾靠背 + 座下暖金暗灯带）。
 */
function pushWoodViewingBench(col, cx, deckY, cz, yaw, length = 2.2) {
  const frame = makeLocalFrame(cx, cz, yaw);
  const halfL = length * 0.5;
  // 3 组暗青铜椅腿与扶手支架
  for (const lx of [-halfL + 0.18, 0, halfL - 0.18]) {
    frame.box(col.thinMetalRail, lx, deckY + 0.21, -0.18, 0.06, 0.42, 0.06);
    frame.box(col.thinMetalRail, lx, deckY + 0.21, 0.20, 0.06, 0.42, 0.06);
    frame.box(col.thinMetalRail, lx, deckY + 0.40, 0.01, 0.06, 0.05, 0.44);
    // 微后仰靠背钢臂
    const [bx0, by0, bz0] = frame.pt(lx, deckY + 0.42, 0.20);
    const [bx1, by1, bz1] = frame.pt(lx, deckY + 0.88, 0.32);
    col.thinMetalRail.pushStrut([bx0, by0, bz0], [bx1, by1, bz1], 0.05, 0.05);
  }
  // 两侧精致扶手
  for (const sx of [-1, 1]) {
    const ax = sx * (halfL - 0.14);
    frame.box(col.thinMetalRail, ax, deckY + 0.54, -0.16, 0.05, 0.24, 0.05);
    frame.box(col.thinWoodFurn, ax, deckY + 0.65, 0.05, 0.08, 0.045, 0.48);
  }
  // 3 条暖杉木坐板条（微留缝隙，精致手工木构质感）
  for (const lz of [-0.15, 0.0, 0.15]) {
    frame.box(col.thinWoodFurn, 0, deckY + 0.45, lz, length, 0.05, 0.12);
  }
  // 2 条微倾靠背暖杉木条
  frame.box(col.thinWoodFurn, 0, deckY + 0.68, 0.26, length, 0.12, 0.045);
  frame.box(col.thinWoodFurn, 0, deckY + 0.84, 0.30, length, 0.12, 0.045);
  // 座底暖金氛围灯带（0 实时光源）
  if (col.goldenContour) {
    col.goldenContour.pushTube(
      frame.pt(-halfL + 0.12, deckY + 0.38, -0.16),
      frame.pt(halfL - 0.12, deckY + 0.38, -0.16),
      0.024,
      6
    );
  }
}

/**
 * 构建云顶茶寮江景圆桌 + 象牙白遮阳阳伞 + 2 把朝江木椅（含桌上柠檬茶杯细节）。
 */
function pushCafeTableParasolSet(col, cx, deckY, cz, yaw) {
  const frame = makeLocalFrame(cx, cz, yaw);
  // 暗青铜加重圆座 + 细柱 + 暖木圆桌面
  frame.cyl(col.thinMetalRail, 0, deckY, 0, 0.28, 0.22, 0.05, 12);
  frame.cyl(col.thinMetalRail, 0, deckY + 0.05, 0, 0.045, 0.045, 0.68, 8);
  frame.cyl(col.thinWoodFurn, 0, deckY + 0.73, 0, 0.56, 0.58, 0.055, 16);
  // 桌面两只手打紫荆柠檬茶杯与小茶盘
  frame.cyl(col.thinBrass, 0.22, deckY + 0.785, -0.14, 0.12, 0.13, 0.02, 10);
  frame.cyl(col.teaCup, 0.18, deckY + 0.805, -0.16, 0.04, 0.052, 0.13, 8);
  frame.cyl(col.teaCup, -0.22, deckY + 0.785, 0.12, 0.04, 0.052, 0.13, 8);

  // 阳伞黄铜中柱与优雅 8 瓣米白伞面（顶蓬位于 y+2.18..2.56m，不阻挡通行）
  frame.cyl(col.thinBrass, 0, deckY + 0.78, 0, 0.026, 0.024, 1.72, 8);
  const canopyBaseY = deckY + 2.16;
  const canopyPeakY = deckY + 2.54;
  const canopyR = 1.28;
  const ribs = 8;
  const apex = frame.pt(0, canopyPeakY, 0);
  const rimPts = [];
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2 + 0.2;
    rimPts.push(frame.pt(Math.cos(a) * canopyR, canopyBaseY, Math.sin(a) * canopyR));
  }
  for (let i = 0; i < ribs; i++) {
    const j = (i + 1) % ribs;
    const pA = rimPts[i];
    const pB = rimPts[j];
    const pAIn = [pA[0], pA[1] - 0.045, pA[2]];
    const pBIn = [pB[0], pB[1] - 0.045, pB[2]];
    const apexIn = [apex[0], apex[1] - 0.045, apex[2]];
    // 双面实心伞瓣与悬垂边沿
    col.roofCanopyWhite.pushTri(apex, pB, pA);
    col.roofCanopyWhite.pushTri(apexIn, pAIn, pBIn);
    col.roofCanopyWhite.pushQuad(pA, pB, pBIn, pAIn);
    // 伞骨细撑
    col.decorOverheadMetal.pushTube(frame.pt(0, deckY + 2.02, 0), pAIn, 0.014, 5);
  }
  frame.cyl(col.roofGold, 0, canopyPeakY, 0, 0.055, 0.015, 0.14, 8);

  // 两把面向北侧百里柳江的暖木咖啡椅（坐于圆桌两侧偏南，靠背位于南侧 +Z，正面朝北 -Z 零遮挡望江！）
  const chairSpecs = [
    { lx: -0.78, lz: 0.22, localYaw: -0.10 },
    { lx: 0.78, lz: 0.22, localYaw: 0.10 },
  ];
  for (const ch of chairSpecs) {
    const [wx, wz] = frame.xz(ch.lx, ch.lz);
    const cf = makeLocalFrame(wx, wz, yaw + ch.localYaw);
    for (const sx of [-0.19, 0.19]) {
      for (const sz of [-0.18, 0.18]) {
        cf.box(col.thinMetalRail, sx, deckY + 0.22, sz, 0.036, 0.44, 0.036);
      }
    }
    cf.box(col.thinWoodFurn, 0, deckY + 0.45, 0, 0.44, 0.045, 0.42);
    for (const sx of [-0.19, 0.19]) {
      cf.box(col.thinMetalRail, sx, deckY + 0.65, 0.19, 0.036, 0.40, 0.036);
    }
    cf.box(col.thinWoodFurn, 0, deckY + 0.78, 0.19, 0.44, 0.16, 0.04);
  }
}

/**
 * 构建通用 100% 实心传统飞檐观景亭（严格分离 walkable 地坪台阶 / obstacle 实体台基柱网 / isThinBarrier 栏杆石桌 / 非阻塞屋顶）。
 */
function buildTraditionalPavilion(col, datums, cfg) {
  const {
    cx,
    cz,
    floorY,
    baseY,
    sides = 6,
    plinthR = 4.4,
    colR = 3.1,
    colH = 3.25,
    roofSpan = 7.8,
    roofH = 2.65,
    roofCollector = col.roofGlazedOrange,
    ridgeCollector = col.roofGold,
    yaw = 0,
    entrySide = 0,
    doubleTier = false,
    skipAutoStairs = false,
    addNightContour = false,
  } = cfg;

  // 1) 深埋收分青石基座（solidStoneDark/Warm -> obstacle=true）与平整可通行亭台地坪（walkStoneLight -> walkable=true）
  const botRing = makeRegularPolygonRing(cx, cz, plinthR * 1.12, sides, yaw);
  const topRing = makeRegularPolygonRing(cx, cz, plinthR, sides, yaw);
  const upperRing = makeRegularPolygonRing(cx, cz, plinthR * 0.94, sides, yaw);

  col.solidStoneDark.pushPrism(botRing, baseY, topRing, floorY - 0.34);
  col.solidStoneWarm.pushExtrudedPolygon(topRing, floorY - 0.34, floorY - 0.14);
  col.walkStoneLight.pushExtrudedPolygon(upperRing, floorY - 0.14, floorY);

  // 2) 亭身柱网（实心石鼓柱础 + 朱红圆柱 -> obstacle=true）
  const startAng = (sides % 2 === 0 ? Math.PI / sides : -Math.PI * 0.5) + yaw;
  const colPts = [];
  for (let i = 0; i < sides; i++) {
    const ang = startAng - (i / sides) * Math.PI * 2;
    const px = cx + Math.cos(ang) * colR;
    const pz = cz + Math.sin(ang) * colR;
    colPts.push([px, pz, ang]);

    col.solidStoneLight.pushCylinder(px, floorY, pz, 0.30, 0.25, 0.22, 10);
    col.solidStoneWarm.pushCylinder(px, floorY + 0.22, pz, 0.24, 0.20, 0.10, 10);
    col.solidTimberRed.pushCylinder(px, floorY + 0.32, pz, 0.175, 0.16, colH - 0.32, 10);
    col.roofTimberRed.pushBox(px, floorY + colH + 0.06, pz, 0.44, 0.20, 0.44, -ang);
  }

  // 圈梁（高空非阻塞）+ 美人靠坐凳栏杆（thinBarrier）
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a = colPts[i];
    const b = colPts[j];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const edgeYaw = Math.atan2(b[0] - a[0], b[1] - a[1]);

    col.roofTimberRed.pushBox(mx, floorY + colH - 0.12, mz, 0.24, 0.26, span, edgeYaw);
    col.roofTimberDark.pushBox(mx, floorY + colH - 0.42, mz, 0.16, 0.14, span - 0.24, edgeYaw);
    col.roofGold.pushBox(mx, floorY + colH - 0.28, mz, 0.08, 0.08, span - 0.36, edgeYaw);

    if (i !== entrySide) {
      const inward = Math.atan2(cx - mx, cz - mz);
      addBench(col, mx + Math.sin(inward) * 0.17, floorY + 0.52, mz + Math.cos(inward) * 0.17,
        inward, span - 0.62, '山亭美人靠', { front: true });
      col.thinTimberRed.pushBox(mx, floorY + 0.48, mz, 0.44, 0.08, span - 0.30, edgeYaw);
      col.thinTimberDark.pushBox(mx, floorY + 0.24, mz, 0.32, 0.46, 0.14, edgeYaw);
      col.thinTimberRed.pushBox(mx, floorY + 0.92, mz, 0.10, 0.08, span - 0.26, edgeYaw);
      col.thinTimberDark.pushBox(mx, floorY + 0.70, mz, 0.08, 0.34, span - 0.42, edgeYaw);
    }
  }

  // 亭心石桌（thinBarrier）与悬挂大红灯笼（高空非阻塞）
  col.thinStoneLow.pushCylinder(cx, floorY, cz, 0.30, 0.24, 0.62, 10);
  col.thinStoneLow.pushCylinder(cx, floorY + 0.62, cz, 0.64, 0.66, 0.10, 12);
  pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, cx, floorY + colH + 0.10, cz, 0.22, 0.56);

  // 3) 100% 实心双面翘角飞檐屋顶（高空非阻塞）
  const eaveY = floorY + colH + 0.02;
  if (!doubleTier) {
    pushSolidUpturnedRoof(roofCollector, cx, cz, roofSpan, roofSpan, eaveY, 0, 0, roofH, yaw, {
      sides,
      cornerLift: 0.68,
      cornerFlare: 0.42,
      thickness: 0.24,
      curveSteps: 4,
      edgeSubdiv: 4,
      curvePower: 1.42,
      ridgeCollector,
      ridgeSize: 0.16,
    });
    pushPagodaFinial(col.roofGold, cx, eaveY + roofH + 0.20, cz, 1.05);
  } else {
    const lowerTopSpan = roofSpan * 0.52;
    const lowerH = roofH * 0.54;
    pushSolidUpturnedRoof(
      roofCollector,
      cx,
      cz,
      roofSpan,
      roofSpan,
      eaveY,
      lowerTopSpan,
      lowerTopSpan,
      lowerH,
      yaw,
      {
        sides,
        cornerLift: 0.72,
        cornerFlare: 0.45,
        thickness: 0.24,
        curveSteps: 3,
        edgeSubdiv: 4,
        curvePower: 1.38,
        capTop: true,
        ridgeCollector,
        ridgeSize: 0.17,
      }
    );

    const drumY0 = eaveY + lowerH + 0.12;
    const drumH = 1.48;
    const drumRing = makeRegularPolygonRing(cx, cz, lowerTopSpan * 0.43, sides, yaw);
    col.roofTimberRed.pushExtrudedPolygon(drumRing, drumY0, drumY0 + drumH);
    const drumTrimRing = makeRegularPolygonRing(cx, cz, lowerTopSpan * 0.46, sides, yaw);
    col.roofGold.pushExtrudedPolygon(drumTrimRing, drumY0 + drumH - 0.16, drumY0 + drumH);

    const upperSpan = roofSpan * 0.68;
    const upperEaveY = drumY0 + drumH - 0.04;
    const upperH = roofH * 0.86;
    pushSolidUpturnedRoof(roofCollector, cx, cz, upperSpan, upperSpan, upperEaveY, 0, 0, upperH, yaw, {
      sides,
      cornerLift: 0.76,
      cornerFlare: 0.46,
      thickness: 0.24,
      curveSteps: 4,
      edgeSubdiv: 4,
      curvePower: 1.46,
      ridgeCollector,
      ridgeSize: 0.16,
    });
    pushPagodaFinial(col.roofGold, cx, upperEaveY + upperH + 0.20, cz, 1.25);

    // 重檐下沿对称挂大红灯笼
    for (let i = 0; i < sides; i++) {
      const p = colPts[i];
      const dx = p[0] - cx;
      const dz = p[1] - cz;
      const dLen = Math.hypot(dx, dz) || 1;
      const lx = cx + (dx / dLen) * (colR + 0.72);
      const lz = cz + (dz / dLen) * (colR + 0.72);
      pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, lx, eaveY + 0.04, lz, 0.19, 0.48);
    }
  }

  // 飞檐暖金建筑夜景轮廓灯带（含檐口与脊线勾边，0 实时光源）
  if (addNightContour && col.goldenContour) {
    const eaveRing = makeRegularPolygonRing(cx, cz, roofSpan * 0.52, sides, yaw);
    const ey = floorY + colH + 0.08;
    for (let i = 0; i < eaveRing.length; i++) {
      const a = eaveRing[i];
      const b = eaveRing[(i + 1) % eaveRing.length];
      col.goldenContour.pushTube([a[0], ey, a[1]], [b[0], ey, b[1]], 0.10, 6);
    }
    if (doubleTier) {
      const upperEy = ey + roofH * 0.54 + 1.56;
      const upperRing = makeRegularPolygonRing(cx, cz, roofSpan * 0.36, sides, yaw);
      const apexPt = [cx, upperEy + roofH * 0.86 + 0.15, cz];
      for (let i = 0; i < upperRing.length; i++) {
        const a = upperRing[i];
        const b = upperRing[(i + 1) % upperRing.length];
        col.goldenContour.pushTube([a[0], upperEy, a[1]], [b[0], upperEy, b[1]], 0.085, 6);
        col.goldenContour.pushTube([a[0], upperEy + 0.25, a[1]], apexPt, 0.065, 5);
      }
    }
  }

  // 入口可通行石踏步
  if (!skipAutoStairs) {
    const entryA = colPts[entrySide];
    const entryB = colPts[(entrySide + 1) % sides];
    const emx = (entryA[0] + entryB[0]) * 0.5;
    const emz = (entryA[1] + entryB[1]) * 0.5;
    const outDx = emx - cx;
    const outDz = emz - cz;
    const outLen = Math.hypot(outDx, outDz) || 1;
    const dirX = outDx / outLen;
    const dirZ = outDz / outLen;
    const stStart = [cx + dirX * (plinthR - 0.1), cz + dirZ * (plinthR - 0.1)];
    const stEnd = [cx + dirX * (plinthR + 2.6), cz + dirZ * (plinthR + 2.6)];
    const endGroundY = datums.sampleGround(stEnd[0], stEnd[1]);
    const stEndY = Math.max(floorY - 1.8, Math.min(floorY - 0.15, endGroundY + 0.15));
    buildStairFlight(col.walkStoneLight, {
      start: stStart,
      end: stEnd,
      y0: floorY,
      y1: stEndY,
      width: 1.9,
      riserHeight: 0.18,
      solidBase: true,
      baseY: Math.min(baseY + 1.0, endGroundY - 3.0),
      cheekWidth: 0.22,
      cheekHeight: 0.24,
    });
  }
}

/**
 * ============================================================================
 * 子组 1：一层 178.6m 云端悬挑玻璃观景台 × 望远镜 × 西缆车连廊 × 观灯台 × 「爱在柳州」双心门
 * ============================================================================
 */
function buildTier1SkyTheater(col, datums) {
  const sampleGround = datums.sampleGround;
  const cx = -290.0;
  const cz = 1424.0;
  const yaw = 0.26;
  const frame = makeLocalFrame(cx, cz, yaw);

  const deckY = TIER1_DECK_Y;
  const deckR = 11.8;
  const glassThick = 0.26;
  const arcSegs = 28;

  const rearSample = sampleFootprintElevation(sampleGround, cx, cz - 1.0, 13.0, 2, 12);
  const rockBaseY = Math.min(deckY - 22.0, rearSample.minY - 8.0);

  // 1) 后半部花岗岩山顶石台 + 深实心重力岩基（局部 lz ∈ [-0.10, +7.2]，完全移除所有北向挡景峰石！）
  const rearOuterRing = [
    [-12.0, -0.10],
    [-12.0, 2.6],
    [-10.4, 6.0],
    [-6.6, 7.2],
    [6.6, 7.2],
    [10.4, 6.0],
    [12.0, 2.6],
    [12.0, -0.10],
  ];
  const rearBaseRing = rearOuterRing.map(([lx, lz]) => [lx * 1.05, lz + (lz > 0 ? 0.65 : -0.40)]);
  col.solidStoneDark.pushPrism(
    rearBaseRing.map(([lx, lz]) => frame.xz(lx, lz)),
    rockBaseY,
    rearOuterRing.map(([lx, lz]) => frame.xz(lx, lz)),
    deckY - 1.35
  );
  pushLocalExtrudedPolygon(col.solidStoneWarm, frame, rearOuterRing, deckY - 1.35, deckY - 0.18);

  const rearDeckRing = [
    [-11.95, -0.04],
    [-11.95, 2.55],
    [-10.35, 5.92],
    [-6.55, 7.12],
    [6.55, 7.12],
    [10.35, 5.92],
    [11.95, 2.55],
    [11.95, -0.04],
  ];
  pushLocalExtrudedPolygon(col.walkStoneLight, frame, rearDeckRing, deckY - 0.18, deckY);
  frame.box(col.walkStoneWarm, 0, deckY - 0.104, 0.16, 23.6, 0.22, 0.42);
  for (let lx = -9.6; lx <= 9.6; lx += 3.2) {
    frame.box(col.walkStoneWarm, lx, deckY - 0.008, 3.5, 0.08, 0.022, 6.1);
  }
  frame.box(col.walkStoneWarm, 0, deckY - 0.008, 3.5, 19.6, 0.022, 0.08);

  // 仅保留悬挑钢撑正下方的低位陡崖锚岩（逐点采样陡坡低点并深埋 >=12m，杜绝悬空切底，且严格压在 deckY - 7.8m 以下零遮北景！）
  const [rk4x, rk4z] = frame.xz(-5.8, -1.8);
  const rk4Samp = sampleFootprintElevation(sampleGround, rk4x, rk4z, 5.5, 2, 10);
  const rk4BaseY = Math.min(rk4Samp.minY - 12.0, deckY - 36.0);
  pushKarstRock(col.solidKarst, rk4x, rk4BaseY, rk4z, 3.4, Math.max(6.0, (deckY - 7.8) - rk4BaseY), 2.8, 1904, {
    slices: 9,
    stacks: 6,
    jaggedness: 0.26,
    topFlatness: 0.26,
    yaw: yaw + 0.2,
  });
  const [rk5x, rk5z] = frame.xz(5.8, -1.6);
  const rk5Samp = sampleFootprintElevation(sampleGround, rk5x, rk5z, 5.5, 2, 10);
  const rk5BaseY = Math.min(rk5Samp.minY - 12.0, deckY - 36.0);
  pushKarstRock(col.solidKarst, rk5x, rk5BaseY, rk5z, 3.2, Math.max(6.0, (deckY - 7.8) - rk5BaseY), 2.7, 1905, {
    slices: 9,
    stacks: 6,
    jaggedness: 0.26,
    topFlatness: 0.26,
    yaw: yaw - 0.7,
  });

  // 2) 标志性大跨度悬挑半圆形双层青绿厚玻璃甲板（walkGlassDeck -> walkable=true, obstacle=false！）
  const glassSemiRing = [];
  for (let i = 0; i <= arcSegs; i++) {
    const theta = (i / arcSegs) * Math.PI;
    glassSemiRing.push([Math.cos(theta) * deckR, -Math.sin(theta) * deckR - 0.06]);
  }
  pushLocalExtrudedPolygon(col.walkGlassDeck, frame, glassSemiRing, deckY - glassThick, deckY);

  // 3) 底部 9 根放射状深炭灰钢结构悬挑主梁 + 环向钢肋 + 7 根倾斜入岩钢撑柱
  const beamCount = 9;
  const beamTopY = deckY - glassThick - 0.02;
  const anchorRootY = deckY - 9.4;

  for (let k = 0; k < beamCount; k++) {
    const theta = (k / (beamCount - 1)) * Math.PI;
    const dx = Math.cos(theta);
    const dz = -Math.sin(theta);
    const radialLocalYaw = Math.atan2(dx, dz);

    const spans = [
      { r0: -1.4, r1: 4.2, h: 0.80, w: 0.28 },
      { r0: 4.2, r1: 8.2, h: 0.60, w: 0.24 },
      { r0: 8.2, r1: deckR - 0.05, h: 0.36, w: 0.20 },
    ];
    for (const sp of spans) {
      const rMid = (sp.r0 + sp.r1) * 0.5;
      const len = sp.r1 - sp.r0;
      const lx = dx * rMid;
      const lz = dz * rMid - 0.06;
      frame.box(col.solidMetalDark, lx, beamTopY - sp.h * 0.5, lz, sp.w * 0.56, sp.h, len, radialLocalYaw);
      frame.box(col.solidMetalDark, lx, beamTopY - 0.045, lz, sp.w * 1.35, 0.09, len, radialLocalYaw);
      frame.box(col.solidMetalDark, lx, beamTopY - sp.h + 0.045, lz, sp.w * 1.25, 0.09, len, radialLocalYaw);
    }

    const seamMidR = deckR * 0.5;
    frame.box(
      col.solidMetalDark,
      dx * seamMidR,
      deckY - glassThick - 0.015,
      dz * seamMidR - 0.06,
      0.10,
      0.04,
      deckR - 0.12,
      radialLocalYaw
    );

    if (k >= 1 && k <= beamCount - 2) {
      const topR = 7.4;
      const pTop = frame.pt(dx * topR, beamTopY - 0.58, dz * topR - 0.06);
      const pBot = frame.pt(dx * 1.1, anchorRootY, dz * 0.3 + 0.6);
      col.solidMetalDark.pushStrut(pTop, pBot, 0.38, 0.38);
      col.solidMetalDark.pushBox(pTop[0], pTop[1] + 0.05, pTop[2], 0.56, 0.34, 0.56, yaw + radialLocalYaw);
      col.solidStoneDark.pushBox(pBot[0], pBot[1] - 0.4, pBot[2], 1.15, 1.4, 1.15, yaw);

      const pMidTop = frame.pt(dx * 10.2, beamTopY - 0.36, dz * 10.2 - 0.06);
      const pMidBot = frame.pt(dx * 5.2, beamTopY - 3.6, dz * 5.2 - 0.06);
      col.solidMetalDark.pushStrut(pMidTop, pMidBot, 0.20, 0.20);
    }
  }

  // 环向钢肋 + 外弧暖金建筑轮廓灯带（上下双道暖金发光圆管，暮色夜景绝美！）
  const ringRadii = [
    { r: 4.2, h: 0.52, w: 0.22, topY: beamTopY - 0.06 },
    { r: 8.0, h: 0.42, w: 0.20, topY: beamTopY - 0.05 },
    { r: deckR + 0.08, h: 0.44, w: 0.24, topY: deckY + 0.02 },
  ];
  const outerLedLowerPts = [];
  const outerLedUpperPts = [];
  for (const ringCfg of ringRadii) {
    for (let i = 0; i < arcSegs; i++) {
      const a0 = (i / arcSegs) * Math.PI;
      const a1 = ((i + 1) / arcSegs) * Math.PI;
      const p0 = frame.pt(Math.cos(a0) * ringCfg.r, ringCfg.topY - ringCfg.h * 0.5, -Math.sin(a0) * ringCfg.r - 0.06);
      const p1 = frame.pt(Math.cos(a1) * ringCfg.r, ringCfg.topY - ringCfg.h * 0.5, -Math.sin(a1) * ringCfg.r - 0.06);
      col.solidMetalDark.pushStrut(p0, p1, ringCfg.w, ringCfg.h);
    }
  }
  for (let i = 0; i <= arcSegs; i++) {
    const a = (i / arcSegs) * Math.PI;
    outerLedLowerPts.push(frame.pt(Math.cos(a) * (deckR + 0.19), deckY - 0.14, -Math.sin(a) * (deckR + 0.19) - 0.06));
    outerLedUpperPts.push(frame.pt(Math.cos(a) * (deckR - 0.06), deckY + 1.15, -Math.sin(a) * (deckR - 0.06) - 0.06));
  }
  if (col.goldenContour) {
    col.goldenContour.pushPolylineTube(outerLedLowerPts, 0.11, 8);
    col.goldenContour.pushPolylineTube(outerLedUpperPts, 0.048, 6);
  }
  for (let k = 1; k <= beamCount - 3; k++) {
    const a0 = (k / (beamCount - 1)) * Math.PI;
    const a1 = ((k + 1) / (beamCount - 1)) * Math.PI;
    const midR = 4.6;
    const midY = beamTopY - 4.4;
    col.solidMetalDark.pushStrut(
      frame.pt(Math.cos(a0) * midR, midY, -Math.sin(a0) * midR - 0.06),
      frame.pt(Math.cos(a1) * midR, midY, -Math.sin(a1) * midR - 0.06),
      0.24,
      0.26
    );
  }

  // 4) 半圆外缘安全护栏（thinMetalRail + thinGlassRail -> obstacle=true, isThinBarrier=true！）
  const railH = 1.22;
  const railR = deckR - 0.14;
  const railPosts = 16;
  const railArcPts = [];
  for (let i = 0; i <= railPosts; i++) {
    const th = (i / railPosts) * Math.PI;
    const lx = Math.cos(th) * railR;
    const lz = -Math.sin(th) * railR - 0.06;
    railArcPts.push({ th, lx, lz, wxz: frame.xz(lx, lz) });
  }
  const barElevs = [0.42, 0.82, railH];
  for (let i = 0; i <= railPosts; i++) {
    const p = railArcPts[i];
    const postYaw = Math.atan2(Math.cos(p.th), -Math.sin(p.th));
    frame.box(col.thinMetalRail, p.lx, deckY + railH * 0.5, p.lz, 0.085, railH, 0.095, postYaw);
    frame.box(col.thinMetalRail, p.lx, deckY + 0.025, p.lz, 0.18, 0.05, 0.18, postYaw);
    frame.box(col.thinMetalRail, p.lx, deckY + railH - 0.03, p.lz, 0.12, 0.06, 0.14, postYaw);
    if (i < railPosts) {
      const q = railArcPts[i + 1];
      for (let b = 0; b < barElevs.length; b++) {
        const yBar = deckY + barElevs[b];
        const pa = [p.wxz[0], yBar, p.wxz[1]];
        const pb = [q.wxz[0], yBar, q.wxz[1]];
        if (b === barElevs.length - 1) {
          col.thinMetalRail.pushStrut(pa, pb, 0.11, 0.065);
        } else {
          col.thinMetalRail.pushTube(pa, pb, 0.028, 6);
        }
      }
      const mx = (p.lx + q.lx) * 0.5;
      const mz = (p.lz + q.lz) * 0.5;
      const spanLen = Math.hypot(q.lx - p.lx, q.lz - p.lz) - 0.11;
      const segAngle = Math.atan2(-(q.lz - p.lz), q.lx - p.lx);
      if (spanLen > 0.2) {
        frame.box(col.thinGlassRail, mx, deckY + 0.60, mz, spanLen, 0.94, 0.05, segAngle);
      }
    }
  }

  // 5) 两台精雕铜钢观景望远镜（近前缘弧线 (-295, 1415.5) & (-284, 1415.5)）
  const telescopes = [
    {
      id: 'telescope_west',
      label: '观景望远镜 · 风情港喷泉与柳江大桥',
      pos: { x: -295.0, y: deckY, z: 1415.5 },
      yaw: 0.32,
    },
    {
      id: 'telescope_east',
      label: '观景望远镜 · 文惠桥与地王大厦',
      pos: { x: -284.0, y: deckY, z: 1415.5 },
      yaw: -0.18,
    },
  ];
  for (const tel of telescopes) {
    pushSightseeingTelescope(col, tel.pos.x, deckY, tel.pos.z, tel.yaw);
  }

  // 6) 西向无缝 178.6m 云端缆车换乘连廊（精准无重叠对接跨江缆车上站 x=-311.2/z=1428.0 与鱼峰索道 T5 x=-315.4！）
  const westSamp = sampleFootprintElevation(sampleGround, -307.0, 1428.5, 9.0, 2, 10);
  const westBaseY = Math.min(deckY - 10.5, westSamp.minY - 4.0);
  const westDeckRing = ensureCCW([
    [-311.2, 1423.4],
    [-311.2, 1428.0],
    [-315.4, 1428.0],
    [-315.4, 1434.2],
    [-298.8, 1434.2],
    [-298.8, 1423.2],
  ]);
  const westBotRing = ensureCCW([
    [-311.6, 1422.9],
    [-311.6, 1427.6],
    [-315.8, 1427.6],
    [-315.8, 1434.8],
    [-298.4, 1434.8],
    [-298.4, 1422.8],
  ]);
  col.solidStoneDark.pushPrism(westBotRing, westBaseY, westDeckRing, deckY - 0.35);
  col.solidStoneWarm.pushExtrudedPolygon(westDeckRing, deckY - 0.35, deckY - 0.16);
  col.walkStoneLight.pushExtrudedPolygon(westDeckRing, deckY - 0.16, deckY - 0.012);
  // 西连廊暖木居中步带拼花（微抬 1.2cm 防闪面）
  col.walkWood.pushBox(-305.2, deckY + 0.008, 1429.2, 11.4, 0.02, 3.6, 0.02);
  // 仅北侧未接缆车站段 (-311.1..-301.2) 做通透玻璃+暖金扶手护栏，西端直通跨江缆车与鱼峰 T5 100% 敞开！
  buildRailingRun(
    col.thinMetalRail,
    [
      [-311.1, 1423.62],
      [-301.2, 1423.50],
    ],
    deckY + 0.02,
    { height: 1.16, bars: 3, postSpacing: 2.2, railRadius: 0.028, topRailRadius: 0.042, postRadius: 0.036 }
  );
  col.thinGlassRail.pushBox(-306.15, deckY + 0.58, 1423.56, 9.6, 0.90, 0.05, 0.01);
  if (col.goldenContour) {
    col.goldenContour.pushTube([-311.1, deckY - 0.10, 1423.3], [-301.0, deckY - 0.10, 1423.2], 0.085, 6);
    col.goldenContour.pushTube([-311.1, deckY + 1.12, 1423.6], [-301.0, deckY + 1.12, 1423.48], 0.042, 6);
  }
  // 西连廊南缘安全护栏（留出东段向南通往二层剧场西步梯的口子）
  buildRailingRun(
    col.thinMetalRail,
    [
      [-315.2, 1433.95],
      [-304.0, 1433.95],
    ],
    deckY + 0.02,
    { height: 1.12, bars: 3, postSpacing: 2.4, railRadius: 0.026, topRailRadius: 0.04 }
  );

  // 7) 东中段 178.6m 云端迎江广场（无缝衔接玻璃台东翼、观灯台、双心打卡门、云顶茶寮与二层剧场前坪！）
  const eastCourtSamp = sampleFootprintElevation(sampleGround, -274.0, 1431.0, 16.0, 2, 12);
  const eastBaseY = Math.min(deckY - 10.5, eastCourtSamp.minY - 4.2);
  const eastCourtRing = ensureCCW([
    [-299.0, 1428.5],
    [-299.0, 1441.2],
    [-259.5, 1441.2],
    [-259.5, 1430.5],
    [-264.2, 1422.4],
    [-272.2, 1421.8],
    [-279.6, 1422.6],
    [-285.5, 1426.5],
  ]);
  const eastCourtBot = eastCourtRing.map(([x, z]) => [x + (x > -278 ? 0.5 : -0.5), z + (z < 1428 ? -0.5 : 0.6)]);
  col.solidStoneDark.pushPrism(eastCourtBot, eastBaseY, eastCourtRing, deckY - 0.36);
  col.solidStoneWarm.pushExtrudedPolygon(eastCourtRing, deckY - 0.36, deckY - 0.16);
  col.walkStoneLight.pushExtrudedPolygon(eastCourtRing, deckY - 0.16, deckY - 0.006);
  // 广场中央柔和石材拼花导流带
  col.walkStoneWarm.pushBox(-276.5, deckY + 0.008, 1434.2, 24.0, 0.02, 4.8, 0.06);

  // 北崖观景玻璃护栏（沿双心打卡门北侧绝壁延伸，接通玻璃台东弧至云顶茶寮露台）
  const northOverlookEdge = [
    [-279.2, 1422.85],
    [-272.4, 1422.05],
    [-264.5, 1422.70],
  ];
  buildRailingRun(col.thinMetalRail, northOverlookEdge, deckY + 0.02, {
    height: 1.16,
    bars: 3,
    postSpacing: 2.1,
    railRadius: 0.028,
    topRailRadius: 0.042,
    postRadius: 0.036,
  });
  for (let i = 0; i < northOverlookEdge.length - 1; i++) {
    const a = northOverlookEdge[i];
    const b = northOverlookEdge[i + 1];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) - 0.14;
    const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    col.thinGlassRail.pushBox(mx, deckY + 0.58, mz, len, 0.90, 0.05, ang);
    if (col.goldenContour) {
      col.goldenContour.pushTube([a[0], deckY - 0.10, a[1] - 0.15], [b[0], deckY - 0.10, b[1] - 0.15], 0.09, 6);
      col.goldenContour.pushTube([a[0], deckY + 1.12, a[1]], [b[0], deckY + 1.12, b[1]], 0.045, 6);
    }
  }

  // 8) 标志性发光「爱在柳州」双心打卡门 (`(-273.5, 1424.5)`, y=178.64m, yaw=0.22)
  const heartCx = -273.5;
  const heartCz = 1424.5;
  const heartYaw = 0.22;
  const hFrame = makeLocalFrame(heartCx, heartCz, heartYaw);

  // 居中地面可通行花岗岩香槟金打卡徽记圆台（100% 开放可步入！）
  col.walkStoneWarm.pushCylinder(heartCx, deckY, heartCz, 1.05, 1.05, 0.022, 24);
  col.walkStoneLight.pushCylinder(heartCx, deckY + 0.022, heartCz, 0.78, 0.78, 0.014, 24);
  // 地面嵌入式微光香槟金心尖 V 字导引线（仅 1.6cm 厚，完全可通行）
  if (col.goldenContour) {
    col.goldenContour.pushTube(hFrame.pt(-0.98, deckY + 0.024, 0), hFrame.pt(0, deckY + 0.024, -0.32), 0.024, 6);
    col.goldenContour.pushTube(hFrame.pt(0, deckY + 0.024, -0.32), hFrame.pt(0.98, deckY + 0.024, 0), 0.024, 6);
  }

  // 双侧实心暖石+暗青铜底座墩（obstacle=true，净开间 1.44m 宽敞步入合影，精准承托双心曲线平滑落脚无拐折！）
  for (const sx of [-1, 1]) {
    const px = sx * 1.06;
    hFrame.box(col.solidBronze, px, deckY + 0.07, 0, 0.72, 0.14, 0.62);
    hFrame.box(col.solidStoneLight, px, deckY + 0.30, 0, 0.64, 0.32, 0.54);
    hFrame.box(col.solidBronze, px, deckY + 0.49, 0, 0.68, 0.08, 0.58);
  }

  // 参数化 3D 雕塑双心拱环（外环香槟金 + 内环紫荆粉发光霓虹，Hermite 切线平滑落入底座墩，零折角！）
  const buildSmoothHeartArch = (tMax, sx, sy, centerY, anchorX, anchorY, steps = 48) => {
    const evalPt = (t) => {
      const st = Math.sin(t);
      const hx = 16 * st * st * st;
      const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [hx * sx, centerY + hy * sy];
    };
    const evalTan = (t) => {
      const dt = 0.002;
      const a = evalPt(t - dt);
      const b = evalPt(t + dt);
      return [(b[0] - a[0]) / (2 * dt), (b[1] - a[1]) / (2 * dt)];
    };
    const pts = [];
    // 左侧底座顺滑切线引入
    const pL0 = [-anchorX, anchorY];
    const pL1 = evalPt(-tMax);
    const tanL1 = evalTan(-tMax);
    const lenL = Math.hypot(pL1[0] - pL0[0], pL1[1] - pL0[1]);
    const tNormL = Math.hypot(tanL1[0], tanL1[1]) || 1;
    const mL1 = [(tanL1[0] / tNormL) * lenL, (tanL1[1] / tNormL) * lenL];
    const mL0 = [-0.52 * lenL, 0.85 * lenL];
    for (let k = 0; k < 6; k++) {
      const u = k / 6;
      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      pts.push(
        hFrame.pt(
          h00 * pL0[0] + h10 * mL0[0] + h01 * pL1[0] + h11 * mL1[0],
          h00 * pL0[1] + h10 * mL0[1] + h01 * pL1[1] + h11 * mL1[1],
          0
        )
      );
    }
    for (let i = 0; i <= steps; i++) {
      const t = -tMax + (i / steps) * (tMax * 2);
      const [px, py] = evalPt(t);
      pts.push(hFrame.pt(px, py, 0));
    }
    // 右侧底座顺滑切线落出
    const pR0 = evalPt(tMax);
    const pR1 = [anchorX, anchorY];
    const tanR0 = evalTan(tMax);
    const lenR = Math.hypot(pR1[0] - pR0[0], pR1[1] - pR0[1]);
    const tNormR = Math.hypot(tanR0[0], tanR0[1]) || 1;
    const mR0 = [(tanR0[0] / tNormR) * lenR, (tanR0[1] / tNormR) * lenR];
    const mR1 = [-0.52 * lenR, -0.85 * lenR];
    for (let k = 1; k <= 6; k++) {
      const u = k / 6;
      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      pts.push(
        hFrame.pt(
          h00 * pR0[0] + h10 * mR0[0] + h01 * pR1[0] + h11 * mR1[0],
          h00 * pR0[1] + h10 * mR0[1] + h01 * pR1[1] + h11 * mR1[1],
          0
        )
      );
    }
    return { pts, evalPt };
  };

  const outerArch = buildSmoothHeartArch(2.14, 0.146, 0.128, deckY + 1.88, 1.02, deckY + 0.44, 48);
  const innerArch = buildSmoothHeartArch(2.14, 0.124, 0.112, deckY + 1.80, 0.84, deckY + 0.44, 48);

  col.decorHeartGold.pushPolylineTube(outerArch.pts, 0.092, 10);
  col.decorHeartPink.pushPolylineTube(innerArch.pts, 0.056, 10);
  // 双心之间精致香槟金放射连缀细柱
  for (let i = 4; i < 45; i += 6) {
    const t = -2.14 + (i / 48) * 4.28;
    const [ox, oy] = outerArch.evalPt(t);
    const [ix, iy] = innerArch.evalPt(t);
    col.decorHeartGold.pushTube(hFrame.pt(ix, iy, 0), hFrame.pt(ox, oy, 0), 0.022, 6);
  }
  // 外心暖金轮廓微光棱
  if (col.goldenContour) {
    const trimArch = buildSmoothHeartArch(2.14, 0.151, 0.133, deckY + 1.88, 1.06, deckY + 0.44, 36);
    col.goldenContour.pushPolylineTube(trimArch.pts, 0.028, 6);
  }

  // 4 张云端观景暖木长椅（靠背在南、正面朝北望百里柳江全景，spot.yaw 严格对齐局部 -Z 朝向！）
  const benchConfigs = [
    { id: 'bench_overlook_w1', label: '云端观景木椅 · 玻璃台西望', x: -282.4, z: 1431.4, yaw: 0.25 },
    { id: 'bench_overlook_w2', label: '云端观景木椅 · 观灯台畔', x: -278.0, z: 1429.9, yaw: 0.22 },
    { id: 'bench_overlook_e1', label: '云端观景木椅 · 双心东望', x: -268.6, z: 1428.8, yaw: 0.16 },
    { id: 'bench_overlook_e2', label: '云端观景木椅 · 柳江晚风', x: -265.2, z: 1426.2, yaw: 0.10 },
  ];
  const sitSpots = [];
  for (const b of benchConfigs) {
    pushWoodViewingBench(col, b.x, deckY, b.z, b.yaw, 2.2);
    sitSpots.push({
      id: b.id,
      label: b.label,
      pos: { x: b.x, y: deckY + 0.45, z: b.z },
      yaw: Number(facingFromLocalNegZ(b.yaw).toFixed(4)),
    });
  }

  // 9) 19:30 观灯台雕石铜座 (`(-280, 1426.5)`, y=178.6m, 低矮不遮挡北向江景)
  const pedX = -280.0;
  const pedZ = 1426.5;
  const pedYaw = 0.20;
  const pFrame = makeLocalFrame(pedX, pedZ, pedYaw);
  pFrame.cyl(col.thinStoneLow, 0, deckY, 0, 0.68, 0.62, 0.14, 8);
  pFrame.cyl(col.thinStoneLow, 0, deckY + 0.14, 0, 0.42, 0.36, 0.78, 8);
  pFrame.cyl(col.thinBrass, 0, deckY + 0.92, 0, 0.50, 0.52, 0.08, 8);
  pFrame.box(col.thinBrass, 0, deckY + 1.08, 0.02, 0.28, 0.16, 0.22);
  if (col.goldenContour) {
    const ringPts = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ringPts.push([pedX + Math.cos(a) * 0.53, deckY + 0.96, pedZ + Math.sin(a) * 0.53]);
    }
    col.goldenContour.pushPolylineTube(ringPts, 0.022, 6);
  }

  // 10) 「马鞍山顶 · 178.6m 绝壁观景台」精雕石铜铭牌座（置于玻璃台后西肩，零挡视！）
  const [plqX, plqZ] = frame.xz(-5.8, 5.4);
  const plqFrame = makeLocalFrame(plqX, plqZ, yaw);
  plqFrame.box(col.solidStoneDark, 0, deckY + 0.18, 0, 2.05, 0.36, 0.72);
  plqFrame.box(col.solidStoneLight, 0, deckY + 0.94, 0, 1.82, 1.18, 0.34);
  plqFrame.box(col.solidBronze, 0, deckY + 1.56, 0, 1.92, 0.09, 0.42);

  // 11) 山顶下山观光电梯导览牌金属立柱（(-286.2, 1430.6)，位于后方通道侧边）
  const downSignX = -286.2;
  const downSignZ = 1430.6;
  const downSignFrame = makeLocalFrame(downSignX, downSignZ, 0.24);
  for (const sx of [-0.95, 0.95]) {
    downSignFrame.cyl(col.thinMetalRail, sx, deckY, 0, 0.05, 0.045, 2.15, 8);
    downSignFrame.cyl(col.thinBrass, sx, deckY, 0, 0.11, 0.09, 0.08, 8);
  }

  const [heartCamX, heartCamZ] = hFrame.xz(0, 5.4);
  const [heartTgtX, heartTgtZ] = hFrame.xz(0, -120.0);
  const [heartEmblemX, heartEmblemZ] = hFrame.xz(0, .173);

  return {
    deckY,
    telescopes,
    sitSpots,
    heartFrame: {
      pos: { x: heartCx, y: deckY, z: heartCz },
      yaw: heartYaw,
      emblemPos: { x: heartEmblemX, y: deckY + 3.03, z: heartEmblemZ },
      photoCamPos: { x: Number(heartCamX.toFixed(2)), y: Number((deckY + 1.65).toFixed(2)), z: Number(heartCamZ.toFixed(2)) },
      photoTarget: { x: Number(heartTgtX.toFixed(2)), y: 180.03, z: Number(heartTgtZ.toFixed(2)) },
    },
    lightingPedestal: {
      pos: { x: pedX, y: deckY, z: pedZ },
      yaw: pedYaw,
      label: '19:30 柳州夜景最佳观景点',
    },
    glassPlaquePos: { x: plqX, y: deckY + 0.98, z: plqZ, yaw },
    downSignPos: { x: downSignX, y: deckY + 2.28, z: downSignZ, yaw: 0.24 },
  };
}

/**
 * ============================================================================
 * 子组 2：云顶茶寮 (`(-258, 1432)`) + 二层三阶弧形观灯木看台 (`(-274, 1448)`) + 凌云阁 (`(-256, 1455)`)
 * ============================================================================
 */
function buildCloudTeaBarAndTier2Theater(col, datums) {
  const sampleGround = datums.sampleGround;
  const teaSitSpots = [];

  // --------------------------------------------------------------------------
  // A) 云顶茶寮（柳州山顶油茶与手打紫荆柠檬茶）(-258, 1432, y=178.84m, yaw=0.16)
  // --------------------------------------------------------------------------
  const teaCx = -258.0;
  const teaCz = 1432.0;
  const teaYaw = 0.16;
  const tFrame = makeLocalFrame(teaCx, teaCz, teaYaw);
  const teaY = TEA_BAR_Y;

  const teaSamp = sampleFootprintElevation(sampleGround, teaCx, teaCz, 10.5, 2, 12);
  const teaBaseY = Math.min(teaY - 10.0, teaSamp.minY - 4.2);

  // 茶寮主体与悬挑江景木露台整体深埋岩基（局部 lx ∈ [-5.8, +5.8], lz ∈ [-6.2, +4.4]）
  const teaPodiumRing = [
    [-5.8, -6.2],
    [-5.8, 4.4],
    [5.8, 4.4],
    [5.8, -6.2],
  ];
  const teaPodiumBot = teaPodiumRing.map(([lx, lz]) => [lx * 1.04, lz + (lz < 0 ? -0.45 : 0.45)]);
  col.solidStoneDark.pushPrism(
    teaPodiumBot.map(([lx, lz]) => tFrame.xz(lx, lz)),
    teaBaseY,
    teaPodiumRing.map(([lx, lz]) => tFrame.xz(lx, lz)),
    teaY - 0.34
  );
  pushLocalExtrudedPolygon(col.solidStoneWarm, tFrame, teaPodiumRing, teaY - 0.34, teaY - 0.14);

  // 茶室地面浅灰花岗岩（walkStoneLight）+ 北侧悬挑暖杉木观江大露台（walkWood）
  const houseFloorRing = [
    [-5.75, -1.6],
    [-5.75, 4.35],
    [5.75, 4.35],
    [5.75, -1.6],
  ];
  pushLocalExtrudedPolygon(col.walkStoneLight, tFrame, houseFloorRing, teaY - 0.14, teaY);

  const terraceFloorRing = [
    [-5.75, -6.15],
    [-5.75, -1.6],
    [5.75, -1.6],
    [5.75, -6.15],
  ];
  pushLocalExtrudedPolygon(col.walkWood, tFrame, terraceFloorRing, teaY - 0.14, teaY - 0.02);
  // 露台暖木条缝饰边
  for (let lz = -5.6; lz <= -2.0; lz += 0.9) {
    tFrame.box(col.walkStoneWarm, 0, teaY - 0.015, lz, 11.2, 0.014, 0.05);
  }

  // 西侧平顺石台阶连接 178.6m 双心广场（1 级中间缓步踏板 178.7m，零共面重叠，宽 6.8m！）
  const [twStA_x, twStA_z] = tFrame.xz(-5.76, -3.2);
  const [twStB_x, twStB_z] = tFrame.xz(-6.45, -3.2);
  buildFlushStairFlight(col.walkStoneLight, {
    start: [twStA_x, twStA_z],
    end: [twStB_x, twStB_z],
    y0: teaY,
    y1: TIER1_DECK_Y,
    width: 6.8,
    stepCount: 2,
    solidBase: true,
    baseY: TIER1_DECK_Y - 1.4,
  });

  // 东侧平顺单阶 + 178.6m 齐平石木连廊直通东脊观景电梯上站厅 (`(-238.5, 1430.6, 178.6m)`)
  const [teStA_x, teStA_z] = tFrame.xz(5.76, 0.4);
  const [teStB_x, teStB_z] = tFrame.xz(6.42, 0.4);
  buildFlushStairFlight(col.walkStoneLight, {
    start: [teStA_x, teStA_z],
    end: [teStB_x, teStB_z],
    y0: teaY,
    y1: TIER1_DECK_Y,
    width: 3.8,
    stepCount: 2,
    solidBase: true,
    baseY: TIER1_DECK_Y - 2.4,
  });
  const eastHallFrame = makeLocalFrame(-238.5, 1430.6, 0.18);
  const ewNW = tFrame.xz(6.44, -1.55);
  const ewSW = tFrame.xz(6.44, 2.35);
  const ewSE = eastHallFrame.xz(-6.82, 2.0);
  const ewNE = eastHallFrame.xz(-6.82, -2.0);
  const eastWalkRing = ensureCCW([ewNW, ewSW, ewSE, ewNE]);
  const eastWalkBot = ensureCCW([
    tFrame.xz(6.40, -1.95),
    tFrame.xz(6.40, 2.75),
    eastHallFrame.xz(-6.78, 2.4),
    eastHallFrame.xz(-6.78, -2.4),
  ]);
  col.solidStoneDark.pushPrism(eastWalkBot, TIER1_DECK_Y - 10.5, eastWalkRing, TIER1_DECK_Y - 0.34);
  col.solidStoneWarm.pushExtrudedPolygon(eastWalkRing, TIER1_DECK_Y - 0.34, TIER1_DECK_Y - 0.16);
  col.walkStoneLight.pushExtrudedPolygon(eastWalkRing, TIER1_DECK_Y - 0.16, TIER1_DECK_Y);
  // 连廊中央暖杉木景道拼花（微抬 1.3cm，零 Z-fighting）
  const ewMidX = (ewNW[0] + ewSW[0] + ewSE[0] + ewNE[0]) * 0.25;
  const ewMidZ = (ewNW[1] + ewSW[1] + ewSE[1] + ewNE[1]) * 0.25;
  const ewW = Math.hypot(ewNE[0] - ewNW[0], ewNE[1] - ewNW[1]) - 0.35;
  const ewYaw = Math.atan2(-(ewNE[1] - ewNW[1]), ewNE[0] - ewNW[0]);
  col.walkWood.pushBox(ewMidX, TIER1_DECK_Y + 0.013, ewMidZ, Math.max(1.0, ewW), 0.022, 2.2, ewYaw);
  // 连廊南北双侧安全玻璃与暗青铜护栏 + 暖金轮廓灯带
  const ewNorthA = tFrame.xz(6.50, -1.42);
  const ewNorthB = eastHallFrame.xz(-6.84, -1.86);
  const ewSouthA = tFrame.xz(6.50, 2.22);
  const ewSouthB = eastHallFrame.xz(-6.84, 1.86);
  buildRailingRun(col.thinMetalRail, [ewNorthA, ewNorthB], TIER1_DECK_Y + 0.02, {
    height: 1.12,
    bars: 3,
    postSpacing: 2.2,
    railRadius: 0.026,
    topRailRadius: 0.040,
    postRadius: 0.034,
  });
  buildRailingRun(col.thinMetalRail, [ewSouthA, ewSouthB], TIER1_DECK_Y + 0.02, {
    height: 1.12,
    bars: 3,
    postSpacing: 2.2,
    railRadius: 0.026,
    topRailRadius: 0.040,
    postRadius: 0.034,
  });
  for (const [ra, rb] of [
    [ewNorthA, ewNorthB],
    [ewSouthA, ewSouthB],
  ]) {
    const rmx = (ra[0] + rb[0]) * 0.5;
    const rmz = (ra[1] + rb[1]) * 0.5;
    const rLen = Math.hypot(rb[0] - ra[0], rb[1] - ra[1]) - 0.14;
    const rAng = Math.atan2(-(rb[1] - ra[1]), rb[0] - ra[0]);
    if (rLen > 0.3) {
      col.thinGlassRail.pushBox(rmx, TIER1_DECK_Y + 0.56, rmz, rLen, 0.86, 0.05, rAng);
    }
  }
  if (col.goldenContour) {
    col.goldenContour.pushTube([ewNorthA[0], TIER1_DECK_Y - 0.10, ewNorthA[1] - 0.12], [ewNorthB[0], TIER1_DECK_Y - 0.10, ewNorthB[1] - 0.12], 0.075, 6);
    col.goldenContour.pushTube([ewNorthA[0], TIER1_DECK_Y + 1.10, ewNorthA[1]], [ewNorthB[0], TIER1_DECK_Y + 1.10, ewNorthB[1]], 0.038, 6);
  }

  // 茶寮主体建筑：9.0m × 5.5m（局部 lx ∈ [-4.5, +4.5], lz ∈ [-1.5, +4.0]，高 3.75m）
  const thW = 9.0;
  const thD = 5.5;
  const thZ = 1.25; // [-1.5, +4.0]
  const thH = 3.75;

  // 8 根暖杉木+暗青铜柱网（obstacle=true）
  const teaColXs = [-4.5, -1.8, 1.8, 4.5];
  for (const lx of teaColXs) {
    for (const lz of [-1.5, 4.0]) {
      tFrame.box(col.solidStoneDark, lx, teaY + 0.14, lz, 0.32, 0.28, 0.32);
      tFrame.box(col.solidTimberDark, lx, teaY + 0.28 + (thH - 0.28) * 0.5, lz, 0.22, thH - 0.28, 0.22);
      tFrame.box(col.solidBronze, lx, teaY + thH - 0.10, lz, 0.30, 0.18, 0.30);
    }
  }
  // 顶圈梁与新中式木格檐枋（高空非阻塞）
  tFrame.box(col.roofTimberDark, 0, teaY + thH - 0.12, -1.5, thW + 0.4, 0.24, 0.26);
  tFrame.box(col.roofTimberDark, 0, teaY + thH - 0.12, 4.0, thW + 0.4, 0.24, 0.26);
  tFrame.box(col.roofTimberDark, -4.5, teaY + thH - 0.12, thZ, 0.26, 0.24, thD + 0.3);
  tFrame.box(col.roofTimberDark, 4.5, teaY + thH - 0.12, thZ, 0.26, 0.24, thD + 0.3);

  // 通透落地玻璃幕墙（东西两侧 + 北面东半部，北面西中段留出 3.4m 敞开式点茶窗与入口！）
  // 西立面与东立面整面落地玻璃 + 下部暖石矮裙墙
  for (const sx of [-1, 1]) {
    const wx = sx * 4.5;
    tFrame.box(col.solidStoneWarm, wx, teaY + 0.32, thZ, 0.24, 0.64, thD - 0.2);
    tFrame.box(col.solidGlassWall, wx, teaY + 2.12, thZ, 0.08, 2.94, thD - 0.35);
    tFrame.box(col.solidBronze, wx, teaY + 2.12, thZ, 0.12, 2.96, 0.08);
  }
  // 南侧背墙（实心暖石+深木茶架背景墙 + 内嵌柔暖微光背板）
  tFrame.box(col.solidStoneWarm, 0, teaY + 0.55, 3.96, thW - 0.2, 1.10, 0.28);
  tFrame.box(col.solidWood, 0, teaY + 2.38, 3.96, thW - 0.2, 2.56, 0.24);
  // 室内三层木茶架与青瓷茶罐
  for (const sy of [1.45, 2.10, 2.75]) {
    tFrame.box(col.solidTimberDark, 0, teaY + sy, 3.62, 6.2, 0.07, 0.36);
  }
  // 茶罐和杯具由 SummitGarden 按同一层板高度装配。
  // 暖琥珀茶室背景光带（0 实时光源）
  if (col.goldenContour) {
    col.goldenContour.pushTube(tFrame.pt(-3.2, teaY + 2.95, 3.74), tFrame.pt(3.2, teaY + 2.95, 3.74), 0.045, 6);
    col.goldenContour.pushTube(tFrame.pt(-3.2, teaY + 1.38, 3.74), tFrame.pt(3.2, teaY + 1.38, 3.74), 0.032, 6);
  }

  // 北立面落地玻璃（右翼 lx ∈ [1.8, 4.5] + 左翼 lx ∈ [-4.5, -1.8]，中间 [-1.8, +1.8] 为敞开式点茶窗台！）
  for (const cxWing of [-3.15, 3.15]) {
    tFrame.box(col.solidStoneWarm, cxWing, teaY + 0.30, -1.5, 2.52, 0.60, 0.22);
    tFrame.box(col.solidGlassWall, cxWing, teaY + 2.08, -1.5, 2.48, 2.94, 0.08);
    tFrame.box(col.solidBronze, cxWing, teaY + 2.08, -1.5, 0.08, 2.94, 0.12);
  }

  // L 型暖木花岗岩点茶吧台（位于北窗下 lx ∈ [-1.75, +1.75], lz = -1.42，obstacle=true）
  tFrame.box(col.solidStoneLight, 0, teaY + 0.46, -1.42, 3.55, 0.92, 0.72);
  tFrame.box(col.solidWood, 0, teaY + 0.96, -1.42, 3.72, 0.09, 0.86);
  // 吧台精雕道具：柳州打油茶铜壶 + 陶炭炉 + 手打柠檬茶雪克杯与紫荆柠檬茶杯！
  // 铜油茶壶（炭炉 + 鼓腹紫铜壶身 + 壶盖 + 弧形流嘴 + 木柄）
  tFrame.cyl(col.solidStoneDark, -0.85, teaY + 1.005, -1.42, 0.18, 0.16, 0.14, 10);
  tFrame.cyl(col.thinBrass, -0.85, teaY + 1.14, -1.42, 0.15, 0.18, 0.12, 10);
  tFrame.cyl(col.thinBrass, -0.85, teaY + 1.26, -1.42, 0.18, 0.11, 0.12, 10);
  tFrame.cyl(col.thinBrass, -0.85, teaY + 1.38, -1.42, 0.09, 0.03, 0.06, 8);
  col.thinBrass.pushTube(tFrame.pt(-0.71, teaY + 1.24, -1.42), tFrame.pt(-0.56, teaY + 1.36, -1.42), 0.022, 6);
  col.solidTimberDark.pushTube(tFrame.pt(-1.00, teaY + 1.28, -1.42), tFrame.pt(-1.16, teaY + 1.38, -1.42), 0.022, 6);
  // 吧台手打紫荆柠檬茶杯列阵 + 冰桶 + 柠檬砧板
  tFrame.box(col.solidWood, 0.45, teaY + 1.03, -1.42, 0.62, 0.04, 0.36);
  for (const cupX of [0.24, 0.45, 0.66]) {
    tFrame.cyl(col.teaCup, cupX, teaY + 1.05, -1.42, 0.045, 0.058, 0.16, 8);
  }
  tFrame.cyl(col.thinBrass, 1.05, teaY + 1.01, -1.40, 0.052, 0.042, 0.24, 10);

  // 茶寮翘角青瓦飞檐屋顶（100% 实心双面，高空非阻塞）+ 暖金屋檐轮廓灯带
  const [teaRoofWx, teaRoofWz] = tFrame.xz(0, thZ);
  pushSolidUpturnedRoof(col.roofTileDark, teaRoofWx, teaRoofWz, thW + 2.2, thD + 2.4, teaY + thH - 0.02, 4.6, 0.52, 2.25, teaYaw, {
    sides: 4,
    cornerLift: 0.64,
    cornerFlare: 0.38,
    thickness: 0.24,
    curveSteps: 4,
    edgeSubdiv: 4,
    capTop: true,
    ridgeCollector: col.roofRidgeWhite,
    ridgeSize: 0.16,
  });
  // 茶寮屋檐四周暖金勾边（0 实时光源）
  if (col.goldenContour) {
    const eaveH = teaY + thH + 0.04;
    const eavePts = [
      tFrame.pt(-5.45, eaveH, -2.55),
      tFrame.pt(5.45, eaveH, -2.55),
      tFrame.pt(5.45, eaveH, 5.05),
      tFrame.pt(-5.45, eaveH, 5.05),
      tFrame.pt(-5.45, eaveH, -2.55),
    ];
    col.goldenContour.pushPolylineTube(eavePts, 0.078, 6);
  }
  // 檐下两盏温暖红灯笼
  for (const lx of [-3.6, 3.6]) {
    const [wx, wz] = tFrame.xz(lx, -2.18);
    pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, wx, teaY + thH - 0.04, wz, 0.20, 0.50);
  }

  // 江景木露台安全玻璃护栏（北沿 + 东沿 + 西沿前端）
  const terrRailPts = [
    tFrame.xz(-5.55, -5.95),
    tFrame.xz(5.55, -5.95),
    tFrame.xz(5.55, -1.65),
  ];
  buildRailingRun(col.thinMetalRail, terrRailPts, teaY, {
    height: 1.12,
    bars: 3,
    postSpacing: 2.2,
    railRadius: 0.026,
    topRailRadius: 0.040,
    postRadius: 0.034,
  });
  tFrame.box(col.thinGlassRail, 0, teaY + 0.56, -5.95, 10.9, 0.86, 0.05);
  tFrame.box(col.thinGlassRail, 5.55, teaY + 0.56, -3.80, 0.05, 0.86, 4.1);
  if (col.goldenContour) {
    col.goldenContour.pushTube(tFrame.pt(-5.65, teaY - 0.12, -6.12), tFrame.pt(5.65, teaY - 0.12, -6.12), 0.085, 6);
  }

  // 3 组江景阳伞圆桌椅（靠北护栏布列，椅子靠背在南、正面朝北望百里柳江全景，身后通道宽裕 2.7m！）
  const tableXs = [-3.6, 0.0, 3.6];
  const tableLz = -4.45;
  const teaChairFrameYaw = teaYaw - 0.10;
  const teaChairSitYaw = Number(facingFromLocalNegZ(teaChairFrameYaw).toFixed(4));
  tableXs.forEach((tx, idx) => {
    const [wx, wz] = tFrame.xz(tx, tableLz);
    pushCafeTableParasolSet(col, wx, teaY - 0.02, wz, teaYaw);
    // 注册每张圆桌的朝江可落座咖啡椅（精确落座左椅面中心，面朝北偏西百里柳江/风情港/文惠桥/地王全景！）
    const [seatX, seatZ] = tFrame.xz(tx - 0.78, tableLz + 0.22);
    teaSitSpots.push({
      id: `tea_terrace_${idx + 1}`,
      label: `云顶茶寮江景座 ${idx + 1}`,
      pos: { x: Number(seatX.toFixed(2)), y: Number((teaY + 0.44).toFixed(2)), z: Number(seatZ.toFixed(2)) },
      yaw: teaChairSitYaw,
    });
  });

  // 露台暖琥珀爱迪生串灯（4 根细钢灯柱 + 3 道悬链线细缆 + 24 颗暖琥珀自发光灯珠，0 实时光源！）
  const postXs = [-5.4, -1.8, 1.8, 5.4];
  const postTopY = teaY + 3.15;
  for (const px of postXs) {
    tFrame.cyl(col.thinMetalRail, px, teaY, -5.82, 0.045, 0.036, 3.15, 8);
    tFrame.cyl(col.thinBrass, px, postTopY, -5.82, 0.06, 0.02, 0.12, 8);
  }
  const stringRuns = [
    { a: [-4.8, teaY + 3.58, -2.35], b: [-5.4, postTopY, -5.82], sag: 0.46, bulbs: 5 },
    { a: [-1.6, teaY + 3.58, -2.35], b: [-1.8, postTopY, -5.82], sag: 0.42, bulbs: 5 },
    { a: [1.6, teaY + 3.58, -2.35], b: [1.8, postTopY, -5.82], sag: 0.42, bulbs: 5 },
    { a: [4.8, teaY + 3.58, -2.35], b: [5.4, postTopY, -5.82], sag: 0.46, bulbs: 5 },
    { a: [-5.4, postTopY, -5.82], b: [-1.8, postTopY, -5.82], sag: 0.34, bulbs: 4 },
    { a: [-1.8, postTopY, -5.82], b: [1.8, postTopY, -5.82], sag: 0.34, bulbs: 4 },
    { a: [1.8, postTopY, -5.82], b: [5.4, postTopY, -5.82], sag: 0.34, bulbs: 4 },
  ];
  for (const run of stringRuns) {
    const wirePts = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const lx = run.a[0] + (run.b[0] - run.a[0]) * u;
      const ly = run.a[1] + (run.b[1] - run.a[1]) * u - Math.sin(u * Math.PI) * run.sag;
      const lz = run.a[2] + (run.b[2] - run.a[2]) * u;
      wirePts.push(tFrame.pt(lx, ly, lz));
    }
    col.decorOverheadMetal.pushPolylineTube(wirePts, 0.016, 5);
    for (let b = 1; b <= run.bulbs; b++) {
      const u = b / (run.bulbs + 1);
      const lx = run.a[0] + (run.b[0] - run.a[0]) * u;
      const ly = run.a[1] + (run.b[1] - run.a[1]) * u - Math.sin(u * Math.PI) * run.sag;
      const lz = run.a[2] + (run.b[2] - run.a[2]) * u;
      const [bx, by, bz] = tFrame.pt(lx, ly, lz);
      pushEdisonBulb(col.edisonBulbs, col.decorOverheadMetal, bx, by, bz, 0.082);
    }
  }

  // --------------------------------------------------------------------------
  // B) 二层马鞍山脊三阶弧形观灯木看台剧场（严格对齐 mountain-builder 阶梯区 z∈[1445.5, 1462.0], y=179.6..181.2m！）
  // --------------------------------------------------------------------------
  const {
    x:ampCx, z:ampCz, yaw:ampYaw, focus:arcFocalZ, halfAngle:arcHalfAng,
    divisions:arcDivs, tiers:tierSpecs,
  } = AMPHITHEATER;
  const aFrame = makeLocalFrame(ampCx, ampCz, ampYaw);

  const ampSamp = sampleFootprintElevation(sampleGround, ampCx, ampCz, 18.0, 2, 12);
  const ampBaseY = Math.min(AMPHI_Y_A - 10.0, ampSamp.minY - 4.5);

  const makeArcSectorRing = (rIn, rOut, a0, a1, divs) => {
    const pts = [];
    for (let i = 0; i <= divs; i++) {
      const a = a0 + (i / divs) * (a1 - a0);
      pts.push([Math.sin(a) * rOut, arcFocalZ + Math.cos(a) * rOut]);
    }
    for (let i = divs; i >= 0; i--) {
      const a = a0 + (i / divs) * (a1 - a0);
      pts.push([Math.sin(a) * rIn, arcFocalZ + Math.cos(a) * rIn]);
    }
    return pts;
  };

  for (let tIdx = 0; tIdx < tierSpecs.length; tIdx++) {
    const ts = tierSpecs[tIdx];
    const sectorLocal = makeArcSectorRing(ts.rIn, ts.rOut, -arcHalfAng, arcHalfAng, arcDivs);
    const sectorWorld = ensureCCW(sectorLocal.map(([lx, lz]) => aFrame.xz(lx, lz)));
    const botWorld = ensureCCW(
      makeArcSectorRing(ts.rIn - 0.35, ts.rOut + 0.55, -arcHalfAng - 0.015, arcHalfAng + 0.015, arcDivs).map(([lx, lz]) =>
        aFrame.xz(lx, lz)
      )
    );
    // 扇形看台的两翼向内收，内弧墙面应朝向下一级木台。
    col.solidStoneDark.pushPrism(botWorld, ampBaseY, sectorWorld, ts.y - 0.30, { concave: true });
    col.solidStoneWarm.pushExtrudedPolygon(sectorWorld, ts.y - 0.30, ts.y - 0.14);
    col.walkWood.pushExtrudedPolygon(sectorWorld, ts.y - 0.14, ts.y);

    const lipPts = [];
    for (let i = 0; i <= arcDivs; i++) {
      const a = -arcHalfAng + (i / arcDivs) * (arcHalfAng * 2);
      const lx = Math.sin(a) * (ts.rIn + 0.04);
      const lz = arcFocalZ + Math.cos(a) * (ts.rIn + 0.04);
      lipPts.push(aFrame.pt(lx, ts.y - 0.14, lz));
    }
    if (col.goldenContour) {
      col.goldenContour.pushPolylineTube(lipPts, 0.052, 6);
    }

    if (ts.bench) {
      const benchArcSpans = [
        [-arcHalfAng + 0.06, -0.11],
        [0.11, arcHalfAng - 0.06],
      ];
      for (const [b0, b1] of benchArcSpans) {
        const benchLocal = makeArcSectorRing(ts.rOut - 0.72, ts.rOut - 0.06, b0, b1, 7);
        const benchWorld = ensureCCW(benchLocal.map(([lx, lz]) => aFrame.xz(lx, lz)));
        col.thinWoodFurn.pushExtrudedPolygon(benchWorld, ts.y - 0.02, ts.y + 0.44);
      }
    }
  }

  // 注册二层弧形观灯看台东西两处绝佳坐席（精确朝向北侧弧心与百里柳江全景！）
  const [ampFocalWx, ampFocalWz] = aFrame.xz(0, arcFocalZ);
  for (const seatCfg of [
    { id: 'amphitheater_west', label: '弧形观灯木看台 · 西席', ang: -0.22, r: 34.45 },
    { id: 'amphitheater_east', label: '弧形观灯木看台 · 东席', ang: 0.20, r: 34.45 },
  ]) {
    const [sx, sz] = aFrame.xz(Math.sin(seatCfg.ang) * seatCfg.r, arcFocalZ + Math.cos(seatCfg.ang) * seatCfg.r);
    const seatYaw = Math.atan2(ampFocalWx - sx, ampFocalWz - sz);
    teaSitSpots.push({
      id: seatCfg.id,
      label: seatCfg.label,
      pos: { x: Number(sx.toFixed(2)), y: Number((AMPHI_Y_B + 0.44).toFixed(2)), z: Number(sz.toFixed(2)) },
      yaw: Number(seatYaw.toFixed(4)),
    });
  }

  // 二层剧场中央与西侧宽石步梯（全部采用 buildFlushStairFlight 消除顶/底踏板与褐色木台共面 Z-fighting，
  // 西阶沿径向垂直衔接弧形木台，梯帮按弧矢回退不切入木甲板！）
  for (const sf of TERRACE_STAIRS) {
    buildFlushStairFlight(col.walkStoneLight, {
      start: sf.a,
      end: sf.b,
      y0: sf.y0,
      y1: sf.y1,
      width: sf.w,
      stepCount: sf.stepCount,
      solidBase: true,
      baseY: Math.min(sf.y0, sf.y1) - 2.6,
      cheekWidth: sf.cheekWidth,
      cheekHeight: sf.cheekHeight,
      cheekEndPullback: sf.cheekEndPullback,
    });
  }

  // 东侧登山口原先只有虚拟平台。用一块石坪对齐主步梯和两侧连接级。
  col.walkStoneLight.pushBox(-261.855, 179.18, 1443.73, 4.91, .44, 3.64, 0);

  // 三层弧形剧场外弧（r = 40.05）低矮花岗岩垛墙 + 暗青铜安全护栏（东端留口直通凌云阁！）
  const rearArcPts = [];
  for (let i = 0; i <= 14; i++) {
    const a = -arcHalfAng + (i / 14) * (arcHalfAng * 1.66);
    rearArcPts.push(aFrame.xz(Math.sin(a) * 40.05, arcFocalZ + Math.cos(a) * 40.05));
  }
  for (let i = 0; i < rearArcPts.length - 1; i++) {
    const pA = rearArcPts[i];
    const pB = rearArcPts[i + 1];
    const mx = (pA[0] + pB[0]) * 0.5;
    const mz = (pA[1] + pB[1]) * 0.5;
    const len = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]) + 0.08;
    const segYaw = Math.atan2(pB[0] - pA[0], pB[1] - pA[1]);
    col.thinStoneLow.pushBox(mx, AMPHI_Y_C + 0.24, mz, 0.34, 0.48, len, segYaw);
    col.thinStoneLow.pushBox(mx, AMPHI_Y_C + 0.50, mz, 0.40, 0.08, len + 0.04, segYaw);
  }
  buildRailingRun(col.thinMetalRail, rearArcPts, AMPHI_Y_C + 0.54, {
    height: 0.62,
    bars: 2,
    postSpacing: 2.2,
    railRadius: 0.026,
    topRailRadius: 0.038,
  });

  // --------------------------------------------------------------------------
  // C) 东南肩重檐翘角「凌云阁」观景大亭 (`(-253.5, 1456.5)`, y=181.6m，严格居南零遮北景，零重叠衔接 Tier 2C！)
  // --------------------------------------------------------------------------
  const lyCx = -253.5;
  const lyCz = 1456.5;
  const lyYaw = 0.24;
  const lyColR = 3.45;
  const lyColH = 3.60;
  const lySamp = sampleFootprintElevation(sampleGround, lyCx, lyCz, 6.2, 2, 10);
  buildTraditionalPavilion(col, datums, {
    cx: lyCx,
    cz: lyCz,
    floorY: LINGYUN_FLOOR_Y,
    baseY: Math.min(LINGYUN_FLOOR_Y - 9.0, lySamp.minY - 5.5),
    sides: 6,
    plinthR: 4.8,
    colR: lyColR,
    colH: lyColH,
    roofSpan: 9.2,
    roofH: 3.15,
    roofCollector: col.roofGlazedOrange,
    ridgeCollector: col.roofGold,
    yaw: lyYaw,
    entrySide: 3, // 面向西北偏西直通三层弧形木看台东肩！
    doubleTier: true,
    skipAutoStairs: true,
    addNightContour: true,
  });

  // 西向宽石梯已由 TERRACE_STAIRS 一起生成。
  // 精确根据 entrySide=3 两柱中点计算「凌云阁」匾额世界坐标与法向朝向
  const lyStartAng = Math.PI / 6 + lyYaw;
  const lyA3 = lyStartAng - (3 / 6) * Math.PI * 2;
  const lyA4 = lyStartAng - (4 / 6) * Math.PI * 2;
  const lyMidAng = (lyA3 + lyA4) * 0.5;
  const lyFaceDist = lyColR * Math.cos(Math.PI / 6) + 0.18;
  const lyPlaqueX = lyCx + Math.cos(lyMidAng) * lyFaceDist;
  const lyPlaqueZ = lyCz + Math.sin(lyMidAng) * lyFaceDist;
  const lyPlaqueYaw = Math.atan2(Math.cos(lyMidAng), Math.sin(lyMidAng));

  const [counterWx, counterWz] = tFrame.xz(0, -2.05);
  const [teaSignWx, teaSignWz] = tFrame.xz(0, -1.78);
  const [teaMenuWx, teaMenuWz] = tFrame.xz(0, 3.78);

  return {
    teaBar: {
      counterPos: {
        x: Number(counterWx.toFixed(2)),
        y: Number(teaY.toFixed(2)),
        z: Number(counterWz.toFixed(2)),
      },
      label: '云顶茶寮 · 柳州油茶 / 手打紫荆柠檬茶',
    },
    teaSignPos: { x: teaSignWx, y: teaY + 3.36, z: teaSignWz, yaw: teaYaw + Math.PI },
    teaMenuPos: { x: teaMenuWx, y: teaY + 3.22, z: teaMenuWz, yaw: teaYaw + Math.PI },
    lingyunPlaquePos: { x: lyPlaqueX, y: LINGYUN_FLOOR_Y + lyColH - 0.16, z: lyPlaqueZ, yaw: lyPlaqueYaw },
    sitSpots: teaSitSpots,
  };
}

/**
 * ============================================================================
 * 子组 3：东脊上站厅 + 北西绝壁观光电梯竖井塔 + 山脚电梯门楼 + 北门迎宾广场 + 4 座橙金半山亭
 * ============================================================================
 */
function buildElevatorTopStationAndEastTerrace(col, datums) {
  const sampleGround = datums.sampleGround;
  const cx = -238.5;
  const cz = 1430.6;
  const yaw = 0.18;
  const frame = makeLocalFrame(cx, cz, yaw);

  const stationY = TIER1_DECK_Y;
  const siteSamp = sampleFootprintElevation(sampleGround, -234.0, 1429.0, 14.5, 2, 12);
  const deepBaseY = Math.min(stationY - 18.0, siteSamp.minY - 8.5);

  // 1) 上站厅与东云台深埋岩基 + 可通行台面（西侧预留 2.1m 宽阔前坪与石木连廊平顺衔接）
  const podiumRing = [
    [-6.8, -4.8],
    [-6.8, 4.8],
    [11.4, 4.8],
    [11.4, -4.8],
  ];
  const podiumBot = podiumRing.map(([lx, lz]) => frame.xz(lx * 1.04, lz * 1.08));
  const podiumTop = podiumRing.map(([lx, lz]) => frame.xz(lx, lz));
  col.solidStoneDark.pushPrism(podiumBot, deepBaseY, podiumTop, stationY - 0.30);
  pushLocalExtrudedPolygon(col.walkStoneLight, frame, podiumRing, stationY - 0.30, stationY);

  // 2) 新中式东云亭厅（暗青铜柱网 + 暖石灰石裙墙 + 杉木格栅 + 磨砂/通透玻璃 + 岭南翘角青瓦飞檐，与云顶茶寮、凌云阁一脉相承！）
  const hallCxLocal = -1.0;
  const hallW = 7.4;
  const hallD = 6.2;
  const hallH = 4.25;
  const [hallWx, hallWz] = frame.xz(hallCxLocal, 0);

  // 暖石灰石勒脚基裙 + 雅致米白灰泥内墙
  frame.box(col.solidStoneWarm, hallCxLocal, stationY + 0.52, 0, hallW + 0.16, 1.04, hallD + 0.16);
  frame.box(col.solidPlaster, hallCxLocal, stationY + 1.04 + (hallH - 1.04) * 0.5, 0, hallW - 0.16, hallH - 1.04, hallD - 0.16);

  // 暗青铜四角及开间新中式立柱 + 深杉木竖格栅
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lx = hallCxLocal + sx * (hallW * 0.5 - 0.10);
      const lz = sz * (hallD * 0.5 - 0.10);
      frame.box(col.solidStoneLight, lx, stationY + 0.24, lz, 0.42, 0.48, 0.42);
      frame.box(col.solidBronze, lx, stationY + hallH * 0.5, lz, 0.26, hallH, 0.26);
    }
  }
  frame.box(col.solidBronze, hallCxLocal, stationY + hallH - 0.10, 0, hallW + 0.26, 0.20, hallD + 0.26);
  frame.box(col.roofGold, hallCxLocal, stationY + hallH - 0.24, 0, hallW + 0.14, 0.06, hallD + 0.14);

  // 东立面新中式青铜磨砂玻璃门厅 + 优雅暖杉木门楣（取代旧蓝色铁皮雨棚）
  const eastFaceX = hallCxLocal + hallW * 0.5;
  frame.box(col.solidBronze, eastFaceX + 0.03, stationY + 1.65, 0, 0.16, 3.30, 3.32);
  frame.box(col.solidFrostedGlass, eastFaceX + 0.07, stationY + 1.56, 0, 0.10, 2.95, 2.96);
  frame.box(col.solidBronze, eastFaceX + 0.11, stationY + 1.56, 0, 0.08, 2.95, 0.10);
  frame.box(col.solidBronze, eastFaceX + 0.11, stationY + 2.40, 0, 0.08, 0.10, 2.96);
  frame.box(col.roofTimberDark, eastFaceX + 0.72, stationY + 3.48, 0, 1.45, 0.14, 3.70);
  frame.box(col.roofGold, eastFaceX + 1.42, stationY + 3.48, 0, 0.08, 0.10, 3.74);

  // 南北立面新中式竖棂高窗 + 暖杉木饰条
  for (const sz of [-1, 1]) {
    for (const wx of [-1.85, 0.0, 1.85]) {
      frame.box(col.solidBronze, hallCxLocal + wx, stationY + 2.55, sz * (hallD * 0.5 + 0.02), 1.32, 1.56, 0.12);
      frame.box(col.solidFrostedGlass, hallCxLocal + wx, stationY + 2.55, sz * (hallD * 0.5 + 0.05), 1.12, 1.36, 0.06);
      frame.box(col.solidTimberDark, hallCxLocal + wx, stationY + 2.55, sz * (hallD * 0.5 + 0.08), 0.07, 1.38, 0.05);
    }
  }
  const westFaceX = hallCxLocal - hallW * 0.5;
  frame.box(col.solidBronze, westFaceX - 0.03, stationY + 1.55, 0, 0.14, 3.10, 2.60);
  frame.box(col.solidFrostedGlass, westFaceX - 0.06, stationY + 1.50, 0, 0.08, 2.80, 2.30);

  // 岭南新中式青瓦翘角飞檐屋顶（100% 实心双面，高空非阻塞）+ 暖金檐口灯带 + 檐下红灯笼
  const hallEaveY = stationY + hallH - 0.02;
  pushSolidUpturnedRoof(col.roofTileDark, hallWx, hallWz, hallW + 2.2, hallD + 2.2, hallEaveY, 3.4, 0.42, 2.20, yaw, {
    sides: 4,
    cornerLift: 0.62,
    cornerFlare: 0.36,
    thickness: 0.24,
    curveSteps: 4,
    edgeSubdiv: 4,
    capTop: true,
    ridgeCollector: col.roofRidgeWhite,
    ridgeSize: 0.16,
  });
  frame.box(col.roofGold, hallCxLocal - 1.65, hallEaveY + 2.48, 0, 0.20, 0.34, 0.22);
  frame.box(col.roofGold, hallCxLocal + 1.65, hallEaveY + 2.48, 0, 0.20, 0.34, 0.22);
  if (col.goldenContour) {
    const hw = (hallW + 1.8) * 0.5;
    const hd = (hallD + 1.8) * 0.5;
    const ePts = [
      frame.pt(hallCxLocal - hw, hallEaveY + 0.04, -hd),
      frame.pt(hallCxLocal + hw, hallEaveY + 0.04, -hd),
      frame.pt(hallCxLocal + hw, hallEaveY + 0.04, hd),
      frame.pt(hallCxLocal - hw, hallEaveY + 0.04, hd),
      frame.pt(hallCxLocal - hw, hallEaveY + 0.04, -hd),
    ];
    col.goldenContour.pushPolylineTube(ePts, 0.072, 6);
  }
  for (const sz of [-1.45, 1.45]) {
    const [lx, lz] = frame.xz(eastFaceX + 0.85, sz);
    pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, lx, stationY + 3.40, lz, 0.19, 0.48);
  }

  // 3) 东侧暖木嵌花方形观景平台与南北全段护栏（含厅侧走廊安全护栏）
  frame.box(col.walkWood, 7.1, stationY + 0.014, 0, 7.2, 0.026, 7.6);
  for (const sz of [-1, 1]) {
    frame.box(col.thinStoneLow, 7.1, stationY + 0.30, sz * 4.55, 8.2, 0.60, 0.34);
    frame.box(col.thinStoneLow, 7.1, stationY + 0.64, sz * 4.55, 8.4, 0.08, 0.42);
    buildRailingRun(
      col.thinMetalRail,
      [frame.xz(3.1, sz * 4.55), frame.xz(11.1, sz * 4.55)],
      stationY + 0.68,
      { height: 0.54, bars: 2, postSpacing: 2.0, railRadius: 0.026, topRailRadius: 0.038 }
    );
    buildRailingRun(
      col.thinMetalRail,
      [frame.xz(-6.6, sz * 4.55), frame.xz(2.9, sz * 4.55)],
      stationY + 0.02,
      { height: 1.12, bars: 3, postSpacing: 2.1, railRadius: 0.026, topRailRadius: 0.040 }
    );
    // 西侧前坪南北翼护栏（留出中央 lz ∈ [-2.0, +2.0] 连廊敞开通道）
    buildRailingRun(
      col.thinMetalRail,
      [frame.xz(-6.6, sz * 4.55), frame.xz(-6.6, sz * 2.05)],
      stationY + 0.02,
      { height: 1.12, bars: 3, postSpacing: 1.25, railRadius: 0.026, topRailRadius: 0.040 }
    );
  }

  // 4) 东悬崖小弧形观景台 + 暖金轮廓灯带（紧贴 podiumRing 东缘 lx=11.40 零重叠起始）
  const arcCxLocal = 11.42;
  const arcR = 4.2;
  const eastArcSegs = 14;
  const eastArcRing = [[arcCxLocal, -arcR]];
  for (let i = 0; i <= eastArcSegs; i++) {
    const a = -Math.PI * 0.5 + (i / eastArcSegs) * Math.PI;
    eastArcRing.push([arcCxLocal + Math.cos(a) * arcR, Math.sin(a) * arcR]);
  }
  eastArcRing.push([arcCxLocal, arcR]);

  const eastArcBotWorld = eastArcRing.map(([lx, lz]) => frame.xz(lx + (lx > arcCxLocal ? 0.45 : 0), lz * 1.06));
  const eastArcTopWorld = eastArcRing.map(([lx, lz]) => frame.xz(lx, lz));
  col.solidStoneDark.pushPrism(eastArcBotWorld, deepBaseY, eastArcTopWorld, stationY - 0.24);
  pushLocalExtrudedPolygon(col.walkStoneLight, frame, eastArcRing, stationY - 0.24, stationY);

  const eastRailPts = [];
  const eastGlowPts = [];
  for (let i = 0; i <= eastArcSegs; i++) {
    const a = -Math.PI * 0.5 + (i / eastArcSegs) * Math.PI;
    eastRailPts.push(frame.xz(arcCxLocal + Math.cos(a) * (arcR - 0.16), Math.sin(a) * (arcR - 0.16)));
    eastGlowPts.push(frame.pt(arcCxLocal + Math.cos(a) * (arcR + 0.08), stationY - 0.10, Math.sin(a) * (arcR + 0.08)));
  }
  buildRailingRun(col.thinMetalRail, eastRailPts, stationY + 0.02, {
    height: 1.18,
    bars: 3,
    postSpacing: 1.35,
    railRadius: 0.028,
    topRailRadius: 0.042,
    postRadius: 0.036,
  });
  if (col.goldenContour) {
    col.goldenContour.pushPolylineTube(eastGlowPts, 0.068, 6);
  }

  // 东崖低位支撑岩块（深埋至陡坡底，严格压在 171m 以下零挡北景）
  const [er2x, er2z] = frame.xz(13.2, 4.8);
  const er2Samp = sampleFootprintElevation(sampleGround, er2x, er2z, 4.0, 2, 8);
  const er2BaseY = Math.min(er2Samp.minY - 10.0, deepBaseY);
  pushKarstRock(col.solidKarst, er2x, er2BaseY, er2z, 2.4, Math.max(6.0, 171.0 - er2BaseY), 2.1, 2202, {
    slices: 9,
    stacks: 5,
    jaggedness: 0.28,
    topFlatness: 0.18,
  });
}

/**
 * 北西绝壁嵌岩式玻璃观光电梯竖井塔 (`(-336, 1384)`, yaw=0.42, 66m -> 168m)。
 */
function buildCliffElevatorShaftTower(col, datums) {
  const sampleGround = datums.sampleGround;
  const cx = -336.0;
  const cz = 1384.0;
  const yaw = 0.42;
  const frame = makeLocalFrame(cx, cz, yaw);

  const shaftSamp = sampleFootprintElevation(sampleGround, cx, cz, 7.5, 2, 8);
  const footingBaseY = Math.min(48.0, shaftSamp.minY - 8.0);
  const shaftY0 = 66.0;
  const shaftY1 = 168.0;
  const shaftH = shaftY1 - shaftY0;

  // 1) 重型嵌岩青石锚岩基座
  pushBatteredBrickBox(col.solidStoneDark, cx, footingBaseY, cz, 8.4, 7.4, shaftY0 - footingBaseY, yaw, {
    batter: 0.55,
    addCourses: true,
    courseSpacing: 2.2,
    courseHeight: 0.14,
    courseOutset: 0.05,
    addCoping: true,
    copingCollector: col.solidStoneLight,
    copingHeight: 0.42,
    copingOutset: 0.16,
  });

  // 2) 嵌岩喀斯特峰岩（所有顶高严格 <= 170m，绝不侵占 178.6m 山顶视线！）
  const hugRocks = [
    [-5.4, 52.0, 1.2, 4.4, 62.0, 4.2, 3101],
    [-4.8, 96.0, 2.0, 4.2, 58.0, 4.4, 3102],
    [-4.5, 134.0, 2.8, 3.8, 34.0, 4.0, 3103],
    [5.4, 50.0, 1.0, 4.6, 66.0, 4.4, 3104],
    [4.9, 98.0, 2.2, 4.3, 56.0, 4.2, 3105],
    [4.6, 136.0, 3.0, 3.9, 32.0, 4.0, 3106],
    [0.0, 48.0, 4.8, 6.4, 78.0, 4.8, 3107],
    [-1.6, 108.0, 5.2, 5.8, 60.0, 4.6, 3108],
    [2.0, 114.0, 5.4, 5.6, 54.0, 4.6, 3109],
    [-6.6, 44.0, -0.8, 3.4, 34.0, 3.2, 3110],
    [6.6, 44.0, -0.6, 3.6, 36.0, 3.2, 3111],
  ];
  for (const [lx, ry0, lz, rx, rh, rz, seed] of hugRocks) {
    const [wx, wz] = frame.xz(lx, lz);
    pushKarstRock(col.solidKarst, wx, ry0, wz, rx, rh, rz, seed, {
      slices: 9,
      stacks: 6,
      jaggedness: 0.32,
      topFlatness: 0.16,
      strata: 0.18,
      lean: 0.08,
      yaw: yaw + (seed % 5) * 0.25,
    });
  }

  // 3) 后侧贴崖剪力核心筒 + 前部双联全景玻璃钢构竖井
  const shaftW = 5.6;
  const frontD = 2.8;
  frame.box(col.solidStoneWarm, 0, shaftY0 + shaftH * 0.5, 1.45, shaftW, shaftH, 1.70);

  const frontCenterZ = -0.82;
  const frontMinZ = frontCenterZ - frontD * 0.5;
  const frontMaxZ = frontCenterZ + frontD * 0.5;

  const colPositions = [
    [-shaftW * 0.5, frontMinZ],
    [0, frontMinZ],
    [shaftW * 0.5, frontMinZ],
    [-shaftW * 0.5, frontMaxZ],
    [0, frontMaxZ],
    [shaftW * 0.5, frontMaxZ],
  ];
  for (const [lx, lz] of colPositions) {
    frame.box(col.solidMetalDark, lx, shaftY0 + shaftH * 0.5, lz, 0.34, shaftH, 0.34);
  }

  if (col.goldenContour) {
    for (const [lx, lz] of [
      [-shaftW * 0.5 - 0.14, frontMinZ - 0.12],
      [shaftW * 0.5 + 0.14, frontMinZ - 0.12],
      [-shaftW * 0.5 - 0.14, frontMaxZ + 0.08],
      [shaftW * 0.5 + 0.14, frontMaxZ + 0.08],
    ]) {
      col.goldenContour.pushTube(
        frame.pt(lx, shaftY0 + 0.5, lz),
        frame.pt(lx, shaftY1 + 3.8, lz),
        0.12,
        6
      );
    }
  }

  const numTiers = Math.max(10, Math.round(shaftH / 8.5));
  for (let t = 0; t <= numTiers; t++) {
    const ty = shaftY0 + t * (shaftH / numTiers);
    frame.box(col.solidMetalDark, 0, ty, frontMinZ, shaftW + 0.16, 0.26, 0.30);
    frame.box(col.solidMetalDark, -shaftW * 0.5, ty, frontCenterZ, 0.28, 0.26, frontD);
    frame.box(col.solidMetalDark, shaftW * 0.5, ty, frontCenterZ, 0.28, 0.26, frontD);

    if (t < numTiers && t % 2 === 0) {
      const tyNext = shaftY0 + (t + 1) * (shaftH / numTiers);
      for (const sx of [-shaftW * 0.5, shaftW * 0.5]) {
        col.solidMetalDark.pushStrut(frame.pt(sx, ty, frontMinZ), frame.pt(sx, tyNext, frontMaxZ), 0.13, 0.13);
        col.solidMetalDark.pushStrut(frame.pt(sx, ty, frontMaxZ), frame.pt(sx, tyNext, frontMinZ), 0.13, 0.13);
      }
    }
  }

  frame.box(col.solidGlassShaft, -shaftW * 0.25, shaftY0 + shaftH * 0.5, frontMinZ + 0.08, shaftW * 0.45, shaftH - 0.6, 0.14);
  frame.box(col.solidGlassShaft, shaftW * 0.25, shaftY0 + shaftH * 0.5, frontMinZ + 0.08, shaftW * 0.45, shaftH - 0.6, 0.14);
  frame.box(col.solidGlassShaft, -shaftW * 0.5 + 0.08, shaftY0 + shaftH * 0.5, frontCenterZ, 0.14, shaftH - 0.6, frontD - 0.36);
  frame.box(col.solidGlassShaft, shaftW * 0.5 - 0.08, shaftY0 + shaftH * 0.5, frontCenterZ, 0.14, shaftH - 0.6, frontD - 0.36);

  for (const lx of [-shaftW * 0.25, shaftW * 0.25]) {
    frame.box(col.solidMetalDark, lx - 0.86, shaftY0 + shaftH * 0.5, frontCenterZ + 0.36, 0.09, shaftH - 1.2, 0.09);
    frame.box(col.solidMetalDark, lx + 0.86, shaftY0 + shaftH * 0.5, frontCenterZ + 0.36, 0.09, shaftH - 1.2, 0.09);
  }

  // 4) 塔顶观景转换厅与扁平冠盖（168m -> 171.8m）
  frame.box(col.solidMetalDark, 0, shaftY1 + 0.22, -0.1, shaftW + 0.9, 0.44, 5.0);
  frame.box(col.solidPlaster, 0, shaftY1 + 2.00, 0.1, shaftW + 0.30, 3.12, 4.4);
  frame.box(col.solidGlassShaft, 0, shaftY1 + 1.95, -2.12, shaftW - 0.5, 2.20, 0.14);
  frame.box(col.solidMetalDark, 0, shaftY1 + 3.78, 0.1, shaftW + 1.1, 0.46, 5.2);
  frame.box(col.roofGold, 0, shaftY1 + 3.56, -2.38, shaftW + 0.4, 0.14, 0.16);
  if (col.goldenContour) {
    const crownY = shaftY1 + 3.88;
    const hw = shaftW * 0.5 + 0.48;
    col.goldenContour.pushTube(frame.pt(-hw, crownY, -2.48), frame.pt(hw, crownY, -2.48), 0.14, 6);
    col.goldenContour.pushTube(frame.pt(-hw, crownY, -2.48), frame.pt(-hw, crownY, 2.58), 0.11, 6);
    col.goldenContour.pushTube(frame.pt(hw, crownY, -2.48), frame.pt(hw, crownY, 2.58), 0.11, 6);
  }

  // 5) 顶部贴崖玻璃连廊接崖壁
  const bridgeStartZ = 2.1;
  const bridgeLen = 12.0;
  const bridgeEndZ = bridgeStartZ + bridgeLen;
  const bridgeZMid = bridgeStartZ + bridgeLen * 0.5;
  const bridgeY0 = shaftY1 - 1.0;
  const bridgeH = 3.2;
  frame.box(col.solidMetalDark, 0, bridgeY0, bridgeZMid, 3.3, 0.40, bridgeLen);
  frame.box(col.decorOverheadMetal, 0, bridgeY0 + bridgeH, bridgeZMid, 3.5, 0.36, bridgeLen + 0.3);
  frame.box(col.solidGlassShaft, -1.50, bridgeY0 + bridgeH * 0.5, bridgeZMid, 0.14, bridgeH - 0.45, bridgeLen - 0.5);
  frame.box(col.solidGlassShaft, 1.50, bridgeY0 + bridgeH * 0.5, bridgeZMid, 0.14, bridgeH - 0.45, bridgeLen - 0.5);
  for (let bz = bridgeStartZ + 1.2; bz <= bridgeEndZ - 0.4; bz += 2.6) {
    frame.box(col.solidMetalDark, -1.56, bridgeY0 + bridgeH * 0.5, bz, 0.18, bridgeH, 0.18);
    frame.box(col.solidMetalDark, 1.56, bridgeY0 + bridgeH * 0.5, bz, 0.18, bridgeH, 0.18);
  }
  if (col.goldenContour) {
    for (const sx of [-1.72, 1.72]) {
      col.goldenContour.pushTube(
        frame.pt(sx, bridgeY0 + bridgeH + 0.16, bridgeStartZ),
        frame.pt(sx, bridgeY0 + bridgeH + 0.16, bridgeEndZ),
        0.10,
        6
      );
    }
  }
  const [pierWx, pierWz] = frame.xz(0, bridgeEndZ - 0.8);
  const pierGroundY = sampleGround(pierWx, pierWz);
  const pierH = Math.max(6.0, bridgeY0 - 0.2 - (pierGroundY - 5.0));
  frame.box(col.solidStoneDark, 0, bridgeY0 - 0.2 - pierH * 0.5, bridgeEndZ - 0.8, 3.8, pierH, 3.2);
  frame.box(col.solidStoneLight, 0, bridgeY0 + bridgeH * 0.5, bridgeEndZ + 0.4, 4.2, bridgeH + 1.1, 1.5);

  return {
    frame,
    cx,
    cz,
    yaw,
    shaftW,
    frontCenterZ,
    minCabinY: 72.0,
    maxCabinY: 162.0,
  };
}

/**
 * 西北山麓竖井电梯入口门楼 (`(-388, 1298)`)。
 */
function buildFootElevatorEntranceGate(col, datums) {
  const sampleGround = datums.sampleGround;
  const cx = -388.0;
  const cz = 1298.0;
  const yaw = 0.26;
  const frame = makeLocalFrame(cx, cz, yaw);

  const footSamp = sampleFootprintElevation(sampleGround, cx, cz, 8.5, 2, 10);
  const plazaY = Math.max(footSamp.centerY + 0.45, 4.85);
  const baseY = Math.min(0.0, footSamp.minY - 3.2);

  pushBatteredBrickBox(col.solidStoneDark, cx, baseY, cz, 14.8, 10.0, plazaY - 0.22 - baseY, yaw, {
    batter: 0.30,
    addCourses: true,
    courseSpacing: 1.4,
    courseHeight: 0.09,
    courseOutset: 0.035,
  });
  frame.box(col.walkStoneLight, 0, plazaY - 0.11, 0, 14.2, 0.22, 9.4);
  frame.box(col.walkStoneWarm, 0, plazaY + 0.015, -1.2, 9.6, 0.03, 5.4);

  const [stAx, stAz] = frame.xz(0, -4.65);
  const [stBx, stBz] = frame.xz(0, -7.65);
  const stEndGroundY = sampleGround(stBx, stBz);
  buildStairFlight(col.walkStoneLight, {
    start: [stAx, stAz],
    end: [stBx, stBz],
    y0: plazaY,
    y1: Math.max(baseY + 1.0, stEndGroundY + 0.12),
    width: 6.2,
    riserHeight: 0.16,
    solidBase: true,
    baseY,
    cheekWidth: 0.34,
    cheekHeight: 0.36,
  });

  const gateZ = 2.0;
  const portalW = 10.6;
  const portalD = 4.6;
  const portalH = 6.2;
  const archW = 3.8;
  const archSpringY = plazaY + 2.55;
  const archR = archW * 0.5;

  const pierW = (portalW - archW) * 0.5;
  for (const sx of [-1, 1]) {
    const px = sx * (archW * 0.5 + pierW * 0.5);
    frame.box(col.solidStoneWarm, px, plazaY + 0.45, gateZ, pierW + 0.16, 0.90, portalD + 0.16);
    frame.box(col.solidStoneLight, px, plazaY + portalH * 0.5, gateZ, pierW, portalH, portalD);
    frame.box(col.solidStoneWarm, sx * (archW * 0.5 + 0.32), plazaY + portalH * 0.5, gateZ - portalD * 0.5 - 0.06, 0.48, portalH - 0.3, 0.18);
    frame.box(col.solidStoneWarm, sx * (portalW * 0.5 - 0.32), plazaY + portalH * 0.5, gateZ - portalD * 0.5 - 0.06, 0.48, portalH - 0.3, 0.18);
  }
  const spandrelY0 = archSpringY + archR - 0.05;
  const spandrelH = plazaY + portalH - spandrelY0;
  frame.box(col.solidStoneLight, 0, spandrelY0 + spandrelH * 0.5, gateZ, archW + 0.4, spandrelH, portalD);
  frame.box(col.solidStoneDark, 0, plazaY + 2.3, gateZ + 1.45, archW + 0.3, 4.6, 1.6);
  frame.box(col.solidMetalDark, 0, plazaY + 1.55, gateZ + 0.55, 3.2, 3.1, 0.16);
  frame.box(col.solidGlassWindow, 0, plazaY + 1.50, gateZ + 0.50, 2.8, 2.8, 0.08);

  const archSegs = 11;
  for (let i = 0; i < archSegs; i++) {
    const a0 = (i / archSegs) * Math.PI;
    const a1 = ((i + 1) / archSegs) * Math.PI;
    const aMid = (a0 + a1) * 0.5;
    const vx = Math.cos(aMid) * (archR + 0.20);
    const vy = archSpringY + Math.sin(aMid) * (archR + 0.20);
    const isKey = i === Math.floor(archSegs / 2);
    const segArc = (archR + 0.20) * (a1 - a0) + 0.06;
    const [wx, wy, wz] = frame.pt(vx, vy, gateZ - portalD * 0.5 - 0.08);
    col.solidStoneWarm.pushOrientedBox(wx, wy, wz, isKey ? 0.56 : 0.42, segArc, isKey ? 0.34 : 0.22, 0, yaw, aMid);
    const [ix, iy, iz] = frame.pt(Math.cos(aMid) * (archR + 0.15), archSpringY + Math.sin(aMid) * (archR + 0.15), gateZ - 0.3);
    col.solidStoneLight.pushOrientedBox(ix, iy, iz, 0.42, segArc + 0.04, portalD - 0.8, 0, yaw, aMid);
  }
  for (const sx of [-1, 1]) {
    frame.box(col.solidStoneLight, sx * 1.48, archSpringY + 1.42, gateZ, 0.96, 0.96, portalD);
  }

  frame.box(col.solidStoneWarm, 0, plazaY + portalH + 0.18, gateZ, portalW + 0.7, 0.36, portalD + 0.7);
  const [gateWx, gateWz] = frame.xz(0, gateZ);
  pushSolidGableRoof(col.roofTileDark, gateWx, gateWz, portalW + 0.2, portalD + 0.2, plazaY + portalH + 0.34, 1.55, yaw, {
    overhang: 0.55,
    thickness: 0.22,
    hipped: true,
    ridgeCollector: col.roofRidgeWhite,
    ridgeHeight: 0.20,
    ridgeWidth: 0.22,
  });

  frame.box(col.decorOverheadMetal, 0, plazaY + 4.92, gateZ - portalD * 0.5 - 0.72, 5.2, 0.16, 1.45);
  frame.box(col.roofPlaqueBlue, 0, plazaY + 5.42, gateZ - portalD * 0.5 - 0.18, 4.4, 0.82, 0.16);
  frame.box(col.roofGold, 0, plazaY + 5.79, gateZ - portalD * 0.5 - 0.26, 4.48, 0.08, 0.08);
  frame.box(col.roofGold, 0, plazaY + 5.05, gateZ - portalD * 0.5 - 0.26, 4.48, 0.08, 0.08);

  for (const sx of [-1, 1]) {
    frame.box(col.solidMetalDark, sx * 3.6, plazaY + 2.25, gateZ - portalD * 0.5 - 0.05, 1.65, 1.45, 0.14);
    frame.box(col.solidGlassWindow, sx * 3.6, plazaY + 2.25, gateZ - portalD * 0.5 - 0.08, 1.42, 1.22, 0.06);
    const [lx, lz] = frame.xz(sx * 2.45, gateZ - portalD * 0.5 - 0.55);
    pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, lx, plazaY + 4.82, lz, 0.22, 0.54);
    const [rx, rz] = frame.xz(sx * 6.4, gateZ + 1.8);
    pushKarstRock(col.solidKarst, rx, baseY + 1.5, rz, 2.2, 6.8, 1.9, 2400 + (sx > 0 ? 1 : 2), {
      slices: 8,
      stacks: 5,
      jaggedness: 0.30,
      topFlatness: 0.15,
    });
  }
}

/**
 * 升级北门公园迎宾广场 (`(-260, 1255)`) + 岭南三开间青瓦石牌门 + 牌门后层叠景观石花坛与「马鞍山公园 · 登顶看亮灯」迎宾石碑。
 */
function buildNorthGatePlaza(col, datums) {
  const sampleGround = datums.sampleGround;
  const cx = -260.0;
  const cz = 1255.0;
  const yaw = 0.08;
  const frame = makeLocalFrame(cx, cz, yaw);

  const plazaSamp = sampleFootprintElevation(sampleGround, cx, cz, 12.0, 2, 12);
  const plazaY = Math.max(plazaSamp.centerY + 0.35, 4.05);
  const baseY = Math.min(-0.6, plazaSamp.minY - 3.0);

  // 1) 欢迎石坪深埋基座与可通行浅灰花岗岩广场（南缘止于 lz=+4.4，无缝让位给青石登山步梯 (-260, 1258)！）
  const plazaCenterZ = -1.25;
  const plazaDepth = 11.4; // lz ∈ [-6.95, +4.45]
  const [pBoxX, pBoxZ] = frame.xz(0, plazaCenterZ);
  pushBatteredBrickBox(col.solidStoneDark, pBoxX, baseY, pBoxZ, 22.0, plazaDepth + 0.5, plazaY - 0.24 - baseY, yaw, {
    batter: 0.28,
    addCourses: true,
    courseSpacing: 1.3,
    courseHeight: 0.08,
    courseOutset: 0.03,
  });
  frame.box(col.walkStoneLight, 0, plazaY - 0.12, plazaCenterZ, 21.4, 0.24, plazaDepth);
  frame.box(col.walkStoneWarm, 0, plazaY + 0.015, -1.4, 13.4, 0.03, 8.6);
  const [emX, emZ] = frame.xz(0, -1.8);
  col.walkStoneLight.pushCylinder(emX, plazaY + 0.028, emZ, 2.35, 2.35, 0.026, 24);
  col.walkStoneWarm.pushCylinder(emX, plazaY + 0.054, emZ, 1.55, 1.55, 0.022, 20);

  // 北向宽石礼仪台阶（宽度 9.2m，与东侧新中式电梯大厅保持 >1.1m 清爽通道！）
  const [nStA_x, nStA_z] = frame.xz(0, -6.95);
  const [nStB_x, nStB_z] = frame.xz(0, -10.35);
  const nEndGroundY = sampleGround(nStB_x, nStB_z);
  buildStairFlight(col.walkStoneLight, {
    start: [nStA_x, nStA_z],
    end: [nStB_x, nStB_z],
    y0: plazaY,
    y1: Math.max(baseY + 0.8, nEndGroundY + 0.10),
    width: 9.2,
    riserHeight: 0.16,
    solidBase: true,
    baseY,
    cheekWidth: 0.40,
    cheekHeight: 0.34,
  });

  // 2) 三开间岭南青瓦石牌门（lz = +2.6）
  const gateZ = 2.6;
  const colXs = [-5.8, -2.5, 2.5, 5.8];
  const colHeights = [4.55, 5.85, 5.85, 4.55];

  for (let i = 0; i < 4; i++) {
    const lx = colXs[i];
    const ch = colHeights[i];
    const [wx, wz] = frame.xz(lx, gateZ);
    frame.box(col.solidStoneWarm, lx, plazaY + 0.28, gateZ, 1.18, 0.56, 1.24);
    frame.box(col.solidStoneLight, lx, plazaY + 0.86, gateZ, 0.96, 0.62, 1.02);
    frame.box(col.solidStoneLight, lx, plazaY + 0.72, gateZ - 0.72, 0.36, 0.86, 0.54);
    frame.box(col.solidStoneLight, lx, plazaY + 0.72, gateZ + 0.72, 0.36, 0.86, 0.54);
    col.solidTimberRed.pushCylinder(wx, plazaY + 1.16, wz, 0.28, 0.25, ch - 1.16, 12);
    frame.box(col.roofTimberRed, lx, plazaY + ch - 0.08, gateZ, 0.78, 0.28, 0.78);
    frame.box(col.roofGold, lx, plazaY + ch - 0.26, gateZ, 0.62, 0.10, 0.62);
  }

  frame.box(col.roofStoneLight, 0, plazaY + 4.85, gateZ, 5.0, 0.44, 0.54);
  frame.box(col.roofTimberRed, 0, plazaY + 5.65, gateZ, 5.4, 0.34, 0.58);
  for (const sx of [-1, 1]) {
    const midX = sx * 4.15;
    frame.box(col.roofStoneLight, midX, plazaY + 3.82, gateZ, 3.25, 0.36, 0.46);
    frame.box(col.roofTimberRed, midX, plazaY + 4.40, gateZ, 3.35, 0.28, 0.50);
    frame.box(col.roofStoneWarm, midX, plazaY + 4.12, gateZ, 2.70, 0.28, 0.28);
  }

  const [cRoofX, cRoofZ] = frame.xz(0, gateZ);
  pushSolidUpturnedRoof(col.roofTileDark, cRoofX, cRoofZ, 6.8, 3.4, plazaY + 5.82, 2.4, 0.34, 1.95, yaw, {
    sides: 4,
    cornerLift: 0.68,
    cornerFlare: 0.40,
    thickness: 0.22,
    curveSteps: 3,
    edgeSubdiv: 4,
    capTop: true,
    ridgeCollector: col.roofRidgeWhite,
    ridgeSize: 0.16,
  });
  frame.box(col.roofGold, -1.18, plazaY + 8.08, gateZ, 0.24, 0.42, 0.26);
  frame.box(col.roofGold, 1.18, plazaY + 8.08, gateZ, 0.24, 0.42, 0.26);

  for (const sx of [-1, 1]) {
    const [sRoofX, sRoofZ] = frame.xz(sx * 4.45, gateZ);
    pushSolidUpturnedRoof(col.roofTileDark, sRoofX, sRoofZ, 4.4, 2.9, plazaY + 4.54, 1.5, 0.28, 1.48, yaw, {
      sides: 4,
      cornerLift: 0.56,
      cornerFlare: 0.34,
      thickness: 0.20,
      curveSteps: 3,
      edgeSubdiv: 4,
      capTop: true,
      ridgeCollector: col.roofRidgeWhite,
      ridgeSize: 0.14,
    });
  }

  // 牌门暖金夜景勾边与 4 盏传统红灯笼
  if (col.goldenContour) {
    col.goldenContour.pushTube(frame.pt(-3.2, plazaY + 5.84, gateZ - 1.55), frame.pt(3.2, plazaY + 5.84, gateZ - 1.55), 0.08, 6);
    col.goldenContour.pushTube(frame.pt(-6.4, plazaY + 4.56, gateZ - 1.32), frame.pt(-2.3, plazaY + 4.56, gateZ - 1.32), 0.065, 6);
    col.goldenContour.pushTube(frame.pt(2.3, plazaY + 4.56, gateZ - 1.32), frame.pt(6.4, plazaY + 4.56, gateZ - 1.32), 0.065, 6);
  }
  for (const lx of [-4.15, -1.35, 1.35, 4.15]) {
    const lTopY = Math.abs(lx) < 2.0 ? plazaY + 4.66 : plazaY + 3.66;
    const [wx, wz] = frame.xz(lx, gateZ);
    pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, wx, lTopY, wz, 0.24, 0.58);
  }

  // 3) 广场两侧岭南青瓦石矮景墙、前侧石花坛与北缘石球车挡
  for (const sx of [-1, 1]) {
    frame.box(col.solidStoneWarm, sx * 8.4, plazaY + 0.62, gateZ, 4.4, 1.24, 0.48);
    frame.box(col.solidPlaster, sx * 8.4, plazaY + 0.80, gateZ, 3.8, 0.72, 0.52);
    const [wRoofX, wRoofZ] = frame.xz(sx * 8.4, gateZ);
    pushSolidGableRoof(col.roofTileDark, wRoofX, wRoofZ, 4.5, 0.58, plazaY + 1.22, 0.32, yaw, {
      overhang: 0.16,
      thickness: 0.12,
      ridgeCollector: col.roofRidgeWhite,
      ridgeHeight: 0.10,
      ridgeWidth: 0.12,
    });
    // 前侧双层景石花坛
    frame.box(col.solidStoneLight, sx * 7.8, plazaY + 0.34, -4.4, 4.2, 0.68, 2.8);
    frame.box(col.solidStoneDark, sx * 7.8, plazaY + 0.64, -4.4, 3.6, 0.14, 2.2);
    const [rkx, rkz] = frame.xz(sx * 7.8, -4.4);
    pushKarstRock(col.solidKarst, rkx, plazaY + 0.55, rkz, 1.10, 1.85, 0.90, 2500 + (sx > 0 ? 1 : 2), {
      slices: 8,
      stacks: 4,
      jaggedness: 0.30,
      topFlatness: 0.14,
    });
    const [lfX, lfZ] = frame.xz(sx * 6.9, -4.4);
    pushPlanterLeafCluster(col.decorFoliage, lfX, plazaY + 0.68, lfZ, 1.15, sx > 0 ? 7 : 3);
  }

  for (const bx of [-4.2, -2.5, -0.85, 0.85, 2.5, 4.2]) {
    const [wx, wz] = frame.xz(bx, -6.25);
    col.thinStoneLow.pushCylinder(wx, plazaY, wz, 0.22, 0.18, 0.42, 10);
    col.thinStoneLow.pushCylinder(wx, plazaY + 0.42, wz, 0.24, 0.20, 0.18, 10);
    col.thinStoneLow.pushCylinder(wx, plazaY + 0.60, wz, 0.20, 0.08, 0.12, 10);
  }

  // 4) 牌门后两侧层叠景观石花坛（对称夹抱青石登山步梯起点，零挡中轴！）
  for (const sx of [-1, 1]) {
    const px = sx * 6.8;
    const pz = 3.85;
    frame.box(col.solidStoneWarm, px, plazaY + 0.26, pz, 4.2, 0.52, 2.2);
    frame.box(col.solidStoneLight, px, plazaY + 0.54, pz, 4.4, 0.08, 2.4);
    frame.box(col.solidStoneWarm, px + sx * 0.40, plazaY + 0.72, pz + 0.20, 2.7, 0.44, 1.5);
    frame.box(col.solidStoneLight, px + sx * 0.40, plazaY + 0.96, pz + 0.20, 2.85, 0.07, 1.65);
    const [r2x, r2z] = frame.xz(px + sx * 0.50, pz + 0.20);
    pushKarstRock(col.solidKarst, r2x, plazaY + 0.85, r2z, 0.90, 1.60, 0.76, 2600 + (sx > 0 ? 3 : 1), {
      slices: 8,
      stacks: 4,
      jaggedness: 0.28,
      topFlatness: 0.16,
    });
    const [f1x, f1z] = frame.xz(px - sx * 0.80, pz - 0.1);
    const [f2x, f2z] = frame.xz(px + sx * 0.1, pz + 0.25);
    pushPlanterLeafCluster(col.decorFoliage, f1x, plazaY + 0.56, f1z, 1.05, sx > 0 ? 11 : 5);
    pushPlanterLeafCluster(col.decorFoliage, f2x, plazaY + 0.96, f2z, 0.92, sx > 0 ? 13 : 9);
  }

  // 5) 牌门后东侧雕石迎宾碑（「马鞍山公园 · 登顶看亮灯」，偏东朝西北迎宾，完全避让中央登山梯！）
  const [steleX, steleZ] = frame.xz(3.85, 3.85);
  const steleYaw = yaw + 0.28;
  const sFrame = makeLocalFrame(steleX, steleZ, steleYaw);
  sFrame.box(col.solidStoneDark, 0, plazaY + 0.20, 0, 2.75, 0.40, 0.92);
  sFrame.box(col.solidStoneWarm, 0, plazaY + 0.48, 0, 2.48, 0.18, 0.76);
  sFrame.box(col.solidStoneLight, 0, plazaY + 1.38, 0, 2.28, 1.64, 0.40);
  sFrame.box(col.solidBronze, 0, plazaY + 2.24, 0, 2.44, 0.12, 0.52);
  if (col.goldenContour) {
    col.goldenContour.pushTube(sFrame.pt(-1.12, plazaY + 2.18, -0.24), sFrame.pt(1.12, plazaY + 2.18, -0.24), 0.028, 6);
  }

  const [archPlaqueX, archPlaqueZ] = frame.xz(0, gateZ);
  return {
    plazaY,
    archPlaquePos: { x: archPlaqueX, y: plazaY + 5.26, z: archPlaqueZ, yaw },
    welcomeStelePos: { x: steleX, y: plazaY + 1.40, z: steleZ, yaw: steleYaw + Math.PI },
  };
}

/**
 * 升级新中式绝壁观光电梯地面大厅 (`(-252.5, 1244.5)`)：
 * 暗青铜柱网 + 暖石灰石裙墙与背墙 + 磨砂双开玻璃电梯门 + 岭南翘角青瓦亭顶，
 * 与北门牌坊浑然一体，并 100% 保持 (-252.5, 1244.5, r=2.5) 实心碰撞通过 verify-collision.mjs！
 */
function buildNeoChineseElevatorLobby(col, portalGroundY) {
  const px = -252.5;
  const pz = 1244.5;
  const py = portalGroundY;
  const yaw = 0.08;
  const frame = makeLocalFrame(px, pz, yaw);

  // 1) 深埋青石台基（防坡地悬空）+ 暖石灰石迎宾踏步坪（walkable=true, obstacle=false）
  pushBatteredBrickBox(col.solidStoneDark, px, py - 2.6, pz, 5.6, 4.1, 2.6, yaw, { batter: 0.18 });
  frame.box(col.walkStoneLight, 0, py + 0.13, 0, 5.2, 0.26, 3.8);
  frame.box(col.walkStoneWarm, 0, py + 0.07, -2.22, 4.2, 0.14, 0.72);
  if (col.goldenContour) {
    col.goldenContour.pushTube(frame.pt(-1.85, py + 0.27, -1.78), frame.pt(1.85, py + 0.27, -1.78), 0.032, 6);
  }

  // 2) 6 根新中式暗青铜立柱 + 暖石灰石柱础（obstacle=true）
  const lobbyH = 4.10;
  const colPts = [
    [-2.20, -1.45],
    [-1.48, -1.45],
    [1.48, -1.45],
    [2.20, -1.45],
    [-2.20, 1.45],
    [2.20, 1.45],
  ];
  for (const [lx, lz] of colPts) {
    frame.box(col.solidStoneLight, lx, py + 0.42, lz, 0.42, 0.34, 0.42);
    frame.box(col.solidBronze, lx, py + 0.26 + lobbyH * 0.5, lz, 0.24, lobbyH, 0.24);
    frame.box(col.solidBronze, lx, py + 0.26 + lobbyH - 0.12, lz, 0.38, 0.20, 0.38);
  }

  // 3) 东西暖石裙墙与新中式青铜花格磨砂玻璃侧窗 + 实心暖石杉木背墙（全部在 r=2.5 内 obstacle=true！）
  for (const sx of [-1, 1]) {
    const wx = sx * 2.20;
    frame.box(col.solidStoneWarm, wx, py + 0.80, 0, 0.28, 1.08, 2.86);
    frame.box(col.solidStoneLight, wx, py + 1.36, 0, 0.34, 0.09, 2.94);
    frame.box(col.solidFrostedGlass, wx, py + 2.70, 0, 0.10, 2.58, 2.66);
    // 侧立面暗青铜新中式竖棂与横棂
    for (const lz of [-0.72, 0, 0.72]) {
      frame.box(col.solidBronze, wx, py + 2.70, lz, 0.14, 2.60, 0.08);
    }
    frame.box(col.solidBronze, wx, py + 3.22, 0, 0.14, 0.08, 2.68);
  }
  // 南背墙（暖石灰石+深杉木竖格栅）
  frame.box(col.solidStoneWarm, 0, py + 1.05, 1.45, 4.44, 1.58, 0.30);
  frame.box(col.solidTimberDark, 0, py + 2.98, 1.45, 4.38, 2.28, 0.24);

  // 4) 磨砂双开玻璃观光电梯门 + 暗青铜中缝竖框 + 门楣（正中位于 (-252.5, 1244.5) 附近，实心 obstacle=true！）
  const doorZ = -0.58;
  frame.box(col.solidFrostedGlass, 0, py + 1.88, doorZ, 2.86, 3.20, 0.18);
  frame.box(col.solidBronze, 0, py + 1.88, doorZ, 0.11, 3.24, 0.24);
  frame.box(col.solidBronze, -1.46, py + 1.88, doorZ, 0.12, 3.24, 0.24);
  frame.box(col.solidBronze, 1.46, py + 1.88, doorZ, 0.12, 3.24, 0.24);
  frame.box(col.solidBronze, 0, py + 3.52, doorZ, 3.06, 0.16, 0.26);
  // 门两侧雅致暖石门框颊墙
  for (const sx of [-1, 1]) {
    frame.box(col.solidStoneWarm, sx * 1.84, py + 1.88, doorZ, 0.68, 3.24, 0.28);
  }

  // 5) 岭南新中式青瓦翘角飞檐亭顶（与北门牌坊呼应，高空非阻塞）+ 暖金檐口灯带 + 双红灯笼
  const eaveY = py + 0.26 + lobbyH - 0.02;
  const [roofX, roofZ] = frame.xz(0, 0);
  pushSolidUpturnedRoof(col.roofTileDark, roofX, roofZ, 6.4, 4.9, eaveY, 2.1, 0.36, 1.65, yaw, {
    sides: 4,
    cornerLift: 0.56,
    cornerFlare: 0.32,
    thickness: 0.22,
    curveSteps: 3,
    edgeSubdiv: 4,
    capTop: true,
    ridgeCollector: col.roofRidgeWhite,
    ridgeSize: 0.15,
  });
  frame.box(col.roofGold, -0.96, eaveY + 1.92, 0, 0.18, 0.32, 0.20);
  frame.box(col.roofGold, 0.96, eaveY + 1.92, 0, 0.18, 0.32, 0.20);

  if (col.goldenContour) {
    const eavePts = [
      frame.pt(-3.05, eaveY + 0.02, -2.30),
      frame.pt(3.05, eaveY + 0.02, -2.30),
      frame.pt(3.05, eaveY + 0.02, 2.30),
      frame.pt(-3.05, eaveY + 0.02, 2.30),
      frame.pt(-3.05, eaveY + 0.02, -2.30),
    ];
    col.goldenContour.pushPolylineTube(eavePts, 0.068, 6);
  }
  for (const sx of [-1, 1]) {
    const [lx, lz] = frame.xz(sx * 1.84, -1.78);
    pushLantern(col.decorLanternRed, col.roofGold, col.decorOverheadMetal, lx, eaveY - 0.06, lz, 0.20, 0.50);
  }

  const [signX, signZ] = frame.xz(0, -1.66);
  const [glowX, glowZ] = frame.xz(0, 0.45);
  return {
    signPos: { x: signX, y: py + 3.92, z: signZ, yaw: yaw + Math.PI },
    interiorGlowPos: { x: glowX, y: py + 2.15, z: glowZ, yaw },
  };
}

/**
 * 四座实景橙金琉璃瓦山亭（含正北半山 (-252, 1330) 登山步道中转重檐六角大亭）。
 */
function buildFourOrangeMountainPavilions(col, datums) {
  const sampleGround = datums.sampleGround;
  const specs = [
    {
      cx: -205.0,
      cz: 1365.0,
      sides: 6,
      plinthR: 4.8,
      colR: 3.35,
      colH: 3.40,
      roofSpan: 8.6,
      roofH: 2.95,
      yaw: 0.22,
      entrySide: 3,
      doubleTier: true,
    },
    {
      cx: -425.0,
      cz: 1320.0,
      sides: 4,
      plinthR: 4.1,
      colR: 2.75,
      colH: 3.15,
      roofSpan: 7.5,
      roofH: 2.45,
      yaw: -0.30,
      entrySide: 1,
      doubleTier: false,
    },
    {
      // 东峰览胜六角亭（迁移至东主峰平缓峰顶肩 (-204.0, 1469.5)，坡差仅 ~1m 彻底消除南崖 25m 高柱，且严居 z>=1460 零遮北景！）
      cx: -204.0,
      cz: 1469.5,
      sides: 6,
      plinthR: 4.3,
      colR: 3.00,
      colH: 3.25,
      roofSpan: 7.9,
      roofH: 2.65,
      yaw: 0.28,
      entrySide: 3,
      doubleTier: false,
    },
    {
      // 正北半山重檐六角大亭（对接登山青石步梯中转平台 (-252, 1330)）
      cx: -252.0,
      cz: 1330.0,
      sides: 6,
      plinthR: 5.0,
      colR: 3.45,
      colH: 3.55,
      roofSpan: 9.0,
      roofH: 3.15,
      yaw: 0.08,
      entrySide: 3,
      doubleTier: true,
    },
  ];

  for (let idx = 0; idx < specs.length; idx++) {
    const s = specs[idx];
    const samp = sampleFootprintElevation(sampleGround, s.cx, s.cz, s.plinthR + 1.8, 2, 12);
    // 正北半山六角亭 (-252, 1330) 精准贴合登山步梯中转平台 79.6m；其余山亭紧贴中心地貌不拔高柱！
    const isMidHikePav = Math.abs(s.cx - (-252.0)) < 1.0 && Math.abs(s.cz - 1330.0) < 1.0;
    const floorY = isMidHikePav && Math.abs(samp.centerY - 79.6) < 8.0
      ? 79.6
      : samp.centerY + 1.15;
    const baseY = samp.minY - 6.5;
    buildTraditionalPavilion(col, datums, {
      ...s,
      floorY,
      baseY,
      roofCollector: col.roofGlazedOrange,
      ridgeCollector: col.roofGold,
      addNightContour: true,
    });
    // 若山亭落于明显缓坡，沿下坡基座周边环抱自然喀斯特岩台，彻底杜绝光秃细长方柱！
    if (samp.maxY - samp.minY > 3.2) {
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + s.yaw + 0.4;
        const rx = s.cx + Math.cos(ang) * (s.plinthR + 0.65);
        const rz = s.cz + Math.sin(ang) * (s.plinthR + 0.65);
        const gLocal = sampleGround(rx, rz);
        if (gLocal < floorY - 1.4) {
          const rBase = gLocal - 6.0;
          const rTop = Math.min(floorY - 0.55, gLocal + (floorY - gLocal) * 0.85);
          pushKarstRock(col.solidKarst, rx, rBase, rz, 2.4, Math.max(3.0, rTop - rBase), 2.1, 4100 + idx * 13 + k, {
            slices: 8,
            stacks: 5,
            jaggedness: 0.28,
            topFlatness: 0.28,
            yaw: ang,
          });
        }
      }
    }
  }
}

/**
 * 构建马鞍山云端风景圣地（三层观景剧场、绝壁观光电梯、云顶茶寮、双心打卡门、凌云阁与北门广场）。
 *
 * @param {object} datums resolveMaanshanYufengDatums 返回值
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @returns {THREE.Group} `'MaanshanSummitAndElevatorGroup'`
 */
export function createMaanshanSummitAndElevator(datums, mapCtx, materialLib, geometryData) {
  const resolvedDatums = datums || resolveMaanshanYufengDatums(geometryData, mapCtx);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'MaanshanSummitAndElevatorGroup';

  // --------------------------------------------------------------------------
  // 共享赛璐璐动漫精模材质（自动联动 clay 白膜 / toon 昼夜，0 MeshStandardMaterial，0 实时光源！）
  // --------------------------------------------------------------------------
  const darkBronzeMat = materialLib.createAnimeMetalMaterial(0x3a322a, {
    roughness: 0.36,
    clayColor: 0xbcb6ac,
  });
  const brushedBrassMat = materialLib.createAnimeMetalMaterial(0xd8a856, {
    roughness: 0.26,
    clayColor: 0xd8d1c4,
  });
  const champagneGoldMat = materialLib.createAnimeMetalMaterial(0xebd08c, {
    roughness: 0.24,
    emissive: 0xdba94c,
    emissiveIntensity: 0.14,
    nightEmissiveIntensity: 0.68,
    clayColor: 0xe3dccf,
  });
  const bauhiniaHeartNeonMat = materialLib.createAnimeToonMaterial(0xff92c6, {
    emissive: 0xff5ea8,
    emissiveIntensity: 0.36,
    nightEmissiveIntensity: 2.35,
    clayColor: 0xe6dfe3,
  });
  const goldenNightMat = materialLib.createAnimeToonMaterial(0xffe4a0, {
    emissive: 0xffbf4c,
    emissiveIntensity: 0.12,
    nightEmissiveIntensity: 2.40,
    clayColor: 0xe6e0d2,
  });
  const edisonBulbMat = materialLib.createAnimeToonMaterial(0xfff0c4, {
    emissive: 0xffb648,
    emissiveIntensity: 0.28,
    nightEmissiveIntensity: 2.65,
    clayColor: 0xede6d8,
  });
  const cabinGlowMat = materialLib.createAnimeToonMaterial(0xfff1c8, {
    emissive: 0xffbc52,
    emissiveIntensity: 0.42,
    nightEmissiveIntensity: 1.95,
    clayColor: 0xeae4d8,
  });
  const teaBarGlassMat = materialLib.createAnimeGlassMaterial({
    color: 0xdff5fc,
    opacity: 0.24,
    roughness: 0.08,
    clayOpacity: 0.26,
  });
  const frostedLobbyGlassMat = materialLib.createAnimeGlassMaterial({
    color: 0xd8ece8,
    opacity: 0.38,
    roughness: 0.18,
    clayOpacity: 0.32,
  });
  const teaCupCreamMat = materialLib.createAnimeToonMaterial(0xf7ebd2, {
    clayColor: 0xeee9e0,
  });

  // 共享发光收集器（合并为极少 Draw Calls，0 实时光源）
  const goldenContourCol = createCollector();
  const decorHeartGoldCol = createCollector();
  const decorHeartPinkCol = createCollector();
  const edisonBulbCol = createCollector();

  const sg = resolvedDatums.sampleGround;
  const portalGroundY = Math.max(0.8, Number(mapCtx?.sampleHeight?.(-252.5, 1244.5)) || Number(sg(-252.5, 1244.5)) || 1.1);

  // --------------------------------------------------------------------------
  // 统一静态建筑群组：MaanshanSummitScenicArchitecture（全山顶剧场+茶寮+凌云阁+电梯大厅+北门+4山亭统一按材质/碰撞桶合批，大幅压缩 Draw Calls！）
  // --------------------------------------------------------------------------
  const scenicArchGroup = new THREE.Group();
  scenicArchGroup.name = 'MaanshanSummitScenicArchitecture';

  const sharedCol = createMaterialCollectors([
    // Walkable decks & stairs
    'walkStoneLight',
    'walkStoneWarm',
    'walkWood',
    'walkGlassDeck',
    // Solid walls, columns, plinths, glass curtains & deep foundations
    'solidStoneDark',
    'solidStoneWarm',
    'solidStoneLight',
    'solidKarst',
    'solidPlaster',
    'solidMetalDark',
    'solidBronze',
    'solidTimberRed',
    'solidTimberDark',
    'solidWood',
    'solidGlassWindow',
    'solidGlassShaft',
    'solidGlassWall',
    'solidFrostedGlass',
    // Thin barriers: safety railings, glass fences, benches, cafe tables, telescopes, bollards
    'thinMetalRail',
    'thinGlassRail',
    'thinWoodFurn',
    'thinTimberRed',
    'thinTimberDark',
    'thinBrass',
    'thinStoneLow',
    // Overhead roofs, parasols, lanterns, cups, signage backing & foliage
    'teaCup',
    'roofTileDark',
    'roofGlazedOrange',
    'roofRidgeWhite',
    'roofPlaster',
    'roofStoneLight',
    'roofStoneWarm',
    'roofTimberRed',
    'roofTimberDark',
    'roofPlaqueBlue',
    'roofGold',
    'roofCanopyWhite',
    'decorLanternRed',
    'decorOverheadMetal',
    'decorFoliage',
  ]);
  sharedCol.goldenContour = goldenContourCol;
  sharedCol.decorHeartGold = decorHeartGoldCol;
  sharedCol.decorHeartPink = decorHeartPinkCol;
  sharedCol.edisonBulbs = edisonBulbCol;

  const tier1Info = buildTier1SkyTheater(sharedCol, resolvedDatums);
  const tier2Info = buildCloudTeaBarAndTier2Theater(sharedCol, resolvedDatums);
  buildElevatorTopStationAndEastTerrace(sharedCol, resolvedDatums);
  const shaftMeta = buildCliffElevatorShaftTower(sharedCol, resolvedDatums);
  buildFootElevatorEntranceGate(sharedCol, resolvedDatums);
  const northGateInfo = buildNorthGatePlaza(sharedCol, resolvedDatums);
  const lobbyInfo = buildNeoChineseElevatorLobby(sharedCol, portalGroundY);
  buildFourOrangeMountainPavilions(sharedCol, resolvedDatums);
  mountRestSpots(sharedCol, rootGroup);

  // 全部 10 处高清 Canvas 2D 铭牌（背框直接合批进 sharedCol.roofGold / solidBronze，双面图文合为单 Mesh -> 节省 19 Draw Calls！）
  const glassPlaqueTex = makeScenicPlaqueTexture({
    title: '马鞍山顶 · 178.6m 绝壁观景台',
    subtitle: '270° 俯瞰百里柳江 · 悬挑玻璃云台',
    style: 'limestoneCarved',
  });
  const glassPlaqueObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_GlassDeckPlaque',
    w: 1.56,
    h: 0.72,
    d: 0.40,
    tex: glassPlaqueTex,
    x: tier1Info.glassPlaquePos.x,
    y: tier1Info.glassPlaquePos.y,
    z: tier1Info.glassPlaquePos.z,
    yaw: tier1Info.glassPlaquePos.yaw + Math.PI,
    frameCol: sharedCol.solidBronze,
    dayEmissive: 0.08,
    nightEmissive: 0.55,
  });

  const pedTex = makeScenicPlaqueTexture({
    title: '19:30 柳州亮灯观景点',
    subtitle: '面向百里柳江全景 · 每日 19:30 自然亮灯',
    style: 'neoBronze',
  });
  const pedSignObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_LightingPedestalSign',
    w: 1.24,
    h: 0.56,
    d: 0.08,
    tex: pedTex,
    x: tier1Info.lightingPedestal.pos.x,
    y: tier1Info.lightingPedestal.pos.y + 1.26,
    z: tier1Info.lightingPedestal.pos.z,
    yaw: tier1Info.lightingPedestal.yaw,
    pitch: -0.45,
    doubleSided: true,
    frameCol: sharedCol.thinBrass,
    dayEmissive: 0.24,
    nightEmissive: 1.05,
  });

  const heartTex = makeScenicPlaqueTexture({
    title: '爱 在 柳 州',
    subtitle: 'LOVE IN LIUZHOU · 178.6M',
    style: 'bauhiniaHeart',
    width: 640,
    height: 196,
  });
  const heartPlaqueObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_LoveInLiuzhouEmblem',
    w: 1.48,
    h: 0.46,
    d: 0.06,
    tex: heartTex,
    x: tier1Info.heartFrame.emblemPos.x,
    y: tier1Info.heartFrame.emblemPos.y,
    z: tier1Info.heartFrame.emblemPos.z,
    yaw: tier1Info.heartFrame.yaw,
    doubleSided: true,
    frameCol: sharedCol.decorHeartGold,
    dayEmissive: 0.32,
    nightEmissive: 1.35,
  });

  const downSignTex = makeScenicPlaqueTexture({
    title: '绝壁观光电梯 · 下山口',
    subtitle: '直返马鞍山公园北门广场',
    style: 'neoBronze',
  });
  const downSignObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_SummitDownElevatorSign',
    w: 2.15,
    h: 0.68,
    d: 0.12,
    tex: downSignTex,
    x: tier1Info.downSignPos.x,
    y: tier1Info.downSignPos.y,
    z: tier1Info.downSignPos.z,
    yaw: tier1Info.downSignPos.yaw,
    frameCol: sharedCol.decorOverheadMetal,
    dayEmissive: 0.22,
    nightEmissive: 0.95,
  });

  const teaSignTex = makeScenicPlaqueTexture({
    title: '云顶茶寮',
    subtitle: '柳州油茶 / 手打紫荆柠檬茶',
    style: 'cedarTeaBar',
  });
  const teaSignObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_CloudTeaBarSign',
    w: 3.85,
    h: 0.86,
    d: 0.14,
    tex: teaSignTex,
    x: tier2Info.teaSignPos.x,
    y: tier2Info.teaSignPos.y,
    z: tier2Info.teaSignPos.z,
    yaw: tier2Info.teaSignPos.yaw,
    frameCol: sharedCol.decorOverheadMetal,
    dayEmissive: 0.24,
    nightEmissive: 1.08,
  });

  const teaMenuTex = makeScenicPlaqueTexture({
    title: '云顶招牌 · 现打现煮',
    subtitle: '热柳州油茶  |  紫荆手打柠檬茶  ·  靠近按 F 点单',
    style: 'cedarTeaBar',
  });
  const teaMenuObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_CloudTeaBarMenu',
    w: 2.90,
    h: 0.72,
    d: 0.08,
    tex: teaMenuTex,
    x: tier2Info.teaMenuPos.x,
    y: tier2Info.teaMenuPos.y,
    z: tier2Info.teaMenuPos.z,
    yaw: tier2Info.teaMenuPos.yaw,
    doubleSided: false,
    frameCol: sharedCol.roofGold,
    dayEmissive: 0.22,
    nightEmissive: 0.95,
  });

  const lingyunTex = makeScenicPlaqueTexture({
    title: '凌 云 阁',
    subtitle: '马鞍山云端揽胜',
    style: 'lingnanIndigo',
    width: 640,
    height: 224,
  });
  const lingyunPlaqueObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_LingyunPavilionPlaque',
    w: 1.95,
    h: 0.70,
    d: 0.12,
    tex: lingyunTex,
    x: tier2Info.lingyunPlaquePos.x,
    y: tier2Info.lingyunPlaquePos.y,
    z: tier2Info.lingyunPlaquePos.z,
    yaw: tier2Info.lingyunPlaquePos.yaw,
    frameCol: sharedCol.roofGold,
    dayEmissive: 0.18,
    nightEmissive: 0.92,
  });

  const archTex = makeScenicPlaqueTexture({
    title: '马 鞍 山 公 园',
    subtitle: '百里柳江云端风景圣地',
    style: 'lingnanIndigo',
  });
  const archPlaqueObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_NorthGateArchPlaque',
    w: 3.32,
    h: 0.90,
    d: 0.64,
    tex: archTex,
    x: northGateInfo.archPlaquePos.x,
    y: northGateInfo.archPlaquePos.y,
    z: northGateInfo.archPlaquePos.z,
    yaw: northGateInfo.archPlaquePos.yaw + Math.PI,
    frameCol: sharedCol.roofGold,
    dayEmissive: 0.16,
    nightEmissive: 0.88,
  });

  const steleTex = makeScenicPlaqueTexture({
    title: '马鞍山公园 · 登顶看亮灯',
    subtitle: '步青石云梯 · 乘绝壁电梯 · 赏 19:30 百里柳江璀璨亮灯',
    style: 'limestoneCarved',
  });
  const steleSignObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_NorthGateWelcomeSteleSign',
    w: 2.02,
    h: 1.24,
    d: 0.44,
    tex: steleTex,
    x: northGateInfo.welcomeStelePos.x,
    y: northGateInfo.welcomeStelePos.y,
    z: northGateInfo.welcomeStelePos.z,
    yaw: northGateInfo.welcomeStelePos.yaw,
    frameCol: sharedCol.solidBronze,
    dayEmissive: 0.08,
    nightEmissive: 0.56,
  });

  const lobbySignTex = makeScenicPlaqueTexture({
    title: '马鞍山 · 绝壁观光电梯大厅',
    subtitle: '直达 178.6m 云端玻璃观景台 · 靠近按 F 乘梯',
    style: 'neoBronze',
  });
  const lobbySignObj = addScenicSignPlaque(scenicArchGroup, materialLib, {
    name: 'Maanshan_ElevLobbyMainSign',
    w: 4.35,
    h: 1.02,
    d: 0.16,
    tex: lobbySignTex,
    x: lobbyInfo.signPos.x,
    y: lobbyInfo.signPos.y,
    z: lobbyInfo.signPos.z,
    yaw: lobbyInfo.signPos.yaw,
    frameCol: sharedCol.decorOverheadMetal,
    dayEmissive: 0.24,
    nightEmissive: 1.05,
  });

  // 统一按材质与碰撞语义刷出静态网格（大幅缩减 Draw Calls，100% 保留 walkable / obstacle / isThinBarrier 分离！）
  flushCollectors(scenicArchGroup, sharedCol, materialLib, [
    // Walkable decks, plazas, wood terraces, stairs & semicircular glass floor
    { key: 'walkStoneLight', mat: 'ybStoneLight', name: 'Summit_WalkableStoneLight', walkable: true, obstacle: false },
    { key: 'walkStoneWarm', mat: 'ybStoneWarm', name: 'Summit_WalkableStoneWarm', walkable: true, obstacle: false },
    { key: 'walkWood', mat: 'fqWood', name: 'Summit_WalkableTimberDecks', walkable: true, obstacle: false },
    {
      key: 'walkGlassDeck',
      mat: 'myGlassDeck',
      name: 'SkyGlass_CantileverGlassDeck',
      walkable: true,
      obstacle: false,
      castShadow: false,
      softEdges: true,
      edgeAngle: 32,
      renderOrder: 3,
    },
    // Solid structural walls, columns, plinths, deep foundations & cliff anchor rocks
    { key: 'solidStoneDark', mat: 'dmMingBrickDark', name: 'Summit_DeepFoundations', obstacle: true },
    { key: 'solidStoneWarm', mat: 'ybStoneWarm', name: 'Summit_SolidStoneWalls', obstacle: true },
    { key: 'solidStoneLight', mat: 'ybStoneLight', name: 'Summit_SolidPlinthsAndPiers', obstacle: true },
    { key: 'solidKarst', mat: 'myKarstCliff', name: 'Summit_AnchorKarstRocks', obstacle: true, softEdges: true, edgeAngle: 32 },
    { key: 'solidPlaster', mat: 'ybPlaster', name: 'Summit_PlasterWalls', obstacle: true },
    { key: 'solidMetalDark', mat: 'fqMetalDark', name: 'Summit_SteelBeamsAndShaft', obstacle: true, edgeAngle: 28 },
    { key: 'solidBronze', mat: darkBronzeMat, name: 'Summit_NeoChineseBronzeColumns', obstacle: true },
    { key: 'solidTimberRed', mat: 'ybTimberRed', name: 'Summit_PavilionRedColumns', obstacle: true },
    { key: 'solidTimberDark', mat: 'ybTimberDark', name: 'Summit_CedarColumnsAndWalls', obstacle: true },
    { key: 'solidWood', mat: 'fqWood', name: 'TeaBar_CounterAndBackWall', obstacle: true },
    {
      key: 'solidGlassWindow',
      mat: 'cbdBubugaoCrystalGlass',
      name: 'Summit_StationWindows',
      obstacle: true,
      castShadow: false,
      softEdges: true,
      edgeAngle: 34,
    },
    {
      key: 'solidGlassShaft',
      mat: 'cbdDiwangGlass',
      name: 'ElevPav_CliffShaftGlassCurtain',
      obstacle: true,
      castShadow: false,
      softEdges: true,
      edgeAngle: 34,
      renderOrder: 3,
    },
    {
      key: 'solidGlassWall',
      mat: teaBarGlassMat,
      name: 'TeaBar_FloorToCeilingGlass',
      obstacle: true,
      castShadow: false,
      edges: false,
      renderOrder: 3,
      skipAnimeOutline: true,
    },
    {
      key: 'solidFrostedGlass',
      mat: frostedLobbyGlassMat,
      name: 'ElevPav_LobbyFrostedGlassDoors',
      obstacle: true,
      castShadow: false,
      edges: false,
      renderOrder: 3,
      skipAnimeOutline: true,
    },
    // Thin barriers: safety rails, glass fences, viewing benches, cafe tables, telescopes, bollards
    { key: 'thinMetalRail', mat: 'fqMetalDark', name: 'Summit_SafetyRailsAndStands', obstacle: true, isThinBarrier: true, edgeAngle: 28 },
    {
      key: 'thinGlassRail',
      mat: 'myGlassDeck',
      name: 'Summit_SafetyGlassFences',
      obstacle: true,
      isThinBarrier: true,
      castShadow: false,
      softEdges: true,
      edgeAngle: 32,
      renderOrder: 3,
    },
    { key: 'thinWoodFurn', mat: 'fqWood', name: 'Summit_BenchesAndCafeTables', obstacle: true, isThinBarrier: true },
    { key: 'thinTimberRed', mat: 'ybTimberRed', name: 'Summit_PavilionMeirenkaoSeats', obstacle: true, isThinBarrier: true },
    { key: 'thinTimberDark', mat: 'ybTimberDark', name: 'Summit_PavilionMeirenkaoTrim', obstacle: true, isThinBarrier: true },
    { key: 'thinBrass', mat: brushedBrassMat, name: 'Summit_TelescopesAndCopperPot', obstacle: true, isThinBarrier: true },
    { key: 'thinStoneLow', mat: 'ybStoneLight', name: 'Summit_PedestalParapetsAndTables', obstacle: true, isThinBarrier: true },
    // Overhead roofs, canopies, lanterns, finials, tea cups & planter foliage
    { key: 'teaCup', mat: teaCupCreamMat, name: 'TeaBar_LemonTeaCups', obstacle: false, edges: false },
    { key: 'roofTileDark', mat: 'ybTileDark', name: 'Summit_UpturnedDarkTileRoofs', obstacle: false },
    { key: 'roofGlazedOrange', mat: 'myGlazedOrange', name: 'Summit_GlazedPavilionRoofs', obstacle: false },
    { key: 'roofRidgeWhite', mat: 'ybRidgeWhite', name: 'Summit_WhiteRoofRidges', obstacle: false },
    { key: 'roofPlaster', mat: 'ybPlaster', name: 'Summit_RoofGableWalls', obstacle: false },
    { key: 'roofStoneLight', mat: 'ybStoneLight', name: 'Summit_OverheadStoneLintels', obstacle: false },
    { key: 'roofStoneWarm', mat: 'ybStoneWarm', name: 'Summit_OverheadStoneFriezes', obstacle: false },
    { key: 'roofTimberRed', mat: 'ybTimberRed', name: 'Summit_OverheadPavilionBeams', obstacle: false },
    { key: 'roofTimberDark', mat: 'ybTimberDark', name: 'Summit_OverheadTimberBrackets', obstacle: false },
    { key: 'roofPlaqueBlue', mat: 'ybPlaqueBlue', name: 'Summit_FootGateSignBacking', obstacle: false },
    { key: 'roofGold', mat: 'ybGold', name: 'Summit_GoldFinialsAndTrim', obstacle: false },
    { key: 'roofCanopyWhite', mat: 'fqCanopyWhite', name: 'TeaBar_SunshadeParasols', obstacle: false },
    { key: 'decorLanternRed', mat: 'ybLanternRed', name: 'Summit_RedLanterns', obstacle: false, edges: false },
    { key: 'decorOverheadMetal', mat: 'fqMetalDark', name: 'Summit_OverheadCanopiesAndWires', obstacle: false, edges: false },
    { key: 'decorFoliage', mat: 'fqFoliage', name: 'NorthGate_PlanterFoliage', obstacle: false, edges: false },
  ]);

  // 新中式观光电梯大厅内部暖光背板（透过磨砂玻璃透出温和暖光，0 实时光源）
  const lobbyGlowMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 0.14), cabinGlowMat);
  lobbyGlowMesh.name = 'Maanshan_ElevLobbyWarmBacklight';
  lobbyGlowMesh.position.set(lobbyInfo.interiorGlowPos.x, lobbyInfo.interiorGlowPos.y, lobbyInfo.interiorGlowPos.z);
  lobbyGlowMesh.rotation.y = lobbyInfo.interiorGlowPos.yaw;
  lobbyGlowMesh.castShadow = false;
  lobbyGlowMesh.userData.walkable = false;
  lobbyGlowMesh.userData.obstacle = false;
  lobbyGlowMesh.userData.skipAnimeOutline = true;
  scenicArchGroup.add(lobbyGlowMesh);

  rootGroup.add(scenicArchGroup);

  // --------------------------------------------------------------------------
  // 子组 4：夜景自发光轮廓群组（0 实时光源）+ 双联全景玻璃观光电梯动态轿厢
  // --------------------------------------------------------------------------
  const glowAndCabinsGroup = new THREE.Group();
  glowAndCabinsGroup.name = 'MaanshanNightGlowAndCabins';

  if (!goldenContourCol.isEmpty()) {
    const contourMesh = new THREE.Mesh(goldenContourCol.toGeometry(), goldenNightMat);
    contourMesh.name = 'Maanshan_GoldenNightContour';
    contourMesh.castShadow = false;
    contourMesh.receiveShadow = false;
    contourMesh.userData.walkable = false;
    contourMesh.userData.obstacle = false;
    contourMesh.userData.skipAnimeOutline = true;
    glowAndCabinsGroup.add(contourMesh);
  }

  if (!decorHeartGoldCol.isEmpty()) {
    const heartOuterMesh = new THREE.Mesh(decorHeartGoldCol.toGeometry(), champagneGoldMat);
    heartOuterMesh.name = 'Maanshan_DoubleHeartOuterGold';
    heartOuterMesh.castShadow = true;
    heartOuterMesh.receiveShadow = true;
    heartOuterMesh.userData.walkable = false;
    heartOuterMesh.userData.obstacle = false; // collision-allow-passthrough: open walk-in photo arch anchored on solid obstacle=true side plinths
    glowAndCabinsGroup.add(heartOuterMesh);
  }

  if (!decorHeartPinkCol.isEmpty()) {
    const heartInnerMesh = new THREE.Mesh(decorHeartPinkCol.toGeometry(), bauhiniaHeartNeonMat);
    heartInnerMesh.name = 'Maanshan_DoubleHeartInnerNeon';
    heartInnerMesh.castShadow = false;
    heartInnerMesh.receiveShadow = false;
    heartInnerMesh.userData.walkable = false;
    heartInnerMesh.userData.obstacle = false; // collision-allow-passthrough: inner neon heart rim leaves center walk-in zone open
    heartInnerMesh.userData.skipAnimeOutline = true;
    glowAndCabinsGroup.add(heartInnerMesh);
  }

  if (!edisonBulbCol.isEmpty()) {
    const bulbsMesh = new THREE.Mesh(edisonBulbCol.toGeometry(), edisonBulbMat);
    bulbsMesh.name = 'Maanshan_TeaBarEdisonBulbs';
    bulbsMesh.castShadow = false;
    bulbsMesh.receiveShadow = false;
    bulbsMesh.userData.walkable = false;
    bulbsMesh.userData.obstacle = false;
    bulbsMesh.userData.skipAnimeOutline = true;
    glowAndCabinsGroup.add(bulbsMesh);
  }

  // 双联动态全景玻璃观光轿厢（反相平滑上下往返 y = 72m <-> 162m）
  const cabinFrameMat = materialLib.get('fqMetalDark');
  const cabinGlassMat = materialLib.get('myGlassDeck');

  function createAnimatedCabin(name, localX) {
    const g = new THREE.Group();
    g.name = name;
    const [wx, wz] = shaftMeta.frame.xz(localX, shaftMeta.frontCenterZ);
    g.position.set(wx, shaftMeta.minCabinY, wz);
    g.rotation.y = shaftMeta.yaw;

    const shell = new THREE.Mesh(new THREE.BoxGeometry(1.92, 3.05, 1.82), cabinGlassMat);
    shell.castShadow = false;
    shell.userData.walkable = false;
    shell.userData.obstacle = false;
    shell.userData.skipAnimeOutline = true;
    g.add(shell);

    const core = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.35, 1.32), cabinGlowMat);
    core.castShadow = false;
    core.userData.walkable = false;
    core.userData.obstacle = false;
    core.userData.skipAnimeOutline = true;
    g.add(core);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.34, 1.94), cabinFrameMat);
    cap.position.y = 1.65;
    cap.castShadow = false;
    cap.userData.walkable = false;
    cap.userData.obstacle = false;
    g.add(cap);

    const floorCap = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.34, 1.94), cabinFrameMat);
    floorCap.position.y = -1.65;
    floorCap.castShadow = false;
    floorCap.userData.walkable = false;
    floorCap.userData.obstacle = false;
    g.add(floorCap);

    glowAndCabinsGroup.add(g);
    return g;
  }

  const leftCabin = createAnimatedCabin('Maanshan_ElevCabinLeft', -shaftMeta.shaftW * 0.25);
  const rightCabin = createAnimatedCabin('Maanshan_ElevCabinRight', shaftMeta.shaftW * 0.25);
  rootGroup.add(glowAndCabinsGroup);

  let elevPhase = 0;
  rootGroup.userData.update = (dt) => {
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    elevPhase += safeDt * 0.22;
    const lo = shaftMeta.minCabinY;
    const hi = shaftMeta.maxCabinY;
    const mid = (lo + hi) * 0.5;
    const amp = (hi - lo) * 0.5;
    leftCabin.position.y = mid + Math.sin(elevPhase) * amp;
    rightCabin.position.y = mid - Math.sin(elevPhase) * amp;
  };

  const plaqueRefs = [
    { mat: glassPlaqueObj.faceMat, day: 0.08, sunset: 0.32, night: 0.58 },
    { mat: pedSignObj.faceMat, day: 0.24, sunset: 0.65, night: 1.08 },
    { mat: heartPlaqueObj.faceMat, day: 0.32, sunset: 0.85, night: 1.42 },
    { mat: downSignObj.faceMat, day: 0.22, sunset: 0.62, night: 0.96 },
    { mat: teaSignObj.faceMat, day: 0.24, sunset: 0.72, night: 1.12 },
    { mat: teaMenuObj.faceMat, day: 0.22, sunset: 0.60, night: 0.95 },
    { mat: lingyunPlaqueObj.faceMat, day: 0.18, sunset: 0.58, night: 0.94 },
    { mat: archPlaqueObj.faceMat, day: 0.16, sunset: 0.54, night: 0.88 },
    { mat: steleSignObj.faceMat, day: 0.08, sunset: 0.34, night: 0.58 },
    { mat: lobbySignObj.faceMat, day: 0.24, sunset: 0.68, night: 1.06 },
  ];

  rootGroup.userData.setTimeOfDay = (t) => {
    if (materialLib?.mode === 'clay') return;
    const key = typeof t === 'string' ? t.toLowerCase() : '';
    const isNight = key === 'night' || key === 'midnight';
    const isSunset = key === 'sunset' || key === 'dusk' || key === 'evening';
    goldenNightMat.emissiveIntensity = isNight ? 2.45 : isSunset ? 1.05 : 0.12;
    bauhiniaHeartNeonMat.emissiveIntensity = isNight ? 2.45 : isSunset ? 1.28 : 0.36;
    champagneGoldMat.emissiveIntensity = isNight ? 0.72 : isSunset ? 0.38 : 0.14;
    edisonBulbMat.emissiveIntensity = isNight ? 2.75 : isSunset ? 1.42 : 0.28;
    cabinGlowMat.emissiveIntensity = isNight ? 1.95 : isSunset ? 1.12 : 0.42;
    for (const ref of plaqueRefs) {
      if (!ref.mat) continue;
      ref.mat.emissiveIntensity = isNight ? ref.night : isSunset ? ref.sunset : ref.day;
    }
  };

  // --------------------------------------------------------------------------
  // 导出完整云端风景元数据 (`rootGroup.userData.scenicMeta` + 向后兼容字段)
  // --------------------------------------------------------------------------
  const elevatorStations = {
    foot: { x: -388.0, y: Math.max(2.0, Number(sg(-388.0, 1298.0)) || 2.0), z: 1298.0 },
    northGate: { x: -254.0, y: portalGroundY, z: 1243.5 },
    summit: { x: -286.0, y: TIER1_DECK_Y, z: 1428.0 },
    eastSummit: { x: -238.5, y: TIER1_DECK_Y, z: 1430.6 },
  };

  const elevatorShaftPath = {
    x: shaftMeta.cx,
    z: shaftMeta.cz,
    shaftX: shaftMeta.cx,
    shaftZ: shaftMeta.cz,
    minY: 70.0,
    maxY: 168.0,
    bottomY: 70.0,
    topY: 168.0,
    yaw: shaftMeta.yaw,
  };

  const allSitSpots = [...tier1Info.sitSpots, ...tier2Info.sitSpots];

  const photoPresets = [
    {
      id: 'wide_river_panorama',
      label: '百里柳江 · 云端全景',
      camPos: { x: -289.87, y: 181.92, z: 1419.45 },
      target: { x: -291.31, y: 179.96, z: 1413.42 },
      avatarPos: { x: -290.83, y: TIER1_DECK_Y, z: 1413.72 },
      avatarYaw: Math.PI+.19,
      fov: 55,
    },
    {
      id: 'heart_frame_portrait',
      label: '「爱在柳州」双心江景打卡',
      camPos: tier1Info.heartFrame.photoCamPos,
      target: tier1Info.heartFrame.photoTarget,
      avatarPos: { ...tier1Info.heartFrame.pos, y: TIER1_DECK_Y+.036 },
      fov: 46,
    },
    {
      id: 'tea_bar_twilight',
      label: '云顶茶寮暮色江风',
      camPos: { x: -264.855, y: 180.47, z: 1431.16 },
      target: { x: -260.32, y: 179.985, z: 1428.18 },
      avatarPos: { x: -261.25, y: TEA_BAR_Y-.02, z: 1428.58 },
      avatarYaw: -.935,
      fov: 49,
    },
  ];

  rootGroup.userData.elevatorStations = elevatorStations;
  rootGroup.userData.elevatorShaftPath = elevatorShaftPath;
  rootGroup.userData.scenicMeta = {
    elevatorStations,
    elevatorShaftPath,
    teaBar: tier2Info.teaBar,
    heartFrame: {
      pos: tier1Info.heartFrame.pos,
      yaw: tier1Info.heartFrame.yaw,
      photoCamPos: tier1Info.heartFrame.photoCamPos,
      photoTarget: tier1Info.heartFrame.photoTarget,
    },
    telescopes: tier1Info.telescopes,
    lightingPedestal: {
      pos: tier1Info.lightingPedestal.pos,
      label: tier1Info.lightingPedestal.label,
    },
    sitSpots: allSitSpots,
    photoPresets,
  };

  return rootGroup;
}
