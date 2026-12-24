import { streetFrame, lantern, signs, streetParts, streetAtlas } from '../../urban/StreetKit.js';
import { createLightPools } from '../../urban/StreetLight.js';

const GOLD = 0xffc457,
  HONEY = 0xffe2a1,
  TEAL = 0x54dacc,
  RED = 0xf54222,
  IRON = 0x303040;
const WORDS = ['螺蛳粉', '糖水铺', '烧卤饭', '鲜果汁', '手作铺', '米粉店', '小茶座', '小吃店'];

function lettering() {
  return streetAtlas(1024, 384, (g) => {
    WORDS.forEach((str, i) => {
      const color = ['#cc3527', '#126961', '#bc4822', '#c54a2a', '#2b4c82', '#be3025', '#12655d', '#c33130'][i];
      const x = i * 128;
      g.fillStyle = color;
      g.fillRect(x, 0, 128, 384);
      g.strokeStyle = '#ffd379';
      g.lineWidth = 5;
      g.strokeRect(x + 8, 8, 112, 368);
      g.fillStyle = '#fff0c9';
      g.textAlign = 'center';
      g.font = '900 93px "Songti SC",serif';
      for (const [n, c] of [...str].entries()) g.fillText(c, x + 64, 115 + n * 107);
    });
  });
}

function blade(p, outline, bulbs, labels, index, scale = 1) {
  const h = 2.24 * scale,
    w = 0.79 * scale;
  p.box(outline(IRON), 0, 0, 0, w + 0.088, h + 0.103, 0.207);
  for (const side of [-1, 1]) {
    const face = p.face(0, 0, side * 0.106, w, h);
    if (side < 0) [face[0], face[1], face[2], face[3]] = [face[1], face[0], face[3], face[2]];
    labels.face(face, [128 * index, 0, 128, 384]);
    p.box(bulbs(GOLD), side * (w * 0.5 + 0.047), 0, 0, 0.018, h + 0.091, 0.063);
  }
}

function portal(p, ground, outline, bulbs, labels, lights) {
  // 红金五角星原字模前留白，细光带沿钢桁架下缘走线。
  const curve = (u) => 5.65 + 1.37 * (1 - (u / 7.9) ** 2);
  for (let j = 0; j < 24; j++) {
    const a = -7.9 + (j * 15.8) / 24,
      b = a + 15.8 / 24;
    bulbs(GOLD).pushTube(p(a, curve(a) - 0.12, -8.44), p(b, curve(b) - 0.12, -8.44), 0.034, 5);
    bulbs(HONEY).pushCylinder(...p(b, curve(b) - 0.222, -8.44), 0.062, 0.062, 0.101, 6);
  }
  for (let j = -2; j <= 2; j++) lights.halo(p(j * 1.85, curve(j * 1.85) + 1.58, -8.27), 1.05, GOLD, 0.27);
  // 扶梯导光线封在原有栏板以内，不改变电动扶梯传动面。
  for (const side of [-1, 1]) {
    const base = ground(...p(side * 5.85, 0, -10.2));
    const mid = side * 5.85;
    for (const edge of [mid - 0.925, mid + 0.925]) {
      bulbs(HONEY).pushTube(p(edge, base + 0.724, -10.2), p(edge, 4.77, -21), 0.026, 5);
    }
    for (let j = 0; j < 24; j++) {
      const y = base + ((j + 1) * (4.05 - base)) / 24 + 0.006;
      const station = 10.2 + 0.45 * j + 0.035;
      p.box(bulbs(0xf3b456), mid, y, -station, 1.67, 0.01, 0.025);
    }
    for (const h of [3.94, 7.32, 11.48]) {
      const tone = h === 7.32 && side > 0 ? TEAL : GOLD;
      p.box(bulbs(tone), side * 10.95, h, -7.563, 6.28, 0.071, 0.052);
      p.box(bulbs(tone), side * 7.477, h, -17.8, 0.057, 0.071, 20.07);
    }
    // 挑出的竖向灯牌沿巷道两侧错落，安装点在二层窗间。
    for (const [i, d] of [8.95, 16, 22, 26.3].entries()) {
      const scale = i === 0 ? 1.36 : 0.91,
        y = i === 0 ? 6.21 : 6.58;
      for (const r of [-0.74, 0.74]) p.box(outline(IRON), side * 7.19, y + r * scale, -d, 1.37, 0.084, 0.074);
      blade(
        streetFrame(...p(side * 6.67, y, -d), p.yaw),
        outline,
        bulbs,
        labels,
        (i * 5 + (side > 0 ? 0 : 3)) % 8,
        scale
      );
      if (i === 0) lights.halo(p(side * 6.67, y, -d + 0.17), 1.6, side > 0 ? RED : GOLD, 0.15);
    }
    // 临街窗台的小檐、花格和吊灯。
    for (const floor of [4.05, 7.8]) {
      for (let j = -2; j <= 2; j++) {
        const u = side * 10.95 + j * 1.05;
        p.box(outline(IRON), u, floor + 1.52, -7.78, 0.041, 2.83, 0.086);
        p.box(bulbs(j === 1 ? TEAL : HONEY), u, floor + 0.41, -7.801, 0.9, 0.039, 0.043);
        if ((side + floor > 7 && j === 0) || (j + 2) % 3 === 0) {
          p.box(bulbs(j % 2 ? 0xda763b : 0xfeaf51), u, floor + 1.75, -7.821, 0.89, 1.42, 0.025);
          p.box(outline(IRON), u, floor + 1.9, -7.786, 0.91, 0.06, 0.04);
        }
      }
    }
    for (let k = 0; k < 5; k++) {
      const u = side * 10.95 - 2.38 + k * 1.19;
      const x = p(u, 4.76, -6.91);
      p.box(outline(IRON), u, 4.76, -7.21, 0.059, 0.052, 0.82);
      lantern(outline, bulbs, x, 0.67, k % 2 === 0 ? RED : 0xff9128);
      lights.halo(p(u, 4.43, -6.91), 0.936, RED, 0.32);
    }
    lights.pool(p(side * 10.95, 0.077, -6.62), 4.15, 2.88, GOLD, 0.216, p.yaw);
    for (const z of [11, 17.5, 23.3]) lights.pool(p(side * 1.75, 0.078, -z), 3.68, 4.89, 0xff9867, 0.183, p.yaw);
  }
  p.box(bulbs(GOLD), 0, 3.867, -22.848, 8.72, 0.057, 0.087);
  for (let i = -5; i <= 5; i++) {
    const u = i * 0.825;
    lantern(outline, bulbs, p(u, 3.816, -22.962), 0.737, i % 3 === 0 ? 0xffaf40 : RED);
    lights.halo(p(u, 3.49, -22.952), 0.852, 0xff6837, 0.21);
  }
}

