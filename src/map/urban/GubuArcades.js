import { signs, streetFrame, streetParts, streetAtlas, lantern } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { streetCameraBox } from './StreetCamera.js';
import { shopWindows } from './ShopWindows.js';
import { EAST, WEST, WEST_ALLEY, EAST_ALLEY, PORTAL } from './GubuStreetPlan.js';
import { addBoulevardShops } from './YufengBoulevard.js';
import { apartmentWindows } from './ApartmentWindows.js';

const SEA = 0x1b6d68,
  RUST = 0xb33122,
  TEAK = 0x8c3725,
  BLUE = 0x364863,
  IVORY = 0xffe9c0,
  IRON = 0x2e323b,
  GOLD = 0xeea64c;
const PAINT = [RUST, SEA, TEAK, 0xd56332, BLUE, 0xa3342a, 0x264964, 0xb2372a];
const SIDES = ['粉', '糖水', '烧卤', '果汁', '手作', '米粉', '茶', '小吃'];

function bladeSigns(g) {
  const colors = ['#9e2315', '#126662', '#852c1d', '#d05217', '#285777', '#9e321e', '#11425d', '#a62a1b'];
  for (let i = 0; i < SIDES.length; i++) {
    g.fillStyle = colors[i];
    g.fillRect(128 * i, 0, 128, 320);
    g.fillStyle = g.strokeStyle = '#ffe8b7';
    g.lineWidth = 4;
    g.strokeRect(128 * i + 6, 6, 116, 308);
    g.font = '900 86px "PingFang SC",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [...SIDES[i]].forEach((s, j) => g.fillText(s, 128 * i + 64, 166 + (j - (SIDES[i].length - 1) / 2) * 115, 108));
    for (const v of [28, 292]) g.fillRect(128 * i + 36, v, 56, 5);
  }
}

function corner(ctx, kits, p, w, style, alley) {
  const { solid, trim, bulbs, pools, shops, blades } = kits;
  const paint = PAINT[style],
    wall = solid(paint);
  p.box(wall, 0, 2.007, 0.016, w, 4.278, 0.231);
  streetCameraBox(ctx.lib, ...p(0, -0.25, 0.29), p.yaw, w, 4.63, 0.664);
  streetCameraBox(ctx.lib, ...p(0, 3.227, 0.83), p.yaw, w, 0.57, 1.47);
  const ox = (style % 2) * 600,
    oy = Math.floor(style / 2) * 400;
  shops.face(p.face(0, 1.619, 0.164, w - 0.193, 2.967), [ox, oy + 100, 600, 300]);
  shops.face(p.face(0, 3.668, 0.275, w - 0.294, 1.063), [ox, oy, 600, 100]);
  for (const side of [-1, 1]) {
    p.box(solid(IRON), side * (w * 0.5 - 0.054), 1.617, 0.21, 0.167, 3.442, 0.347);
    p.box(trim(TEAK), side * w * 0.178, 1.564, 0.197, 0.096, 2.771, 0.101);
    p.box(bulbs(0xffd26a), side * (w * 0.5 - 0.153), 3.639, 0.272, 0.053, 1.043, 0.128);
  }
  p.box(trim(IRON), 0, 3.094, 0.243, w, 0.132, 0.383);
  p.box(trim(GOLD), 0, 4.184, 0.143, w, 0.094, 0.796);
  p.box(trim(IRON), 0, 0.154, 0.199, w, 0.249, 0.223);
  for (let i = 0; i < 12; i++) {
    const u = w * ((i + 0.5) / 12 - 0.5),
      awning = trim(style % 3 === 0 || i % 2 ? paint : IVORY);
    awning.pushOrientedBox(...p(u, 3.05, 0.738), w / 12 + 0.006, 0.067, 1.219, 0.247, p.yaw, 0);
    p.box(awning, u, 2.831, 1.314, w / 12, 0.179, 0.091);
  }
  p.box(bulbs(IVORY), 0, 2.927, 0.801, w * 0.94, 0.058, 0.171);
  pools.pool(p(0, 0.099, 1.201), w * 0.667, 3.38, style % 3 ? 0xffb661 : 0xff8246, 0.212, p.yaw);
  if (alley || style % 2 === 0) {
    const x = 0.48 * w,
      h = alley ? 5.356 : 3.733;
    const pole = trim(IRON);
    p.box(pole, x, h + 0.848, 0.973, 0.044, 0.12, 1.882);
    p.box(pole, x, h, 1.499, 0.177, 1.695, 0.775);
    for (const sign of [-1, 1]) {
      const q = streetFrame(...p(x + sign * 0.096, h, 1.499), p.yaw + (sign * Math.PI) / 2);
      blades.face(q.face(0, 0, 0, 0.68, 1.612), [style * 128, 0, 128, 320]);
    }
    pools.halo(p(x, h, 1.718), 1.287, 0xff9652, 0.089);
  }
}

