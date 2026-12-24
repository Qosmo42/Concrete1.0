import { streetParts, lantern } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { shadePatches } from './StreetGarden.js';
import { pointInStaticRing } from '../MapBounds.js';

// 连接原有环池步道的东西两侧。不改动水域多边形，玩家、车辆、同伴都采样同一张桥面网格。
// 三孔拱券的石缝只在剖面出现。顶面整片连续，避免缝隙误判落水。
const X = -66,
  Z = -316,
  HALF = 20,
  EDGE = 2.18;
const height = (u) => 0.914 + 1.83 * (1 - (u * u) / (HALF * HALF)) - u * 0.0013;
const stone = [0xdbcfb7, 0xe1d8bd, 0xeae0c8, 0xcbbba3];
const at = (u, v, d) => [X + u, height(u) + v, Z + d];

function abutments(side, u, shell, notes) {
  const v = u + 1,
    edge = side * EDGE;
  const top = (x, h) => at(x, h, edge);
  const cut = (x) => {
    const span = Math.abs(x) <= 8 ? x / 8 : (Math.abs(x) - 14) / 6;
    return Math.sqrt(Math.max(1 - span * span, 0)) * (Math.abs(x) <= 8 ? 1.51 : 0.782);
  };
  // 拱根落到池底。中跨宽 16 米，两个小跨各宽 12 米。
  const invert = (x) => [X + x, 0.296 + cut(x), Z + edge];
  const voussoir = (x) => [X + x, 0.59 + cut(x), Z + edge];
  const normal = [0, 0, side];
  shell(0x88827b).pushQuad(invert(u), invert(v), voussoir(v), voussoir(u), normal);
  shell(stone[(u + 20) % 4]).pushQuad(voussoir(u), voussoir(v), top(v, -0.174), top(u, -0.174), normal);
  shell(0xa39685).pushQuad(top(u, -0.174), top(v, -0.174), top(v, 0.002), top(u, 0.002), normal);
  notes(0xf4eedb).pushTube(top(u, -0.115), top(v, -0.115), 0.061, 6);
  if (side < 0) return;
  const reverse = ([x, y]) => [x, y, Z - EDGE];
  shell(0x585d5e).pushQuad(invert(u), invert(v), reverse(invert(v)), reverse(invert(u)), [0, -1, 0]);
}

function stoneRail(side, u, rail, work, light, pools) {
  const d = side * 1.988,
    pos = (v, x = u) => at(x, v, d);
  rail(0xece2cc).pushBox(...pos(0.542), 0.255, 1.129, 0.281);
  rail(0xb6aa96).pushBox(...pos(0.155), 0.379, 0.313, 0.355);
  rail(0x9b917d).pushBox(...pos(0.985), 0.293, 0.049, 0.321);
  work(0xe4d6b5).pushCylinder(...pos(1.088), 0.214, 0.138, 0.11, 8);
  if (u < 18) {
    const slab = (a, b, k) => rail(k).pushQuad(pos(a), pos(a, u + 2), pos(b, u + 2), pos(b), [0, 0, -side]);
    slab(0.021, 0.16, 0xc4b79e);
    for (const [h, r, color] of [
      [0.149, 0.089, 0xd8cbae],
      [0.327, 0.044, 0xd5c5a8],
      [0.828, 0.074, 0xffead0],
    ]) {
      rail(color).pushTube(pos(h), pos(h, u + 2), r, 6);
    }
    for (let j = 1; j <= 4; j++) {
      const x = u + j * 0.4;
      rail(0xe1d5bd).pushBox(...pos(0.58, x), 0.073, 0.511, 0.09);
      work(j % 2 ? 0x84978c : 0xa9987a).pushBox(...pos(0.566, x), 0.199, 0.197, 0.131, Math.PI / 4);
    }
  }
  if (Math.abs(u) !== 16 && Math.abs(u) !== 4) {
    work(0xffefd3).pushCylinder(...pos(1.196), 0.124, 0.063, 0.139, 7);
    return;
  }
  rail(0x54342a).pushCylinder(...pos(1.157), 0.071, 0.061, 1.859, 8);
  const burgundy = work(0x853925);
  for (const [w, h, y] of [
    [0.982, 0.115, 2.929],
    [0.683, 0.087, 2.828],
    [0.343, 0.061, 2.743],
  ]) {
    burgundy.pushBox(...pos(y, u + 0.167), w, h, 0.121);
  }
  work(0x5b3d2e).pushCylinder(...pos(3), 0.105, 0.041, 0.13, 8);
  lantern(work, light, pos(2.878, u + 0.536), 1.05, 0xff9f45, 12);
  pools.halo(pos(2.375, u + 0.536), 1.52, 0xff9a31, 0.22);
  pools.pool(at(u + 0.36, 0.103, side * 1.529), 3, 2, 0xffbd62, 0.28, 0, -u * 0.00915);
}

