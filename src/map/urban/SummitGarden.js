import { streetFrame, streetParts, signs, streetAtlas } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { plantStreetGarden, shadePatches } from './StreetGarden.js';
import { mountFlowerSprays } from './BlossomBorder.js';
import { streetCameraBox } from './StreetCamera.js';

// 台面早于马鞍山自定义踩踏面提供者创建。直接共用观景坪与茶寮的标高，
// 避免误采下方山坡。脚手和步道仍然由山体模块负责。
import {
  TIER1_DECK_Y as DECK,
  TEA_BAR_Y as TEA,
  TERRACE_STAIRS,
  LAWN_PROFILE,
  summitLawnHeight,
} from '../landmarks/maanshan-yufeng/SummitTerraces.js';
const cupInk = [0xffefce, 0xc4f1df, 0xeda594, 0x6dafa9];

function flowerBox(state, p, length, width, bottom, height) {
  const { solid, trim, sprays, lights, lib } = state;
  p.box(solid(0x704a38), 0, bottom + height * 0.5, 0, length, height, width);
  for (let i = 0; i < 3; i++) {
    p.box(
      trim(i === 1 ? 0x9f6a4b : 0xb47e56),
      0,
      bottom + (height * (i + 0.5)) / 3,
      0,
      length + 0.026,
      height / 3 - 0.023,
      width + 0.031
    );
  }
  p.box(trim(0xd1a374), 0, bottom + height, 0, length + 0.075, 0.066, width + 0.065);
  p.box(trim(0x48332c), 0, bottom + height + 0.036, 0, length - 0.104, 0.044, width - 0.11);
  for (const s of [-1, 1]) {
    p.box(trim(0x543b2f), s * (length * 0.5 - 0.136), bottom + height * 0.52, 0, 0.074, height, width + 0.056);
  }
  const n = Math.ceil(length / 0.534);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = p(length * ((i + 0.5) / n - 0.5), bottom + height + 0.034, ((i % 2) - 0.5) * width * 0.36);
    sprays.push({ x, y, z, scale: width * 1.17, h: 0.74 + 0.212 * (i % 3), yaw: p.yaw + i * 2.147 });
  }
  if (bottom <= 0) lights.pool(p(0, 0.043, 0.35), length * 0.94, 1.55, 0xff9a55, 0.19, p.yaw);
  if (height > 0.62) streetCameraBox(lib, ...p(0, bottom), p.yaw, length, height, width);
}

function doubleHeart(state) {
  const p = streetFrame(-273.5, DECK, 1424.5, 0.22);
  for (const s of [-1, 1]) {
    flowerBox(state, streetFrame(...p(s * 2.405, 0, 0.071), p.yaw + s * 0.27), 1.723, 0.647, -0.08, 0.507);
    for (let j = 0; j < 4; j++) {
      const u = s * (1.628 + j * 0.419),
        h = 0.714 + (j % 2) * 0.111;
      state.trim(0x665044).pushCylinder(...p(u, 0.43, 0.046), 0.018, 0.016, h - 0.43, 6);
      state.gold(0xffce84).pushCylinder(...p(u, h, 0.046), 0.058, 0.046, 0.12, 7);
      state.lights.halo(p(u, h + 0.08, 0.046), 0.555, 0xffc475, 0.398);
    }
    state.lights.pool(p(s * 0.97, 0.065, 0.356), 2.98, 1.846, 0xff8592, 0.384, p.yaw);
    state.lights.halo(p(s * 1.91, 2.63), 0.936, 0xff7686, 0.18);
  }
  const brass = state.gold(0xffdfa0);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24;
    if (i % 6 === 0) continue;
    const r = i % 2 ? 0.91 : 1.018;
    brass.pushCylinder(...p(Math.sin(a) * r, 0.028, Math.cos(a) * r), 0.03, 0.035, 0.012, 5);
  }
}

