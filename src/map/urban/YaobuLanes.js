import { lantern, streetFrame, streetParts } from './StreetKit.js';
import { streetCameraBox } from './StreetCamera.js';
import { plantStreetGarden, shadePatches } from './StreetGarden.js';
import { createLightPools } from './StreetLight.js';
import { paving } from './StreetPaving.js';
import { yaobuShadowShow } from './YaobuShadowShow.js';

// 从江边步道拐进来的视线穿过月门中心，对准龙城阁。龙雕前的轴线和两条台阶都留给玩家。
const GATE_X = 1112.65,
  GATE_Z = -370.45;
const YAW = Math.atan2(GATE_X - 1131.1, GATE_Z + 336.7);
const CLOTH = [0xff361f, 0xffaa49, 0xff623e, 0xffdc8d, 0xf53238];

function moonGate(ctx, wide, near, stone, trim, bulbs, light) {
  const y = ctx.surface(GATE_X, GATE_Z);
  const p = streetFrame(GATE_X, y, GATE_Z, YAW);
  const grove = [];
  const arc = (angle, r, depth = 0) => p(r * Math.sin(angle), 2.54 + r * Math.cos(angle), depth);
  const lo = -2.543,
    hi = 2.543;
  for (let i = 0; i < 42; i++) {
    const a = lo + ((hi - lo) * i) / 42,
      b = lo + ((hi - lo) * (i + 1)) / 42;
    stone(0xa53322).pushTube(arc(a, 3.12), arc(b, 3.12), 0.181, 9);
    bulbs(0xffcd73).pushTube(arc(a, 3.12, 0.148), arc(b, 3.12, 0.148), 0.048, 5);
    bulbs(0xffb75b).pushTube(arc(a, 3.12, -0.147), arc(b, 3.12, -0.147), 0.045, 5);
    trim(0x612922).pushTube(arc(a, 3.36), arc(b, 3.36), 0.057, 5);
    if (i % 2 || i < 1 || i > 40) continue;
    trim(0xffc56c).pushTube(arc(a, 3.11), arc(a, 3.38), 0.045, 6);
    if (i % 4 === 2) {
      bulbs(0xffe3ac).pushCylinder(...arc(a, 3.45), 0.09, 0.056, 0.119, 7);
      light.halo(arc(a, 3.412), 0.66, 0xff9849, 0.32);
    }
  }
  for (const s of [-1, 1]) {
    const u = s * 2.12;
    streetCameraBox(ctx.lib, ...p(u, -0.13), p.yaw, 1.18, 1.59, 0.71);
    streetCameraBox(ctx.lib, ...p(s * 3.03, 1.29), p.yaw, 0.41, 1.75, 0.36);
    p.box(stone(0x675556), u, 0.055, 0, 1.38, 0.334, 1.048);
    p.box(stone(0xd7b391), u, 0.259, 0, 1.158, 0.124, 0.88);
    p.box(stone(0x795654), u, 0.396, 0, 0.962, 0.176, 0.72);
    p.box(trim(0xffce8b), u, 0.392, 0.369, 0.71, 0.046, 0.032);
    // 花窗和悬穗退到两侧，不遮挡从门里拍摄的视野。
    for (let i = 0; i < 3; i++) {
      const t = s * (1.079 + 0.132 * i),
        len = 1.08 + i * 0.381;
      const [x, h, z] = arc(t, 3.12, 0.13);
      trim(0x8f4e34).pushTube([x, h, z], [x, h - len, z], 0.019, 6);
      lantern(trim, bulbs, [x, h - len, z], i === 0 ? 0.644 : 0.57, i === 1 ? 0xffc673 : 0xff3d39);
      light.halo([x, h - len - 0.25, z], 0.82, 0xff5836, 0.16);
    }
    const [x, , z] = p(s * 4.74, 0, -1.046);
    grove.push({ x, z, rim: 1.24, bench: false, stone: 0xa08469, species: 'bauhinia', scale: 1.22 });
    light.pool(p(u, 0.045, 0.44), 2.67, 2.26, 0xff7538, 0.54);
  }
  plantStreetGarden(ctx, wide, near, 'MoonBlossom', grove);
}

