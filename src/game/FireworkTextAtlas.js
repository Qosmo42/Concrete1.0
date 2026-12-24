/**
 * 网上柳州（LIUZHOU ONLINE）· 高空点阵字阵与柳州专属矢量图腾生成器（FireworkTextAtlas）
 *
 * - 支持后台任意输入中/英/数字文本实时 Canvas2D 采样为 3D 点阵云（零发版随时改字）
 * - 内置 4 套高精度柳州定制参数化烟花图腾：
 *   1) luosifen_bowl — 冒热气的柳州螺蛳粉碗与筷子
 *   2) bauhinia      — 五瓣洋紫荆花与发光花蕊
 *   3) double_heart  — 浪漫双爱心交叠礼花
 *   4) star_ring     — 破千庆典璀璨星环光圈
 * - 全部结果缓存于有界 Map，运行期 0 重复采样、0 内存泄漏
 */

const MAX_CACHE_ENTRIES = 64;
const glyphCache = new Map();

function rememberCache(key, value) {
  if (glyphCache.has(key)) {
    glyphCache.delete(key);
  } else if (glyphCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = glyphCache.keys().next().value;
    if (oldestKey !== undefined) glyphCache.delete(oldestKey);
  }
  glyphCache.set(key, value);
  return value;
}

/**
 * 参数化矢量图腾点云生成（归一化坐标系：x ∈ [-1, 1], y ∈ [-1, 1]）
 * 每个点：{ x, y, bucket }，bucket = 0 主色，bucket = 1 强调色，bucket = 2 暖金高光
 */
export function buildIconPoints(iconName, targetCount = 180) {
  const pts = [];
  const count = Math.max(48, Math.min(360, Math.round(targetCount)));

  if (iconName === 'bauhinia') {
    // 柳州市花：五瓣洋紫荆（每瓣带经典微缺心形弧线 + 中心发光花蕊）
    const petals = 5;
    const perPetal = Math.floor((count * 0.78) / petals);
    for (let p = 0; p < petals; p++) {
      const baseAngle = (p / petals) * Math.PI * 2 + Math.PI * 0.5;
      const cosA = Math.cos(baseAngle);
      const sinA = Math.sin(baseAngle);
      for (let i = 0; i < perPetal; i++) {
        const u = (i / perPetal) * Math.PI * 2;
        // 花瓣轮廓（心形微缺椭圆）
        const lx = Math.sin(u) * 0.34 * (0.72 + 0.28 * Math.cos(u));
        const notch = Math.cos(u) > 0.45 ? 0.14 * Math.pow((Math.cos(u) - 0.45) / 0.55, 2) : 0;
        const ly = 0.52 + Math.cos(u) * 0.42 - notch;
        const rx = lx * cosA - ly * sinA;
        const ry = lx * sinA + ly * cosA;
        pts.push({ x: rx, y: ry, bucket: i % 5 === 0 ? 2 : 0 });
      }
      // 花瓣中脉
      for (let s = 1; s <= 4; s++) {
        const r = 0.16 + s * 0.14;
        pts.push({ x: -Math.sin(baseAngle) * r, y: Math.cos(baseAngle) * r, bucket: 1 });
      }
    }
    // 中心花蕊放射丝
    const stamenCount = Math.max(18, count - pts.length);
    for (let i = 0; i < stamenCount; i++) {
      const a = (i / stamenCount) * Math.PI * 2;
      const r = 0.08 + (i % 3) * 0.075;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, bucket: 2 });
    }
    return pts;
  }

  if (iconName === 'double_heart') {
    // 交叠双爱心礼花（大主爱心 + 偏右上方呼应小爱心）
    const mainN = Math.floor(count * 0.65);
    for (let i = 0; i < mainN; i++) {
      const t = (i / mainN) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push({ x: hx / 20 - 0.16, y: hy / 20 - 0.04, bucket: 0 });
    }
    const subN = Math.max(36, count - mainN);
    for (let i = 0; i < subN; i++) {
      const t = (i / subN) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push({ x: (hx / 20) * 0.62 + 0.36, y: (hy / 20) * 0.62 + 0.22, bucket: 1 });
    }
    return pts;
  }

  if (iconName === 'luosifen_bowl') {
    // 柳州灵魂图腾：冒热气的螺蛳粉大碗 + 双筷子 + 碗面红油配菜点缀
    // 1) 碗口椭圆形边缘
    const rimN = Math.floor(count * 0.28);
    for (let i = 0; i < rimN; i++) {
      const a = (i / rimN) * Math.PI * 2;
      pts.push({ x: Math.cos(a) * 0.82, y: 0.04 + Math.sin(a) * 0.14, bucket: 1 });
    }
    // 2) 碗身下弧 + 碗底圈足
    const bodyN = Math.floor(count * 0.34);
    for (let i = 0; i <= bodyN; i++) {
      const u = i / bodyN;
      const a = Math.PI + u * Math.PI; // PI -> 2PI (下半圆)
      const bx = Math.cos(a) * 0.80;
      const by = 0.02 + Math.sin(a) * 0.64;
      pts.push({ x: bx, y: by, bucket: 0 });
    }
    for (let i = 0; i < 14; i++) {
      const u = i / 13;
      pts.push({ x: -0.34 + u * 0.68, y: -0.68, bucket: 2 });
      pts.push({ x: -0.42 + u * 0.84, y: -0.26, bucket: 1 });
    }
    // 3) 斜插的一双筷子（右上方伸出）
    for (let i = 0; i < 18; i++) {
      const u = i / 17;
      pts.push({ x: -0.05 + u * 0.92, y: 0.10 + u * 0.68, bucket: 2 });
      pts.push({ x: 0.08 + u * 0.84, y: 0.06 + u * 0.56, bucket: 2 });
    }
    // 4) 三股袅袅升起的螺蛳粉热气波浪线
    for (const sx of [-0.42, -0.14, 0.14]) {
      for (let i = 0; i < 11; i++) {
        const u = i / 10;
        const wx = sx + Math.sin(u * Math.PI * 2.2) * 0.08;
        const wy = 0.24 + u * 0.64;
        pts.push({ x: wx, y: wy, bucket: i % 2 === 0 ? 1 : 2 });
      }
    }
    return pts;
  }

  // 默认 'star_ring'：庆典双环星芒光圈
  const outerN = Math.floor(count * 0.55);
  for (let i = 0; i < outerN; i++) {
    const a = (i / outerN) * Math.PI * 2;
    const starR = 0.84 + 0.14 * Math.cos(a * 8);
    pts.push({ x: Math.cos(a) * starR, y: Math.sin(a) * starR, bucket: i % 3 === 0 ? 2 : 1 });
  }
  const innerN = Math.max(24, count - outerN);
  for (let i = 0; i < innerN; i++) {
    const a = (i / innerN) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * 0.56, y: Math.sin(a) * 0.56, bucket: 0 });
  }
  return pts;
}

