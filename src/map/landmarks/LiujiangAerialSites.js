import { addSeat, mountRestSpots } from '../RestSpots.js';
import * as THREE from 'three';
import { clipPolygonToRect } from '../MapBounds.js';
import { createCollector } from './fengqing-port/FengqingKit.js';
import { buildWenchangUnderpass } from '../layers/WenchangUnderpass.js';

/**
 * 柳江沿江航拍细部地标群（合批瘦身 + 航拍精雕 + 柳江古风画舫夜游船）
 *
 * 严格遵守 docs/MULTIPLAYER_ASSET_SPEC.md §7.2 红线：
 * - 按材质与职责全局合批：visMeshes <= 18，shadows <= 6，lights === 0
 * - 仅核心建筑主体开 castShadow，地面/台阶/栈桥/车行道标记 walkable = true，墙体/护栏标记 obstacle = true
 * - 夜景自发光（双馆幕墙柔光、画舫暖窗、连廊灯笼）统一走 1 个纯自发光材质桶，0 动态光源
 */

const UP = [0, 1, 0];
const TAU = Math.PI * 2;

// 仅对这 6 个核心大建筑/结构材质桶开启实时阴影，确保 shadows <= 6
const SHADOW_CASTING_KEYS = new Set([
  'fqMetalDark/wall',
  'cbdBubugaoSilver/wall',
  'ybTileMid/wall',
  'ybTimberRed/wall',
  'fqStoneDark/wall',
  'ybGold/detail',
]);

function createAerialBatcher(parent, materials) {
  const batches = new Map();
  let warmGlowMat = null;

  function getMat(key) {
    if (key === 'aerialWarmGlow') {
      if (!warmGlowMat) {
        warmGlowMat = new THREE.MeshStandardMaterial({
          color: 0xffe4a8,
          emissive: new THREE.Color(0xffb84d),
          emissiveIntensity: 0.72,
          roughness: 0.35,
          metalness: 0.05,
        });
      }
      return warmGlowMat;
    }
    if (materials && typeof materials.get === 'function') {
      const m = materials.get(key);
      if (m) return m;
    }
    return new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.8 });
  }

  return {
    part(key, role = 'detail') {
      const id = `${key}/${role}`;
      if (!batches.has(id)) {
        batches.set(id, { id, key, role, geometry: createCollector() });
      }
      return batches.get(id).geometry;
    },
    finish() {
      let shadowCount = 0;
      for (const { id, key, role, geometry } of batches.values()) {
        if (geometry.isEmpty()) continue;
        const mesh = new THREE.Mesh(geometry.toGeometry(), getMat(key));
        mesh.name = `LiujiangAerial_${key}_${role}`;
        mesh.receiveShadow = role !== 'glow';
        const allowShadow = SHADOW_CASTING_KEYS.has(id) && shadowCount < 6;
        mesh.castShadow = allowShadow;
        if (allowShadow) shadowCount++;
        mesh.userData.walkable = role === 'floor';
        mesh.userData.obstacle = role === 'wall';
        if (key === 'ybForestMid' || key === 'aerialWarmGlow') {
          mesh.userData.skipAnimeOutline = true;
        }
        parent.add(mesh);
      }
    },
    setTimeOfDay(tod) {
      if (!warmGlowMat) return;
      const isNight = tod === 'night';
      const isSunset = tod === 'sunset';
      warmGlowMat.emissiveIntensity = isNight ? 1.55 : isSunset ? 0.95 : 0.32;
    },
  };
}

