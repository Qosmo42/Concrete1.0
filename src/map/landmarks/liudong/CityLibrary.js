import { addBench } from '../../RestSpots.js';
import { groundFrame, localPoint, steel, steelBlue, porcelain, silver, honey, mint, ice } from './LiudongKit.js';
import { createLightPools } from '../../urban/StreetLight.js';
import { LIBRARY_WINGS } from './LiudongPlan.js';
import { signs, streetAtlas } from '../../urban/StreetKit.js';
import { makeRandom } from '../../urban/PromenadeMaterials.js';

// 白色格栅各跨改变摆角，朝向庭院与正门的采光面均有开口。
function fins(k, p, length) {
  const { detail, light } = k;
  const n = Math.round(length / 0.882);
  for (let i = 0; i <= n; i++) {
    const u = length * (i / n - 0.5);
    const lean = 0.312 * Math.sin(i * 3.35) + 0.248 * Math.cos(i * 1.93);
    const v = (local) => p(u + lean * (local / 9.6 - 1), local + 9, 0.78);
    detail(i % 4 ? porcelain : 0xc4d1d8).pushTube(v(0), v(20.4), i % 4 ? 0.119 : 0.176, 5);
  }
  for (let i = 0; i <= 5; i++) {
    p.box(detail(porcelain), 0, 9 + 4.08 * i, 0.739, length + 0.26, i === 0 || i === 5 ? 0.31 : 0.145, 0.889);
  }
  p.box(light(ice), 0, 9.09, 0.86, length, 0.13, 0.88);
}

function stacks(k) {
  const { lib, group, block, detail, light, lights } = k;
  const w = 512,
    h = 334;
  const placard = signs(w, h);
  const colors = ['#d97946', '#70bab8', '#e9e2c6', '#3e6fa0', '#aa3a28', '#efbc4b', '#529598', '#839c47'];
  const grain = makeRandom(3102);
  const page = streetAtlas(w, h, (g) => {
    g.fillStyle = '#503326';
    g.fillRect(0, 0, w, h);
    for (let j = 0; j < 6; j++) {
      const top = (j + 1) * 55;
      for (let left = 7; left < w - 12;) {
        const size = 6 + grain() * 12;
        const ht = 29 + 16 * grain();
        g.fillStyle = colors[Math.floor(grain() * colors.length)];
        g.fillRect(left, top - ht, size - 1, ht);
        g.fillStyle = 'rgba(255,251,218,.7)';
        g.fillRect(left, top - ht + 3, size - 1, 3);
        g.fillRect(left, top - 7, size - 1, 1.5);
        g.fillStyle = '#f9edd6';
        g.fillRect(left + size / 2 - 1, top - ht + 11, 1.6, 8);
        left += size;
      }
      g.fillStyle = '#d59c68';
      g.fillRect(0, top, w, 5);
    }
  });
  for (const side of [-1, 1]) {
    const p = groundFrame(117 + 18.69 * side, -33, (-side * Math.PI) / 2);
    for (let j = -3; j <= 3; j++) {
      const u = j * 3.67;
      block(p, 0x874f33, u, 1.58, 0, 3.6, 3.16, 1.06, false);
      placard.face(p.face(u, 1.683, 0.54, 3.461, 2.427));
      for (let l = -1; l <= 1; l++) {
        p.box(detail(0xb07645), u + l * 1.126, 1.743, 0.571, 0.083, 2.554, 0.137);
      }
      p.box(light(honey), u, 3.042, 0.592, 3.64, 0.068, 0.162);
      p.box(detail(0x472f27), u, 0.151, 0.592, 3.64, 0.302, 0.142);
      lights.pool(p(u, 0.029, 1.37), 3.13, 2.69, 0xffae6a, 0.37, p.yaw);
    }
  }
  placard.finish(group, 'LiudongBooks', lib, page, { day: 0.234, fill: 0.654 });
}

