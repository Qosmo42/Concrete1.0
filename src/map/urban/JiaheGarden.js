import { plantStreetGarden, shadedGrove } from './StreetGarden.js';
import { paving } from './StreetPaving.js';
import { parkScooters } from './ScooterStand.js';
import { createLightPools } from './StreetLight.js';
import { streetFrame, streetParts } from './StreetKit.js';

// 沿驾鹤路北侧连排的大榕树，分东西近景批次。园路和出入口由公园建造器统一避让。
function riverBank(ctx) {
  const grove = ctx.mapCtx.jiahePark?.canopy;
  if (!grove?.length) return;
  for (let i = 0; i < 2; i++) {
    const x = i ? -12 : -404,
      name = i ? 'JiaheEast' : 'JiaheWest';
    const wide = ctx.zone(name + 'Crowns', x, 840, 1210, 832);
    const near = ctx.zone(name + 'FlowerBed', x, 840, 392, 275);
    const trees = grove.filter((t) => t.x > -217 === Boolean(i));
    for (const t of trees) {
      t.sy *= 0.92 + 0.167 * Math.sin(t.x * 0.716) ** 2;
      if (t.z < 830 && t.species !== 'bauhinia') {
        t.sx *= 1.136;
        t.sz *= 1.112;
      }
    }
    shadedGrove(ctx, wide, near, name, trees);
  }
}

const ROAD_TREES = [
  [-443.6, 994],
  [-442.53, 1006.64],
  [-441.35, 1020.63],
  [-440.39, 1031.93],
  [-439.33, 1044.57],
  [-438.26, 1057.21],
  [-437.19, 1069.86],
  [-436.12, 1082.5],
  [-434.94, 1096.49],
  [-432.91, 1120.43],
  [-431.85, 1133.07],
  [-430.78, 1145.71],
  [-429.71, 1158.36],
  [-428.64, 1171],
  [-429.76, 992.65],
  [-428.59, 1006.79],
  [-427.64, 1018.23],
  [-426.35, 1033.7],
  [-425.4, 1045.14],
  [-424.57, 1055.22],
  [-423.51, 1068],
  [-422.22, 1083.5],
  [-419.76, 1113.08],
  [-419.04, 1121.86],
  [-415.85, 1160.21],
  [-414.79, 1173],
  [-383.2, 1094],
  [-382.28, 1105],
  [-381.36, 1116],
  [-380.44, 1127],
  [-379.52, 1138],
  [-378.6, 1149],
  [-397.33, 1024],
  [-396.67, 1036],
  [-517, 1117.5],
  [-517, 1129],
  [-517, 1140.5],
  [-517, 1152],
  [-517, 1163.5],
  [-517, 1175],
  [-513, 911.82],
  [-500.94, 912.2],
  [-487.53, 912.63],
  [-476.82, 912.96],
  [-464.76, 913.34],
  [-452.71, 913.73],
  [-443.37, 914.02],
  [-428.59, 914.49],
  [-442.6, 926.48],
  [-442.6, 956.7],
  [-429, 926.8],
  [-429, 937.6],
  [-429, 948.4],
  [-429, 959.2],
  [-429, 970],
];

export function addJiaheGarden(ctx) {
  riverBank(ctx);
  const { lib, surface } = ctx;
  const wide = ctx.zone('GuangmingGarden', -431, 1055, 824, 631);
  const near = ctx.zone('DongfengGarden', -433, 1058, 327, 253);
  const lights = createLightPools(lib);
  const trees = ROAD_TREES.map(([x, z], i) => {
    const pink = (i * 13 + 3) % 7 < 2,
      y = surface(x, z);
    if (i % 3 === 0) lights.pool([x, y + 0.074, z], 5.13, 4.76, 0xffb570, 0.263);
    return {
      x,
      y,
      z,
      scale: (pink ? 1.414 : 1.683) + Math.sin(i * 4.95) * 0.167,
      stone: i % 2 ? 0xbb9984 : 0x9f9389,
      rim: z < 973 ? 0.824 : 0.936,
      bench: i % 8 === 3,
      species: pink ? 'bauhinia' : i % 3 === 0 ? 'banyan' : 'camphor',
    };
  });
  plantStreetGarden(ctx, wide, near, 'GuangmingTrees', trees, { shadeTarget: near });
  marketWalk(ctx, near, lights);
  lights.finish(near, 'GuangmingSprings');

  crossing(ctx, near, 1065.53);
  crossing(ctx, near, 1166.23);
  const bikes = [];
  for (const [x, z, n, yaw] of [
    [-434.34, 1159.3, 6, 1.642],
    [-388.87, 1113.26, 4, -1.497],
    [-452.86, 1175, 4, 0.074],
  ]) {
    const p = streetFrame(x, 0, z, yaw);
    for (let i = 0; i < n; i++) {
      if (i === 2) continue;
      const [a, , b] = p((i - (n - 1) * 0.5) * 1.311, 0, 0);
      bikes.push({
        x: a,
        y: surface(a, b),
        z: b,
        yaw: yaw + 0.125 * Math.sin(i + x),
        color: [0x39425a, 0xdf7a4f, 0x5aa1a3, 0x4c6760, 0x96b6bb, 0xd6bb88][i],
      });
    }
  }
  parkScooters(near, lib, bikes, 'Dongfeng');
}

