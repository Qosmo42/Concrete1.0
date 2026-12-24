import { DISTRICT_NAMES } from '../../game/CityNotes.js';
import * as THREE from 'three';
import { assetUrl } from '../../engine/AssetUrl.js';
import { BRIDGE_PAVILIONS, PAVILION_DECK, pavilionCore } from '../landmarks/diwang-wuxing/BridgePavilions.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { signs, streetParts, streetFrame, lantern, streetAtlas } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { paintRiverMural } from './RiverMural.js';
import { streetCameraBox } from './StreetCamera.js';

const DECK = PAVILION_DECK + 0.05;
const PHOTOS = [
  ['hill', '守一场日落'],
  ['port', '江边吹吹风'],
  ['star', '红星下的吉他'],
  ['old', '灯笼下的影子'],
  ['lane', '穿过晾衣巷'],
  ['bay', '楼下的街坊'],
  ['food', '末班车与夜宵'],
  ['park', '荷塘边的清晨'],
  ['east', '坐接驳车去看书'],
];
const W = 1536,
  H = 1392,
  row = 368,
  col = 512;
const paper = '#fff1d3',
  ink = '#16353a';
const imageRect = (i) => [(i % 3) * col, Math.floor(i / 3) * row, col, row];

// 暂时没有网络时，每幅仍有独立题名、颜色和山水剪影。展板在首次可见时才读取柳州手记里的本地游戏截图。
function base(ctx) {
  const panel = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  ctx.textAlign = 'left';
  for (const [i, [id, caption]] of PHOTOS.entries()) {
    const place = DISTRICT_NAMES[id];
    const [x, y] = imageRect(i);
    ctx.save();
    ctx.translate(x, y);
    panel(0, 0, col, row, paper);
    panel(12, 12, 488, 282, ['#9cc9b8', '#f0a67a', '#88a3ba', '#a44948'][i % 4]);
    ctx.fillStyle = '#fce89e';
    ctx.beginPath();
    ctx.arc(368 - 27 * (i % 5), 104, 53, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#204e54';
    ctx.beginPath();
    ctx.moveTo(12, 246);
    for (let b = 0; b < 4; b++)
      ctx.bezierCurveTo(74 + 122 * b, 222, 60 + 122 * b, 20 + ((b + i * 3) % 4) * 37, 134 + 122 * b, 241);
    ctx.lineTo(500, 294);
    ctx.lineTo(12, 294);
    ctx.fill();
    ctx.font = 'bold 32px "PingFang SC", sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(place, 18, 341);
    ctx.textAlign = 'right';
    ctx.font = '24px "PingFang SC", sans-serif';
    ctx.fillText(caption, 480, 338);
    ctx.restore();
  }
  const y = 3 * row;
  panel(0, y, W, H - y, ink);
  const ochre = '#ffab66';
  for (const a of [-1, 1]) {
    ctx.save();
    ctx.translate(a < 0 ? 0 : W, y + 20);
    ctx.scale(-a, 1);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#457574', '#589b8a', '#306060'][i];
      ctx.beginPath();
      ctx.moveTo(i * 93, 253);
      ctx.bezierCurveTo(28 + i * 93, 164, 37 + i * 101, -4 + i * 42, 134 + i * 101, 253);
      ctx.fill();
    }
    for (let i = 0; i < 4; i++) panel(0, 206 + i * 16, 384 - i * 42, 5, ochre);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = paper;
  ctx.font = '900 128px "Songti SC",serif';
  ctx.fillText('桥上看柳州', 768, y + 153);
  ctx.font = 'bold 40px "PingFang SC",sans-serif';
  ctx.fillStyle = ochre;
  ctx.fillText('九 幅 城 市 小 景    /    两 侧 观 展', 768, y + 230);
}

function hangPosters(parent, lib, cards) {
  if (typeof document === 'undefined') return;
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 });
  const display = cards.finish(parent, 'SquareFootbridgePosters', lib, tex, { fill: 1.14, day: 0.624, tint: 0xfffff4 });
  let disposed = false;
  tex.addEventListener('dispose', () => {
    disposed = true;
  });
  display.onBeforeRender = () => {
    display.onBeforeRender = () => {};
    const sheet = createScaledCanvas2D(W, H);
    if (!sheet || disposed) {
      display.visible = false;
      return;
    }
    const { canvas, ctx } = sheet;
    base(ctx);
    tex.image = canvas;
    tex.needsUpdate = true;
    // 先给出可读的图文，等各张成功或失败后统一更新一次纹理。
    const loads = PHOTOS.map(([area], i) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.src = assetUrl('/public/textures/notebook/' + area + '.webp');
      return img.decode().then(() => {
        if (disposed) return;
        const [x, y] = imageRect(i);
        const aspect = 488 / 282,
          w = Math.min(img.width, img.height * aspect),
          h = w / aspect;
        ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, x + 12, y + 12, 488, 282);
      });
    });
    Promise.allSettled(loads).then((results) => {
      if (disposed) return;
      display.userData.loadedPrints = results.filter((r) => r.status === 'fulfilled').length;
      tex.needsUpdate = true;
    });
  };
}

