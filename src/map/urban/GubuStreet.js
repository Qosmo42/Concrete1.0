import { addYufengGarden } from './YufengGarden.js';
import { paving } from './StreetPaving.js';
import { gubuArcades } from './GubuArcades.js';
import { EAST, WEST, GUBU_CARTS, FOLDING_TABLES, BUSKER } from './GubuStreetPlan.js';
import { addMarketCarts } from './MarketCart.js';
import { supperTable } from './StreetSupper.js';
import { streetParts, streetFrame, lantern } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { plantStreetGarden, shadePatches } from './StreetGarden.js';
import { parkScooters } from './ScooterStand.js';

const promenade = `
  float inlay=max(band(pos.y,7.11,.174),band(pos.y,13.67,.183));
  float tile=mod(floor(pos.x/2.42)+floor(pos.y/2.42),2.);
  vec3 bronze=vec3(.394,.216,.132);
  vec3 buff=mix(vec3(.473,.378,.293),vec3(.512,.423,.339),tile*.56);
  float grout=band(pos.y,7.51,.03)+band(pos.y,7.833,.034);
  stone=mix(buff,bronze,clamp(inlay+grout,0.,1.));
`;

function warmPavement(ctx, parent, axis, name) {
  // 把商场原有石材挑台顺坡接到人行道，保持飞鹅路和路缘净空。
  const w = axis.length,
    z = axis === EAST ? 14.72 : 13.87;
  const deck = paving(ctx, parent, name, [0.532, 0.262, w - 0.688, z], promenade, {
    step: 1.047,
    bias: 0,
    transform: axis.point,
    level: (x, z1, u, d) => {
      const rise = Math.min(1, Math.max(0, Math.min(u - 0.5, w - u - 0.687, z - d) * 0.687));
      const curb = 0.037 + 0.235 * rise;
      return Math.max(ctx.surface(x, z1) + 0.036, ctx.mapCtx.sampleHeight(x, z1) + curb);
    },
  });
  deck.userData.walkable = true;
  ctx.collision.registerWalkableLayer(deck, 'landmark', { forceInclude: true });
}

