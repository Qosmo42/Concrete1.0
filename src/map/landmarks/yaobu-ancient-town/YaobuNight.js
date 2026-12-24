import { signs, streetAtlas, streetFrame } from '../../urban/StreetKit.js';
import { createLightPools, streetMaterial } from '../../urban/StreetLight.js';
import { plantStreetGarden } from '../../urban/StreetGarden.js';

// 只用游戏自己的题字和纹样。每块横匾沿真实柱距排版，一张图集供整片骑楼使用。
const SHOPS = [
  '柳江听雨',
  '三江油茶',
  '螺蛳坊',
  '桂花凉粉',
  '临水茶寮',
  '木棉绣庄',
  '花灯小铺',
  '青瓦书屋',
  '古埠客栈',
  '桐木陶坊',
  '竹编人家',
  '山水画室',
  '云水糖铺',
  '绮罗衣馆',
  '灯影戏社',
  '龙城米粉',
];

function letter(g, x, y, w, h, label, base) {
  g.save();
  g.translate(x, y);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e2b877';
  g.lineWidth = h * 0.021;
  g.strokeRect(5, 4, w - 10, h - 8);
  g.translate(w / 2, h / 2);
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * w * 0.417, 0);
    g.rotate(Math.PI / 4);
    g.strokeRect(-0.08 * h, -0.08 * h, 0.16 * h, 0.16 * h);
    g.restore();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold ' + Math.floor(h * 0.78) + 'px "STKaiti","Kaiti SC","KaiTi","Songti SC",serif';
  g.fillStyle = '#ffdf91';
  [...label].forEach((c, i) =>
    g.fillText(c, ((i + 0.5 - label.length * 0.5) * w * 0.71) / label.length, h * 0.054, (w * 0.71) / label.length)
  );
  g.restore();
}

export function yaobuSignbook() {
  const batch = signs(1024, 512);
  return {
    shop(x, y, z, yaw, width, index) {
      const n = Math.abs(index) % SHOPS.length;
      const p = streetFrame(x, y, z, yaw);
      batch.face(p.face(0, 0, 0.256, width - 0.067, 0.54), [(n % 2) * 512, Math.floor(n / 2) * 64, 512, 64]);
    },
    finish(group, lib) {
      const art = streetAtlas(1024, 512, (g) => {
        SHOPS.forEach((s, i) =>
          letter(
            g,
            (i % 2) * 512,
            Math.floor(i / 2) * 64,
            512,
            64,
            s,
            ['#25364a', '#813526', '#553123', '#214345'][i % 4]
          )
        );
      });
      batch.finish(group, 'YaobuTimberShopPlaques', lib, art, { day: 0.32, fill: 1.75, cycle: 'late' });
    },
  };
}

export function towerPlaques(plates, group, lib) {
  const art = streetAtlas(512, 112, (g) => letter(g, 0, 0, 512, 112, '龙城阁', '#1c3040'));
  plates.finish(group, 'LongchengCalligraphy', lib, art, { day: 0.37, fill: 1.52 });
}

export function paperLight(lib) {
  return streetMaterial(lib, { color: 0xff5434, day: 0.13, fill: 2.84, tint: 0xffefd2, cycle: 'late' });
}

export function warmLanterns(group, lib, name, hangs, pillars, tower = false) {
  const lamps = createLightPools(lib);
  for (const { x, y, z } of hangs) {
    lamps.halo([x, y - 0.424, z], 1.47, 0xff6932, 0.41);
    lamps.pool([x, y - 3.31, z], 2.57, 2.68, 0xff8642, 0.24);
  }
  for (const { x, y, z, rotY } of pillars) {
    lamps.halo(
      [x + (tower ? 0 : 0.68 * Math.cos(rotY)), y + 3.22, z - (tower ? 0 : 0.68 * Math.sin(rotY))],
      1.64,
      0xff8334,
      0.53
    );
    lamps.pool([x, y + (tower ? 0.046 : 0.194), z], 4.7, 4.8, 0xff984e, 0.35);
  }
  lamps.finish(group, name + 'Pools');
}

// 沿用现场树池和原落位，树干参与静态碰撞，风动冠层在树干上方。
export function yaobuTrees(group, lib, name, rows, tower = false) {
  const sites = rows.map(({ x, y, z, sx }, i) => ({
    x,
    y,
    z,
    sx: sx * 0.89,
    sy: sx * 0.9,
    sz: sx * 0.89,
    raise: 0.18,
    bias: tower ? 0.031 : 0.19,
    shade: 0.28,
    species: i % 3 ? 'banyan' : 'camphor',
  }));
  plantStreetGarden({ lib }, group, group, name, sites);
}