function strip(ctx, kits, axis, count, seed, inner = false) {
  // 采用商场原立柱的间距，不让新门脸跨越转角、拱门或立柱。
  const step = axis.length / count;
  const depth = inner ? 0.075 : 0.327;
  for (let j = 0; j < count; j++) {
    const [cx, cz] = axis.point((j + 0.5) * step, 0);
    const base = ctx.mapCtx.sampleHeight(cx, cz);
    const gap = inner ? 0.48 : 1.27,
      n = inner ? 2 : 3,
      w = (step - gap) / n;
    const edge = streetFrame(cx, base, cz, axis.yaw);
    if (inner) {
      pavilions(kits, edge, step, j === 0 || j === count - 1);
    } else {
      edge.box(kits.bulbs(GOLD), 0, 4.741, 2.184, step - 0.314, 0.129, 0.08);
      edge.box(kits.bulbs(0xffc456), 0, 11.94, 0.588, step - 0.089, 0.127, 0.091);
      const full = edge;
      for (const u of [-0.27, 0.27]) {
        const lamp = full(step * u, 4.58, 1.727);
        kits.pools.halo(lamp, 1.06, 0xffab3f, 0.12);
        lantern(kits.trim, kits.bulbs, lamp, 1.134, 0xff5926, 10);
      }
    }
    for (let k = 0; k < n; k++) {
      const u = j * step + (k + 0.5) * w + gap * 0.5;
      const [x, z] = axis.point(u, depth);
      const id = (seed + j * 3 + k * (j % 2 ? 3 : 5)) % 8;
      const y = inner ? base : Math.max(base, ctx.surface(...axis.point(u, 0.916)) - 0.123);
      corner(ctx, kits, streetFrame(x, y, z, axis.yaw), w, id, inner);
    }
  }
}

function pavilions({ trim, upper, bulbs, pools }, p, w, bookend) {
  const steel = trim(IRON);
  p.box(steel, 0, 4.548, 0.852, w - 0.035, 0.282, 1.822);
  p.box(bulbs(0xffdc88), 0, 4.431, 1.708, w, 0.085, 0.103);
  upper.face(p, w - 0.159, 7.76, Math.max(2, Math.floor(w / 2.889)), 2, Math.round(p(0, 0)[0]), 0.221, 4.85);
  p.box(trim(0xc28d5c), 0, 8.761, 0.151, w, 0.383, 0.708);
  p.box(trim(SEA), 0, 12.618, 0.113, w, 0.682, 0.422);
  p.box(bulbs(0xffb147), 0, 12.842, 0.368, w, 0.093, 0.084);
  for (const sign of [-1, 1]) {
    p.box(steel, w * sign * 0.493, 8.623, 0.137, 0.338, 8.562, 0.671);
    p.box(steel, w * sign * 0.491, 12.84, 1.428, 0.109, 0.133, 2.924);
    const lamp = p(w * sign * 0.431, 4.419, 1.456);
    lantern(trim, bulbs, lamp, 1.067, bookend ? 0xf19734 : 0xf43821);
    pools.halo(p(w * sign * 0.431, 3.95, 1.456), 1.152, 0xff8a43, 0.257);
  }
}

