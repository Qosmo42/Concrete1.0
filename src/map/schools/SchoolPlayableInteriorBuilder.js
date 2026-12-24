import { addSeat } from '../RestSpots.js';
import * as THREE from 'three';
import {
  createMergedMeshes,
  markShared,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 网上柳州 · 28 所公办初高中与高校共享「可进入 3D 怀旧教室 + 校园广播站与电铃控制室」
 *
 * 空间架构（1 套精品共享室内舞台，默认隐藏 0 室外 Draw Call）：
 * - 世界舞台锚点：STAGE_X = 2400, STAGE_Y = 180, STAGE_Z = -3200（位于底座内且高出全城建筑，完全不穿模）
 * - Room A 真实怀旧教室：lx ∈ [-5.5, +5.5] (11.0m) × lz ∈ [-4.25, +4.25] (8.5m) × ly ∈ [0, 3.6] (3.6m)
 *   - 西墙（lx=-5.5）：4 联采光教室大窗 + 窗台盆栽 + 窗外暖阳柳州校园喀斯特树影透光景片
 *   - 北墙（lz=-4.25）：低矮木质讲台、多媒体讲桌（教案/粉笔盒/红保温杯/摇铃）、4.8m×1.4m 3D 木框绿黑板（实时 1024×320 粉笔 Canvas）、红金校训横幅、圆挂钟
 *   - 课桌区：4 排 × 3 列双人钢木课桌椅 + 课本/作业本/文具盒（4 条超宽无阻通道：1.39m / 2.03m / 2.03m / 1.39m + 前后宽横道）
 *   - 天花：结构横梁 + 6 盏双管日光灯（纯自发光 0 实时光源）+ 3 台匀速旋转三叶复古吊扇
 *   - 南墙（lz=+4.25）：巨幅黑板报 + 毕业/高考/中考倒计时牌 + 后角卫生柜
 * - 室内连通走廊：lx ∈ [+5.5, +7.6] (2.1m 宽) × lz ∈ [-4.25, +4.25] (8.5m 长)
 *   - 前后双 1.90m 宽敞开教室门 + 走廊高窗 + 光荣榜/流动红旗 + 储物柜
 *   - 北端（lz=-4.25）：天台铁门（F 键登上当前学校真实露天教学楼天台）
 *   - 南端（lz=+4.25）：教学楼正门出口（F 键返回当前学校操场门前）
 * - Room B 校园广播站与电铃控制室：lx ∈ [+7.6, +13.1] (5.5m) × lz ∈ [-2.25, +2.25] (4.5m) × ly ∈ [0, 3.6]
 *   - 走廊侧 1.80m 宽敞开门 + 2.2m 播音观察大玻璃窗 + 红色「ON AIR」灯箱
 *   - 木饰播音控制台 + 双表头 VU 功放面板 + 鹅颈全校广播麦克风（F 键广播喊话）
 *   - 北墙醒目大红「手动下课铃开关」电控箱 + 上方银色校园电铃（F 键随时拉响全校下课铃）
 */

const STAGE_X = 2400;
const STAGE_Y = 180;
const STAGE_Z = -3200;

const ROOM_H = 3.6;
const CLASS_MIN_X = -5.5;
const CLASS_MAX_X = 5.5;
const CLASS_MIN_Z = -4.25;
const CLASS_MAX_Z = 4.25;

const CORRIDOR_MAX_X = 7.6;

const STUDIO_MIN_X = 7.6;
const STUDIO_MAX_X = 13.1;
const STUDIO_MIN_Z = -2.25;
const STUDIO_MAX_Z = 2.25;

const WALL_T = 0.18;

const DEFAULT_SCHOOL = Object.freeze({
  id: 'lz_longcheng_ms',
  name: '柳州市龙城中学',
  shortName: '龙城中学',
  tier: 'middle_school',
  motto: '尚德 博学 笃行 致远',
  founded: '1986',
  trivia: '城中半岛书声琅琅，放学后去青云路嗦一碗热腾腾的螺蛳粉！',
});

const CHALK_COLOR_MAP = Object.freeze({
  white: '#f5f7f0',
  yellow: '#ffe878',
  pink: '#ffa4c8',
  blue: '#8ce6ff',
  lime: '#ccf73a',
  orange: '#ffb470',
});

function makeCanvas(w, h) {
  const surf = createScaledCanvas2D(w, h);
  if (!surf) return null;
  surf.canvas._logicalW = w;
  surf.canvas._logicalH = h;
  return surf.canvas;
}

function makeFallbackTexture(r, g, b, a = 255) {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function resolveChalkColor(c) {
  if (!c) return CHALK_COLOR_MAP.white;
  const key = String(c).trim().toLowerCase();
  if (CHALK_COLOR_MAP[key]) return CHALK_COLOR_MAP[key];
  if (/^#[0-9a-f]{3,8}$/i.test(key) || /^rgb/i.test(key)) return key;
  return CHALK_COLOR_MAP.white;
}

function normalizeSchool(school) {
  if (!school || typeof school !== 'object') return { ...DEFAULT_SCHOOL };
  const id = String(school.id || school.districtId || school.name || DEFAULT_SCHOOL.id);
  const name = String(school.name || DEFAULT_SCHOOL.name);
  const shortName = String(
    school.shortName ||
      name
        .replace(/（.*?）|\(.*?\)/g, '')
        .replace(/^柳州市/, '柳州')
        .slice(0, 10) ||
      DEFAULT_SCHOOL.shortName,
  );
  const tier = school.tier || (name.includes('大学') || name.includes('学院') ? 'university' : name.includes('技') ? 'vocational' : 'high_school');
  const motto = String(school.motto || DEFAULT_SCHOOL.motto);
  const founded = school.founded ? String(school.founded) : '';
  const trivia = String(school.trivia || DEFAULT_SCHOOL.trivia);
  return {
    ...school,
    id,
    name,
    shortName,
    tier,
    motto,
    founded,
    trivia,
  };
}

function getRoomBadgeTitle(school) {
  if (school.id === 'gxust-wenchang' || school.name.includes('广西科技大学')) {
    return '广西科技大学 · 文昌校区 多媒体教室 301';
  }
  switch (school.tier) {
    case 'university':
      return `${school.shortName} · 多媒体阶梯教室 301`;
    case 'vocational':
      return `${school.shortName} · 实训楼 202 教室`;
    case 'high_school':
      return `${school.shortName} · 高三(1)班`;
    case 'middle_school':
    default:
      return `${school.shortName} · 初三(1)班`;
  }
}

function wrapCanvasText(ctx, text, maxWidth, fontSize) {
  const rawLines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (rawLines.length === 0) return [];

  const measure = (s) => {
    const m = ctx.measureText ? ctx.measureText(s) : null;
    if (m && Number.isFinite(m.width)) return m.width;
    let est = 0;
    for (const ch of s) est += ch.charCodeAt(0) > 255 ? fontSize : fontSize * 0.56;
    return est;
  };

  const out = [];
  for (const raw of rawLines) {
    let cur = '';
    for (const ch of raw) {
      const next = cur + ch;
      if (cur.length > 0 && measure(next) > maxWidth) {
        out.push(cur);
        cur = ch;
      } else {
        cur = next;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Canvas Texture Factories
// ---------------------------------------------------------------------------

function createTerrazzoFloorTexture() {
  const canvas = makeCanvas(512, 512);
  if (!canvas) return makeFallbackTexture(216, 206, 188);
  const ctx = canvas.getContext('2d');

  // Classic Chinese school warm cream-gray terrazzo tiles with brass divider strips
  ctx.fillStyle = '#ddd4c3';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tile-to-tile tonal variation (4x4 grid of 128px tiles)
  const tileTones = ['#dfd6c5', '#d9d0bf', '#e2d9c8', '#d6cdbc'];
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      ctx.fillStyle = tileTones[(tx * 3 + ty * 5) % tileTones.length];
      ctx.fillRect(tx * 128, ty * 128, 128, 128);
    }
  }

  // Deterministic terrazzo mineral flecks
  let seed = 20260901;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const chipColors = ['#b7ad9a', '#8c887e', '#f3eee2', '#c8a982', '#7c9489', '#a59a87'];
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rx = 1.2 + rand() * 3.4;
    const ry = 1.0 + rand() * 2.6;
    ctx.fillStyle = chipColors[Math.floor(rand() * chipColors.length)];
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp brass terrazzo divider lines (水磨石铜条)
  ctx.strokeStyle = '#b49862';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const p = i * 128;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  // Subtle tile sheen border
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.35)';
  ctx.lineWidth = 1.5;
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      ctx.strokeRect(tx * 128 + 3, ty * 128 + 3, 122, 122);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5.5, 2.8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

function createWindowBackdropTexture() {
  const canvas = makeCanvas(1024, 512);
  if (!canvas) return makeFallbackTexture(168, 218, 245);
  const ctx = canvas.getContext('2d');

  // Sunlit Liuzhou spring afternoon sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0.0, '#6cbdf5');
  sky.addColorStop(0.45, '#b6e2ff');
  sky.addColorStop(0.72, '#eef6df');
  sky.addColorStop(1.0, '#d8ecc4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft sunlit anime clouds
  ctx.fillStyle = 'rgba(255, 253, 245, 0.85)';
  for (const [cx, cy, r] of [
    [180, 105, 58], [235, 96, 74], [295, 110, 52],
    [680, 88, 64], [745, 80, 82], [820, 96, 56],
    [470, 145, 42], [515, 140, 50],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm sun glow halo
  const sun = ctx.createRadialGradient(860, 115, 10, 860, 115, 180);
  sun.addColorStop(0, 'rgba(255, 250, 224, 0.95)');
  sun.addColorStop(0.4, 'rgba(255, 236, 178, 0.45)');
  sun.addColorStop(1, 'rgba(255, 236, 178, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(660, 0, 364, 300);

  // Distant Liuzhou karst mountain silhouettes
  ctx.fillStyle = '#97c4b8';
  ctx.beginPath();
  ctx.moveTo(0, 365);
  for (let x = 0; x <= 1024; x += 8) {
    const h =
      48 * Math.pow(0.5 + 0.5 * Math.sin(x * 0.012 + 0.4), 2.2) +
      34 * Math.pow(0.5 + 0.5 * Math.cos(x * 0.023 - 0.8), 2.6);
    ctx.lineTo(x, 340 - h);
  }
  ctx.lineTo(1024, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();

  // Midground campus trees (lush Liuzhou banyan & camphor canopy)
  const canopy = [
    [90, 385, 105, '#59a664'],
    [220, 395, 92, '#4b9859'],
    [370, 380, 118, '#62b26b'],
    [540, 392, 100, '#4f9c5d'],
    [695, 378, 122, '#65b56e'],
    [860, 390, 108, '#53a060'],
    [980, 382, 95, '#60ae68'],
  ];
  for (const [cx, cy, r, col] of canopy) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#3f844e';
  ctx.fillRect(0, 410, 1024, 102);

  // Pink Liuzhou bauhinia (洋紫荆) blossom accents outside the classroom window
  for (const [bx, by, r] of [
    [135, 355, 18], [160, 342, 14], [190, 365, 16],
    [400, 336, 20], [428, 352, 15], [372, 356, 14],
    [710, 330, 22], [742, 346, 16], [682, 348, 15],
  ]) {
    ctx.fillStyle = '#ff9ec4';
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd6e8';
    ctx.beginPath();
    ctx.arc(bx - 3, by - 3, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false });
}

function drawBlackboardCanvas(canvas, school, chalkState) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas._logicalW || canvas.width;
  const H = canvas._logicalH || canvas.height;

  // Deep classic matte slate-green blackboard surface
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1e4a3b');
  bg.addColorStop(0.5, '#1b4436');
  bg.addColorStop(1, '#183e31');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle realistic chalk-eraser smudge clouds
  ctx.fillStyle = 'rgba(235, 245, 238, 0.045)';
  for (const [sx, sy, rx, ry] of [
    [220, 150, 155, 58],
    [540, 185, 210, 70],
    [820, 130, 140, 52],
    [380, 250, 180, 44],
  ]) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, -0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint chalk corner divider lines & nostalgic class header
  ctx.strokeStyle = 'rgba(240, 246, 238, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 16, W - 36, H - 32);

  const isUni = school.tier === 'university';
  const badge = getRoomBadgeTitle(school);
  ctx.fillStyle = 'rgba(245, 248, 240, 0.78)';
  ctx.font = '600 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, 36, 40);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 234, 140, 0.80)';
  ctx.fillText(
    isUni ? '公共选修课：柳州风味与青春记忆   [按 F 自由涂鸦]' : '值日生：柳州热心同学   [按 F 自由涂鸦]',
    W - 36,
    40,
  );

  ctx.strokeStyle = 'rgba(240, 246, 238, 0.22)';
  ctx.beginPath();
  ctx.moveTo(32, 60);
  ctx.lineTo(W - 32, 60);
  ctx.stroke();

  // Left-side miniature chalk doodle (karst hills + sun / university calculus sketch)
  ctx.strokeStyle = 'rgba(255, 235, 145, 0.42)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(42, 276);
  ctx.quadraticCurveTo(64, 224, 86, 276);
  ctx.quadraticCurveTo(106, 234, 128, 276);
  ctx.stroke();
  if (isUni) {
    ctx.fillStyle = 'rgba(255, 235, 145, 0.44)';
    ctx.font = 'italic 18px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('∫ 青春 dt = ∞', 42, 108);
  } else {
    // Cute chalk sun
    ctx.beginPath();
    ctx.arc(124, 114, 14, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Right-side chalk formula doodle
  ctx.fillStyle = 'rgba(180, 236, 255, 0.42)';
  ctx.font = 'italic 18px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(isUni ? 'GPA 4.0 · 满绩螺蛳粉' : 'E = 螺蛳粉²', W - 38, 276);

  // Main chalk content
  const hasCustom = chalkState && typeof chalkState.text === 'string' && chalkState.text.trim().length > 0;
  const chalkHex = resolveChalkColor(chalkState?.color || 'white');
  const displayText = hasCustom
    ? chalkState.text.trim()
    : isUni
      ? `欢迎来到 ${school.name}！\n教授还没来，按 F 在黑板上写下青春留言`
      : `欢迎回到 ${school.shortName}！\n趁老师不在，按 F 在黑板上写下青春留言`;

  const maxTextW = W - 180;
  let fontSize = hasCustom ? 46 : 36;
  ctx.font = `700 ${fontSize}px "PingFang SC", "Kaiti SC", "Microsoft YaHei", sans-serif`;
  let lines = wrapCanvasText(ctx, displayText, maxTextW, fontSize);
  if (lines.length > 3) {
    fontSize = 32;
    ctx.font = `700 ${fontSize}px "PingFang SC", "Kaiti SC", "Microsoft YaHei", sans-serif`;
    lines = wrapCanvasText(ctx, displayText, maxTextW, fontSize);
  }
  if (lines.length > 4) {
    lines = lines.slice(0, 4);
    lines[3] = `${lines[3].slice(0, Math.max(1, lines[3].length - 1))}…`;
  }

  const lineH = fontSize * 1.32;
  const centerY = 178;
  const startY = centerY - ((lines.length - 1) * lineH) / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    const ly = startY + i * lineH;
    // Soft chalk dust shadow
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillText(lines[i], W / 2 + 2, ly + 2, maxTextW + 24);
    // Crisp chalk stroke
    ctx.fillStyle = i === 0 ? chalkHex : (hasCustom ? chalkHex : '#ffe878');
    ctx.fillText(lines[i], W / 2, ly, maxTextW + 24);
  }

  if (hasCustom && chalkState.presetLabel) {
    ctx.fillStyle = 'rgba(204, 247, 58, 0.78)';
    ctx.font = '600 17px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`# ${chalkState.presetLabel}`, 40, H - 30);
  }
}

function drawMottoBannerCanvas(canvas, school) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas._logicalW || canvas.width;
  const H = canvas._logicalH || canvas.height;
  const isUni = school.tier === 'university';

  // University academic burgundy/gold plaque vs classic middle/high school crimson motto banner
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  if (isUni) {
    const bg = school.palette?.plaqueBg || '#7d1f1a';
    grad.addColorStop(0, '#5e1512');
    grad.addColorStop(0.5, bg);
    grad.addColorStop(1, '#5e1512');
  } else {
    grad.addColorStop(0, '#9e1c20');
    grad.addColorStop(0.5, '#c4262b');
    grad.addColorStop(1, '#9e1c20');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#f2cc66';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = 'rgba(255, 232, 150, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  // Top school name line
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(school.name, W / 2, isUni ? 40 : 46, W - 90);

  // Bold gold motto characters
  ctx.fillStyle = '#ffd95e';
  ctx.font = '800 56px "Songti SC", "STSong", "PingFang SC", serif';
  ctx.fillText(school.motto || DEFAULT_SCHOOL.motto, W / 2, isUni ? 106 : 122, W - 80);

  if (isUni && school.englishName) {
    ctx.fillStyle = 'rgba(255, 236, 186, 0.78)';
    ctx.font = '600 15px "Inter", "Helvetica Neue", sans-serif';
    ctx.fillText(school.englishName, W / 2, 160, W - 110);
  }
}

function drawBackBoardCanvas(canvas, school) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas._logicalW || canvas.width;
  const H = canvas._logicalH || canvas.height;
  const isUni = school.tier === 'university' || school.tier === 'vocational';
  const isTrueUni = school.tier === 'university';

  // Classic back-of-classroom green chalkboard / university bulletin board
  ctx.fillStyle = isTrueUni ? '#1a3f3a' : '#1d4739';
  ctx.fillRect(0, 0, W, H);

  // Festive chalk decorative border
  ctx.strokeStyle = '#ffd86b';
  ctx.lineWidth = 5;
  ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.strokeStyle = isTrueUni ? '#8ce6ff' : '#ff9ec4';
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 26, W - 52, H - 52);

  // Left panel: Title & School Info
  ctx.fillStyle = '#ffe97d';
  ctx.font = '800 42px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(isTrueUni ? '大学社团与青春记忆墙' : '青春黑板报 · 致敬母校', 54, 76);

  ctx.fillStyle = '#8ce6ff';
  ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  const foundedStr = school.founded ? `始建于 ${school.founded} · ` : '';
  const tagStr = school.landmarkTag ? ` · ${school.landmarkTag}` : '';
  ctx.fillText(`${foundedStr}${school.name}${tagStr}`, 54, 126, 566);

  // Divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(54, 154);
  ctx.lineTo(616, 154);
  ctx.stroke();

  // Campus trivia lines
  ctx.fillStyle = '#f2f5ee';
  ctx.font = '500 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  const triviaLines = wrapCanvasText(ctx, school.trivia || DEFAULT_SCHOOL.trivia, 545, 22).slice(0, 3);
  triviaLines.forEach((line, idx) => {
    ctx.fillText(line, 54, 196 + idx * 36, 550);
  });

  // Bottom chalk bauhinia / ginkgo leaf accents
  const doodleColor = isTrueUni ? '#ffd86b' : '#ffa3c8';
  ctx.fillStyle = doodleColor;
  for (const fx of [80, 150, 220, 290, 360]) {
    ctx.beginPath();
    ctx.arc(fx, 326, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isTrueUni ? '#fff4c2' : '#ffe878';
    ctx.beginPath();
    ctx.arc(fx, 326, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = doodleColor;
  }

  // Right panel: Red/Burgundy & Gold Nostalgic Card
  const cardX = 648;
  const cardY = 48;
  const cardW = 326;
  const cardH = 288;
  ctx.fillStyle = isTrueUni ? '#7d1f1a' : '#b92429';
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.strokeStyle = '#f4ce64';
  ctx.lineWidth = 5;
  ctx.strokeRect(cardX + 6, cardY + 6, cardW - 12, cardH - 12);

  const isMiddle = school.tier === 'middle_school';
  const topTitle = isTrueUni ? '大学青春 · 满绩不散' : isUni ? '青春不散场' : isMiddle ? '距离中考还有' : '距离高考还有';
  const numText = isTrueUni ? '4.0' : isUni ? '∞' : isMiddle ? '99' : '100';
  const unitText = isUni ? '' : '天';
  const footText =
    school.id === 'gxust-wenchang'
      ? '宗元广场银杏下 · 毕业快乐'
      : isUni
        ? '柳州校友 · 毕业快乐'
        : '拼搏百日 · 圆梦龙城';

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff1c2';
  ctx.font = '700 28px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(topTitle, cardX + cardW / 2, cardY + 54);

  // Number badge
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(cardX + 58, cardY + 90, cardW - 116, 114);
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 4;
  ctx.strokeRect(cardX + 58, cardY + 90, cardW - 116, 114);

  ctx.fillStyle = isTrueUni ? '#7d1f1a' : '#c82026';
  ctx.font = '900 72px "Inter", "PingFang SC", sans-serif';
  ctx.fillText(numText, cardX + cardW / 2 - (isUni ? 0 : 18), cardY + 150);
  if (!isUni) {
    ctx.fillStyle = '#14181f';
    ctx.font = '800 30px "PingFang SC", sans-serif';
    ctx.fillText(unitText, cardX + cardW / 2 + 64, cardY + 166);
  }

  ctx.fillStyle = '#ffd95e';
  ctx.font = '700 21px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(footText, cardX + cardW / 2, cardY + 244, cardW - 28);
}

function drawBroadcastVUCanvas(canvas, school, pulse = 0) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas._logicalW || canvas.width;
  const H = canvas._logicalH || canvas.height;

  // Brushed gunmetal studio amplifier face
  ctx.fillStyle = '#1d242e';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#5a6675';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, W - 12, H - 12);

  // Top station banner
  const isUni = school.tier === 'university';
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(18, 16, W - 36, 42);
  ctx.fillStyle = '#14181f';
  ctx.font = '800 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    isUni ? `${school.shortName} · 校园广播台 FM 88.6` : `${school.shortName} · 校园广播站 PA-2000`,
    W / 2,
    37,
    W - 52,
  );

  // Dual backlit warm amber VU Meters
  const drawMeter = (mx, my, mw, mh, label, level) => {
    const grad = ctx.createLinearGradient(mx, my, mx, my + mh);
    grad.addColorStop(0, '#ffe89c');
    grad.addColorStop(1, '#f4bc58');
    ctx.fillStyle = grad;
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#12161c';
    ctx.lineWidth = 3;
    ctx.strokeRect(mx, my, mw, mh);

    // Scale arc
    const cx = mx + mw / 2;
    const cy = my + mh + 18;
    const r = mh * 0.85;
    ctx.strokeStyle = '#232830';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 1.24, Math.PI * 1.62);
    ctx.stroke();
    ctx.strokeStyle = '#d42a2a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 1.62, Math.PI * 1.76);
    ctx.stroke();

    // Needle
    const angle = Math.PI * (1.30 + THREE.MathUtils.clamp(level, 0.05, 0.95) * 0.44);
    ctx.strokeStyle = '#c81e24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx + Math.cos(angle) * (r + 4), cy + Math.sin(angle) * (r + 4));
    ctx.stroke();

    ctx.fillStyle = '#1c2026';
    ctx.font = '800 16px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, my + mh - 14);
  };

  drawMeter(26, 74, 214, 108, 'VU - L', 0.42 + pulse * 0.44);
  drawMeter(272, 74, 214, 108, 'VU - R', 0.36 + pulse * 0.48);

  // Bottom status LED strip & label
  ctx.fillStyle = '#0f141a';
  ctx.fillRect(26, 198, W - 52, 40);
  ctx.fillStyle = pulse > 0.1 ? '#ff4d5a' : '#00b894';
  ctx.beginPath();
  ctx.arc(50, 218, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e8eef5';
  ctx.font = '700 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(pulse > 0.1 ? 'ON AIR · 全校喇叭播音中...' : 'READY · 按 F 拿起麦克风全校喊话', 70, 218);
}

function drawSignageAtlasCanvas(canvas, school = DEFAULT_SCHOOL) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const isUni = school.tier === 'university';
  const isGxust = school.id === 'gxust-wenchang' || String(school.name || '').includes('广西科技大学');

  ctx.fillStyle = '#f4efe2';
  ctx.fillRect(0, 0, 1024, 512);

  // Region 0 [0, 0, 384, 256]: Red Wall-Mounted Manual School Bell Plaque
  {
    ctx.fillStyle = '#14181f';
    ctx.fillRect(0, 0, 384, 256);
    ctx.fillStyle = '#ff4d5a';
    ctx.fillRect(10, 10, 364, 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('手动下课铃开关', 192, 46);

    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(10, 92, 364, 58);
    ctx.fillStyle = '#14181f';
    ctx.font = '800 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 随时拉响全校电铃', 192, 121);

    ctx.fillStyle = '#f7d147';
    ctx.font = '700 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('★ 教务处重地 · 严禁私自按动 ★', 192, 186);
    ctx.fillStyle = '#9aa8ba';
    ctx.font = '600 15px "Inter", sans-serif';
    ctx.fillText('LIUZHOU CAMPUS BELL CONTROL', 192, 226);
  }

  // Region 1 [384, 0, 256, 256]: Classroom Round Wall Clock Face
  {
    const cx = 384 + 128;
    const cy = 128;
    const r = 116;
    ctx.fillStyle = '#fcfaf2';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2d3540';
    ctx.lineWidth = 8;
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const major = i % 3 === 0;
      ctx.strokeStyle = '#1f2630';
      ctx.lineWidth = major ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - (major ? 22 : 14)), cy + Math.sin(a) * (r - (major ? 22 : 14)));
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
      ctx.stroke();
    }
    ctx.fillStyle = '#1f2630';
    ctx.font = '800 24px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('12', cx, cy - 76);
    ctx.fillText('3', cx + 78, cy);
    ctx.fillText('6', cx, cy + 78);
    ctx.fillText('9', cx - 78, cy);

    // Classic 16:40 (right before afternoon dismissal!)
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 48, cy + 28);
    ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 58, cy + 44);
    ctx.stroke();
    ctx.strokeStyle = '#d93238';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 12, cy - 86);
    ctx.stroke();
    ctx.fillStyle = '#d93238';
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Region 2 [640, 0, 384, 256]: Corridor Bulletin / Honor Board (dynamic per school tier!)
  {
    ctx.fillStyle = '#f8f2e4';
    ctx.fillRect(640, 0, 384, 256);
    ctx.fillStyle = isUni ? (school.palette?.plaqueBg || '#7d1f1a') : '#b9262b';
    ctx.fillRect(648, 8, 368, 56);
    ctx.fillStyle = '#ffe37a';
    ctx.font = '800 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isGxust ? '广西科大 · 文昌校区公告栏' : isUni ? `${school.shortName} · 校园公告栏` : '校园光荣榜 · 文明班级',
      640 + 192,
      36,
      352,
    );

    ctx.fillStyle = '#25313e';
    ctx.font = '700 19px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    if (isGxust) {
      ctx.fillText('★ 宗元广场周末社团百团大战', 664, 98, 344);
      ctx.fillText('★ 图书馆自习室开放至 22:30', 664, 136, 344);
      ctx.fillText('★ 东环田径场晚间青春夜跑', 664, 174, 344);
      ctx.fillStyle = '#008c6e';
      ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('今日广播点歌：去文昌路嗦粉！', 664, 218, 344);
    } else if (isUni) {
      ctx.fillText('★ 学术讲座：柳州工业与城市', 664, 98, 344);
      ctx.fillText('★ 图书馆自习室开放至 22:30', 664, 136, 344);
      ctx.fillText('★ 校园歌手大赛火热报名中', 664, 174, 344);
      ctx.fillStyle = '#008c6e';
      ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('今日广播主题：下课一起去嗦粉！', 664, 218, 344);
    } else {
      ctx.fillText('★ 本月卫生流动红旗班', 666, 98);
      ctx.fillText('★ 眼保健操全校示范班', 666, 136);
      ctx.fillText('★ 运动会 4×100m 冠军', 666, 174);
      ctx.fillStyle = '#008c6e';
      ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('今日播音主题：放学一起去嗦粉！', 666, 218);
    }
  }

  // Region 3 [0, 256, 512, 256]: Rooftop Iron Stairwell Door Sign (天台铁门)
  {
    ctx.fillStyle = '#f4ce38';
    ctx.fillRect(0, 256, 512, 256);
    ctx.fillStyle = '#14181f';
    for (let sx = -40; sx < 550; sx += 44) {
      ctx.beginPath();
      ctx.moveTo(sx, 256);
      ctx.lineTo(sx + 22, 256);
      ctx.lineTo(sx + 2, 286);
      ctx.lineTo(sx - 20, 286);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx, 482);
      ctx.lineTo(sx + 22, 482);
      ctx.lineTo(sx + 2, 512);
      ctx.lineTo(sx - 20, 512);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#14181f';
    ctx.fillRect(20, 298, 472, 172);
    ctx.fillStyle = '#ccf73a';
    ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('教学楼天台通道', 256, 354);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 推开天台铁门 · 俯瞰实景柳州', 256, 418);
  }

  // Region 4a [512, 256, 256, 176]: Broadcast Booth Door Sign
  {
    ctx.fillStyle = '#1b3554';
    ctx.fillRect(512, 256, 256, 176);
    ctx.strokeStyle = '#ffd562';
    ctx.lineWidth = 6;
    ctx.strokeRect(522, 266, 236, 156);
    ctx.fillStyle = '#ffd562';
    ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isUni ? `${school.shortName}广播台` : '校园广播站', 640, 322, 218);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(isUni ? 'FM 88.6 · 电铃控制室' : '全校广播 · 电铃室', 640, 376, 218);
  }

  // Region 4b [768, 256, 256, 176]: Campus Exit Sign
  {
    ctx.fillStyle = '#0c7c59';
    ctx.fillRect(768, 256, 256, 176);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(778, 266, 236, 156);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('教学楼出口', 896, 322);
    ctx.fillStyle = '#ccf73a';
    ctx.font = '700 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 返回校园操场', 896, 376);
  }

  // Region 5 [512, 432, 512, 80]: Teacher / University Multimedia Podium Front Plaque
  {
    ctx.fillStyle = isUni ? (school.palette?.plaqueBg || '#7d1f1a') : '#29483d';
    ctx.fillRect(512, 432, 512, 80);
    ctx.strokeStyle = '#f2cc66';
    ctx.lineWidth = 4;
    ctx.strokeRect(518, 438, 500, 68);
    ctx.fillStyle = '#fff1c2';
    ctx.font = '800 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isGxust ? '广西科技大学 · 文昌校区多媒体讲台' : `${school.shortName} · 多媒体讲台`,
      768,
      472,
      480,
    );
  }
}