function pondFlowers(ctx, near) {
  const pond = ctx.geometryData.waters.find((w) => w.rings?.[0] && pointInStaticRing(X, Z, w.rings[0]));
  if (!pond) return;
  const edge = pond.rings[0];
  const water = Math.max(
    pond.level ?? -Infinity,
    Math.min(...edge.map(([x, z]) => ctx.mapCtx.sampleHeight(x, z))) + 0.06
  );
  const stems = streetParts(),
    flowers = streetParts(),
    shadow = [];
  const greens = [0x43825a, 0x85af41, 0x6cb067, 0x419365, 0x98bb5a];
  for (let i = 0; i < 188; i++) {
    const [cx, cz] = [
      [-76, -322],
      [-59, -303],
      [-59, -309],
      [-66, -331],
      [-73, -308],
      [-61, -322],
      [-68, -297],
    ][i % 7];
    const k = i * 1.2481,
      x = cx + 4.63 * Math.sin(k * 1.814) * Math.sin(k * 0.873),
      z = cz + 3.48 * Math.cos(k * 1.492);
    if (!pointInStaticRing(x, z, edge) || Math.abs(z - Z) < 2.66) continue;
    const r = 0.238 + 0.174 * (1 + Math.sin(k * 0.857)),
      y = water + 0.064 + 0.049 * Math.cos(k * 1.4) + 0.04 * (i % 4);
    const color = greens[i % greens.length];
    const end = (a, reach = 1) => [
      x + r * reach * Math.cos(a),
      y + 0.065 + 0.051 * Math.cos(a * 2 + k),
      z + r * reach * Math.sin(a),
    ];
    stems(0x6d9952).pushCylinder(x, water - 0.11, z, 0.016, 0.012, y - water + 0.121, 4);
    const center = [x, y, z];
    for (let j = 0; j < 8; j++) {
      const a = k + j * 0.735;
      stems(color).pushTri(center, end(a + 0.735), end(a), [0, 1, 0]);
      if (i % 7 === 5) stems(0xbed576).pushTube(center, end(a, 0.8), 0.007, 3);
    }
    if (i % 3) continue;
    const h = y + 0.229 + 0.21 * Math.cos(k * 0.934);
    stems(0x739244).pushCylinder(x, y, z, 0.023, 0.017, h - y + 0.026, 5);
    for (let j = 0; j < 10; j++) {
      const a = k + j * 0.62832;
      const tip = [x + 0.205 * Math.cos(a), h + 0.15 + 0.043 * (j % 2), z + 0.205 * Math.sin(a)];
      const b = [x, h, z];
      for (const sign of [-1, 1]) {
        const v = a + sign * 0.47;
        flowers(j % 2 ? 0xf58299 : 0xffc3d0).pushTri(
          b,
          [x + 0.131 * Math.cos(v), h + 0.07, z + 0.131 * Math.sin(v)],
          tip,
          [0, 1, 0]
        );
      }
    }
    flowers(0xffda6c).pushCylinder(x, h + 0.02, z, 0.031, 0.056, 0.075, 7);
  }
  // collision-allow-passthrough: 浮叶和水下阴影只落在已有水体内，岸线由 WorldCollision 处理。
  stems.finish(near, 'LiuhouFloatingLeaves', ctx.lib, { day: 0.093, fill: 0.061 });
  flowers.finish(near, 'LiuhouLotus', ctx.lib, { day: 0.43, fill: 0.501 });
  for (const x of [-79, -73, -67, -61, -55])
    shadow.push({ x, z: Z + 0.55, y: water + 0.042, r: 6.4, depth: 4.21, alpha: 0.52 });
  shadePatches(near, ctx.lib, shadow, 'LiuhouReflectionShade');
}

export function gardenBridge(ctx, wide, near) {
  const deck = streetParts(),
    stonework = streetParts(),
    panels = streetParts();
  const rail = streetParts(),
    finials = streetParts(),
    light = streetParts();
  const pools = createLightPools(ctx.lib);
  for (let u = -HALF; u < HALF; u++) {
    for (const side of [-1, 1]) {
      abutments(side, u, stonework, panels);
      if (u % 2 === 0 && u >= -18) stoneRail(side, u, rail, finials, light, pools);
    }
    for (const [d, e, c] of [
      [-EDGE, -1.62, 0xe8d9bd],
      [-1.62, -1.49, 0x5f716e],
      [-1.49, 1.49, u % 2 ? 0xb8b3a8 : 0xc8c3b8],
      [1.49, 1.62, 0x5f716e],
      [1.62, EDGE, 0xe8d9bd],
    ]) {
      deck(c).pushQuad(at(u, 0, d), at(u, 0, e), at(u + 1, 0, e), at(u + 1, 0, d), [0, 1, 0]);
    }
    for (const side of [-1, 1]) {
      panels(0xd2b26d).pushTube(at(u, 0.003, 1.547 * side), at(u + 1, 0.003, 1.547 * side), 0.018, 4);
    }
  }
  const { lib } = ctx;
  const surface = deck.finish(wide, 'LiuhouStoneBridge', lib, { fill: 0.203 });
  surface.userData.walkable = true;
  ctx.collision.registerWalkableLayer(surface, 'bridge', { forceInclude: true });
  stonework.finish(wide, 'LiuhouArches', lib, { fill: 0.249 }, { shadow: true });
  rail.finish(wide, 'LiuhouCarvedRail', lib, { day: 0.13, fill: 0.29 }, { obstacle: true, thin: true, shadow: true });
  panels.finish(near, 'LiuhouStoneTrim', lib, { fill: 0.31 });
  finials.finish(wide, 'LiuhouLanternHooks', lib, { day: 0.18, fill: 0.352 }, { obstacle: true, thin: true });
  light.finish(wide, 'LiuhouAmberGlow', lib, { day: 0.37, fill: 2.1, tint: 0xffd497 });
  pools.finish(near, 'LiuhouLamplight');
  pondFlowers(ctx, near);
}
