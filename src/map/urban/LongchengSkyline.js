import { curtainWalls, chamfered } from './CurtainWalls.js';
import { streetParts, streetFrame, streetAtlas, signs } from './StreetKit.js';
import { streetCameraBox } from './StreetCamera.js';
import { addNeighbourhoodShops } from './NeighbourhoodShops.js';

const PEARL = 0xeee3c8,
  INK = 0x243547,
  SEA = 0x12445b,
  WHITE = 0xd6d9d3,
  BRASS = 0xc69046;

// 参照步行街北望的帆形石材收边和东侧转角窗带。建筑贴合已有街道、学校和底商位置。
// 帆楼裙房避开西边校园围栏，门前预留通往公园路路口的步道。
function sail({ lib, surface }, high, near, wall, panes, glow) {
  const x = -596.6,
    z = -131.9,
    y = surface(x, z);
  const p = streetFrame(x, y, z, 0.048);
  const foundation = streetParts();
  p.box(foundation(INK), 0, 3.386, 0, 26.4, 8.68, 28.6);
  foundation.finish(high, 'CrescentTowerLobby', lib, { fill: 0.193 }, { obstacle: true, shadow: true });
  streetCameraBox(lib, x, y - 1, z, 0.048, 26.4, 9.19, 28.6);
  const entries = [];
  for (const i of [-1, 0, 1]) {
    const [ex, , ez] = p(8.32 * i, 0, 14.315);
    entries.push({
      x: ex,
      z: ez,
      y: surface(ex, ez),
      width: 8.293,
      yaw: p.yaw,
      style: ['photo', 'books', 'tea'][i + 1],
    });
    const [a, , b] = p(13.219, 0, i * 8.68);
    entries.push({
      x: a,
      z: b,
      y: surface(a, b),
      width: 8.673,
      yaw: p.yaw + Math.PI / 2,
      style: ['bakery', 'grocery', 'workshop'][i + 1],
    });
  }
  addNeighbourhoodShops(near, lib, entries, 'CrescentCorner');
  for (const u of [-12.94, -4.21, 4.21, 12.94]) {
    p.box(wall(WHITE), u, 5.813, 14.444, 0.442, 3.022, 0.58);
  }
  for (const i of [-1, 1]) {
    p.box(wall(SEA), 0, 5.975, 14.357 * i, 26.31, 2.56, 0.132);
    p.box(wall(SEA), 13.267 * i, 5.975, 0, 0.131, 2.56, 28.55);
  }
  p.box(wall(WHITE), 0, 7.738, 0, 30.86, 1.037, 31.65);
  p.box(glow(0xffce7b), 0, 7.149, 0, 30.69, 0.162, 31.55);
  const edge = (t) => 14.24 - 25.71 * Math.pow(t, 3.18);
  // 每个楼层共用玻璃材质。东面双曲线退台，窄端有实心山墙和三条错位金属肋。
  const n = 24,
    step = 4.445;
  for (let i = 0; i < n; i++) {
    const lo = 8.2 + i * step,
      hi = lo + step;
    const a = edge(i / n),
      b = edge((i + 1) / n);
    const right = (a + b) * 0.5,
      w = right + 14.67;
    p.box(panes(0x0a2f45), right - w * 0.5, lo + step * 0.5, 0, w, step - 0.01, 29.54);
    p.box(wall(i % 5 === 0 ? WHITE : 0x86959a), right - w * 0.5, lo + 0.102, 0, w + 0.39, 0.261, 30.16);
    if (i % 5 === 0) p.box(glow(0xffdb8f), right - w * 0.5, lo + 0.269, 0, w + 0.41, 0.131, 30.14);
    for (const j of [-1, 0, 1]) {
      const v = j * 14.48;
      wall(WHITE).pushTube(p(a + 0.372, lo, v), p(b + 0.372, hi, v), j === 0 ? 0.54 : 0.777, 7);
      glow(0x78cff0).pushTube(p(a + 0.632, lo, v + j * 0.631), p(b + 0.632, hi, v + j * 0.631), 0.197, 5);
    }
    const q = wall(0x78818a);
    for (const v of [-13.827, 0]) {
      q.pushQuad(p(a, lo, v), p(a, lo, v + 13.827), p(b, hi, v + 13.827), p(b, hi, v), [1, 0.51, 0]);
    }
  }
  p.box(wall(WHITE), -14.67, 61.47, 0, 0.78, 107.45, 30.4);
  p.box(wall(WHITE), -12.63, 115.14, 0, 4.88, 0.723, 30.4);
  p.box(glow(0x7cc3e2), -14.95, 61.4, 15.34, 0.32, 107.544, 0.38);
  p.box(wall(0x193444), -8.07, 87.2, 15.06, 4.18, 23.65, 0.615);
  const atlas = streetAtlas(210, 1120, (g) => {
    g.fillStyle = '#143646';
    g.fillRect(0, 0, 210, 1120);
    g.fillStyle = '#ffecbc';
    g.textAlign = 'center';
    g.font = '900 186px "Songti SC",serif';
    Array.from('龙城大厦').forEach((l, i) => g.fillText(l, 105, 195 + i * 269));
  });
  const sign = signs(210, 1120);
  sign.face(p.face(-8.07, 87.2, 15.391, 4.16, 23.59));
  sign.finish(high, 'CrescentLettering', lib, atlas, { day: 0.56, fill: 2.92 });
}