// 1. 沿江路双馆（斜交铝肋玻璃幕墙 + 入口礼仪大台阶 + 悬挑雨棚 + 夜景柔暖幕墙光带）
function curvedHall(site, ctx, back, front, width, height) {
  const length = Math.hypot(front[0] - back[0], front[1] - back[1]);
  const dx = (front[0] - back[0]) / length;
  const dz = (front[1] - back[1]) / length;
  const yaw = Math.atan2(dx, dz);
  const y = ctx.sampleHeight(...back);
  const point = (along, side, h) => [back[0] + dx * along + dz * side, y + h, back[1] + dz * along - dx * side];

  const shell = site.part('fqMetalDark', 'wall');
  const trim = site.part('cbdBubugaoSilver', 'wall');
  const glass = site.part('cbdBubugaoCrystalGlass', 'wall');
  const steps = site.part('cbdPlazaWarm', 'floor');
  const glow = site.part('aerialWarmGlow', 'glow');

  const n = 22;
  const rings = [
    [0, 0.12, 0.39, 0.12, 0],
    [0.065, 0.67, 0.46, 0.33, 0],
    [0.21, 1.0, 0.5, 0.5, 0],
    [0.43, 0.96, 0.5, 0.49, 0],
    [0.63, 0.84, 0.49, 0.46, 0.03],
    [0.79, 0.67, 0.48, 0.4, 0.045],
    [0.94, 0.51, 0.5, 0.32, 0.078],
  ];

  function vertex(r, angle) {
    return point(
      length * (r[0] - r[4] * Math.sin(angle)),
      width * r[1] * Math.cos(angle),
      height * (r[2] + r[3] * Math.sin(angle))
    );
  }

  for (let j = 0; j < rings.length; j++) {
    const ring = rings[j];
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n;
      const b = (TAU * (i + 1)) / n;
      const p = vertex(ring, a);
      const q = vertex(ring, b);
      const normal = [dz * Math.cos((a + b) / 2), Math.sin((a + b) / 2), -dx * Math.cos((a + b) / 2)];
      if (j) {
        const start = vertex(rings[j - 1], a);
        const startNext = vertex(rings[j - 1], b);
        shell.pushQuad(start, startNext, q, p, normal);
        trim.pushTube(start, p, 0.08, 4);
        // 建筑表皮斜交铝肋增强现代流线建筑肌理
        if (i % 2 === 0) {
          trim.pushTube(start, q, 0.055, 4);
        }
        // 中腰夜间建筑柔光带（纯自发光，0 动态灯）
        if (j === 4 && Math.sin((a + b) / 2) > -0.15) {
          glow.pushTube(p, q, 0.11, 4);
        }
      }
      trim.pushTube(p, q, j === rings.length - 1 ? 0.48 : 0.09, 5);
      if (!j) shell.pushTri(p, q, point(0, 0, height * ring[2]), [-dx, 0, -dz]);
    }
  }

  // 临街斜切玻璃端面 + 斜交铝肋网架 + 内部柔暖夜景透光带
  const r = rings[rings.length - 1];
  const ctr = point(r[0] * length, 0, r[2] * height);
  for (let i = 0; i < n; i++) {
    glass.pushTri(ctr, vertex(r, (TAU * i) / n), vertex(r, (TAU * (i + 1)) / n), [dx, 0.65, dz]);
  }
  const onFace = (u, v) => point(length * (r[0] - r[4] * v) + 0.12, width * r[1] * u, height * (r[2] + r[3] * v));
  for (let i = -3; i <= 3; i++) {
    const k = i / 4;
    const edge = Math.sqrt(Math.max(0.01, 1 - k * k));
    trim.pushTube(onFace(k, -edge), onFace(k, edge), 0.085, 4);
    trim.pushTube(onFace(-edge, k), onFace(edge, k), 0.085, 4);
  }
  // 端面菱形斜肋
  for (const s of [-0.55, 0, 0.55]) {
    trim.pushTube(onFace(s - 0.35, -0.6), onFace(s + 0.35, 0.6), 0.065, 4);
    trim.pushTube(onFace(s + 0.35, -0.6), onFace(s - 0.35, 0.6), 0.065, 4);
  }
  // 端面入口内透暖光玻璃条
  glow.pushQuad(onFace(-0.48, -0.45), onFace(0.48, -0.45), onFace(0.48, -0.15), onFace(-0.48, -0.15), [dx, 0.4, dz]);

  // 底座 + 入口礼仪大台阶 + 悬挑银铝雨棚
  const foot = point(0.88 * length, 0, height * 0.15);
  shell.pushBox(...foot, width * 0.78, height * 0.38, length * 0.2, yaw);

  // 4 级礼仪大台阶
  const stairW = width * 0.96;
  for (let s = 0; s < 4; s++) {
    const stepPos = point(length * 0.97 + s * 1.15, 0, 0.72 - s * 0.18);
    steps.pushBox(...stepPos, stairW + s * 0.6, 0.24, 1.35, yaw);
  }
  // 悬挑雨棚与两侧立柱
  const canopyPos = point(length * 0.99, 0, 4.15);
  trim.pushBox(...canopyPos, width * 0.84, 0.28, 4.6, yaw);
  glow.pushBox(...point(length * 0.99, 0, 3.98), width * 0.72, 0.08, 3.4, yaw);
  for (const side of [-1, 1]) {
    const colBase = point(length * 1.01, side * width * 0.36, 0.75);
    const colTop = point(length * 1.01, side * width * 0.36, 4.05);
    trim.pushTube(colBase, colTop, 0.16, 6);
  }
}