export function addSquareGallery(ctx) {
  // 静态海报、挂灯与木窗均贴现有亭体内侧。桥下行车净空与南北台阶保持原值。
  const { lib } = ctx;
  const far = ctx.zone('SquareExhibition', -551.5, -738, 465, 308);
  const near = ctx.zone('SquareGallery', -551.5, -738, 157, 108);
  const signsAt = signs(W, H),
    wood = streetParts(),
    lights = streetParts(),
    pools = createLightPools(lib);
  for (const [i, [x, z, w, d, yaw]] of BRIDGE_PAVILIONS.entries()) {
    const { coreW, coreD } = pavilionCore(w, d);
    const axis = streetFrame(x, DECK, z, yaw);
    streetCameraBox(lib, x, DECK, z, yaw, coreW, 3.25, coreD);
    const entrance = i === 4,
      dir = i < 2 ? 1 : -1;
    const [a, , b] = entrance ? [x, 0, z] : axis((dir * coreW) / 2, 0, 0);
    const q = streetFrame(a, DECK, b, entrance ? 0 : yaw + (dir * Math.PI) / 2);
    const coral = wood(0xbe4138),
      trim = wood(0xc88b55),
      edge = lights(0xffcf70);
    const width = entrance ? coreW : coreD;
    if (!entrance) {
      for (const side of [-1, 1]) {
        const [endX, , endZ] = axis(0, 0, side * coreD * 0.5);
        const end = streetFrame(endX, DECK, endZ, yaw + (side === 1 ? 0 : Math.PI));
        end.box(wood(0x54342a), 0, 1.79, 0.048, coreW - 0.09, 2.902, 0.086);
        const n = Math.ceil(coreW / 0.23);
        for (let k = 0; k < n; k++)
          end.box(trim, ((k - (n - 1) / 2) * (coreW - 0.22)) / n, 1.741, 0.129, 0.114, 2.897, 0.083);
        end.box(edge, 0, 3.149, 0.146, coreW, 0.049, 0.081);
      }
    }
    const face = entrance ? coreD / 2 : 0;
    q.box(coral, 0, 3.52, face + 1.061, width + 2.03, 0.351, 0.165);
    q.box(edge, 0, 3.262, face + 0.994, width + 2.23, 0.091, 0.198);
    q.box(trim, 0, 0.37, face + 0.068, width, 0.233, 0.097);
    for (let i = 0; i < 4; i++) q.box(wood(0x734636), 0, 0.49 + i * 0.077, face + 0.05, width, 0.043, 0.07);
    if (entrance) {
      q.box(wood(0x96613d), 0, 1.93, face + 0.036, 11.13, 2.16, 0.107);
      signsAt.face(q.face(0, 1.93, face + 0.101, 10.877, 2.015), [0, 3 * row, W, H - 3 * row]);
      for (const u of [-4.43, 0, 4.43]) {
        q.box(trim, u, 1.917, -face - 0.064, 3.384, 2.433, 0.128);
        signsAt.face(
          streetFrame(x + u, DECK, z, Math.PI).face(0, 1.917, face + 0.134, 3.267, 2.31),
          imageRect(u === 0 ? 8 : u < 0 ? 0 : 7)
        );
      }
    } else {
      for (const dir of [-1, 1]) {
        const at = dir * d * 0.24;
        const posterW = d > 12 ? 3.586 : 3.125;
        q.box(trim, at, 1.924, 0.036, posterW + 0.141, 2.421, 0.105);
        signsAt.face(q.face(at, 1.924, 0.099, posterW, 2.297), imageRect(i * 2 + (dir === 1 ? 1 : 0)));
        for (let k = 0; k < 6; k++)
          q.box(wood(0xc88249), at + dir * (posterW * 0.5 + 0.168 + 0.087 * k), 1.968, 0.062, 0.058, 2.315, 0.091);
      }
    }
    for (const j of [-1, 1]) {
      const u = j * (width * 0.5 - 0.39);
      lantern(wood, lights, q(u, 3.25, face + 0.776), 0.854, 0xeb492c);
      pools.halo(q(u, 2.882, face + 0.814), 1.23, 0xff8237, 0.341);
      pools.pool(q(u, 0.097, face + 0.92), 2.75, 2.24, 0xffbf64, 0.235, q.yaw);
    }
  }
  hangPosters(near, lib, signsAt);
  addSquarePrints(far, lib);
  wood.finish(far, 'BridgeGalleryJoinery', lib, { day: 0.215, fill: 0.49 });
  lights.finish(far, 'GalleryLampStrip', lib, { day: 0.318, fill: 2.15 });
  pools.finish(near, 'GalleryLampHalo');
}

