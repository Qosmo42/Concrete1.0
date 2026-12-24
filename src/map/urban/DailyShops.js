import { signs, streetAtlas } from './StreetKit.js';

// 老街除餐饮外还有日用小店。每两个店面共用纹理的一行，关门后玻璃变暗。
const FACES = [
  ['针 线 铺', '缝 纫   ·   衣 裳', '#325565', '#b7dcce', 'shirts'],
  ['光 明 书 屋', '旧 书   ·   连 环 画', '#79422a', '#ffde89', 'books'],
  ['山 城 花 店', '鲜 花   ·   绿 植', '#2d684d', '#fff1e5', 'plants'],
  ['骑 行 车 行', '轮 胎   ·   雨 衣', '#bf5a39', '#fee6aa', 'bikes'],
  ['照 相 馆', '胶 片   ·   冲 印', '#2b3b55', '#edcedb', 'camera'],
  ['什 货 铺', '居 家   ·   日 用', '#137977', '#fff4cf', 'books'],
  ['老 街 衣 舍', '棉 布   ·   成 衣', '#524140', '#ffc7a8', 'shirts'],
  ['唱 片 行', '音 乐   ·   唱 片', '#793646', '#ffd083', 'vinyl'],
];
// 曙光路沿江一侧的店面。和南岸的生活小铺共用画法，字号和陈列各自独立。
const RIVER = [
  ['改 衣 坊', '裁 剪   ·   锁 边', '#743d38', '#efd6a5', 'shirts'],
  ['曙 光 书 店', '散 文   ·   画 报', '#314940', '#e1c493', 'books'],
  ['花 木 铺', '兰 花   ·   盆 景', '#256254', '#ffddd0', 'plants'],
  ['修 车 铺', ' 补 胎   ·   打 气', '#484f6b', '#fff3ce', 'bikes'],
  ['江 岸 照 相', '家 庭   ·   纪 念', '#356879', '#f7cc77', 'camera'],
  ['文 具 店', '纸 笔   ·   本 册', '#22496d', '#ffedbf', 'books'],
  ['青 云 布 行', '棉 麻   ·   蓝 染', '#442d45', '#ffd1b7', 'shirts'],
  ['旧 唱 片', '磁 带   ·   黑 胶', '#8a3423', '#ffefce', 'vinyl'],
];
const BOULEVARD = [
  ['舞 衣 坊', '舞 蹈   ·   演 出', '#772b3c', '#ffc8a5', 'shirts'],
  ['谷 埠 书 社', '新 书   ·   文 具', '#354665', '#ffdcbd', 'books'],
  ['花 里', '花 束   ·   香 草', '#3a5946', '#fcedd7', 'plants'],
  ['单 车 馆', '骑 行   ·   装 备', '#ca722e', '#faf1ce', 'bikes'],
  ['小 城 影 楼', '写 真   ·   留 影', '#553643', '#ffe6dc', 'camera'],
  ['彩 笔 屋', '美 术   ·   画 材', '#216267', '#ffeba8', 'books'],
  ['童 装 铺', '小 衣 裳   ·   童 鞋', '#1f597b', '#ffefa4', 'shirts'],
  ['声 音 馆', '音 响   ·   唱 片', '#733747', '#ffdda5', 'vinyl'],
];
const TWOPI = Math.PI * 2;

// 单车与唱片共用橱窗格子，但在街对面也应能分辨出三角车架和唱片封套。
function bicycle(g, x, ink) {
  g.save();
  g.translate(x, 203);
  function stroke(color, width, ...pairs) {
    g.beginPath();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.moveTo(...pairs[0]);
    for (const p of pairs.slice(1)) g.lineTo(...p);
    g.stroke();
  }
  for (const cx of [34, 112]) {
    for (let i = 0; i < 10; i++) {
      const a = (TWOPI * i) / 10;
      stroke('#c9d1c8', 1, [cx, 8], [cx + Math.cos(a) * 24, 8 + Math.sin(a) * 24]);
    }
    g.beginPath();
    g.arc(cx, 8, 24, 0, TWOPI);
    g.strokeStyle = '#262a36';
    g.lineWidth = 5;
    g.stroke();
  }
  g.lineJoin = 'round';
  stroke(ink, 6, [34, 8], [57, -27], [95, -27], [68, 8], [34, 8]);
  stroke(ink, 6, [68, 8], [54, -36]);
  stroke('#303744', 5, [95, -36], [112, 8]);
  stroke('#303744', 6, [44, -37], [66, -37]);
  stroke('#303744', 5, [92, -30], [89, -43], [105, -43]);
  stroke('#e7c892', 4, [66, 3], [71, 16], [80, 16]);
  stroke('#876444', 6, [5, 38], [142, 38]);
  g.restore();
}

