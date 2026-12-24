import { museumLevels } from '../landmarks/LiuzhouMuseum.js';
import { streetFrame, streetParts } from './StreetKit.js';
import { streetCameraBox } from './StreetCamera.js';
import { curtainWalls } from './CurtainWalls.js';
import { createLightPools } from './StreetLight.js';
import { mountFlowerSprays } from './BlossomBorder.js';
import { plantStreetGarden } from './StreetGarden.js';
import { parkInBays } from './ForecourtCars.js';
import { paving } from './StreetPaving.js';

const STONE = 0xe0d5c7,
  INK = 0x343a42,
  COPPER = 0x9c6542,
  DUSK = 0xffcc79;

function entrance(ctx, levels, frame, paint, windows, lamp, pools) {
  const { landingY, mainFloorY, porticoZ } = levels;
  const p = streetFrame(-385.177, landingY, porticoZ, Math.PI * 0.5);
  p.box(frame(INK), 0, 3.074, 0.107, 13.26, 0.242, 0.242);
  p.box(frame(STONE), 0, 0.037, 0.086, 13.27, 0.074, 0.191);
  p.box(lamp(DUSK), 0, 2.909, 0.198, 13.127, 0.085, 0.064);
  for (let i = -4; i <= 4; i++) {
    p.box(frame(0x5a443b), i * 1.629, 2.177, 0.109, 0.113, 4.375, 0.223);
    if (i === 4) continue;
    const u = (i + 0.5) * 1.629;
    p.box(windows(0x285269), u, 1.493, 0.06, 1.529, 2.87, 0.097);
    p.box(windows(0x1a3c49), u, 3.77, 0.06, 1.529, 1.152, 0.099);
    p.box(paint(0xbbab82), u, 1.49, 0.127, 1.533, 0.084, 0.029);
    if (Math.abs(u) < 3.4) {
      const x = u + (i % 2 === 0 ? 0.602 : -0.602);
      p.box(frame(COPPER), x, 1.276, 0.177, 0.053, 0.946, 0.054);
      for (const y of [0.827, 1.718]) p.box(frame(COPPER), x, y, 0.131, 0.054, 0.059, 0.103);
    }
  }
  streetCameraBox(ctx.lib, -385.087, landingY, porticoZ, 0, 0.289, 4.35, 13.187);
  for (const k of [-1, 1]) {
    p.box(frame(0x937960), 0, 4.29, 4.23 + k * 3.723, 13.077, 0.24, 0.168);
    for (let i = -3; i <= 3; i++) {
      const d = 4.23 + k * 3.723;
      p.box(lamp(0xffdb93), 1.73 * i, 4.129, d, 0.746, 0.114, 0.168);
    }
  }
  for (const u of [-5.5, -1.833, 1.833, 5.5]) {
    pools.halo(p(u, 3.45, 7.659), 1.16, 0xff7a3c, 0.62);
    pools.pool(p(u, 0.052, 5.77), 3.623, 4.269, 0xffb151, 0.362);
  }
  p.box(lamp(0xfbc86b), 0, 4.512, 8.964, 20.86, 0.084, 0.118);
  const height = mainFloorY + 4.164;
  const front = streetFrame(-386, 0, porticoZ, Math.PI / 2);
  for (let i = -7; i <= 7; i++) {
    const u = i * (55 / 14);
    front.box(frame(STONE), u, height + 0.256, 0.035, 0.96, 0.733, 0.349);
    front.box(lamp(DUSK), u, height + 0.73, 0.09, 0.842, 0.247, 0.291);
    front.box(lamp(0xffb86e), u, mainFloorY + 14.68, 0.032, 0.803, 0.146, 0.133);
    pools.halo(front(u, height + 1.047, 0.45), 1.617, 0xffc578, 0.246);
    if (i === 7) continue;
    const col = u + 55 / 28;
    front.box(windows(i % 4 ? 0x244451 : 0x385a6c), col, mainFloorY + 9.396, -1.421, 3.056, 10.43, 0.251);
    front.box(frame(INK), col, mainFloorY + 9.396, -1.237, 0.099, 10.43, 0.131);
    for (const r of [7.665, 11.173]) front.box(frame(0x887a66), col, mainFloorY + r, -1.264, 3.088, 0.126, 0.175);
  }
  front.box(lamp(DUSK), 0, mainFloorY + 17.96, 1.429, 76.9, 0.124, 0.185);
}