// 步步高灯箱内的四色版画，南侧以同一图集的江景为底，保留原有动态覆层的位置。
function addSquarePrints(parent, lib) {
  const size = 288,
    height = 404,
    prints = signs(size * 4, height + 576);
  const art = streetAtlas(size * 4, height + 576, (g) => {
    g.save();
    g.translate(0, height);
    g.scale(0.6, 0.6);
    paintRiverMural(g, '人民广场    ·    LIUZHOU');
    g.restore();
    const designs = [
      ['山', '#204149', '#9dd2a7'],
      ['水', '#cc4c32', '#ffd084'],
      ['花', '#8e2e4a', '#ffb7af'],
      ['桥', '#334877', '#76c5d6'],
    ];
    for (const [i, [letter, bg, accent]] of designs.entries()) {
      g.save();
      g.translate(i * size, 0);
      g.fillStyle = bg;
      g.fillRect(0, 0, size, height);
      g.fillStyle = accent;
      g.beginPath();
      g.arc(209, 253, 56, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = paper;
      g.textAlign = 'center';
      g.font = 'bold 22px "PingFang SC",sans-serif';
      g.fillText('桥 上 看 柳 州', 144, 48);
      g.font = '900 134px "Songti SC",serif';
      g.fillText(letter, 144, 192);
      g.strokeStyle = paper;
      g.lineWidth = 4;
      for (let j = 1; j <= 7; j++) {
        const base = 302 + j * 12;
        g.beginPath();
        g.moveTo(11, base);
        if (i === 3) {
          for (let k = 0; k < 3; k++) g.quadraticCurveTo(k * 89 + 55, base - 120, 99 + k * 89, base);
        } else g.bezierCurveTo(55, base - (i === 1 ? 82 : 260) + j * 9, 95, base + 59, 276, base - 27);
        g.stroke();
      }
      g.restore();
    }
  });
  for (const [i, x, w, h] of [
    [0, -683.5, 9.2, 18.8],
    [1, -671.5, 10.2, 18.8],
    [2, -659, 10.4, 18.8],
  ]) {
    prints.face(streetFrame(x, (7 + h) * 0.5 - 2.2, -774.16).face(0, 0, 0, w - 0.791, h - 7.791), [
      i * size,
      0,
      size,
      height,
    ]);
  }
  for (const [i, z] of [
    [3, -809],
    [1, -821],
    [0, -833],
  ]) {
    prints.face(streetFrame(-727.741, 10.3, z, -Math.PI / 2).face(0, 0, 0, 6.431, 9.823), [i * size, 0, size, height]);
  }
  prints.face(streetFrame(-622, 11.3, -774.278).face(0, 0, 0, 23.174, 10.556), [0, height, 1152, 576]);
  prints.finish(parent, 'BridgeExhibitionPrints', lib, art, { day: 0.441, fill: 1.35 });
}