// 2. 东堤银白穹顶（径向肋纹 + 底圈环廊柱列 + 阶梯基座圆台）
function dome(site, ctx) {
  const x = 733;
  const z = -3436;
  const y = ctx.sampleHeight(x, z);
  const roof = site.part('cbdBubugaoSilver', 'wall');
  const seams = site.part('fqMetalDark', 'wall');
  const windows = site.part('cbdBubugaoCrystalGlass', 'wall');
  const pad = site.part('cbdPlazaWarm', 'floor');
  const lightPad = site.part('cbdPlazaLight', 'floor');
  const glow = site.part('aerialWarmGlow', 'glow');

  const p = (a, t, rScale = 1) => {
    const r = Math.cos(t) * (1 + 0.035 * Math.cos(6 * a)) * rScale;
    return [x + 20 * r * Math.cos(a), y + 2.4 + 17 * Math.sin(t), z + 28 * r * Math.sin(a)];
  };

  // 双级椭圆基座圆台
  const baseSteps = 32;
  for (let i = 0; i < baseSteps; i++) {
    const a = (i * TAU) / baseSteps;
    const b = ((i + 1) * TAU) / baseSteps;
    for (const [sc, h] of [[1.16, 0.28], [1.06, 0.62]]) {
      const pa = [x + 20 * sc * Math.cos(a), y + h, z + 28 * sc * Math.sin(a)];
      const pb = [x + 20 * sc * Math.cos(b), y + h, z + 28 * sc * Math.sin(b)];
      (sc > 1.1 ? lightPad : pad).pushTri([x, y + h, z], pa, pb, UP);
      seams.pushQuad(
        [pa[0], y - 0.4, pa[2]],
        [pb[0], y - 0.4, pb[2]],
        pb,
        pa,
        [Math.cos(a), 0, Math.sin(a)]
      );
    }
  }
  pad.pushBox(x + 2, y + 0.08, z + 46, 26, 0.28, 33);

  // 银白穹顶壳体 + 加密径向肋纹 + 顶部冠环
  for (let i = 0; i < 36; i++) {
    const a = (i * TAU) / 36;
    const b = ((i + 1) * TAU) / 36;
    for (let j = 0; j < 9; j++) {
      const t = (j * Math.PI) / 18;
      const u = ((j + 1) * Math.PI) / 18;
      const bay = Math.cos((3 * (a + b)) / 2);
      const recessed = bay > 0.72 && j > 0 && j < 5;
      const normal = [Math.cos(a) * Math.cos(t), Math.sin(t), Math.sin(a) * Math.cos(t)];
      (recessed ? windows : roof).pushQuad(p(a, t), p(b, t), p(b, u), p(a, u), normal);
      // 18 道醒目银色/深灰径向肋纹
      if (i % 2 === 0) {
        (i % 6 === 0 ? seams : roof).pushTube(p(a, t, 1.008), p(a, u, 1.008), i % 6 === 0 ? 0.16 : 0.08, 4);
      }
      // 水平环肋（腰线与穹顶檐口）
      if (j === 0 || j === 4) {
        seams.pushTube(p(a, t, 1.01), p(b, t, 1.01), j === 0 ? 0.22 : 0.09, 4);
      }
    }
    // 底层玻璃幕墙鼓座 + 夜间微暖灯带
    const pa = p(a, 0);
    const pb = p(b, 0);
    windows.pushQuad(pa, pb, [pb[0], y + 0.62, pb[2]], [pa[0], y + 0.62, pa[2]], [Math.cos(a), 0, Math.sin(a)]);
    if (i % 2 === 0) {
      glow.pushTube([pa[0], y + 2.25, pa[2]], [pb[0], y + 2.25, pb[2]], 0.08, 4);
    }
  }

  // 底圈 18 根环廊柱列
  for (let i = 0; i < 18; i++) {
    const a = (i * TAU) / 18;
    const cx = x + 20 * 1.07 * Math.cos(a);
    const cz = z + 28 * 1.07 * Math.sin(a);
    roof.pushTube([cx, y + 0.62, cz], [cx, y + 2.55, cz], 0.18, 6);
  }
}