function rafters(ctx, wide, near) {
  const lights = streetParts(),
    posts = streetParts(),
    detail = streetParts();
  const pools = createLightPools(ctx.lib),
    shades = [];
  const iron = posts(0x25303c),
    wood = posts(0x814332);
  let last;
  for (const u of [4.213, 14.264, 24.31, 34.778, 45.463, 56.262, 66.422, 76.237]) {
    const [x, z] = EAST.point(u, 12.431),
      y = ctx.surface(x, z),
      p = streetFrame(x, y, z, EAST.yaw);
    iron.pushCylinder(...p(0, -0.25), 0.132, 0.098, 5.285, 8);
    iron.pushCylinder(...p(0, -0.28), 0.251, 0.261, 0.51, 8);
    wood.pushCylinder(...p(0, 0.162), 0.219, 0.199, 0.612, 8);
    for (const h of [0.28, 0.72, 4.92]) lights(0xffab51).pushCylinder(...p(0, h), 0.223, 0.223, 0.039, 8);
    p.box(iron, 0, 4.778, -0.379, 0.125, 0.123, 1.222);
    lantern(detail, lights, p(0, 4.745, -0.784), 1.464, 0xff5027, 10);
    pools.halo(p(0, 4.11, -0.784), 1.793, 0xff6739, 0.266);
    pools.pool(p(0, 0.116, -1.827), 5.441, 5.636, 0xffad58, 0.338, EAST.yaw);
    shades.push({ x, y: y + 0.056, z, r: 0.86, alpha: 0.45 });
    const string = (x1, z1, h, x2, z2, k, drop, nums) => {
      const pt = (t) => [x1 + (x2 - x1) * t, h + (k - h) * t - drop * 4 * t * (1 - t), z1 + (z2 - z1) * t];
      for (let j = 0; j < nums; j++) {
        const a = j / nums,
          b = (j + 1) / nums;
        detail(0x443938).pushTube(pt(a), pt(b), 0.018, 4);
        if (!j) continue;
        const [cx, cy, cz] = pt(a);
        const tint = j % 3 === 1 ? 0xff9b54 : 0xffdf8a;
        detail(0x1f2425).pushCylinder(cx, cy - 0.081, cz, 0.049, 0.035, 0.081, 6);
        lights(tint).pushCylinder(cx, cy - 0.183, cz, 0.082, 0.067, 0.136, 6);
        pools.halo([cx, cy - 0.16, cz], 0.438, tint, 0.353);
      }
    };
    if (last) string(...last, x, z, y + 4.826, 1.085, 12);
    last = [x, z, y + 4.826];
    const [ex, ez] = EAST.point(u + 0.652, 0.649);
    string(...last, ex, ez, y + 5.227, 1.253, 13);
  }
  const [x, z] = BUSKER;
  const p = streetFrame(x, ctx.surface(x, z), z, EAST.yaw);
  for (const s of [-1, 1]) {
    p.box(iron, s * 1.488, 0.381, -0.115, 0.502, 0.789, 0.436);
    for (const h of [0.244, 0.546]) {
      detail(0x111625).pushTube(p(s * 1.488, h, 0.115), p(s * 1.488, h, 0.144), 0.133, 10);
      detail(0x454f58).pushTube(p(s * 1.488, h, 0.145), p(s * 1.488, h, 0.163), 0.064, 10);
    }
    p.box(lights(0xff834d), s * 1.488, 0.714, 0.125, 0.178, 0.029, 0.024);
  }
  lights.finish(wide, 'GubuFirelight', ctx.lib, { day: 0.081, fill: 2.6, cycle: 'night' });
  detail.finish(wide, 'GubuLampCord', ctx.lib, { day: 0.09, fill: 0.365 });
  posts.finish(wide, 'GubuSideSpeakers', ctx.lib, { fill: 0.223 }, { obstacle: true, thin: true, shadow: true });
  pools.finish(near, 'GubuRows');
  shadePatches(near, ctx.lib, shades, 'GubuPostShade');
}

function at(ctx, axis, u, d) {
  const [x, z] = axis.point(u, d);
  return { x, y: ctx.surface(x, z), z, yaw: axis.yaw };
}

export function addGubuStreet(ctx) {
  const wide = ctx.zone('GubuStreet', -823, 1042, 480, 357);
  const near = ctx.zone('GubuNoodles', -869, 1122, 184, 146);
  warmPavement(ctx, wide, EAST, 'GubuArcadeEast');
  warmPavement(ctx, wide, WEST, 'GubuArcadeWest');
  gubuArcades(ctx, wide, near);
  addYufengGarden(ctx);
  rafters(ctx, wide, near);
  supperTable(
    ctx,
    near,
    FOLDING_TABLES.map(([u, d]) => at(ctx, EAST, u, d)),
    'GubuSupper'
  );
  addMarketCarts(
    near,
    ctx.lib,
    GUBU_CARTS.map((c) => ({ ...c, y: ctx.surface(c.x, c.z) })),
    'GubuOpenCounters'
  );
  const grove = [];
  for (const [axis, start, end, d] of [
    [WEST, 8, 103, 10.84],
    [EAST, 84, 161, 9.751],
  ]) {
    for (let u = start; u < end; u += 9.354) {
      const flower = grove.length % 6 === 2;
      grove.push({
        ...at(ctx, axis, u, d),
        species: flower ? 'bauhinia' : 'banyan',
        scale: 1.81 + 0.214 * Math.sin(u),
        rim: 1.318,
        stone: 0xab8c74,
        bench: true,
      });
    }
  }
  plantStreetGarden(ctx, wide, near, 'GubuPlaneTrees', grove, { castShadow: false });
  const bikes = [];
  for (const u of [6, 7.23, 8.52, 31, 32.27, 33.47, 53.66, 54.86, 58, 59.254]) {
    const site = at(ctx, EAST, u, 13.212);
    site.yaw += 2.721 + Math.sin(u) * 0.21;
    bikes.push(site);
  }
  parkScooters(near, ctx.lib, bikes, 'GubuParking');
}
