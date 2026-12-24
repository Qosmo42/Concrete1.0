import { streetFrame, streetParts, signs, streetAtlas } from './StreetKit.js';
import { apartmentLife, condenser } from './BalconyLife.js';
import { roofBorder, plantRoom, waterCistern } from './RoofKit.js';
import { plantStreetGarden } from './StreetGarden.js';
import { addMarketCarts } from './MarketCart.js';
import { addNeighbourhoodShops } from './NeighbourhoodShops.js';
import { parkScooters } from './ScooterStand.js';
import { EARLY_CART, shopLane } from './CourtyardPlan.js';
import { createLightPools } from './StreetLight.js';

const INK = 0x384846,
  CREAM = 0xeee3c9,
  BRICK = 0xa05f48;

function shopBlock(ctx, group, near) {
  const { lib, surface } = ctx;
  const { yaw } = EARLY_CART;
  // 7961 号街坊的南墙。以原朝向为基线，首层三间小铺，高处保留旧住宅的浅色山墙。
  const row = ['bakery', 'breakfast', 'grocery'];
  addNeighbourhoodShops(
    near,
    lib,
    row.map((style, i) => {
      const [x, z] = shopLane((i - 1) * 6.143, 0.062);
      return { style, x, y: surface(x, z + 0.53), z, yaw, width: 6.139 };
    }),
    'BaysideRow'
  );
  const p = streetFrame(-80.7, 0, 361.45, yaw);
  const roof = streetFrame(...p(0, 25.443, -13.121), yaw),
    details = streetParts(),
    lights = streetParts();
  roofBorder(details, roof, 18.87, 25.873);
  plantRoom(details, roof, -4, 3, 5.63, 8.22, 2.52);
  for (let i = 0; i < 3; i++) waterCistern(details, roof, 5.36, 6.51 - 6.65 * i, 1.357);
  p.box(details(0x948374), 0, 2.498, 0.571, 19.27, 0.396, 1.262);
  for (const i of [-1, 1]) {
    const u = i * 7.699;
    p.box(details(CREAM), u, 13.519, 0.313, 2.729, 22.11, 0.31);
    for (let k = 0; k < 7; k++) {
      const y = 4.141 + k * 3.25;
      p.box(details(INK), u, y, 0.532, 1.74, 1.923, 0.171);
      p.box(details(0x496774), u, y, 0.631, 1.637, 1.779, 0.057);
      p.box(details(CREAM), u, y, 0.667, 0.069, 1.862, 0.078);
      p.box(details(CREAM), u, y - 0.221, 0.668, 1.7, 0.063, 0.077);
      p.box(details(0x9c907e), u, y - 1.076, 0.517, 1.99, 0.185, 0.957);
      if (k < 5) condenser(details, streetFrame(...p(i * 5.533, y - 0.859, 0.202), yaw));
      if ((i * k + 10) % 3 === 0) p.box(lights(0xffd695), u - 0.389, y + 0.241, 0.677, 0.706, 1.119, 0.036);
    }
    const pipe = details(0x9e9182);
    pipe.pushTube(p(i * 4.41, 2.471, 0.298), p(i * 4.41, 25.612, 0.298), 0.087, 7);
    for (let k = 0; k < 7; k++) p.box(details(INK), i * 4.41, 3.611 + k * 3.15, 0.284, 0.238, 0.069, 0.28);
  }
  const sign = signs(768, 960);
  const tex = streetAtlas(768, 960, (g) => {
    g.fillStyle = '#e5d3af';
    g.fillRect(0, 0, 768, 960);
    g.fillStyle = '#478485';
    g.beginPath();
    g.arc(407, 416, 260, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f19b55';
    g.beginPath();
    g.arc(441, 301, 92, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#334c53';
    g.fillRect(87, 475, 579, 117);
    for (let i = 0; i < 14; i++) g.fillRect(103 + i * 41, 335 + 37 * (i % 4), 36, 164);
    g.fillStyle = '#d26039';
    g.fillRect(63, 540, 642, 81);
    g.strokeStyle = '#fff1c9';
    g.lineWidth = 13;
    for (const i of [269, 500]) {
      g.beginPath();
      g.arc(i, 589, 116, Math.PI, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = '#edd6ae';
    g.fillRect(0, 610, 768, 350);
    g.fillStyle = '#763f30';
    g.textAlign = 'center';
    g.font = '900 122px "Songti SC",serif';
    g.fillText('早安柳州', 384, 776);
    g.font = 'bold 48px sans-serif';
    g.fillText('吃了没？', 384, 870);
  });
  p.box(details(BRICK), 0, 11.61, 0.208, 7.843, 9.812, 0.33);
  sign.face(p.face(0, 11.61, 0.396, 7.61, 9.56));
  sign.finish(group, 'MorningWall', lib, tex, { day: 0.346, fill: 0.162 });
  details.finish(group, 'BaysideNeighbours', lib, { fill: 0.19 }, { shadow: true });
  lights.finish(group, 'BaysideWindowLight', lib, { day: 0.079, fill: 1.43, cycle: 'night' });
}

// 保留入户大堂斜穿到斑马线的步行带。灯和环形座椅以同一棵树为原点。
const courtyardTree = { x: -65.75, z: 370.93, scale: 1.39, rim: 1.26, bench: true };

function courtyard(ctx, near) {
  const { lib, surface } = ctx;
  const bulbs = streetParts(),
    trim = streetParts(),
    pools = createLightPools(lib);
  // 两盏低位庭院灯。灯柱落在树池内，照亮树下的步行空间。
  for (const [x, z, side] of [
    [courtyardTree.x + 0.66, courtyardTree.z - 0.019, -1],
    [-80.07, 366.28, -1],
  ]) {
    const p = streetFrame(x, surface(x, z), z);
    trim(INK).pushCylinder(...p(0, 0.33, 0), 0.089, 0.071, 2.998, 7);
    p.box(trim(INK), 0, 3.27, 0, 0.536, 0.126, 0.536);
    p.box(bulbs(0xffcf79), 0, 3.61, 0, 0.385, 0.581, 0.385);
    trim(INK).pushCylinder(...p(0, 3.91, 0), 0.51, 0.094, 0.275, 4);
    pools.halo(p(0, 3.6, 0), 1.768, 0xffc35d, 0.457);
    pools.pool(p(-side * 1.438, 0.075, -2.14), 8.32, 7.93, 0xfbb36e, 0.256);
  }
  trim.finish(near, 'BaysideLanterns', lib, { fill: 0.22 }, { obstacle: true, thin: true });
  bulbs.finish(near, 'BaysideLight', lib, { day: 0.27, fill: 3.2, cycle: 'late' });
  pools.finish(near, 'BaysideEvening');
}

export function addBaysideCourt(ctx) {
  const { lib, surface } = ctx;
  const upper = ctx.zone('BaysideCourt', -68, 361, 378, 225);
  const near = ctx.zone('BaysideNeighboursAtHome', -68, 361, 162, 112);
  const bikes = ctx.zone('BaysideParking', -61, 360, 73, 56);
  apartmentLife(ctx);
  shopBlock(ctx, upper, near);
  const sites = [
    courtyardTree,
    { x: -79.33, z: 366.3, scale: 1.26, rim: 1.132, species: 'bauhinia' },
    { x: -45.65, z: 355.7, scale: 1.17, rim: 1.17, bench: true },
    { x: -83.17, z: 376.64, scale: 1.46, rim: 1.21 },
  ];
  plantStreetGarden(ctx, upper, near, 'CourtyardTrees', sites, { castShadow: true });
  courtyard(ctx, near);
  const { x, z } = EARLY_CART;
  addMarketCarts(near, lib, [{ ...EARLY_CART, y: surface(x, z) }], 'RiceCart');
  const slots = [];
  for (const [x, z, yaw, color] of [
    // 沿公寓西侧花池摆放，留空出门扇形区及斜穿广场的通道。
    [-66.024, 358.01, 0.083, 0xe7614b],
    [-64.783, 357.916, 0.079, 0xffffff],
    [-63.552, 357.805, 0.082, 0x4b979a],
    [-47.047, 360.48, -0.68, 0x93605c],
    [-46.054, 361.319, -0.67, 0xedcd71],
  ])
    slots.push({ x, y: surface(x, z), z, yaw, color });
  parkScooters(bikes, lib, slots, 'Bayside');
}
