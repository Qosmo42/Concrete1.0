import { dailyShops } from './DailyShops.js';
import { Group } from 'three';
import { streetFrame, streetParts, streetAtlas, signs } from './StreetKit.js';
import { streetUniforms } from '../../game/CityRhythm.js';
import { apartmentWindows } from './ApartmentWindows.js';
import { streetCameraBox } from './StreetCamera.js';
import { addBalcony } from './ShophouseBalconies.js';
import { mountFlowerSprays } from './BlossomBorder.js';
import { plantRoom, waterCistern, solarArray, roofBorder, coolingBank } from './RoofKit.js';
import { shopWindows } from './ShopWindows.js';
import { createLightPools } from './StreetLight.js';

const CLAY = 0xc25c3a,
  BROWN = 0x784531,
  LINEN = 0xe0dac1,
  GREY = 0x798791,
  PALE = 0xf7ead2;
const SHADES = [0x245752, 0x833a28, 0x537784, 0x9e4c37, 0xc37449, 0x41535a, 0x547068, 0xbf5230];

// 以长边为正面，半坡双面屋脊，屋檐和山墙小窗沿着瓦面法线落位。
function pitchedRoof({ trim, body, roof }, p, w, d, id, sheet) {
  const h = d * (sheet ? 0.148 : 0.239),
    a = w * 0.5 + 0.4,
    b = d * 0.5 + 0.381;
  const tile = roof(sheet ? (id % 2 ? 0x538ead : 0x397c9c) : id % 2 ? CLAY : 0xac472f);
  const eaves = roof(sheet ? 0x435764 : BROWN),
    frame = trim(0xe8ddc8);
  p.box(eaves, 0, 0.12, 0, 2 * a, 0.247, 2 * b);
  const ridge = h + 0.21;
  for (const s of [-1, 1]) {
    const q = streetFrame(...p(0, 0, 0), p.yaw + (s < 0 ? Math.PI : 0));
    tile.pushQuad(q(-a, ridge, 0), q(a, ridge, 0), q(a, 0.221, b), q(-a, 0.221, b), [0, 1, 0]);
    body(LINEN).pushTri(q(w * 0.5, 0.211, -b), q(w * 0.5, 0.211, b), q(w * 0.5, ridge, 0), [
      Math.cos(q.yaw),
      0,
      -Math.sin(q.yaw),
    ]);
    for (const k of [-1, 1]) frame.pushTube(q(a, 0.289, b * k), q(a, ridge + 0.086, 0), 0.126, 6);
    if (sheet) {
      // 蓝铁皮棚向两侧排水，压缝沿坡面延伸到檐口。
      const strips = Math.ceil(w / 0.956);
      for (let j = 0; j <= strips; j++) {
        const x = w * (j / strips - 0.5);
        const u = q(x, ridge + 0.032, 0.01),
          v = q(x, 0.247, b);
        trim(0x77aeb8).pushQuad(u, q(x + 0.057, ridge + 0.032, 0.01), q(x + 0.057, 0.247, b), v, [0, 1, 0]);
      }
      q.box(frame, 0, 0.23, b, w + 0.942, 0.14, 0.079);
      continue;
    }
    const bays = Math.max(2, Math.round(w / 7.42));
    for (let i = 0; i < bays; i++) {
      const u = ((i - (bays - 1) * 0.5) * (w - 4.2)) / bays;
      const v = b * 0.76,
        y = 0.21 + h * 0.24;
      q.box(frame, u, y + 0.41, v - 0.852, 1.856, 1.31, 1.822);
      q.box(trim(0x567583), u, y + 0.516, v + 0.086, 1.235, 0.801, 0.113);
      q.box(frame, u, y + 0.53, v + 0.149, 0.093, 0.831, 0.059);
      q.box(trim(BROWN), u, y + 1.108, v - 0.887, 2.37, 0.217, 2.294);
      q.box(trim(0x844833), u, y + 1.263, v - 0.901, 2.301, 0.118, 2.299);
    }
    for (let k = 1; k < 18; k++) {
      const t = k / 18;
      q.box(trim(0xa64529), 0, ridge + 0.016 - (h - 0.011) * t, b * t, w + 0.71, 0.044, 0.108);
    }
  }
  p.box(roof(sheet ? 0xbad1cd : 0xd07347), 0, ridge + 0.078, 0, w + 1.15, 0.216, 0.32);
}

