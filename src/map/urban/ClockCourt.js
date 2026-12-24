import { signs, streetAtlas, streetFrame, streetParts } from './StreetKit.js';
import { plantStreetGarden } from './StreetGarden.js';
import { streetCameraBox } from './StreetCamera.js';
import { createLightPools } from './StreetLight.js';
import { curtainWalls } from './CurtainWalls.js';
import { CLOCK_COURT } from './CourtyardPlan.js';
import { paving } from './StreetPaving.js';

// 龙城路从五星街通往大桥。按桥西侧蓝色港湾的钟楼和圆弧红带留出一段骑楼，
// 中庭原有的出入口、两块草坪和座位保留通行。钟的四面都用全城共用的时针。
const { x: X, z: Z } = CLOCK_COURT;
const { radius: R, sweep: SWEEP, dialHeight } = CLOCK_COURT;
const CENTRE = Z + R;
const STONE = 0xe8dac1,
  SHELL = 0xfff2db,
  INK = 0x24333c,
  RED = 0xbe392a,
  GOLD = 0xc68242;
const PAIR = 768;

function dial() {
  return streetAtlas(PAIR, PAIR, (g) => {
    g.fillStyle = '#f5edda';
    g.fillRect(0, 0, PAIR, PAIR);
    g.translate(384, 384);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.strokeStyle = '#ac824f';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, 359, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 60; i++) {
      g.save();
      g.rotate((i * Math.PI) / 30);
      g.fillStyle = i % 5 ? '#845d35' : '#28363b';
      if (i % 15) g.fillRect(i % 5 ? -4 : -14, -332, i % 5 ? 8 : 28, i % 5 ? 22 : 74);
      g.restore();
    }
    g.font = 'bold 91px Georgia, serif';
    g.fillStyle = '#182831';
    for (const [t, x, z] of [
      ['12', 0, -278],
      ['3', 283, 0],
      ['6', 0, 284],
      ['9', -283, 0],
    ])
      g.fillText(t, x, z);
    g.font = '700 34px "Songti SC","PingFang SC",serif';
    g.fillStyle = '#79552e';
    g.fillText('柳 州', 0, 137);
  });
}