function makeAtlasQuadGeo(w, h, px, py, pw, ph, atlasW = 1024, atlasH = 512) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  const u0 = px / atlasW;
  const u1 = (px + pw) / atlasW;
  const vTop = 1 - py / atlasH;
  const vBot = 1 - (py + ph) / atlasH;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u0 + u * (u1 - u0), vBot + v * (vTop - vBot));
  }
  uv.needsUpdate = true;
  return geo;
}

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------

function pushBox(list, w, h, d, x, y, z, color, rot = null, matKey = 'solid') {
  list.push({
    geo: new THREE.BoxGeometry(w, h, d),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    disposeSource: true,
  });
}

function pushCyl(list, rTop, rBot, h, segs, x, y, z, color, rot = null, matKey = 'solid') {
  list.push({
    geo: new THREE.CylinderGeometry(rTop, rBot, h, segs),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    disposeSource: true,
  });
}

function buildDeskColumnBatch(colCenters, rowCenters, entries, group) {
  const steelBlue = 0x52697a;
  const steelDark = 0x3b4d5c;
  const deskWood = 0xd2a46f;
  const deskTrim = 0xb5834d;
  const chairWood = 0xc6935e;
  const bookPalette = [0xc94242, 0x3878b5, 0x3a9470, 0xe49b3c, 0x7b5ca8, 0xd86882];
  const paperCream = 0xf7f1e1;

  for (let r = 0; r < rowCenters.length; r++) {
    const rz = rowCenters[r];
    for (let c = 0; c < colCenters.length; c++) {
      const cx = colCenters[c];
      const seed = r * 7 + c * 13;

      // Twin-seat Chinese school desk (1.30m wide × 0.46m deep, top y = 0.74m)
      // Desktop slab + front cubby bottom + side panels
      pushBox(entries, 1.30, 0.036, 0.46, cx, 0.74, rz - 0.16, deskWood);
      pushBox(entries, 1.24, 0.022, 0.36, cx, 0.56, rz - 0.17, deskTrim);
      pushBox(entries, 1.24, 0.16, 0.022, cx, 0.65, rz - 0.37, deskTrim);
      // 2 tubular steel side frames + foot bars (merged cleanly)
      for (const sx of [-0.58, 0.58]) {
        pushBox(entries, 0.036, 0.72, 0.036, cx + sx, 0.36, rz - 0.34, steelBlue);
        pushBox(entries, 0.036, 0.72, 0.036, cx + sx, 0.36, rz + 0.02, steelBlue);
        pushBox(entries, 0.038, 0.036, 0.42, cx + sx, 0.04, rz - 0.16, steelDark);
      }
      pushBox(entries, 1.18, 0.028, 0.028, cx, 0.22, rz - 0.34, steelBlue);

      // Books tucked inside desk cubby
      pushBox(entries, 0.24, 0.08, 0.18, cx - 0.34, 0.61, rz - 0.17, bookPalette[seed % bookPalette.length]);
      pushBox(entries, 0.22, 0.06, 0.18, cx + 0.30, 0.60, rz - 0.17, bookPalette[(seed + 2) % bookPalette.length]);

      // Lived-in props on desktop (varied per desk)
      const leftBookCol = bookPalette[(seed + 1) % bookPalette.length];
      const rightBookCol = bookPalette[(seed + 4) % bookPalette.length];
      pushBox(entries, 0.22, 0.042, 0.16, cx - 0.40, 0.78, rz - 0.22, leftBookCol, [0, 0.06, 0]);
      pushBox(entries, 0.20, 0.028, 0.15, cx - 0.40, 0.815, rz - 0.22, paperCream, [0, -0.08, 0]);
      // Open notebook on right half
      pushBox(entries, 0.30, 0.012, 0.21, cx + 0.22, 0.764, rz - 0.14, paperCream, [0, (seed % 3 - 1) * 0.08, 0]);
      // Pencil case
      pushBox(entries, 0.19, 0.026, 0.068, cx + 0.04, 0.772, rz - 0.31, rightBookCol, [0, 0.04, 0]);
      if ((r + c) % 2 === 0) {
        // Small classroom water bottle
        pushCyl(entries, 0.032, 0.034, 0.16, 8, cx + 0.52, 0.84, rz - 0.28, 0x73c4dc);
      }

      // Twin matching student chairs tucked cleanly at rz + 0.22
      for (const chx of [-0.33, 0.33]) {
        const x = cx + chx;
        const cz = rz + 0.22;
        addSeat(group, x, 0.443, cz - 0.03, Math.PI, '课桌椅', { indoor: true, desk: true, range: 1.12 });
        // Seat & backrest
        pushBox(entries, 0.38, 0.026, 0.34, x, 0.43, cz, chairWood);
        pushBox(entries, 0.38, 0.18, 0.026, x, 0.72, cz + 0.16, chairWood);
        // 4 legs (rear legs extend up to backrest)
        for (const lx of [-0.16, 0.16]) {
          pushBox(entries, 0.028, 0.42, 0.028, x + lx, 0.21, cz - 0.14, steelBlue);
          pushBox(entries, 0.028, 0.78, 0.028, x + lx, 0.39, cz + 0.15, steelBlue);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Main Factory
// ---------------------------------------------------------------------------

/**
 * 创建全城 28 所公办校园共享的可进入 3D 怀旧教室与校园广播站
 */
export function createSchoolPlayableInterior() {
  const group = new THREE.Group();
  group.name = 'SchoolPlayableInterior_Root';
  group.position.set(STAGE_X, STAGE_Y, STAGE_Z);

  // Shared materials (0 real dynamic lights!)
  const matSolid = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.04,
      emissive: new THREE.Color(0x4a4236),
      emissiveIntensity: 0.12,
    }),
  );

  const floorTex = createTerrazzoFloorTexture();
  const matFloor = markShared(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      emissiveMap: floorTex,
      emissive: new THREE.Color(0xfff1d8),
      emissiveIntensity: 0.36,
      roughness: 0.62,
      metalness: 0.05,
    }),
  );

  const matGlass = markShared(
    new THREE.MeshStandardMaterial({
      color: 0xdff4ff,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const matEmissive = markShared(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
    }),
  );

  // Palette constants
  const wallCream = 0xf3ead8;
  const dadoMint = 0xa7c7b4;
  const skirtingGrey = 0x6c7570;
  const oakWood = 0xa87648;
  const walnutWood = 0x6f4b32;
  const ceilingWhite = 0xfaf6ec;
  const beamCream = 0xe8dfd0;
  const windowFrameDark = 0x45585e;
  const sillStone = 0xdad2c3;
  const ironDoorGreen = 0x4b645c;
  const lockerSteel = 0x7d929e;
  const redSwitch = 0xdc2f38;
  const studioWall = 0xeae2d2;
  const studioFoam = 0x4a5564;

  const shellEntries = [];
  const frontCorridorEntries = [];
  const deskEntriesA = [];
  const deskEntriesB = [];
  const broadcastEntries = [];
  const glassEntries = [];
  const emissiveEntries = [];
  const obstacles = [];

  const addObstacle = (minX, maxX, minZ, maxZ) => {
    obstacles.push({
      minX: STAGE_X + minX,
      maxX: STAGE_X + maxX,
      minZ: STAGE_Z + minZ,
      maxZ: STAGE_Z + maxZ,
    });
  };

  // =========================================================================
  // 1. ARCHITECTURAL SHELL (Room A + Corridor + Room B)
  // =========================================================================
  const fullW = CORRIDOR_MAX_X - CLASS_MIN_X; // 13.1m
  const fullCenterX = (CLASS_MIN_X + CORRIDOR_MAX_X) / 2; // +1.05m
  const roomD = CLASS_MAX_Z - CLASS_MIN_Z; // 8.5m

  // Ceiling slab (Room A + Corridor + Room B)
  pushBox(shellEntries, fullW + 0.4, 0.16, roomD + 0.4, fullCenterX, ROOM_H + 0.08, 0, ceilingWhite);
  pushBox(shellEntries, STUDIO_MAX_X - STUDIO_MIN_X + 0.4, 0.16, STUDIO_MAX_Z - STUDIO_MIN_Z + 0.4, (STUDIO_MIN_X + STUDIO_MAX_X) / 2, ROOM_H + 0.08, 0, ceilingWhite);

  // Structural classroom ceiling crossbeams (3 beams adding crisp architectural rhythm)
  for (const bz of [-2.4, 0.0, 2.4]) {
    pushBox(shellEntries, CLASS_MAX_X - CLASS_MIN_X, 0.24, 0.26, 0, ROOM_H - 0.12, bz, beamCream);
  }

  // North Wall (Classroom Front Blackboard Wall + Corridor North End)
  pushBox(shellEntries, fullW + 0.3, ROOM_H, WALL_T, fullCenterX, ROOM_H / 2, CLASS_MIN_Z - WALL_T / 2, wallCream);
  pushBox(shellEntries, fullW, 1.10, 0.04, fullCenterX, 0.55, CLASS_MIN_Z + 0.02, dadoMint);
  pushBox(shellEntries, fullW, 0.06, 0.06, fullCenterX, 1.12, CLASS_MIN_Z + 0.03, oakWood);
  pushBox(shellEntries, fullW, 0.12, 0.05, fullCenterX, 0.06, CLASS_MIN_Z + 0.025, skirtingGrey);

  // South Wall (Classroom Back Wall + Corridor South Exit End)
  pushBox(shellEntries, fullW + 0.3, ROOM_H, WALL_T, fullCenterX, ROOM_H / 2, CLASS_MAX_Z + WALL_T / 2, wallCream);
  pushBox(shellEntries, fullW, 1.10, 0.04, fullCenterX, 0.55, CLASS_MAX_Z - 0.02, dadoMint);
  pushBox(shellEntries, fullW, 0.06, 0.06, fullCenterX, 1.12, CLASS_MAX_Z - 0.03, oakWood);
  pushBox(shellEntries, fullW, 0.12, 0.05, fullCenterX, 0.06, CLASS_MAX_Z - 0.025, skirtingGrey);

  // West Wall (Sunlit 4-Bay Classroom Window Bank, lx = -5.5)
  // Lower wall + dado below windows (y = 0..1.05) + upper lintel above windows (y = 2.95..3.6)
  pushBox(shellEntries, WALL_T, 1.05, roomD, CLASS_MIN_X - WALL_T / 2, 0.525, 0, wallCream);
  pushBox(shellEntries, 0.04, 1.02, roomD, CLASS_MIN_X + 0.02, 0.51, 0, dadoMint);
  pushBox(shellEntries, 0.28, 0.06, roomD, CLASS_MIN_X - 0.04, 1.05, 0, sillStone);
  pushBox(shellEntries, WALL_T, 0.65, roomD, CLASS_MIN_X - WALL_T / 2, 3.275, 0, wallCream);
  // 5 vertical piers framing 4 large windows (each 1.66m wide × 1.88m tall)
  const winPiersZ = [-4.10, -2.05, 0.0, 2.05, 4.10];
  for (const pz of winPiersZ) {
    pushBox(shellEntries, WALL_T + 0.06, 1.92, 0.36, CLASS_MIN_X - WALL_T / 2, 2.0, pz, wallCream);
  }
  // Window mullions & glass panes across the 4 bays
  const winCentersZ = [-3.075, -1.025, 1.025, 3.075];
  for (const wz of winCentersZ) {
    // Outer frame, horizontal transom, central vertical mullion
    pushBox(shellEntries, 0.08, 1.88, 0.05, CLASS_MIN_X - 0.08, 2.0, wz, windowFrameDark);
    pushBox(shellEntries, 0.08, 0.05, 1.70, CLASS_MIN_X - 0.08, 2.48, wz, windowFrameDark);
    pushBox(shellEntries, 0.08, 0.05, 1.70, CLASS_MIN_X - 0.08, 1.09, wz, windowFrameDark);
    pushBox(shellEntries, 0.08, 0.05, 1.70, CLASS_MIN_X - 0.08, 2.93, wz, windowFrameDark);
    pushBox(glassEntries, 0.02, 1.82, 1.66, CLASS_MIN_X - 0.10, 2.0, wz, 0xdff4ff, null, 'glass');
  }
  // Enclosed light-tight side/top/bottom baffles around window backdrop box so outdoor sky never bleeds wrongly
  pushBox(shellEntries, 0.52, 0.10, roomD + 0.4, CLASS_MIN_X - 0.36, 3.08, 0, wallCream);
  pushBox(shellEntries, 0.52, 0.10, roomD + 0.4, CLASS_MIN_X - 0.36, 0.92, 0, wallCream);
  pushBox(shellEntries, 0.52, 2.26, 0.14, CLASS_MIN_X - 0.36, 2.0, CLASS_MIN_Z - 0.1, wallCream);
  pushBox(shellEntries, 0.52, 2.26, 0.14, CLASS_MIN_X - 0.36, 2.0, CLASS_MAX_Z + 0.1, wallCream);

  // Classroom / Corridor Partition Wall (lx = +5.5) with TWO 1.90m-wide open doorways!
  // Front door: lz ∈ [-3.60, -1.70], Back door: lz ∈ [+1.70, +3.60]
  // Wall segments: North stub [-4.25, -3.60], Middle [-1.70, +1.70], South stub [+3.60, +4.25]
  pushBox(shellEntries, WALL_T, ROOM_H, 0.65, CLASS_MAX_X, ROOM_H / 2, -3.925, wallCream);
  pushBox(shellEntries, WALL_T, ROOM_H, 0.65, CLASS_MAX_X, ROOM_H / 2, 3.925, wallCream);
  addObstacle(CLASS_MAX_X - 0.10, CLASS_MAX_X + 0.10, CLASS_MIN_Z, -3.60);
  addObstacle(CLASS_MAX_X - 0.10, CLASS_MAX_X + 0.10, 3.60, CLASS_MAX_Z);

  // Middle partition between front & back doors (lz ∈ [-1.70, +1.70], length 3.40m)
  // Lower wall + dado up to y=1.55m, upper lintel y=2.65..3.60m, 2 corridor transom windows in between!
  pushBox(shellEntries, WALL_T, 1.55, 3.40, CLASS_MAX_X, 0.775, 0, wallCream);
  pushBox(shellEntries, WALL_T + 0.04, 1.10, 3.36, CLASS_MAX_X, 0.55, 0, dadoMint);
  pushBox(shellEntries, WALL_T + 0.06, 0.06, 3.38, CLASS_MAX_X, 1.12, 0, oakWood);
  pushBox(shellEntries, WALL_T, 0.95, 3.40, CLASS_MAX_X, 3.125, 0, wallCream);
  for (const pz of [-1.58, 0.0, 1.58]) {
    pushBox(shellEntries, WALL_T + 0.02, 1.12, 0.24, CLASS_MAX_X, 2.10, pz, wallCream);
  }
  for (const wz of [-0.79, 0.79]) {
    pushBox(shellEntries, 0.08, 1.06, 0.05, CLASS_MAX_X, 2.10, wz, oakWood);
    pushBox(shellEntries, 0.08, 0.05, 1.36, CLASS_MAX_X, 1.58, wz, oakWood);
    pushBox(shellEntries, 0.08, 0.05, 1.36, CLASS_MAX_X, 2.62, wz, oakWood);
    pushBox(glassEntries, 0.02, 1.02, 1.32, CLASS_MAX_X, 2.10, wz, 0xdff4ff, null, 'glass');
  }
  addObstacle(CLASS_MAX_X - 0.10, CLASS_MAX_X + 0.10, -1.70, 1.70);

  // Door lintels & wooden door frames for both 1.90m open classroom doorways
  for (const [d0, d1] of [[-3.60, -1.70], [1.70, 3.60]]) {
    const mid = (d0 + d1) / 2;
    pushBox(shellEntries, WALL_T, ROOM_H - 2.38, d1 - d0, CLASS_MAX_X, 2.38 + (ROOM_H - 2.38) / 2, mid, wallCream);
    pushBox(shellEntries, WALL_T + 0.06, 0.08, d1 - d0 + 0.06, CLASS_MAX_X, 2.38, mid, oakWood);
    pushBox(shellEntries, WALL_T + 0.06, 2.40, 0.07, CLASS_MAX_X, 1.20, d0 + 0.035, oakWood);
    pushBox(shellEntries, WALL_T + 0.06, 2.40, 0.07, CLASS_MAX_X, 1.20, d1 - 0.035, oakWood);
  }

  // Corridor East Wall (lx = +7.6) & Room B Partition
  // North corridor outer wall [-4.25, -2.25] & South corridor outer wall [+2.25, +4.25]
  pushBox(shellEntries, WALL_T, ROOM_H, 2.0, CORRIDOR_MAX_X + WALL_T / 2, ROOM_H / 2, -3.25, wallCream);
  pushBox(shellEntries, 0.04, 1.10, 2.0, CORRIDOR_MAX_X - 0.02, 0.55, -3.25, dadoMint);
  pushBox(shellEntries, WALL_T, ROOM_H, 2.0, CORRIDOR_MAX_X + WALL_T / 2, ROOM_H / 2, 3.25, wallCream);
  pushBox(shellEntries, 0.04, 1.10, 2.0, CORRIDOR_MAX_X - 0.02, 0.55, 3.25, dadoMint);

  // Empty corners outside Room B blocked cleanly
  addObstacle(CORRIDOR_MAX_X - 0.05, STUDIO_MAX_X + 0.2, CLASS_MIN_Z - 0.1, STUDIO_MIN_Z + 0.06);
  addObstacle(CORRIDOR_MAX_X - 0.05, STUDIO_MAX_X + 0.2, STUDIO_MAX_Z - 0.06, CLASS_MAX_Z + 0.1);

  // Corridor-to-Studio Partition (lx = +7.6, lz ∈ [-2.25, +2.25]):
  // Open studio doorway: lz ∈ [-2.05, -0.25] (1.80m wide!)
  // Studio Observation Glass Window wall: lz ∈ [-0.25, +2.25] (2.50m long!)
  pushBox(shellEntries, WALL_T, ROOM_H - 2.38, 1.80, STUDIO_MIN_X, 2.38 + (ROOM_H - 2.38) / 2, -1.15, wallCream);
  pushBox(shellEntries, WALL_T + 0.06, 0.08, 1.84, STUDIO_MIN_X, 2.38, -1.15, walnutWood);
  pushBox(shellEntries, WALL_T + 0.06, 2.40, 0.07, STUDIO_MIN_X, 1.20, -2.02, walnutWood);
  pushBox(shellEntries, WALL_T + 0.06, 2.40, 0.07, STUDIO_MIN_X, 1.20, -0.28, walnutWood);

  // Observation Window Wall (lz ∈ [-0.25, +2.25])
  pushBox(shellEntries, WALL_T, 1.05, 2.50, STUDIO_MIN_X, 0.525, 1.0, studioWall);
  pushBox(shellEntries, WALL_T + 0.04, 1.02, 2.46, STUDIO_MIN_X, 0.51, 1.0, dadoMint);
  pushBox(shellEntries, WALL_T, 1.20, 2.50, STUDIO_MIN_X, 3.0, 1.0, studioWall);
  pushBox(shellEntries, WALL_T, 1.40, 0.26, STUDIO_MIN_X, 1.72, -0.12, studioWall);
  pushBox(shellEntries, WALL_T, 1.40, 0.26, STUDIO_MIN_X, 1.72, 2.12, studioWall);
  // Dark wood studio observation glass frame + clear pane
  pushBox(shellEntries, 0.12, 0.06, 2.02, STUDIO_MIN_X, 1.07, 1.0, walnutWood);
  pushBox(shellEntries, 0.12, 0.06, 2.02, STUDIO_MIN_X, 2.38, 1.0, walnutWood);
  pushBox(shellEntries, 0.10, 1.32, 0.05, STUDIO_MIN_X, 1.725, 1.0, walnutWood);
  pushBox(glassEntries, 0.02, 1.28, 1.96, STUDIO_MIN_X, 1.725, 1.0, 0xe8f6ff, null, 'glass');
  addObstacle(STUDIO_MIN_X - 0.10, STUDIO_MIN_X + 0.10, -0.25, STUDIO_MAX_Z);

  // Room B Outer Walls (North lz=-2.25, South lz=+2.25, East lx=+13.1)
  const studioW = STUDIO_MAX_X - STUDIO_MIN_X;
  const studioMidX = (STUDIO_MIN_X + STUDIO_MAX_X) / 2;
  const studioD = STUDIO_MAX_Z - STUDIO_MIN_Z;
  pushBox(shellEntries, studioW + 0.2, ROOM_H, WALL_T, studioMidX, ROOM_H / 2, STUDIO_MIN_Z - WALL_T / 2, studioWall);
  pushBox(shellEntries, studioW + 0.2, ROOM_H, WALL_T, studioMidX, ROOM_H / 2, STUDIO_MAX_Z + WALL_T / 2, studioWall);
  pushBox(shellEntries, WALL_T, ROOM_H, studioD + 0.3, STUDIO_MAX_X + WALL_T / 2, ROOM_H / 2, 0, studioWall);
  // Studio warm dado wood trim
  pushBox(shellEntries, studioW, 0.96, 0.04, studioMidX, 0.48, STUDIO_MIN_Z + 0.02, 0x9b7752);
  pushBox(shellEntries, studioW, 0.96, 0.04, studioMidX, 0.48, STUDIO_MAX_Z - 0.02, 0x9b7752);
  pushBox(shellEntries, 0.04, 0.96, studioD, STUDIO_MAX_X - 0.02, 0.48, 0, 0x9b7752);

  // =========================================================================
  // 2. FRONT TEACHING AREA, CORRIDOR FIXTURES & CEILING LIGHTS
  // =========================================================================

  // Raised wooden lecture dais (讲台: 5.6m wide × 1.26m deep × 0.10m high — unobstructed walkable!)
  pushBox(frontCorridorEntries, 5.60, 0.10, 1.26, 0, 0.05, -3.55, 0xb88652);
  pushBox(frontCorridorEntries, 5.66, 0.025, 0.045, 0, 0.095, -2.92, 0xd9b366); // brass nosing strip

  // Giant 3D Framed Green Blackboard (4.80m × 1.40m at lz = -4.11)
  pushBox(frontCorridorEntries, 4.94, 1.52, 0.08, 0, 1.80, -4.14, oakWood); // outer frame
  pushBox(frontCorridorEntries, 4.96, 0.045, 0.16, 0, 1.04, -4.08, oakWood); // chalk ledge
  // 3D Chalk sticks & wooden felt erasers resting on chalk ledge
  const chalkSticks = [
    [-0.90, 0xf8faf4], [-0.82, 0xffe878], [-0.74, 0xff9ec4],
    [0.62, 0xf8faf4], [0.70, 0x8ce6ff], [0.78, 0xffe878],
  ];
  for (const [cx, col] of chalkSticks) {
    pushCyl(frontCorridorEntries, 0.008, 0.008, 0.075, 6, cx, 1.072, -4.04, col, [0, 0.3, Math.PI / 2]);
  }
  for (const ex of [-1.45, 1.35]) {
    pushBox(frontCorridorEntries, 0.16, 0.032, 0.058, ex, 1.08, -4.05, walnutWood);
    pushBox(frontCorridorEntries, 0.15, 0.016, 0.052, ex, 1.066, -4.05, 0x4b5350);
  }

  // 3D Motto Banner Frame above blackboard (y = 2.90)
  pushBox(frontCorridorEntries, 4.30, 0.78, 0.07, 0, 2.92, -4.15, 0x8a1a1d);
  pushBox(frontCorridorEntries, 4.36, 0.045, 0.09, 0, 3.31, -4.14, 0xe8be58);
  pushBox(frontCorridorEntries, 4.36, 0.045, 0.09, 0, 2.53, -4.14, 0xe8be58);

  // Round 3D Classroom Wall Clock housing (right of motto banner)
  pushCyl(frontCorridorEntries, 0.30, 0.30, 0.065, 16, 3.15, 2.84, -4.14, 0x323b46, [Math.PI / 2, 0, 0]);

  // Teacher's Desk / Multimedia Lecture Podium (讲桌 on left side of dais so center blackboard is 100% open!)
  const tdX = -2.05;
  const tdZ = -3.34;
  pushBox(frontCorridorEntries, 1.18, 0.86, 0.62, tdX, 0.53, tdZ, 0x996b42);
  pushBox(frontCorridorEntries, 1.24, 0.055, 0.68, tdX, 0.985, tdZ, 0xc99660);
  // Sloped lectern box + multimedia control monitor + lecture mic + textbooks + chalk box + red thermos mug + brass desk bell
  pushBox(frontCorridorEntries, 0.44, 0.08, 0.32, tdX - 0.18, 1.04, tdZ + 0.04, 0x805533, [0.14, 0, 0]);
  pushBox(frontCorridorEntries, 0.34, 0.22, 0.032, tdX - 0.34, 1.15, tdZ - 0.14, 0x222933, [-0.22, 0.24, 0]);
  pushBox(emissiveEntries, 0.30, 0.18, 0.012, tdX - 0.335, 1.15, tdZ - 0.122, 0x6ac8f5, [-0.22, 0.24, 0], 'emissive');
  pushCyl(frontCorridorEntries, 0.010, 0.012, 0.24, 6, tdX + 0.04, 1.12, tdZ - 0.08, 0x2b333d, [-0.28, 0, 0]);
  pushBox(frontCorridorEntries, 0.28, 0.06, 0.20, tdX + 0.28, 1.04, tdZ - 0.06, 0xc83e3e, [0, 0.12, 0]);
  pushBox(frontCorridorEntries, 0.25, 0.04, 0.19, tdX + 0.28, 1.09, tdZ - 0.06, 0x3574b2, [0, -0.05, 0]);
  pushBox(frontCorridorEntries, 0.14, 0.08, 0.11, tdX - 0.44, 1.05, tdZ + 0.18, 0xe4d4b2); // chalk box
  pushCyl(frontCorridorEntries, 0.042, 0.044, 0.19, 10, tdX + 0.48, 1.11, tdZ + 0.15, 0xd43838); // red thermos mug
  pushCyl(frontCorridorEntries, 0.044, 0.044, 0.032, 10, tdX + 0.48, 1.22, tdZ + 0.15, 0xdce3ec); // silver lid
  pushCyl(frontCorridorEntries, 0.038, 0.052, 0.042, 10, tdX + 0.12, 1.035, tdZ + 0.20, 0xe8bd52); // brass desk bell
  pushBox(frontCorridorEntries, 0.72, 0.012, 0.034, tdX + 0.02, 1.018, tdZ - 0.24, 0xe8c474, [0, 0.04, 0]); // wooden meter ruler
  addObstacle(tdX - 0.62, tdX + 0.62, tdZ - 0.34, tdZ + 0.34);

  // Ceiling-Mounted Multimedia Classroom Projector (classic university lecture hall fixture, clear of all 3 ceiling fans!)
  pushCyl(frontCorridorEntries, 0.022, 0.022, 0.28, 8, 0, ROOM_H - 0.14, -1.02, 0x9aa6b0);
  pushBox(frontCorridorEntries, 0.42, 0.13, 0.32, 0, ROOM_H - 0.32, -1.02, 0xeef2f5);
  pushCyl(frontCorridorEntries, 0.048, 0.048, 0.04, 10, -0.10, ROOM_H - 0.32, -1.19, 0x26313d, [Math.PI / 2, 0, 0]);
  pushBox(emissiveEntries, 0.03, 0.02, 0.02, 0.14, ROOM_H - 0.32, -1.185, 0x62f5a8, null, 'emissive');

  // Back Wall Giant Chalkboard Frame (黑板报框 at lz = +4.12)
  pushBox(frontCorridorEntries, 4.16, 1.56, 0.07, -0.35, 1.78, 4.14, oakWood);
  // Back corner wooden cleaning cabinet (lx = -4.75, lz = +3.82, clear of back cross-aisle!)
  pushBox(frontCorridorEntries, 0.68, 1.72, 0.42, -4.85, 0.86, 3.86, 0x9b6d44);
  pushBox(frontCorridorEntries, 0.62, 1.58, 0.03, -4.85, 0.86, 3.64, 0xb8895a);
  addObstacle(-5.22, -4.48, 3.62, 4.16);

  // Potted Classroom Plants on West Sunlit Window Sills (3 pots)
  for (const pz of [-3.08, -1.02, 1.02]) {
    pushCyl(frontCorridorEntries, 0.095, 0.072, 0.16, 8, CLASS_MIN_X - 0.02, 1.16, pz + 0.45, 0xc26e4d);
    pushBox(frontCorridorEntries, 0.16, 0.16, 0.16, CLASS_MIN_X - 0.02, 1.30, pz + 0.45, 0x4b9459, [0.3, 0.5, 0.2]);
    pushBox(frontCorridorEntries, 0.12, 0.14, 0.12, CLASS_MIN_X - 0.01, 1.36, pz + 0.43, 0x62b068, [-0.2, 1.1, 0.3]);
  }

  // Open Classroom Wooden Door Leaves (folded flat against corridor side so zero blocking!)
  pushBox(frontCorridorEntries, 0.06, 2.30, 0.88, CLASS_MAX_X + 0.16, 1.15, -1.24, 0xa87648);
  pushBox(frontCorridorEntries, 0.06, 2.30, 0.88, CLASS_MAX_X + 0.16, 1.15, 1.24, 0xa87648);

  // Corridor Honor Board Frame & 3D Red Pennant Flag (流动红旗) on middle east wall (corridor side)
  pushBox(frontCorridorEntries, 0.05, 0.96, 1.42, CLASS_MAX_X + 0.11, 1.62, 0.0, walnutWood);
  // 3D Red Pennant (流动红旗) hanging beside the honor board
  pushBox(frontCorridorEntries, 0.03, 0.52, 0.34, CLASS_MAX_X + 0.11, 1.66, -1.08, 0xd6242a);
  pushBox(frontCorridorEntries, 0.04, 0.03, 0.40, CLASS_MAX_X + 0.12, 1.94, -1.08, 0xf2c852);

  // Corridor Student Lockers tucked neatly against North-East corridor wall (lx = +7.34, lz ∈ [-3.95, -2.55])
  // Leaves 1.65m clear corridor width (lx ∈ [5.60, 7.12])!
  pushBox(frontCorridorEntries, 0.44, 1.76, 1.38, CORRIDOR_MAX_X - 0.24, 0.88, -3.22, lockerSteel);
  for (let i = 0; i < 3; i++) {
    const lz = -3.66 + i * 0.44;
    pushBox(frontCorridorEntries, 0.03, 0.78, 0.38, CORRIDOR_MAX_X - 0.47, 1.30, lz, 0x91a6b3);
    pushBox(frontCorridorEntries, 0.03, 0.78, 0.38, CORRIDOR_MAX_X - 0.47, 0.46, lz, 0x91a6b3);
  }
  addObstacle(CORRIDOR_MAX_X - 0.48, CORRIDOR_MAX_X, -3.94, -2.50);

  // Corridor North End: Heavy 3D Iron Rooftop Stairwell Door (天台铁门 at lx=+6.55, lz=-4.14)
  pushBox(frontCorridorEntries, 1.32, 2.34, 0.12, 6.55, 1.17, CLASS_MIN_Z + 0.06, 0x334048); // steel frame
  pushBox(frontCorridorEntries, 1.14, 2.22, 0.08, 6.55, 1.12, CLASS_MIN_Z + 0.10, ironDoorGreen); // iron door leaf
  pushBox(frontCorridorEntries, 0.86, 0.07, 0.09, 6.55, 1.02, CLASS_MIN_Z + 0.17, 0xd8dfe6); // panic crash-bar
  pushBox(frontCorridorEntries, 1.10, 0.16, 0.02, 6.55, 0.24, CLASS_MIN_Z + 0.15, 0xf2c836); // caution base stripe

  // Corridor South End: Main Teaching Building Exit Door (走出教学楼 at lx=+6.55, lz=+4.14)
  pushBox(frontCorridorEntries, 1.56, 2.38, 0.12, 6.55, 1.19, CLASS_MAX_Z - 0.06, walnutWood);
  pushBox(frontCorridorEntries, 0.68, 2.24, 0.07, 6.18, 1.13, CLASS_MAX_Z - 0.10, 0x7b5638);
  pushBox(frontCorridorEntries, 0.68, 2.24, 0.07, 6.92, 1.13, CLASS_MAX_Z - 0.10, 0x7b5638);
  pushBox(frontCorridorEntries, 0.05, 0.34, 0.07, 6.46, 1.06, CLASS_MAX_Z - 0.16, 0xd9b366);
  pushBox(frontCorridorEntries, 0.05, 0.34, 0.07, 6.64, 1.06, CLASS_MAX_Z - 0.16, 0xd9b366);
  // Glowing green EXIT sign box above South Exit
  pushBox(frontCorridorEntries, 0.56, 0.22, 0.08, 6.55, 2.68, CLASS_MAX_Z - 0.08, 0x1e2b27);
  pushBox(emissiveEntries, 0.48, 0.14, 0.02, 6.55, 2.68, CLASS_MAX_Z - 0.125, 0x3ef29c, null, 'emissive');

  // Ceiling Fan Stationary Downrods & Canopies (3 fans along classroom centerline)
  const fanZPositions = [-2.05, 0.25, 2.55];
  for (const fz of fanZPositions) {
    pushCyl(frontCorridorEntries, 0.08, 0.08, 0.06, 10, 0, ROOM_H - 0.03, fz, 0xdde5e2);
    pushCyl(frontCorridorEntries, 0.018, 0.018, 0.58, 8, 0, ROOM_H - 0.32, fz, 0xcbd4d0);
  }

  // Dual Recessed/Suspended Fluorescent Ceiling Light Fixtures (0 real lights! Pure emissive tubes!)
  for (const lx of [-2.85, 2.85]) {
    for (const lz of [-2.40, 0.0, 2.40]) {
      pushBox(frontCorridorEntries, 1.48, 0.06, 0.26, lx, ROOM_H - 0.05, lz, 0xdce2e6);
      pushBox(emissiveEntries, 1.40, 0.028, 0.065, lx, ROOM_H - 0.088, lz - 0.055, 0xfffaf0, null, 'emissive');
      pushBox(emissiveEntries, 1.40, 0.028, 0.065, lx, ROOM_H - 0.088, lz + 0.055, 0xfffaf0, null, 'emissive');
    }
  }
  // Corridor ceiling light bars
  for (const lz of [-2.2, 0.2, 2.6]) {
    pushBox(frontCorridorEntries, 0.24, 0.05, 1.24, 6.55, ROOM_H - 0.04, lz, 0xdce2e6);
    pushBox(emissiveEntries, 0.12, 0.024, 1.16, 6.55, ROOM_H - 0.07, lz, 0xfff7e6, null, 'emissive');
  }

  // =========================================================================
  // 3. STUDENT DESKS & CHAIRS (4 ROWS × 3 COLUMNS = 24 SEATS, 2 BALANCED BATCHES)
  // =========================================================================
  const colCenters = [-3.35, 0.0, 3.35];
  buildDeskColumnBatch(colCenters, [-1.35, -0.15], deskEntriesA, group);
  buildDeskColumnBatch(colCenters, [1.05, 2.25], deskEntriesB, group);

  // 3 clean column obstacle boxes (guarantees smooth sliding along all 4 wide aisles & both cross-aisles!)
  for (const cx of colCenters) {
    addObstacle(cx - 0.66, cx + 0.66, -1.75, 2.65);
  }

  // =========================================================================
  // 4. ROOM B — CAMPUS BROADCAST BOOTH & BELL CONTROL ROOM PROPS
  // =========================================================================

  // Studio acoustic ceiling light panels (emissive only)
  for (const sx of [9.35, 11.45]) {
    pushBox(broadcastEntries, 1.18, 0.05, 0.24, sx, ROOM_H - 0.04, 0.0, 0x313a45);
    pushBox(emissiveEntries, 1.10, 0.024, 0.14, sx, ROOM_H - 0.07, 0.0, 0xfff4d6, null, 'emissive');
  }

  // Glowing Red "ON AIR" Studio Lamp Box above Observation Window (both corridor & studio visible!)
  pushBox(broadcastEntries, 0.14, 0.24, 0.66, STUDIO_MIN_X - 0.10, 2.66, 1.0, 0x20262e);
  pushBox(emissiveEntries, 0.02, 0.16, 0.56, STUDIO_MIN_X - 0.18, 2.66, 1.0, 0xff4450, null, 'emissive');

  // Acoustic vertical wood slats & dark studio foam baffles on East back wall (lx = +13.0)
  for (let sz = -1.75; sz <= 1.75; sz += 0.35) {
    pushBox(broadcastEntries, 0.04, 1.80, 0.12, STUDIO_MAX_X - 0.05, 2.05, sz, oakWood);
  }
  pushBox(broadcastEntries, 0.05, 1.42, 2.80, STUDIO_MAX_X - 0.03, 2.05, 0, studioFoam);

  // Warm woven studio floor mat inside Room B
  pushBox(broadcastEntries, 3.6, 0.014, 3.2, 10.35, 0.007, 0.1, 0x8b6a52);

  // Wood-Trimmed Broadcast Console Desk (lx = +11.60, lz = +0.35, facing West toward entering player!)
  const deskX = 11.60;
  const deskZ = 0.35;
  pushBox(broadcastEntries, 1.04, 0.80, 2.48, deskX, 0.40, deskZ, walnutWood);
  pushBox(broadcastEntries, 1.16, 0.06, 2.60, deskX - 0.04, 0.82, deskZ, oakWood);
  // Sloped studio mixer console housing + faders + buttons
  pushBox(broadcastEntries, 0.54, 0.18, 1.12, deskX - 0.16, 0.94, deskZ + 0.10, 0x2a323d, [0, 0, 0.18]);
  for (let i = 0; i < 6; i++) {
    const fz = deskZ - 0.32 + i * 0.16;
    pushBox(broadcastEntries, 0.24, 0.016, 0.02, deskX - 0.18, 1.03, fz, 0x14181f, [0, 0, 0.18]);
    pushBox(broadcastEntries, 0.035, 0.032, 0.045, deskX - 0.22 + (i % 3) * 0.05, 1.045, fz, i === 0 ? 0xff4d5a : 0xdde5ee);
  }
  // Dual VU-Meter Amp Deck upright rack on the console (holds live VU Canvas!)
  pushBox(broadcastEntries, 0.38, 0.42, 0.82, deskX + 0.26, 1.06, deskZ + 0.08, 0x202730);
  // Flanking studio monitor speakers
  for (const sz of [-0.92, 1.06]) {
    pushBox(broadcastEntries, 0.28, 0.42, 0.26, deskX + 0.22, 1.06, deskZ + sz, 0x272f3a);
    pushCyl(broadcastEntries, 0.08, 0.08, 0.03, 12, deskX + 0.07, 1.02, deskZ + sz, 0x161a20, [0, 0, Math.PI / 2]);
    pushCyl(broadcastEntries, 0.04, 0.04, 0.03, 10, deskX + 0.07, 1.18, deskZ + sz, 0xd4b26a, [0, 0, Math.PI / 2]);
  }
  // Gooseneck Campus Broadcast Microphone (校园广播麦克风) right on front edge of desk!
  const micX = deskX - 0.44;
  const micZ = deskZ - 0.15;
  pushCyl(broadcastEntries, 0.075, 0.09, 0.035, 12, micX, 0.87, micZ, 0x1f252e); // weighted base
  pushCyl(broadcastEntries, 0.012, 0.014, 0.24, 8, micX, 1.00, micZ, 0x3b444f); // lower stem
  pushCyl(broadcastEntries, 0.010, 0.012, 0.22, 8, micX - 0.06, 1.18, micZ, 0x3b444f, [0, 0, 0.48]); // gooseneck arm
  pushCyl(broadcastEntries, 0.028, 0.022, 0.085, 10, micX - 0.14, 1.27, micZ, 0xbfc8d4, [0, 0, 1.25]); // silver mic head
  pushCyl(broadcastEntries, 0.068, 0.068, 0.014, 12, micX - 0.21, 1.28, micZ, 0x22272f, [0, 0, Math.PI / 2]); // pop filter
  pushBox(emissiveEntries, 0.025, 0.025, 0.025, micX - 0.10, 1.25, micZ, 0xff4450, null, 'emissive'); // mic live red ring LED

  // Retro vinyl / cassette stack & broadcast script clipboard on left edge of desk
  pushBox(broadcastEntries, 0.28, 0.022, 0.34, deskX - 0.22, 0.86, deskZ - 0.82, 0xf2e7ce, [0, 0.22, 0]);
  pushBox(broadcastEntries, 0.22, 0.06, 0.22, deskX + 0.18, 0.88, deskZ - 0.56, 0x3578b0);
  addSeat(group, deskX + 0.86, 0.49, deskZ + 0.08, -Math.PI / 2, '播音椅', { indoor: true, desk: true });
  // Studio swivel chair tucked neatly on East side behind desk
  pushCyl(broadcastEntries, 0.24, 0.24, 0.06, 12, deskX + 0.86, 0.46, deskZ + 0.08, 0x2b3644);
  pushCyl(broadcastEntries, 0.03, 0.03, 0.40, 8, deskX + 0.86, 0.24, deskZ + 0.08, 0x454f5b);
  pushBox(broadcastEntries, 0.06, 0.46, 0.42, deskX + 1.08, 0.72, deskZ + 0.08, 0x2b3644);
  addObstacle(deskX - 0.62, STUDIO_MAX_X, deskZ - 1.32, deskZ + 1.32);

  // Retro Broadcast Equipment Rack on South Wall of Room B (out of walkway)
  pushBox(broadcastEntries, 1.26, 1.18, 0.46, 9.65, 0.59, STUDIO_MAX_Z - 0.28, 0x303844);
  pushBox(broadcastEntries, 1.14, 0.26, 0.04, 9.65, 0.94, STUDIO_MAX_Z - 0.51, 0x495566);
  pushBox(broadcastEntries, 1.14, 0.26, 0.04, 9.65, 0.58, STUDIO_MAX_Z - 0.51, 0x3e4959);
  addObstacle(9.00, 10.30, STUDIO_MAX_Z - 0.54, STUDIO_MAX_Z);

  // Bright Red Wall-Mounted "Manual School Bell Switch" Box (手动下课铃开关 on North Wall of Room B!)
  const bellX = 9.45;
  const bellZ = STUDIO_MIN_Z + 0.09;
  pushBox(broadcastEntries, 0.54, 0.66, 0.16, bellX, 1.48, bellZ, redSwitch); // chunky red steel box
  pushBox(broadcastEntries, 0.58, 0.04, 0.18, bellX, 1.82, bellZ, 0xf4ce38); // yellow hazard top bar
  pushBox(broadcastEntries, 0.58, 0.04, 0.18, bellX, 1.14, bellZ, 0xf4ce38); // yellow hazard bottom bar
  // Oversized round push button + brass pull-handle switch on front of box
  pushCyl(broadcastEntries, 0.082, 0.092, 0.04, 14, bellX - 0.10, 1.48, bellZ + 0.095, 0x242a32, [Math.PI / 2, 0, 0]);
  pushCyl(broadcastEntries, 0.064, 0.064, 0.055, 14, bellX - 0.10, 1.48, bellZ + 0.125, 0xff2a38, [Math.PI / 2, 0, 0]);
  pushBox(broadcastEntries, 0.06, 0.22, 0.04, bellX + 0.12, 1.48, bellZ + 0.095, 0x242a32);
  pushCyl(broadcastEntries, 0.018, 0.018, 0.16, 8, bellX + 0.12, 1.52, bellZ + 0.145, 0xe8bd52, [0.45, 0, 0]);
  // Glowing green ready lamp on switch box
  pushBox(emissiveEntries, 0.06, 0.06, 0.03, bellX + 0.16, 1.70, bellZ + 0.085, 0x52ff88, null, 'emissive');
  // Steel conduit pipe leading up to iconic silver round electric campus bell (校园电铃)!
  pushCyl(broadcastEntries, 0.018, 0.018, 0.62, 8, bellX, 2.12, bellZ - 0.02, 0x86929e);
  pushCyl(broadcastEntries, 0.18, 0.20, 0.09, 16, bellX, 2.52, bellZ + 0.02, 0xd4dce4, [Math.PI / 2, 0, 0]); // bell dome
  pushCyl(broadcastEntries, 0.035, 0.035, 0.11, 10, bellX, 2.52, bellZ + 0.05, 0x2e3640, [Math.PI / 2, 0, 0]); // bell center nut
  pushBox(broadcastEntries, 0.04, 0.16, 0.04, bellX, 2.28, bellZ + 0.03, 0x2e3640); // striker arm
  pushCyl(broadcastEntries, 0.026, 0.026, 0.03, 8, bellX, 2.34, bellZ + 0.05, 0xe8bd52, [Math.PI / 2, 0, 0]); // striker ball

  // =========================================================================
  // 5. MERGE STATIC BATCHES (STRICTLY <= 2,500 TRIS PER MESH!)
  // =========================================================================
  const addMerged = (entries, mat, name, extra = {}) => {
    const meshes = createMergedMeshes(entries, mat, { namePrefix: name, receiveShadow: false, castShadow: false });
    for (const m of meshes) {
      m.name = name;
      if (extra.skipAnimeOutline) m.userData.skipAnimeOutline = true;
      group.add(m);
    }
    return meshes[0] || null;
  };

  addMerged(shellEntries, { solid: matSolid }, 'SchoolInterior_ShellWalls');
  addMerged(frontCorridorEntries, { solid: matSolid }, 'SchoolInterior_FrontAndCorridorProps');
  addMerged(deskEntriesA, { solid: matSolid }, 'SchoolInterior_StudentDesksA');
  addMerged(deskEntriesB, { solid: matSolid }, 'SchoolInterior_StudentDesksB');
  addMerged(broadcastEntries, { solid: matSolid }, 'SchoolInterior_BroadcastRoomProps');
  addMerged(glassEntries, { glass: matGlass }, 'SchoolInterior_Glass', { skipAnimeOutline: true });
  const emissiveMesh = addMerged(emissiveEntries, { emissive: matEmissive }, 'SchoolInterior_EmissiveFixtures', { skipAnimeOutline: true });

  // =========================================================================
  // 6. TEXTURED TERRAZZO FLOOR (1 MESH)
  // =========================================================================
  const floorEntries = [];
  const pushFloorPlane = (w, d, x, z) => {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    // Scale UVs proportionally to world meters so tile sizes stay uniform across rooms
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (uv.getX(i) * w) / 13.1, (uv.getY(i) * d) / 8.5);
    }
    floorEntries.push({ geo, matKey: 'floor', pos: [x, 0, z], keepUv: true, disposeSource: true });
  };
  pushFloorPlane(fullW, roomD, fullCenterX, 0);
  pushFloorPlane(studioW, studioD, studioMidX, 0);
  const floorMesh = addMerged(floorEntries, { floor: matFloor }, 'SchoolInterior_Floor', { skipAnimeOutline: true });
  if (floorMesh) floorMesh.receiveShadow = false;

  // =========================================================================
  // 7. SUNLIT WINDOW BACKDROP & DYNAMIC SCHOOL CANVAS TEXTURES
  // =========================================================================

  // 7a. Sunlit Liuzhou Campus Window Backdrop (outside West windows)
  const windowBackdropTex = createWindowBackdropTexture();
  const matWindowBackdrop = markShared(
    new THREE.MeshBasicMaterial({
      map: windowBackdropTex,
      color: new THREE.Color(0xffffff),
    }),
  );
  const windowBackdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(roomD + 0.1, 2.10), matWindowBackdrop);
  windowBackdropMesh.name = 'SchoolInterior_WindowBackdrop';
  windowBackdropMesh.position.set(CLASS_MIN_X - 0.56, 2.0, 0);
  windowBackdropMesh.rotation.y = Math.PI / 2;
  windowBackdropMesh.userData.skipAnimeOutline = true;
  group.add(windowBackdropMesh);

  // 7b. Live 1024×320 Chalk Blackboard Canvas (动态粉笔涂鸦/切换学校重绘，keepCanvas: true)
  const blackboardCanvas = makeCanvas(1024, 320);
  const blackboardTex = blackboardCanvas
    ? optimizeStaticCanvasTexture(new THREE.CanvasTexture(blackboardCanvas), { keepCanvas: true, anisotropy: 4, generateMipmaps: false })
    : makeFallbackTexture(30, 74, 59);
  blackboardTex.colorSpace = THREE.SRGBColorSpace;
  const matBlackboard = new THREE.MeshBasicMaterial({ map: blackboardTex });
  const blackboardMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.78, 1.38), matBlackboard);
  blackboardMesh.name = 'SchoolInterior_BlackboardCanvas';
  blackboardMesh.position.set(0, 1.80, -4.095);
  blackboardMesh.userData.skipAnimeOutline = true;
  group.add(blackboardMesh);

  // 7c. Live 1024×192 Red/Gold School Motto Banner Canvas (动态切校重绘，keepCanvas: true)
  const mottoCanvas = makeCanvas(1024, 192);
  const mottoTex = mottoCanvas
    ? optimizeStaticCanvasTexture(new THREE.CanvasTexture(mottoCanvas), { keepCanvas: true, anisotropy: 4, generateMipmaps: false })
    : makeFallbackTexture(184, 34, 40);
  mottoTex.colorSpace = THREE.SRGBColorSpace;
  const matMotto = new THREE.MeshBasicMaterial({ map: mottoTex });
  const mottoMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.20, 0.68), matMotto);
  mottoMesh.name = 'SchoolInterior_MottoBannerCanvas';
  mottoMesh.position.set(0, 2.92, -4.105);
  mottoMesh.userData.skipAnimeOutline = true;
  group.add(mottoMesh);

  // 7d. Live 1024×384 Back Chalkboard Newspaper & Countdown Canvas (动态切校重绘，keepCanvas: true)
  const backBoardCanvas = makeCanvas(1024, 384);
  const backBoardTex = backBoardCanvas
    ? optimizeStaticCanvasTexture(new THREE.CanvasTexture(backBoardCanvas), { keepCanvas: true, anisotropy: 4, generateMipmaps: false })
    : makeFallbackTexture(29, 71, 57);
  backBoardTex.colorSpace = THREE.SRGBColorSpace;
  const matBackBoard = new THREE.MeshBasicMaterial({ map: backBoardTex });
  const backBoardMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.02, 1.44), matBackBoard);
  backBoardMesh.name = 'SchoolInterior_BackBoardCanvas';
  backBoardMesh.position.set(-0.35, 1.78, 4.098);
  backBoardMesh.rotation.y = Math.PI;
  backBoardMesh.userData.skipAnimeOutline = true;
  group.add(backBoardMesh);

  // 7e. Live 512×256 Broadcast Studio Dual VU-Meter Console Canvas (动态指针重绘，keepCanvas: true)
  const vuCanvas = makeCanvas(512, 256);
  const vuTex = vuCanvas
    ? optimizeStaticCanvasTexture(new THREE.CanvasTexture(vuCanvas), { keepCanvas: true, anisotropy: 4, generateMipmaps: false })
    : makeFallbackTexture(32, 40, 50);
  vuTex.colorSpace = THREE.SRGBColorSpace;
  const matVU = new THREE.MeshBasicMaterial({ map: vuTex });
  const vuMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.36), matVU);
  vuMesh.name = 'SchoolInterior_BroadcastVUCanvas';
  vuMesh.position.set(deskX + 0.065, 1.06, deskZ + 0.08);
  vuMesh.rotation.y = -Math.PI / 2;
  vuMesh.userData.skipAnimeOutline = true;
  group.add(vuMesh);

  // 7f. Single-Draw-Call Dynamic 1024×512 Signage Atlas (动态切校重绘，keepCanvas: true)
  const signageAtlasCanvas = makeCanvas(1024, 512);
  const signageAtlasTex = signageAtlasCanvas
    ? optimizeStaticCanvasTexture(new THREE.CanvasTexture(signageAtlasCanvas), { keepCanvas: true, anisotropy: 4, generateMipmaps: false })
    : makeFallbackTexture(230, 224, 210);
  signageAtlasTex.colorSpace = THREE.SRGBColorSpace;
  const matSignageAtlas = new THREE.MeshBasicMaterial({ map: signageAtlasTex });
  const atlasEntries = [];
  const pushAtlas = (w, h, px, py, pw, ph, pos, rot = [0, 0, 0]) => {
    atlasEntries.push({
      geo: makeAtlasQuadGeo(w, h, px, py, pw, ph),
      matKey: 'atlas',
      pos,
      rot,
      keepUv: true,
      disposeSource: true,
    });
  };
  // Bell switch instruction plaque right beside red bell box on Room B North wall
  pushAtlas(0.78, 0.52, 0, 0, 384, 256, [bellX + 0.78, 1.50, STUDIO_MIN_Z + 0.03], [0, 0, 0]);
  // Classroom round wall clock face
  pushAtlas(0.54, 0.54, 384, 0, 256, 256, [3.15, 2.84, -4.102], [0, 0, 0]);
  // Corridor Bulletin / Honor Wall (dynamic per school!)
  pushAtlas(1.34, 0.88, 640, 0, 384, 256, [CLASS_MAX_X + 0.142, 1.62, 0.0], [0, Math.PI / 2, 0]);
  // Rooftop Stairwell Iron Door Sign (天台铁门)
  pushAtlas(0.92, 0.46, 0, 256, 512, 256, [6.55, 1.64, CLASS_MIN_Z + 0.148], [0, 0, 0]);
  // Broadcast Booth Door Plaque (above Room B studio doorway, corridor side)
  pushAtlas(0.74, 0.44, 512, 256, 256, 176, [STUDIO_MIN_X - 0.105, 2.66, -1.15], [0, -Math.PI / 2, 0]);
  // Campus Exit Plaque (on corridor South exit door)
  pushAtlas(0.74, 0.44, 768, 256, 256, 176, [6.55, 1.68, CLASS_MAX_Z - 0.142], [0, Math.PI, 0]);
  // Multimedia Lecture Podium Front Nameplate (faces student aisles!)
  pushAtlas(1.06, 0.18, 512, 432, 512, 80, [tdX, 0.72, tdZ + 0.318], [0, 0, 0]);

  addMerged(atlasEntries, { atlas: matSignageAtlas }, 'SchoolInterior_SignageAtlas', { skipAnimeOutline: true });

  // =========================================================================
  // 8. 3 SPINNING RETRO 3-BLADE CEILING FANS (3 DYNAMIC MESHES)
  // =========================================================================
  const fanMeshes = [];
  for (let i = 0; i < fanZPositions.length; i++) {
    const fEntries = [];
    // Central motor housing + gold cap ring
    pushCyl(fEntries, 0.15, 0.17, 0.09, 12, 0, 0, 0, 0xe8efe9);
    pushCyl(fEntries, 0.07, 0.05, 0.04, 10, 0, -0.055, 0, 0xd4b26a);
    // 3 classic retro metal ceiling fan blades
    for (let b = 0; b < 3; b++) {
      const ang = (b * Math.PI * 2) / 3;
      const dx = Math.cos(ang) * 0.42;
      const dz = Math.sin(ang) * 0.42;
      pushBox(fEntries, 0.64, 0.014, 0.13, dx, -0.01, dz, 0xf2f6f0, [0.10, -ang, 0]);
      pushBox(fEntries, 0.18, 0.022, 0.045, Math.cos(ang) * 0.16, 0.0, Math.sin(ang) * 0.16, 0xbec9c4, [0, -ang, 0]);
    }
    const [fanMesh] = createMergedMeshes(fEntries, { solid: matSolid }, { namePrefix: `SchoolInterior_CeilingFan_${i}` });
    fanMesh.name = `SchoolInterior_CeilingFan_${i}`;
    fanMesh.position.set(0, ROOM_H - 0.62, fanZPositions[i]);
    fanMesh.rotation.y = i * 1.1;
    group.add(fanMesh);
    fanMeshes.push(fanMesh);
  }

  // Ensure interior meshes never register as outdoor collision obstacles
  group.traverse((o) => {
    o.userData.obstacle = false;
    o.userData.walkable = false;
  });

  // =========================================================================
  // 9. STATE, DYNAMIC TEXTURES, BOUNDS & INTERACTIONS
  // =========================================================================
  let activeSchool = { ...DEFAULT_SCHOOL };
  const chalkBySchool = new Map();
  let broadcastPulseTimer = 0;
  let lastVuPulseRedraw = -1;

  function redrawAllSchoolCanvases() {
    const saved = chalkBySchool.get(activeSchool.id) || null;
    drawBlackboardCanvas(blackboardCanvas, activeSchool, saved);
    blackboardTex.needsUpdate = true;

    drawMottoBannerCanvas(mottoCanvas, activeSchool);
    mottoTex.needsUpdate = true;

    drawBackBoardCanvas(backBoardCanvas, activeSchool);
    backBoardTex.needsUpdate = true;

    const p = broadcastPulseTimer > 0 ? 0.65 : 0;
    drawBroadcastVUCanvas(vuCanvas, activeSchool, p);
    vuTex.needsUpdate = true;

    drawSignageAtlasCanvas(signageAtlasCanvas, activeSchool);
    signageAtlasTex.needsUpdate = true;
  }

  redrawAllSchoolCanvases();

  function setActiveSchool(school, savedChalkState = null) {
    activeSchool = normalizeSchool(school);
    if (savedChalkState !== null && savedChalkState !== undefined) {
      if (typeof savedChalkState === 'string') {
        chalkBySchool.set(activeSchool.id, { text: savedChalkState, color: 'white', presetLabel: '' });
      } else if (typeof savedChalkState === 'object') {
        const text = Array.isArray(savedChalkState.lines)
          ? savedChalkState.lines.join('\n')
          : String(savedChalkState.text || '');
        chalkBySchool.set(activeSchool.id, {
          text,
          color: savedChalkState.color || 'white',
          presetLabel: savedChalkState.presetLabel || '',
        });
      }
    }
    redrawAllSchoolCanvases();
    return activeSchool;
  }

  function setBlackboardContent(schoolId, payload = {}) {
    // Support both setBlackboardContent(schoolId, { text, color, presetLabel }) and single-object call
    let targetId = schoolId;
    let data = payload;
    if (schoolId && typeof schoolId === 'object') {
      data = schoolId;
      targetId = activeSchool.id;
    }
    targetId = String(targetId || activeSchool.id);

    const text = Array.isArray(data?.lines)
      ? data.lines.join('\n')
      : String(data?.text ?? '');
    const nextState = {
      schoolId: targetId,
      text: text.slice(0, 120),
      color: data?.color || 'white',
      presetLabel: data?.presetLabel ? String(data.presetLabel) : '',
    };
    chalkBySchool.set(targetId, nextState);

    if (targetId === activeSchool.id) {
      drawBlackboardCanvas(blackboardCanvas, activeSchool, nextState);
      blackboardTex.needsUpdate = true;
    }
    return { ...nextState };
  }

  function getBlackboardState(schoolId = null) {
    const id = String(schoolId || activeSchool.id);
    const s = chalkBySchool.get(id);
    return s ? { ...s } : { schoolId: id, text: '', color: 'white', presetLabel: '' };
  }

  function triggerBroadcastVisual(durationSec = 4.5) {
    broadcastPulseTimer = Math.max(broadcastPulseTimer, Number(durationSec) || 4.5);
  }

  // Exact Indoor AABB bounds (matches PlayerController RADIUS = 0.32 cleanly!)
  const bounds = {
    minX: STAGE_X + CLASS_MIN_X + 0.38,
    maxX: STAGE_X + STUDIO_MAX_X - 0.38,
    minY: STAGE_Y,
    maxY: STAGE_Y + ROOM_H - 0.25,
    minZ: STAGE_Z + CLASS_MIN_Z + 0.38,
    maxZ: STAGE_Z + CLASS_MAX_Z - 0.38,
    obstacles,
  };

  const floorY = STAGE_Y;
  // Spawn right in the wide Right-Center Aisle near back classroom door, facing straight toward the iconic blackboard & desks!
  const spawnPos = [STAGE_X + 1.68, STAGE_Y, STAGE_Z + 2.95];
  const spawnYaw = Math.PI - 0.16;

  function getInteractions() {
    return [
      {
        id: 'blackboard',
        label: '黑板自由写字涂鸦',
        key: 'F',
        pos: [STAGE_X + 0.20, STAGE_Y, STAGE_Z - 3.35],
        radius: 2.3,
      },
      {
        id: 'pa-mic',
        label: '校园广播站 · 全校广播喊话',
        key: 'F',
        pos: [STAGE_X + 10.65, STAGE_Y, STAGE_Z + 0.45],
        radius: 1.9,
      },
      {
        id: 'bell-switch',
        label: '手动拉响全校下课铃',
        key: 'F',
        pos: [STAGE_X + 9.45, STAGE_Y, STAGE_Z - 1.75],
        radius: 1.8,
      },
      {
        id: 'to-rooftop',
        label: '推开天台铁门 · 登上教学楼天台',
        key: 'F',
        pos: [STAGE_X + 6.55, STAGE_Y, STAGE_Z - 3.45],
        radius: 2.0,
      },
      {
        id: 'to-campus',
        label: '走出教学楼 · 返回校园操场',
        key: 'F',
        pos: [STAGE_X + 6.55, STAGE_Y, STAGE_Z + 3.45],
        radius: 2.0,
      },
    ];
  }

  function getIndoorZoneConfig(school = null, handlers = {}) {
    const s = school ? normalizeSchool(school) : activeSchool;
    return {
      id: 'school-interior',
      name: getRoomBadgeTitle(s),
      bounds,
      floorY,
      fov: 70,
      maxWalkSpeed: 2.65,
      onEnter: handlers.onEnter || (() => setVisible(true)),
      onExit: handlers.onExit || (() => setVisible(false)),
      interactions: getInteractions().map((item) => ({
        ...item,
        onTrigger: typeof handlers[item.id] === 'function' ? handlers[item.id] : null,
      })),
    };
  }

  function setVisible(on) {
    group.visible = Boolean(on);
  }

  // Measure stats while active, then hide by default (0 outdoor draw calls!)
  group.visible = true;
  const rawStats = measureAsset(group);
  group.visible = false;

  const stats = Object.freeze({
    ...rawStats,
    visibleMeshesWhenActive: rawStats.visMeshes,
    defaultVisible: false,
    stageOrigin: [STAGE_X, STAGE_Y, STAGE_Z],
  });

  const dayWinCol = new THREE.Color(0xffffff);
  const duskWinCol = new THREE.Color(0xffcfa0);
  const nightWinCol = new THREE.Color(0x3a527c);
  const tmpWinCol = new THREE.Color();
  let animTime = 0;

  function update(dt, nightFactor = 0) {
    if (!group.visible) return;
    const step = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    animTime += step;

    // Gentle retro 3-blade ceiling fan rotation
    for (let i = 0; i < fanMeshes.length; i++) {
      fanMeshes[i].rotation.y += step * (2.6 + i * 0.14);
    }

    // Time-of-day indoor warm bounce & sunlit window backdrop shift (0 dynamic lights)
    const nf = THREE.MathUtils.clamp(Number(nightFactor) || 0, 0, 1);
    matSolid.emissiveIntensity = 0.12 + 0.34 * nf;
    matFloor.emissiveIntensity = 0.36 + 0.14 * nf;

    if (nf < 0.5) {
      tmpWinCol.lerpColors(dayWinCol, duskWinCol, nf * 2.0);
    } else {
      tmpWinCol.lerpColors(duskWinCol, nightWinCol, (nf - 0.5) * 2.0);
    }
    matWindowBackdrop.color.copy(tmpWinCol);

    // Optional VU-meter needle dance while broadcasting PA announcement
    if (broadcastPulseTimer > 0) {
      broadcastPulseTimer = Math.max(0, broadcastPulseTimer - step);
      const q = Math.floor(animTime * 8);
      if (q !== lastVuPulseRedraw) {
        lastVuPulseRedraw = q;
        const level = broadcastPulseTimer > 0 ? 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(animTime * 11.5)) : 0;
        drawBroadcastVUCanvas(vuCanvas, activeSchool, level);
        vuTex.needsUpdate = true;
      }
      if (emissiveMesh) {
        // Subtle glow unaffected, no geometry mutation
      }
    }
  }

  return {
    group,
    bounds,
    floorY,
    spawnPos,
    spawnYaw,
    setVisible,
    setActiveSchool,
    setBlackboardContent,
    getBlackboardState,
    getActiveSchool: () => ({ ...activeSchool }),
    getInteractions,
    getIndoorZoneConfig,
    triggerBroadcastVisual,
    update,
    stats,
  };
}