// 让贴街的商铺各自找地面。相邻门面用短台基消化坡度，不在坡底出现悬空招牌。
function groundShops(state, lot, q, w, front, side) {
  const { ctx, shops, baseTrim, trim, lights } = state;
  const { id, style, base } = lot;
  const market = style === 'market' || style === 'mall';
  const n = Math.max(1, Math.round(w / 6.942)),
    pitch = (w - 0.63) / n;
  const fascia = baseTrim(market ? 0x905b49 : 0x685852);
  q.box(fascia, 0, 4.124, 0.375, w + 0.691, 0.344, 1.294);
  for (let k = 0; k < n; k++) {
    const u = (k - (n - 1) * 0.5) * pitch;
    const p = streetFrame(...q(u, 0, 0.049), q.yaw);
    const [x, , z] = p(0, 0, 0.48);
    const rise = ctx.surface(x, z) - base;
    const lower = Math.min(0.673, rise + 0.103),
      upper = 3.925;
    const seed = (id * 7 + k * 3 + side * 5 + 1) % 8;
    if (front || market) {
      const vertices = p.face(0, (lower + upper) * 0.5, 0.046, pitch - 0.267, upper - lower);
      if ((k * 3 + id + side * 2) % 5 < (market ? 4 : 3)) state.daily.face(vertices, seed);
      else shops.face(vertices, [600 * (seed % 2), 400 * Math.floor(seed / 2), 600, 400]);
      p.box(trim(0xe4e0c7), -pitch * 0.5, 1.871, 0.062, 0.231, 4.246, 0.165);
      p.box(trim(0x826045), 0, lower + 0.023, 0.078, pitch - 0.073, 0.116, 0.204);
      if ((k + id) % 3 !== 0 || market) {
        const shade = SHADES[market ? (id === 12 ? 0 : 1) : seed];
        p.box(baseTrim(shade), 0, 2.847, 0.768, pitch - 0.087, 0.117, 1.617);
        p.box(trim(shade), 0, 2.667, 1.529, pitch - 0.075, 0.302, 0.097);
        for (let j = -3; j <= 3; j++) {
          p.box(trim(PALE), (pitch * j) / 7, 2.664, 1.582, 0.115, 0.306, 0.041);
        }
      }
      if (!((k + id) % 2)) lights.pool(p(0, rise + 0.056, 1.26), pitch * 0.97, 4.124, 0xffbf80, 0.212, q.yaw);
      if (market) {
        p.box(trim(0xdeb499), 0, 3.9, 0.994, pitch - 0.086, 0.038, 0.09);
      }
    } else {
      p.box(fascia, 0, 1.5, 0.076, pitch - 0.413, 3.93, 0.111);
      p.box(trim(0x514944), 0, 1.66, 0.174, pitch - 0.747, 3.29, 0.114);
      for (let j = 0; j < 9; j++) p.box(trim(GREY), 0, 0.479 + 0.314 * j, 0.267, pitch - 0.894, 0.28, 0.048);
    }
  }
}

function apartmentFace(state, lot, p, w, d, side) {
  const { glass, baseTrim } = state;
  const { id, style, pitch, height, floors } = lot;
  const front = side % 2 === 0,
    shop = style === 'mall' || style === 'market';
  const q = streetFrame(...p(0, 0, d * 0.5), p.yaw);
  const rows = floors - 1,
    cols = Math.max(2, Math.round(w / (shop ? 4.11 : 3.416)));
  const colour = id % 2 ? LINEN : PALE,
    rail = baseTrim(colour);
  const seed = 1 + id * 25 + side * 4;
  glass.face(q, w - 1.28, height - 4.362, cols, rows, seed, 0.092, 4.298);
  const boxN = front ? Math.max(1, Math.floor(w / 10.21)) : 1;
  if (front) {
    for (let k = 0; k <= rows; k++) {
      const y = 4.334 + k * pitch;
      q.box(rail, 0, y - 0.059, 0.168, w + 0.158, 0.182, 0.438);
      if (k === rows || shop) continue;
      const unit = (w - 1.23) / boxN;
      for (let m = 0; m < boxN; m++) {
        const u = (m - (boxN - 1) * 0.5) * unit + unit * 0.061;
        addBalcony(state, lot, q, unit, u, y, side, k, m, seed, colour);
      }
    }
  }
  if (shop) {
    const unit = (w - 0.415) / cols;
    for (let j = 0; j <= cols; j++)
      q.box(rail, (j - cols * 0.5) * unit, (height + 4.32) * 0.5, 0.24, 0.371, height - 3.94, 0.521);
  }
  groundShops(state, lot, q, w, front, side);
}