// 三段错开，给月门和小戏台各留一处完整的观众空间。灯串线从梁心拉到另一侧下垂。
function strungPaper(ctx, stone, trim, bulbs, light) {
  for (const [index, x] of [1091.52, 1095.46, 1103.96, 1106.43, 1122.1, 1127.4, 1132.62, 1137.85, 1143.15].entries()) {
    const h = 5.46 + (index % 3) * 0.156;
    const p = streetFrame(x, ctx.surface(x, -371.6), -371.6);
    const location = (t) => p(0, h - 1.06 * 4 * t * (1 - t), 10.4 * (t - 0.5));
    for (const s of [-1, 1]) {
      const v = s * 5.2;
      p.box(stone(0x746461), 0, 0.114, v, 0.592, 0.486, 0.592);
      p.box(stone(0xf1dbb4), 0, 0.398, v, 0.478, 0.18, 0.478);
      p.box(stone(0x943127), 0, h * 0.5 + 0.13, v, 0.209, h + 0.217, 0.209);
      p.box(trim(0x632d20), 0, h - 0.189, v, 0.306, 0.156, 0.6);
      p.box(trim(0x3f3740), 0, h + 0.185, v, 0.463, 0.157, 0.476);
      for (const y of [0.67, 2.77, h - 0.356, h + 0.035]) p.box(bulbs(0xffbe48), 0, y, v, 0.253, 0.077, 0.253);
      streetCameraBox(ctx.lib, ...p(0, 0, v), 0, 0.21, h, 0.21);
    }
    for (let j = 0; j < 10; j++) {
      const pt = location(j / 10);
      trim(0x682823).pushTube(pt, location((j + 1) / 10), 0.019, 4);
      if (!j) continue;
      const scale = [1, 0.809, 0.942, 1.12][(index + 3 * j) % 4];
      const color = CLOTH[(index * 2 + j) % 5];
      lantern(trim, bulbs, pt, scale, color);
      const [x, y, z] = pt;
      light.halo([x, y - 0.418 * scale, z], 1.083 * scale, color, 0.324);
    }
    light.pool(p(0, 0.048), 3.62, 6.639, 0xff7f4c, 0.314);
  }
}

const STONE = /* glsl */ `
  float edge=min(min(pos.x-1089.,1146.-pos.x),min(pos.y+380.,-364.-pos.y));
  vec2 delta=pos-vec2(1112.65,-370.45);
  float radial=length(delta);
  float lotus=radial+.48*cos(8.*atan(delta.y,delta.x));
  float rim=band(edge,.37,.063)+band(edge,.63,.128);
  float brass=max(band(radial,5.48,.089),band(lotus,4.34,.129));
  stone=mix(vec3(.265,.246,.229),vec3(.39,.35,.32),smoothstep(.64,1.14,edge));
  stone=mix(stone,vec3(.58,.32,.134),clamp(max(rim,brass),0.,1.));
  stone=mix(stone,vec3(.18,.173,.166),max(band(edge,1.14,.23),band(radial,5.87,.227)));
`;

export function addYaobuLanes(ctx) {
  const { lib, zone } = ctx;
  const wide = zone('YaobuFestival', 1118, -371, 432, 302);
  const near = zone('YaobuLamplight', 1118, -371, 204, 149);
  const stone = streetParts(),
    trim = streetParts(),
    bulbs = streetParts();
  const light = createLightPools(lib);
  paving(ctx, near, 'MoonInlay', [1089, -380, 1146, -364], STONE, { step: 2, bias: 0.031 });
  moonGate(ctx, wide, near, stone, trim, bulbs, light);
  strungPaper(ctx, stone, trim, bulbs, light);
  yaobuShadowShow(ctx, near, stone, trim, bulbs, light);
  const trees = [
    [1089.94, -378.67],
    [1130.02, -381.37],
    [1143.1, -361.66],
    [1147.38, -378.71],
    [1151.72, -368.39],
    [1095.49, -362.91],
    [1099.17, -381.83],
    [1120.44, -379.67],
    [1134.95, -362.34],
  ];
  plantStreetGarden(
    ctx,
    wide,
    near,
    'LampAlleyGarden',
    trees.map(([x, z], i) => ({
      x,
      z,
      scale: 1.06 + 0.133 * (i % 3),
      rim: 1.21,
      bench: i % 2 === 0,
      stone: 0xbc9076,
      species: i % 3 === 0 ? 'bauhinia' : i % 3 === 1 ? 'banyan' : 'camphor',
    }))
  );
  stone.finish(wide, 'YaobuFestivalWood', lib, { fill: 0.512 }, { obstacle: true, thin: true, shadow: true });
  trim.finish(near, 'SilkTassels', lib, { day: 0.135, fill: 0.723 });
  bulbs.finish(wide, 'YaobuLanterns', lib, { day: 0.16, fill: 1.68, cycle: 'night' });
  light.finish(near, 'YaobuTorchlight');
  shadePatches(
    near,
    lib,
    [{ x: 1099.83, y: ctx.surface(1099.83, -377.34) + 0.048, z: -377.34, r: 4, depth: 2.164, alpha: 0.53 }],
    'YaobuPlayersShade'
  );
}