// 以柜台局部深度为准。杯子、细嘴铜壶与朝外的柜面不另设碰撞。
function teaRoom(state) {
  const { near, lib, trim, gold, lights } = state;
  const p = streetFrame(-258, TEA, 1432, 0.16);
  for (let i = 0; i < 14; i++) {
    const u = (i - 6.5) * 0.408;
    const k = i % 4;
    const h = 0.278 + k * 0.019;
    const color = trim(cupInk[k]);
    color.pushCylinder(...p(u, 1.486, 3.558), 0.139, 0.123, h, 8);
    trim(0xa76939).pushCylinder(...p(u, 1.486 + h, 3.558), 0.13, 0.104, 0.059, 8);
    p.box(trim(0xa14c3c), u, 1.49 + h * 0.62, 3.425, 0.075, h * 0.53, 0.04);
    if (i % 2) continue;
    trim(0x527978).pushCylinder(...p(u, 2.136, 3.56), 0.147, 0.117, 0.29, 9);
    trim(0xffca7e).pushCylinder(...p(u, 2.423, 3.56), 0.12, 0.127, 0.03, 9);
  }
  for (let i = 0; i < 4; i++) {
    const u = 0.369 + i * 0.308,
      h = i % 2 ? 0.272 : 0.19;
    const q = trim(cupInk[3 - i]);
    q.pushCylinder(...p(u, 1.006, -1.56), 0.078, 0.095, h, 10);
    trim(0xdc8629).pushCylinder(...p(u, 1.007 + h, -1.56), 0.087, 0.087, 0.012, 9);
    trim(0xffdd93).pushTube(p(u, 1.009 + h, -1.58), p(u + 0.061, 1.18 + h, -1.58), 0.012, 5);
  }
  for (let i = 0; i < 21; i++)
    p.box(trim(i % 2 ? 0x945439 : 0xb6744c), (i - 10) * 0.16, 0.474, -1.792, 0.134, 0.896, 0.045);
  p.box(gold(0xffd590), 0, 0.897, -1.82, 3.48, 0.057, 0.037);
  p.box(trim(0x283635), 0, 0.488, -1.858, 2.49, 0.57, 0.083);
  const logo = signs(576, 124);
  const face = streetFrame(...p(0, 0.49, -1.913), p.yaw + Math.PI);
  logo.face(face.face(0, 0, 0, 2.45, 0.53));
  logo.finish(
    near,
    'CloudTeaBrand',
    lib,
    streetAtlas(576, 124, (g) => {
      g.fillStyle = '#314739';
      g.fillRect(0, 0, 576, 124);
      g.strokeStyle = '#cbaa74';
      g.lineWidth = 3;
      g.strokeRect(6, 6, 564, 112);
      g.fillStyle = '#ffe5b3';
      g.font = 'bold 58px "STKaiti","Songti SC",serif';
      g.textAlign = 'center';
      g.fillText('云 顶 茶 寮', 288, 65);
      g.font = 'bold 28px sans-serif';
      g.fillText('柳州油茶     ·     紫荆柠檬茶', 288, 102);
    }),
    { fill: 1.06, day: 0.28 }
  );
  for (const d of [-1.31, 0.5, 3.3]) {
    lights.pool(p(0, 0.046, d), 5.2, 3.2, 0xffbf81, 0.305, 0.16);
    p.box(gold(0xffe2ab), 0, 3.53, d, 7.23, 0.044, 0.069);
  }
  // 玻璃护栏外的挂箱低于扶手，不占观景席。桌上加一盘柠檬和黄糖。
  for (const u of [-3.6, 0, 3.6]) {
    // 伞杆与桌沿缩短肩后镜头，不改变圆桌座位和固定合影构图。
    streetCameraBox(lib, ...p(u, 0.69, -4.45), 0.16, 1.18, 1.82, 1.18);
    streetCameraBox(lib, ...p(u, 2.33, -4.45), 0.16, 2.36, 0.33, 2.36);
    flowerBox(state, streetFrame(...p(u, 0.437, -6.215), 0.16), 2.722, 0.444, 0, 0.264);
    const tray = trim(0xcf8e56);
    tray.pushCylinder(...p(u - 0.152, 0.766, -4.612), 0.143, 0.178, 0.035, 10);
    for (const offset of [-0.085, 0, 0.084]) {
      trim(offset ? 0xffc84f : 0xaec954).pushCylinder(
        ...p(u - 0.152 + offset, 0.8, -4.62 + offset * 0.347),
        0.047,
        0.035,
        0.073,
        8
      );
    }
    lights.pool(p(u, 0.018, -4.21), 2.346, 2.388, 0xffb363, 0.49, p.yaw);
    lights.halo(p(u, 2.17, -4.45), 0.85, 0xffdf9f, 0.304);
  }
  // 石裙墙和窗棂的背巷侧。沿用已有展柜与墙体的物理边界。
  for (let u = -3; u <= 3; u += 1.5) {
    p.box(trim(0x653426), u, 2.06, 4.121, 0.147, 2.03, 0.064);
  }
  for (const v of [1.24, 2.89]) p.box(trim(0x713926), 0, v, 4.118, 7.12, 0.115, 0.063);
}

