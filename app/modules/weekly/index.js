// 阶段回顾模块：一段时间一段的复盘 + 分享模式（导出成图片，方便自己留存或分享）。
// 数据全部来自 selectors.weekReport()，界面与分享图共用同一份结果，避免两处算得不一样。
import { el, clear, toast } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { keyToTime, humanDuration, humanDurationShort, dateKey, fmtTime, dayDiff } from '../../core/time.js';
import { weekReport, weekDelta, rangeReport, weekStartKey } from '../../core/selectors.js';
import { weeklyClosing } from '../../data/corpus.js';

const WEEK_RANGE_COUNT = 4;
const MAX_RANGE_DAYS = 366;
let closeSharePreview = null;

/** 当前周 / 上一周 / 更早的某一周，文案随所选周变化 */
function weekWord(report) {
  if (report.offsetWeeks === 0) return '这周';
  if (report.offsetWeeks === 1) return '上周';
  return '那一周';
}
function headWord(report) {
  if (report.offsetWeeks === 0) return '本周';
  if (report.offsetWeeks === 1) return '上周';
  return '那一周';
}
/** 多日范围有自己的名字，单周仍沿用“这周 / 上周 / 那一周” */
function wordOf(report) {
  if (report.rangeLabel) return report.rangeLabel;
  return weekWord(report);
}
function headOf(report) {
  if (report.rangeLabel) return report.rangeLabel;
  return headWord(report);
}

/** 11 月 3 日 */
function md(key) {
  const d = new Date(keyToTime(key));
  return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
}

/** 本周（或某周）的区间文案 */
function rangeText(report) {
  if (report.startKey === report.endKey) return md(report.startKey);
  return md(report.startKey) + ' – ' + md(report.endKey);
}

/** 自动写一段可以直接粘进微信/飞书的话 */
export function reportText(report, diaryEntries = []) {
  const head = headOf(report) + '（' + rangeText(report) + '）';
  if (!report.minutes) return head + '没有专注记录。';
  const parts = [head + '专注 ' + humanDuration(report.minutes) + '，完成 ' + report.pomodoros + ' 个番茄，专注 ' + report.activeDays + ' 天。'];
  const top = report.tasks.slice(0, 3);
  if (top.length) {
    parts.push('主要投入：' + top.map((t, i) => (i + 1) + '. ' + t.title + ' ' + humanDurationShort(t.min)).join('；') + '。');
  }
  if (report.tags.length) {
    parts.push('分类：' + report.tags.map(t => t.tag + ' ' + humanDurationShort(t.min)).join('，') + '。');
  }
  if (report.plantKinds) {
    parts.push('种下的植物：' + report.plants.slice(0, 8).map(p =>
      p.name + (p.legacy ? '（收获过）' : ' ×' + p.count)
    ).join('、') + '。');
  }
  if (report.goalDays) {
    parts.push('每日目标：' + report.goalMetDays + '/' + report.goalDays + ' 天达成（每天 ' + report.dailyGoal + ' 个番茄）。');
  }
  if (diaryEntries.length) {
    const lines = diaryEntries.slice(0, 5).map(d => (d.mood ? d.mood + ' ' : '') + md(d.key) + '：' + d.note).filter(x => x.includes('：') && x.split('：')[1]);
    if (lines.length) parts.push('每日一句：\n' + lines.join('\n'));
  }
  if (report.countup) parts.push('另有 ' + report.countup + ' 段正计时（不限时长，按实际时长计入）。');
  if (report.aborted) parts.push('另有 ' + report.aborted + ' 段专注中途停下（已计入时长）。');
  return parts.join('\n');
}

// ---------------- 分享图：16:9 横版，内容按区块开关 ----------------
const CARD_W = 1920;
const CARD_H = 1080;
const INK = '#22302a';
const INK2 = '#5d7566';
const INK3 = '#8ba396';
const BRAND = '#3f8f5b';
const BRAND_LIGHT = '#e8f4ea';
const LINE = '#e4eee6';
const FONT = '"Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", sans-serif';
const SHARE_SECTIONS = { overview: true, chart: true, tasks: true, tags: true, summary: true, diary: true };

// 分享图里的植物小图：同一张图缓存一次，避免每次重画分享图都重新解码 6 张 512×512。
const shareArtCache = new Map();
function loadShareArt(url) {
  if (!url) return Promise.resolve(null);
  if (shareArtCache.has(url)) return shareArtCache.get(url);
  const task = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  shareArtCache.set(url, task);
  return task;
}
async function preloadSharePlants(plants) {
  const map = new Map();
  await Promise.all((plants || []).slice(0, 6).map(async (p) => {
    const img = await loadShareArt(p.art);
    if (img) map.set(p.art, img);
  }));
  return map;
}