// 现有东侧底商上方，保留三个天井之间的过街通道与原来的地面碰撞。
function goldBlock(wall, panes, glow) {
  const p = streetFrame(-533.782, 0, 21.51, 0.046);
  const ring = (margin = 0) => chamfered(p, 0, 0, 33.77 + 2 * margin, 48.981 + 2 * margin, 3.92 + margin * 0.5);
  panes(0x88602b).pushExtrudedPolygon(ring(), 14.88, 66.68);
  for (let i = 0; i < 15; i++) {
    const lo = 14.44 + i * 3.539;
    wall(PEARL).pushExtrudedPolygon(ring(0.527), lo, lo + 1.77);
    wall(0x8d6d52).pushExtrudedPolygon(ring(0.55), lo - 0.18, lo + 0.012);
    if (i % 5 === 0) glow(0xffc773).pushExtrudedPolygon(ring(0.57), lo + 1.78, lo + 1.93);
  }
  // 屋顶环廊及金色多面圆厅。
  wall(INK).pushExtrudedPolygon(ring(0.21), 13.4, 14.43);
  // 底商上方有两处比较高的旧屋面，整圈深檐带避开窗洞。
  wall(0x584838).pushExtrudedPolygon(ring(0.782), 13.013, 19.678);
  for (let i = 0; i < 3; i++) wall(BRASS).pushExtrudedPolygon(ring(0.832), 13.478 + i * 1.847, 13.717 + i * 1.847);
  for (let i = -2; i <= 2; i++) p.box(wall(PEARL), 9 + i * 1.19, 12.72, 0, 1.1, 1.72, 40.3);
  wall(0x786557).pushExtrudedPolygon(ring(0.55), 66.41, 67.346);
  wall(0xecd9b3).pushExtrudedPolygon(ring(0.72), 67.31, 67.95);
  const [cx, , cz] = p(-2, 0, 6);
  panes(0x855118).pushCylinder(cx, 67.91, cz, 14.43, 14.43, 12.4, 19);
  for (const i of [0, 1, 2]) {
    const y = 67.98 + i * 6.14;
    wall(BRASS).pushCylinder(cx, y, cz, 14.67, 14.67, 0.292, 19);
    glow(0xffbc48).pushCylinder(cx, y + 0.29, cz, 14.69, 14.69, 0.127, 19);
  }
  wall(0x795c43).pushCylinder(cx, 80.53, cz, 12.28, 11.1, 1.27, 19);
  wall(WHITE).pushCylinder(cx, 81.65, cz, 7.97, 7.94, 1.42, 16);
  for (let i = 0; i < 19; i++) {
    const a = (i * Math.PI * 2) / 19;
    wall(i % 2 ? BRASS : 0x593c24).pushBox(
      cx + Math.cos(a) * 14.34,
      74.19,
      cz + Math.sin(a) * 14.34,
      0.258,
      12.26,
      0.264,
      0
    );
  }
  for (const j of [-1, 1])
    for (let i = 0; i < 6; i++) {
      p.box(wall(WHITE), j * 13.3, 68.3, -18 + i * 1.8, 5.3, 0.67, 1.29);
    }
}

export function addLongchengSkyline(ctx) {
  const high = ctx.zone('LongchengSkyline', -573, -46, 2580, 1544);
  const near = ctx.zone('CrescentCornerShops', -597, -132, 345, 207);
  const wall = streetParts(),
    panes = curtainWalls(ctx.lib),
    glow = streetParts();
  sail(ctx, high, near, wall, panes, glow);
  goldBlock(wall, panes, glow);
  wall.finish(high, 'LongchengFacade', ctx.lib, { day: 0.014, fill: 0.077 }, { shadow: true });
  panes.install(high, 'LongchengOffices', { shadow: true });
  glow.finish(high, 'LongchengContourLight', ctx.lib, { day: 0.155, fill: 2.567, cycle: 'late' });
}