function annex(ctx, levels, frame, paint, windows, lamp, pools, foliage) {
  const { northTopY: roof, northFloorY: y } = levels;
  // 北附馆的玻璃弧窗、分层石板和女儿墙沿同一条弧线展开。南端留出通往主馆的内凹门厅。
  const point = (i, offset = 0) => {
    const t = (i - 6) / 6;
    return [-386.57 + 3.36 * (1 - t * t) + offset, -676.481 + 11.474 * t];
  };
  const bow = (off = 0) => [
    [-387.12, -688.13],
    ...Array.from({ length: 13 }, (_, i) => point(i, off)),
    [-387.12, -664.885],
  ];
  windows(0x254652).pushExtrudedPolygon(bow(), y + 0.32, roof - 2.22);
  frame(STONE).pushExtrudedPolygon(bow(0.261), y - 0.698, y + 0.468);
  frame(STONE).pushExtrudedPolygon(bow(0.486), roof - 2.505, roof + 0.136);
  paint(0xe1d2bf).pushExtrudedPolygon(bow(0.528), roof - 0.29, roof + 0.275);
  lamp(DUSK).pushExtrudedPolygon(bow(0.386), roof - 2.616, roof - 2.467);
  for (const s of [3.52, 6.68]) {
    frame(0xb6b5ad).pushExtrudedPolygon(bow(0.138), y + s, y + s + 0.179);
  }
  for (let i = 0; i <= 12; i++) {
    const [x, z] = point(i, 0.063);
    frame(0x676355).pushCylinder(x, y + 0.35, z, 0.075, 0.075, 9.39, 6);
    if (i === 12) continue;
    const [ax, az] = point(i + 0.5, 0.522);
    const a = streetFrame(ax, roof - 1.334, az, Math.PI / 2 - Math.atan((i - 5.5) * 0.0976));
    a.box(paint(0x655744), 0, 0, 0, 0.946, 0.893, 0.109);
    a.box(paint(INK), 0, 0, 0.057, 0.766, 0.709, 0.086);
    a.box(lamp(0xffd185), 0, -0.284, 0.107, 0.591, 0.066, 0.068);
  }
  // 浅色檐下的副入口。
  const p = streetFrame(-386.18, y, -653.1, Math.PI / 2);
  p.box(frame(STONE), 0, 3.764, 1.171, 9.43, 0.364, 3.043);
  p.box(lamp(0xffd889), 0, 3.565, 2.53, 9.287, 0.119, 0.143);
  for (let i = -3; i <= 3; i++) {
    p.box(frame(COPPER), i * 1.436, 1.789, 0.193, 0.111, 3.578, 0.237);
    if (i !== 3) p.box(windows(0x3b7883), i * 1.436 + 0.718, 1.83, 0.121, 1.391, 3.48, 0.166);
  }
  pools.pool([-383.995, ctx.surface(-383.995, -653) + 0.07, -653], 3.642, 5.219, 0xf9c578, 0.476);
  for (const side of [-1, 1]) {
    const q = streetFrame(-404.3, roof, -671, 0);
    q.box(frame(0xb2a894), side * 17.61, 0.851, 0, 0.414, 1.222, 48.445);
    q.box(paint(0xe4dbcb), side * 17.61, 1.523, 0, 0.547, 0.202, 48.445);
    q.box(frame(0x986449), 0, 0.69, side * 23.836, 35.143, 0.732, 0.45);
  }
  // 在红砖平台上补入全景里能见到的浅色机房、百叶和一组屋顶花池。
  const hut = streetFrame(-412, roof, -668.377, 0);
  hut.box(frame(STONE), 0, 2.086, 0, 12, 3.896, 12.3);
  hut.box(frame(0x726865), 0, 4.218, 0, 12.829, 0.393, 12.988);
  for (let i = -2; i <= 2; i++) hut.box(paint(INK), 6.08, 2.32, i * 2.035, 0.175, 1.811, 1.427);
  for (let i = 0; i < 4; i++) {
    const x = -391.4 - i * 6.19;
    frame(0xb38c65).pushBox(x, roof + 0.634, -681.821, 3.207, 0.748, 16.123);
    paint(0x634737).pushBox(x, roof + 1.032, -681.821, 2.811, 0.124, 15.744);
    for (let k = 0; k < 8; k++)
      foliage.push({
        x,
        y: roof + 1.084,
        z: -688.6 + k * 1.947,
        scale: 2.81,
        h: 1.375 + 0.221 * Math.cos(k),
        yaw: i + k,
      });
  }
  for (let i = 0; i < 7; i++) {
    const x = -389.38 - i * 5.32;
    const z = -692.472;
    frame(0x48403e).pushBox(x, roof + 2.72, z, 0.264, 4.94, 0.24);
    paint(0xa88664).pushBox(x, roof + 5.156, z, 5.36, 0.247, 4.384);
    lamp(0xffd276).pushBox(x, roof + 4.921, z + 2.14, 5.3, 0.197, 0.137);
  }
}