function building(state, lot) {
  const { id, x, z, w: dx, d: dz, base, foot, yaw, height, style } = lot;
  const { lib } = state.ctx;
  const flip = dx < dz,
    w = flip ? dz : dx,
    d = flip ? dx : dz;
  const p = streetFrame(x, base, z, yaw + (flip ? Math.PI * 0.5 : 0));
  const y0 = foot - base;
  const color =
    style === 'awning'
      ? 0xdfd5bf
      : style === 'brick'
        ? 0xb37f66
        : style === 'slate'
          ? 0xb9c3bc
          : id % 2 === 0
            ? 0xd6c4a5
            : 0xded7c3;
  // 楼体的足迹在 prepareShophouses 登记，和预烘焙建筑使用同一碰撞索引。
  p.box(state.body(color), 0, (height + y0) * 0.5, 0, w, height - y0, d);
  streetCameraBox(lib, x, foot, z, yaw, dx, height - y0, dz);
  for (let i = 0; i < 4; i++)
    apartmentFace(state, lot, streetFrame(x, base, z, p.yaw + i * Math.PI * 0.5), i % 2 ? d : w, i % 2 ? w : d, i);
  const top = streetFrame(x, base + height, z, p.yaw);
  top.box(state.roof(PALE), 0, -0.107, 0, w + 0.77, 0.371, d + 0.749);
  if (style === 'awning' || style === 'dormer' || (style === 'brick' && id % 2)) {
    pitchedRoof(state, top, w, d, id, style === 'awning');
  } else {
    top.box(state.roof(id % 2 ? 0x75818a : 0x928d83), 0, 0.127, 0, w - 0.178, 0.127, d - 0.178);
    roofBorder(state.roof, top, w, d, 0.701);
    plantRoom(state.roof, top, w * 0.215, -d * 0.141, w * 0.314, d * 0.347, 2.399);
    if (style === 'mall') coolingBank(state.roof, top, -w * 0.229, d * 0.156, 3, 1.247);
    else {
      waterCistern(state.roof, top, w * 0.34, d * 0.273, 0.94);
      solarArray(state.roof, top, -w * 0.198, -d * 0.116, w * 0.34, d * 0.4, 2, 4);
    }
  }
}