export function addWuxingShopLights(group, lib, p, route, surface) {
  if (!route) return;
  const outline = streetParts(),
    bulbs = streetParts(),
    lights = createLightPools(lib);
  const labels = signs(1024, 384);
  portal(p, (x, _, z) => surface(x, z) - p(0, 0)[1], outline, bulbs, labels, lights);
  const { at, breaks } = route;
  // 柱廊灯笼、跨街串灯、薄挑灯牌。所有挂点和投影共用弯道分段，沿坡道渐降。
  let bay = 0;
  for (let j = 1; j < breaks.length; j++) {
    const a = breaks[j - 1],
      b = breaks[j],
      count = Math.max(1, Math.round((b - a) / 5.2));
    for (let k = 0; k < count; k++, bay++) {
      const l = a + ((b - a) * k) / count,
        r = a + ((b - a) * (k + 1)) / count,
        d = (l + r) / 2;
      const [x, y, z] = at(l, 0),
        [tx, ty, tz] = at(r, 0);
      const yaw = Math.atan2(tx - x, tz - z);
      const slope = (ty - y) / Math.hypot(tx - x, tz - z);
      const color = [0xff9b54, 0xff7152, 0xffb462][bay % 3];
      for (const side of [-1, 1]) {
        const u = side * 4.938;
        bulbs(GOLD).pushTube(at(l, u, 3.788), at(r, u, 3.788), 0.032, 4);
        bulbs(bay % 3 === 2 ? TEAL : HONEY).pushTube(at(l, u, 7.72), at(r, u, 7.72), 0.031, 4);
        if ((side === -1 && d < 111) || (side === 1 && d > 121)) {
          const spot = at(d, side * 8.95, 3.645);
          bulbs(HONEY).pushTube(at(l + 0.26, side * 8.76, 3.69), at(r - 0.24, side * 8.76, 3.69), 0.031, 4);
          lights.pool(at(d, side * 9.53, 0.083), 2.3, 4.51, color, 0.142, yaw, slope);
          if (bay % 2 === 0) {
            outline(IRON).pushTube(at(d, side * 8.53, 3.645), spot, 0.049, 4);
            lantern(outline, bulbs, spot, 0.823, 0xff622b);
          }
        }
        const pattern = (bay + (side > 0 ? 1 : 0)) % 3;
        if (pattern === 1) {
          const face = streetFrame(...at(d, side * 4.82, 5.64), yaw + Math.PI);
          const idx = (bay * 3 + (side > 0 ? 3 : 0) + 5) % 8;
          blade(face, outline, bulbs, labels, idx, 0.815);
          for (const h of [5.06, 6.21]) outline(IRON).pushTube(at(d, side * 4.81, h), at(d, side * 5.47, h), 0.047, 6);
          outline(IRON).pushTube(at(d, side * 5.47, 5), at(d, side * 5.47, 7.88), 0.043, 6);
        }
        const c = pattern === 2 ? 0xffb62d : RED;
        lantern(outline, bulbs, at(d, side * 5.18, 3.69), 1.027, c);
        lights.halo(at(d, side * 5.18, 3.23), 1.27, c, 0.297);
        lights.pool(at(d, side * 4.22, 0.079), 4.69, 4.52, color, 0.17, yaw, slope);
      }
      if (bay % 2 === 0) {
        for (let i = 0; i < 16; i++) {
          const m = (t) => at(d, (t / 8 - 1) * 5.18, 6.64 + 1.067 * (t / 8 - 1) ** 2);
          const q = m(i + 0.5);
          outline(IRON).pushTube(m(i), m(i + 1), 0.013, 3);
          bulbs(i % 3 ? HONEY : 0xff9c47).pushCylinder(...q, 0.062, 0.062, 0.104, 5);
          lights.halo(q, 0.523, HONEY, 0.226);
        }
        lights.pool(at(d, 0, 0.069), 3.69, 6.09, 0xffbf73, 0.109, yaw, slope);
      }
    }
  }
  outline.finish(group, 'WuxingShopFittings', lib, { cycle: 'late', fill: 0.24 });
  bulbs.finish(group, 'WuxingPaperLamps', lib, { cycle: 'late', fill: 1.84, day: 0.17, tint: 0xfff4ea });
  labels.finish(group, 'WuxingBladeSigns', lib, lettering(), { cycle: 'late', fill: 1.58 });
  lights.finish(group, 'WuxingWarmSpill');
}
