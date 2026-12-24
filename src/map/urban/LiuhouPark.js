import { addLiuhouClearing } from './LiuhouClearing.js';
import { getLiuhou } from './LiuhouPlan.js';
import { signs, streetAtlas, streetParts, streetFrame, lantern } from './StreetKit.js';
import { shadedGrove } from './StreetGarden.js';
import { streetCameraBox } from './StreetCamera.js';
import { createLightPools } from './StreetLight.js';
import { gardenBridge } from './LiuhouBridge.js';

function plaque(g) {
  g.fillStyle = '#172b28';
  g.fillRect(0, 0, 592, 128);
  g.strokeStyle = '#eebb67';
  g.lineWidth = 4;
  g.strokeRect(6, 6, 580, 116);
  g.lineWidth = 1.6;
  g.strokeRect(14, 14, 564, 100);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 83px Kaiti SC,STKaiti,KaiTi,serif';
  g.fillStyle = '#ffdf96';
  [...'柳侯公园'].forEach((s, i) => g.fillText(s, 123 + i * 112, 70));
  for (const x of [30, 562]) {
    g.save();
    g.translate(x, 64);
    g.rotate(0.7854);
    g.fillRect(-6, -6, 12, 12);
    g.restore();
  }
}

function dressGates(ctx, gates) {
  const { lib } = ctx,
    lights = createLightPools(lib);
  const frame = streetParts(),
    lit = streetParts(),
    captions = signs(592, 128);
  const landings = ctx.zone('LiuhouGates', -35, -345, 427, 323);
  const tile = frame(0x323d42),
    wood = frame(0x813421),
    ornament = frame(0x2a6360);
  const rim = frame(0xc79451),
    ember = lit(0xffb448);
  for (const { x, y, z, yaw, main } of gates) {
    const p = streetFrame(x, y, z, yaw);
    const span = main ? 9.5 : 6.8,
      half = span * 0.5,
      h = main ? 4.8 : 3.9;
    const end = half + 1.221,
      ridge = end - 0.777;
    const bw = main ? 4.82 : 4.04,
      bh = bw / 4.625;
    streetCameraBox(lib, ...p(0, h - 0.643), yaw, span + 2.4, 2.61, 2.59);
    p.box(wood, 0, h - 0.166, 0, span + 1.51, 0.659, 0.777);
    p.box(ornament, 0, h + 0.33, 0, span + 0.42, 0.43, 0.576);
    p.box(tile, 0, h + 0.474, 0, span + 2.56, 0.192, 2.461);
    p.box(wood, 0, h + 0.019, 0, bw + 0.192, bh + 0.162, 1.196);
    p.box(tile, 0, h + 1.822, 0, 2 * ridge + 0.832, 0.176, 0.261);
    p.box(ornament, 0, h + 0.131, 0, span + 1.674, 0.087, 0.853);
    for (const side of [-1, 1]) {
      const post = side * half;
      for (const [r, v, H, c] of [
        [0.351, 1.04, 0.178, ornament],
        [0.31, 1.19, h - 1.77, wood],
        [0.329, 1.27, 0.062, rim],
        [0.33, h - 1.14, 0.076, rim],
        [0.378, h - 0.877, 0.28, wood],
      ]) {
        c.pushCylinder(...p(post, v), r, r, H, 12);
      }
      for (let i = 0; i < 3; i++) {
        p.box(i % 2 ? wood : ornament, post, h - 0.831 + i * 0.141, 0, 0.854 + i * 0.467, 0.158, 0.689 - i * 0.062);
        p.box(i % 2 ? ornament : wood, post, h - 0.271 + i * 0.25, 0, 0.337 + i * 0.117, 0.238, 1.26 + i * 0.43);
      }
      for (const a of [-1, 1]) {
        wood.pushTube(p(post, h - 1.67, 0), p(post + a * 1.222, h - 0.404, 0), 0.127, 8);
        rim.pushTube(p(post, h - 1.38, 0.077), p(post + a * 1.02, h - 0.404, 0.077), 0.042, 7);
        p.box(rim, post, h - 0.612, a * 0.396, 1.398, 0.062, 0.11);
      }
      const q = side === 1 ? p : streetFrame(x, y, z, yaw + Math.PI);
      captions.face(q.face(0, h + 0.019, 0.609, bw, bh));
      // 脊瓦与逐渐上挑的翼角。檐下挑灯向两边错开，正面能读到匾额。
      for (let i = 0; i < 2 * ridge; i += 0.251) {
        const u = i - ridge;
        tile.pushTube(p(u, h + 1.814, 0.017 * side), p(u, h + 0.547, 1.213 * side), 0.053, 6);
      }
      p.box(rim, 0, h + 0.386, side * 1.104, 2 * end, 0.042, 0.096);
      for (const a of [-1, 1]) {
        tile.pushTube(p(end * a, h + 0.592, side * 1.203), p(ridge * a, h + 1.823, 0), 0.107, 7);
        tile.pushTube(
          p((end - 0.647) * a, h + 0.551, side * 1.148),
          p((end + 0.34) * a, h + 0.913, side * 1.347),
          0.092,
          7
        );
        ember.pushCylinder(...p((end + 0.341) * a, h + 0.866, side * 1.343), 0.088, 0.043, 0.188, 6);
        tile.pushTube(p(ridge * a, h + 1.823), p((ridge + 0.616) * a, h + 2.131), 0.132, 7);
        const u = a * (half - 0.797);
        lantern(frame, lit, p(u, h - 0.402, side * 0.914), main ? 1.243 : 0.957, 0xe54821, 12);
        lights.halo(p(u, h - 0.953, side * 0.934), 1.269, 0xff9636, 0.197);
      }
      lights.pool(p(side * (half - 0.8), 0.12), 4.72, 4.1, 0xffb95e, 0.372, yaw);
    }
  }
  frame.finish(
    landings,
    'LiuhouTimber',
    lib,
    { day: 0.169, fill: 0.326 },
    { obstacle: true, thin: true, shadow: true }
  );
  lit.finish(landings, 'LiuhouDoorLights', lib, { day: 0.41, fill: 1.934 });
  captions.finish(landings, 'LiuhouName', lib, streetAtlas(592, 128, plaque), { day: 0.51, fill: 1.134 });
  lights.finish(landings, 'LiuhouGatesLight');
}

function shelter(ctx, canopy) {
  // 北段树冠留在后景。林内不启动几百个实时投影，只在近处画贴地的树荫。
  for (const north of [true, false]) {
    const z = north ? -636 : -342,
      name = north ? 'LiuhouHill' : 'LiuhouGarden';
    const wide = ctx.zone(name + 'Groves', -91, z, 737, 535);
    const near = ctx.zone(name + 'Shade', -91, z, 419, 318);
    const trees = canopy.filter((t) => t.z < -493 === north);
    shadedGrove(ctx, wide, near, name, trees);
  }
}

export function addLiuhouPark(ctx) {
  const park = getLiuhou(ctx.mapCtx);
  if (!park) return;
  dressGates(ctx, park.gates);
  shelter(ctx, park.canopy);
  const wide = ctx.zone('LiuhouPond', -66, -316, 390, 286);
  const near = ctx.zone('LiuhouLotusRaft', -66, -316, 136, 92);
  gardenBridge(ctx, wide, near);
  addLiuhouClearing(ctx);
}
