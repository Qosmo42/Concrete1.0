import { makeRandom } from './PromenadeMaterials.js';
import { signs, streetAtlas, streetParts } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';

const cream = '#fff2c9';

export function paintRiverMural(g, caption = '五 星 街    ·    LIUZHOU') {
  const rand = makeRandom(19545);
  const box = (c, x, y, w, h) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const stroke = (c, w, fn) => {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    fn();
    g.stroke();
  };
  const dot = (c, x, y, r, ry = r) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  const word = (c, font, str, x, y) => {
    g.fillStyle = c;
    g.font = font;
    g.fillText(str, x, y);
  };
  const sky = g.createLinearGradient(0, 40, 0, 570);
  sky.addColorStop(0, '#398d9c');
  sky.addColorStop(0.63, '#90c8bd');
  sky.addColorStop(1, '#ffcf91');
  box(sky, 0, 0, 1920, 960);
  dot('#ffc452', 1346, 294, 184);
  for (let i = 0; i < 21; i++) {
    const x = rand() * 1834 + 20,
      y = rand() * 323 + 35,
      len = rand() * 238 + 65;
    box('#fff1c4af', x, y, len, 6);
    box('#ffedad99', x + len * 0.4, y + 10, len * 0.8, 3);
  }
  const mountain = (base, color, rim, start) => {
    let x = start;
    while (x < 2010) {
      const h = 67 + rand() * 268,
        w = 106 + rand() * 193;
      const peak = x + w * 0.47,
        top = base - h;
      g.beginPath();
      g.moveTo(x - w * 0.33, base);
      g.bezierCurveTo(x + w * 0.21, base - 27, x + w * 0.14, top, peak, top);
      g.bezierCurveTo(x + w * 0.75, top - 7, x + w * 0.63, base - 27, x + w * 1.26, base);
      g.lineTo(x + w * 1.33, base + 88);
      g.lineTo(x - w * 0.33, base + 88);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.beginPath();
      g.moveTo(peak, top);
      g.bezierCurveTo(x + w * 0.58, top, x + w * 0.55, base - 27, x + w * 0.78, base);
      g.lineTo(x + w * 1.26, base);
      g.bezierCurveTo(x + w * 0.63, base - 27, x + w * 0.75, top - 7, peak, top);
      g.fillStyle = rim;
      g.fill();
      x += w * 0.76;
    }
  };
  mountain(552, '#639d92', '#92ab87', -137);
  mountain(599, '#287b73', '#489176', -191);
  for (let i = 0; i < 105; i++) {
    const x = rand() * 1920,
      h = rand() * 104 + 35,
      w = 14 + rand() * 37;
    box(i % 2 ? '#245969' : '#215366', x, 609 - h, w, h);
    for (let j = 0; j < 5; j++)
      for (let k = 0; k < 4; k++) {
        if (rand() > 0.4)
          box(rand() > 0.5 ? '#ffca69' : '#7ab1a6', x + 3 + k * w * 0.23, 619 - h + j * 11, w * 0.105, 5);
      }
  }
  box('#ecaf58', 0, 604, 1920, 13);
  box('#167b80', 0, 617, 1920, 400);
  for (let i = 0; i < 560; i++) {
    const x = rand() * 1920,
      y = rand() * 312 + 619;
    const c = Math.abs(x - 1346) < rand() * 221 ? ['#ffd374', '#ffd99d'] : ['#4aa499', '#68b8a1', '#105368'];
    box(c[Math.floor(rand() * c.length)], x, y, 72 * rand() + 19, 6 * rand() + 2);
  }
  // 文惠桥双拱与江上倒影
  for (let a of [786, 1278]) {
    for (let j = 1; j < 19; j++) {
      const t = j / 19;
      box('#ffd79f', a + 492 * t, 569 - 166 * 4 * t * (1 - t), 4, 178 * 4 * t * (1 - t));
    }
    const bridge = () => {
      g.moveTo(a, 569);
      g.quadraticCurveTo(a + 246, 225, a + 492, 569);
    };
    stroke('#a53239', 38, bridge);
    stroke('#f65334', 25, bridge);
    stroke('#ff9d64', 7, bridge);
  }
  for (let x of [786, 1278, 1770]) {
    box('#273f52', x - 30, 573, 60, 90);
    box('#f6a057', x - 19, 579, 9, 77);
    box('#fc9773', x - 40, 667, 99, 5);
  }
  box('#fef3bd', 680, 569, 1240, 22);
  box('#d1463e', 676, 588, 1244, 13);
  // 侧边紫荆花簇，五瓣有深浅色、花喉、蕊线与叶背。
  function flower(x, y, r) {
    g.save();
    g.translate(x, y);
    g.rotate(rand() * 1.7);
    g.scale(r, r);
    for (let j = 0; j < 5; j++) {
      g.rotate((Math.PI * 2) / 5);
      dot(j % 2 ? '#ffb298' : '#f48d8f', 0, -0.52, 0.42, 0.49);
      dot('#ed5475', 0, -0.29, 0.18, 0.34);
      stroke('#fce4bb', 0.025, () => {
        g.moveTo(0, -0.21);
        g.quadraticCurveTo(0.23, -0.32, 0.21, -0.72);
      });
      dot('#ffe492', 0.21, -0.72, 0.034);
    }
    dot('#fcdf76', 0, 0, 0.137);
    g.restore();
  }
  function branch(x, y, len) {
    g.save();
    g.translate(x, y);
    for (let j = 0; j < 38; j++) {
      g.rotate(1.618);
      dot(['#174753', '#0b6155', '#569967'][j % 3], 0, len * (rand() + 0.26), len * 0.26, len * 0.42);
    }
    for (let j = 0; j < 19; j++) {
      g.rotate(1.618);
      flower(0, len * rand(), (0.158 + 0.37 * rand()) * len);
    }
    g.restore();
  }
  branch(1790, 57, 132);
  branch(1908, 201, 108);
  branch(129, 861, 264);
  branch(680, 931, 149);
  g.textAlign = 'left';
  g.save();
  g.translate(164, 132);
  g.rotate(-0.105);
  g.transform(1, 0, -0.1, 1, 0, 0);
  const face = '900 296px "STKaiti", "Songti SC", serif';
  word('#154659', face, '柳州', 10, 304);
  word('#e55c3e', face, '柳州', 3, 296);
  word(cream, face, '柳州', -5, 284);
  box('#c53937', 49, 349, 532, 63);
  word(cream, '900 37px "PingFang SC", sans-serif', caption, 78, 393);
  g.restore();
  for (const [x, y, s] of [
    [888, 146, 1],
    [931, 113, 0.66],
    [970, 137, 0.53],
    [1045, 204, 0.74],
  ]) {
    stroke('#254453', 6, () => {
      g.moveTo(x - 29 * s, y - 12 * s);
      g.lineTo(x, y + 3 * s);
      g.lineTo(x + 32 * s, y - 17 * s);
    });
  }
  // 江中小船
  g.save();
  g.translate(967, 729);
  box('#9c3d38', 12, 24, 254, 19);
  box(cream, 41, 4, 196, 23);
  box('#243e55', 63, -13, 149, 38);
  for (let i = 0; i < 6; i++) box('#ffd779', 71 + 23 * i, -7, 19, 28);
  box('#ed7946', 52, -21, 173, 11);
  box(cream, 167, -34, 14, 13);
  g.restore();
  g.textAlign = 'center';
  word(cream, '800 49px "Songti SC", serif', '柳 江 晚 风', 1482, 851);
  box('#edc476', 1318, 873, 338, 4);
}

