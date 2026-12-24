import { streetFrame, streetParts, signs, streetAtlas } from '../../urban/StreetKit.js';
import { addCanopyUplight, mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import { mountFlowerSprays } from '../../urban/BlossomBorder.js';
import { createLightPools } from '../../urban/StreetLight.js';
import { addNeighbourhoodShops } from '../../urban/NeighbourhoodShops.js';

const COPPER = 0xd19453,
  MINT = 0x25716a,
  IRON = 0x273f40,
  GOLD = 0xffc762,
  WHITE = 0xffdfa0;
const sites = [
  [-360.9, 124.9, 1.35],
  [-358.6, 112.2, 1.08],
  [-362.2, 101.1, 1.3],
  [-365.1, 89, 1.21],
  [-354.5, 77.4, 1.32],
  [-341.5, 101.1, 1.29],
  [-345.9, 92.1, 1.03],
  [-333.9, 122.6, 1.26],
  [-379.6, 136.9, 1.28],
  [-365.5, 134.6, 1.22],
];

function shopWall(parent, lib, geometryData) {
  // 红星西侧住宅面向步行道的一段实墙。以原轮廓短边为锚，不覆盖楼栋南北两面的窗和阳台。
  const block = geometryData.buildings.find((b) => b.ring?.[0]?.[0] === -404.8 && b.ring[0][1] === 162.8);
  if (!block) return;
  const [[x, z], [tx, tz]] = block.ring,
    yaw = Math.atan2(z - tz, tx - x);
  const p = streetFrame((x + tx) / 2, 2.5, (z + tz) / 2, yaw);
  const row = ['record', 'tea', 'photo'].map((style, i) => {
    const [x, y, z] = p((i - 1) * 6.24, 0);
    return { x, y, z, yaw, width: 6.22, style };
  });
  addNeighbourhoodShops(parent, lib, row, 'WuxingRecordRow');
  const trim = streetParts(),
    pastel = streetParts();
  p.box(trim(IRON), 0, 4.566, 0.23, 19.276, 0.448, 0.612);
  p.box(pastel(GOLD), 0, 4.552, 0.56, 19.267, 0.052, 0.084);
  // 唱片与胶片组成的横向插画，避让上层窗线。
  const print = signs(1536, 244);
  const atlas = streetAtlas(1536, 244, (g) => {
    const band = (c, x, y, w, h) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    const disc = (c, x, y, r) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.fill();
    };
    band('#153c4a', 0, 0, 1536, 244);
    for (let i = 0; i < 3; i++) {
      const c = ['#faf0c4', '#feb448', '#f2623c'][i];
      for (const x of [0, 1086]) band(c, x, 89 + i * 26, 450, 19);
    }
    for (const x of [232, 1304]) {
      disc('#f8db9a', x, 122, 110);
      disc('#173047', x, 122, 103);
      for (let i = 0; i < 7; i++) {
        g.beginPath();
        g.arc(x, 122, 46 + i * 8, 0.95, 3.95);
        g.strokeStyle = '#407875';
        g.lineWidth = 3;
        g.stroke();
      }
      disc('#f36942', x, 122, 38);
      disc('#fff1bd', x, 122, 11);
    }
    g.textAlign = 'center';
    g.fillStyle = '#ffefbd';
    g.font = '900 111px "Songti SC",serif';
    g.fillText('相 约 五 星 街', 768, 136, 610);
    g.font = 'bold 36px sans-serif';
    g.fillStyle = '#ffb85e';
    g.fillText('W U X I N G   ·   L I U Z H O U', 768, 205);
  });
  p.box(trim(MINT), 0, 6.179, 0.094, 16.14, 2.61, 0.232);
  print.face(p.face(0, 6.179, 0.224, 16.02, 2.54));
  print.finish(parent, 'WuxingVinylFrieze', lib, atlas, { cycle: 'late', fill: 0.94, day: 0.37 });
  trim.finish(parent, 'WuxingVinylFrame', lib, { fill: 0.34 });
  pastel.finish(parent, 'WuxingVinylLight', lib, { cycle: 'late', fill: 1.72 });
}