// 3. 东堤半圆阶梯广场 & 文昌桥北棋盘铺石挑台
function crescent(site, ctx, { x, z, rx, rz, angle, face, steps, platform }) {
  const y = ctx.sampleHeight(x, z) + (platform ? 0.82 : 0.48);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const p = (r, a, h) => {
    const u = face * rx * r * Math.cos(a);
    const v = rz * r * Math.sin(a);
    return [x + c * u + s * v, y + h, z - s * u + c * v];
  };

  const stone = site.part('cbdPlazaLight', 'floor');
  const warm = site.part('fqStoneDark', 'floor');
  const wall = site.part('fqStoneDark', 'wall');
  const rail = site.part('fqMetalDark', 'wall');
  const cap = site.part('cbdBubugaoSilver', 'wall');

  for (let j = 0; j < steps; j++) {
    const lo = j / steps;
    const hi = (j + 1) / steps;
    const h = platform ? 0 : j * 0.24;
    for (let i = 0; i < 32; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 32;
      const b = a + Math.PI / 32;
      const floor = j % 3 === 1 ? warm : stone;
      if (!platform) floor.pushQuad(p(lo, a, h), p(hi, a, h), p(hi, b, h), p(lo, b, h), UP);
      const lower = platform ? -1.55 : h - 0.26;
      const edge = platform ? hi : lo;
      if (!platform || j === steps - 1) {
        wall.pushQuad(
          p(edge, a, lower),
          p(edge, b, lower),
          p(edge, b, h),
          p(edge, a, h),
          [face * (platform ? 1 : -1) * Math.cos(a), 0, Math.sin(a) * (platform ? 1 : -1)]
        );
      }
      // 临水护栏与石栏柱帽
      if (j === steps - 1) {
        const railH = platform ? 0.96 : h + 0.92;
        const baseH = platform ? 0 : h;
        rail.pushTube(p(1, a, railH), p(1, b, railH), 0.085, 5);
        rail.pushTube(p(1, a, baseH + 0.45), p(1, b, baseH + 0.45), 0.055, 4);
        if (i % 2 === 0 || i === 31) {
          const ang = i === 31 ? b : a;
          rail.pushTube(p(1, ang, baseH), p(1, ang, railH + 0.06), 0.1, 5);
          if (platform && i % 4 === 0) {
            cap.pushBox(...p(1, ang, railH + 0.11), 0.24, 0.12, 0.24, angle);
          }
        }
      }
    }
  }

  if (platform) {
    // 文昌桥西棋盘铺石挑台
    const foot = (v, h, u = 0) => [x + s * v + c * u, y + h, z + c * v - s * u];
    const outline = Array.from({ length: 33 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 32;
      return [rx * Math.cos(a), rz * Math.sin(a)];
    });
    const pitch = 2.3;
    for (let i = 0; i * pitch < rx; i++) {
      for (let j = Math.floor(-rz / pitch); j * pitch < rz; j++) {
        const cell = clipPolygonToRect(outline, {
          minX: i * pitch,
          maxX: (i + 1) * pitch,
          minZ: j * pitch,
          maxZ: (j + 1) * pitch,
        });
        const tile = (i + j) % 2 === 0 ? stone : warm;
        const pts = cell.map(([u, v]) => foot(v, 0, u));
        for (let k = 1; k + 1 < pts.length; k++) tile.pushTri(pts[0], pts[k], pts[k + 1], UP);
      }
    }
    const approach = ctx.sampleHeight(x - 4, z) + 0.18 - y;
    stone.pushQuad(foot(-rz, 0), foot(rz, 0), foot(rz, approach, -3.6), foot(-rz, approach, -3.6), UP);
  } else {
    // 东堤半圆阶梯广场：平滑中心绿岛 + 柔和灌木球 + 临阶长椅
    const foliage = site.part('ybForestMid', 'detail');
    const wood = site.part('fqWood', 'floor');
    for (let i = 0; i < 24; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 24;
      const b = a + Math.PI / 24;
      foliage.pushTri(p(0, a, 0.34), p(0.22, a, 0.34), p(0.22, b, 0.34), UP);
      // 平滑低矮灌木丛带（沿绿岛弧边）
      if (i % 4 === 2) {
        const bp = p(0.14, (a + b) * 0.5, 0.65);
        foliage.pushBox(bp[0], bp[1], bp[2], 1.6, 0.72, 1.6, angle + a);
      }
      for (const band of [3, 6]) {
        if (i === 11 || i === 12 || i < 2 || i > 21) continue;
        const r = (band + 0.54) / steps;
        const h = band * 0.24 + 0.45;
        const start = p(r, a, h),
          end = p(r, b, h);
        const n = Math.max(1, Math.floor(Math.hypot(end[0] - start[0], end[2] - start[2]) / 0.84));
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n;
          const bx = start[0] + (end[0] - start[0]) * t;
          const bz = start[2] + (end[2] - start[2]) * t;
          addSeat(site, bx, start[1], bz, Math.atan2(x - bx, z - bz), '东堤看台');
        }
        wood.pushQuad(p(r - 0.02, a, h), p(r + 0.02, a, h), p(r + 0.02, b, h), p(r - 0.02, b, h), UP);
        if (i % 2 === 0) rail.pushTube(p(r, a, h - 0.44), p(r, a, h), 0.11, 4);
      }
    }
  }
}

