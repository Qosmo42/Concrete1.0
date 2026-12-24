import { streetAtlas } from './StreetKit.js';
import { makeRandom } from './PromenadeMaterials.js';

// 店招、商品、货架、磨砂玻璃反光共用一张图。颜色取自柳州的米粉碗、酸嘢、花市和青瓦。
// 每一行独立排字与品类图案，近景不出现地图上的商家信息、价格或支付。
const SHOPS = [
  ['螺 蛳 粉', '酸笋  鲜汤', '一碗柳州', '#aa3323', '#f1a34f', 'bowl'],
  ['糖 水 铺', '红豆  莲子', '手熬糖水', '#24766c', '#fcb280', 'tea'],
  ['烧 卤 饭', '叉烧  脆皮', '明炉现烧', '#8a352c', '#faac3c', 'bowl'],
  ['鲜榨果汁', '青桔  百香', '当季鲜果', '#d65b29', '#ffdb5d', 'fruit'],
  ['手作小铺', '织物  纸品', '慢慢挑选', '#285a7a', '#ed9278', 'gift'],
  ['米 粉 店', '切粉  圆粉', '鲜烫米粉', '#a8492b', '#ffcf83', 'bowl'],
  ['山 水 茶 座', '清茶  花茶', '山水作伴', '#215550', '#fdc171', 'tea'],
  ['风味小吃', '芋头  糯米', '趁热吃呀', '#c83e38', '#ffe9a9', 'bowl'],
];

function round(g, color, x, y, rx, ry = rx) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

export function foodIcon(g, style, x, y, radius, ink, accent) {
  g.save();
  g.translate(x, y);
  g.scale(radius / 40, radius / 40);
  round(g, ink, 0, 0, 40);
  g.fillStyle = accent;
  if (style === 'fruit') {
    round(g, accent, -9, 7, 17);
    round(g, '#f59827', 10, 9, 15);
    g.rotate(-0.38);
    round(g, '#267457', 10, -15, 13, 6);
  } else if (style === 'gift') {
    g.fillRect(-22, -17, 44, 36);
    g.fillRect(-25, -20, 50, 7);
    g.fillStyle = ink;
    g.fillRect(-2, -20, 4, 39);
    g.fillRect(-22, -12, 44, 4);
  } else {
    g.beginPath();
    g.arc(0, 0, style === 'tea' ? 19 : 26, 0, Math.PI);
    g.fill();
    g.fillRect(-12, 20, 24, 4);
    if (style === 'tea') {
      round(g, accent, 19, 5, 9);
      round(g, ink, 21, 5, 4);
    }
    g.strokeStyle = accent;
    g.lineWidth = 3.8;
    g.lineCap = 'round';
    for (const i of [-11, 0, 11]) {
      g.beginPath();
      g.moveTo(i, -7);
      g.bezierCurveTo(i - 6, -14, i + 7, -16, i, -25);
      g.stroke();
    }
  }
  g.restore();
}

