import { streetFrame, signs, streetAtlas } from './StreetKit.js';
import { dailyShops } from './DailyShops.js';
import { YUFENG_FRONTAGES } from './GubuStreetPlan.js';
import { streetCameraBox } from './StreetCamera.js';
import { createLightPools } from './StreetLight.js';

const RUST = 0xa33926,
  JADE = 0x2a7062,
  IVORY = 0xffedc8,
  STEEL = 0x283842,
  AMBER = 0xde954a;
const colors = [RUST, 0x26465c, JADE, 0xc46828, 0x53363f, JADE, 0x36607f, 0x8c4e61];
function windowBay(ctx, { solid, trim, bulbs, pools }, stores, p, w, id) {
  const color = colors[id];
  // 橱窗的下端随街坡走，上沿与雨棚仍保持水平。
  const threshold = (u) => {
    const [x, y, z] = p(u, 0, 0.967);
    return ctx.surface(x, z) - y + 0.109;
  };
  const a = w / 2 - 0.09;
  const left = threshold(-a),
    right = threshold(a);
  const toe = Math.min(left, right) - 0.566;
  p.box(solid(STEEL), 0, (4.17 + toe) / 2, 0.032, w, 4.17 - toe, 0.224);
  stores.face([p(-a, left, 0.163), p(a, right, 0.163), p(a, 3.045, 0.163), p(-a, 3.045, 0.163)], id, 92, 228);
  p.box(trim(color), 0, 3.654, 1.784, w - 0.127, 1.048, 0.276);
  stores.face(p.face(0, 3.656, 1.934, w - 0.213, 1.032), id, 0, 92);
  for (const sign of [-1, 1]) {
    p.box(solid(color), sign * (w * 0.5 - 0.064), (4.21 + toe) * 0.5, 0.146, 0.217, 4.21 - toe, 0.288);
    const b = left + (right - left) * (0.5 + sign * 0.165);
    p.box(trim(IVORY), sign * w * 0.165, (3.04 + b) * 0.5, 0.185, 0.077, 3.04 - b, 0.085);
  }
  trim(AMBER).pushStrut(p(-a, left, 0.181), p(a, right, 0.181), 0.163, 0.183);
  for (const u of [-0.32, 0.32]) p.box(trim(STEEL), w * u, 3.764, 0.97, 0.114, 0.134, 1.547);
  p.box(trim(color), 0, 3.095, 0.991, w, 0.124, 1.768);
  p.box(trim(color), 0, 2.955, 1.831, w, 0.241, 0.115);
  p.box(bulbs(IVORY), 0, 2.978, 1.182, w - 0.258, 0.085, 0.124);
  p.box(bulbs(AMBER), 0, 4.151, 1.972, w - 0.122, 0.061, 0.082);
  if (id % 2) for (let i = -4; i <= 4; i++) p.box(trim(IVORY), (w * i) / 9, 2.946, 1.895, 0.185, 0.218, 0.042);
  pools.pool(p(0, Math.min(0.063, (left + right) * 0.5 - 0.031), 1.24), w * 0.731, 3.47, 0xffb96a, 0.201, p.yaw);
  streetCameraBox(ctx.lib, ...p(0, -0.24, 0.139), p.yaw, w, 4.512, 0.538);
  streetCameraBox(ctx.lib, ...p(0, 2.864, 1.003), p.yaw, w, 1.31, 1.852);
}

function wallText(g) {
  for (const [i, road] of ['鱼峰路', '飞鹅路'].entries()) {
    const y = i * 224;
    g.fillStyle = '#8b2b20';
    g.fillRect(0, y, 768, 224);
    g.fillStyle = '#fbde96';
    g.fillRect(12, y + 9, 744, 5);
    g.fillRect(12, y + 210, 744, 5);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 103px "PingFang SC",sans-serif';
    g.fillText('谷 埠 街', 384, y + 87);
    g.font = '700 38px "PingFang SC",sans-serif';
    g.fillText(road + '    ·    国 际 商 城', 384, y + 172);
  }
}