/**
 * 使用离屏 Canvas2D 对任意中/英/数字文案采样为清晰高空点阵
 * 返回归一化点阵数组：x ∈ [-1, 1], y ∈ [-0.55, 0.55]
 */
function sampleTextToPoints(rawText, maxPoints = 380) {
  const text = String(rawText || '').trim().slice(0, 16);
  if (!text) return [];
  if (typeof document === 'undefined') {
    // SSR/Node 降级回星环
    return buildIconPoints('star_ring', Math.min(180, maxPoints));
  }

  const W = 512;
  const H = 192;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const charLen = [...text].length;
  // 宽画布 + 清晰字距，确保复杂汉字（嗦/粉/柳/州）每笔分开不粘连
  let fontSize = charLen <= 2 ? 124 : charLen <= 4 ? 92 : charLen <= 6 ? 72 : 56;
  const fontFamily = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.font = `700 ${fontSize}px ${fontFamily}`;

  const chars = [...text];
  const letterGap = charLen <= 2 ? 18 : charLen <= 4 ? 14 : 8;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  let totalW = widths.reduce((a, b) => a + b, 0) + letterGap * Math.max(0, chars.length - 1);
  if (totalW > W - 28 && totalW > 0) {
    const ratio = (W - 28) / totalW;
    fontSize = Math.max(32, Math.floor(fontSize * ratio));
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    for (let i = 0; i < chars.length; i++) widths[i] = ctx.measureText(chars[i]).width;
    totalW = widths.reduce((a, b) => a + b, 0) + letterGap * Math.max(0, chars.length - 1);
  }

  let curX = (W - totalW) * 0.5;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], curX, H * 0.52);
    curX += widths[i] + letterGap;
  }

  const img = ctx.getImageData(0, 0, W, H).data;

  // 第一遍：按间距网格采样并优先提取清晰骨架/实心像素（最小间距防发光粒子糊成一团）
  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;

  const stride = 4;
  const rawPts = [];

  for (let y = 2; y < H - 2; y += stride) {
    for (let x = 2; x < W - 2; x += stride) {
      const a = img[(y * W + x) * 4 + 3];
      if (a < 165) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      rawPts.push([x, y]);
    }
  }

  if (rawPts.length === 0 || maxX <= minX || maxY <= minY) return [];

  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const normScale = Math.max(bw * 0.5, bh * 1.12);

  // 均匀空间去密抽样，保证每个点之间留出清晰暗隙，高空看字锐利如无人机灯光阵
  const out = [];
  const quota = Math.min(rawPts.length, maxPoints);
  const step = rawPts.length / quota;
  for (let i = 0; i < quota; i++) {
    const p = rawPts[Math.min(rawPts.length - 1, Math.floor(i * step))];
    out.push({
      x: (p[0] - cx) / normScale,
      y: -(p[1] - cy) / normScale,
      bucket: 0,
    });
  }
  return out;
}