function paintShop(g, [name, caption, subtitle, paint, fruit, style], index) {
  const rand = makeRandom(73 + index);
  const cream = '#ffefd4',
    dark = '#372632';
  const box = (c, x, y, w, h) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const text = (str, c, x, y, px, font = 'PingFang SC', limit = 500) => {
    g.font = `900 ${px}px "${font}", sans-serif`;
    g.fillStyle = c;
    g.textAlign = 'center';
    g.fillText(str, x, y, limit);
  };
  const wash = (a, b, from, to) => {
    const v = g.createLinearGradient(0, a, 0, b);
    v.addColorStop(0, from);
    v.addColorStop(1, to);
    return v;
  };
  g.save();
  g.beginPath();
  g.rect(0, 0, 600, 400);
  g.clip();
  box(dark, 0, 0, 600, 400);
  box(wash(6, 93, paint, '#341e1f'), 4, 4, 592, 94);
  box(paint, 8, 9, 584, 78);
  box(fruit, 11, 9, 578, 2);
  box(fruit, 11, 83, 578, 2);
  for (const x of [16, 566]) for (let j = 0; j < 4; j++) box(cream, x + j * 5, 30, 1.5, 31);
  foodIcon(g, style, 85, 47, 31, cream, paint);
  text(name, '#0004', 302, 71, 58, 'Songti SC', 323);
  text(name, cream, 300, 68, 58, index % 3 ? 'Songti SC' : 'PingFang SC', 323);
  box(fruit, 469, 27, 2, 39);
  text(subtitle, cream, 517, 44, 17);
  text('· 柳 州 ·', cream, 517, 65, 14);
  box('#f5bf71', 5, 91, 590, 4);
  const interior = style === 'gift' ? '#b7c9c2' : style === 'tea' ? '#cdb391' : '#efb77d';
  box(wash(104, 273, '#3c2330', interior), 10, 104, 580, 278);
  box('#463137', 14, 113, 572, 15);
  for (let x = 17; x < 588; x += 29) box('#633f35', x, 109, 6, 32);
  const door = index % 2 ? 22 : 425,
    counter = index % 2 ? 196 : 22;
  // 推拉玻璃门、立式灯牌、门把与下方踏脚板。
  box(dark, door, 119, 153, 270);
  for (let k = 0; k < 2; k++) {
    const x = door + 5 + k * 73;
    box(wash(129, 389, '#d78e59', '#493630'), x, 126, 69, 257);
    for (let l = 0; l < 4; l++) {
      box('#4127359e', x + 3, 219 + 32 * l, 64, 5);
      for (let j = 0; j < 5; j++)
        box(['#9b6c54', '#535654', '#c89958'][(j + l) % 3], x + 7 + 11 * j, 200 + 32 * l, 7, 19);
    }
    box('#fff6df4e', x, 138, 69, 41);
    box('#332427', x + 60 - k * 56, 233, 7, 52);
    box('#ffc58a', x + 61 - k * 56, 232, 3, 50);
    box('#896453', x, 361, 69, 13);
  }
  box(cream, door + 25, 153, 102, 29);
  text(subtitle, paint, door + 76, 175, 19);
  box('#2c2525', counter, 120, 382, 246);
  box(wash(130, 332, interior, '#7b4e42'), counter + 6, 129, 370, 221);
  const left = counter + 12;
  for (let j = 0; j < 4; j++) {
    const x = left + j * 90;
    box(j % 2 ? paint : cream, x, 151, 87, 48);
    text(
      [subtitle.slice(0, 2), caption.slice(0, 2), caption.slice(-2), subtitle.slice(-2)][j],
      j % 2 ? cream : paint,
      x + 43,
      180,
      21
    );
    box(j % 2 ? cream : paint, x + 22, 188, 42, 2);
  }
  const shelf = (yy, cn) => {
    const step = 358 / cn;
    box('#462c28', left, yy, 359, 10);
    box('#fdc578', left, yy, 359, 2);
    for (let j = 0; j < cn; j++) {
      const x = left + step * (j + 0.5),
        w = step * 0.81;
      const color = [fruit, '#dc5b3a', '#c37e3f', '#f7dfad', '#428772', '#7c4451'][Math.floor(rand() * 6)];
      const h = 15 + 32 * rand();
      if (style === 'fruit') {
        round(g, color, x, yy - 11, 13);
        round(g, '#fff8cd77', x - 4, yy - 14, 5);
        round(g, '#50784e', x + 4, yy - 26, 8, 3);
      } else if (style === 'gift') {
        box(color, x - w * 0.5, yy - h, w, h);
        box(cream, x - w * 0.15, yy - h, w * 0.09, h);
        box(cream, x - w * 0.5, yy - h * 0.65, w, 2);
      } else {
        box(color, x - w * 0.39, yy - h, w * 0.78, h);
        box('#ffebcb', x - w * 0.39, yy - h * 0.74, w * 0.78, h * 0.32);
        box('#c48a4f', x - w * 0.45, yy - h - 4, w * 0.9, 5);
        box('#fff4e466', x - w * 0.25, yy - h, 2, h);
      }
    }
  };
  shelf(253, 15);
  shelf(311, style === 'bowl' ? 11 : 13);
  box('#d79356', counter - 1, 312, 384, 71);
  for (let j = 0; j < 38; j++) box('#793e2e', counter + j * 10, 317, 4, 66);
  box(paint, counter - 1, 339, 385, 42);
  text(caption, cream, counter + 188, 368, 22);
  box('#ffcf87', counter - 1, 314, 384, 7);
  for (const x of [counter + 48, counter + 191, counter + 334]) {
    box('#352b28', x, 106, 3, 28);
    round(g, '#48302a', x, 128, 19, 10);
    round(g, '#ffecbc', x, 131, 19, 5);
    const halo = g.createRadialGradient(x, 131, 3, x, 131, 63);
    halo.addColorStop(0, '#fff6bd9e');
    halo.addColorStop(1, '#ffc57200');
    box(halo, x - 62, 99, 124, 94);
  }
  // 斜向天空反射与近窗分格。
  g.save();
  g.beginPath();
  g.rect(5, 106, 590, 275);
  g.clip();
  g.transform(1, 0, -0.38, 1, 116, 0);
  for (const x of [3, 251, 274, 528]) box('#f4faf916', x, 104, x === 251 ? 12 : 51, 282);
  g.restore();
  for (const x of [1, 589, door - 8, door + 151, counter + 189]) box('#4c3330', x, 101, 9, 288);
  box('#58413b', 5, 384, 590, 12);
  box('#e5cba5', 7, 384, 586, 4);
  g.restore();
}

let atlas;
export function shopWindows() {
  if (!atlas) {
    atlas = streetAtlas(1200, 1600, (g) => {
      SHOPS.forEach((shop, i) => {
        g.save();
        g.translate((i % 2) * 600, Math.floor(i / 2) * 400);
        paintShop(g, shop, i);
        g.restore();
      });
    });
    if (atlas) atlas.userData.shared = true;
  }
  return atlas;
}