function towerCorner({ trim, upper, bulbs }, letters, frame, w, n) {
  frame.box(trim(RUST), 0, 8.33, 0.183, w, 6.954, 0.462);
  upper.face(frame, w - 0.62, 2.71, Math.ceil(w / 2.77), 1, n, 0.457, 5.03);
  frame.box(trim(0x5a2d29), 0, 9.671, 0.416, w - 0.082, 3.92, 0.366);
  letters.face(frame.face(0, 9.681, 0.62, Math.min(13.62, w - 0.352), 3.81), [0, n * 224, 768, 224]);
  for (const s of [-1, 1]) {
    frame.box(trim(IVORY), s * (w / 2 - 0.129), 8.265, 0.54, 0.234, 6.84, 0.21);
    frame.box(bulbs(0xffd678), s * (w / 2 - 0.136), 8.277, 0.678, 0.114, 6.76, 0.083);
  }
}

export function addBoulevardShops(ctx, kits, wide, snackShop) {
  const stores = dailyShops('gubu'),
    letters = signs(768, 448);
  const near = ctx.zone('YufengWindows', -692, 1001, 286, 217);
  const pools = createLightPools(ctx.lib),
    front = { ...kits, pools };
  let shopId = 1,
    bend = 0;
  for (const axis of YUFENG_FRONTAGES) {
    const step = axis.length / axis.bays;
    for (let j = 0; j < axis.bays; j++) {
      const [x, z] = axis.point((j + 0.5) * step, 0);
      const y = ctx.mapCtx.sampleHeight(x, z);
      const p = streetFrame(x, y, z, axis.yaw);
      p.box(kits.bulbs(IVORY), 0, 4.765, 2.199, step - 0.31, 0.166, 0.121);
      p.box(kits.bulbs(0xffb053), 0, 12.082, 0.611, step - 0.112, 0.136, 0.112);
      if (axis.corner) towerCorner(kits, letters, p, step, bend++);
      else if ((axis.bays - 1 - j) % 3 !== 0) {
        kits.upper.face(p, step - 0.617, 5.632, Math.round(step / 3.84), 2, j, 0.251, 5.23);
        p.box(kits.trim(IVORY), 0, 8, 0.311, step - 0.267, 0.326, 0.266);
        p.box(kits.trim(STEEL), 0, 10.849, 0.34, step, 0.411, 0.447);
        for (const s of [-1, 1]) p.box(kits.trim(RUST), step * 0.485 * s, 8.137, 0.234, 0.78, 6.31, 0.573);
      }
      // 陡坡段店内标高分档。填实招牌与深色檐口之间的阴影。
      p.box(kits.trim(STEEL), 0, 3.789, 0.278, step - 0.382, 1.337, 0.072);
      const n = Math.max(2, Math.round(step / (j % 5 === 3 ? 10.7 : 8.67)));
      const gap = 1.18,
        w = (step - gap) / n;
      for (let k = 0; k < n; k++) {
        const u = j * step + gap * 0.5 + (k + 0.5) * w;
        const [a, b] = axis.point(u, 0.324);
        const h = ctx.surface(...axis.point(u, 0.88));
        const floor = Math.max(y - 0.18, Math.min(y + 0.249, h));
        const frame = streetFrame(a, floor, b, axis.yaw);
        const rise = Math.abs(
          ctx.surface(...axis.point(u + w * 0.47, 0.976)) - ctx.surface(...axis.point(u - w * 0.47, 0.976))
        );
        if ((shopId + j) % 3 === 1 && !axis.corner && rise < 0.26 && Math.abs(floor - h) < 0.18) {
          snackShop(ctx, front, frame, w, (shopId * 3 + j) % 8, false);
        } else {
          windowBay(ctx, front, stores, frame, w, (shopId * 3 + 5) % 8);
        }
        shopId++;
      }
    }
  }
  stores.finish(wide, ctx.lib, 'YufengStreetSigns');
  letters.finish(wide, 'YufengMallCorner', ctx.lib, streetAtlas(768, 448, wallText), { fill: 1.621, cycle: 'late' });
  pools.finish(near, 'YufengMallGlow');
}