/**
 * 组合生成一套完整的「高空文字 + 柳州定制图腾」点阵布局
 * 返回点列表：{ x, y, bucket }，归一化跨度约 x ∈ [-1.15, 1.15], y ∈ [-0.7, 0.7]
 */
export function getSkyFormationPoints({ text = '', icon = 'none', maxPoints = 460 } = {}) {
  const cleanText = String(text || '').trim().slice(0, 16);
  const cleanIcon = typeof icon === 'string' && icon !== 'none' ? icon.trim() : 'none';
  const budget = Math.max(120, Math.min(720, Math.round(maxPoints)));
  const cacheKey = `${cleanText}|${cleanIcon}|${budget}`;
  if (glyphCache.has(cacheKey)) {
    return glyphCache.get(cacheKey);
  }

  const combined = [];

  if (cleanText && cleanIcon === 'none') {
    const tPts = sampleTextToPoints(cleanText, budget);
    for (let i = 0; i < tPts.length; i++) combined.push(tPts[i]);
  } else if (!cleanText && cleanIcon !== 'none') {
    const iPts = buildIconPoints(cleanIcon, budget);
    for (let i = 0; i < iPts.length; i++) {
      combined.push({ x: iPts[i].x * 0.62, y: iPts[i].y * 0.62, bucket: iPts[i].bucket });
    }
  } else if (cleanText && cleanIcon === 'star_ring') {
    // 星环围绕文字外圈展开
    const tPts = sampleTextToPoints(cleanText, Math.floor(budget * 0.72));
    const rPts = buildIconPoints('star_ring', Math.floor(budget * 0.28));
    for (let i = 0; i < tPts.length; i++) {
      combined.push({ x: tPts[i].x * 0.76, y: tPts[i].y * 0.76, bucket: tPts[i].bucket });
    }
    for (let i = 0; i < rPts.length; i++) {
      combined.push({ x: rPts[i].x * 1.16, y: rPts[i].y * 0.68, bucket: 1 });
    }
  } else if (cleanText && cleanIcon !== 'none') {
    // 左侧文字 + 右侧专属图腾（例如「嗦粉!」+ 螺蛳粉碗、「柳州」+ 洋紫荆、「谢谢你」+ 双爱心）
    const tPts = sampleTextToPoints(cleanText, Math.floor(budget * 0.66));
    const iPts = buildIconPoints(cleanIcon, Math.floor(budget * 0.34));
    for (let i = 0; i < tPts.length; i++) {
      combined.push({
        x: tPts[i].x * 0.74 - 0.30,
        y: tPts[i].y * 0.78,
        bucket: tPts[i].bucket,
      });
    }
    for (let i = 0; i < iPts.length; i++) {
      combined.push({
        x: iPts[i].x * 0.42 + 0.72,
        y: iPts[i].y * 0.42 + 0.02,
        bucket: iPts[i].bucket === 0 ? 1 : iPts[i].bucket,
      });
    }
  }

  return rememberCache(cacheKey, combined);
}
