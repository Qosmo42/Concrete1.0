import * as THREE from 'three';
import { createCollector } from './fengqing-port/FengqingKit.js';
import { makeLocalFrame } from './dongmen-gate/DongmenKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

const UP = [0, 1, 0];

/* ============================================================================
 * 1. 青云路老街高清商铺与老字号招牌图集（1 张 CanvasTexture 覆盖 8 种柳州早市/骑楼店面）
 *    含暖光营业铺面与质感卷闸门交替排布，自带夜间柔和自发光（0 动态灯）。
 * ============================================================================ */

const QINGYUN_SHOPS = [
  { name: '青云老牌螺蛳粉', sub: '现熬螺汤 · 脆腐竹', bg: '#9b2e26', fg: '#fff1c8', warm: true },
  { name: '阿婆露水汤圆', sub: '手搓糯米 · 黑芝麻', bg: '#2c6858', fg: '#fff6da', warm: true },
  { name: '柳 州 早 茶', sub: '手工茶点 · 烧卖肠粉', bg: '#7d4628', fg: '#ffefc4', warm: true },
  { name: '水 晶 饺', sub: '皮薄透亮 · 现蒸热卖', bg: '#335d73', fg: '#f8f2dc', warm: true },
  { name: '冰 渣 豆 花', sub: '古法手磨 · 红糖冰沙', bg: '#b26825', fg: '#fff5d4', warm: true },
  { name: '酸 嘢 凉 茶', sub: '青芒木瓜 · 癍痧龟苓膏', bg: '#4b6c39', fg: '#fff6d8', warm: false },
  { name: '鲜 切 水 果', sub: '本地沙糖桔 · 甘蔗汁', bg: '#a34c2b', fg: '#fff3ce', warm: true },
  { name: '老字号滤粉', sub: '石磨米浆 · 叉烧卤味', bg: '#6e3242', fg: '#ffedc8', warm: false },
];

