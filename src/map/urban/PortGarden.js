import { CORE_VENUE_PROTECTION_ZONES, isPointInProtectionZone } from '../../game/VenueProtectionZones.js';
import { plantStreetGarden } from './StreetGarden.js';
import { streetFrame, streetParts } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';

// 柳州大桥上游方向看向风情港。保留江心喷泉的正面视廊、钓场、升空区和接驳栈桥，
// 把树荫留在两翼景观阶地。仅在下层的实心平台落地，不使用上方观景台的高度。
const WEST = [
  [-576, 493.81, 1.94],
  [-568.42, 489.36, 2.17],
  [-561.18, 494.7, 1.87],
  [-565.33, 501.63, 1.62],
  [-555.79, 503.34, 1.83],
  [-543.11, 501.35, 2.04],
  [-534.56, 504.7, 1.77],
  [-574.25, 511.89, 1.64],
  [-565.35, 517.83, 1.57],
  [-558.39, 513.16, 1.44],
  [-543.72, 517.17, 1.59],
  [-535.29, 514.67, 1.58],
  [-527.62, 518.81, 1.74],
  [-573.82, 478.15, 1.87],
  [-565.19, 479.17, 1.68],
  [-551.27, 482.29, 1.98],
  [-541.83, 486.89, 2.07],
  [-533.84, 482.66, 2.24],
  [-527.17, 488.11, 1.65],
  [-500.68, 481.15, 1.89],
  [-492.35, 481.73, 1.72],
  [-486.76, 488.63, 1.62],
];
const EAST = [
  [-421.57, 474.62, 1.72],
  [-413.91, 476.89, 1.74],
  [-408.87, 483.83, 1.67],
  [-405.26, 473.48, 1.7],
  [-399.12, 479.55, 1.73],
  [-396.07, 473.04, 1.73],
  [-387, 493.15, 1.59],
  [-379.73, 498.47, 1.75],
  [-372.35, 496.94, 1.43],
  [-346.41, 475.16, 1.93],
  [-337.52, 468.76, 1.57],
  [-333.64, 476.63, 2.03],
  [-327.61, 470.23, 1.93],
  [-319.15, 466.91, 1.68],
  [-314.99, 475.45, 1.57],
  [-308.55, 467.63, 1.65],
  [-300.55, 472.86, 1.69],
  [-294.38, 464.47, 1.93],
];

export function addPortGarden(ctx) {
  const { lib, surface } = ctx;
  const wide = ctx.zone('PortShadeGarden', -438, 483, 1480, 886);
  const near = ctx.zone('PortShadeGround', -438, 483, 312, 233);
  const trees = [];
  for (const [i, [x, z, scale]] of [...WEST, ...EAST].entries()) {
    const y = surface(x, z, -1.55);
    if (
      y < -2.4 ||
      y > -0.47 ||
      CORE_VENUE_PROTECTION_ZONES.some((zone) => isPointInProtectionZone(x, z, 3.12, zone, y))
    )
      continue;
    // 靠桥一排有三株在轨道投影下。限制树高和冠幅，其余分成临江、后排两层。
    const underRail = x < -548 && z > 510;
    const waterside = (x < -517 && z > 498) || (x >= -415 && z > 484);
    const bySteps = x > -518 && x < -398;
    const spread = underRail ? 1.214 : bySteps ? 1.225 : waterside ? 1.39 : 1.665;
    const rise = bySteps ? 0.966 : waterside ? 1.054 : 1.307;
    const bench = !underRail && (i === 0 || i === 16 || i === 20 || i === 22 || i === 24 || i === 28 || i === 32);
    trees.push({
      x,
      y,
      z,
      scale: scale * spread,
      sy: underRail ? 1.438 : scale * rise,
      shade: 0.364,
      rim: bench ? 1.93 : 1.16,
      species: i % 7 === 1 ? 'bauhinia' : i % 3 === 1 ? 'camphor' : 'banyan',
      bench,
    });
  }
  plantStreetGarden(ctx, wide, near, 'PortRiverside', trees, { castShadow: false });
  const frame = streetParts(),
    lights = streetParts(),
    pools = createLightPools(lib);
  for (const { x, y, z, rim, bench } of trees) {
    for (const a of [0.38, 3.52]) {
      const p = streetFrame(x, y, z, a + x);
      const d = rim * 0.689;
      p.box(frame(0x263e44), 0, 0.575, d, 0.217, 0.28, 0.162);
      p.box(lights(0xffba5b), 0, 0.678, d, 0.182, 0.108, 0.196);
      pools.halo(p(0, 0.727, d), 0.927, 0xffab63, 0.44);
      if (bench) p.box(lights(0xffcc6e), 0, 0.41, 1.99, 0.46, 0.032, 0.049);
    }
    pools.pool([x, y + 0.046, z], 4.62, 4.62, 0xf1a861, 0.18);
  }
  frame.finish(near, 'PortGardenShrouds', lib, { fill: 0.18 });
  lights.finish(near, 'PortGardenLanterns', lib, { fill: 1.85, cycle: 'late' });
  pools.finish(near, 'PortGardenGlow');
}