// 4. 壶东桥西岸仿古灰瓦朱柱连廊（起翘飞檐 + 金脊饰 + 暖光红灯笼）
function pavilions(site, ctx) {
  const roof = site.part('ybTileMid', 'wall');
  const ridge = site.part('fqStoneDark', 'wall');
  const post = site.part('ybTimberRed', 'wall');
  const gold = site.part('ybGold', 'detail');
  const lantern = site.part('ybLanternRed', 'detail');
  const glow = site.part('aerialWarmGlow', 'glow');
  const floor = site.part('fqWood', 'floor');
  const stone = site.part('cbdPlazaLight', 'floor');

  for (const [x0, z0, dx] of [[98, -2479, 0.09], [104, -2382, 0.11]]) {
    for (let i = 0; i < 4; i++) {
      const z = z0 + 6.5 + i * 13 + (z0 === -2382 && i === 3 ? 10 : 0);
      const x = x0 + (z - z0) * dx;
      const y = ctx.sampleHeight(x, z);
      const yaw = Math.atan(dx);
      const p = (u, v, h) => [x + Math.cos(yaw) * u + Math.sin(yaw) * v, y + h, z - Math.sin(yaw) * u + Math.cos(yaw) * v];

      // 石台基 + 木廊地板
      stone.pushBox(...p(0, 0, 0.04), 5.4, 0.26, 13.4, yaw);
      floor.pushBox(...p(0, 0, 0.18), 4.9, 0.14, 13.0, yaw);

      // 仿古飞檐歇山灰瓦顶（檐角微起翘）
      for (const side of [-1, 1]) {
        roof.pushQuad(p(side * 3.8, -6.75, 3.85), p(side * 3.8, 6.75, 3.85), p(0, 5.2, 5.65), p(0, -5.2, 5.65), UP);
        ridge.pushTube(p(side * 3.8, -6.75, 3.85), p(side * 3.8, 6.75, 3.85), 0.13, 5);
        // 檐角翘角金饰
        for (const end of [-1, 1]) {
          gold.pushBox(...p(side * 3.88, end * 6.82, 4.02), 0.26, 0.22, 0.34, yaw);
        }
        // 朱红明柱 + 梁枋 + 低栏美人靠
        for (const v of [-5, 0, 5]) {
          post.pushBox(...p(side * 2.25, v, 2.02), 0.34, 3.72, 0.34, yaw);
          stone.pushBox(...p(side * 2.25, v, 0.28), 0.5, 0.2, 0.5, yaw);
        }
        post.pushTube(p(side * 2.25, -5.2, 3.65), p(side * 2.25, 5.2, 3.65), 0.14, 5);
        post.pushTube(p(side * 2.25, -5.0, 0.92), p(side * 2.25, 5.0, 0.92), 0.09, 4);
        roof.pushTri(p(-3.8, side * 6.75, 3.85), p(3.8, side * 6.75, 3.85), p(0, side * 5.2, 5.65), UP);
      }
      // 正脊与金脊吻饰
      ridge.pushTube(p(0, -5.35, 5.68), p(0, 5.35, 5.68), 0.2, 6);
      gold.pushBox(...p(0, -5.3, 5.9), 0.28, 0.38, 0.42, yaw);
      gold.pushBox(...p(0, 5.3, 5.9), 0.28, 0.38, 0.42, yaw);

      // 檐下暖光红灯笼（2 盏/间）
      for (const v of [-2.6, 2.6]) {
        lantern.pushBox(...p(0, v, 3.22), 0.34, 0.46, 0.34, yaw);
        glow.pushBox(...p(0, v, 3.22), 0.28, 0.38, 0.28, yaw);
      }
    }
  }
}