function facade(g, [name, desc, base, accent, kind], index) {
  function disk(x, y, r, ink) {
    g.fillStyle = ink;
    g.beginPath();
    g.arc(x, y, r, 0, TWOPI);
    g.fill();
  }
  function box(x, y, w, h, ink) {
    g.fillStyle = ink;
    g.fillRect(x, y, w, h);
  }
  function words(text, x, y, ink, size) {
    g.fillStyle = ink;
    g.font = 'bold ' + size + 'px "Songti SC",sans-serif';
    g.fillText(text, x, y);
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, 480, 320);
  g.clip();
  g.textAlign = 'center';
  box(0, 0, 480, 320, '#493730');
  box(0, 0, 480, 92, base);
  box(9, 6, 462, 2, accent);
  box(9, 84, 462, 2, accent);
  words(name, 180, 64, accent, 54);
  words(desc, 390, 55, accent, 18);
  const wall = g.createLinearGradient(0, 110, 0, 285);
  wall.addColorStop(0, '#ffc476');
  wall.addColorStop(0.27, '#9e684a');
  wall.addColorStop(1, '#392c2b');
  box(9, 98, 462, 214, wall);
  const ink = ['#dd743e', '#a3c1b7', '#e9d3ab', '#ce7646', '#598283', '#e1b561', '#893f30'];
  for (let i = 0; i < 3; i++) {
    const u = 12 + i * 154;
    box(u + 61, 98, 32, 8, '#fff1b9');
    if (i === 1) continue;
    const seed = index * 17 + i * 5;
    if (kind === 'shirts') {
      box(u + 3, 144, 144, 6, '#6b5649');
      for (let j = 0; j < 4; j++) {
        const x = u + 26 + 26 * j,
          dye = ink[(seed + j) % 7];
        g.strokeStyle = '#f4ddb1';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x, 145);
        g.lineTo(x, 155);
        g.lineTo(x - 18, 161);
        g.stroke();
        box(x - 11, 161, 31, 67 + 6 * (j % 3), dye);
        box(x - 18, 161, 8, 28, dye);
        box(x + 17, 161, 8, 28, dye);
        box(x + 1, 165, 3, 61, '#fff0cb5a');
        disk(x, 161, 5, '#6b4836');
      }
    } else if (kind === 'books') {
      for (let j = 0; j < 3; j++) {
        box(u + 7, 173 + j * 41, 138, 7, '#f0c184');
        for (let k = 0; k < 12; k++) {
          const x = u + 9 + k * 11,
            y = 146 + j * 41 + ((k * 6 + seed) % 9);
          box(x, y, 10, 173 + j * 41 - y, ink[(seed + k + j) % 7]);
          box(x + 2, y + 6, 6, 3, '#f3dcbc');
        }
      }
    } else if (kind === 'plants') {
      for (let j = 0; j < 7; j++) {
        const x = u + 25 + (j % 4) * 32,
          y = 229 + (j % 3) * 13;
        box(x - 14, y, 27, 26, ink[(seed + j) % 7]);
        for (let k = 0; k < 8; k++) {
          const b = x + 16 * Math.sin(k * 2.41),
            a = y - 16 - 39 * Math.sin(j + k) ** 2;
          box(b, a, 3, y - a, '#44794c');
          disk(b, a + 11, 8, '#639563');
          disk(b, a, 8, ['#f2a896', '#fff4ca', '#ed9450'][(seed + j + k) % 3]);
        }
      }
    } else if (kind === 'camera') {
      for (let j = 0; j < 4; j++) {
        const x = u + 9 + (j % 2) * 69,
          y = 136 + Math.floor(j / 2) * 65;
        box(x, y, 61, 52, '#eadfca');
        box(x + 3, y + 3, 55, 42, '#7ca1af');
        disk(x + 43, y + 12, 7, '#f0c57b');
        disk(x + 31, y + 35, 13, '#624d40');
        box(x + 3, y + 34, 55, 11, '#2a695f');
      }
    } else if (kind === 'bikes') {
      bicycle(g, u, i ? '#75dbcc' : '#ffbd4a');
    } else {
      for (let j = 0; j < 2; j++) {
        const x = u + 55 + j * 36,
          y = 176 + j * 49;
        box(x - 44, y - 38, 76, 76, ink[(seed + j) % 7]);
        box(x - 40, y - 34, 56, 4, '#fff7ae');
        disk(x + 12, y, 34, '#1b222c');
        disk(x + 12, y, 29, '#333342');
        disk(x + 12, y, 26, '#232737');
        disk(x + 12, y, 12, ink[(seed + j + 3) % 7]);
        disk(x + 12, y, 3, '#f7ddb4');
      }
    }
    box(u + 2, 264, 147, 44, base);
  }
  for (let j = 0; j < 7; j++) {
    const x = 10 + j * 77;
    box(x, 96, 6, 220, '#3c3935');
    box(x + 1, 96, 1, 212, '#e2c49b');
    if (j % 2 === 0) {
      g.fillStyle = '#e2f3ef1d';
      g.beginPath();
      g.moveTo(x + 7, 110);
      g.lineTo(x + 153, 110);
      g.lineTo(x + 21, 289);
      g.lineTo(x + 7, 289);
      g.fill();
    }
  }
  box(224, 211, 5, 37, '#ccb494');
  box(248, 211, 5, 37, '#ccb494');
  box(0, 304, 480, 15, '#8f7867');
  g.restore();
}

const atlases = new Map();
export function dailyShops(river = false) {
  const shops = river === 'gubu' ? BOULEVARD : river ? RIVER : FACES;
  const plane = signs(960, 1280);
  return {
    face(vertices, id, top = 0, height = 320) {
      plane.face(vertices, [(id % 2) * 480, Math.floor(id / 2) * 320 + top, 480, height]);
    },
    finish(parent, lib, name) {
      const atlas =
        atlases.get(shops) ||
        streetAtlas(960, 1280, (g) => {
          for (const [i, shop] of shops.entries()) {
            g.save();
            g.translate((i % 2) * 480, Math.floor(i / 2) * 320);
            facade(g, shop, i);
            g.restore();
          }
        });
      if (atlas) {
        atlas.userData.shared = true;
        atlases.set(shops, atlas);
      }
      return plane.finish(parent, name, lib, atlas, { day: 0.294, fill: 1.022, cycle: 'arcades' });
    },
  };
}