// 复用街灯材质里的连续游戏时间。面板贴图只画一次，时分针按 UV 计算，
// 避免重复重画、上传文字贴图或在合批和远景裁剪时分离表针。
function runClock(mesh) {
  if (!mesh) return;
  const mat = mesh.material,
    compile = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key() + '_clockHands';
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        float clockHand(vec2 p,float a,float reach,float width,float aa){
          vec2 arm=vec2(sin(a),cos(a));
          vec2 q=p-arm*clamp(dot(arm,p),-.073,reach);
          return 1.-smoothstep(width-aa,width+aa,length(q));
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 clockP=vMapUv-.5;
        float clockAA=max(.0008,min(.024,fwidth(clockP.x)+fwidth(clockP.y))*.34);
        float minute=clockHand(clockP,uStreetHour*6.283185,.347,.014,clockAA);
        float hour=clockHand(clockP,uStreetHour*.523599,.226,.023,clockAA);
        float hub=1.-smoothstep(.027-clockAA,.028+clockAA,length(clockP));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.008,.016,.024),max(minute,hour));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.101,.034),hub);`
      );
  };
}

function addClock({ base, body, light, lib, wide, floor }) {
  const faces = signs(PAIR, PAIR);
  const p = streetFrame(X, floor, Z);
  p.box(base(0x514a41), 0, 0.233, 0, 3.76, 0.77, 3.76);
  p.box(base(STONE), 0, 8.949, 0, 3.24, 17.398, 3.24);
  streetCameraBox(lib, X, floor, Z, 0, 3.81, 17.9, 3.81);
  for (const [y, w, h, tint] of [
    [0.73, 3.49, 0.19, GOLD],
    [1.41, 3.36, 0.24, SHELL],
    [4.21, 3.68, 0.35, INK],
    [16.655, 3.79, 0.226, GOLD],
    [16.98, 4.84, 0.454, INK],
    [17.38, 5.89, 0.438, SHELL],
    [17.711, 6.525, 0.328, INK],
    [21.072, 6.065, 6.487, STONE],
    [24.43, 6.473, 0.351, INK],
    [24.75, 6.93, 0.336, SHELL],
    [25.059, 6.247, 0.341, INK],
    [25.43, 5.22, 0.412, GOLD],
    [25.84, 4.2, 0.436, INK],
    [26.19, 2.97, 0.375, GOLD],
  ]) {
    p.box(body(tint), 0, y, 0, w, h, w);
  }
  for (let side = 0; side < 4; side++) {
    const q = streetFrame(X, floor, Z, Math.PI * 0.5 * side);
    q.box(body(INK), 0, dialHeight, 3.074, 5.975, 6.094, 0.135);
    faces.face(q.face(0, dialHeight, 3.184, 5.737, 5.737));
    for (let i = -2; i <= 2; i++) {
      const u = i * 0.563;
      q.box(body(i % 2 ? STONE : 0x555450), u, 10.598, 1.636, 0.288, 11.947, 0.111);
      q.box(body(i % 2 ? INK : SHELL), u, 2.79, 1.631, 0.358, 2.33, 0.081);
    }
    for (const u of [-1.47, 1.47]) q.box(light(0xffbd76), u, 10.541, 1.699, 0.135, 12.223, 0.134);
    q.box(light(0xffedb2), 0, 24.203, 3.186, 6.241, 0.097, 0.157);
  }
  body(GOLD).pushCylinder(X, floor + 26.31, Z, 0.168, 0.061, 2.19, 8);
  light(0xffcf8c).pushCylinder(X, floor + 28.43, Z, 0.154, 0.083, 0.22, 8);
  runClock(faces.finish(wide, 'HarbourClockDial', lib, dial(), { tint: 0xffeedb, day: 0.256, fill: 0.829 }));
}

function arcPorch(ctx, parts) {
  const { lib, floor, base, body, light, wide, near } = parts;
  const pane = curtainWalls(lib),
    detail = streetParts(),
    pools = createLightPools(lib);
  const at = (a, r, h) => [X + r * Math.sin(a), floor + h, CENTRE - r * Math.cos(a)];
  const frame = (a, r) => streetFrame(...at(a, r, 0), Math.PI - a);
  // 两排柱子，净宽 5 米，天花板下净高大于 4.5 米。柱脚按草地和地砖分别落地。
  for (let i = 1; i <= 5; i++) {
    for (const r of [20.11, 26.33]) {
      const [x, , z] = at((SWEEP * i) / 5, r, 0);
      const h = ctx.surface(x, z) - floor;
      const p = frame((SWEEP * i) / 5, r);
      p.box(base(INK), 0, h + 0.124, 0, 0.874, 0.466, 0.874);
      p.box(base(STONE), 0, 2.534, 0, 0.558, 4.63, 0.558);
      p.box(body(GOLD), 0, h + 0.394, 0, 0.658, 0.106, 0.658);
      p.box(body(INK), 0, 4.63, 0, 0.944, 0.518, 0.944);
      p.box(light(0xffde91), 0, 4.47, 0, 1, 0.13, 1);
      streetCameraBox(lib, x, floor, z, p.yaw, 0.872, 4.92, 0.872);
    }
  }
  const n = 25;
  for (let i = 0; i < n; i++) {
    const a = (SWEEP * i) / n,
      b = (SWEEP * (i + 1)) / n,
      m = (a + b) * 0.5;
    const normal = [Math.sin(m), 0, -Math.cos(m)];
    const wall = (mat, r, h, k, inward = false) => {
      mat.pushQuad(at(a, r, h), at(b, r, h), at(b, r, k), at(a, r, k), inward ? normal.map((t) => -t) : normal);
    };
    const shelf = (mat, inner, outer, y, up = 1) => {
      mat.pushQuad(at(a, inner, y), at(b, inner, y), at(b, outer, y), at(a, outer, y), [0, up, 0]);
    };
    const slab = (mat, inner, outer, y, height) => {
      wall(mat, outer, y, y + height);
      wall(mat, inner, y, y + height, true);
      shelf(mat, inner, outer, y, -1);
      shelf(mat, inner, outer, y + height);
    };
    slab(body(STONE), 18.63, 27.94, 4.724, 0.498);
    slab(body(INK), 18.86, 27.66, 8.27, 0.389);
    slab(body(SHELL), 18.24, 28.24, 13.5, 0.456);
    wall(body(INK), 27.997, 4.817, 5.16);
    wall(light(0xffd483), 28.021, 4.956, 5.041);
    wall(light(0xffd997), 18.572, 4.987, 5.108, true);
    wall(pane(0x315665), 26.66, 5.19, 8.284);
    wall(pane(0x355559), 19.63, 5.19, 8.284, true);
    wall(body(i % 2 ? 0xab2e25 : RED), 27.31, 8.589, 13.552);
    wall(body(0x255955), 19.105, 8.589, 13.552, true);
    for (const [r, h, c] of [
      [27.37, 8.84, GOLD],
      [27.37, 13.15, GOLD],
      [19.02, 8.84, STONE],
      [19.02, 13.15, STONE],
    ]) {
      wall(body(c), r, h, h + 0.119, r < 20);
    }
    wall(light(0xffdb91), 28.29, 13.626, 13.741);
    for (const r of [19.616, 26.68]) {
      const p = frame(m, r);
      p.box(body(INK), 0, 6.701, 0, 0.096, 3.254, 0.196);
      p.box(detail(0xbc9d76), 0, 7.488, 0, r * 0.05, 0.092, 0.217);
    }
    // 金属屋顶栏杆与檐口的薄分色从台地和空中也可见。
    for (const r of [19.05, 27.31]) {
      const p = frame(m, r);
      p.box(body(0x735742), 0, 14.35, 0, 0.083, 0.86, 0.085);
      p.box(body(INK), 0, 14.788, 0, r * 0.04951, 0.097, 0.107);
    }
    if (i % 2) {
      const p = frame(m, R);
      for (const r of [-1.68, 1.68]) {
        p.box(detail(INK), 0, 4.63, r, 0.644, 0.222, 0.614);
        p.box(light(0xffe5b4), 0, 4.51, r, 0.518, 0.066, 0.479);
      }
      pools.pool(p(0, 0.131, 0), 4.88, 6.34, 0xffbb6a, 0.219, p.yaw);
    }
    if (i % 5 === 4) {
      for (const r of [19.138, 27.25]) {
        if (r > 20 && (i === 9 || i === 14)) continue;
        const p = frame(b, r);
        p.box(body(STONE), 0, 11.045, 0, 0.197, 4.865, 0.287);
        p.box(light(0xffc47a), 0, 11.05, r < 20 ? -0.17 : 0.17, 0.066, 4.65, 0.091);
      }
    }
  }
  // 端面封口，保持底层廊下贯通。
  for (const angle of [0, SWEEP]) {
    const normal = [Math.cos(angle), 0, Math.sin(angle)].map((v) => (angle ? v : -v));
    for (const [y, t, r, u, tint] of [
      [4.724, 5.222, 18.63, 27.94, STONE],
      [5.19, 8.284, 19.63, 26.66, INK],
      [8.27, 8.659, 18.86, 27.66, INK],
      [8.589, 13.552, 19.105, 27.31, RED],
      [13.5, 13.956, 18.24, 28.24, SHELL],
    ]) {
      body(tint).pushQuad(at(angle, r, y), at(angle, u, y), at(angle, u, t), at(angle, r, t), normal);
    }
  }
  pane.install(wide, 'HarbourClockGlass');
  detail.finish(near, 'HarbourClockShade', lib, { day: 0.197, fill: 0.37 });
  pools.finish(near, 'HarbourClockLanterns');
  const sign = signs(1024, 256);
  const tex = streetAtlas(1024, 256, (g) => {
    g.clearRect(0, 0, 1024, 256);
    g.fillStyle = '#fff1d8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '800 183px "Songti SC","PingFang SC",serif';
    for (const [i, word] of Array.from('蓝色港湾').entries()) g.fillText(word, 128 + i * 256, 132);
  });
  for (let i = 0; i < 4; i++) {
    const a = (SWEEP * (17.588 - i * 3.392)) / n;
    const p = frame(a, 27.415);
    sign.face(p.face(0, 11.02, 0, 3.41, 3.47), [256 * i, 0, 256, 256]);
  }
  sign.finish(wide, 'HarbourClockLetters', lib, tex, {
    alphaTest: 0.271,
    day: 0.295,
    fill: 1.24,
    tint: 0xfff2d4,
    cycle: 'late',
  });
  // 曲线砖铺在两列柱之间，指向中庭。径向由外向内，面法线朝上。
  paving(
    ctx,
    near,
    'HarbourArcadeFloor',
    [1, 20.38, R * SWEEP + 0.68, 26.02],
    `
    float trim = max(band(pos.y,20.82,.153),band(pos.y,25.58,.153));
    float line = band(abs(fract((pos.x+1.45)/5.716)-.5),0.,.018);
    stone=mix(vec3(.425,.337,.239),vec3(.114,.185,.171),max(trim,line));
  `,
    {
      transform: (u, v) => [X + Math.sin(u / R) * (46.4 - v), CENTRE - Math.cos(u / R) * (46.4 - v)],
      uvAt: (x, z, u, v) => [u, v],
      step: 0.84,
      bias: 0.047,
    }
  );
}

export function addClockCourt(ctx) {
  const { lib } = ctx;
  const wide = ctx.zone('HarbourClockCourt', -632, 341, 908, 624);
  const near = ctx.zone('HarbourArcade', -632, 341, 264, 164);
  const parts = {
    lib,
    wide,
    near,
    floor: ctx.surface(X, Z),
    body: streetParts(),
    base: streetParts(),
    light: streetParts(),
  };
  addClock(parts);
  arcPorch(ctx, parts);
  parts.base.finish(wide, 'HarbourClockSupports', lib, { fill: 0.23 }, { shadow: true, obstacle: true, thin: true });
  parts.body.finish(wide, 'HarbourClockArcade', lib, { fill: 0.21 }, { shadow: true });
  parts.light.finish(wide, 'HarbourClockLights', lib, { day: 0.24, fill: 1.83, cycle: 'late' });
  const trees = [
    [-625.34, 347.9, 1.55, 1.42],
    [-623.86, 358.57, 1.74],
    [-628.14, 366.56, 1.67],
    [-634.72, 360.25, 1.89],
    [-623.3, 367.6, 1.19],
    [-615.05, 366.57, 2.16, 1.48],
    [-612.87, 355.61, 1.69, 1.27],
    [-608.91, 323.72, 1.72, 1.29],
    [-617.24, 316.83, 1.64, 1.25],
    [-647.92, 370.61, 2.27, 1.62],
    [-637.16, 333.37, 1.75, 1.37],
    [-629.24, 333.96, 1.27],
    [-614.78, 376.68, 1.78, 1.25],
    [-655.4, 368.8, 2.18, 1.51],
    [-670.25, 364.59, 2.01, 1.59],
    [-681.88, 365.92, 1.39, 1.23],
    [-652.82, 314.64, 1.87, 1.44],
    [-676.55, 313.61, 1.67, 1.51],
  ].map(([x, z, scale, rim = 0], i) => ({
    x,
    z,
    scale,
    rim,
    sy: scale * 0.92,
    bench: rim >= 1.42,
    species: i % 5 === 1 ? 'bauhinia' : i % 3 === 2 ? 'camphor' : 'banyan',
  }));
  plantStreetGarden(ctx, wide, near, 'HarbourClockTrees', trees, { castShadow: false });
}