function rr(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRR(ctx, x, y, w, h, r, color) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function txt(ctx, str, x, y, { size = 28, weight = 400, color = INK, align = 'left', baseline = 'alphabetic', letter = 0 } = {}) {
  ctx.font = weight + ' ' + size + 'px ' + FONT;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (letter && 'letterSpacing' in ctx) ctx.letterSpacing = letter + 'px';
  ctx.fillText(String(str), x, y);
  if (letter && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

/** 按宽度截断，超出补省略号 */
function clipText(ctx, str, maxWidth, size, weight = 400) {
  ctx.font = weight + ' ' + size + 'px ' + FONT;
  let s = String(str);
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

/** 按宽度换行，最多画 maxLines 行；最后一行超出时补省略号 */
function drawWrap(ctx, str, x, y, maxWidth, lineH, maxLines, size = 22, color = INK2, weight = 400) {
  let cursor = String(str || '');
  const lines = [];
  while (cursor && lines.length < maxLines) {
    let take = cursor;
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    while (take.length > 1 && ctx.measureText(take).width > maxWidth) take = take.slice(0, -1);
    lines.push(take);
    cursor = cursor.slice(take.length);
  }
  if (cursor && lines.length) {
    let last = lines[lines.length - 1];
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = last + '…';
  }
  lines.forEach((line, i) => txt(ctx, line, x, y + i * lineH, { size, color, weight }));
  return lines.length;
}

function hourText(minutes) {
  const hours = Number(minutes) / 60;
  if (!minutes) return '0';
  if (hours < 0.1) return '<0.1';
  if (hours >= 100) return String(Math.round(hours));
  return (Math.round(hours * 10) / 10).toFixed(1).replace(/\.0$/, '');
}

function monthDay(key) {
  const d = new Date(keyToTime(key));
  return (d.getMonth() + 1) + '/' + d.getDate();
}

/** 画 16:9 分享卡片，返回 canvas（1920×1080） */
export function drawShareCard(report, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const sections = Object.assign({}, SHARE_SECTIONS, opts.sections || {});
  const diary = Array.isArray(opts.diary) ? opts.diary : [];
  const plantImages = opts.plantImages || new Map();
  const plants = Array.isArray(report.plants) ? report.plants : [];
  const showPlants = !!(report.plantKinds && plants.length);

  // 背景：浅林色渐变 + 两团光晕
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, '#f7fcf5');
  bg.addColorStop(0.55, '#eef6ec');
  bg.addColorStop(1, '#e3efe0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const blob = (x, y, r, color) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  blob(110, 80, 520, 'rgba(206,232,203,0.85)');
  blob(1770, 1010, 560, 'rgba(224,238,206,0.8)');

  // 白卡
  fillRR(ctx, 48, 48, CARD_W - 96, CARD_H - 96, 36, 'rgba(255,255,255,0.96)');
  ctx.strokeStyle = 'rgba(63,143,91,0.10)';
  ctx.lineWidth = 2;
  rr(ctx, 48, 48, CARD_W - 96, CARD_H - 96, 36);
  ctx.stroke();

  const LEFT = 112;
  const RIGHT = CARD_W - 112;
  const LEFT_W = 1060;
  const RIGHT_X = 1228;
  const RIGHT_W = RIGHT - RIGHT_X;

  // 顶栏：品牌 + 范围徽章
  const headY = 126;
  ctx.beginPath();
  ctx.arc(LEFT + 14, headY - 9, 14, 0, Math.PI * 2);
  ctx.fillStyle = BRAND;
  ctx.fill();
  txt(ctx, 'TomaPlan', LEFT + 44, headY, { size: 30, weight: 700, color: INK });
  txt(ctx, opts.title || '专注阶段回顾', LEFT + 218, headY, { size: 23, color: INK3 });
  const badge = clipText(ctx, opts.badge || report.rangeLabel || '阶段回顾', 146, 22, 700);
  fillRR(ctx, RIGHT - 176, headY - 44, 176, 50, 25, BRAND_LIGHT);
  txt(ctx, badge, RIGHT - 88, headY - 10, { size: 22, weight: 700, color: BRAND, align: 'center' });

  // 范围
  const rangeY = 208;
  txt(ctx, clipText(ctx, opts.rangeText || report.rangeLabel || rangeText(report), LEFT_W, 40, 700), LEFT, rangeY, { size: 44, weight: 700, color: INK });
  txt(ctx, opts.subtitle || '一段时间 · 专注回顾', LEFT, rangeY + 38, { size: 21, color: INK3 });
  if (opts.compareText) txt(ctx, opts.compareText, RIGHT, rangeY + 38, { size: 21, color: INK3, align: 'right' });

  // 分隔线
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LEFT, 278);
  ctx.lineTo(RIGHT, 278);
  ctx.stroke();

  // 主数字：左栏
  txt(ctx, '专注总时长', LEFT, 324, { size: 19, color: INK3 });
  const hourStr = hourText(report.minutes);
  txt(ctx, hourStr, LEFT, 414, { size: 92, weight: 700, color: BRAND });
  ctx.font = '700 ' + 92 + 'px ' + FONT;
  const numW = ctx.measureText(hourStr).width;
  txt(ctx, '小时', LEFT + numW + 14, 407, { size: 27, weight: 600, color: INK2 });
  txt(ctx, '完成 ' + report.pomodoros + ' 个番茄', LEFT, 456, { size: 20, color: INK2 });
  if (report.countup) txt(ctx, '正计时 ' + report.countup + ' 段', LEFT + 186, 456, { size: 20, color: INK3 });
  else if (report.aborted) txt(ctx, '中途停下 ' + report.aborted + ' 段', LEFT + 186, 456, { size: 20, color: INK3 });
  if (showPlants) {
    const plantHead = report.rangeLabel ? '这段时间种下' : (report.offsetWeeks === 0 ? '这周种下' : '那周种下');
    const totalText = report.plantExact
      ? '共 ' + report.plantCount + ' 株 · ' + report.plantKinds + ' 种' + (plants.length > 6 ? ' · 只画前 6 种' : '')
      : '收获过 ' + report.plantKinds + ' 种' + (plants.length > 6 ? ' · 只画前 6 种' : '');
    txt(ctx, plantHead + ' · ' + totalText, LEFT, 482, { size: 18, weight: 700, color: INK2 });
    const shown = plants.slice(0, 6);
    const gap = 10;
    const chipW = (LEFT_W - gap * 5) / 6;
    const chipY = 494;
    const chipH = 52;
    shown.forEach((p, i) => {
      const x = LEFT + i * (chipW + gap);
      fillRR(ctx, x, chipY, chipW, chipH, 14, '#f5faf3');
      const img = plantImages.get(p.art);
      if (img) {
        ctx.drawImage(img, x + 8, chipY + 8, 36, 36);
      } else {
        fillRR(ctx, x + 8, chipY + 8, 36, 36, 10, '#e8f4ea');
        txt(ctx, (p.name || '植').slice(0, 1), x + 26, chipY + 33, { size: 18, weight: 700, color: BRAND, align: 'center' });
      }
      txt(ctx, clipText(ctx, p.name, chipW - 54, 16, 600), x + 50, chipY + 23, { size: 16, weight: 600, color: INK });
      txt(ctx, p.legacy ? '收获过' : '×' + p.count, x + 50, chipY + 42, {
        size: 12, weight: p.legacy ? 400 : 600, color: p.legacy ? INK3 : BRAND,
      });
      if (p.isNew) {
        ctx.beginPath();
        ctx.arc(x + chipW - 12, chipY + 12, 4, 0, Math.PI * 2);
        ctx.fillStyle = BRAND;
        ctx.fill();
      }
    });
  }

  // 右侧概览四格
  if (sections.overview) {
    const statsX = 860;
    const gap = 14;
    const cellW = (RIGHT - statsX - gap * 3) / 4;
    const stats = [
      ['专注天数', report.activeDays ? report.activeDays + ' 天' : '—'],
      ['日均', report.avgMin ? humanDurationShort(report.avgMin) : '—'],
      ['最多一天', report.bestDay && report.bestDay.min ? humanDurationShort(report.bestDay.min) + ' · ' + (report.bestDay.label || '—') : '—'],
      ['目标达成', report.goalDays ? report.goalMetDays + '/' + report.goalDays + ' 天 · ' + report.goalRate + '%' : '—'],
    ];
    stats.forEach(([label, value], i) => {
      const x = statsX + i * (cellW + gap);
      fillRR(ctx, x, 326, cellW, 86, 18, '#f5faf3');
      txt(ctx, label, x + 18, 355, { size: 18, color: INK3 });
      txt(ctx, clipText(ctx, value, cellW - 34, 23, 600), x + 18, 392, { size: 23, weight: 600, color: INK });
    });
  }

  // 左栏：每日柱状（有植物卡时整体下移，给本期植物让位）
  let leftY = showPlants ? 604 : 520;
  if (sections.chart) {
    txt(ctx, '每日专注', LEFT, leftY, { size: 25, weight: 700, color: INK });
    if (opts.compareText) txt(ctx, opts.compareText, LEFT + LEFT_W, leftY, { size: 20, color: INK3, align: 'right' });
    const chartTop = leftY + 32;
    const chartH = showPlants ? 140 : 170;
    const chartDays = report.chartDays || report.days || [];
    const maxMin = Math.max(60, ...chartDays.map(d => d.min));
    const colW = chartDays.length ? LEFT_W / chartDays.length : LEFT_W;
    chartDays.forEach((d, i) => {
      const cx = LEFT + colW * i + colW / 2;
      const barW = Math.min(58, Math.max(18, colW - 18));
      const h = d.min ? Math.max(10, Math.round((d.min / maxMin) * chartH)) : 6;
      fillRR(ctx, cx - barW / 2, chartTop + chartH - h, barW, h, 10, d.min ? '#dfeee2' : '#eef3ee');
      if (d.min) {
        const g = ctx.createLinearGradient(0, chartTop + chartH - h, 0, chartTop + chartH);
        g.addColorStop(0, '#6fbe87');
        g.addColorStop(1, '#3f8f5b');
        ctx.save();
        rr(ctx, cx - barW / 2, chartTop + chartH - h, barW, h, 10);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.restore();
      }
      if (d.min) txt(ctx, humanDurationShort(d.min), cx, chartTop + chartH - h - 12, { size: chartDays.length > 14 ? 14 : 18, weight: 600, color: INK2, align: 'center' });
      const isToday = d.key === dateKey();
      txt(ctx, d.label || ('周' + d.dow), cx, chartTop + chartH + 28, {
        size: chartDays.length > 14 ? 13 : 19,
        weight: isToday ? 700 : 400,
        color: isToday ? BRAND : INK3,
        align: 'center',
      });
    });
    ctx.strokeStyle = '#e7efe7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LEFT, chartTop + chartH + 2);
    ctx.lineTo(LEFT + LEFT_W, chartTop + chartH + 2);
    ctx.stroke();
    leftY = chartTop + chartH + 54;
  }

  // 左栏：小结
  if (sections.summary && opts.summary) {
    const boxY = sections.chart ? (showPlants ? 828 : 790) : (showPlants ? 558 : 518);
    fillRR(ctx, LEFT, boxY, LEFT_W, 128, 20, '#f4faf2');
    txt(ctx, opts.summaryTitle || '这一周的一句话', LEFT + 26, boxY + 32, { size: 18, color: INK3 });
    drawWrap(ctx, opts.summary, LEFT + 26, boxY + 66, LEFT_W - 52, 32, 2, 22, INK2, 400);
  }

  // 右栏：任务 / 标签 / 每日一句（从概览卡片下方开始，避免压住统计格）
  let rightY = 450;

  if (sections.tasks) {
    txt(ctx, '主要投入', RIGHT_X, rightY, { size: 24, weight: 700, color: INK });
    txt(ctx, '按任务时长', RIGHT, rightY, { size: 18, color: INK3, align: 'right' });
    const top = (report.tasks || []).slice(0, 5);
    if (!top.length) {
      txt(ctx, '还没有把时间挂到任务上', RIGHT_X, rightY + 40, { size: 19, color: INK3 });
    } else {
      const maxTask = Math.max(...top.map(t => t.min));
      top.forEach((t, i) => {
        const base = rightY + 36 + i * 34;
        txt(ctx, String(i + 1), RIGHT_X, base, { size: 20, weight: 700, color: BRAND });
        txt(ctx, clipText(ctx, t.title, 246, 19, 600), RIGHT_X + 24, base, { size: 19, weight: 600, color: INK });
        const barX = RIGHT - 252;
        const barW = 104;
        fillRR(ctx, barX, base - 11, barW, 8, 4, '#eef3ee');
        fillRR(ctx, barX, base - 11, Math.max(8, Math.round((t.min / maxTask) * barW)), 8, 4, BRAND);
        txt(ctx, humanDurationShort(t.min) + ' · ' + t.pomodoros + ' 个', RIGHT, base, { size: 17, color: INK2, align: 'right' });
      });
    }
    rightY += 230;
  }

  if (sections.tags) {
    txt(ctx, '分类投入', RIGHT_X, rightY, { size: 24, weight: 700, color: INK });
    const totalTag = (report.tags || []).reduce((a, b) => a + b.min, 0);
    const tags = (report.tags || []).slice(0, 4);
    if (!tags.length) {
      txt(ctx, '还没有分类数据', RIGHT_X, rightY + 40, { size: 19, color: INK3 });
    } else {
      tags.forEach((t, i) => {
        const base = rightY + 36 + i * 34;
        const pct = totalTag ? Math.round((t.min / totalTag) * 100) : 0;
        txt(ctx, clipText(ctx, t.tag, 260, 19, 600), RIGHT_X, base, { size: 19, weight: 600, color: INK });
        txt(ctx, humanDurationShort(t.min) + ' · ' + pct + '%', RIGHT, base, { size: 17, color: INK2, align: 'right' });
        fillRR(ctx, RIGHT_X, base + 9, RIGHT_W, 6, 3, '#eef3ee');
        fillRR(ctx, RIGHT_X, base + 9, Math.max(8, Math.round((t.min / totalTag) * RIGHT_W)), 6, 3, i === 0 ? BRAND : '#8dc79c');
      });
    }
    rightY += 170;
  }

  if (sections.diary) {
    txt(ctx, '每日一句', RIGHT_X, rightY, { size: 24, weight: 700, color: INK });
    const rows = diary.filter(d => (d.note || d.mood)).slice(-3);
    if (!rows.length) {
      txt(ctx, '这一段时间还没有留下每日一句', RIGHT_X, rightY + 38, { size: 18, color: INK3 });
    } else {
      rows.forEach((row, i) => {
        const base = rightY + 34 + i * 30;
        txt(ctx, monthDay(row.key), RIGHT_X, base, { size: 17, color: INK3 });
        txt(ctx, clipText(ctx, (row.mood ? row.mood + ' ' : '') + (row.note || ''), RIGHT_W - 62, 18), RIGHT_X + 58, base, { size: 18, color: INK2 });
      });
    }
  } else if (opts.reviewOnly) {
    const spanDays = (report.keys || report.days || []).length;
    const boxY = Math.max(rightY, 850);
    fillRR(ctx, RIGHT_X, boxY, RIGHT_W, 112, 18, '#f5faf3');
    txt(ctx, '范围概览', RIGHT_X + 22, boxY + 30, { size: 18, weight: 700, color: INK2 });
    txt(ctx, '共 ' + spanDays + ' 天 · 有记录 ' + report.activeDays + ' 天', RIGHT_X + 22, boxY + 58, { size: 18, color: INK });
    txt(ctx, '日均 ' + (report.avgMin ? humanDurationShort(report.avgMin) : '—')
      + ' · 目标 ' + (report.goalDays ? report.goalMetDays + '/' + report.goalDays + ' 天' : '—'), RIGHT_X + 22, boxY + 86, { size: 17, color: INK2 });
  }

  // 底部
  const footY = 1008;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LEFT, footY - 34);
  ctx.lineTo(RIGHT, footY - 34);
  ctx.stroke();
  txt(ctx, 'TomaPlan · 专注 · 记录 · 生长', LEFT, footY, { size: 19, color: INK3 });
  txt(ctx, (opts.dateText || '') + ' 生成', RIGHT, footY, { size: 18, color: INK3, align: 'right' });

  return canvas;
}

/** 一句话小结（周报正文与分享图共用） */
function closingText(report, delta, isWeek) {
  let tail = weeklyClosing(report, delta);
  if (!isWeek) {
    tail = String(tail || '')
      .replace(/这一周/g, '这一阶段')
      .replace(/下一周/g, '接下来')
      .replace(/这周/g, '这段')
      .replace(/上周/g, '上期');
  }
  return tail;
}

function summaryOf(report, delta) {
  const isWeek = !report.rangeLabel;
  const lead = isWeek ? wordOf(report) : '这一阶段';
  const prevWord = isWeek ? '上周' : '上期';
  const span = Array.isArray(report.keys) ? report.keys.length : 7;
  if (!report.minutes) return lead + '还没有专注记录。' + closingText(report, delta, isWeek);
  const top = report.tasks[0];
  const bits = [lead + '专注 ' + humanDuration(report.minutes) + '，完成 ' + report.pomodoros + ' 个番茄'];
  if (top) bits.push('主要时间给了「' + top.title + '」');
  if (delta && delta.deltaPct != null) {
    bits.push(delta.deltaPct >= 0 ? '比' + prevWord + '多 ' + delta.deltaPct + '%' : '比' + prevWord + '少 ' + Math.abs(delta.deltaPct) + '%');
  }
  if (report.activeDays < Math.min(5, span)) bits.push('开工 ' + report.activeDays + ' 天，节奏还有空间');
  else bits.push('节奏挺稳，保持住');
  if (report.goalDays) bits.push('每日目标达成 ' + report.goalMetDays + '/' + report.goalDays + ' 天');
  const tail = closingText(report, delta, isWeek);
  return bits.join('，') + '。' + (tail ? ' ' + tail : '');
}

export default {
  id: 'weekly',
  title: '阶段回顾',
  icon: 'report',
  order: 3.5,
  canDisable: true,
  styles: ['./modules/weekly/view.css'],

  mount(root, ctx, opts = {}) {
    const embedded = !!(opts && opts.embedded);
    const reviewOnly = !!opts.reviewOnly;
    let offset = Number(ctx.ui.get('weeklyOffset', 0)) || 0;
    if (!Number.isInteger(offset) || offset < 0 || offset >= WEEK_RANGE_COUNT) offset = 0;
    let rangeMode = String(ctx.ui.get('weeklyRange', '') || '');
    if (!['two', 'month', 'custom'].includes(rangeMode)) rangeMode = '';
    let customStart = String(ctx.ui.get('weeklyCustomStart', '') || '');
    let customEnd = String(ctx.ui.get('weeklyCustomEnd', '') || '');
    // 分享图内容开关：只影响这次打开弹层时的预览，不改周报正文。
    let shareSections = Object.assign({}, SHARE_SECTIONS);
    if (reviewOnly) shareSections = Object.assign({}, shareSections, { diary: false });
    if (!validDateKey(customStart) || !validDateKey(customEnd) || dayDiff(customStart, customEnd) < 0 || dayDiff(customStart, customEnd) > MAX_RANGE_DAYS) {
      customStart = monthStartKey();
      customEnd = dateKey();
      if (rangeMode === 'custom') rangeMode = '';
    }

    function monthStartKey() {
      const d = new Date();
      return dateKey(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    function validDateKey(key) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key))) return false;
      return dateKey(keyToTime(key)) === key;
    }
    function twoWeekReport() {
      return rangeReport(ctx.data, weekStartKey(1), dateKey(), { kind: 'two', label: '这两周' });
    }
    function monthReport() {
      return rangeReport(ctx.data, monthStartKey(), dateKey(), { kind: 'month', label: '本月' });
    }
    function customReport() {
      return rangeReport(ctx.data, customStart, customEnd, { kind: 'custom', label: '自定义范围' });
    }
    function storedReport() {
      if (rangeMode === 'two') return twoWeekReport();
      if (rangeMode === 'month') return monthReport();
      if (rangeMode === 'custom') return customReport();
      return weekReport(ctx.data, offset);
    }

    const rangeSelect = reviewOnly ? null : el('select', { class: 'select wk-range', dataset: { ref: 'range' }, title: '选择要看的周' }, [
      ...Array.from({ length: WEEK_RANGE_COUNT }, (_, i) => {
        const rep = weekReport(ctx.data, i);
        return el('option', { value: String(i), text: (i === 0 ? '本周' : i === 1 ? '上周' : '前 ' + i + ' 周') + ' · ' + rangeText(rep) });
      }),
      el('option', { value: 'range:two', text: '这两周 · ' + rangeText(twoWeekReport()) }),
      el('option', { value: 'range:month', text: '本月 · ' + rangeText(monthReport()) }),
      el('option', { value: 'range:custom', text: '自定义范围' }),
    ]);
    const shareBtn = el('button', { class: 'btn btn-primary', dataset: { act: 'share' } }, [
      el('span', { html: icon('share') }), el('span', { text: '分享图' }),
    ]);
    const headActs = reviewOnly ? null : el('div', { class: 'head-acts' }, [
      rangeSelect,
      shareBtn,
    ]);
    const pageHead = reviewOnly
      ? el('div', { class: 'wk-review-head' }, [
        el('div', { class: 'wk-review-heading' }, [
          el('h3', { class: 'wk-review-title', text: '这一阶段' }),
          el('span', { class: 'wk-review-range', 'data-ref': 'reviewRange' }),
        ]),
        shareBtn,
      ])
      : embedded
        ? el('div', { class: 'wk-embed-bar' }, [
          el('span', { class: 'wk-embed-hint', text: '选一段时间，回看专注、植物和每日记录。' }),
          headActs,
        ])
        : el('header', { class: 'page-head page-head-row' }, [
          el('div', {}, [
            el('h1', { text: '阶段回顾' }),
            el('p', { text: '把一段时间里的专注、植物和每日一句收在一起。' }),
          ]),
          headActs,
        ]);

    root.append(el('div', { class: (embedded ? '' : 'page ') + 'weekly-page' + (embedded ? ' is-embedded' : '') + (reviewOnly ? ' is-review-only' : '') }, [
      pageHead,

      el('div', { class: 'wk-custom', 'data-ref': 'custom', hidden: reviewOnly }, [
        el('span', { class: 'wk-custom-label', text: '自定义范围' }),
        el('input', { class: 'wk-date', type: 'date', 'data-ref': 'customStart', title: '开始日期' }),
        el('span', { class: 'wk-custom-sep', text: '到' }),
        el('input', { class: 'wk-date', type: 'date', 'data-ref': 'customEnd', title: '结束日期' }),
        el('button', { class: 'btn btn-sm btn-primary', dataset: { act: 'applyCustom' }, text: '应用' }),
        el('span', { class: 'wk-custom-hint', text: '最多 366 天，图表会自动按段汇总' }),
      ]),

      el('div', { class: 'weekly-grid' }, [
        el('div', { class: 'weekly-main' }, [
          el('div', { class: 'card card-pad wk-hero', 'data-ref': 'hero' }),
          el('div', { class: 'card card-pad wk-chart' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('chart') }), el('span', { text: '每日专注' })]),
              el('span', { class: 'card-sub', 'data-ref': 'rangeLabel' }),
            ]),
            el('div', { class: 'wk-bars', 'data-ref': 'bars' }),
          ]),
          el('div', { class: 'card card-pad wk-tasks' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('target') }), el('span', { text: '主要投入' })]),
              el('span', { class: 'card-sub', 'data-ref': 'taskTotal' }),
            ]),
            el('div', { class: 'wk-task-list', 'data-ref': 'tasks' }),
            el('p', { class: 'wk-task-done', 'data-ref': 'taskDone' }),
          ]),
        ]),

        el('aside', { class: 'weekly-side' }, [
          el('div', { class: 'card card-pad wk-tags-card' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('seed') }), el('span', { text: '分类占比' })]),
            ]),
            el('div', { class: 'wk-tags', 'data-ref': 'tags' }),
          ]),
          el('div', { class: 'card card-pad wk-plants' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('seed') }), el('span', { text: '本期种植' })]),
              el('span', { class: 'card-sub', 'data-ref': 'plantTotal' }),
            ]),
            el('div', { class: 'wk-plant-grid', 'data-ref': 'plants' }),
            el('p', { class: 'wk-plant-more', 'data-ref': 'plantMore', hidden: true }),
          ]),
          el('div', { class: 'card card-pad wk-diary' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('edit') }), el('span', { text: '每日一句' })]),
              el('span', { class: 'card-sub', 'data-ref': 'diaryTotal' }),
            ]),
            el('div', { class: 'wk-diary-list', 'data-ref': 'diary' }),
          ]),
          el('div', { class: 'card card-pad wk-note' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('info') }), el('span', { text: '一句话小结' })]),
            ]),
            el('p', { class: 'wk-summary', 'data-ref': 'summary' }),
            el('div', { class: 'wk-note-acts' }, [
              el('button', { class: 'btn btn-sm', dataset: { act: 'copy' } }, [el('span', { text: '复制这段文字' })]),
              el('button', { class: 'btn btn-sm', dataset: { act: 'share2' } }, [el('span', { text: '存成图片' })]),
            ]),
          ]),
          el('div', { class: 'card card-pad wk-last' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('clock') }), el('span', { text: '记录明细' })]),
              el('span', { class: 'card-sub', 'data-ref': 'lastTotal' }),
            ]),
            el('div', { class: 'wk-last-list', 'data-ref': 'last' }),
          ]),
        ]),
      ]),
    ]));

    const refs = {
      hero: root.querySelector('[data-ref="hero"]'),
      bars: root.querySelector('[data-ref="bars"]'),
      tasks: root.querySelector('[data-ref="tasks"]'),
      tags: root.querySelector('[data-ref="tags"]'),
      plants: root.querySelector('[data-ref="plants"]'),
      plantTotal: root.querySelector('[data-ref="plantTotal"]'),
      plantMore: root.querySelector('[data-ref="plantMore"]'),
      summary: root.querySelector('[data-ref="summary"]'),
      rangeLabel: root.querySelector('[data-ref="rangeLabel"]'),
      taskTotal: root.querySelector('[data-ref="taskTotal"]'),
      taskDone: root.querySelector('[data-ref="taskDone"]'),
      last: root.querySelector('[data-ref="last"]'),
      lastTotal: root.querySelector('[data-ref="lastTotal"]'),
      diary: root.querySelector('[data-ref="diary"]'),
      diaryTotal: root.querySelector('[data-ref="diaryTotal"]'),
      range: root.querySelector('[data-ref="range"]'),
      reviewRange: root.querySelector('[data-ref="reviewRange"]'),
      custom: root.querySelector('[data-ref="custom"]'),
      customStart: root.querySelector('[data-ref="customStart"]'),
      customEnd: root.querySelector('[data-ref="customEnd"]'),
    };

    if (refs.range) refs.range.addEventListener('change', () => {
      const value = refs.range.value;
      if (value.startsWith('range:')) {
        rangeMode = value.slice(6);
        offset = 0;
        if (rangeMode === 'custom' && (!validDateKey(customStart) || !validDateKey(customEnd))) {
          customStart = monthStartKey();
          customEnd = dateKey();
        }
        ctx.ui.set({ weeklyRange: rangeMode, weeklyOffset: 0, weeklyCustomStart: customStart, weeklyCustomEnd: customEnd });
      } else {
        offset = Number(value) || 0;
        rangeMode = '';
        ctx.ui.set({ weeklyOffset: offset, weeklyRange: '' });
      }
      render();
    });

    root.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'share' || act === 'share2') openShare();
      else if (act === 'copy') copyText();
      else if (act === 'applyCustom') applyCustom();
    });

    function applyCustom() {
      const start = refs.customStart.value;
      const end = refs.customEnd.value;
      if (!validDateKey(start) || !validDateKey(end)) {
        toast('请选择开始和结束日期');
        return;
      }
      if (dayDiff(start, end) < 0) {
        toast('结束日期不能早于开始日期');
        return;
      }
      if (dayDiff(start, end) > MAX_RANGE_DAYS) {
        toast('自定义范围最多 366 天');
        return;
      }
      customStart = start;
      customEnd = end;
      rangeMode = 'custom';
      offset = 0;
      ctx.ui.set({ weeklyRange: 'custom', weeklyOffset: 0, weeklyCustomStart: start, weeklyCustomEnd: end });
      render();
    }

    function current() {
      if (reviewOnly && typeof opts.getReport === 'function') {
        const rep = opts.getReport();
        if (rep) return rep;
      }
      const rep = storedReport();
      if (rep) return rep;
      return weekReport(ctx.data, offset);
    }

    function render() {
      const report = current();
      if (!report) return;
      const delta = reviewOnly
        ? (typeof opts.getDelta === 'function' ? opts.getDelta() : null)
        : (!rangeMode && offset === 0 ? weekDelta(ctx.data) : null);

      if (refs.range) refs.range.value = rangeMode ? 'range:' + rangeMode : String(offset);
      refs.custom.hidden = reviewOnly || rangeMode !== 'custom';
      refs.customStart.value = customStart;
      refs.customEnd.value = customEnd;
      refs.customStart.max = dateKey();
      refs.customEnd.max = dateKey();
      refs.rangeLabel.textContent = rangeText(report);
      if (refs.reviewRange) refs.reviewRange.textContent = report.rangeLabel || rangeText(report);

      if (reviewOnly) {
        renderPlants(report);
        renderLast(report);
        renderDiary(report);
        refs.summary.textContent = summaryOf(report, delta);
        return;
      }

      renderHero(report, delta);
      renderBars(report);
      renderTasks(report);
      renderTags(report);
      renderPlants(report);
      renderLast(report);
      renderDiary(report);
      refs.summary.textContent = summaryOf(report, delta);
    }

    /** 本周在日历页写过的每日一句，按日期顺序列出来；没有就提示去哪写 */
    function weekDiary(report) {
      const diary = ctx.data.diary || {};
      const rows = [];
      for (const [key, entry] of Object.entries(diary)) {
        if (key < report.startKey || key > report.endKey) continue;
        const note = String((entry && entry.note) || '').trim();
        if (!note && !(entry && entry.mood)) continue;
        rows.push({ key, mood: entry.mood || '', note });
      }
      rows.sort((a, b) => a.key.localeCompare(b.key));
      return rows;
    }

    function renderDiary(report) {
      clear(refs.diary);
      const rows = weekDiary(report);
      refs.diaryTotal.textContent = rows.length ? rows.length + ' 天' : '';
      if (!rows.length) {
        refs.diary.append(el('p', { class: 'wk-side-hint', text: (reviewOnly ? '这一阶段' : wordOf(report)) + '还没写每日一句，去日历页点日期就能补' }));
        return;
      }
      for (const row of rows) {
        refs.diary.append(el('div', { class: 'wk-diary-row' }, [
          el('span', { class: 'wk-diary-day', text: md(row.key).replace(' 月 ', '/').replace(' 日', '') + ' ' }),
          el('span', { class: 'wk-diary-mood', text: row.mood || '·' }),
          el('span', { class: 'wk-diary-note', text: row.note || '（只有表情）' }),
        ]));
      }
    }

    /** 这周的记录条目：把右栏剩下的空白填上，也方便"这段是什么时候做的" */
    function renderLast(report) {
      clear(refs.last);
      const source = reviewOnly && typeof opts.getData === 'function' ? opts.getData() : ctx.data;
      const list = [];
      for (const s of source.sessions) {
        if (s.kind !== 'focus') continue;
        const k = dateKey(s.start);
        if (k >= report.startKey && k <= report.endKey) list.push(s);
      }
      list.sort((a, b) => b.start - a.start);
      refs.lastTotal.textContent = list.length ? '共 ' + list.length + ' 段' : '';

      if (!list.length) {
        refs.last.append(el('p', { class: 'wk-side-hint', text: (reviewOnly ? '这一阶段' : wordOf(report)) + '还没有记录，开始第一个番茄吧' }));
        return;
      }
      const taskById = new Map((Array.isArray(source.tasks) ? source.tasks : []).map(t => [t.id, t]));
      const DOW = ['日', '一', '二', '三', '四', '五', '六'];
      const rows = reviewOnly ? list : list.slice(0, 8);
      for (const s of rows) {
        const d = new Date(s.start);
        const task = s.taskId ? taskById.get(s.taskId) : null;
        const title = (task && task.title) || s.taskTitle || '未指定任务';
        // 正计时按完整一段显示，不套「中途」的橙色底
        refs.last.append(el('div', {
          class: 'wk-last-row' + (s.completed || s.mode === 'countup' ? '' : ' is-partial'),
          title: title,
        }, [
          el('span', { class: 'wk-last-day', text: '周' + DOW[d.getDay()] }),
          el('span', { class: 'wk-last-time num', text: fmtTime(s.start) }),
          el('span', { class: 'wk-last-name', text: title }),
          el('span', { class: 'wk-last-min num', text: s.min + '′' }),
        ]));
      }
      if (!reviewOnly && list.length > 8) refs.last.append(el('p', { class: 'wk-last-more', text: '还有 ' + (list.length - 8) + ' 段' }));
      if (!reviewOnly && list.length <= 4) {
        refs.last.append(el('p', { class: 'wk-fill-hint', text: '之后每完成一段专注，这里会自动多一行。' }));
      }
    }

    function renderHero(report, delta) {
      clear(refs.hero);
      const hours = report.minutes / 60;
      const hourText = report.minutes ? (hours < 0.1 ? '<0.1' : hours >= 10 ? String(Math.round(hours)) : (Math.round(hours * 10) / 10).toFixed(1)) : '0';

      const compare = el('span', { class: 'wk-delta' });
      if (delta && delta.deltaPct != null) {
        compare.classList.add(delta.deltaPct >= 0 ? 'is-up' : 'is-down');
        compare.textContent = (delta.deltaPct >= 0 ? '比上周 +' : '比上周 ') + delta.deltaPct + '%';
      } else if (delta && delta.prevMinutes === 0) {
        compare.classList.add('is-muted');
        compare.textContent = '上周没有记录';
      }

      refs.hero.append(
        el('div', { class: 'wk-hero-top' }, [
          el('div', { class: 'wk-big' }, [
            el('strong', { class: 'num', text: hourText }),
            el('span', { class: 'wk-unit', text: '小时' }),
            el('span', { class: 'wk-big-label', text: wordOf(report) + '专注' }),
          ]),
          el('div', { class: 'wk-hero-side' }, [
            compare,
            el('div', { class: 'wk-pomo' }, [
              el('strong', { class: 'num', text: String(report.pomodoros) }),
              el('span', { text: ' 个番茄' }),
            ]),
            el('div', {
              class: 'wk-sub',
              text: (report.countup ? '正计时 ' + report.countup + ' 段 · ' : '')
                + (report.aborted ? '中途停下 ' + report.aborted + ' 段（已计入时长）' : '没有中途停下'),
            }),
          ]),
        ]),
        el('div', { class: 'wk-metrics' }, [
          metric('专注天数', report.activeDays + ' 天', report.activeDays >= 5 ? 'good' : ''),
          metric('日均', report.avgMin ? humanDurationShort(report.avgMin) : '—', ''),
          metric('最多一天', report.bestDay.min ? humanDurationShort(report.bestDay.min) : '—', ''),
          metric('累计番茄', String(report.pomodoros), ''),
          metric('目标达成', report.goalMetDays + '/' + report.goalDays + ' 天', report.goalRate >= 80 ? 'good' : '',
            '每天完成至少 ' + report.dailyGoal + ' 个番茄算达标；这一周已统计 ' + report.goalDays + ' 天'),
          metric('连续达标', report.goalStreak + ' 天', report.goalStreak >= 3 ? 'good' : '',
            '这一周内连续达成每日目标的最长天数'),
        ]),
      );
    }

    function metric(label, value, tone, title = '') {
      return el('div', { class: 'wk-metric' + (tone ? ' is-' + tone : ''), title }, [
        el('span', { class: 'wk-metric-label', text: label }),
        el('strong', { class: 'wk-metric-val num', text: value }),
      ]);
    }

    function renderBars(report) {
      clear(refs.bars);
      const chartDays = report.chartDays || report.days;
      const max = Math.max(60, ...chartDays.map(d => d.min));
      chartDays.forEach((d, i) => {
        const h = d.min ? Math.max(6, Math.round((d.min / max) * 100)) : 2;
        const isToday = d.key === dateKey();
        refs.bars.append(el('div', { class: 'wk-bar-col' + (isToday ? ' is-today' : ''), title: d.tip || (d.key + '：' + humanDuration(d.min)) }, [
          el('span', { class: 'wk-bar-val', text: d.min ? humanDurationShort(d.min) : '' }),
          el('div', { class: 'wk-bar-track' }, [
            el('div', { class: 'wk-bar-fill' + (d.min ? '' : ' is-empty'), style: 'height:' + h + '%' }),
          ]),
          el('span', { class: 'wk-bar-day', text: d.label || ('周' + d.dow) }),
        ]));
      });
      if (!report.minutes) {
        refs.bars.append(el('span', { class: 'wk-bars-hint', text: wordOf(report) + '还没有记录，完成一个番茄就会出现在这里' }));
      }
      refs.taskTotal.textContent = report.tasks.length ? '共 ' + report.tasks.length + ' 个任务' : '';
    }

    function renderTasks(report) {
      clear(refs.tasks);
      const doneThisWeek = (Array.isArray(ctx.data.tasks) ? ctx.data.tasks : []).filter(t => t.done && t.doneAt && dateKey(t.doneAt) >= report.startKey && dateKey(t.doneAt) <= report.endKey);
      refs.taskDone.textContent = doneThisWeek.length
        ? '这一周还完成了 ' + doneThisWeek.length + ' 个任务：' + doneThisWeek.slice(0, 4).map(t => t.title).join('、') + (doneThisWeek.length > 4 ? ' 等' : '')
        : '';
      if (!report.tasks.length) {
        refs.tasks.append(el('div', { class: 'empty' }, [
          el('span', { html: icon('target') }),
          el('strong', { text: wordOf(report) + '还没有把时间挂到任务上' }),
          el('span', { text: '专注时选一个任务，阶段回顾就能说清时间花在哪' }),
        ]));
        return;
      }
      const max = Math.max(...report.tasks.map(t => t.min));
      for (const t of report.tasks.slice(0, 6)) {
        refs.tasks.append(el('div', { class: 'wk-task-row' }, [
          el('span', { class: 'wk-task-name', text: t.title, title: t.title }),
          el('div', { class: 'wk-task-track' }, [
            el('div', { class: 'wk-task-fill', style: 'width:' + Math.max(5, Math.round((t.min / max) * 100)) + '%' }),
          ]),
          el('span', { class: 'wk-task-val num', text: humanDurationShort(t.min) + ' · ' + t.pomodoros + ' 个' }),
        ]));
      }
      if (report.tasks.length <= 3) {
        refs.tasks.append(el('p', {
          class: 'wk-fill-hint',
          text: report.tasks.length === 1
            ? wordOf(report) + '主要时间只挂在一个任务上。换着挂不同任务，阶段回顾就能看出时间分配。'
            : '专注的时候选一个任务，这一栏会慢慢长出更多条目。',
        }));
      }
    }

    function renderTags(report) {
      clear(refs.tags);
      if (!report.tags.length) {
        refs.tags.append(el('p', { class: 'wk-side-hint', text: '还没有分类数据' }));
        return;
      }
      const max = Math.max(...report.tags.map(t => t.min));
      const total = report.tags.reduce((a, b) => a + b.min, 0);
      for (const g of report.tags) {
        refs.tags.append(el('div', { class: 'wk-tag-row' }, [
          el('div', { class: 'wk-tag-head' }, [
            el('span', { class: 'tag', text: g.tag }),
            el('span', { class: 'wk-tag-val num', text: humanDurationShort(g.min) + ' · ' + Math.round((g.min / total) * 100) + '%' }),
          ]),
          el('div', { class: 'wk-tag-track' }, [
            el('div', { class: 'wk-tag-fill', style: 'width:' + Math.max(6, Math.round((g.min / max) * 100)) + '%' }),
          ]),
        ]));
      }
    }

    function renderPlants(report) {
      clear(refs.plants);
      const plants = report.plants || [];
      refs.plantMore.hidden = true;
      refs.plantMore.textContent = '';
      if (!plants.length) {
        refs.plantTotal.textContent = '';
        refs.plants.append(el('p', {
          class: 'wk-side-hint',
          text: (reviewOnly ? '这一阶段' : wordOf(report)) + '还没收获植物，专注养大一株就会出现在这里',
        }));
        return;
      }
      refs.plantTotal.textContent = report.plantExact
        ? '共 ' + report.plantCount + ' 株 · ' + report.plantKinds + ' 种'
        : '收获过 ' + report.plantKinds + ' 种';
      const rows = reviewOnly ? plants : plants.slice(0, 6);
      for (const p of rows) {
        const sub = p.legacy ? '收获过' : (p.isNew ? '本期新发现 · ×' + p.count : '×' + p.count);
        refs.plants.append(el('div', {
          class: 'wk-plant-item' + (p.isNew ? ' is-new' : ''),
          title: p.name + ' · ' + (p.legacy ? '升级前的收获记录' : '本期收获 ' + p.count + ' 株'),
        }, [
          el('span', { class: 'wk-plant-art' }, [
            el('img', { src: p.art, alt: p.name, loading: 'lazy', decoding: 'async' }),
          ]),
          el('span', { class: 'wk-plant-meta' }, [
            el('span', { class: 'wk-plant-name', text: p.name }),
            el('span', { class: 'wk-plant-sub', text: sub }),
          ]),
        ]));
      }
      if (!reviewOnly && plants.length > 6) {
        refs.plantMore.hidden = false;
        refs.plantMore.textContent = '还有 ' + (plants.length - 6) + ' 种没列出';
      } else {
        refs.plantMore.hidden = true;
      }
    }

    // ---------- 分享模式 ----------
    function openShare() {
      if (closeSharePreview) closeSharePreview();
      const report = current();
      const delta = reviewOnly
        ? (typeof opts.getDelta === 'function' ? opts.getDelta() : null)
        : (!rangeMode && offset === 0 ? weekDelta(ctx.data) : null);
      const dateText = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' });
      const preview = el('canvas', { class: 'share-canvas' });
      preview.width = CARD_W;
      preview.height = CARD_H;
      let canvas = null;
      let paintSeq = 0;
      let paintPromise = Promise.resolve();

      const paint = () => {
        const seq = ++paintSeq;
        paintPromise = (async () => {
          const plantImages = await preloadSharePlants(report.plants || []);
          if (seq !== paintSeq) return;
          canvas = drawShareCard(report, {
            badge: report.rangeLabel || '阶段回顾',
            subtitle: reviewOnly ? '专注统计 · 一段时间' : (report.rangeLabel ? '一段时间 · 专注回顾' : '一周一段 · 专注回顾'),
            title: reviewOnly ? '专注统计' : '专注阶段回顾',
            summary: summaryOf(report, delta),
            summaryTitle: reviewOnly ? '这一阶段的一句话' : '这一周的一句话',
            compareText: delta && delta.deltaPct != null ? '比' + (reviewOnly ? '上期' : '上周') + ' ' + (delta.deltaPct >= 0 ? '+' : '') + delta.deltaPct + '%' : '',
            dateText,
            diary: weekDiary(report),
            sections: shareSections,
            reviewOnly,
            plantImages,
          });
          preview.getContext('2d').drawImage(canvas, 0, 0);
        })();
        return paintPromise;
      };
      paint();

      const optionDefs = [
        ['overview', '概览指标'],
        ['chart', '每日柱状'],
        ['tasks', '任务投入'],
        ['tags', '分类投入'],
        ['summary', '文字小结'],
        ['diary', '每日一句'],
      ].filter(([key]) => !(reviewOnly && key === 'diary'));
      const optionNodes = optionDefs.map(([key, label]) => el('label', { class: 'share-opt' }, [
        el('input', { type: 'checkbox', dataset: { share: key }, checked: !!shareSections[key] }),
        el('span', { text: label }),
      ]));

      const mask = el('div', { class: 'share-mask' }, [
        el('div', { class: 'share-panel' }, [
          el('div', { class: 'share-panel-head' }, [
            el('strong', { text: '分享模式' }),
            el('span', { text: '1920 × 1080 横版 · 直接发微信 / 飞书' }),
          ]),
          el('div', { class: 'share-options' }, [
            el('span', { class: 'share-options-label', text: '画面内容' }),
            ...optionNodes,
            el('span', { class: 'share-options-hint', text: '取消勾选就不画进图里' }),
          ]),
          el('div', { class: 'share-preview' }, [preview]),
          el('div', { class: 'share-actions' }, [
            el('button', { class: 'btn btn-ghost', dataset: { a: 'close' }, text: '关闭' }),
            el('button', { class: 'btn', dataset: { a: 'copy' }, text: '复制文字' }),
            el('button', { class: 'btn btn-primary', dataset: { a: 'save' } }, [
              el('span', { html: icon('download') }), el('span', { text: '保存图片' }),
            ]),
          ]),
        ]),
      ]);

      let offKey = null;
      const close = () => {
        mask.remove();
        if (offKey) offKey();
        if (closeSharePreview === close) closeSharePreview = null;
      };
      const onKey = (e) => { if (e.key === 'Escape') close(); };
      offKey = ctx.listen(document, 'keydown', onKey);
      closeSharePreview = close;

      mask.addEventListener('change', (e) => {
        const input = e.target instanceof Element ? e.target.closest('input[data-share]') : null;
        if (!input) return;
        shareSections[input.dataset.share] = !!input.checked;
        paint();
      });

      mask.addEventListener('click', async (e) => {
        if (e.target === mask) { close(); return; }
        const btn = e.target instanceof Element ? e.target.closest('[data-a]') : null;
        if (!btn) return;
        const a = btn.dataset.a;
        if (a === 'close') { close(); return; }
        if (a === 'copy') { await copyText(); return; }
        if (a === 'save') {
          btn.disabled = true;
          try {
            await paintPromise;
            if (!canvas) throw new Error('分享图还没画好');
            const dataUrl = canvas.toDataURL('image/png');
            if (!window.ff || typeof window.ff.savePng !== 'function') {
              toast('当前环境不支持保存图片');
              return;
            }
            const r = await window.ff.savePng({
              dataUrl,
              name: 'TomaPlan' + (reviewOnly ? '专注统计-' : '阶段回顾-') + report.startKey + '至' + report.endKey + '.png',
            });
            if (r && r.ok) {
              toast('已保存：' + r.filePath);
              close();
              if (r.filePath) setTimeout(() => { try { window.ff.revealFile(r.filePath); } catch (err) { /* 忽略 */ } }, 120);
            } else if (r && r.canceled) {
              toast('已取消保存');
            } else {
              toast('保存失败：' + ((r && r.error) || '未知原因'));
            }
          } catch (err) {
            toast('保存失败：' + (err && err.message ? err.message : err));
          } finally {
            btn.disabled = false;
          }
        }
      });

      document.getElementById('shell').append(mask);
    }

    async function copyText() {
      const report = current();
      const text = reportText(report, weekDiary(report));
      try {
        await navigator.clipboard.writeText(text);
        toast('回顾文字已复制，可直接粘贴分享');
      } catch (e) {
        const ta = el('textarea', { class: 'copy-fallback' });
        ta.value = text;
        document.body.append(ta);
        ta.select();
        try { document.execCommand('copy'); toast('回顾文字已复制'); } catch (e2) { toast('复制失败，请手动选择'); }
        ta.remove();
      }
    }

    // 给自动化测试用的只读句柄
    if (!reviewOnly) ctx.on('data', render);
    render();
    if (window.__ff) {
      window.__ff.weeklyDebug = { report: current, text: reportText, draw: drawShareCard };
    }
    return { refresh: render, current, openShare };
  },

  unmount() {
    if (closeSharePreview) {
      closeSharePreview();
      closeSharePreview = null;
    }
  },
};
