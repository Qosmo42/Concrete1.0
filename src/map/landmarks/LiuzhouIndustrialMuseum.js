import * as THREE from 'three';
import { createCollector } from './fengqing-port/FengqingKit.js';
import { makeLocalFrame } from './dongmen-gate/DongmenKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

const UP = [0, 1, 0];

/* ============================================================================
 * 1. 程序化 CanvasTexture 材质（红砖老厂房肌理 + 博物馆高清招牌/橱窗图集）
 *    在 Node 无头环境下安全降级为纯色材质，确保无头审计零报错。
 * ============================================================================ */

function makeRedBrickTexture() {
  const surf = createScaledCanvas2D(512, 512);
  if (!surf) return null;
  const { canvas: c, ctx: g } = surf;
  // 暖灰砂浆底色
  g.fillStyle = '#c4b8aa';
  g.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 8;
  const rh = 512 / rows;
  const cw = 512 / cols;
  const palette = ['#a84c38', '#9c4331', '#b55741', '#8e3d2d', '#b86248', '#994736'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const bx = k * cw + offset;
      const by = r * rh;
      const hash = Math.abs(Math.sin(r * 19.37 + k * 41.13) * 43758.5453) % 1;
      g.fillStyle = palette[Math.floor(hash * palette.length)];
      g.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      // 砖面微明暗肌理
      g.fillStyle = hash > 0.5 ? 'rgba(255,230,205,0.09)' : 'rgba(42,18,12,0.11)';
      g.fillRect(bx + 2, by + 2, cw - 4, (rh - 4) * 0.45);
    }
  }
  // 轻微旧厂房风化竖纹
  for (let i = 0; i < 24; i++) {
    const x = (i * 23 + 7) % 512;
    g.fillStyle = 'rgba(55,34,26,0.045)';
    g.fillRect(x, 0, 6 + (i % 7), 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

function makeMuseumSignageTexture() {
  const surf = createScaledCanvas2D(1024, 512);
  if (!surf) return null;
  const { canvas: c, ctx: g } = surf;

  // --- 区域 1 (y: 0..176): 主入口高清招牌「柳州工业博物馆 / LIUZHOU INDUSTRIAL MUSEUM」 ---
  const hdrGrad = g.createLinearGradient(0, 0, 1024, 176);
  hdrGrad.addColorStop(0, '#2a2220');
  hdrGrad.addColorStop(0.5, '#3b2b27');
  hdrGrad.addColorStop(1, '#261e1d');
  g.fillStyle = hdrGrad;
  g.fillRect(0, 0, 1024, 176);
  // 陶红锈钢边框与上下装饰金线
  g.fillStyle = '#b44832';
  g.fillRect(0, 0, 1024, 10);
  g.fillRect(0, 166, 1024, 10);
  g.fillStyle = '#e8c48b';
  g.fillRect(24, 18, 976, 3);
  g.fillRect(24, 155, 976, 3);

  // 左侧齿轮工业徽章
  g.save();
  g.translate(106, 88);
  g.strokeStyle = '#e8c48b';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(0, 0, 34, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.fillStyle = '#e8c48b';
    g.save();
    g.rotate(a);
    g.fillRect(-6, -46, 12, 14);
    g.restore();
  }
  g.fillStyle = '#c85038';
  g.beginPath();
  g.arc(0, 0, 16, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.textAlign = 'center';
  g.fillStyle = '#fff3d6';
  g.font = 'bold 64px "PingFang SC","Microsoft YaHei",sans-serif';
  g.fillText('柳 州 工 业 博 物 馆', 548, 92);
  g.fillStyle = '#e6c38c';
  g.font = 'bold 24px "Helvetica Neue",Arial,sans-serif';
  g.fillText('LIUZHOU  INDUSTRIAL  MUSEUM', 548, 136);

  // --- 区域 2 (y: 176..344): 入口玻璃大厅暖光室内展陈透视图 ---
  const lobGrad = g.createLinearGradient(0, 176, 0, 344);
  lobGrad.addColorStop(0, '#324856');
  lobGrad.addColorStop(0.55, '#6b6a64');
  lobGrad.addColorStop(1, '#d8a46c');
  g.fillStyle = lobGrad;
  g.fillRect(0, 176, 1024, 168);
  // 室内温暖展厅灯光、巨幅机床剪影与展柜
  for (let i = 0; i < 6; i++) {
    const x = 22 + i * 168;
    const glow = g.createRadialGradient(x + 76, 224, 8, x + 76, 250, 96);
    glow.addColorStop(0, 'rgba(255,228,176,0.72)');
    glow.addColorStop(1, 'rgba(42,58,68,0.12)');
    g.fillStyle = glow;
    g.fillRect(x, 184, 152, 152);
    // 室内展示台与工业雕塑轮廓
    g.fillStyle = '#3c3634';
    g.fillRect(x + 26, 272, 100, 62);
    g.fillStyle = '#8b4938';
    g.fillRect(x + 42, 232, 68, 40);
    g.fillStyle = '#f2d39c';
    g.fillRect(x + 14, 190, 124, 5);
  }
  // 金属竖框分隔
  g.fillStyle = '#253038';
  for (let i = 0; i <= 6; i++) g.fillRect(i * 170 - 3, 176, 6, 168);

  // --- 区域 3 (y: 344..512): 南侧艺术展馆招牌 + 室外蒸汽机车展牌 ---
  // 左半 (0..512): 南侧陶红格栅艺术展馆铭牌
  g.fillStyle = '#6c2c22';
  g.fillRect(0, 344, 512, 168);
  g.strokeStyle = '#edd2a0';
  g.lineWidth = 4;
  g.strokeRect(14, 358, 484, 140);
  g.fillStyle = '#fff0d0';
  g.font = 'bold 42px "PingFang SC",sans-serif';
  g.fillText('工 业 艺 术 展 馆', 256, 422);
  g.fillStyle = '#f0cb93';
  g.font = 'bold 18px Arial,sans-serif';
  g.fillText('INDUSTRIAL ART GALLERY · LIUZHOU', 256, 466);

  // 右半 (512..1024): 西北室外蒸汽机车展区导览牌
  g.fillStyle = '#272a2e';
  g.fillRect(512, 344, 512, 168);
  g.fillStyle = '#c84b34';
  g.fillRect(512, 344, 512, 14);
  g.fillStyle = '#fff2d8';
  g.font = 'bold 36px "PingFang SC",sans-serif';
  g.fillText('上游型蒸汽机车 · SY-1968', 768, 412);
  g.fillStyle = '#d8c5a2';
  g.font = '20px "PingFang SC",sans-serif';
  g.fillText('柳州工业记忆室外展区  OUTDOOR EXHIBIT', 768, 464);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/** 为无 UV 的合批几何体按世界坐标自动生成连续三平面 UV（用于红砖墙面） */
function applyBoxPlanarUVs(geo, scale = 0.24) {
  if (!geo || !geo.attributes || !geo.attributes.position) return;
  geo.computeVertexNormals();
  const pos = geo.attributes.position.array;
  const norm = geo.attributes.normal.array;
  const count = pos.length / 3;
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const i2 = i * 2;
    const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
    const nx = Math.abs(norm[i3]), ny = Math.abs(norm[i3 + 1]), nz = Math.abs(norm[i3 + 2]);
    if (ny >= nx && ny >= nz) {
      uv[i2] = x * scale;
      uv[i2 + 1] = z * scale;
    } else if (nx >= nz) {
      uv[i2] = z * scale;
      uv[i2 + 1] = y * scale;
    } else {
      uv[i2] = x * scale;
      uv[i2 + 1] = y * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 平滑多团有机树冠（使用 IcosahedronGeometry(1, 1) 杜绝折纸棱角） */
function pushSmoothTreeCanopy(col, cx, baseY, cz, scale = 1.0, seed = 0) {
  const unit = new THREE.IcosahedronGeometry(1, 1);
  const pos = unit.getAttribute('position');
  const lobes = [
    [0, 1.35, 0, 2.35, 1.85, 2.25],
    [1.45, 0.72, 0.85, 1.90, 1.50, 1.85],
    [-1.40, 0.80, 0.95, 1.85, 1.48, 1.80],
    [0.95, 0.65, -1.35, 1.80, 1.42, 1.85],
    [-1.25, 0.70, -1.15, 1.85, 1.45, 1.78],
  ];
  const cos = Math.cos(seed * 2.13);
  const sin = Math.sin(seed * 2.13);
  for (const [lx, ly, lz, rx, ry, rz] of lobes) {
    const ox = cx + (lx * cos - lz * sin) * scale;
    const oy = baseY + ly * scale;
    const oz = cz + (lx * sin + lz * cos) * scale;
    const sx = rx * scale, sy = ry * scale, sz = rz * scale;
    const pt = (idx) => [
      ox + pos.getX(idx) * sx,
      oy + pos.getY(idx) * sy,
      oz + pos.getZ(idx) * sz,
    ];
    for (let j = 0; j < pos.count; j += 3) {
      col.pushTri(pt(j), pt(j + 1), pt(j + 2));
    }
  }
  unit.dispose();
}

/** 向 UV 招牌合批缓冲追加单个矩形面片（自动双面或单面朝外） */
function pushUVQuad(buf, a, b, c, d, u0, v0, u1, v1) {
  buf.pos.push(
    a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
    a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
  );
  buf.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

/* ============================================================================
 * 2. 老棉纺厂锯齿天窗展馆 + 屋顶冷却塔与钢构桁架
 * ============================================================================ */

function buildSpinningHall(parts, f, w, d, y, height, rows) {
  const brick = parts.brick;
  const concrete = parts.concrete;
  const glazing = parts.glazing;
  const roof = parts.sawtoothRoof;
  const rust = parts.corten;

  // 主体红砖厂房箱体 + 浅色混凝土基座勒脚
  f.box(brick, 0, y + height / 2, 0, w, height, d);
  f.box(concrete, 0, y + 0.55, 0, w + 0.42, 1.1, d + 0.42);
  // 顶部女儿墙压顶混凝土带
  f.box(concrete, 0, y + height + 0.16, 0, w + 0.46, 0.34, d + 0.46);

  // 锯齿北向玻璃天窗采光带 + 倾斜镀锌金属屋面 + 屋面工业钢构桁架肋
  const pitch = d / rows;
  const rise = 2.15;
  for (let i = 0; i < rows; i++) {
    const z = -d / 2 + i * pitch;
    const a = f.pt(-w / 2, y + height, z);
    const b = f.pt(w / 2, y + height, z);
    const c = f.pt(w / 2, y + height + rise, z + 0.58);
    const e = f.pt(-w / 2, y + height + rise, z + 0.58);
    // 倾斜天窗采光玻璃
    glazing.pushQuad(a, b, c, e, f.dir(0, 0, -1));
    // 金属波纹锯齿坡面
    roof.pushQuad(e, c, f.pt(w / 2, y + height, z + pitch), f.pt(-w / 2, y + height, z + pitch), UP);
    // 东西两端锯齿三角封山
    for (const side of [-1, 1]) {
      roof.pushTri(
        f.pt(side * w / 2, y + height, z),
        f.pt(side * w / 2, y + height + rise, z + 0.58),
        f.pt(side * w / 2, y + height, z + pitch),
        f.dir(side, 0, 0)
      );
    }
    // 脊顶混凝土/钢梁压顶与天窗竖向格栅桁架
    f.box(concrete, 0, y + height + rise + 0.06, z + 0.58, w + 0.36, 0.24, 0.34);
    for (let u = -w / 2 + 4.4; u < w / 2 - 1; u += 4.4) {
      f.box(concrete, u, y + height + rise * 0.5, z + 0.22, 0.20, rise, 0.52);
    }
    // 屋脊锈钢通风排烟帽（点缀工业老厂气息）
    if (i % 3 === 1) {
      f.box(rust, -w * 0.28, y + height + rise + 0.42, z + 0.9, 3.8, 0.58, 1.05);
      f.box(rust, w * 0.26, y + height + rise + 0.42, z + 0.9, 3.8, 0.58, 1.05);
    }
  }

  // 外立面浅色混凝土柱网框架 + 工业排窗 + 钢窗细棂
  for (let u = -w / 2 + 1.2; u < w / 2; u += 5.6) {
    for (const side of [-1, 1]) {
      f.box(concrete, u, y + height / 2, side * (d / 2 + 0.12), 0.38, height, 0.26);
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 2; j++) {
      const h = y + height * (j ? 0.70 : 0.30);
      f.box(concrete, 0, h - height * 0.115, side * (d / 2 + 0.14), w + 0.38, 0.38, 0.48);
      for (let u = -w / 2 + 3.2; u < w / 2 - 1.2; u += 5.6) {
        const v = side * (d / 2 + 0.12);
        f.box(glazing, u, h, v, 3.7, height * 0.19, 0.22);
        f.box(concrete, u, h, v + side * 0.14, 0.10, height * 0.19, 0.08);
        f.box(concrete, u, h, v + side * 0.14, 3.7, 0.10, 0.08);
      }
      for (let v = -d / 2 + 3.2; v < d / 2 - 1.2; v += 5.6) {
        const u = side * (w / 2 + 0.12);
        f.box(glazing, u, h, v, 0.22, height * 0.19, 3.7);
        f.box(concrete, u + side * 0.14, h, v, 0.08, height * 0.19, 0.10);
      }
    }
  }
}

/** 航拍图两座老棉纺厂之间的 5 座圆形屋顶工业冷却塔与钢架管道桥 */
function buildRoofCoolingTowers(parts, y) {
  const concrete = parts.concrete;
  const dark = parts.glazing;
  const rust = parts.corten;
  // 位于西厂房(x≈1343)与东厂房(x≈1355)之间的狭长设备连廊顶部
  const f = makeLocalFrame(1351.2, -818.5, -0.028);
  f.box(parts.southWall, 0, y + 5.2, 0, 12.4, 10.4, 52.0);
  f.box(concrete, 0, y + 10.55, 0, 12.8, 0.38, 52.4);
  for (let i = 0; i < 5; i++) {
    const vz = -20 + i * 10.0;
    // 方形混凝土底池 + 圆柱塔身 + 顶部风机导流风筒 + 深色风机井口
    f.box(concrete, 0, y + 11.2, vz, 7.6, 1.1, 7.6);
    f.cyl(concrete, 0, y + 11.7, vz, 3.2, 2.95, 2.4, 12);
    f.cyl(dark, 0, y + 14.05, vz, 2.45, 2.55, 0.85, 12);
    f.cyl(rust, 0, y + 14.3, vz, 0.55, 0.45, 0.5, 8);
  }
  // 跨设备廊的工业架空钢桁架管桥
  for (const side of [-1, 1]) {
    f.box(rust, side * 5.2, y + 12.2, 0, 0.36, 0.42, 48.0);
    for (let vz = -22; vz <= 22; vz += 5.5) {
      f.box(dark, side * 5.2, y + 11.35, vz, 0.24, 1.5, 0.24);
    }
  }
}

/* ============================================================================
 * 3. 西北室外展区：精雕黑色蒸汽机车头（轨道/锅炉/烟囱/红色动轮连杆/驾驶室/煤水车）
 *    + 工业龙门架与雕塑展台
 * ============================================================================ */

function buildPreservedSteamLocomotive(parts, signBuf, x, z, y) {
  const f = makeLocalFrame(x, z, 1.99);
  const black = parts.glazing;
  const red = parts.terracotta;
  const steel = parts.sawtoothRoof;
  const stone = parts.concrete;
  const rust = parts.corten;
  const glass = parts.lobbyGlass;

  // 碎石道床 + 双股工字钢轨 + 密排枕木
  f.box(stone, 0, y + 0.05, 0, 3.6, 0.14, 34.0);
  for (const side of [-1, 1]) {
    f.box(steel, side * 0.72, y + 0.24, 0, 0.11, 0.17, 33.0);
  }
  for (let v = -15.6; v <= 15.6; v += 0.95) {
    f.box(black, 0, y + 0.13, v, 2.35, 0.11, 0.24);
  }

  // 主车架底盘 + 前部经典 V 型排障器（牛栏）+ 车钩缓冲器
  f.box(black, 0, y + 1.32, 0.4, 2.95, 0.46, 17.6);
  f.box(red, 0, y + 1.24, 9.28, 3.05, 0.56, 0.28);
  f.box(black, 0, y + 0.68, 9.55, 2.35, 0.62, 0.65);
  for (const side of [-1, 1]) {
    f.cyl(steel, side * 0.95, y + 1.24, 9.65, 0.18, 0.18, 0.42, 8);
  }

  // 标志性圆柱形卧式大锅炉 + 烟箱前门 + 金红五角星/前大灯
  black.pushTube(f.pt(0, y + 2.68, -2.0), f.pt(0, y + 2.68, 7.2), 1.12, 14);
  // 锅炉防滑走台与扶手
  for (const side of [-1, 1]) {
    f.box(steel, side * 1.40, y + 2.18, 2.4, 0.42, 0.10, 9.6);
    f.box(red, side * 1.56, y + 2.20, 2.4, 0.08, 0.16, 9.6);
    // 外置蒸汽管道
    steel.pushTube(f.pt(side * 1.18, y + 2.75, -1.6), f.pt(side * 1.18, y + 2.75, 6.2), 0.08, 6);
  }
  // 烟箱前盖与前照灯
  black.pushTube(f.pt(0, y + 2.68, 7.15), f.pt(0, y + 2.68, 7.62), 0.92, 12);
  f.box(red, 0, y + 2.68, 7.68, 0.52, 0.52, 0.12);
  f.cyl(rust, 0, y + 3.92, 6.65, 0.26, 0.26, 0.46, 8);

  // 高耸喇叭口烟囱 + 蒸汽包 + 砂箱
  f.cyl(black, 0, y + 3.55, 5.45, 0.30, 0.42, 1.38, 10);
  f.cyl(steel, 0, y + 4.88, 5.45, 0.46, 0.44, 0.16, 10);
  f.cyl(black, 0, y + 3.52, 2.15, 0.52, 0.42, 0.85, 10);
  f.cyl(black, 0, y + 3.52, -0.15, 0.46, 0.38, 0.72, 10);

  // 驾驶室（带拱顶遮檐与双侧车窗）+ 煤水车（满载黑煤堆）
  f.box(black, 0, y + 2.86, -3.75, 3.08, 3.10, 3.20);
  f.box(steel, 0, y + 4.50, -3.75, 3.36, 0.28, 3.65);
  f.box(black, 0, y + 2.18, -7.85, 3.02, 2.25, 4.65);
  f.box(steel, 0, y + 3.36, -7.85, 3.14, 0.18, 4.78);
  // 煤堆
  f.box(black, 0, y + 3.55, -7.45, 2.35, 0.52, 3.35);

  // 红色大动轮（4 对主驱动轮 + 前后从轮）+ 汽缸 + 钢色连杆
  for (const side of [-1, 1]) {
    f.box(glass, side * 1.56, y + 3.38, -3.75, 0.08, 1.04, 1.95);
    // 两侧卧式蒸汽汽缸
    f.box(black, side * 1.32, y + 1.02, 6.25, 0.62, 0.86, 1.65);
    const wheelZs = [-9.35, -7.85, -6.35, -1.85, 0.05, 1.95, 3.85, 7.45];
    for (const wz of wheelZs) {
      const isDriver = wz >= -2.0 && wz <= 4.0;
      const rad = isDriver ? 0.78 : 0.48;
      const wy = y + 0.24 + rad;
      red.pushTube(f.pt(side * 1.08, wy, wz), f.pt(side * 1.36, wy, wz), rad, 12);
      steel.pushTube(f.pt(side * 1.36, wy, wz), f.pt(side * 1.43, wy, wz), rad * 0.30, 8);
    }
    // 驱动轮水平连杆
    steel.pushTube(f.pt(side * 1.44, y + 0.92, -1.85), f.pt(side * 1.44, y + 0.92, 6.25), 0.095, 6);
  }

  // 机车旁室外展牌（引用 SignageAtlas 右下区域）
  const pf = makeLocalFrame(x + 6.2, z - 5.2, 0.42);
  pf.box(black, 0, y + 1.05, 0, 4.4, 2.1, 0.22);
  pf.box(rust, 0, y + 2.14, 0, 4.5, 0.14, 0.28);
  for (const sx of [-1.6, 1.6]) pf.box(black, sx, y + 0.45, 0, 0.16, 0.9, 0.18);
  pushUVQuad(
    signBuf,
    pf.pt(-2.1, y + 0.48, -0.14),
    pf.pt(2.1, y + 0.48, -0.14),
    pf.pt(2.1, y + 2.02, -0.14),
    pf.pt(-2.1, y + 2.02, -0.14),
    0.504, 0.006, 0.996, 0.324
  );
  pushUVQuad(
    signBuf,
    pf.pt(2.1, y + 0.48, 0.14),
    pf.pt(-2.1, y + 0.48, 0.14),
    pf.pt(-2.1, y + 2.02, 0.14),
    pf.pt(2.1, y + 2.02, 0.14),
    0.504, 0.006, 0.996, 0.324
  );
}

/** 西北室外展区工业龙门吊架与重工齿轮雕塑展台 */
function buildOutdoorIndustrialExhibits(parts, y) {
  const rust = parts.corten;
  const dark = parts.glazing;
  const concrete = parts.concrete;
  const steel = parts.sawtoothRoof;

  // 1) 标志性橙红/锈钢双腿龙门架（横跨西侧展区广场轴线）
  const gf = makeLocalFrame(1262.0, -868.0, -0.406);
  const span = 18.0;
  const gh = 11.4;
  // 横跨主桁架双梁
  gf.box(rust, 0, y + gh, 0, span + 4.4, 1.05, 1.35);
  gf.box(dark, 0, y + gh - 0.65, 0, span + 3.6, 0.24, 0.85);
  // 龙门吊电动葫芦小车
  gf.box(dark, 1.8, y + gh - 1.25, 0, 2.6, 0.95, 1.55);
  gf.box(steel, 1.8, y + gh - 3.6, 0, 0.18, 3.8, 0.18);
  // 两侧 A 字斜撑门腿与混凝土基座
  for (const side of [-1, 1]) {
    const ux = side * (span * 0.5);
    gf.box(concrete, ux, y + 0.55, 0, 2.2, 1.1, 4.6);
    rust.pushTube(gf.pt(ux, y + 1.0, -1.6), gf.pt(ux * 0.92, y + gh, 0), 0.34, 8);
    rust.pushTube(gf.pt(ux, y + 1.0, 1.6), gf.pt(ux * 0.92, y + gh, 0), 0.34, 8);
    gf.box(dark, ux * 0.96, y + gh * 0.52, 0, 0.26, 0.26, 1.85);
  }

  // 2) 两座室外工业展品基座（重型锻压齿轮雕像 + 工业涡轮转子）
  for (const [ex, ez, kind] of [[1268.0, -836.0, 'gear'], [1252.0, -792.0, 'press']]) {
    const ef = makeLocalFrame(ex, ez, -0.406);
    ef.box(concrete, 0, y + 0.45, 0, 7.2, 0.90, 7.2);
    ef.box(dark, 0, y + 0.96, 0, 6.2, 0.16, 6.2);
    if (kind === 'gear') {
      rust.pushTube(ef.pt(0, y + 3.0, -0.55), ef.pt(0, y + 3.0, 0.55), 1.95, 12);
      dark.pushTube(ef.pt(0, y + 3.0, -0.68), ef.pt(0, y + 3.0, 0.68), 0.72, 10);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ef.box(rust, Math.cos(a) * 2.15, y + 3.0 + Math.sin(a) * 2.15, 0, 0.52, 0.52, 0.95);
      }
    } else {
      ef.box(rust, -1.35, y + 2.8, 0, 0.85, 3.6, 1.45);
      ef.box(rust, 1.35, y + 2.8, 0, 0.85, 3.6, 1.45);
      ef.box(dark, 0, y + 4.75, 0, 4.1, 0.95, 1.85);
      ef.cyl(steel, 0, y + 1.2, 0, 0.62, 0.62, 2.8, 10);
    }
  }
}

/* ============================================================================
 * 4. 主入口导出：createIndustrialMuseum(ctx, materials)
 *    红线自控：visMeshes <= 18，shadows <= 5，0 动态灯，保留可走地面与夜间暖光
 * ============================================================================ */

export function createIndustrialMuseum(ctx, materials) {
  const root = new THREE.Group();
  root.name = 'LiuzhouIndustrialMuseum';
  const y = ctx.sampleHeight(1320, -830) + 0.18;

  // 共享几何收集器（严格按材质分桶，全区合计 16 个可见网格 / 5 个阴影投射体）
  const parts = {
    brick: createCollector(),
    concrete: createCollector(),
    sawtoothRoof: createCollector(),
    glazing: createCollector(),
    lobbyGlass: createCollector(),
    terracotta: createCollector(),
    southWall: createCollector(),
    westPlaster: createCollector(),
    corten: createCollector(),
    plazaLight: createCollector(),
    plazaWarm: createCollector(),
    water: createCollector(),
    lawn: createCollector(),
    trunk: createCollector(),
    canopy: createCollector(),
  };
  const signBuf = { pos: [], uv: [] };

  // --------------------------------------------------------------------------
  // A. 两座红砖老棉纺厂锯齿天窗主展馆 + 屋顶冷却塔与钢构桁架
  // --------------------------------------------------------------------------
  buildSpinningHall(parts, makeLocalFrame(1317.35, -841.75, 0), 51.7, 88.0, y, 12.3, 10);
  const east = makeLocalFrame(1422.8, -817.35, -0.028);
  buildSpinningHall(parts, east, 135.5, 60.8, y, 13.3, 7);
  buildRoofCoolingTowers(parts, y);

  // --------------------------------------------------------------------------
  // B. 北向主入口大厅与门头招牌「柳州工业博物馆 / LIUZHOU INDUSTRIAL MUSEUM」
  // --------------------------------------------------------------------------
  east.box(parts.glazing, -28, y + 3.9, -42.0, 75.0, 7.8, 22.5);
  east.box(parts.lobbyGlass, -28, y + 3.7, -53.35, 73.0, 5.9, 0.18);
  for (let i = 0; i < 15; i++) east.box(parts.sawtoothRoof, -63 + i * 5, y + 3.8, -57.54, 0.26, 7.2, 0.34);
  for (let i = 0; i < 8; i++) east.box(parts.concrete, -63 + i * 10, y + 3.9, -57.4, 0.50, 7.8, 0.50);
  // 挑檐屋面与锈钢采光天窗
  east.box(parts.sawtoothRoof, -28, y + 7.98, -43.8, 77.4, 0.56, 29.8);
  east.box(parts.glazing, -28, y + 8.32, -43.8, 75.2, 0.18, 27.4);
  east.box(parts.corten, -15, y + 8.84, -43.8, 12.0, 0.92, 8.6);

  // 醒目主入口门头钢框与高清招牌（朝北面向北抵达广场，museumfront.jpg 视角正面清晰可读）
  east.box(parts.corten, -28, y + 8.75, -58.35, 34.4, 3.65, 1.05);
  east.box(parts.glazing, -28, y + 8.75, -58.78, 33.4, 3.15, 0.28);
  // 门头两侧厚重锈钢礼仪门柱
  for (const sx of [-16.6, 16.6]) {
    east.box(parts.corten, -28 + sx, y + 4.35, -58.35, 1.45, 8.7, 1.45);
  }
  // 高清主招牌面片（面向北 -v，外偏至 -58.98 防 Z-fighting）
  pushUVQuad(
    signBuf,
    east.pt(-12.2, y + 7.25, -58.98),
    east.pt(-43.8, y + 7.25, -58.98),
    east.pt(-43.8, y + 10.25, -58.98),
    east.pt(-12.2, y + 10.25, -58.98),
    0.004, 0.658, 0.996, 0.996
  );
  // 入口玻璃大厅暖光室内展示橱窗透视面片（贴在幕墙前 -53.55）
  pushUVQuad(
    signBuf,
    east.pt(4.5, y + 0.95, -53.55),
    east.pt(-60.5, y + 0.95, -53.55),
    east.pt(-60.5, y + 6.45, -53.55),
    east.pt(4.5, y + 6.45, -53.55),
    0.004, 0.332, 0.996, 0.652
  );
  // 入口礼仪三级宽踏步（可行走）
  for (let s = 0; s < 3; s++) {
    east.box(parts.plazaWarm, -28, y + 0.08 + s * 0.14, -59.6 + s * 0.72, 34.0, 0.16, 2.2 - s * 0.55);
  }

  // --------------------------------------------------------------------------
  // C. 北侧抵达广场 + 西侧室外展区大道 + 蒸汽机车 + 龙门架与雕塑展台
  // --------------------------------------------------------------------------
  const plaza = makeLocalFrame(1406, -908.5, -0.028);
  plaza.box(parts.plazaLight, 0, y - 0.09, 0, 172, 0.37, 52);
  for (let u = -82; u < 84; u += 10.7) plaza.box(parts.plazaWarm, u, y + 0.107, 0, 1.8, 0.027, 51.4);
  // 东侧倒影水池配石池沿
  plaza.box(parts.concrete, 68, y + 0.14, 48.3, 29.4, 0.28, 15.0);
  plaza.box(parts.water, 68, y + 0.19, 48.3, 27.6, 0.16, 13.2);

  const west = makeLocalFrame(1260, -818, -0.406);
  west.box(parts.plazaLight, 0, y - 0.11, 0, 24, 0.44, 158);
  for (let v = -72; v <= 72; v += 12) west.box(parts.plazaWarm, 0, y + 0.133, v, 23.8, 0.03, 1.5);

  buildPreservedSteamLocomotive(parts, signBuf, 1255, -900, y + 0.16);
  buildOutdoorIndustrialExhibits(parts, y + 0.14);

  // --------------------------------------------------------------------------
  // D. 正南侧标志性「陶红竖向格栅艺术展馆」+ 大片翠绿平整草坪广场（对照 museum-0.webp）
  // --------------------------------------------------------------------------
  const southF = makeLocalFrame(1361, -765.9, -0.028);
  southF.box(parts.southWall, 0, y + 7.8, 0, 118.6, 15.6, 22.4);
  southF.box(parts.glazing, 0, y + 9.4, 11.24, 117.7, 8.8, 0.24);
  southF.box(parts.lobbyGlass, -22, y + 3.4, 11.30, 68.0, 5.4, 0.18);
  // 东翼屋顶绿化退台檐口（对照 museum-0.webp 格栅馆右侧屋顶）
  southF.box(parts.concrete, 34.5, y + 15.75, 0, 48.6, 0.55, 22.8);
  southF.box(parts.lawn, 34.5, y + 16.06, 0, 42.0, 0.14, 16.8);
  southF.box(parts.terracotta, 53.0, y + 17.1, -6.0, 9.5, 2.6, 9.2);

  // 西段 72m 密集标志性陶红竖向格栅（包覆南立面、屋顶与北立面）
  for (let i = 0; i < 34; i++) {
    const u = -58.7 + i * 2.12;
    southF.box(parts.terracotta, u, y + 8.0, 11.72, 0.52, 16.1, 1.48);
    southF.box(parts.terracotta, u, y + 16.14, 0, 0.52, 0.80, 24.7);
    southF.box(parts.terracotta, u, y + 8.0, -11.72, 0.52, 16.1, 1.48);
  }
  // 格栅馆南立面横梁与入口「工业艺术展馆」铭牌
  southF.box(parts.concrete, -23.0, y + 5.65, 11.95, 72.0, 0.42, 0.72);
  pushUVQuad(
    signBuf,
    southF.pt(-34.0, y + 3.65, 12.52),
    southF.pt(-12.0, y + 3.65, 12.52),
    southF.pt(-12.0, y + 5.55, 12.52),
    southF.pt(-34.0, y + 5.55, 12.52),
    0.004, 0.006, 0.496, 0.324
  );

  // 航拍图正南侧大片翠绿平整草坪广场（严避南侧服务路与周边建筑，带浅石步道环框）
  const lawnOuter = [
    [1300.5, -751.8],
    [1397.0, -753.8],
    [1397.0, -728.0],
    [1336.0, -691.5],
    [1321.5, -691.5],
  ];
  const lawnInner = [
    [1304.2, -748.4],
    [1393.2, -750.2],
    [1393.2, -730.2],
    [1335.2, -695.4],
    [1324.2, -695.4],
  ];
  const lawnY = ctx.sampleHeight(1350, -726) + 0.06;
  parts.plazaLight.pushExtrudedPolygon(lawnOuter, lawnY - 0.55, lawnY + 0.09);
  parts.lawn.pushExtrudedPolygon(lawnInner, lawnY + 0.06, lawnY + 0.14);
  // 草坪北侧临格栅展馆的广场条石散步道
  southF.box(parts.plazaWarm, -10.0, lawnY + 0.08, 14.5, 96.0, 0.12, 4.8);

  // --------------------------------------------------------------------------
  // E. 西侧工业文化区红砖/白墙配套展馆组群
  // --------------------------------------------------------------------------
  for (const [x, z, w, d, h, roofKey, wallKey] of [
    [1187.0, -709.0, 29.7, 172.5, 7.3, 'terracotta', 'brick'],
    [1244.4, -745.4, 66.5, 72.1, 16.2, 'sawtoothRoof', 'westPlaster'],
    [1218.6, -810.6, 79.5, 28.7, 8.4, 'terracotta', 'brick'],
    [1275.8, -676.1, 82.9, 34.8, 7.8, 'concrete', 'brick'],
    [1223.1, -786.5, 23.8, 18.8, 6.2, 'concrete', 'westPlaster'],
    [1260.2, -701.6, 23.3, 19.2, 7.2, 'concrete', 'westPlaster'],
  ]) {
    const bay = makeLocalFrame(x, z, 0.407);
    const body = parts[wallKey];
    const cap = parts[roofKey];
    bay.box(body, 0, y + h / 2, 0, w, h, d);
    bay.box(cap, 0, y + h + 0.18, 0, w + 0.38, 0.58, d + 0.38);
    for (const side of [-1, 1]) {
      for (let v = -d / 2 + 3; v < d / 2 - 1; v += 6.2) {
        bay.box(parts.glazing, side * (w / 2 + 0.05), y + h * 0.51, v, 0.16, h * 0.44, 3.85);
        bay.box(parts.concrete, side * (w / 2 + 0.14), y + h * 0.51, v, 0.10, h * 0.44, 0.12);
      }
      bay.box(cap, side * (w / 2 + 0.65), y + 3.8, 0, 1.7, 0.20, d);
    }
    if (d > 120) {
      for (let v = -d / 2 + 12; v < d / 2; v += 16.5) {
        bay.box(parts.concrete, 0, y + h + 0.64, v, w + 0.38, 0.37, 0.28);
      }
    }
    if (h > 15) {
      for (const side of [-1, 1]) {
        bay.box(parts.terracotta, side * (w / 2 + 0.26), y + h * 0.56, 0, 0.75, h * 1.10, d * 0.15);
      }
    }
  }

  // --------------------------------------------------------------------------
  // F. 柔和圆润树冠乔木（彻底告别折纸球，补强草坪周边与室外展区绿荫）
  // --------------------------------------------------------------------------
  const treeSpots = [
    [1236, -863, 1.05], [1242, -847, 0.96], [1250, -830, 1.08], [1267, -784, 1.02],
    [1276, -764, 0.94], [1232, -895, 1.10], [1210, -870, 1.00], [1200, -864, 0.95],
    [1183, -855, 1.06], [1354, -925, 1.00], [1424, -944, 1.08], [1450, -941, 1.02],
    [1311, -743, 1.06], [1316, -736, 0.92], [1390, -740, 1.04], [1372, -714, 0.98],
  ];
  for (let i = 0; i < treeSpots.length; i++) {
    const [xx, zz, sc] = treeSpots[i];
    const g = ctx.sampleHeight(xx, zz);
    parts.trunk.pushCylinder(xx, g - 0.25, zz, 0.30 * sc, 0.20 * sc, 3.55 * sc, 7);
    pushSmoothTreeCanopy(parts.canopy, xx, g + 3.65 * sc, zz, sc * 1.08, i);
  }

  // --------------------------------------------------------------------------
  // G. 合批装配与材质联动（严格控制 visMeshes <= 18, shadows <= 5, 0 动态灯）
  // --------------------------------------------------------------------------
  const brickTex = makeRedBrickTexture();
  const brickMat = new THREE.MeshStandardMaterial({
    color: brickTex ? 0xffffff : 0xb3523c,
    map: brickTex,
    roughness: 0.88,
    metalness: 0.02,
  });

  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0x3f8c46,
    roughness: 0.92,
    metalness: 0.0,
  });

  const signTex = makeMuseumSignageTexture();
  const signMat = new THREE.MeshStandardMaterial({
    color: signTex ? 0xffffff : 0x3b2b27,
    map: signTex,
    emissiveMap: signTex,
    emissive: new THREE.Color(0xfff0d4),
    emissiveIntensity: 0.28,
    roughness: 0.65,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });

  const clayBrickMat = materials.get('cbdWuxingOchre');
  const clayLawnMat = materials.get('cbdPlazaWarm');

  const specs = [
    ['brick', 'Museum_RedBrickWalls', brickMat, { shadow: true, obstacle: true, planarUV: 0.22 }],
    ['sawtoothRoof', 'Museum_SawtoothRoof', materials.get('dmMingBrick'), { shadow: true }],
    ['terracotta', 'Museum_TerracottaLouvres', materials.get('ybTimberRed'), { shadow: true, obstacle: true }],
    ['southWall', 'Museum_SouthAnnexWall', materials.get('fqStoneDark'), { shadow: true, obstacle: true }],
    ['westPlaster', 'Museum_WestPlasterBays', materials.get('ybPlaster'), { shadow: true, obstacle: true }],
    ['concrete', 'Museum_ConcreteFrame', materials.get('fqStoneLight'), { shadow: false, obstacle: true }],
    ['glazing', 'Museum_FactoryGlazing', materials.get('fqMetalDark'), { shadow: false, obstacle: true }],
    ['lobbyGlass', 'Museum_EntranceLobby', materials.get('bridgeCapTeal'), { shadow: false, obstacle: true }],
    ['corten', 'Museum_CortenAccent', materials.get('ybCortenRust'), { shadow: false, obstacle: true }],
    ['plazaLight', 'Museum_ForecourtStone', materials.get('cbdPlazaLight'), { shadow: false, walkable: true }],
    ['plazaWarm', 'Museum_PlazaBands', materials.get('cbdPlazaWarm'), { shadow: false, walkable: true }],
    ['water', 'Museum_ReflectPool', materials.get('cbdPlazaWater'), { shadow: false }],
    ['lawn', 'Museum_SouthLawn', lawnMat, { shadow: false, walkable: true }],
    ['trunk', 'Museum_TreesTrunk', materials.get('ybTimberDark'), { shadow: false, obstacle: true }],
    ['canopy', 'Museum_TreesCanopy', materials.get('ybForestDark'), { shadow: false }],
  ];

  let brickMesh = null;
  let lawnMesh = null;
  for (const [key, name, mat, opts] of specs) {
    const col = parts[key];
    if (!col || col.isEmpty()) continue;
    const geo = col.toGeometry();
    if (opts.planarUV) applyBoxPlanarUVs(geo, opts.planarUV);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.shadow);
    mesh.receiveShadow = true;
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.skipOutline) {
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noOutline = true;
    }
    if (key === 'brick') brickMesh = mesh;
    if (key === 'lawn') lawnMesh = mesh;
    root.add(mesh);
  }

  let signMesh = null;
  if (signBuf.pos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    geo.computeVertexNormals();
    signMesh = new THREE.Mesh(geo, signMat);
    signMesh.name = 'Museum_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    root.add(signMesh);
  }

  function syncMode(mode) {
    const isClay = mode === 'clay';
    if (brickMesh) brickMesh.material = isClay ? clayBrickMat : brickMat;
    if (lawnMesh) lawnMesh.material = isClay ? clayLawnMat : lawnMat;
    if (signMesh) signMesh.visible = !isClay;
  }
  if (materials && typeof materials.onModeChange === 'function') {
    materials.onModeChange(syncMode);
  }
  syncMode(materials ? materials.mode : 'toon');

  root.userData.setTimeOfDay = (tod) => {
    signMat.emissiveIntensity = tod === 'night' ? 0.82 : tod === 'sunset' ? 0.52 : 0.24;
  };

  return root;
}