// 5. 柳江古风画舫夜游船（双层观景甲板 + 暖光窗格 + 飞檐灰瓦顶 + 金饰灯笼，合批入共享桶，0 动态灯）
function paintedBarge(site, ctx, cx, cz, yaw) {
  const wy = ctx.waterY;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const p = (u, v, h) => [cx + c * u + s * v, wy + h, cz - s * u + c * v];

  const hull = site.part('fqMetalDark', 'wall');
  const deck = site.part('fqWood', 'floor');
  const pillar = site.part('ybTimberRed', 'wall');
  const roof = site.part('ybTileMid', 'wall');
  const gold = site.part('ybGold', 'detail');
  const glass = site.part('cbdBubugaoCrystalGlass', 'wall');
  const lantern = site.part('ybLanternRed', 'detail');
  const glow = site.part('aerialWarmGlow', 'glow');

  // 船体主壳与首尾尖翘（长 24m × 宽 6.2m）
  hull.pushBox(...p(0, 0, 0.42), 5.8, 1.35, 19.2, yaw);
  // 船头/船尾收尖甲板
  for (const end of [-1, 1]) {
    hull.pushQuad(
      p(-2.9, end * 9.6, 1.05),
      p(2.9, end * 9.6, 1.05),
      p(1.4, end * 12.6, 1.38),
      p(-1.4, end * 12.6, 1.38),
      UP
    );
    hull.pushQuad(
      p(-2.7, end * 9.6, -0.15),
      p(2.7, end * 9.6, -0.15),
      p(1.2, end * 12.6, 1.15),
      p(-1.2, end * 12.6, 1.15),
      [0, -0.5, end]
    );
    // 船头/船尾雕花金栏杆
    gold.pushTube(p(-2.5, end * 9.7, 1.95), p(-1.3, end * 12.3, 2.2), 0.08, 4);
    gold.pushTube(p(2.5, end * 9.7, 1.95), p(1.3, end * 12.3, 2.2), 0.08, 4);
    gold.pushTube(p(-1.3, end * 12.3, 2.2), p(1.3, end * 12.3, 2.2), 0.08, 4);
  }
  deck.pushBox(...p(0, 0, 1.15), 5.9, 0.16, 19.6, yaw);

  // 一层观景舱（朱柱 + 暖光大落地观景窗）
  deck.pushBox(...p(0, 0, 3.62), 5.5, 0.18, 16.2, yaw);
  for (const side of [-1, 1]) {
    glass.pushBox(...p(side * 2.55, 0, 2.38), 0.14, 2.1, 14.4, yaw);
    glow.pushBox(...p(side * 2.46, 0, 2.38), 0.12, 1.65, 13.6, yaw);
    for (let v = -7.2; v <= 7.21; v += 2.4) {
      pillar.pushBox(...p(side * 2.66, v, 2.38), 0.24, 2.42, 0.24, yaw);
    }
    // 二层敞开观景甲板护栏
    pillar.pushTube(p(side * 2.65, -7.8, 4.52), p(side * 2.65, 7.8, 4.52), 0.08, 4);
    for (let v = -6.0; v <= 6.01; v += 3.0) {
      pillar.pushBox(...p(side * 2.42, v, 4.85), 0.22, 2.35, 0.22, yaw);
    }
  }
  // 二层暖光阁楼核心
  glow.pushBox(...p(0, 0, 4.72), 3.6, 1.65, 10.6, yaw);

  // 古风重檐飞檐灰瓦大顶 + 金色正脊与四角翘饰 + 檐下红灯笼
  for (const side of [-1, 1]) {
    roof.pushQuad(p(side * 3.35, -7.8, 5.95), p(side * 3.35, 7.8, 5.95), p(0, 6.2, 7.45), p(0, -6.2, 7.45), UP);
    roof.pushTri(p(-3.35, side * 7.8, 5.95), p(3.35, side * 7.8, 5.95), p(0, side * 6.2, 7.45), UP);
    gold.pushTube(p(side * 3.35, -7.8, 5.95), p(side * 3.35, 7.8, 5.95), 0.1, 4);
    for (const v of [-5.5, 0, 5.5]) {
      lantern.pushBox(...p(side * 3.05, v, 5.45), 0.34, 0.44, 0.34, yaw);
      glow.pushBox(...p(side * 3.05, v, 5.45), 0.26, 0.34, 0.26, yaw);
    }
  }
  gold.pushTube(p(0, -6.3, 7.52), p(0, 6.3, 7.52), 0.16, 5);
  gold.pushBox(...p(0, -6.3, 7.76), 0.26, 0.42, 0.42, yaw);
  gold.pushBox(...p(0, 6.3, 7.76), 0.26, 0.42, 0.42, yaw);
}