export function addSummitGarden(ctx) {
  const { lib, zone } = ctx;
  const wide = zone('SummitGarden', -272, 1438, 604, 406);
  const near = zone('SummitDetail', -272, 1438, 211, 153);
  const state = {
    wide,
    near,
    lib,
    solid: streetParts(),
    trim: streetParts(),
    gold: streetParts(),
    lights: createLightPools(lib),
    sprays: [],
  };
  hillsideGarden(ctx, state);
  doubleHeart(state);
  teaRoom(state);

  const courtTrees = [
    [-297.46, 1438.7, 1.29],
    [-291.87, 1438.54, 1.41],
    [-287.24, 1438.73, 1.03],
    [-279.53, 1438.846, 1.19],
    // 东侧石梯的西边缘在 x = -263.50。树池最外一圈、花箱和投光都留在梯口外。
    [-270.565, 1439.063, 1.32],
    [-265.188, 1438.88, 1.117],
  ];
  plantStreetGarden(
    ctx,
    wide,
    near,
    'ConcertTrees',
    courtTrees.map(([x, z, scale], i) => ({
      x,
      y: DECK,
      z,
      rim: i % 2 ? 1.034 : 1.33,
      scale,
      stone: 0xaa8c6c,
      species: i === 2 || i === 4 ? 'bauhinia' : i === 0 ? 'camphor' : 'banyan',
      bias: 0.061,
    }))
  );
  for (const [x, z] of courtTrees) state.lights.pool([x, DECK + 0.068, z], 4.7, 4.1, 0xffa55b, 0.34);

  for (const [x, z, span] of [
    [-294.706, 1439.12, 2.59],
    [-289.436, 1439.12, 1.99],
    [-267.76, 1439.021, 2.437],
  ]) {
    flowerBox(state, streetFrame(x, DECK, z), span, 0.779, -0.096, 0.647);
  }

  // 四张观灯椅的柔和地面灯，保持原有坐点与望远镜的交互距离。
  const shade = [];
  for (const [x, z, a] of [
    [-282.4, 1431.4, 0.25],
    [-278, 1429.9, 0.22],
    [-268.6, 1428.8, 0.16],
    [-265.2, 1426.2, 0.1],
  ]) {
    const p = streetFrame(x, DECK, z, a);
    p.box(state.gold(0xffb762), 0, 0.29, -0.215, 1.78, 0.037, 0.052);
    state.lights.pool(p(0, 0.054, -0.42), 2.156, 1.42, 0xffaa6f, 0.308, a);
    shade.push({ x, y: DECK + 0.044, z, r: 1.693, depth: 0.786, yaw: a, alpha: 0.5 });
  }
  shadePatches(near, lib, shade, 'SeatsOfMaanshan');
  state.solid.finish(
    wide,
    'SummitPlanters',
    lib,
    { day: 0.093, fill: 0.281 },
    { obstacle: true, thin: true, shadow: true }
  );
  state.trim.finish(near, 'SummitPorcelain', lib, { day: 0.207, fill: 0.509 });
  state.gold.finish(wide, 'SummitFloorLamps', lib, { day: 0.126, fill: 1.91 });
  state.lights.finish(near, 'SummitPools');
  mountFlowerSprays(wide, lib, state.sprays, 'SummitBloom', 0.405);
}
function hillsideGarden(ctx, state) {
  const { wide, near, lib, trim, gold } = state;
  const lawn = streetParts();
  function ribbon(left, right, lo, hi, level = summitLawnHeight) {
    const pt = (x, z) => [x, level(z), z];
    const turf = lawn(0x75a958),
      edge = lawn(0x695e48);
    const rows = [lo, ...LAWN_PROFILE.map((t) => t[0]).filter((z) => z > lo && z < hi), hi];
    for (let i = 1; i < rows.length; i++) {
      const z0 = rows[i - 1],
        z1 = rows[i];
      turf.pushQuad(pt(left, z0), pt(left, z1), pt(right, z1), pt(right, z0), [0, 1, 0]);
      for (const x of [left, right]) {
        edge.pushQuad([x, 173, z0], [x, 173, z1], pt(x, z1), pt(x, z0), [x === right ? 1 : -1, 0, 0]);
      }
    }
    for (const z of [lo, hi]) {
      edge.pushQuad([left, 173, z], [right, 173, z], pt(right, z), pt(left, z), [0, 0, z === hi ? 1 : -1]);
    }
  }
  // 草皮的垂直剖面与山体碰撞共用。下方挡土墙埋进岩层，东缘留出登山道。
  ribbon(-326.2, -259.42, 1433.96, 1462.6);
  ribbon(-259.42, -233.9, 1445.5, 1462.6);
  ribbon(-259.42, -233.9, 1436.71, 1445.5, () => 178.515);
  lawn.finish(wide, 'SaddleLawn', lib, { day: 0.03, fill: 0.05 }, { shadow: true });

  const sites = [];
  const grove = [
    [-299.4, 1443, 1.1],
    [-292, 1447.8, 1.86],
    [-297, 1451.8, 1.5],
    [-297.8, 1458.97, 1.2],
    [-302.7, 1456.12, 1.64],
    [-309.08, 1459.5, 1.54],
    [-313.74, 1454.64, 1.16],
    [-315.38, 1444.75, 1.81],
    [-316.2, 1458.38, 1.53],
    [-321.9, 1455.48, 1.73],
    [-321.08, 1442.18, 1.66],
    [-319.43, 1450, 1.28],
    [-309.12, 1440.41, 1.27],
    [-305.87, 1448.26, 2.04],
    [-303.37, 1442.68, 1.27],
    [-259.52, 1450.34, 1.21],
    [-253.38, 1447.75, 1.42],
    [-247.03, 1451.75, 1.71],
    [-245.52, 1458.34, 1.91],
    [-238.66, 1455.1, 1.75],
    [-237.65, 1448.66, 1.51],
    [-241.43, 1460.14, 1.12],
  ];
  for (const [i, [x, z, scale]] of grove.entries()) {
    const y = summitLawnHeight(z);
    const slope = (summitLawnHeight(z + 1.5) - summitLawnHeight(z - 1.5)) / 3;
    sites.push({
      x,
      y,
      z,
      scale,
      crossSlope: slope,
      bias: 0.083,
      shade: 0.4,
      species: i % 3 === 0 ? 'bauhinia' : i % 2 ? 'camphor' : 'banyan',
    });
    for (let j = 0; j < 10; j++) {
      const a = i * 2.351 + j * 2.4,
        r = 0.58 + (j % 3) * 0.235;
      state.sprays.push({
        x: x + r * Math.sin(a),
        y: y + 0.067 + slope * r * Math.cos(a),
        z: z + r * Math.cos(a),
        scale: 0.96 + 0.14 * (j % 4),
        h: 0.931,
        yaw: a,
      });
    }
  }
  plantStreetGarden(ctx, wide, near, 'TheaterWings', sites, { castShadow: true });

  // 内侧灯线跟随梯帮的踏步标高，夜里从木台回到主广场也能看清台阶。
  for (const { a, ux, uz, length, w, y0, y1, stepCount, cheekWidth } of TERRACE_STAIRS) {
    if (!cheekWidth) continue;
    const stride = length / (stepCount - 1),
      heading = Math.atan2(ux, uz);
    for (let j = 0; j < stepCount - 1; j++) {
      const y = y0 + ((j + 1) * (y1 - y0)) / stepCount;
      const frame = streetFrame(a[0] + ux * (j + 0.5) * stride, y, a[1] + uz * (j + 0.5) * stride, heading);
      for (const sign of [-1, 1]) {
        const u = sign * (w * 0.5 - 0.004);
        frame.box(trim(0xa8774d), u, 0.084, 0, 0.032, 0.096, stride * 0.614);
        frame.box(gold(0xffd399), u - sign * 0.02, 0.084, 0, 0.012, 0.063, stride * 0.574);
      }
    }
  }
}