function landscape(ctx, wide, near) {
  plantStreetGarden(
    ctx,
    wide,
    near,
    'CourtGate',
    [
      { x: -380.57, z: -565.3, scale: 2.48, shade: 0.51 },
      { x: -369.93, z: -568.14, scale: 2.21, shade: 0.45 },
      { x: -362.01, z: -571.13, scale: 2.19, species: 'camphor' },
      { x: -376.66, z: -575.69, scale: 2.55, shade: 0.58 },
      { x: -365.96, z: -583.01, scale: 2.418, shade: 0.451 },
      { x: -371.86, z: -563.61, scale: 1.76, species: 'bauhinia' },
      { x: -353.67, z: -688.43, scale: 2.22, shade: 0.441 },
      { x: -371.45, z: -692.83, scale: 1.98, species: 'camphor' },
    ],
    { uplight: false, shadeTarget: near }
  );
  const spaces = [];
  const colors = [0x1e3544, 0xe3dfd3, 0x588f9f, null, 0xa53a30, 0x47505e, 0xe6ce99, 0x243b51, null, 0x818b8d];
  for (let i = 0; i < 10; i++) {
    spaces.push([
      -376.58,
      -658.815 - i * 2.76,
      i === 3 || i === 8 ? -Math.PI * 0.5 : Math.PI * 0.5,
      colors[i],
      i === 1 || i === 4 || i === 9,
    ]);
    spaces.push([-358.572, -656.82 - i * 2.76, -Math.PI * 0.5, colors[(i * 3 + 2) % 10], i % 4 === 1]);
  }
  parkInBays(ctx, wide, near, spaces, 'MuseumCourt');
  paving(
    ctx,
    near,
    'CourtTiles',
    [-373.79, -644, -359.434, -586],
    `
    vec2 delta=abs(pos-vec2(-367.2,-607.1));
    float trims=max(band(delta.y,3.746,.346),band(delta.x,5.176,.16));
    stone=mix(vec3(.684,.611,.514),vec3(.297,.322,.327),1.-smoothstep(3.38,3.412,delta.y));
    stone=mix(stone,vec3(.194,.169,.148),trims);
    float ring=band(length(delta),2.714,.089);
    float angle=atan(pos.y+607.101,pos.x+367.2);
    float petals=band(length(delta),1.684+.371*cos(8.*angle),.078);
    stone=mix(stone,vec3(.836,.595,.286),max(ring,petals));
  `,
    { step: 2.64, bias: 0.043, sealEdges: false }
  );
}

export function addMuseumCourt(ctx) {
  const { lib } = ctx,
    levels = museumLevels(ctx.mapCtx);
  const wide = ctx.zone('MuseumCourt', -385, -629, 630, 391);
  const near = ctx.zone('MuseumDetails', -384, -630, 186, 116);
  const frame = streetParts(),
    paint = streetParts(),
    lamp = streetParts(),
    windows = curtainWalls(lib);
  const pools = createLightPools(lib),
    foliage = [];
  entrance(ctx, levels, frame, paint, windows, lamp, pools);
  annex(ctx, levels, frame, paint, windows, lamp, pools, foliage);
  frame.finish(wide, 'MuseumStoneBands', lib, { day: 0.188, fill: 0.463 }, { obstacle: true, shadow: true });
  paint.finish(wide, 'MuseumVerandah', lib, { day: 0.182, fill: 0.486 });
  windows.install(wide, 'MuseumCurvedGlass', { obstacle: true });
  lamp.finish(wide, 'MuseumFacadeLamps', lib, { day: 0.249, fill: 1.67, cycle: 'day' });
  pools.finish(near, 'MuseumShades');
  mountFlowerSprays(wide, lib, foliage, 'MuseumRoofGarden', 0.21);
  landscape(ctx, wide, near);
}