function makeQingyunShopAtlas() {
  const surf = createScaledCanvas2D(1024, 1024);
  if (!surf) return null;
  const { canvas: c, ctx: g } = surf;

  for (let i = 0; i < 8; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const ox = col * 512;
    const oy = row * 256;
    const shop = QINGYUN_SHOPS[i];

    g.save();
    g.translate(ox, oy);

    // 墙面浅暖底
    g.fillStyle = '#ddd2be';
    g.fillRect(0, 0, 512, 256);

    // 顶部经典岭南骑楼招牌匾额（高对比复古框线）
    g.fillStyle = shop.bg;
    g.fillRect(6, 4, 500, 68);
    g.strokeStyle = '#f2d394';
    g.lineWidth = 3;
    g.strokeRect(12, 10, 488, 56);
    g.textAlign = 'center';
    g.fillStyle = shop.fg;
    g.font = 'bold 34px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(shop.name, 256, 44);
    g.fillStyle = '#f4dfb0';
    g.font = '14px "PingFang SC",sans-serif';
    g.fillText(shop.sub, 256, 63);

    // 招牌下方门楣线
    g.fillStyle = '#5c524b';
    g.fillRect(0, 74, 512, 6);

    if (shop.warm) {
      // 暖光营业老铺：明亮玻璃窗 + 室内热气灯箱 + 柜台与陈列小吃
      const inner = g.createLinearGradient(0, 82, 0, 252);
      inner.addColorStop(0, '#4f3a2c');
      inner.addColorStop(0.35, '#a87849');
      inner.addColorStop(0.8, '#e8b974');
      inner.addColorStop(1, '#785038');
      g.fillStyle = inner;
      g.fillRect(14, 82, 484, 170);

      // 店内暖白顶灯条
      g.fillStyle = '#fff5d4';
      g.fillRect(36, 90, 440, 7);

      // 室内红/黄价格小菜单牌
      const menuItems = ['原味', '加蛋', '特辣', '招牌', '打包'];
      for (let m = 0; m < 5; m++) {
        const mx = 42 + m * 56;
        g.fillStyle = m % 2 === 0 ? '#a9382a' : '#e6b856';
        g.fillRect(mx, 108, 46, 56);
        g.fillStyle = m % 2 === 0 ? '#fff2cf' : '#5e2b1d';
        g.font = 'bold 16px "PingFang SC",sans-serif';
        g.fillText(menuItems[m], mx + 23, 141);
      }

      // 右侧敞开木/铝门洞
      g.fillStyle = '#332924';
      g.fillRect(352, 92, 132, 160);
      g.fillStyle = '#9e7045';
      g.fillRect(364, 104, 108, 148);
      g.fillStyle = '#e8c488';
      g.fillRect(386, 114, 64, 8);

      // 左侧不锈钢/磁砖小吃柜台 + 热汤锅/蒸笼
      g.fillStyle = '#ded7c8';
      g.fillRect(22, 188, 316, 64);
      g.fillStyle = '#b4a998';
      g.fillRect(22, 184, 316, 8);
      for (let k = 0; k < 5; k++) {
        g.fillStyle = k % 2 === 0 ? '#c8a16b' : '#b7bec2';
        g.fillRect(38 + k * 58, 160, 42, 24);
        g.fillStyle = '#ede4d2';
        g.fillRect(35 + k * 58, 156, 48, 5);
      }
      // 玻璃门框
      g.strokeStyle = '#3f3834';
      g.lineWidth = 5;
      g.strokeRect(14, 82, 484, 170);
      g.fillStyle = '#3f3834';
      g.fillRect(344, 82, 6, 170);
    } else {
      // 半开卷闸门 + 侧边暖光窗口（真实老街错落质感）
      // 左半暖光小窗
      const winG = g.createLinearGradient(0, 84, 0, 248);
      winG.addColorStop(0, '#4d4138');
      winG.addColorStop(0.55, '#c6945d');
      winG.addColorStop(1, '#6f513b');
      g.fillStyle = winG;
      g.fillRect(16, 84, 210, 166);
      g.fillStyle = '#fff0cb';
      g.fillRect(28, 92, 186, 6);
      g.fillStyle = '#d4c8b4';
      g.fillRect(22, 192, 198, 58);
      // 货架水果/凉茶瓶
      for (let k = 0; k < 6; k++) {
        g.fillStyle = ['#d97b34', '#5c9c4e', '#d9483b', '#e2b544', '#6d9b62', '#c85a38'][k];
        g.fillRect(32 + k * 30, 168, 22, 22);
      }

      // 右半浅灰绿/银灰质感卷闸门（横向压槽条纹，绝非纯黑块！）
      g.fillStyle = '#9aa4a0';
      g.fillRect(236, 84, 260, 166);
      for (let sy = 90; sy < 248; sy += 10) {
        g.fillStyle = '#7e8986';
        g.fillRect(238, sy, 256, 3);
        g.fillStyle = '#b4beb9';
        g.fillRect(238, sy + 3, 256, 2);
      }
      // 卷闸门拉手与锁盒
      g.fillStyle = '#474e52';
      g.fillRect(346, 224, 40, 10);
      g.strokeStyle = '#4a4642';
      g.lineWidth = 5;
      g.strokeRect(16, 84, 480, 166);
    }

    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

function pushShopQuad(buf, a, b, c, d, shopIdx, flipX = false, signOnly = false) {
  const col = shopIdx % 2;
  const row = Math.floor(shopIdx / 2);
  const uMin = (col * 512 + 2) / 1024;
  const uMax = ((col + 1) * 512 - 2) / 1024;
  const vTop = 1 - (row * 256 + 2) / 1024;
  const vBot = signOnly ? 1 - (row * 256 + 74) / 1024 : 1 - ((row + 1) * 256 - 2) / 1024;
  const u0 = flipX ? uMax : uMin;
  const u1 = flipX ? uMin : uMax;
  buf.pos.push(
    a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
    a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
  );
  buf.uv.push(u0, vBot, u1, vBot, u1, vTop, u0, vBot, u1, vTop, u0, vTop);
}

/* ============================================================================
 * 2. 主入口导出：createQingyunBlock(ctx, materials)
 *    对照 qingyun-0.webp 与 marketlane.jpg 精雕岭南骑楼双排老街：
 *    - 底层柱廊 + 暖光/卷闸门店铺 CanvasTexture + 柳州老街招牌 + 彩色条纹遮阳篷
 *    - 二三楼窗格/防盗网/小阳台/空调外机 + 航拍蓝/红/青瓦错落屋面
 *    - 跨街红灯笼串 + 路边早市摊档（中央留足 >= 5.8m 行车/步行主巷）
 *    红线自控：visMeshes <= 12，shadows <= 4，0 动态灯
 * ============================================================================ */

export function createQingyunBlock(ctx, materials) {
  const root = new THREE.Group();
  root.name = 'QingyunMarketBlock';

  const parts = {
    plaster: createCollector(),
    brick: createCollector(),
    roofSlate: createCollector(),
    roofRed: createCollector(),
    roofBlue: createCollector(),
    windows: createCollector(),
    stallSolid: createCollector(),
    stallTop: createCollector(),
    trim: createCollector(),
    awningRed: createCollector(),
    arcadeFloor: createCollector(),
    lanterns: createCollector(),
  };
  const shopBuf = { pos: [], uv: [] };

  // 双排岭南骑楼建筑带（中间巷道宽 ~9.4m，北排面向 +v，南排面向 -v）
  const rows = [
    { x: -855.4, z: 217.1, span: 58.4, depth: 14.4, laneSide: 1, rowIdx: 0 },
    { x: -860.1, z: 240.1, span: 57.8, depth: 13.8, laneSide: -1, rowIdx: 1 },
  ];

  const rowFrames = [];

  for (const row of rows) {
    const f = makeLocalFrame(row.x, row.z, -0.208);
    rowFrames.push({ f, row });
    const bays = 9;
    const step = row.span / bays;
    const halfD = row.depth * 0.5;
    const ls = row.laneSide;

    for (let i = 0; i < bays; i++) {
      const u = (i + 0.5) * step - row.span * 0.5;
      const [wx, wz] = f.xz(u, 0);
      const g = ctx.sampleHeight(wx, wz);
      // 错落 3 层岭南骑楼高度（9.2~10.4m，带女儿墙山花变化）
      const h = 9.35 + ((i * 7 + row.rowIdx * 3) % 3) * 0.45;
      const wallCol = (i + row.rowIdx) % 3 === 0 ? parts.brick : parts.plaster;
      const recess = 1.45; // 底层临巷侧退让形成真实骑楼柱廊

      // 1) 底层核心建筑体（临巷侧内收 1.45m）+ 二三层悬挑骑楼主体（盖住柱廊顶）
      const gfDepth = row.depth - recess;
      const gfCenterV = -ls * (recess * 0.5);
      f.box(wallCol, u, g + 1.85 - 0.35, gfCenterV, step, 4.4, gfDepth);
      // 二三层主体（全深覆盖骑楼顶）
      f.box(wallCol, u, g + 3.70 + (h - 3.70) * 0.5, 0, step, h - 3.70, row.depth);

      // 骑楼廊下可走暖石地面与底沿线脚
      f.box(parts.arcadeFloor, u, g + 0.04, ls * (halfD - recess * 0.5), step, 0.24, recess + 0.35);

      // 2) 底层骑楼方柱 + 柱础 + 柱头拱券线脚（临巷侧）
      const colV = ls * (halfD - 0.26);
      const colU0 = u - step * 0.5 + 0.28;
      f.box(wallCol, colU0, g + 1.85, colV, 0.52, 3.72, 0.52);
      f.box(parts.trim, colU0, g + 0.36, colV, 0.62, 0.72, 0.62);
      f.box(parts.trim, colU0, g + 3.55, colV, 0.60, 0.22, 0.60);
      if (i === bays - 1) {
        const colU1 = u + step * 0.5 - 0.28;
        f.box(wallCol, colU1, g + 1.85, colV, 0.52, 3.72, 0.52);
        f.box(parts.trim, colU1, g + 0.36, colV, 0.62, 0.72, 0.62);
        f.box(parts.trim, colU1, g + 3.55, colV, 0.60, 0.22, 0.60);
      }
      // 骑楼过梁与经典雕饰线脚
      f.box(parts.trim, u, g + 3.68, ls * (halfD + 0.06), step, 0.30, 0.28);

      // 3) 临巷侧底层商铺高清图集门面 + 遮阳篷正上方清晰外挂大招牌（绝不被遮阳篷遮挡！）
      const shopFaceV = ls * (halfD - recess + 0.06);
      const shopIdx = (i + row.rowIdx * 3) % QINGYUN_SHOPS.length;
      const qa = f.pt(u - step * 0.45, g + 0.14, shopFaceV);
      const qb = f.pt(u + step * 0.45, g + 0.14, shopFaceV);
      const qc = f.pt(u + step * 0.45, g + 3.56, shopFaceV);
      const qd = f.pt(u - step * 0.45, g + 3.56, shopFaceV);
      if (ls > 0) {
        pushShopQuad(shopBuf, qa, qb, qc, qd, shopIdx, false, false);
      } else {
        pushShopQuad(shopBuf, qb, qa, qd, qc, shopIdx, false, false);
      }

      // 遮阳篷外檐正上方高清老字号招牌板（y = g + 3.56 .. g + 4.30，外突于骑楼过梁正面，步行视角清晰可读）
      const fasciaSignV = ls * (halfD + 0.23);
      f.box(parts.windows, u, g + 3.93, ls * (halfD + 0.14), step - 0.34, 0.78, 0.14);
      const sa = f.pt(u - (step - 0.42) * 0.5, g + 3.57, fasciaSignV);
      const sb = f.pt(u + (step - 0.42) * 0.5, g + 3.57, fasciaSignV);
      const sc = f.pt(u + (step - 0.42) * 0.5, g + 4.29, fasciaSignV);
      const sd = f.pt(u - (step - 0.42) * 0.5, g + 4.29, fasciaSignV);
      if (ls > 0) {
        pushShopQuad(shopBuf, sa, sb, sc, sd, shopIdx, false, true);
      } else {
        pushShopQuad(shopBuf, sb, sa, sd, sc, shopIdx, false, true);
      }

      // 彩色条纹倾斜遮阳篷（红白 / 蓝白交替，位于外挂大招牌正下方，外挑 1.15m 遮蔽廊口）
      const awningTopV = ls * (halfD + 0.05);
      const awningOutV = ls * (halfD + 1.25);
      const stripes = 4;
      const sw = (step - 0.36) / stripes;
      const isBlueAwning = (i + row.rowIdx) % 3 === 1;
      for (let st = 0; st < stripes; st++) {
        const su0 = u - (step - 0.36) * 0.5 + st * sw;
        const su1 = su0 + sw;
        const stripeCol = st % 2 === 0 ? (isBlueAwning ? parts.roofBlue : parts.awningRed) : parts.trim;
        const p0 = f.pt(su0, g + 3.50, awningTopV);
        const p1 = f.pt(su1, g + 3.50, awningTopV);
        const p2 = f.pt(su1, g + 3.02, awningOutV);
        const p3 = f.pt(su0, g + 3.02, awningOutV);
        stripeCol.pushQuad(p0, p1, p2, p3, UP);
        stripeCol.pushQuad(p3, p2, p1, p0, [0, -1, 0]);
        // 前垂帘
        f.box(stripeCol, (su0 + su1) * 0.5, g + 2.88, awningOutV, sw - 0.01, 0.26, 0.04);
      }

      // 4) 双侧二三楼外立面：窗格 + 防盗网 + 岭南小阳台 + 空调外机
      for (const side of [-1, 1]) {
        const v = side * halfD;
        const isLane = side === ls;
        // 背面底层加普通暖光/卷闸铺面门面，避免背面裸白
        if (!isLane) {
          const ba = f.pt(u - step * 0.43, g + 0.12, v + side * 0.06);
          const bb = f.pt(u + step * 0.43, g + 0.12, v + side * 0.06);
          const bc = f.pt(u + step * 0.43, g + 3.35, v + side * 0.06);
          const bd = f.pt(u - step * 0.43, g + 3.35, v + side * 0.06);
          const backIdx = (i + 5 + row.rowIdx * 2) % QINGYUN_SHOPS.length;
          if (side > 0) pushShopQuad(shopBuf, ba, bb, bc, bd, backIdx, false);
          else pushShopQuad(shopBuf, bb, ba, bd, bc, backIdx, false);
          f.box(parts.trim, u, g + 3.55, v + side * 0.35, step - 0.18, 0.16, 0.72);
        }

        // 二楼（g + 5.15）与三楼（g + 7.75）窗洞、窗棂、防盗网、阳台与空调外机
        for (const [flIdx, fy] of [[0, g + 5.15], [1, g + 7.80]]) {
          if (fy + 1.2 > g + h - 0.1) continue;
          const hasBalcony = isLane && flIdx === 0 && (i + row.rowIdx) % 2 === 0;
          if (hasBalcony) {
            // 小型外挑混凝土阳台板 + 细铁栏杆
            f.box(parts.trim, u, fy - 0.95, v + side * 0.52, step * 0.68, 0.16, 1.02);
            f.box(parts.windows, u, fy - 0.02, v + side * 0.96, step * 0.66, 0.06, 0.06);
            for (let b = -3; b <= 3; b++) {
              f.box(parts.windows, u + b * (step * 0.10), fy - 0.48, v + side * 0.96, 0.05, 0.88, 0.05);
            }
          }
          for (const off of [-0.24, 0.24]) {
            const wu = u + off * step;
            // 深色玻璃窗（避免白天窗洞泛橘红）
            f.box(parts.windows, wu, fy, v + side * 0.05, 1.46, 1.56, 0.12);
            // 十字窗棂与岭南浅色窗套、遮雨挑板
            f.box(parts.trim, wu, fy, v + side * 0.14, 0.08, 1.58, 0.08);
            f.box(parts.trim, wu, fy + 0.18, v + side * 0.14, 1.48, 0.08, 0.08);
            f.box(parts.trim, wu, fy + 0.86, v + side * 0.22, 1.66, 0.12, 0.34);
            // 老街特色外凸防盗网笼（部分临巷二三楼窗口）
            if (isLane && (flIdx === 1 || !hasBalcony)) {
              f.box(parts.windows, wu, fy + 0.34, v + side * 0.27, 1.50, 0.05, 0.05);
              f.box(parts.windows, wu, fy - 0.68, v + side * 0.27, 1.50, 0.05, 0.05);
              for (const gOff of [-0.66, 0, 0.66]) {
                f.box(parts.windows, wu + gOff, fy - 0.04, v + side * 0.27, 0.045, 1.44, 0.045);
              }
            }
          }
          // 空调外机（挂在窗旁外墙，极强柳州老街生活感）
          if ((i + flIdx + row.rowIdx) % 2 === 1) {
            const acU = u + (i % 2 === 0 ? 0.42 : -0.42) * step;
            f.box(parts.trim, acU, fy - 0.42, v + side * 0.30, 0.78, 0.56, 0.38);
            f.box(parts.windows, acU - 0.12, fy - 0.42, v + side * 0.50, 0.34, 0.34, 0.04);
          }
        }
        // 顶层挑檐线脚与女儿墙压顶
        f.box(parts.trim, u, g + h - 0.06, v + side * 0.18, step, 0.22, 0.36);

        // 5) 航拍同款蓝 / 红 / 青瓦错落双坡屋面 + 山墙封口（对照 qingyun-0.webp）
        const roofHash = (i * 5 + row.rowIdx * 4) % 7;
        const roofCol =
          roofHash === 0 || roofHash === 3
            ? parts.roofBlue
            : roofHash === 1 || roofHash === 5
              ? parts.roofRed
              : parts.roofSlate;
        const eaveV = v + side * 0.36;
        const ridgeH = 1.65 + (i % 2) * 0.28;
        roofCol.pushQuad(
          f.pt(u - step * 0.5, g + h, eaveV),
          f.pt(u + step * 0.5, g + h, eaveV),
          f.pt(u + step * 0.5, g + h + ridgeH, 0),
          f.pt(u - step * 0.5, g + h + ridgeH, 0),
          UP
        );
        // 屋脊瓦压顶条
        if (side === 1) {
          f.box(parts.trim, u, g + h + ridgeH + 0.06, 0, step, 0.16, 0.26);
        }
        // 两侧山墙三角封堵
        for (const end of [-1, 1]) {
          const eu = u + end * step * 0.5;
          wallCol.pushTri(
            f.pt(eu, g + h, v),
            f.pt(eu, g + h, 0),
            f.pt(eu, g + h + ridgeH, 0),
            f.dir(end, 0, 0)
          );
        }
      }

      // 6) 路边早市小吃/鲜果摊档（紧靠骑楼柱外沿 ~1.1m，中央留足 >= 5.8m 主巷畅通无阻）
      if ((i + row.rowIdx) % 2 === 0 && i >= 1 && i <= bays - 2) {
        const stallV = ls * (halfD + 1.05);
        const stallCol = (i + row.rowIdx) % 4 === 0 ? parts.roofBlue : parts.awningRed;
        // 折叠摊车桌面 + 围布 + 遮阳伞顶（柜体/立柱/桌面独立入实体障碍桶）
        f.box(parts.stallTop, u, g + 0.78, stallV, 2.25, 0.10, 1.05);
        f.box(parts.stallSolid, u, g + 0.40, stallV, 2.10, 0.74, 0.90);
        // 摊位四脚与顶棚支架
        for (const sx of [-1.02, 1.02]) {
          f.box(parts.stallSolid, u + sx, g + 1.15, stallV - ls * 0.42, 0.07, 2.30, 0.07);
          f.box(parts.stallSolid, u + sx, g + 1.15, stallV + ls * 0.42, 0.07, 2.30, 0.07);
        }
        f.box(stallCol, u, g + 2.34, stallV, 2.48, 0.14, 1.38);
        // 摊面小食盆/暖光小灯球
        f.box(parts.trim, u - 0.45, g + 0.92, stallV, 0.62, 0.18, 0.56);
        f.box(parts.awningRed, u + 0.45, g + 0.92, stallV, 0.58, 0.18, 0.54);
        f.box(parts.lanterns, u, g + 2.14, stallV, 0.24, 0.22, 0.24);
      }
    }
  }

  // --------------------------------------------------------------------------
  // B. 跨街红灯笼串（高悬于 5.8~6.4m 净空，横跨两排骑楼，极具柳州老街烟火气）
  // --------------------------------------------------------------------------
  const fN = rowFrames[0].f;
  const fS = rowFrames[1].f;
  const halfDN = rowFrames[0].row.depth * 0.5;
  const halfDS = rowFrames[1].row.depth * 0.5;
  for (let s = 0; s < 6; s++) {
    const u = -22.0 + s * 8.8;
    const pA = fN.pt(u, 0, halfDN + 0.2);
    const pB = fS.pt(u, 0, -(halfDS + 0.2));
    const gMid = ctx.sampleHeight((pA[0] + pB[0]) * 0.5, (pA[2] + pB[2]) * 0.5);
    const topY = gMid + 6.45;
    const segs = 6;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs;
      const t1 = (k + 1) / segs;
      const sag0 = 0.62 * 4 * t0 * (1 - t0);
      const sag1 = 0.62 * 4 * t1 * (1 - t1);
      const a = [pA[0] + (pB[0] - pA[0]) * t0, topY - sag0, pA[2] + (pB[2] - pA[2]) * t0];
      const b = [pA[0] + (pB[0] - pA[0]) * t1, topY - sag1, pA[2] + (pB[2] - pA[2]) * t1];
      parts.windows.pushTube(a, b, 0.022, 4);
      if (k > 0) {
        // 红灯笼本体（圆柱灯笼体 + 上下金盖 + 吊线）
        parts.windows.pushTube(a, [a[0], a[1] - 0.16, a[2]], 0.015, 3);
        parts.lanterns.pushCylinder(a[0], a[1] - 0.56, a[2], 0.18, 0.18, 0.42, 8);
        parts.trim.pushCylinder(a[0], a[1] - 0.18, a[2], 0.11, 0.11, 0.05, 6);
        parts.trim.pushCylinder(a[0], a[1] - 0.60, a[2], 0.10, 0.10, 0.05, 6);
      }
    }
  }

  // --------------------------------------------------------------------------
  // C. 合批装配与材质联动（严格控制 visMeshes <= 12, shadows <= 4, 0 动态灯）
  // --------------------------------------------------------------------------
  const blueRoofMat = new THREE.MeshStandardMaterial({
    color: 0x3b658c,
    roughness: 0.72,
    metalness: 0.15,
  });

  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xe64532,
    emissive: new THREE.Color(0xff6b35),
    emissiveIntensity: 0.58,
    roughness: 0.45,
    metalness: 0.05,
  });

  const shopTex = makeQingyunShopAtlas();
  const shopMat = new THREE.MeshStandardMaterial({
    color: shopTex ? 0xffffff : 0xb89c7e,
    map: shopTex,
    emissiveMap: shopTex,
    emissive: new THREE.Color(0xffe8c2),
    emissiveIntensity: 0.32,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const clayRoofMat = materials.get('dmMingBrickDark');
  const clayLanternMat = materials.get('ybTimberRed');

  const specs = [
    ['plaster', 'Qingyun_PlasterWall', materials.get('ybPlaster'), { shadow: true, obstacle: true }],
    ['brick', 'Qingyun_BrickWall', materials.get('dmMingBrick'), { shadow: true, obstacle: true }],
    ['roofSlate', 'Qingyun_RoofSlate', materials.get('dmMingBrickDark'), { shadow: true }],
    ['roofRed', 'Qingyun_RoofRed', materials.get('ybFactoryRed'), { shadow: true }],
    ['roofBlue', 'Qingyun_RoofBlue', blueRoofMat, { shadow: false }],
    ['windows', 'Qingyun_WindowsAndIron', materials.get('fqMetalDark'), { shadow: false }],
    ['stallSolid', 'Qingyun_MarketStallCounters', materials.get('fqMetalDark'), { shadow: false, obstacle: true, isThinBarrier: true }],
    ['stallTop', 'Qingyun_MarketStallTabletops', materials.get('cbdPlazaWarm'), { shadow: false, obstacle: true, isThinBarrier: true }],
    ['trim', 'Qingyun_TrimAndAC', materials.get('ybGreyBrick'), { shadow: false }],
    ['awningRed', 'Qingyun_AwningRed', materials.get('ybTimberRed'), { shadow: false }],
    ['arcadeFloor', 'Qingyun_ArcadeFloor', materials.get('cbdPlazaWarm'), { shadow: false, walkable: true }],
    ['lanterns', 'Qingyun_LanternGlow', lanternMat, { shadow: false, skipOutline: true }],
  ];

  let blueMesh = null;
  let lanternMesh = null;
  for (const [key, name, mat, opts] of specs) {
    const col = parts[key];
    if (!col || col.isEmpty()) continue;
    const mesh = new THREE.Mesh(col.toGeometry(), mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.shadow);
    mesh.receiveShadow = true;
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) {
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noOutline = true;
    }
    if (key === 'roofBlue') blueMesh = mesh;
    if (key === 'lanterns') lanternMesh = mesh;
    root.add(mesh);
  }

  let shopMesh = null;
  if (shopBuf.pos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(shopBuf.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(shopBuf.uv, 2));
    geo.computeVertexNormals();
    shopMesh = new THREE.Mesh(geo, shopMat);
    shopMesh.name = 'Qingyun_ShopfrontAtlas';
    shopMesh.castShadow = false;
    shopMesh.receiveShadow = true;
    shopMesh.userData.walkable = false;
    shopMesh.userData.obstacle = false;
    shopMesh.userData.skipAnimeOutline = true;
    root.add(shopMesh);
  }

  function syncMode(mode) {
    const isClay = mode === 'clay';
    if (blueMesh) blueMesh.material = isClay ? clayRoofMat : blueRoofMat;
    if (lanternMesh) lanternMesh.material = isClay ? clayLanternMat : lanternMat;
    if (shopMesh) shopMesh.visible = !isClay;
  }
  if (materials && typeof materials.onModeChange === 'function') {
    materials.onModeChange(syncMode);
  }
  syncMode(materials ? materials.mode : 'toon');

  root.userData.setTimeOfDay = (tod) => {
    const isNight = tod === 'night';
    const isSunset = tod === 'sunset';
    shopMat.emissiveIntensity = isNight ? 0.78 : isSunset ? 0.52 : 0.28;
    lanternMat.emissiveIntensity = isNight ? 1.45 : isSunset ? 0.95 : 0.45;
  };

  return root;
}