export function addWuxingSquare(parent, lib, geometryData) {
  shopWall(parent, lib, geometryData);
  const grove = sites.map(([x, z, sx], i) => ({
    x,
    z,
    y: 2.754,
    sx,
    sy: 1.01 + 0.038 * (i % 5),
    sz: sx,
    rotY: i * 1.82,
    species: i % 3 === 1 ? 'banyan' : 'bauhinia',
  }));
  addCanopyUplight(
    mountRealisticTreeGroves(parent, grove, {
      prefix: 'WuxingPetals',
      materialLib: lib,
      trunkObstacle: true,
      trunkExtraObstacle: false,
    }),
    lib
  );
  const curbs = streetParts(),
    slats = streetParts(),
    bulbs = streetParts(),
    sprays = [],
    lights = createLightPools(lib);
  for (const [i, { x, z }] of grove.entries()) {
    const r = 1.21;
    curbs(0xdcb892).pushCylinder(x, 2.405, z, r, r, 0.463, 12);
    curbs(0xffebbb).pushCylinder(x, 2.838, z, r + 0.034, r + 0.034, 0.091, 12);
    slats(0x704833).pushCylinder(x, 2.924, z, r - 0.068, r - 0.068, 0.024, 12);
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6,
        c = Math.cos(a),
        s = Math.sin(a);
      const frame = streetFrame(x, 2.5, z, a);
      if (j < 6) {
        frame.box(curbs(IRON), 0, 0.218, 1.42, 0.083, 0.435, 0.325);
        for (let k = 0; k < 4; k++)
          frame.box(slats(k % 2 ? 0xbd7545 : 0xa55c37), 0, 0.444, 1.252 + 0.116 * k, 0.64 + 0.056 * k, 0.07, 0.112);
        frame.box(bulbs(GOLD), 0, 0.384, 1.645, 0.87, 0.018, 0.025);
      }
      const rr = 0.72 * r;
      sprays.push({ x: x + s * rr, y: 2.922, z: z + c * rr, yaw: a + 2 * i, scale: 0.691 + 0.049 * (j % 3), h: 0.896 });
      if (j % 3 === 0) {
        bulbs(WHITE).pushCylinder(x + s * r * 0.44, 2.948, z + c * r * 0.44, 0.082, 0.065, 0.065, 7);
        lights.halo([x + s * r * 0.44, 3.046, z + c * r * 0.44], 0.62, 0xffb555, 0.21);
      }
    }
    lights.pool([x, 2.546, z], 4.264, 4.264, 0xffb866, 0.172);
    // 螺旋灯珠沿干固定，不把电线横牵过街口。
    let prev;
    for (let j = 0; j < 32; j++) {
      const a = j * 0.76 + i,
        h = 3.554 + j * 0.062;
      const t = (h - 2.754) / grove[i].sy;
      const radius = (0.268 - 0.034 * (t - 0.63)) * grove[i].sx;
      const rx = 0.04 + 0.045 * (t - 1.82),
        rz = -0.02 + 0.03 * (t - 1.82);
      const xx = x + grove[i].sx * (rx * Math.cos(grove[i].rotY) + rz * Math.sin(grove[i].rotY)) + radius * Math.sin(a);
      const zz = z + grove[i].sx * (rz * Math.cos(grove[i].rotY) - rx * Math.sin(grove[i].rotY)) + radius * Math.cos(a);
      const tip = [xx, h, zz];
      if (prev) bulbs(0x634329).pushTube(prev, tip, 0.009, 3);
      prev = tip;
      bulbs(j % 3 === 0 ? 0xff8951 : WHITE).pushCylinder(xx, h, zz, 0.032, 0.032, 0.054, 4);
      if (j % 3 === 1) lights.halo([xx, h, zz], 0.363, 0xffbc78, 0.17);
    }
  }
  {
    const x = -397.1;
    lights.pool([x, 2.713, 151.9], 7.45, 7.45, 0xffbb70, 0.236);
    for (let j = 0; j < 24; j++) {
      const a = (j * Math.PI) / 12;
      const pt = [x + 3.283 * Math.sin(a), 2.882, 151.9 + 3.283 * Math.cos(a)];
      bulbs(WHITE).pushCylinder(...pt, 0.054, 0.054, 0.024, 8);
      if (j % 2 === 0) lights.halo(pt, 0.522, 0xffab5c, 0.19);
    }
  }
  curbs.finish(parent, 'WuxingPetalSeats', lib, { fill: 0.25 }, { obstacle: true, thin: true, shadow: true });
  slats.finish(parent, 'WuxingPetalWood', lib, { fill: 0.28 }, { obstacle: true, thin: true });
  bulbs.finish(parent, 'WuxingTwinkle', lib, { day: 0.05, fill: 2.62, cycle: 'late' });
  mountFlowerSprays(parent, lib, sprays, 'WuxingStarFlowers', 0.245);
  lights.finish(parent, 'WuxingPetalPool');
}