function crossing({ surface, lib, collision }, parent, z) {
  const yaw = Math.atan2(17.4, 207.3);
  const center = -436.5 + (z - 982.7) * Math.tan(yaw);
  const p = streetFrame(center, 0, z, yaw),
    marks = streetParts();
  const xy = (u, d) => {
    const [x, , v] = p(u, 0, d);
    return [x, surface(x, v) + 0.039, v];
  };
  function stripe(u, d, w, h, color) {
    const l = u - w * 0.5,
      r = l + w,
      a = d - h * 0.5,
      b = a + h;
    marks(color).pushQuad(xy(l, a), xy(l, b), xy(r, b), xy(r, a), [0, 1, 0]);
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) stripe(s * (0.517 + 0.91 * j), 0, 0.505, 3.427, 0xf8f1df);
    stripe(-s * 1.54, s * 3.25, 2.657, 0.199, 0xf3eee4);
    // 路缘上的提示砖在临街 1.2m 人行道内，不伸入车道或和树池相交。
    for (let j = -3; j <= 3; j++) stripe(s * 3.58, j * 0.461, 0.387, 0.414, 0xd1a260);
  }
  // 窄路口背街侧的人行道高于沿街场地，补一段同坡度缓台。
  const bevel = streetParts();
  for (const s of [-1, 1]) {
    const edge = (v, outside) => {
      const [x, y, d] = xy(s * (outside ? 5.74 : 4.04), v);
      return [x, y - (outside ? 0.018 : 0.019), d];
    };
    for (let j = -4; j < 4; j++) {
      const a = j * 0.493,
        b = (j + 1) * 0.493;
      bevel(0xbeb7a8).pushQuad(edge(a, 0), edge(a, 1), edge(b, 1), edge(b, 0), [0, 1, 0]);
    }
  }
  const ramp = bevel.finish(parent, 'GuangmingKerb' + Math.round(z), lib, { day: 0.17, fill: 0.178 });
  ramp.userData.walkable = true;
  collision.registerWalkableLayer(ramp, 'road', { forceInclude: true });
  // collision-allow-passthrough: 贴路的标线，沿用现有路缘与沥青碰撞。
  marks.finish(parent, 'GuangmingCrossing' + Math.round(z), lib, { day: 0.13, fill: 0.224 });
}

const TILES = /* glsl */ `
  float edge=min(9.28-abs(pos.x),min(pos.y+21.,21.-pos.y));
  vec2 offset=vec2(pos.x,mod(pos.y+7.,14.)-7.);
  float ring=abs(offset.x)+abs(offset.y);
  float coin=max(band(length(offset),2.322,.164),band(ring,1.476,.138));
  stone=mix(vec3(.41,.275,.216),vec3(.534,.433,.363),smoothstep(.9,1.09,edge));
  stone=mix(stone,vec3(.814,.534,.227),max(band(edge,.723,.06),coin));
  stone=mix(stone,vec3(.261,.231,.221),max(band(edge,1.366,.24),band(ring,4.32,.3)));
`;

function marketWalk(ctx, near, lights) {
  const { surface, lib } = ctx;
  const p = streetFrame(-475.22, 0, 1150.5, 0.072);
  paving(ctx, near, 'DongfengMosaic', [-9.28, -21, 9.28, 21], TILES, {
    step: 1.263,
    bias: 0.048,
    transform: (u, v) => {
      const [x, , z] = p(u, 0, v);
      return [x, z];
    },
  });
  const wire = streetParts(),
    bulbs = streetParts();
  // 横跨两排店的布旗与串灯，低点距路面大于 6m。门梁、骑楼外墙承重，不在街心布置立柱。
  for (let j = 0; j < 4; j++) {
    const z = 8.51 - 8.3 * j;
    const point = (u, drop = 0) => p(u, 8.04 + 0.0222 * u * u - drop, z);
    let last = point(-11.89);
    for (let i = 0; i < 18; i++) {
      const end = point(-11.89 + (23.78 * (i + 1)) / 18);
      wire(0x534742).pushTube(last, end, 0.03, 5);
      last = end;
      if (i === 0 || i === 17) continue;
      const x = -11.89 + (23.78 * (i + 0.5)) / 18;
      if (i % 2 === 0) {
        const cloth = wire([0xb6533a, 0xe1b65a, 0x447b77, 0x3794ac][(i / 2 + j) % 4]);
        const a = point(x - 0.43),
          b = point(x + 0.43),
          c = point(x + 0.026, 0.91);
        cloth.pushTri(a, b, c, [0, 0, 1]);
        cloth.pushTri(a, c, b, [0, 0, -1]);
      } else {
        const lamp = point(x, 0.264);
        wire(0x5e5343).pushTube(point(x), lamp, 0.041, 5);
        bulbs(0xffe0a7).pushCylinder(...lamp, 0.122, 0.097, 0.157, 8);
        lights.halo(lamp, 1.36, 0xffc483, 0.469);
      }
    }
    for (const u of [-5.6, 0, 5.6]) {
      const [x, , v] = p(u, 0, z);
      lights.pool([x, surface(x, v) + 0.113, v], 8.546, 9.153, 0xffaf63, 0.401, 0.072);
    }
  }
  // collision-allow-passthrough: 6 米高的灯饰，下面是开敞骑楼。
  wire.finish(near, 'DongfengPennants', lib, { day: 0.157, fill: 0.492 });
  bulbs.finish(near, 'DongfengStarlight', lib, { day: 0.085, fill: 2.139, cycle: 'late' });
}