// 6. 东堤旅游码头栈桥（候船亭 + 系缆桩 + 栏杆）
function landing(site, ctx, shoreX, z, yaw, hasPavilion = false) {
  const water = ctx.waterY + 0.75;
  const p = (u, v, h) => [shoreX + u + Math.sin(yaw) * v, h, z + Math.cos(yaw) * v];
  const floor = site.part('fqStoneDark', 'floor');
  const wood = site.part('fqWood', 'floor');
  const sides = site.part('fqMetalDark', 'wall');
  const rail = site.part('cbdBubugaoSilver', 'wall');
  const roof = site.part('ybTileMid', 'wall');
  const post = site.part('ybTimberRed', 'wall');
  const glow = site.part('aerialWarmGlow', 'glow');

  const deck = p(-13, 0, water - 0.42);
  floor.pushBox(...deck, 5.8, 0.84, 40, yaw);
  wood.pushBox(...p(-13, 0, water + 0.04), 4.8, 0.08, 38.6, yaw);

  // 临岸护栏、橡胶护舷与系缆桩
  for (const sign of [-1, 1]) {
    const v = sign * 19;
    rail.pushTube(p(-10.5, sign * 2, water + 1.02), p(-10.5, v, water + 1.02), 0.075, 5);
    for (let i = 1; i <= 5; i++) {
      rail.pushTube(p(-10.5, sign * i * 3.75, water), p(-10.5, sign * i * 3.75, water + 1.02), 0.07, 4);
    }
    // 防撞护舷 + 金属系缆桩
    sides.pushBox(...p(-15.9, sign * 14, water - 0.14), 0.34, 0.48, 1.5, yaw);
    sides.pushTube(p(-15.2, sign * 9.5, water), p(-15.2, sign * 9.5, water + 0.56), 0.18, 6);
    sides.pushTube(p(-15.2, sign * 17.0, water), p(-15.2, sign * 17.0, water + 0.56), 0.18, 6);
  }

  // 主码头配置轻盈仿古候船亭
  if (hasPavilion) {
    for (const sv of [-3.4, 3.4]) {
      for (const su of [-11.5, -14.5]) {
        post.pushBox(...p(su, sv, water + 1.65), 0.24, 3.25, 0.24, yaw);
      }
    }
    roof.pushQuad(
      p(-15.4, -4.4, water + 3.25),
      p(-15.4, 4.4, water + 3.25),
      p(-13.0, 3.4, water + 4.35),
      p(-13.0, -3.4, water + 4.35),
      UP
    );
    roof.pushQuad(
      p(-10.6, -4.4, water + 3.25),
      p(-10.6, 4.4, water + 3.25),
      p(-13.0, 3.4, water + 4.35),
      p(-13.0, -3.4, water + 4.35),
      UP
    );
    glow.pushBox(...p(-13.0, 0, water + 3.12), 1.8, 0.16, 4.8, yaw);
  }

  // 引桥栈道
  const land = ctx.sampleHeight(shoreX + 9, z) + 0.26;
  const lip = Math.max(ctx.sampleHeight(shoreX + 1.8, z), ctx.waterY + 2.75) + 0.52;
  for (const [a, b, ya, yb] of [[9, 0.4, land, lip], [0.4, -10.8, lip, water + 0.04]]) {
    floor.pushQuad(p(a, -1.5, ya), p(a, 1.5, ya), p(b, 1.5, yb), p(b, -1.5, yb), UP);
    for (const sign of [-1, 1]) {
      const v = sign * 1.5;
      rail.pushTube(p(a, v, ya + 0.96), p(b, v, yb + 0.96), 0.07, 5);
      for (let i = 0; i < 3; i++) {
        const t = i / 3;
        const u = a + (b - a) * t;
        const h = ya + (yb - ya) * t;
        rail.pushTube(p(u, v, h), p(u, v, h + 0.96), 0.07, 4);
      }
    }
  }
}