function readingRoom(k) {
  const { floor: p, detail, block, light, lights, screen } = k;
  // 公共阅览厅向南敞开。中段书桌供读者从前后走近。
  for (const [x, z] of [
    [105, -20],
    [128, -25],
    [105, -33],
    [128, -40],
    [115, -29.48],
  ]) {
    const w = x === 115 ? 5.4 : 4.1;
    const table = groundFrame(x, z);
    for (const s of [-1, 1]) {
      block(table, 0x644a3d, s * (w * 0.5 - 0.38), 0.4, 0, 0.21, 0.8, 1.17, false);
      if (x === 115) continue;
      addBench(k.group, ...table(0, 0.491, s * 1.12), s > 0 ? Math.PI : 0, w - 0.33, '图书馆阅览席', { desk: true });
      block(table, 0x976441, 0, 0.417, s * 1.12, w - 0.33, 0.147, 0.466, false);
      for (const way of [-1, 1]) block(table, steel, way * (w / 2 - 0.55), 0.22, s * 1.12, 0.22, 0.44, 0.35, false);
    }
    block(table, 0xd89756, 0, 0.84, 0, w, 0.137, 1.45, false);
    table.box(detail(0x5c3423), 0, 0.735, 0, w, 0.063, 1.32);
    table.box(detail(0x514636), 1.37, 0.931, 0, 0.363, 0.048, 0.236);
    detail(steel).pushTube(table(1.37, 0.95, 0), table(1.37, 1.346, 0), 0.019, 6);
    table.box(light(0xffdc83), 1.37, 1.336, 0, 0.617, 0.093, 0.127);
    for (let i = 0; i < 4; i++) {
      table.box(
        detail([steelBlue, 0xcb6940, 0xf4dba1, steel][i]),
        -1.441,
        0.936 + i * 0.051,
        -0.123,
        0.43,
        0.049,
        0.28,
        0.08 * Math.sin(i * 5)
      );
    }
    for (const s of [-1, 1]) {
      const pt = table(
        0.186 * s + 0.126,
        0.961,
        x === 115 ? 0.16 : (x === 105 && z === -20) || (x === 128 && z === -25) ? -0.421 : 0.421
      );
      detail(0x884a34).pushOrientedBox(...pt, 0.392, 0.091, 0.491, 0, 0, -0.247 * s);
      detail(0xffedc6).pushOrientedBox(pt[0], pt[1] + 0.037, pt[2], 0.381, 0.057, 0.455, 0, 0, -0.247 * s);
    }
    const seatSide = (x === 105 && z === -20) || (x === 128 && z === -25) ? -1 : 1;
    for (let row = 0; row < 6; row++)
      for (const leaf of [-1, 1]) {
        if (x === 115) continue;
        const u = leaf * 0.19 + 0.126;
        const c = table(u, 1.039, seatSide * 0.421 + (row - 2.5) * 0.057);
        detail(0x745139).pushOrientedBox(...c, 0.231, 0.004, 0.005, 0, 0, -0.247 * leaf);
      }
    lights.pool(table(0, 0.041, 0), 4.53, 2.96, 0xffb665, 0.447);
  }
  for (let i = 0; i < 13; i++) {
    const d = -17.006 - 2.39 * i;
    p.box(detail(0xb3744b), 117, 8.04, d, 38, 0.35, 0.516);
    for (const x of [104, 117, 130]) {
      p.box(light(0xffda89), x, 7.856, d, 7.94, 0.072, 0.13);
      if (i % 2 === 0) lights.pool(p(x, 0.05, d), 8, 6.5, 0xffbc78, 0.43);
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = 109.4 + (i % 4) * 4.93,
      z = -22.69 - 16.07 * Math.floor(i / 4);
    const h = 3.56 + 0.82 * Math.sin(i * 4.1);
    detail(steel).pushTube(p(x, h, z), p(x, 8.23, z), 0.027, 6);
    light(0xffe098).pushCylinder(...p(x, h - 0.162, z), 0.441, 0.231, 0.31, 16);
    lights.halo(p(x, h - 0.127, z), 1.69, 0xffc160, 0.42);
  }
  const lectern = groundFrame(115, -29.48);
  block(lectern, 0x215565, 0, 0.495, 0.717, 4.03, 0.54, 0.09, false);
  screen(lectern, 0, 0.5, 0.772, 3.74, 0.41, ['柳 州 故 事   ·   读 者 来 信', null, 0xffe7ad, 70]);
  stacks(k);
}

export function cityLibrary(k) {
  const { floor: p, block, detail, glass, light, lights, screen, shell } = k;
  // 基座三面围合，南门廊下与大厅相连。东西窗墙相对庭院后退半米。
  for (const [x, z, w, d] of LIBRARY_WINGS) {
    block(p, 0xbcbfc0, x, 4.15, z, w, 8.3, d);
    p.box(detail(silver), x, 0.361, z + d * 0.5, w, 0.724, 0.284);
    for (let j = 0; j < 13; j++) {
      const ht = 0.79 + j * 0.536;
      p.box(detail(porcelain), x, ht, z + d * 0.5, w, 0.472, 0.175);
      for (let i = 0; i < Math.floor(w / 2.63); i++) {
        p.box(
          detail(steelBlue),
          x - w / 2 + 1.302 + i * 2.49 + (j % 2) * 1.17,
          ht,
          z + d * 0.5 + 0.114,
          0.978,
          0.26,
          0.051
        );
      }
    }
    if (w > 24) {
      p.box(detail(steel), x, 4.14, z + d * 0.5 + 0.125, w * 0.62, 6.774, 0.151);
      p.box(glass(0x3288a6), x, 4.18, z + d * 0.5 + 0.208, w * 0.612, 6.43, 0.14);
      for (let i = -4; i <= 4; i++) p.box(detail(porcelain), x + i * 2.58, 4.2, z + d * 0.5 + 0.32, 0.15, 6.97, 0.15);
    }
  }
  p.box(shell(porcelain), 110, 8.565, -51.29, 101, 0.7, 74.46);
  p.box(shell(0x679652), 110, 8.94, -51.431, 100.47, 0.16, 73.76);
  for (const [x, z, w, d] of [
    [76, -48, 21, 73],
    [124, -22.7, 68, 22],
    [124, -74.85, 68, 21],
    [147.6, -48, 17.5, 31.87],
  ]) {
    p.box(glass(0x3f748d), x, 19.12, z, w, 20.19, d);
    p.box(shell(porcelain), x, 29.358, z, w + 0.68, 0.431, d + 0.68);
    fins(k, groundFrame(x, z + d / 2), w);
    fins(k, groundFrame(x, z - d / 2, Math.PI), w);
    for (const s of [-1, 1]) fins(k, groundFrame(x + (s * w) / 2, z, Math.PI * 0.5 * s), d);
    for (let i = 0; i < Math.floor(w / 0.92); i++)
      p.box(detail(0x8c9da3), x - w * 0.5 + i * 0.92, 29.655, z, 0.168, 0.215, d + 0.66);
  }
  for (const x of [99, 102, 105, 108, 128, 131, 134]) {
    block(p, porcelain, x, 4.215, -15.08, 0.46, 8.43, 0.69);
    p.box(light(honey), x, 3.95, -14.724, 0.096, 7.87, 0.059);
  }
  p.box(shell(steel), 128, 27.148, -10.658, 53.56, 4.216, 0.25);
  screen(p, 128, 27.155, -10.496, 53.12, 4.17, ['LIUZHOU LIBRARY', null, ice, 87]);
  p.box(shell(steel), 118, 7.132, -13.22, 19.51, 2.47, 0.38);
  screen(p, 118, 7.197, -12.993, 19.15, 2.27, ['柳 州 图 书 馆   ·   柳 东 馆', null, honey]);
  p.box(shell(porcelain), 118, 8.348, -13.44, 23.13, 0.34, 5.463);
  p.box(light(mint), 118, 8.171, -10.77, 23, 0.072, 0.163);
  for (const x of [111, 118, 125]) lights.pool(p(x, 0.053, -14), 6, 5.47, 0xffbe6f, 0.87);
  const readingLamps = createLightPools(k.lib, 0.231);
  readingRoom({ ...k, lights: readingLamps });
  readingLamps.finish(k.group, 'LiudongReadingLampPools');
}