function mainGate(ctx, kits) {
  const { trim, bulbs, pools, shops } = kits;
  const y = ctx.mapCtx.sampleHeight(PORTAL.x, PORTAL.z);
  const p = streetFrame(PORTAL.x, y, PORTAL.z, PORTAL.yaw);
  for (const side of [-1, 1]) {
    p.box(bulbs(0xffaa54), side * 9.9, 5.122, 6.215, 5.14, 0.157, 0.175);
    p.box(bulbs(IVORY), side * 6.99, 4.701, 6.062, 0.096, 7.73, 0.099);
    for (const x of [7.34, 12.527]) p.box(trim(TEAK), x * side, 4.47, 6.117, 0.178, 8.76, 0.244);
    p.box(trim(IRON), 9.9 * side, 2.89, 6.237, 4.63, 3.851, 0.177);
    shops.face(p.face(9.9 * side, 2.793, 6.395, 4.32, 3.561), [side < 0 ? 600 : 0, 0, 600, 400]);
    const u = side * 5.615;
    for (let j = 0; j <= 8; j++) {
      const a = (Math.PI * 0.5 * j) / 8,
        b = (Math.PI * 0.5 * (j + 1)) / 8;
      const end = (k) => p(7.124 * side * Math.cos(k), 7.79 + 2.164 * Math.sin(k), 6.07);
      bulbs(0xffb04b).pushTube(end(a), end(b), 0.072, 7);
    }
    for (const d of [-4.9, -1.62, 1.62, 4.9]) {
      p.box(bulbs(IVORY), u, 7.439, d, 1.737, 0.087, 0.39);
      pools.pool(p(u, 0.269, d), 4.54, 4.385, 0xffae56, 0.259, p.yaw);
    }
    pools.pool(p(side * 9.9, 0.246, 7.622), 4.744, 5.224, 0xff9644, 0.482, p.yaw);
    lantern(trim, bulbs, p(side * 6.337, 8.67, 6.617), 1.647, 0xe64418, 12);
    pools.halo(p(side * 6.337, 7.934, 6.617), 2.468, 0xff863b, 0.267);
    const start = p(side * 6.337, 8.67, 6.617);
    trim(IRON).pushTube(start, p(side * 6.337, 8.67, 5.672), 0.064, 7);
  }
  streetCameraBox(ctx.lib, ...p(0, 7.56), p.yaw, 25, 6.78, 12);
}

export function gubuArcades(ctx, wide, near) {
  const { lib } = ctx;
  const kits = {
    trim: streetParts(),
    solid: streetParts(),
    bulbs: streetParts(),
    shops: signs(1200, 1600),
    blades: signs(1024, 320),
    pools: createLightPools(lib),
    upper: apartmentWindows(lib),
  };
  strip(ctx, kits, WEST, 5, 6);
  strip(ctx, kits, EAST, 7, 1);
  strip(ctx, kits, WEST_ALLEY, 5, 3, true);
  strip(ctx, kits, EAST_ALLEY, 6, 5, true);
  mainGate(ctx, kits);
  addBoulevardShops(ctx, kits, wide, corner);
  const { trim, solid, bulbs, shops, blades, pools, upper } = kits;
  solid.finish(
    wide,
    'GubuWalkInWindows',
    lib,
    { day: 0.123, fill: 0.257 },
    { obstacle: true, thin: true, shadow: true }
  );
  trim.finish(wide, 'GubuAwnings', lib, { day: 0.17, fill: 0.371 }, { shadow: true });
  bulbs.finish(wide, 'GubuWalkInLamps', lib, { day: 0.136, fill: 1.961, cycle: 'late' });
  shops.finish(wide, 'GubuWalkInShops', lib, shopWindows(), { day: 0.452, fill: 1.423, cycle: 'arcades' });
  blades.finish(wide, 'GubuBlades', lib, streetAtlas(1024, 320, bladeSigns), { fill: 2.09, cycle: 'late' });
  pools.finish(near, 'GubuSweetLights');
  upper.finish(wide, 'GubuLounges');
}