export function createLiujiangAerialSites(ctx, materials) {
  const root = new THREE.Group();
  root.name = 'LiujiangAerialSites';

  // 全局材质合批器：将全部 12 处航拍沿江地标与 2 艘游船合批至 <= 18 visMeshes / <= 6 shadows
  const batcher = createAerialBatcher(root, materials);

  curvedHall(batcher, ctx, [684, -2773], [712, -2678], 19, 27);
  curvedHall(batcher, ctx, [684, -2663], [712, -2596], 15, 21);
  dome(batcher, ctx);
  crescent(batcher, ctx, { x: 878, z: -1604, rx: 29, rz: 32, angle: 0.2, face: -1, steps: 7, platform: false });
  crescent(batcher, ctx, { x: 329, z: -1069, rx: 18, rz: 27, angle: 0.21, face: 1, steps: 5, platform: true });
  pavilions(batcher, ctx);

  const landings = [
    [635, -3450, -0.16, false],
    [623, -3380, -0.16, true],
    [613, -3310, -0.13, false],
    [606, -3250, -0.07, true],
    [603, -3195, -0.04, false],
  ];
  for (const [x, z, yaw, hasPav] of landings) {
    landing(batcher, ctx, x, z, yaw, hasPav);
  }

  // 在东堤主游船码头外侧水面泊靠 2 艘柳江古风画舫夜游船
  paintedBarge(batcher, ctx, 623 - 20.8, -3380, -0.16);
  paintedBarge(batcher, ctx, 606 - 20.8, -3250, -0.07);

  buildWenchangUnderpass(batcher, ctx);
  batcher.finish();
  mountRestSpots(batcher, root);

  root.userData.setTimeOfDay = (tod) => batcher.setTimeOfDay(tod);
  root.userData.stats = {
    sites: 12,
    exhibitionHalls: 2,
    coveredPavilions: 8,
    landingStages: 5,
    cruiseBoats: 2,
    batchedMeshes: root.children.length,
  };
  return root;
}