// 贴实墙的壁画与实体包边，背面沿现有建筑退界。横向尺寸保留 2:1 构图。
export function addRiverMural(parent, lib, frame, width) {
  const size = width / 2,
    g = streetParts(),
    glow = streetParts();
  const image = signs(1920, 960),
    lights = createLightPools(lib);
  frame.box(g(0x254452), 0, 0, 0.041, width + 0.28, size + 0.28, 0.126);
  image.face(frame.face(0, 0, 0.108, width, size));
  for (const side of [-1, 1]) {
    frame.box(g(0xecba72), 0, side * (size * 0.5 + 0.078), 0.095, width + 0.192, 0.101, 0.062);
    frame.box(g(0xecba72), side * (width * 0.5 + 0.078), 0, 0.095, 0.101, size + 0.262, 0.062);
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * width * 0.188;
    frame.box(g(0x353f42), x, size * 0.5 + 0.24, 0.38, 0.072, 0.077, 0.78);
    frame.box(g(0x353f42), x, size * 0.5 + 0.23, 0.762, 0.943, 0.136, 0.284);
    frame.box(glow(0xffce7b), x, size * 0.5 + 0.148, 0.762, 0.82, 0.046, 0.237);
    lights.halo(frame(x, size * 0.5 + 0.063, 0.762), 1.09, 0xffc373, 0.19);
  }
  image.finish(parent, 'WuxingIllustratedRiver', lib, streetAtlas(1920, 960, paintRiverMural), {
    fill: 0.87,
    day: 0.52,
    cycle: 'late',
  });
  g.finish(parent, 'WuxingMuralFrame', lib, { fill: 0.29 });
  glow.finish(parent, 'WuxingMuralLamp', lib, { fill: 2.24, cycle: 'late' });
  lights.finish(parent, 'WuxingMuralSpill');
}