// 南门牌挂在两排骑楼的横梁上。底部留净空净宽，侧门与内街之间可以骑车通过。
function dongfeng(state) {
  const { ctx, wide, near, baseTrim, roof, trim } = state;
  const p = streetFrame(-473.36, ctx.surface(-473.36, 1165.21), 1165.21, 0.072);
  const tag = signs(960, 224);
  for (const side of [-1, 1]) {
    const q = streetFrame(...p(0, 0, 0), p.yaw + (side < 0 ? Math.PI : 0));
    tag.face(q.face(0, 7.54, 0.393, 13.56, 3.14));
  }
  tag.finish(
    wide,
    'EastWindMarket',
    ctx.lib,
    streetAtlas(960, 224, (g) => {
      g.fillStyle = '#85392f';
      g.fillRect(0, 0, 960, 224);
      g.strokeStyle = '#db9959';
      g.lineWidth = 6;
      g.strokeRect(10, 10, 940, 204);
      g.fillStyle = '#ffe1a3';
      g.textAlign = 'center';
      g.font = 'bold 123px "Songti SC",serif';
      g.fillText('东  风  商  场', 480, 144);
      g.font = 'bold 31px sans-serif';
      g.fillText('光 明 路    ·    柳 州 老 街', 480, 192);
      for (const x of [72, 888]) {
        g.save();
        g.translate(x, 110);
        g.rotate(Math.PI * 0.25);
        g.strokeRect(-28, -28, 56, 56);
        g.fillRect(-11, -11, 22, 22);
        g.restore();
      }
    }),
    { day: 0.38, fill: 1.36, cycle: 'late' }
  );
  p.box(baseTrim(0x865740), 0, 7.49, 0, 13.83, 3.474, 0.68);
  for (const y of [5.74, 9.26]) {
    p.box(roof(0x674135), 0, y, 0, 26.78, 0.36, 0.56);
    p.box(trim(0xf5b45a), 0, y, 0.31, 26.3, 0.104, 0.062);
  }
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 5; j++) p.box(baseTrim(0x835740), sign * (7.25 + 1.19 * j), 7.48, 0, 0.25, 3.475, 0.47);
  }
  const bulbs = streetParts();
  for (let i = 0; i < 39; i++)
    bulbs(0xffce73).pushCylinder(...p((i - 19) * 0.604, 5.44, 0.133), 0.068, 0.079, 0.209, 6);
  bulbs.finish(near, 'DongfengGlow', ctx.lib, { day: 0.18, fill: 2.5, cycle: 'late' });
}

function addStreet(ctx, blocks, tag, x, z, river) {
  const { lib } = ctx;
  if (!blocks?.length) return;
  const wide = ctx.zone(tag + 'District', x, z, 1730, 1220);
  const mid = ctx.zone(tag + 'Streets', x, z, river ? 588 : 680, river ? 411 : 458);
  const near = ctx.zone(river ? 'ShuguangLanes' : 'GuangmingLanes', x, z, 354, 245);
  const state = {
    ctx,
    wide,
    mid,
    near,
    daily: dailyShops(river),
    river,
    blooms: [],
    body: streetParts(),
    roof: streetParts(),
    baseTrim: streetParts(),
    trim: streetParts(),
    cloth: streetParts(),
    shops: signs(1200, 1600),
    lights: createLightPools(lib),
    glass: apartmentWindows(lib),
  };
  for (const lot of blocks) building(state, lot);
  if (!river) dongfeng(state);
  // collision-allow-passthrough: 地面碰撞采用真实楼体轮廓。空调、衣杆、阳台、屋面均限制在高层。
  const stock = state.body.finish(wide, tag + 'Stone', lib, { day: 0.087, fill: 0.124 }, { shadow: true });
  stock.userData.walkable = true;
  ctx.collision.registerWalkableLayer(stock, 'landmark', { forceInclude: true });
  state.glass.finish(wide, tag + 'Homes');
  state.roof.finish(
    wide,
    tag + 'Rooftops',
    lib,
    { day: 0.143, fill: 0.186 },
    { obstacle: true, thin: true, shadow: true }
  );
  state.daily.finish(mid, lib, river ? 'ShuguangStores' : 'DailyStores');
  state.shops.finish(mid, tag + 'Shophouses', lib, shopWindows(), { day: 0.41, fill: 1.276, cycle: 'arcades' });
  state.baseTrim.finish(mid, tag + 'Balconies', lib, { day: 0.106, fill: 0.211 }, { shadow: true });
  state.trim.finish(near, tag + 'WindowLedges', lib, { day: 0.11, fill: 0.218 });
  mountFlowerSprays(near, lib, state.blooms, tag + 'WindowBoxes');
  state.lights.finish(near, tag + 'CornerLights');
  const outside = new Group();
  outside.name = 'DryingAt' + tag;
  outside.userData.noMerge = true;
  near.add(outside);
  streetUniforms(lib).outdoors.push(outside);
  state.cloth.finish(outside, tag + 'Laundry', lib, { day: 0.143, fill: 0.166 });
}

export function addShophouses(ctx) {
  addStreet(ctx, ctx.mapCtx.jiaheBlocks, 'Jiahe', -393, 1046, false);
  addStreet(ctx, ctx.mapCtx.shuguangBlocks, 'Shuguang', -748, 338, true);
}
