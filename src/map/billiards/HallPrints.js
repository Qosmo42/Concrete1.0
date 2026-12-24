import { PASS_PRICE } from '../../game/TableRules.js';
import { colors, letter, surface, prototypeFor, prints, mesh } from './PoolKit.js';

function rug(ctx, w, h, club) {
  const { dark, tint } = colors(club);
  ctx.scale(w / 26, h / 37);
  ctx.translate(13, 18.5);
  // Stagger the board joints. Fine horizontal grain and darker perimeter inlay.
  ctx.fillStyle = '#1b181a';
  ctx.fillRect(-13, -18.5, 26, 37);
  let seed = 318;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = -52; i < 52; i++) {
    const x = i * 0.25;
    for (let y = -18.5 - random() * 2.6; y < 18.5; y += 2.6) {
      ctx.fillStyle = ['#614136', '#674439', '#6a4939', '#5e3d34', '#684737'][Math.floor(random() * 5)];
      ctx.fillRect(x, y, 0.241, 2.589);
      ctx.fillStyle = 'rgba(24,15,12,.13)';
      for (let k = 0; k < 4; k++) ctx.fillRect(x + random() * 0.233, y + random(), 0.009, 1.06);
    }
  }
  function runner(x, z, a, b) {
    ctx.fillStyle = dark;
    ctx.fillRect(x - a / 2, z - b / 2, a, b);
    for (const offset of [0.093, 0.147]) {
      ctx.strokeStyle = offset < 0.1 ? '#b48c50' : tint;
      ctx.lineWidth = 0.016;
      ctx.strokeRect(x - a / 2 + offset, z - b / 2 + offset, a - offset * 2, b - offset * 2);
    }
  }
  function shade(x, z, a, b, color) {
    ctx.save();
    ctx.translate(x, z);
    ctx.scale(a, b);
    const g = ctx.createRadialGradient(0, 0, 0.07, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  runner(0, 0, 2.93, 37);
  for (let i = -46; i <= 46; i++) {
    ctx.save();
    ctx.translate(0, i * 0.4);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(175,235,218,.065)';
    ctx.lineWidth = 0.021;
    ctx.strokeRect(-0.63, -0.63, 1.26, 1.26);
    ctx.restore();
  }
  for (const { lx: x, lz: z } of club.tables) {
    shade(x, z, 3.51, 3.88, '#ffc27955');
    runner(x, z, 3.45, 4.93);
    shade(x, z, 1.56, 2.46, '#060d1cee');
    for (const s of [-1, 1]) for (const t of [-1, 1]) shade(x + s * 0.67, z + t * 1.32, 0.55, 0.57, '#050d19d9');
  }
  for (const s of [-1, 1]) {
    for (let k = -4; k <= 4; k++) shade(12.95 * s, k * 4.26, 2.62, 4.35, '#090a17c9');
    for (let k = -3; k <= 3; k++) shade(k * 4.24, s * 18.3, 4.88, 2, '#090a17da');
  }
}

function signs(c, h) {
  const { title, tint, dark } = colors(h);
  c.fillStyle = dark;
  c.fillRect(0, 0, 1024, 1024);
  const cream = '#fff2cd',
    gold = '#ffd790';
  for (let i = 0; i < h.tables.length; i++) {
    const x = (i % 5) * 204 + 102,
      y = Math.floor(i / 5) * 128 + 64;
    c.fillStyle = gold;
    c.fillRect(x - 91, y - 39, 5, 78);
    c.fillRect(x + 86, y - 39, 5, 78);
    letter(c, h.tables[i].n, x, y + 8, 111, cream, 153);
  }
  letter(c, h.name.split('').join(' '), 512, 601, 130, cream, 845);
  letter(c, title + '    /    L I U Z H O U     B I L L I A R D S', 512, 696, 32, tint, 826);
  c.fillStyle = tint;
  c.fillRect(28, 590, 77, 7);
  c.fillRect(919, 590, 77, 7);
  letter(c, '出 口    /    EXIT', 256, 797, 64, cream, 455);
  letter(c, h.road, 256, 913, 64, tint, 447);
  letter(c, '五店通票', 764, 789, 63, cream, 425);
  letter(c, `${PASS_PRICE} 柳币  /  1 小时`, 764, 859, 47, gold, 444);
  letter(c, '靠近球桌开台  ·  观战免费', 765, 921, 34, tint, 472);
}

export const floorArt = (h) => surface(1536, 2048, (c, w, d) => rug(c, w, d, h));
export const signArt = (h) => surface(1024, 1024, (c) => signs(c, h));

export function installPrints(parent, h, art) {
  const labels = prototypeFor('labels:geometry', () => {
    const { panel, build } = prints(1024, 1024);
    for (const [i, { lx, lz }] of h.tables.entries()) {
      const x = (i % 5) * 204,
        y = Math.floor(i / 5) * 128;
      for (const s of [-1, 1]) {
        panel(x, y, 204, 128, lx, 3.302, lz + s * 1.206, 0.736, 0.422, s > 0 ? 0 : Math.PI);
        panel(x, y, 204, 128, lx + s * 0.595, 3.284, lz, 0.696, 0.391, (s * Math.PI) / 2);
        panel(x, y, 204, 128, lx, 0.723, lz + s * 1.613, 0.174, 0.109, s > 0 ? 0 : Math.PI);
      }
    }
    panel(0, 513, 1024, 219, 0, 3.21, -18.052, 8.55, 1.78);
    panel(0, 736, 509, 117, 0, 3.21, 18.087, 2.61, 0.582, Math.PI);
    panel(0, 858, 509, 115, 0, 2.207, 18.067, 1.81, 0.397, Math.PI);
    for (const s of [-1, 1]) panel(515, 737, 503, 224, s * 3.5, 1.805, 18.117, 2.76, 1.227, Math.PI);
    return build();
  });
  mesh(parent, labels, art, 'PoolRoomLettering');
}
