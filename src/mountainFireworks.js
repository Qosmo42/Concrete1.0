import * as THREE from 'three';
import { createSenrin, isSenrin, planEmerald, planEmeraldRight, planSenrin } from './senrin.js';

/**
 * 远方覆雪群山 + 4K 高清自动烟花燃放引擎：
 * - 远景环绕群山山脊（无点击交互，纯净冬夜雪山）
 * - 支持在控制台自由切换烟花种类与燃放频率，自动升空并绽放
 * - 包含三大系列共 18 款高清烟花：
 *   1) 萌系高清造型：Hello Kitty、库洛米、玉桂狗、美乐蒂
 *   2) 中国浏阳名品：蓝色凤凰、天空之门蓝色流星雨、生命之树、七彩祥云、翠闪千轮满天菊
 *   3) 日韩美及世界满屏巨幕：日本四尺玉、日本千轮金冠垂金雨、日本鸿巢鳳凰乱舞、日本长冈黄金凤凰瀑布、
 *      韩国首尔汉江世界烟花金瀑、美国纽约梅西独立日狂潮、悉尼彩虹巨幕、迪拜满天星、巴黎巨幕爱心
 */

export const FIREWORK_CATALOG = [
  // 一、萌系高清造型烟花
  {
    id: 'kitty',
    category: 'cute',
    icon: '🎀',
    shortName: 'Kitty猫',
    name: 'Hello Kitty · 粉金蝴蝶结萌猫',
    style: 'shape_kitty',
    colors: [0xffffff, 0xff2e68, 0xff9ec8, 0xffe46b],
  },
  {
    id: 'kuromi',
    category: 'cute',
    icon: '😈',
    shortName: '库洛米',
    name: '库洛米 · 魅紫恶魔帽星光',
    style: 'shape_kuromi',
    colors: [0xb44cff, 0xff3d9a, 0xffffff, 0xe0a6ff],
  },
  {
    id: 'cinnamoroll',
    category: 'cute',
    icon: '☁️',
    shortName: '玉桂狗',
    name: '玉桂狗 · 蓝白长耳云朵',
    style: 'shape_cinnamoroll',
    colors: [0xffffff, 0x62d2ff, 0xff99cc, 0xd8f4ff],
  },
  {
    id: 'melody',
    category: 'cute',
    icon: '🐰',
    shortName: '美乐蒂',
    name: '美乐蒂 · 草莓兔耳头巾',
    style: 'shape_melody',
    colors: [0xff68a8, 0xffffff, 0xffe26a, 0xffb6d6],
  },

  // 二、中国浏阳著名烟花
  {
    id: 'liuyang_blue_phoenix',
    category: 'china',
    icon: '🦚',
    shortName: '蓝色凤凰',
    name: '中国浏阳 · 蓝色凤凰破空展翅',
    style: 'liuyang_blue_phoenix',
    colors: [0x2ec8ff, 0x72f2ff, 0x5c6cff, 0xdcf8ff],
  },
  {
    id: 'liuyang_blue_meteor',
    category: 'china',
    icon: '🌠',
    shortName: '蓝色流星雨',
    name: '中国浏阳 · 天空之门蓝色流星雨',
    style: 'liuyang_blue_meteor',
    colors: [0x38c8ff, 0x9cf0ff, 0xffffff, 0x5a78ff],
  },
  {
    id: 'liuyang_life_tree',
    category: 'china',
    icon: '🌳',
    shortName: '生命之树',
    name: '中国浏阳 · 生命之树鎏金华冠',
    style: 'liuyang_life_tree',
    colors: [0xffcf54, 0x4ef09c, 0x66e6ff, 0xfff5c4],
  },
  {
    id: 'china_drone_life_tree',
    category: 'china',
    icon: '🛸',
    shortName: '无人机生命之树',
    name: '中国浏阳 · 无人机生命之树编队灯光秀',
    style: 'china_drone_life_tree',
    colors: [0xffffff, 0x9cf0ff, 0xffd166, 0x4ef09c],
  },
  {
    id: 'liuyang_sky',
    category: 'china',
    icon: '🌈',
    shortName: '七彩祥云',
    name: '中国浏阳 · 七彩祥云满屏盛放',
    style: 'mega_liuyang',
    colors: [0xff4b8b, 0xffb845, 0x56f0a5, 0x4bc8ff, 0xc36eff],
  },
  {
    id: 'china_emerald_cluster',
    category: 'china',
    icon: '💚',
    shortName: '翠闪千轮',
    name: '中式巨幕 · 翠闪核爆千轮满天菊',
    style: 'mega_emerald_cluster',
    colors: [0x3eff96, 0xfff3e0, 0xffb86c, 0xffc8d6, 0x9c4a1a],
  },

  // 三、日韩美及世界满屏 / 超大范围著名烟花
  {
    id: 'japan_torii_gate',
    category: 'world',
    icon: '⛩️',
    shortName: '鸟居花火',
    name: '日本大井町 · 神社例大祭鸟居型造型花火',
    style: 'japan_torii_gate',
    colors: [0xe03b2f, 0xffc857, 0xffffff, 0xff8a5c],
  },
  {
    id: 'australia_balloon',
    category: 'world',
    icon: '🎈',
    shortName: '气球型花火',
    name: '澳洲 · 巨型气球型焰火带尾迹升空',
    style: 'australia_balloon',
    colors: [0xff4d6d, 0xffe066, 0xffffff, 0x6ee7ff],
  },
  {
    id: 'japan_sumida_giant',
    category: 'world',
    icon: '🌸',
    shortName: '隅田川巨菊',
    name: '日本东京 · 隅田川花火大会满河巨菊',
    style: 'japan_sumida_giant',
    colors: [0xfff3c4, 0xffd166, 0xff6b9d, 0xffffff],
  },
  {
    id: 'japan_suwa_lake_stars',
    category: 'world',
    icon: '💧',
    shortName: '诹访湖星雷',
    name: '日本长野 · 诹访湖祭湖上花火水上星雷',
    style: 'japan_suwa_lake_stars',
    colors: [0xffffff, 0x9cf0ff, 0xffe066, 0xbfe9ff],
  },
  {
    id: 'japan_adachi_gold',
    category: 'world',
    icon: '🏙️',
    shortName: '足立金雨',
    name: '日本东京 · 足立花火大会黄金连发',
    style: 'japan_adachi_gold',
    colors: [0xffd166, 0xfff3c4, 0xffa94d, 0xffffff],
  },
  {
    id: 'japan_atami_niagara',
    category: 'world',
    icon: '🌊',
    shortName: '空中尼加拉',
    name: '日本静冈 · 热海海上花火大会空中尼加拉瀑布',
    style: 'japan_atami_niagara',
    colors: [0xfff6d8, 0xffd166, 0xffa94d, 0xffffff],
  },
  {
    id: 'japan_kamakura_ice',
    category: 'world',
    icon: '🧊',
    shortName: '雪原倒影',
    name: '日本神奈川 · 镰仓花火大会水面爆破雪原倒影',
    style: 'japan_kamakura_ice',
    colors: [0xbfe9ff, 0xffffff, 0x8ecae6, 0xffe066],
  },
  {
    id: 'japan_kanmon_dual',
    category: 'world',
    icon: '⚓',
    shortName: '关门双影',
    name: '日本山口 · 关门海峡花火大会两岸双重光影',
    style: 'japan_kanmon_dual',
    colors: [0xffffff, 0xffd166, 0x6ee7ff, 0xff8fa3],
  },
  {
    id: 'japan_ogiri_enshatsu',
    category: 'world',
    icon: '🎆',
    shortName: '大曲长排连发',
    name: '日本秋田 · 大曲全国花火竞技大会长排连发',
    style: 'japan_ogiri_enshatsu',
    colors: [0xffd166, 0xffffff, 0xff6b6b, 0x8ecae6],
  },
  {
    id: 'japan_tsuchiura_lightfall',
    category: 'world',
    icon: '🌊',
    shortName: '土浦光之瀑布',
    name: '日本茨城 · 土浦全国花火竞技大会光之瀑布',
    style: 'japan_tsuchiura_lightfall',
    colors: [0xffe066, 0xfff8e6, 0xffa94d, 0xffffff],
  },
  {
    id: 'china_national_matrix',
    category: 'china',
    icon: '🎊',
    shortName: '礼花弹矩阵',
    name: '中国 · 阅兵式礼花弹矩阵齐射',
    style: 'china_national_matrix',
    colors: [0xff4d4d, 0xffd166, 0xffffff, 0x4cc9f0],
  },
  {
    id: 'hk_victoria_harbour',
    category: 'world',
    icon: '🌃',
    shortName: '维港双岸',
    name: '中国香港 · 维港两岸跨年烟花',
    style: 'hk_victoria_harbour',
    colors: [0xffffff, 0xffd166, 0xff6b9d, 0x6ee7ff],
  },
  {
    id: 'japan_yonshakudama',
    category: 'world',
    icon: '🌕',
    shortName: '日本四尺玉',
    name: '日本片贝/鸿巢 · 世界之最四尺玉（800米巨花）',
    style: 'mega_yonshakudama',
    colors: [0xffe066, 0xff4c78, 0x46e0ff, 0xb870ff, 0xffffff],
  },
  {
    id: 'world_platinum_kamuro',
    category: 'world',
    icon: '🌟',
    shortName: '千轮金冠',
    name: '日本千轮锦冠 · 漫天白金垂金雨',
    style: 'mega_platinum_kamuro',
    colors: [0xffffff, 0xb8ffd8, 0xfff1c2, 0xffc857, 0x9e5218],
  },
  {
    id: 'japan_phoenix_dance',
    category: 'world',
    icon: '🔥',
    shortName: '日本鳳凰乱舞',
    name: '日本鸿巢 · 鳳凰乱舞终极星雷齐射',
    style: 'mega_phoenix_dance',
    colors: [0xffc04a, 0xff6a2b, 0xfff0c0, 0xff3b2a, 0xffb347],
  },
  {
    id: 'nagaoka_phoenix',
    category: 'world',
    icon: '✨',
    shortName: '长冈满屏凤凰',
    name: '日本长冈 · 黄金凤凰满屏瀑布',
    style: 'mega_phoenix',
    colors: [0xffd86b, 0xff9d2e, 0xfff5cc, 0xffb347],
  },
  {
    id: 'korea_seoul_han',
    category: 'world',
    icon: '🇰🇷',
    shortName: '首尔汉江金瀑',
    name: '韩国首尔 · 汉江世界烟花节黄金银河瀑',
    style: 'mega_seoul',
    colors: [0xffd254, 0xff70b8, 0x8c78ff, 0xfff6d2],
  },
  {
    id: 'usa_macys_july4',
    category: 'world',
    icon: '🇺🇸',
    shortName: '美国梅西独立日',
    name: '美国纽约 · 梅西独立日红白蓝满屏齐射',
    style: 'mega_macys',
    colors: [0xff2e4c, 0xffffff, 0x2c82ff, 0xffd86b],
  },
  {
    id: 'sydney_mega',
    category: 'world',
    icon: '🇦🇺',
    shortName: '悉尼满屏彩虹',
    name: '悉尼海港跨年 · 满屏彩虹巨幕',
    style: 'mega_sydney',
    colors: [0xff3b68, 0x38e8ff, 0xffe048, 0xb86bff, 0x3eff96],
  },
  {
    id: 'dubai_mega',
    category: 'world',
    icon: '👑',
    shortName: '迪拜满天星',
    name: '迪拜哈利法塔 · 皇家金棕榈满天星',
    style: 'mega_dubai',
    colors: [0xffcf45, 0xfff6c4, 0xff8c2b, 0x7ce6ff],
  },
  {
    id: 'paris_heart',
    category: 'world',
    icon: '💖',
    shortName: '巴黎巨幕爱心',
    name: '巴黎埃菲尔 · 巨幕玫瑰爱心星雨',
    style: 'mega_heart',
    colors: [0xff4a8d, 0xff9ec8, 0xfff6ec, 0xffd27a],
  },
];

export const FIREWORK_FREQUENCIES = [
  { id: 'off',    label: '关闭',     min: 999999, max: 999999 },
  { id: 'slow',   label: '悠闲',     min: 7.5,    max: 10.0 },
  { id: 'medium', label: '浪漫',     min: 4.0,    max: 5.8 },
  { id: 'fast',   label: '热闹',     min: 2.2,    max: 3.3 },
  { id: 'party',  label: '跨年狂欢', min: 1.25,   max: 1.9 },
];

/** 离屏高清 Canvas 矢量采样器（支持自定义分辨率 S 以绘制超高精细造型礼花） */
function sampleCanvasPattern(drawFn, step = 3, S = 220) {
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  drawFn(ctx, S);

  const img = ctx.getImageData(0, 0, S, S).data;
  const pts = [];
  for (let y = 2; y < S - 2; y += step) {
    for (let x = 2; x < S - 2; x += step) {
      const idx = (y * S + x) * 4;
      const a = img[idx + 3];
      if (a > 90) {
        const nx = (x / S - 0.5) * 2.0;
        const ny = -(y / S - 0.5) * 2.0;
        pts.push({
          x: nx + (Math.random() - 0.5) * 0.01,
          y: ny + (Math.random() - 0.5) * 0.01,
          r: img[idx] / 255,
          g: img[idx + 1] / 255,
          b: img[idx + 2] / 255,
          alpha: a / 255,
        });
      }
    }
  }
  return pts;
}

/** 预生成全部高清矢量造型烟花点阵模板（4 款萌系 + 浏阳蓝色凤凰 + 生命之树） */
function buildShapeTemplates() {
  const templates = {};

  // 1. Hello Kitty
  templates.shape_kitty = sampleCanvasPattern((ctx, S) => {
    const c = S * 0.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(c - 58, c - 12);
    ctx.quadraticCurveTo(c - 64, c - 64, c - 44, c - 74);
    ctx.quadraticCurveTo(c - 26, c - 62, c - 18, c - 44);
    ctx.quadraticCurveTo(c, c - 50, c + 18, c - 44);
    ctx.quadraticCurveTo(c + 26, c - 62, c + 44, c - 74);
    ctx.quadraticCurveTo(c + 64, c - 64, c + 58, c - 12);
    ctx.bezierCurveTo(c + 78, c + 24, c + 56, c + 64, c, c + 64);
    ctx.bezierCurveTo(c - 56, c + 64, c - 78, c + 24, c - 58, c - 12);
    ctx.closePath();
    ctx.stroke();

    ctx.save();
    ctx.translate(c + 40, c - 50);
    ctx.rotate(0.45);
    ctx.fillStyle = '#ff1e56';
    ctx.beginPath();
    ctx.ellipse(-18, 0, 16, 11.5, -0.15, 0, Math.PI * 2);
    ctx.ellipse(18, 0, 16, 11.5, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5e8c';
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#4cc8ff';
    ctx.beginPath();
    ctx.ellipse(c - 28, c + 10, 5.4, 8.0, 0, 0, Math.PI * 2);
    ctx.ellipse(c + 28, c + 10, 5.4, 8.0, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.ellipse(c, c + 23, 8.5, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ff6aa8';
    ctx.beginPath();
    ctx.ellipse(c - 44, c + 24, 6.8, 4.2, 0, 0, Math.PI * 2);
    ctx.ellipse(c + 44, c + 24, 6.8, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffd8ea';
    ctx.lineWidth = 3.8;
    const whiskers = [
      [c - 60, c + 4, c - 94, c - 6],
      [c - 62, c + 18, c - 98, c + 18],
      [c - 58, c + 32, c - 92, c + 42],
      [c + 60, c + 4, c + 94, c - 6],
      [c + 62, c + 18, c + 98, c + 18],
      [c + 58, c + 32, c + 92, c + 42],
    ];
    for (const [x1, y1, x2, y2] of whiskers) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }, 3);

  // 2. 库洛米 Kuromi
  templates.shape_kuromi = sampleCanvasPattern((ctx, S) => {
    const c = S * 0.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#aa3dff';
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(c - 52, c + 14);
    ctx.quadraticCurveTo(c - 64, c - 24, c - 78, c - 76);
    ctx.quadraticCurveTo(c - 42, c - 54, c - 24, c - 36);
    ctx.quadraticCurveTo(c, c - 48, c + 24, c - 36);
    ctx.quadraticCurveTo(c + 42, c - 54, c + 78, c - 76);
    ctx.quadraticCurveTo(c + 64, c - 24, c + 52, c + 14);
    ctx.bezierCurveTo(c + 56, c + 52, c + 34, c + 68, c, c + 68);
    ctx.bezierCurveTo(c - 34, c + 68, c - 56, c + 52, c - 52, c + 14);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = '#cf78ff';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(c - 38, c + 66);
    ctx.lineTo(c - 20, c + 84);
    ctx.lineTo(c, c + 70);
    ctx.lineTo(c + 20, c + 84);
    ctx.lineTo(c + 38, c + 66);
    ctx.stroke();

    ctx.fillStyle = '#ff288a';
    ctx.beginPath();
    ctx.arc(c - 80, c - 78, 11.5, 0, Math.PI * 2);
    ctx.arc(c + 80, c - 78, 11.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ff2e90';
    ctx.beginPath();
    ctx.arc(c, c - 20, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(c - 7, c - 11, 14, 7);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(c - 4.5, c - 20, 2.5, 0, Math.PI * 2);
    ctx.arc(c + 4.5, c - 20, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.ellipse(c, c + 28, 40, 30, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ff72d2';
    ctx.beginPath();
    ctx.ellipse(c - 19, c + 24, 5.2, 7.2, 0.14, 0, Math.PI * 2);
    ctx.ellipse(c + 19, c + 24, 5.2, 7.2, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff409a';
    ctx.beginPath();
    ctx.ellipse(c, c + 35, 4.8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffc6ec';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(c, c + 41, 9.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }, 3);

  // 3. 玉桂狗 Cinnamoroll
  templates.shape_cinnamoroll = sampleCanvasPattern((ctx, S) => {
    const c = S * 0.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#58ccff';
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.ellipse(c - 64, c + 6, 34, 16, -0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(c + 64, c + 6, 34, 16, 0.25, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.ellipse(c, c + 6, 44, 34, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#30beff';
    ctx.beginPath();
    ctx.ellipse(c - 20, c + 4, 5.2, 7.2, 0, 0, Math.PI * 2);
    ctx.ellipse(c + 20, c + 4, 5.2, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff72b6';
    ctx.beginPath();
    ctx.ellipse(c - 31, c + 16, 7.2, 4.4, 0, 0, Math.PI * 2);
    ctx.ellipse(c + 31, c + 16, 7.2, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9be0ff';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(c - 5, c + 14, 5.0, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.arc(c + 5, c + 14, 5.0, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }, 3);

  // 4. 美乐蒂 My Melody
  templates.shape_melody = sampleCanvasPattern((ctx, S) => {
    const c = S * 0.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#ff4894';
    ctx.lineWidth = 5.0;
    ctx.beginPath();
    ctx.ellipse(c - 26, c - 48, 14, 36, -0.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c + 14, c - 34);
    ctx.quadraticCurveTo(c + 34, c - 76, c + 56, c - 44);
    ctx.quadraticCurveTo(c + 70, c - 18, c + 52, c + 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, c + 14, 52, Math.PI * 0.92, Math.PI * 0.08, false);
    ctx.quadraticCurveTo(c, c + 76, c - 50, c + 28);
    ctx.stroke();

    ctx.fillStyle = '#ffe04a';
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + 34 + Math.cos(a) * 8.0, c - 18 + Math.sin(a) * 8.0, 4.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(c + 34, c - 18, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.ellipse(c, c + 24, 36, 28, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ff88cc';
    ctx.beginPath();
    ctx.ellipse(c - 16, c + 22, 4.8, 6.8, 0, 0, Math.PI * 2);
    ctx.ellipse(c + 16, c + 22, 4.8, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd94a';
    ctx.beginPath();
    ctx.ellipse(c, c + 30, 4.8, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }, 3);

  // 5. 中国浏阳 · 蓝色凤凰展翅（320px 超高分辨率造型礼花弹：炸开即现震撼展翅蓝凤轮廓！）
  templates.liuyang_blue_phoenix = sampleCanvasPattern((ctx, S) => {
    const c = S * 0.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 高昂优雅 S 形凤颈、凤首、尖喙与三缕飘逸凤冠
    ctx.strokeStyle = '#e8fcff';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(c + 12, c - 98);                       // 尖喙
    ctx.quadraticCurveTo(c - 2, c - 102, c - 8, c - 88); // 凤首
    ctx.bezierCurveTo(c - 16, c - 64, c + 12, c - 44, c, c - 12); // S 颈
    ctx.bezierCurveTo(c - 10, c + 14, c + 6, c + 34, c, c + 52);  // 修长凤身
    ctx.stroke();

    // 凤胸亮银冰蓝高光羽心
    ctx.fillStyle = '#c8f8ff';
    ctx.beginPath();
    ctx.ellipse(c, c - 12, 11, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // 三缕流光冰蓝凤冠羽翎（向左上方舒展飘扬）
    ctx.strokeStyle = '#5eeeff';
    ctx.lineWidth = 3.4;
    [
      [c - 6, c - 94, c - 26, c - 116, c - 44, c - 126],
      [c - 4, c - 96, c - 12, c - 122, c - 18, c - 138],
      [c,     c - 95, c + 12, c - 118, c + 24, c - 130],
    ].forEach(([x0, y0, cx1, cy1, x1, y1]) => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx1, cy1, x1, y1);
      ctx.stroke();
    });

    // 左右宽阔展翅多层凤凰飞羽（每侧 6 根优雅舒展主羽+次羽，冰白->电光青->克莱因蓝->靛蓝渐变！）
    const featherSpecs = [
      { y0: -26, cx1: 42, cy1: -98,  cx2: 108, cy2: -102, x1: 146, y1: -56, col: '#b8f6ff', w: 5.2 },
      { y0: -18, cx1: 48, cy1: -80,  cx2: 112, cy2: -76,  x1: 144, y1: -22, col: '#4ae4ff', w: 4.8 },
      { y0: -10, cx1: 46, cy1: -56,  cx2: 102, cy2: -46,  x1: 132, y1: 10,  col: '#1cb8ff', w: 4.5 },
      { y0: -2,  cx1: 40, cy1: -34,  cx2: 88,  cy2: -18,  x1: 112, y1: 34,  col: '#0084ff', w: 4.2 },
      { y0: 6,   cx1: 32, cy1: -14,  cx2: 70,  cy2: 6,    x1: 88,  y1: 50,  col: '#3b62ff', w: 3.8 },
      { y0: 14,  cx1: 24, cy1: 4,    cx2: 52,  cy2: 24,   x1: 64,  y1: 60,  col: '#6a78ff', w: 3.4 },
    ];
    [-1, 1].forEach((dir) => {
      featherSpecs.forEach((f) => {
        ctx.strokeStyle = f.col;
        ctx.lineWidth = f.w;
        ctx.beginPath();
        ctx.moveTo(c + dir * 8, c + f.y0);
        ctx.bezierCurveTo(
          c + dir * f.cx1, c + f.cy1,
          c + dir * f.cx2, c + f.cy2,
          c + dir * f.x1,  c + f.y1
        );
        ctx.stroke();

        // 羽尖晶莹星芒光点
        ctx.fillStyle = '#e0fbff';
        ctx.beginPath();
        ctx.arc(c + dir * f.x1, c + f.y1, 3.6, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    // 五道修长 S 形飘逸蓝凤尾羽 + 尾端发光孔雀眼斑明珠
    const tailSpecs = [
      { dx: -58, len: 132, col: '#28c6ff' },
      { dx: -28, len: 144, col: '#58e8ff' },
      { dx: 0,   len: 150, col: '#b8f6ff' },
      { dx: 28,  len: 144, col: '#58e8ff' },
      { dx: 58,  len: 132, col: '#3d6eff' },
    ];
    tailSpecs.forEach((ts) => {
      ctx.strokeStyle = ts.col;
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(c, c + 44);
      ctx.bezierCurveTo(
        c + ts.dx * 0.35, c + 84,
        c + ts.dx * 1.15, c + 108,
        c + ts.dx * 0.95, c + ts.len
      );
      ctx.stroke();
      ctx.fillStyle = '#e6fcff';
      ctx.beginPath();
      ctx.arc(c + ts.dx * 0.95, c + ts.len, 5.0, 0, Math.PI * 2);
      ctx.fill();
    });
  }, 4, 320);

  // 6. 中国浏阳 · 生命之树（参天金色树干 + 繁茂翡翠鎏金树冠）
  templates.liuyang_life_tree = sampleCanvasPattern((ctx, S) => {
    const c = S * 0.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 金色主干与盘根
    ctx.strokeStyle = '#ffd258';
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(c - 28, c + 88);
    ctx.quadraticCurveTo(c - 8, c + 66, c - 6, c + 12);
    ctx.moveTo(c + 28, c + 88);
    ctx.quadraticCurveTo(c + 8, c + 66, c + 6, c + 12);
    ctx.moveTo(c, c + 84);
    ctx.lineTo(c, c - 14);
    ctx.stroke();

    // 树冠放射鎏金枝干
    ctx.strokeStyle = '#ffdf78';
    ctx.lineWidth = 3.6;
    const branches = [
      [-58, -42], [-34, -68], [0, -78], [34, -68], [58, -42], [-72, -12], [72, -12],
    ];
    branches.forEach(([bx, by]) => {
      ctx.beginPath();
      ctx.moveTo(c, c + 4);
      ctx.quadraticCurveTo(c + bx * 0.5, c + by * 0.4, c + bx, c + by);
      ctx.stroke();
    });

    // 繁茂翡翠绿+冰蓝+金光生命叶冠轮廓
    const crownNodes = [
      [0, -76, 22, '#52f59e'],
      [-40, -60, 22, '#4ee0ff'],
      [40, -60, 22, '#52f59e'],
      [-68, -26, 20, '#ffdf66'],
      [68, -26, 20, '#4ee0ff'],
      [-28, -32, 18, '#9cff88'],
      [28, -32, 18, '#ffd45e'],
    ];
    crownNodes.forEach(([cx, cy, r, col]) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(c + cx, c + cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });
  }, 3);

  return templates;
}

export function buildMountainFireworks(scene, sharedUniforms, camera) {
  const root = new THREE.Group();

  // 1. 远方层叠雪山群（纯净远景雪山，无点击图标）
  const mountainMat = new THREE.ShaderMaterial({
    uniforms: {
      uGlobalWarmth: sharedUniforms.uGlobalWarmth,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlobalWarmth;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 moonDir = normalize(vec3(0.45, 0.72, 0.52));
        float ndl = clamp(dot(N, moonDir) * 0.5 + 0.5, 0.0, 1.0);

        vec3 rockCol = mix(vec3(0.012, 0.022, 0.056), vec3(0.042, 0.068, 0.135), ndl);
        float snowLine = smoothstep(4.2, 9.5, vWorldPos.y) * smoothstep(0.18, 0.65, N.y);
        vec3 snowCol = mix(vec3(0.14, 0.22, 0.38), vec3(0.42, 0.52, 0.72), ndl);
        vec3 col = mix(rockCol, snowCol, snowLine * 0.92);

        vec3 fogCol = mix(vec3(0.024, 0.036, 0.082), vec3(0.082, 0.052, 0.066), uGlobalWarmth);
        float baseFog = 1.0 - smoothstep(0.5, 7.5, vWorldPos.y);
        col = mix(col, fogCol, baseFog * 0.68);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const peakSpecs = [
    { x: -24, z: -42, r: 19, h: 14.5, seed: 1.2 },
    { x: -8,  z: -48, r: 22, h: 17.0, seed: 2.7 },
    { x: 10,  z: -47, r: 21, h: 16.2, seed: 4.1 },
    { x: 26,  z: -40, r: 18, h: 13.8, seed: 5.5 },
    { x: -38, z: -26, r: 17, h: 12.2, seed: 6.8 },
    { x: 38,  z: -24, r: 17, h: 12.5, seed: 8.2 },
  ];

  const launchAnchors = [];
  for (const spec of peakSpecs) {
    const geo = new THREE.ConeGeometry(spec.r, spec.h, 24, 8);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const hFrac = (y + spec.h * 0.5) / spec.h;
      const ang = Math.atan2(z, x);
      const ridge = 1.0 + Math.sin(ang * 5.0 + spec.seed) * 0.16 * (1.0 - hFrac * 0.4)
                        + Math.cos(ang * 3.0 - spec.seed) * 0.14 * (1.0 - hFrac * 0.5);
      x *= ridge;
      z *= ridge;
      y += Math.sin(ang * 4.0 + hFrac * 6.0 + spec.seed) * 0.55 * (1.0 - Math.abs(hFrac - 0.5) * 1.6);
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mountainMat);
    mesh.position.set(spec.x, spec.h * 0.44, spec.z);
    root.add(mesh);
    launchAnchors.push(new THREE.Vector3(spec.x, spec.h * 0.72, spec.z + 3.0));
  }

  const shapeTemplates = buildShapeTemplates();

  // 2. 写实 4K 烟花粒子池 + 5段黑体渐变弯曲抛物线流光丝尾迹（22000 粒子 + 110000 段丝滑弯曲拖尾光丝！）
  const MAX_PARTICLES = 22000;
  const TRAIL_SEGS = 5; // 每颗星点 5 段真实重力弯曲抛物线拖尾，菊花细丝与锦冠垂柳完全无折角
  const pPos = new Float32Array(MAX_PARTICLES * 3);
  const pVel = new Float32Array(MAX_PARTICLES * 3);
  const pCol = new Float32Array(MAX_PARTICLES * 3);
  const pColEnd = new Float32Array(MAX_PARTICLES * 3); // 真实变色礼花末段色彩
  const pLife = new Float32Array(MAX_PARTICLES);
  const pMaxLife = new Float32Array(MAX_PARTICLES);
  const pSize = new Float32Array(MAX_PARTICLES);
  const pDrag = new Float32Array(MAX_PARTICLES);
  const pGrav = new Float32Array(MAX_PARTICLES);
  const pStrobe = new Float32Array(MAX_PARTICLES);
  const pKind = new Float32Array(MAX_PARTICLES); // 0=写实礼花星珠 1=4K锐利造型星珠 2=锦冠千轮细丝 3=超长炭金垂柳雨 4=破裂星（飞到周边后二次爆）
  const pBreakAt = new Float32Array(MAX_PARTICLES); // 破裂星在生命期的这个进度上炸开（0 = 不炸）
  let pCursor = 0;

  const fwGeo = new THREE.BufferGeometry();
  fwGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  fwGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
  fwGeo.setAttribute('aColorEnd', new THREE.BufferAttribute(pColEnd, 3));
  fwGeo.setAttribute('aLife', new THREE.BufferAttribute(pLife, 1));
  fwGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  fwGeo.setAttribute('aStrobe', new THREE.BufferAttribute(pStrobe, 1));
  fwGeo.setAttribute('aKind', new THREE.BufferAttribute(pKind, 1));

  // 真实高温金属烟花药丸着色器（针尖炽白烧蚀核 + 饱和火焰色环 + 透镜衍射星芒 + 末段锦冠钛粉频闪）
  const fwMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 3) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute vec3 aColorEnd;
      attribute float aLife;
      attribute float aSize;
      attribute float aStrobe;
      attribute float aKind;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      varying float vLife;
      void main() {
        float ageFrac = 1.0 - aLife;
        // 真实变色礼花：燃烧中段平滑过渡到第二层化学焰色
        vColor = mix(aColor, aColorEnd, smoothstep(0.28, 0.86, ageFrac));
        vKind = aKind;
        vLife = aLife;

        // 末段钛粉噼啪频闪（真实日本锦冠/冠菊质感）
        float lateCrackle = aKind > 1.5 && aKind < 4.5 && aLife < 0.42
          ? (0.28 + 0.72 * pow(0.5 + 0.5 * sin(uTime * 48.0 + position.x * 9.0 + position.z * 7.0), 3.0))
          : 1.0;
        // kind=5 无人机编队：相位只跟全局时间走，整片灯点同步呼吸明灭
        float tw = aStrobe > 0.5
          ? (aKind > 4.5
            ? (0.34 + 0.66 * pow(0.5 + 0.5 * sin(uTime * 5.4), 1.5))
            : (0.30 + 0.70 * pow(0.5 + 0.5 * sin(uTime * 34.0 + position.x * 5.2 + position.y * 4.7), 2.2)))
          : 1.0;

        float fadeIn = smoothstep(1.0, 0.95, aLife);
        float fadeOut = smoothstep(0.0, 0.24, aLife);
        vAlpha = fadeOut * (0.76 + 0.24 * fadeIn) * tw * lateCrackle;

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float scaleFactor = aKind > 4.5
          ? (0.54 + 0.44 * aLife) // 无人机编队：光点更饱满，轮廓更实
          : (aKind > 0.5 && aKind < 1.5
            ? (0.72 + 0.28 * aLife)
            : (aKind > 2.5 ? (0.42 + 0.52 * aLife) : (0.30 + 0.58 * aLife)));
        gl_PointSize = aLife > 0.001
          ? clamp(aSize * scaleFactor * uPixelRatio * (42.0 / max(12.0, -mvPos.z)), 1.2, 24.0)
          : 0.0;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      varying float vLife;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        if ((vKind > 0.5 && vKind < 1.5) || vKind > 4.5) {
          // 模式 1：写实高清造型礼花星珠（针尖炽核 + 清晰高饱和色环，不糊脸、像真实夜拍造型弹！）
          float core = exp(-d * d * 165.0);
          float ring = exp(-d * d * 42.0) * 0.58;
          float microStar = (exp(-abs(uv.x) * 48.0) * exp(-abs(uv.y) * 12.0)
                           + exp(-abs(uv.y) * 48.0) * exp(-abs(uv.x) * 12.0)) * 0.26;
          float halo = exp(-d * d * 11.0) * 0.13; // 外圈柔光晕：光点有体积感
          vec3 col = mix(vColor, vec3(1.0, 0.99, 0.98), core * 0.60);
          float lum = clamp((core + ring + microStar * vLife + halo) * vAlpha, 0.0, 0.97);
          gl_FragColor = vec4(col * (1.0 + core * 0.58), lum);
        } else {
          // 模式 0 / 2 / 3：物理黑体冷却燃烧星丸（针尖白炽核 + 紧凑焰环 + 细腻光学星芒 + 末段炭红余烬）
          float core = exp(-d * d * 215.0);
          float flame = exp(-d * d * 34.0) * 0.44;
          float scatter = exp(-d * d * 9.5) * 0.10;
          float star = (exp(-abs(uv.x) * 52.0) * exp(-abs(uv.y) * 10.5)
                      + exp(-abs(uv.y) * 52.0) * exp(-abs(uv.x) * 10.5)) * 0.38;
          // 物理黑体冷却：生命最后 38% 平滑过渡至深熔橙与暗炭红，杜绝灰白发闷
          vec3 charcoalCol = mix(vec3(0.58, 0.16, 0.03), vec3(1.0, 0.56, 0.16), smoothstep(0.0, 0.24, vLife));
          vec3 emberCol = mix(charcoalCol, vColor, smoothstep(0.06, 0.42, vLife));
          vec3 col = mix(emberCol, vec3(1.0, 0.99, 0.94), core * 0.88);
          float boost = vKind > 2.5 ? 1.55 : (vKind > 1.5 ? 1.42 : 1.28);
          gl_FragColor = vec4(col * (boost + core * 1.65), clamp((core + flame + scatter + star * vLife) * vAlpha, 0.0, 1.0));
        }
      }
    `,
  });
  const fwPoints = new THREE.Points(fwGeo, fwMat);
  fwPoints.frustumCulled = false;
  root.add(fwPoints);

  // 2B. 写实 3 段弯曲抛物线烟花光丝尾迹（LineSegments：模拟真实长曝光相机下的柔和弧形流光拖尾！）
  const fwTrailPos = new Float32Array(MAX_PARTICLES * TRAIL_SEGS * 2 * 3);
  const fwTrailCol = new Float32Array(MAX_PARTICLES * TRAIL_SEGS * 2 * 3);
  const fwTrailAlpha = new Float32Array(MAX_PARTICLES * TRAIL_SEGS * 2);
  const fwTrailGeo = new THREE.BufferGeometry();
  fwTrailGeo.setAttribute('position', new THREE.BufferAttribute(fwTrailPos, 3));
  fwTrailGeo.setAttribute('aColor', new THREE.BufferAttribute(fwTrailCol, 3));
  fwTrailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(fwTrailAlpha, 1));

  const fwTrailMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.008) discard;
        gl_FragColor = vec4(vColor * 1.38, clamp(vAlpha, 0.0, 1.0));
      }
    `,
  });
  const fwTrailLines = new THREE.LineSegments(fwTrailGeo, fwTrailMat);
  fwTrailLines.frustumCulled = false;
  root.add(fwTrailLines);

  // 爆炸瞬间高清闪光光晕 + 冲击波环（复用 14 组，支持鳳凰乱舞五连发与四尺玉）
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  const gg = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gg.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  gg.addColorStop(0.28, 'rgba(255, 232, 185, 0.55)');
  gg.addColorStop(0.65, 'rgba(255, 190, 140, 0.16)');
  gg.addColorStop(1, 'rgba(255, 190, 140, 0.0)');
  gctx.fillStyle = gg;
  gctx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;

  // 冲击波材质：软边薄环模板（每组冲击波各自 clone 一份，才能单独上色与淡出）
  const shockMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xffe4a0) },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.004) discard;
        float d = length(vUv - 0.5) * 2.0;          // 0 = 圆心，1 = 外缘
        // 内侧略锐、外侧拖出一段软尾，全程没有硬边
        float core = exp(-pow((d - 0.68) * 8.5, 2.0));
        float tail = exp(-pow((d - 0.78) * 3.2, 2.0)) * 0.24;
        // 径向遮罩：软尾必须在面片边缘前归零，否则会露出一个方块
        float mask = 1.0 - smoothstep(0.70, 0.96, d);
        float a = (core + tail) * uOpacity * mask;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(uColor * (0.85 + core * 0.65), a);
      }`,
  });

  const flashRings = [];
  for (let i = 0; i < 14; i++) {
    // 冲击波：软边薄环。真实空气冲击波是一圈快速扩散、随即消失的亮环，
    // 不能用硬边平面圆盘（那会让整朵烟花像是贴在米色盘子里）。
    const rMat = shockMat.clone();
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), rMat);
    ring.visible = false;
    root.add(ring);

    const sMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffe8b0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashSprite = new THREE.Sprite(sMat);
    flashSprite.visible = false;
    root.add(flashSprite);

    flashRings.push({
      mesh: ring,
      mat: rMat,
      sprite: flashSprite,
      sMat,
      age: 99,
      maxAge: 0.72,
      maxScale: 12,
      maxOpacity: 0.82,
    });
  }
  let flashCursor = 0;

  // 千轮爆心照亮周围烟雾，远处只保留微弱的散射光。
  const skyWashMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0x28f27c) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.004) discard;
        vec2 p = (vUv - .5) * vec2(110., 58.);
        float d2 = dot(p, p);
        // 爆心照亮周围空气：柔和的椭圆辉光，不留横向条带（条带会变成一整条彩虹）
        // 边缘要化得很开，否则光幕会在画面里留下一条直边
        float edge = 1. - smoothstep(.14, .5, max(abs(vUv.x-.5), abs(vUv.y-.5)));
        float glow = exp(-d2/130.) + .20 * exp(-d2/760.);
        vec3 light = uColor * glow + vec3(1.,1.,.92) * .34 * exp(-d2/9.);
        gl_FragColor = vec4(light, edge * uOpacity);
      }
    `,
  });
  const skyWashMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 58), skyWashMat);
  skyWashMesh.renderOrder = -1;
  skyWashMesh.visible = false;
  root.add(skyWashMesh);

  let skyWashState = { age: 99, maxAge: 0.6, peakOpacity: 0 };
  const triggerSkyWash = (center, colorHex, peakOpacity, maxAge) => {
    skyWashMesh.position.copy(center).lerp(camera.position, -0.15);
    skyWashMesh.quaternion.copy(camera.quaternion);
    skyWashMat.uniforms.uColor.value.setHex(colorHex);
    skyWashState = { age: 0, maxAge, peakOpacity };
    skyWashMesh.visible = true;
  };

  // 2C. 中国浏阳「七彩祥云」专用体积发光彩云团池（64 朵有机柔边烟云贴图，高度还原真实浏阳彩色祥云霞光！）
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 160;
  cloudCanvas.height = 160;
  const cctx = cloudCanvas.getContext('2d');
  cctx.clearRect(0, 0, 160, 160);
  const lobes = [
    [80, 82, 56, 0.55],
    [54, 86, 40, 0.48],
    [106, 86, 40, 0.48],
    [68, 62, 38, 0.45],
    [96, 64, 36, 0.44],
    [80, 96, 44, 0.42],
  ];
  lobes.forEach(([lx, ly, lr, la]) => {
    const cg = cctx.createRadialGradient(lx, ly, 4, lx, ly, lr);
    cg.addColorStop(0, `rgba(255, 255, 255, ${la})`);
    cg.addColorStop(0.55, `rgba(255, 255, 255, ${(la * 0.46).toFixed(2)})`);
    cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    cctx.fillStyle = cg;
    cctx.beginPath();
    cctx.arc(lx, ly, lr, 0, Math.PI * 2);
    cctx.fill();
  });
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  cloudTex.colorSpace = THREE.SRGBColorSpace;

  const cloudPuffs = [];
  for (let i = 0; i < 64; i++) {
    const cMat = new THREE.SpriteMaterial({
      map: cloudTex,
      color: 0xff68b8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spr = new THREE.Sprite(cMat);
    spr.visible = false;
    root.add(spr);
    cloudPuffs.push({
      sprite: spr,
      mat: cMat,
      vel: new THREE.Vector3(),
      age: 99,
      maxAge: 5.2,
      startScale: 3.5,
      endScale: 13.5,
      maxOpacity: 0.42,
    });
  }
  let cloudCursor = 0;

  const spawnCloudPuff = (pos, vel, colorHex, startScale, endScale, maxAge = 5.4, maxOpacity = 0.44) => {
    const cp = cloudPuffs[cloudCursor++ % cloudPuffs.length];
    cp.sprite.position.copy(pos);
    cp.vel.copy(vel);
    cp.mat.color.setHex(colorHex);
    cp.age = 0;
    cp.maxAge = maxAge;
    cp.startScale = startScale;
    cp.endScale = endScale;
    cp.maxOpacity = maxOpacity;
    cp.sprite.visible = true;
  };

  const skyFlashLight = new THREE.PointLight(0xffe0a8, 0, 95, 1.2);
  skyFlashLight.position.set(0, 20, -26);
  root.add(skyFlashLight);
  let skyFlashPower = 0;

  const spawnParticle = (
    pos,
    vel,
    color,
    life,
    size,
    drag = 0.965,
    grav = 2.6,
    strobe = 0,
    kind = 0,
    colorEnd = null,
    breakAt = 0
  ) => {
    const idx = pCursor;
    pCursor = (pCursor + 1) % MAX_PARTICLES;
    const i3 = idx * 3;
    pPos[i3] = pos.x;
    pPos[i3 + 1] = pos.y;
    pPos[i3 + 2] = pos.z;
    pVel[i3] = vel.x;
    pVel[i3 + 1] = vel.y;
    pVel[i3 + 2] = vel.z;
    pCol[i3] = color.r;
    pCol[i3 + 1] = color.g;
    pCol[i3 + 2] = color.b;
    const endC = colorEnd || color;
    pColEnd[i3] = endC.r;
    pColEnd[i3 + 1] = endC.g;
    pColEnd[i3 + 2] = endC.b;
    pLife[idx] = 1.0;
    pMaxLife[idx] = life;
    pSize[idx] = size;
    pDrag[idx] = drag;
    pGrav[idx] = grav;
    pStrobe[idx] = strobe;
    pKind[idx] = kind;
    pBreakAt[idx] = breakAt;
  };

  /** 真实烟花爆炸瞬间的受照硝烟薄雾（让夜空礼花具备真实空气散射层次） */
  const spawnPyroSmoke = (center, colorHex, scale = 9.0, opacity = 0.16) => {
    for (let i = 0; i < 2; i++) {
      const offset = new THREE.Vector3((Math.random() - 0.5) * 2.5, (Math.random() - 0.5) * 1.8, -0.8);
      spawnCloudPuff(
        center.clone().add(offset),
        new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.45 + Math.random() * 0.5, 0),
        colorHex,
        scale * 0.45,
        scale * 1.35,
        2.8 + Math.random() * 0.9,
        opacity
      );
    }
  };

  const triggerFlash = (center, colorHex, maxScale = 12, lightBoost = 6, maxAge = 0.68, showRing = true, maxOpacity = 0.82) => {
    const fr = flashRings[flashCursor++ % flashRings.length];
    fr.mesh.position.copy(center);
    fr.mat.uniforms.uColor.value.setHex(colorHex);
    fr.sprite.position.copy(center);
    fr.sMat.color.setHex(colorHex);
    fr.age = 0;
    fr.maxAge = maxAge;
    fr.maxScale = maxScale;
    fr.maxOpacity = maxOpacity;
    fr.mesh.visible = showRing;
    fr.sprite.visible = true;

    skyFlashLight.position.copy(center);
    skyFlashLight.color.setHex(colorHex);
    skyFlashPower = Math.max(skyFlashPower, lightBoost);
  };

  const tmpCol = new THREE.Color();
  const tmpVel = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpRight = new THREE.Vector3(1, 0, 0);
  const tmpUp = new THREE.Vector3(0, 1, 0);
  const tmpFwd = new THREE.Vector3(0, 0, 1);
  /**
   * 破裂星：星飞到周边后再炸开一小簇火花。
   * 这是「先割 / 破裂菊」的真实观感——中心先炸开，星飞出去，到周边再各自破裂，
   * 于是四尺玉那样的巨菊是分层一层层亮起来的，不是一次全开。
   */
  const breakStar = (x, y, z, r, g, b) => {
    tmpCol.setRGB(r, g, b).lerp(new THREE.Color(0xfff6e2), 0.42);
    tmpPos.set(x, y, z);
    for (let k = 0; k < 16; k++) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(2 * Math.random() - 1);
      // 二次爆要足够大：每颗星炸成一朵小菊花，许多朵小菊花叠在一起就是更大的球
      const sp = 5.6 + Math.random() * 6.4;
      tmpVel.set(Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp);
      spawnParticle(tmpPos, tmpVel, tmpCol, 0.62 + Math.random() * 0.5, 4.2 + Math.random() * 1.8, 0.945, 2.6, Math.random() < 0.3 ? 1 : 0, 0);
    }
  };

  const subBursts = [];
  const crackleBursts = []; // 真实礼花弹末段的钛粉噼啪裂变星火
  const meteorStreams = []; // 浏阳「天空之门蓝色流星雨」持续倾泻瀑布队列
  const treeStreams = [];   // 浏阳「生命之树」流光垂柳枝冠瀑布队列
  const droneReveals = [];  // 无人机编队逐段点亮的成形队列
  let lastLifeTreeSpotIdx = -1; // 记录上一次生命之树落点，避免连续在同座雪山重复绽放

  const computeFacingBasis = (center, cameraPos) => {
    if (cameraPos) {
      tmpFwd.subVectors(cameraPos, center);
      tmpFwd.y = 0;
      if (tmpFwd.lengthSq() > 0.001) {
        tmpFwd.normalize();
      } else {
        tmpFwd.set(0, 0, 1);
      }
    } else {
      tmpFwd.set(0, 0, 1);
    }
    tmpUp.set(0, 1, 0);
    tmpRight.crossVectors(tmpUp, tmpFwd).normalize();
  };

  /** 在高空引爆指定款高清烟花 */
  const detonate = (center, fwSpec, onBurst, cameraPos) => {
        const palette = fwSpec.colors.map((hex) => new THREE.Color(hex));
    const pick = (i) => palette[i % palette.length];
    computeFacingBasis(center, cameraPos);

    // 真实高空礼花会在外层星环展开后继续产生延迟裂变火星。
    if (!fwSpec.style.startsWith('shape_')) {
      const crackleCount = fwSpec.style.includes('yonshakudama') ? 3 : 2;
      for (let i = 0; i < crackleCount; i++) {
        const theta = (i / crackleCount) * Math.PI * 2 + Math.random() * 0.35;
        const radius = fwSpec.style.includes('mega_') ? 8.0 + Math.random() * 8.0 : 4.5 + Math.random() * 3.5;
        crackleBursts.push({
          delay: 0.82 + i * 0.22 + Math.random() * 0.20,
          pos: center.clone().add(new THREE.Vector3(Math.cos(theta) * radius, (Math.random() - 0.5) * radius * 0.45, Math.sin(theta) * radius * 0.32)),
          color: fwSpec.colors[(i + 1) % fwSpec.colors.length],
        });
      }
    }

    // 1. 高清萌系矢量造型烟花（Kitty、库洛米、玉桂狗、美乐蒂）
    if (fwSpec.style.startsWith('shape_')) {
      const pts = shapeTemplates[fwSpec.style] || shapeTemplates.shape_kitty;
      triggerFlash(center, fwSpec.colors[1] || fwSpec.colors[0], 5.5, 3.2, 0.26);

      const burstSpeed = 12.8;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        tmpCol.setRGB(pt.r, pt.g, pt.b);
        const jitterZ = (Math.random() - 0.5) * 0.18;
        tmpVel
          .copy(tmpRight)
          .multiplyScalar(pt.x * burstSpeed)
          .addScaledVector(tmpUp, pt.y * burstSpeed)
          .addScaledVector(tmpFwd, jitterZ);
        spawnParticle(center, tmpVel, tmpCol, 3.4 + Math.random() * 0.55, 5.8 + pt.alpha * 1.4, 0.86, 0.14, i % 11 === 0 ? 1 : 0, 1.0);
      }

      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const sp = 14.5 + Math.random() * 2.5;
        tmpVel
          .copy(tmpRight)
          .multiplyScalar(Math.cos(a) * sp)
          .addScaledVector(tmpUp, Math.sin(a) * sp)
          .addScaledVector(tmpFwd, (Math.random() - 0.5) * 1.6);
        spawnParticle(center, tmpVel, pick(i), 2.6 + Math.random() * 0.6, 5.2, 0.90, 0.8, 1, 1.0);
      }

      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1B. 中国浏阳 · 蓝色凤凰造型礼花弹（单发升空炸开后，千颗克莱因蓝/冰青烟火星珠瞬间绽放成巨型展翅蓝凤！）
    if (fwSpec.style === 'liuyang_blue_phoenix') {
      const phoenixCenter = new THREE.Vector3(center.x * 0.35, 16.4, -28.8);
      computeFacingBasis(phoenixCenter, cameraPos);
      triggerFlash(phoenixCenter, 0x26c8ff, 9.5, 6.8, 0.32);
      spawnPyroSmoke(phoenixCenter, 0x1e88ff, 11.0, 0.16);

      const pts = shapeTemplates.liuyang_blue_phoenix;
      const colSilver = new THREE.Color(0xdcfaff);
      const colDeepBlue = new THREE.Color(0x2068ff);
      const burstSpeed = 20.5;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        tmpCol.setRGB(pt.r, pt.g, pt.b);
        const isTailOrTip = pt.y < -0.32 || Math.abs(pt.x) > 0.65;
        const jitterZ = (Math.random() - 0.5) * 0.45;
        tmpVel
          .copy(tmpRight)
          .multiplyScalar(pt.x * burstSpeed)
          .addScaledVector(tmpUp, pt.y * burstSpeed * 0.88)
          .addScaledVector(tmpFwd, jitterZ);
        spawnParticle(
          phoenixCenter,
          tmpVel,
          tmpCol,
          3.9 + Math.random() * 0.75,
          6.4 + pt.alpha * 1.6,
          0.865,
          isTailOrTip ? 0.55 : 0.20, // 尾羽与翼尖在真实重力下柔美微垂，宛如真实造型烟花！
          i % 6 === 0 ? 1 : 0,
          1.0,
          i % 3 === 0 ? colSilver : colDeepBlue
        );
      }

      // 蓝凤外圈真实烟花星尘微光点缀 + 细腻冰蓝频闪星火
      for (let i = 0; i < 120; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 12.0 + Math.random() * 9.5;
        tmpVel
          .copy(tmpRight)
          .multiplyScalar(Math.cos(a) * sp * 1.18)
          .addScaledVector(tmpUp, Math.sin(a) * sp * 0.78)
          .addScaledVector(tmpFwd, (Math.random() - 0.5) * 2.5);
        spawnParticle(phoenixCenter, tmpVel, pick(i), 3.1 + Math.random() * 1.0, 7.6, 0.942, 1.85, 1, 2.0, colDeepBlue);
      }

      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1C. 中国浏阳 · 生命之树（按「中南烟花」实拍 BV1QurkBrEvF 重做：
    //     树冠 = 一大团**饱和翠绿**的密集星火，宽扁蘑菇状横铺夜空；
    //     树干 = 从根部一点向上向外放射的**橙金色细光条**扇形（像一把扫帚），夹杂绿色竖丝；
    //     根部一圈红橙暖光。上一版做成了白绿雾团 + 弯曲藤蔓，方向完全反了。）
    if (fwSpec.style === 'liuyang_life_tree') {
      const treeBase = new THREE.Vector3(center.x, center.y - 8.0, center.z);
      triggerFlash(new THREE.Vector3(center.x, center.y + 6.0, center.z), 0x7fffb4, 20, 10, 0.7);
      const colGreen = new THREE.Color(0x2ee08c); // 实拍主色：饱和翠绿
      const colGreenDeep = new THREE.Color(0x11a066); // 暗部
      const colGreenPale = new THREE.Color(0x93ffcb); // 少量高光
      const colGold = new THREE.Color(0xffb43c);
      const colAmber = new THREE.Color(0xff7a12);
      const colWhite = new THREE.Color(0xf4fff0);

      // 1) 树冠：五个簇团拼成的宽扁蘑菇顶，翠绿星火密集、颗粒分明（不能糊成白雾）
      const canopyY = treeBase.y + 14.0;
      const clusters = [
        { x: 0.0, y: 0.8, z: 0.0, rx: 6.8, ry: 3.6, rz: 3.4 },
        { x: -6.8, y: -0.6, z: 0.8, rx: 5.0, ry: 2.8, rz: 2.7 },
        { x: 7.0, y: -0.4, z: -0.8, rx: 4.9, ry: 2.6, rz: 2.5 },
        { x: -3.0, y: 1.3, z: 0.5, rx: 4.2, ry: 2.4, rz: 2.1 },
        { x: 3.3, y: 1.1, z: -0.5, rx: 4.0, ry: 2.2, rz: 2.1 },
      ];
      const CANOPY = 2200;
      for (let i = 0; i < CANOPY; i++) {
        const c = clusters[i % clusters.length];
        const a = Math.random() * Math.PI * 2;
        const rr = Math.pow(Math.random(), 0.5); // 中心密、边缘疏
        const lx = Math.cos(a) * rr * c.rx;
        const lz = Math.sin(a) * rr * c.rz;
        const ly = (Math.random() * 2 - 1) * c.ry * (1 - rr * 0.5);
        const px = c.x + lx;
        const py = canopyY + c.y + ly - px * px * 0.028; // 两侧下沉 → 蘑菇顶
        const p = treeBase
          .clone()
          .addScaledVector(tmpRight, px)
          .addScaledVector(tmpUp, py - treeBase.y)
          .addScaledVector(tmpFwd, c.z + lz);
        tmpVel.set(lx * 0.05 + (Math.random() - 0.5) * 0.5, -0.45 - Math.random() * 0.65, lz * 0.05);
        const m = i % 20;
        const col = m === 0 ? colWhite : m < 4 ? colGreenPale : m < 9 ? colGreenDeep : colGreen;
        spawnParticle(p, tmpVel, col, 4.6 + Math.random() * 2.4, 6.4 + Math.random() * 3.0, 0.987, 0.8, i % 6 === 0 ? 1 : 0, 0.0);
      }

      // 1b) 树冠底色：几团翠绿烟云撑起「一大团绿」的体积感（实拍里树冠是密不透光的绿）
      for (const c of clusters) {
        const puffPos = treeBase
          .clone()
          .addScaledVector(tmpRight, c.x)
          .addScaledVector(tmpUp, canopyY + c.y - treeBase.y)
          .addScaledVector(tmpFwd, c.z);
        spawnCloudPuff(puffPos, new THREE.Vector3(0, 0.18, 0), 0x1fd07e, 3.6, 9.6, 3.8, 0.2);
      }

      // 2) 树干：橙金色放射光条，从根部窄基座向上向外散成扇形（实拍是一把扇子似的放射线）
      const RAYS = 18;
      const ROOT_TOP = treeBase.y + 11.0;
      for (let r = 0; r < RAYS; r++) {
        const u = r / (RAYS - 1); // 0..1
        const ang = (u - 0.5) * Math.PI * 0.94; // 向两侧散开
        const dx = Math.sin(ang) * 9.6;
        const core = Math.abs(u - 0.5) < 0.14; // 中间几根是主藤，更粗更亮
        const segs = core ? 26 : 20;
        for (let s = 0; s < segs; s++) {
          const t = s / (segs - 1);
          const px = dx * t + (u - 0.5) * 1.7 * (1 - t) + (Math.random() - 0.5) * 0.4;
          const py = treeBase.y + (ROOT_TOP - treeBase.y) * t + (Math.random() - 0.5) * 0.22;
          const p = treeBase
            .clone()
            .addScaledVector(tmpRight, px)
            .addScaledVector(tmpUp, py - treeBase.y)
            .addScaledVector(tmpFwd, Math.sin(ang) * 2.2 * t + (Math.random() - 0.5) * 1.0);
          tmpVel.set((Math.random() - 0.5) * 0.35, 0.08 + Math.random() * 0.26, (Math.random() - 0.5) * 0.25);
          spawnParticle(p, tmpVel, s % 3 === 0 ? colAmber : colGold, 4.6 + Math.random() * 1.4, core ? 15 : 11, 0.96, 0.35, s % 5 === 0 ? 1 : 0, 0.0);
        }
      }

      // 2b) 放射线之间的绿色竖丝（实拍里橙线与绿线交错）
      for (let g = 0; g < 7; g++) {
        const gx = (g - 3) * 2.35 + (Math.random() - 0.5) * 0.7;
        for (let s = 0; s < 16; s++) {
          const t = s / 15;
          const py = treeBase.y + (ROOT_TOP - treeBase.y) * (0.22 + t * 0.8);
          const p = treeBase
            .clone()
            .addScaledVector(tmpRight, gx + (Math.random() - 0.5) * 0.4)
            .addScaledVector(tmpUp, py - treeBase.y)
            .addScaledVector(tmpFwd, (Math.random() - 0.5) * 1.6);
          tmpVel.set((Math.random() - 0.5) * 0.3, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.25);
          spawnParticle(p, tmpVel, g % 2 === 0 ? colGreen : colGreenPale, 3.8 + Math.random() * 1.2, 5.0 + Math.random() * 2.0, 0.94, 0.45, s % 4 === 0 ? 1 : 0, 0.0);
        }
      }

      // 3) 根部的红橙暖光（实拍里树根一圈是红粉灯）
      for (let i = 0; i < 110; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 1.6 + Math.random() * 5.4;
        const p = treeBase
          .clone()
          .addScaledVector(tmpRight, Math.cos(a) * r)
          .addScaledVector(tmpUp, Math.random() * 1.8)
          .addScaledVector(tmpFwd, Math.sin(a) * r * 0.5);
        tmpVel.set(0, 0.35 + Math.random() * 0.5, 0);
        spawnParticle(p, tmpVel, i % 2 === 0 ? new THREE.Color(0xff4d5a) : colAmber, 2.4 + Math.random() * 0.9, 6.4, 0.92, 0.35, 0, 0.0);
      }

      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1D. 中国浏阳 · 无人机编队灯光秀（沿用原「生命之树」的棕榈枝造型，
    //     但按无人机表演重做：编队点阵、逐段点亮成形、整片同步呼吸明灭、
    //     金色羽毛改成缓缓补位的上升光点、沉降光雨明显放慢。）
    if (fwSpec.style === 'china_drone_life_tree') {
      const treeBase = new THREE.Vector3(center.x, center.y - 4.5, center.z);
      // 无人机编队不放大范围闪光：全局点光会把漫天飞雪照亮，编队反而被雪幕盖住
      triggerFlash(new THREE.Vector3(center.x, center.y + 0.4, center.z), 0xdff4ff, 7, 1.2, 0.45, false, 0.42);
      const colWhite = new THREE.Color(0xffffff);
      const colGold = new THREE.Color(0xffc94d);
      const colCyan = new THREE.Color(0x2fd8ff);
      const colMint = new THREE.Color(0x22efa0);

      // 编队灯点统一走「逐段点亮」队列，看起来像无人机正在空中排好队形
      const reveal = [];
      const crownAnchors = [];
      const tipAnchors = [];

      const colTrunk = new THREE.Color(0xff5a0a);
      const colTrunkWarm = new THREE.Color(0xffb347);
      // 1) 树干：一根琥珀金灯柱从下方伸出来，顶端托住原树形态，柱身落在山坡上
      const trunkSteps = 18;
      for (let s = 0; s < trunkSteps; s++) {
        const t = s / (trunkSteps - 1);
        const ty = -3.4 + t * 5.4; // 悬在树冠下方，不拖到地面，顶端托住主枝起点
        const rad = 0.95 - t * 0.3;
        const cnt = 8 - Math.round(t * 3);
        for (let i = 0; i < cnt; i++) {
          const p = treeBase
            .clone()
            .addScaledVector(tmpRight, (Math.random() * 2 - 1) * rad)
            .addScaledVector(tmpUp, ty)
            .addScaledVector(tmpFwd, (Math.random() * 2 - 1) * rad * 0.6);
          reveal.push({
            p,
            col: t > 0.62 ? colTrunkWarm : colTrunk,
            delay: 0.72 + t * 0.9 + i * 0.005,
            life: 6.0,
            size: 28.0,
            kind: 5.0,
          });
        }
      }

      // 2) 编队基座：三层同心点阵
      for (let ring = 0; ring < 3; ring++) {
        const rad = 2.2 - ring * 0.7;
        const cnt = 26 - ring * 8;
        for (let i = 0; i < cnt; i++) {
          const a = (i / cnt) * Math.PI * 2 + ring * 0.12;
          const p = treeBase
            .clone()
            .addScaledVector(tmpRight, Math.cos(a) * rad)
            .addScaledVector(tmpUp, 0.25 + ring * 1.05)
            .addScaledVector(tmpFwd, Math.sin(a) * rad * 0.45);
          reveal.push({ p, col: ring === 1 ? colGold : colWhite, delay: ring * 0.09 + (i / cnt) * 0.1, life: 6.0, size: 12.5, kind: 5.0 });
        }
      }

      // 3) 树心方阵：规整球壳点阵
      for (let i = 0; i < 58; i++) {
        const a = Math.acos(1 - (2 * (i + 0.5)) / 58);
        const th = i * 2.399963;
        const rr = 1.5;
        const p = treeBase
          .clone()
          .addScaledVector(tmpUp, 0.6 + Math.cos(a) * rr * 1.5)
          .addScaledVector(tmpRight, Math.sin(a) * Math.cos(th) * rr)
          .addScaledVector(tmpFwd, Math.sin(a) * Math.sin(th) * rr * 0.5);
        reveal.push({ p, col: i % 6 === 0 ? colMint : colWhite, delay: 0.26 + i * 0.006, life: 6.0, size: 11.0, kind: 5.0 });
      }

      // 4) 主枝编队：十四根棕榈枝，光点严格等距，中央枝先亮再向外展开
      const boughAngles = [-2.5, -2.12, -1.75, -1.36, -0.95, -0.55, -0.22, 0.22, 0.55, 0.95, 1.36, 1.75, 2.12, 2.5];
      const boughOrder = boughAngles
        .map((ba, idx) => ({ ba, idx, key: Math.abs(ba) }))
        .sort((a, b) => a.key - b.key);
      boughOrder.forEach((bo, rank) => {
        const ba = bo.ba;
        const bi = bo.idx;
        const len = (9.6 + (bi % 3) * 2.6) * 0.88;
        const dirX = Math.sin(ba) * len;
        const dirY = 6.4 + Math.cos(ba * 0.5) * 0.4;
        const droop = 1.4 + Math.abs(ba) * 1.2;
        for (let s = 1; s <= 24; s++) {
          const frac = s / 24;
          const bx = dirX * frac;
          const by = 2.0 + Math.sin(frac * Math.PI * 0.58) * (dirY - 2.6) - Math.pow(frac, 2.0) * droop;
          const bp = treeBase
            .clone()
            .addScaledVector(tmpRight, bx)
            .addScaledVector(tmpUp, by)
            .addScaledVector(tmpFwd, bi % 2 === 0 ? 0.6 : -0.6);
          // 沿枝由金到白再到青绿，编队逐段变色
          const col = frac < 0.3 ? colGold : frac < 0.6 ? colWhite : bi % 2 === 0 ? colMint : colCyan;
          reveal.push({ p: bp, col, delay: 0.72 + rank * 0.055 + frac * 0.34, life: 5.2, size: 19.0, kind: 5.0 });
          if (s === 24) tipAnchors.push(bp.clone());
          crownAnchors.push(bp.clone()); // 每段枝都挂落点，垂下的烟花当叶子，整棵树才丰满
        }

        // 5) 缓缓补位的上升光点（对应原版「金色羽毛」，像无人机升空补位而非炸开）
        for (let k = 0; k < 9; k++) {
          const along = 0.35 + (k / 9) * 0.6;
          const origin = treeBase
            .clone()
            .addScaledVector(tmpRight, dirX * along)
            .addScaledVector(tmpUp, 2.0 + Math.sin(along * Math.PI * 0.58) * (dirY - 2.6) - Math.pow(along, 2.0) * droop)
            .addScaledVector(tmpFwd, (Math.random() - 0.5) * 1.0);
          reveal.push({
            p: origin,
            col: k % 4 === 0 ? colCyan : colGold,
            delay: 1.6 + rank * 0.05 + k * 0.12,
            life: 2.4,
            size: 7.6,
            kind: 5.0,
            rise: 1.0 + Math.random() * 1.2,
          });
        }
      });

      // 每架无人机从远山另一侧起飞，划过夜空落到自己的编队位置
      const droneSide = center.x >= 0 ? 1 : -1;
      for (const it of reveal) {
        it.from = new THREE.Vector3(
          center.x + (it.p.x - center.x) * 0.34 + droneSide * (17 + Math.random() * 13),
          5.2 + Math.random() * 3.4,
          -78 - Math.random() * 16
        );
        it.flight = 1.15 + Math.random() * 0.55;
      }

      reveal.sort((a, b) => a.delay - b.delay); // 起飞必须按时间排队，否则后段项会被前面的项卡住
      droneReveals.push({ items: reveal, age: 0, index: 0, flying: [], landed: 0 });

      // 6) 编队沉降：缓慢下落的白金光点雨（区别于生命之树的急坠金瀑）
      treeStreams.push({
        anchors: crownAnchors.concat(tipAnchors),
        age: -4.2, // 等最后一架到位、整棵树完全成型之后，才从枝上开始往下放烟花
        duration: 5.2, // 一直放到树熄灭前才收住
        rate: 34,
        perTick: 2, // 成串成簇地垂下
        fallMin: 1.4,
        fallMax: 3.4,
        size: 12.0,
        kind: 5.0,
        life: 3.2,
        colors: [0x22efa0, 0x2fd8ff, 0x9dffcf],
      });

      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 辅助函数：生成均匀斐波那契 3D 球面方向，避免 2D 扁平圆环
    const fibPhi = (1 + Math.sqrt(5)) * 0.5;
    const spawnFibSphere = (
      origin,
      count,
      speedMin,
      speedMax,
      colorFn,
      lifeMin,
      lifeRange,
      size,
      drag,
      grav,
      strobeMod,
      kind,
      endColor = null,
      ySquash = 1.0
    ) => {
      const phase = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const yU = 1 - ((i + 0.5) / count) * 2;
        const rU = Math.sqrt(Math.max(0, 1 - yU * yU));
        const th = (2 * Math.PI * i) / fibPhi + phase;
        const sp = speedMin + Math.random() * (speedMax - speedMin);
        tmpVel.set(Math.cos(th) * rU * sp, yU * sp * ySquash, Math.sin(th) * rU * sp);
        spawnParticle(
          origin,
          tmpVel,
          colorFn(i),
          lifeMin + Math.random() * lifeRange,
          size,
          drag,
          grav,
          strobeMod > 0 && i % strobeMod === 0 ? 1 : 0,
          kind,
          endColor
        );
      }
    };

    // 1E. 日本秋田 · 大曲全国花火竞技大会「大会提供花火」：沿河岸长排连发的立体双芯彩菊
    if (fwSpec.style === 'japan_ogiri_enshatsu') {
      const colRed = new THREE.Color(0xff4757);
      const colGold = new THREE.Color(0xffd166);
      const colWhite = new THREE.Color(0xfff6e0);
      const colBlue = new THREE.Color(0x48cae4);
      const colBronze = new THREE.Color(0xa65214);
      // 外层 3D 立体多色冠菊（kind=2.0 丝滑流光弧）
      spawnFibSphere(
        center,
        96,
        6.2,
        8.4,
        (i) => (i % 6 === 0 ? colWhite : i % 4 === 0 ? colBlue : i % 3 === 0 ? colRed : colGold),
        2.7,
        0.75,
        7.8,
        0.955,
        2.0,
        5,
        2.0,
        colBronze
      );
      // 内层紧凑白炽星芯
      spawnFibSphere(center, 32, 2.8, 4.0, (i) => (i % 2 === 0 ? colWhite : colGold), 1.65, 0.45, 7.2, 0.94, 1.5, 3, 1.0);
      triggerFlash(center, 0xffdca8, 8.5, 4.8, 0.30, false, 0.55);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1F. 日本茨城 · 土浦全国花火竞技大会「光之瀑布」：高频立体金瀑冠菊倾泻
    if (fwSpec.style === 'japan_tsuchiura_lightfall') {
      const colGold = new THREE.Color(0xffe066);
      const colWhite = new THREE.Color(0xfff8e6);
      const colAmber = new THREE.Color(0xff9f38);
      const colCopper = new THREE.Color(0x8e3d0e);
      spawnFibSphere(
        center,
        64,
        3.8,
        6.2,
        (i) => (i % 4 === 0 ? colWhite : i % 3 === 0 ? colAmber : colGold),
        2.1,
        0.65,
        7.2,
        0.956,
        2.8,
        5,
        2.0,
        colCopper,
        0.85
      );
      triggerFlash(center, 0xfff0c0, 6.2, 3.6, 0.24, false, 0.45);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1G. 中国 · 阅兵式礼花弹矩阵：3x5 齐射的饱满 3D 红金彩牡丹方阵
    if (fwSpec.style === 'china_national_matrix') {
      const colRed = new THREE.Color(0xff384c);
      const colGold = new THREE.Color(0xffd166);
      const colWhite = new THREE.Color(0xffffff);
      const colCyan = new THREE.Color(0x4cc9f0);
      const colAmber = new THREE.Color(0xb85614);
      spawnFibSphere(
        center,
        58,
        3.4,
        4.8,
        (i) => (i % 5 === 0 ? colWhite : i % 4 === 0 ? colCyan : i % 2 === 0 ? colRed : colGold),
        2.6,
        0.65,
        8.2,
        0.954,
        1.85,
        4,
        2.0,
        colAmber
      );
      triggerFlash(center, 0xffe6b0, 7.2, 4.5, 0.28, false, 0.48);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1H. 中国香港 · 维港两岸跨年：两岸对称 3D 双层玫瑰金青牡丹 + 维港水面倒影星尘
    if (fwSpec.style === 'hk_victoria_harbour') {
      const colWhite = new THREE.Color(0xffffff);
      const colGold = new THREE.Color(0xffd166);
      const colPink = new THREE.Color(0xff5c97);
      const colCyan = new THREE.Color(0x4be3ff);
      const colRose = new THREE.Color(0xb84672);
      spawnFibSphere(
        center,
        72,
        5.6,
        7.8,
        (i) => (i % 5 === 0 ? colCyan : i % 3 === 0 ? colPink : i % 7 === 0 ? colWhite : colGold),
        2.8,
        0.7,
        8.0,
        0.956,
        1.85,
        5,
        2.0,
        colRose
      );
      spawnFibSphere(center, 26, 2.6, 3.8, (i) => (i % 2 === 0 ? colWhite : colCyan), 1.6, 0.4, 7.0, 0.94, 1.4, 3, 1.0);
      triggerFlash(center, 0xfff0f6, 7.8, 4.5, 0.28, false, 0.46);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1I. 日本大井町 · 神社例大祭「鸟居」型造型花火：双柱 + 上翘笠木 + 穿梁「贯（含木鼻）」+ 额束 + 两侧节庆星芒
    if (fwSpec.style === 'japan_torii_gate') {
      const colVermilion = new THREE.Color(0xf0382b);
      const colGold = new THREE.Color(0xffcc4d);
      const colPale = new THREE.Color(0xfff6e0);
      const reveal = [];
      const pillarX = 4.8;
      const baseY = center.y - 7.4;
      const topY = center.y - 0.3;
      const nukiY = topY - 1.65; // 明神鸟居标志性第二道横梁「贯」
      const toGatePos = (lx, ly, lz) =>
        new THREE.Vector3(center.x, ly, center.z)
          .addScaledVector(tmpRight, lx)
          .addScaledVector(tmpFwd, lz);

      // 左右朱红双柱（下宽上收微倾）
      for (const side of [-1, 1]) {
        for (let i = 0; i < 18; i++) {
          const t = i / 17;
          const y = baseY + (topY - baseY) * t;
          const leanX = side * (pillarX + (1 - t) * 0.35);
          for (let k = 0; k < 3; k++) {
            const p = toGatePos(leanX + (Math.random() - 0.5) * 0.28, y, (Math.random() - 0.5) * 0.4);
            reveal.push({ p, col: k === 1 ? colPale : colVermilion, delay: 0.16 + t * 0.95 + (side > 0 ? 0.06 : 0), life: 5.6, size: 14.5, kind: 5.0 });
          }
        }
      }
      // 下横梁「贯」（穿过两柱并向两侧伸出木鼻）
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        const x = (u - 0.5) * 2 * (pillarX + 1.55);
        for (let k = 0; k < 2; k++) {
          const p = toGatePos(x, nukiY + (k - 0.5) * 0.16, (Math.random() - 0.5) * 0.35);
          reveal.push({ p, col: k === 0 ? colVermilion : colGold, delay: 1.05 + Math.abs(u - 0.5) * 0.38, life: 5.6, size: 13.5, kind: 5.0 });
        }
      }
      // 顶横梁「笠木」：两端优雅上翘
      for (let i = 0; i <= 28; i++) {
        const u = i / 28;
        const x = (u - 0.5) * 2 * (pillarX + 2.15);
        const y = topY + Math.pow(Math.abs(u - 0.5) * 2, 2.3) * 1.25;
        for (let k = 0; k < 2; k++) {
          const p = toGatePos(x, y + k * 0.18, (Math.random() - 0.5) * 0.35);
          reveal.push({ p, col: k === 0 ? colGold : colVermilion, delay: 1.32 + u * 0.45, life: 5.6, size: 14.5, kind: 5.0 });
        }
      }
      // 额束：中央竖匾，连接笠木与贯
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        const y = nukiY + (topY - nukiY) * t;
        for (const ox of [-0.35, 0, 0.35]) {
          const p = toGatePos(ox, y, (Math.random() - 0.5) * 0.25);
          reveal.push({ p, col: colPale, delay: 1.48 + t * 0.18, life: 5.6, size: 13.0, kind: 5.0 });
        }
      }
      let maxDelay = 0;
      for (const it of reveal) if (!it.short && it.delay > maxDelay) maxDelay = it.delay;
      for (const it of reveal) if (!it.short) it.life = 6.0 + (maxDelay - it.delay);
      reveal.sort((a, b) => a.delay - b.delay);
      for (const it of reveal) {
        it.from = it.p.clone();
        it.flight = 0.01;
      }
      droneReveals.push({ items: reveal, age: 0, index: 0, flying: [], landed: 0 });
      // 鸟居点亮时左右两侧辅以朱金星花点缀
      for (const side of [-1, 1]) {
        subBursts.push({
          delay: 1.65,
          pos: toGatePos(side * (pillarX + 2.4), topY + 1.2, 0),
          count: 42,
          speed: 4.2,
          colors: [0xffcc4d, 0xf0382b, 0xfff6e0],
          endColor: 0x9e3410,
          lifeMin: 1.6,
          lifeRange: 0.5,
          size: 6.2,
          drag: 0.945,
          grav: 1.9,
          strobe: 1,
          kind: 2.0,
          fibonacci: true,
          flashScale: 5.0,
          flashBoost: 2.5,
          noRing: true,
        });
      }
      triggerFlash(new THREE.Vector3(center.x, topY, center.z), 0xffd9a0, 11, 5, 0.45, false, 0.55);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1J. 澳洲 · 巨型气球型焰火：霓虹气球缓缓升空 -> 抵达高空顶点瞬间炸裂缤纷彩星与垂落彩带！
    if (fwSpec.style === 'australia_balloon') {
      const colRed = new THREE.Color(0xff4d6d);
      const colGold = new THREE.Color(0xffe066);
      const colPale = new THREE.Color(0xffffff);
      const colCyan = new THREE.Color(0x5ae6ff);
      // 1. 上浮气球球体（轮廓清晰、浮升约 1.8 秒）
      for (let i = 0; i < 96; i++) {
        const yU = 1 - ((i + 0.5) / 96) * 2;
        const rU = Math.sqrt(Math.max(0, 1 - yU * yU));
        const th = (2 * Math.PI * i) / fibPhi;
        const rr = 2.65 + (i % 3) * 0.25;
        const p = new THREE.Vector3(
          center.x + Math.cos(th) * rU * rr,
          center.y + yU * rr * 1.12,
          center.z + Math.sin(th) * rU * rr * 0.7
        );
        tmpVel.set((Math.random() - 0.5) * 0.22, 2.25 + Math.random() * 0.25, (Math.random() - 0.5) * 0.2);
        const col = i % 5 === 0 ? colPale : i % 4 === 0 ? colCyan : i % 3 === 0 ? colGold : colRed;
        spawnParticle(p, tmpVel, col, 1.85 + Math.random() * 0.25, 13.5, 0.992, -0.35, i % 6 === 0 ? 1 : 0, 1.0);
      }
      // 2. 气球下方摇曳丝线尾迹
      for (let i = 0; i < 42; i++) {
        const frac = i / 42;
        const p = new THREE.Vector3(
          center.x + Math.sin(frac * Math.PI * 3.0) * 0.45,
          center.y - 2.9 - frac * 4.4,
          center.z
        );
        tmpVel.set(0, 2.25, 0);
        spawnParticle(p, tmpVel, i % 2 === 0 ? colGold : colPale, 1.85, 8.5, 0.992, -0.35, 0, 1.0);
      }
      // 3. 抵达顶点（+1.82s）后轰然炸裂成漫天缤纷彩星 + 垂落长彩带！
      const popCenter = new THREE.Vector3(center.x, Math.min(18.6, center.y + 4.9), center.z);
      subBursts.push({
        delay: 1.82,
        pos: popCenter,
        count: 140,
        speed: 8.6,
        colors: [0xff4d6d, 0xffe066, 0x5ae6ff, 0xffffff, 0xc77dff],
        endColor: 0xff7096,
        lifeMin: 2.35,
        lifeRange: 0.85,
        size: 8.4,
        drag: 0.952,
        grav: 2.1,
        strobe: 1,
        kind: 2.0,
        fibonacci: true,
        flashColor: 0xffe2ec,
        flashScale: 13.0,
        flashBoost: 9.0,
        flashAge: 0.42,
        noRing: true,
      });
      subBursts.push({
        delay: 1.92,
        pos: popCenter,
        willowAnchors: [
          popCenter.clone().add(new THREE.Vector3(-2.5, 0, 0)),
          popCenter.clone(),
          popCenter.clone().add(new THREE.Vector3(2.5, 0, 0)),
        ],
        count: 36,
        speed: 1.8,
        colors: [0xffe066, 0xff7aa8, 0x72efdd],
        endColor: 0xa64418,
        lifeMin: 3.1,
        lifeRange: 0.9,
        size: 6.4,
        drag: 0.982,
        grav: 1.95,
        strobe: 1,
        kind: 3.0,
      });
      triggerFlash(center, 0xffd0d8, 8, 4.5, 0.35, false, 0.55);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1K. 日本东京 · 隅田川花火大会「八重芯巨菊」：樱粉内芯 + 炽白中芯 + 240 根斐波那契长垂丝黄金巨菊
    if (fwSpec.style === 'japan_sumida_giant') {
      const colGold = new THREE.Color(0xffd166);
      const colPale = new THREE.Color(0xfff6d4);
      const colPink = new THREE.Color(0xff5c93);
      const colMint = new THREE.Color(0x64f5b8);
      const colBronze = new THREE.Color(0x9e4c12);
      // 外层：240 条饱满斐波那契球面长垂丝巨菊（kind=2.0，自然垂弧冷却成古铜金）
      spawnFibSphere(
        center,
        240,
        11.2,
        13.2,
        (i) => (i % 5 === 0 ? colPale : colGold),
        4.4,
        0.95,
        8.6,
        0.964,
        2.15,
        6,
        2.0,
        colBronze
      );
      // 中层：炽白薄荷星环（第二重芯）
      spawnFibSphere(center, 96, 6.4, 7.6, (i) => (i % 3 === 0 ? colMint : colPale), 2.8, 0.65, 7.8, 0.955, 1.7, 4, 2.0, colGold);
      // 内芯：高饱和樱花粉圆芯（第一重芯）
      spawnFibSphere(center, 54, 3.0, 3.9, (i) => (i % 4 === 0 ? colPale : colPink), 2.1, 0.5, 8.0, 0.945, 1.3, 0, 1.0);
      spawnPyroSmoke(center, 0xffd480, 11.5, 0.14);
      triggerFlash(center, 0xfff0c0, 13, 8, 0.36, false, 0.65);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1L. 日本长野 · 诹访湖祭湖上花火「水上星雷」：贴近冰湖一字排开的 3D 水上星爆 + 冲天白水柱
    if (fwSpec.style === 'japan_suwa_lake_stars') {
      const colPale = new THREE.Color(0xffffff);
      const colCyan = new THREE.Color(0x5ae6ff);
      const colGold = new THREE.Color(0xffe066);
      const colIce = new THREE.Color(0x3a98d8);
      spawnFibSphere(
        center,
        64,
        3.6,
        5.8,
        (i) => (i % 4 === 0 ? colCyan : i % 3 === 0 ? colGold : colPale),
        2.0,
        0.55,
        7.8,
        0.952,
        2.5,
        4,
        2.0,
        colIce,
        0.82
      );
      // 贴水冲天白色水花光柱
      for (let i = 0; i < 28; i++) {
        const p = new THREE.Vector3(center.x + (Math.random() - 0.5) * 2.0, center.y - 0.8, center.z + (Math.random() - 0.5) * 1.2);
        tmpVel.set((Math.random() - 0.5) * 1.1, 5.4 + Math.random() * 2.6, (Math.random() - 0.5) * 0.6);
        spawnParticle(p, tmpVel, i % 3 === 0 ? colCyan : colPale, 1.35 + Math.random() * 0.4, 7.6, 0.955, 2.2, 0, 2.0);
      }
      triggerFlash(center, 0xdff6ff, 6.8, 3.8, 0.26, false, 0.52);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1M. 日本东京 · 足立花火大会黄金连发：饱满 3D 黄金冠菊 + 丝滑长尾金色雨帘倾泻
    if (fwSpec.style === 'japan_adachi_gold') {
      const colGold = new THREE.Color(0xffd166);
      const colPale = new THREE.Color(0xfff5cc);
      const colAmber = new THREE.Color(0xffa03b);
      const colBronze = new THREE.Color(0x964410);
      spawnFibSphere(
        center,
        136,
        7.2,
        9.8,
        (i) => (i % 5 === 0 ? colPale : i % 3 === 0 ? colAmber : colGold),
        3.5,
        0.8,
        8.2,
        0.96,
        2.15,
        5,
        2.0,
        colBronze
      );
      // 持续倾泻的丝滑金色长尾雨帘（kind=2.0 呈现真实弯曲金丝）
      const anchors = [];
      for (let i = 0; i < 48; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.pow(Math.random(), 0.5) * 8.6;
        anchors.push(new THREE.Vector3(center.x + Math.cos(a) * rr, center.y + Math.sin(a) * rr * 0.55, center.z + (Math.random() - 0.5) * 2.6));
      }
      treeStreams.push({
        anchors,
        age: 0,
        duration: 4.2,
        rate: 95,
        fallMin: 2.2,
        fallMax: 4.4,
        size: 6.8,
        kind: 2.0,
        life: 2.9,
        endColor: 0x8f3e0e,
        colors: [0xffd166, 0xfff5cc, 0xffa03b],
      });
      triggerFlash(center, 0xfff0c0, 10, 6.2, 0.34, false, 0.58);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1N. 日本静冈 · 热海海上花火大会「空中尼加拉」：高空银白引燃横线 + 超长丝滑金色瀑布帘直落雪山
    if (fwSpec.style === 'japan_atami_niagara') {
      const colPale = new THREE.Color(0xfff8de);
      const colGold = new THREE.Color(0xffd258);
      const colAmber = new THREE.Color(0xff9b32);
      const colBronze = new THREE.Color(0x8c3c0c);
      // 顶部银金引燃横梁光点（定格闪烁 3.8 秒）
      for (let i = 0; i <= 64; i++) {
        const u = (i / 64) * 2 - 1;
        const p = new THREE.Vector3(center.x + u * 13.5, center.y + Math.cos(u * Math.PI * 0.5) * 0.65, center.z);
        tmpVel.set(0, 0.05, 0);
        spawnParticle(p, tmpVel, i % 2 === 0 ? colPale : colGold, 3.8 + Math.random() * 0.4, 9.5, 0.85, 0.02, 1, 1.0);
      }
      // 首波倾泻超长丝滑瀑布帘（kind=3.0，0.52s 弯曲长丝！）
      for (let i = 0; i < 160; i++) {
        const u = (i / 160) * 2 - 1;
        const p = new THREE.Vector3(
          center.x + u * 13.5 + (Math.random() - 0.5) * 0.5,
          center.y + Math.cos(u * Math.PI * 0.5) * 0.65,
          center.z + (Math.random() - 0.5) * 1.4
        );
        tmpVel.set(u * 0.55, -1.8 - Math.random() * 2.0, (Math.random() - 0.5) * 0.4);
        const col = i % 5 === 0 ? colAmber : i % 4 === 0 ? colPale : colGold;
        spawnParticle(p, tmpVel, col, 3.8 + Math.random() * 1.1, 6.8, 0.982, 2.25, i % 6 === 0 ? 1 : 0, 3.0, colBronze);
      }
      const anchors = [];
      for (let i = 0; i < 60; i++) {
        const u = (i / 59) * 2 - 1;
        anchors.push(new THREE.Vector3(center.x + u * 13.4, center.y + Math.cos(u * Math.PI * 0.5) * 0.6, center.z + (Math.random() - 0.5) * 1.2));
      }
      treeStreams.push({
        anchors,
        age: 0,
        duration: 4.2,
        rate: 120,
        fallMin: 2.2,
        fallMax: 4.8,
        size: 6.4,
        kind: 3.0,
        life: 3.2,
        endColor: 0x8c3c0c,
        colors: [0xfff8de, 0xffd258, 0xff9b32],
      });
      triggerFlash(center, 0xfff0c0, 12, 6.5, 0.38, false, 0.52);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1O. 日本神奈川 · 镰仓花火大会「水中花火」：贴水面炸开 180° 孔雀开屏半圆扇面 + 精准冰面镜像倒影！
    if (fwSpec.style === 'japan_kamakura_ice') {
      const colPale = new THREE.Color(0xffffff);
      const colIce = new THREE.Color(0x9ce2ff);
      const colCyan = new THREE.Color(0x38c8ff);
      const colGold = new THREE.Color(0xffd86b);
      const colDeep = new THREE.Color(0x2868cc);
      const waterY = center.y - 1.6;
      const fanOrigin = new THREE.Vector3(center.x, waterY, center.z);
      // 向上 180° 立体半圆孔雀开屏（外层金白、中层冰蓝、内芯纯白，全带长流光丝！）
      for (let i = 0; i < 150; i++) {
        const az = (i / 149) * Math.PI; // 0 .. PI 上半圆扇面
        const depthTilt = (Math.random() - 0.5) * 0.55;
        const layer = i % 3;
        const sp = layer === 0 ? 10.2 + Math.random() * 1.6 : layer === 1 ? 7.4 + Math.random() * 1.2 : 4.6 + Math.random() * 0.9;
        const vx = Math.cos(az) * sp;
        const vy = Math.sin(az) * sp * 0.92;
        const vz = Math.sin(depthTilt) * sp * 0.42;
        const col = layer === 0 ? colGold : layer === 1 ? colCyan : colPale;
        tmpVel.copy(tmpRight).multiplyScalar(vx).addScaledVector(tmpUp, vy).addScaledVector(tmpFwd, vz);
        spawnParticle(fanOrigin, tmpVel, col, 3.0 + Math.random() * 0.65, 7.6, 0.958, 2.0, i % 6 === 0 ? 1 : 0, 2.0, colDeep);
        // 精准下方水面镜像倒影扇面（纵向压扁 + 冰蓝波纹柔光）
        if (i % 2 === 0) {
          tmpVel.copy(tmpRight).multiplyScalar(vx * 0.96).addScaledVector(tmpUp, -vy * 0.48).addScaledVector(tmpFwd, vz * 0.6);
          spawnParticle(
            new THREE.Vector3(fanOrigin.x, waterY - 0.15, fanOrigin.z),
            tmpVel,
            layer === 0 ? colIce : colPale,
            2.4 + Math.random() * 0.5,
            8.4,
            0.952,
            0.6,
            0,
            2.0,
            colDeep
          );
        }
      }
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Vector3(center.x + (Math.random() - 0.5) * 9.5, waterY, center.z + (Math.random() - 0.5) * 2.5);
        spawnCloudPuff(p, new THREE.Vector3(0, 0.12, 0), 0x62d4ff, 2.8, 7.8, 3.0, 0.14);
      }
      triggerFlash(fanOrigin, 0xbef2ff, 10, 5.5, 0.34, false, 0.58);
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 1P. 日本山口 · 关门海峡花火大会「双重光影」：两岸对称 3D 双色牡丹 + 中央压轴超大号双芯锦冠巨菊
    if (fwSpec.style === 'japan_kanmon_dual') {
      const colPale = new THREE.Color(0xffffff);
      const colGold = new THREE.Color(0xffd166);
      const colCyan = new THREE.Color(0x52e0ff);
      const colRose = new THREE.Color(0xff6b9d);
      const colBronze = new THREE.Color(0x9c4814);
      const isCenterFinale = Math.abs(center.x) < 1.5 && center.y > 17.5;
      if (isCenterFinale) {
        // 中央压轴大号双芯锦冠巨菊
        spawnFibSphere(center, 180, 10.2, 12.2, (i) => (i % 4 === 0 ? colPale : colGold), 4.0, 0.85, 8.4, 0.962, 2.1, 5, 2.0, colBronze);
        spawnFibSphere(center, 72, 5.2, 6.6, (i) => (i % 2 === 0 ? colCyan : colRose), 2.5, 0.55, 7.6, 0.95, 1.5, 3, 2.0, colPale);
        triggerFlash(center, 0xfff2e0, 12, 7.5, 0.38, false, 0.62);
      } else {
        spawnFibSphere(
          center,
          84,
          6.0,
          8.2,
          (i) => (i % 5 === 0 ? colCyan : i % 3 === 0 ? colRose : i % 6 === 0 ? colPale : colGold),
          2.9,
          0.68,
          7.8,
          0.958,
          1.95,
          5,
          2.0,
          colBronze
        );
        triggerFlash(center, 0xfff2f6, 8.2, 4.8, 0.30, false, 0.48);
      }
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 2. 中国浏阳 · 天空之门蓝色流星雨（下调高度确保发光拱顶完整入画 + 倾泻全屏克莱因蓝流星大瀑布！）
    if (fwSpec.style === 'liuyang_blue_meteor') {
      const gateCenter = new THREE.Vector3(0, 15.2, -30.5);
      triggerFlash(gateCenter, 0x22b8ff, 22, 12, 0.64, false, 0.62);
      const colGateGold = new THREE.Color(0xfff0b8);
      const colGateBlue = new THREE.Color(0x52e0ff);

      // 巨型「天空之门」无人机发光拱门边框（拱顶稳稳落在屏幕上沿留白内，完整展示！）
      const gw = 11.2;
      const gh = 4.0;
      // 顶部横梁（左右铺满密集门框光点）
      for (let i = 0; i <= 90; i++) {
        const fx = (i / 90 - 0.5) * 2.0 * gw;
        const archLift = Math.cos((fx / gw) * Math.PI * 0.5) * 1.1;
        const p = gateCenter.clone().add(new THREE.Vector3(fx, gh + archLift, 0));
        tmpVel.set(0, 0.05, 0);
        spawnParticle(p, tmpVel, i % 2 === 0 ? colGateGold : colGateBlue, 4.7 + Math.random() * 0.4, 9.8, 0.82, 0.01, i % 5 === 0 ? 1 : 0, 1.0);
      }
      // 左右两条巍峨垂直光柱
      [-gw, gw].forEach((gx) => {
        for (let j = 0; j <= 42; j++) {
          const fy = -gh + (j / 42) * (gh * 2.0);
          const p = gateCenter.clone().add(new THREE.Vector3(gx, fy, 0));
          tmpVel.set(0, 0.03, 0);
          spawnParticle(p, tmpVel, j % 2 === 0 ? colGateBlue : colGateGold, 4.7 + Math.random() * 0.4, 9.2, 0.82, 0.01, j % 4 === 0 ? 1 : 0, 1.0);
        }
      });

      // 从整道天空之门门楣倾泻持续 3.4 秒的「克莱因蓝流星雨大瀑布」！
      meteorStreams.push({
        center: gateCenter.clone(),
        halfW: gw * 0.96,
        topY: gateCenter.y + gh,
        age: 0,
        duration: 3.4,
        colors: [0x0074ff, 0x26c8ff, 0x8cf2ff, 0xffffff],
      });
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 3. 日本片贝/鸿巢 · 世界之最四尺玉（Yonshakudama）
    // 真实构造：一颗四尺玉壳里装着几千颗「星」，分层排布、逐层延时引爆——
    // 所以它是「中心先炸开，星飞出去，到周边再各自破裂」的多重同心巨菊，
    // 而不是一次全开。这里用破裂星（kind=4）复现这个层次。
    if (fwSpec.style === 'mega_yonshakudama') {
      triggerFlash(center, 0xfff0a8, 30, 16, 0.8);
      spawnPyroSmoke(center, 0xffaa68, 15.0, 0.15);
      const endColors = [0xff5480, 0x3ce4ff, 0xffe066, 0xffffff, 0xffb848].map((h) => new THREE.Color(h));

      // 五重同心菊：外层星飞得更远、炸得更晚（中心 → 周边逐层亮起）
      const shells = [
        { count: 300, speed: 30.0, size: 14.5, life: 4.6, colIdx: 0, grav: 2.4, kind: 2.0 },
        { count: 240, speed: 22.5, size: 13.0, life: 4.2, colIdx: 1, grav: 2.2, kind: 0.0 },
        { count: 190, speed: 16.0, size: 12.0, life: 3.8, colIdx: 2, grav: 2.0, kind: 0.0 },
        { count: 150, speed: 10.5, size: 11.0, life: 3.4, colIdx: 3, grav: 1.8, kind: 0.0 },
        { count: 110, speed: 5.5, size: 10.0, life: 3.0, colIdx: 4, grav: 1.5, kind: 0.0 },
      ];
      shells.forEach((sh, si) => {
        for (let i = 0; i < sh.count; i++) {
          const u = Math.random() * Math.PI * 2;
          const v = Math.acos(2 * Math.random() - 1);
          const sp = sh.speed * (0.9 + Math.random() * 0.22);
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.25, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.72);
          // 每颗星飞到自己的半径（约 1.05 秒，受空气阻力决定）后炸开一小簇火花
          const breakAt = 1.05 / sh.life + Math.random() * 0.045;
          spawnParticle(
            center,
            tmpVel,
            palette[sh.colIdx],
            sh.life + Math.random() * 0.8,
            sh.size,
            0.958,
            sh.grav,
            si === 0 || si === 4 ? 1 : 0,
            4,
            endColors[si],
            breakAt
          );
        }
      });

      // 芯：中心那颗炽白小球，最后也破一下
      for (let i = 0; i < 220; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const sp = 3.6 + Math.random() * 2.6;
        tmpVel.set(Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp);
        spawnParticle(center, tmpVel, new THREE.Color(0xfff8e6), 1.6 + Math.random() * 0.7, 9.5, 0.94, 1.4, 0, 0, endColors[0], 0.55);
      }
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 4. 日本鸿巢 · 鳳凰乱舞（鸿巢「鳳凰乱舞」：五连发，五发几乎同时绽开拼成凤凰的翅、首与尾，锦火噼啪作响）
    if (fwSpec.style === 'mega_phoenix_dance') {
      triggerFlash(center, 0xffaa38, 26, 14);
      // 五连发由发射端完成（launchFirework 里已排好五发：左翼 → 右翼 → 凤首 → 双尾，
      // 间隔 0.14 秒），这里只负责每一发自身的锦火核心，别再叠第二层齐射。
      // 主体：狂舞的锦火核心（密集、短促、噼啪）
      const arms = 18;
      const perArm = 8;
      for (let b = 0; b < arms; b++) {
        const u = (b / arms) * Math.PI * 2 + Math.random() * 0.2;
        const v = Math.acos(1 - 2 * ((b + 0.5) / arms));
        const baseSp = 13.5 + Math.random() * 6.0;
        for (let k = 0; k < perArm; k++) {
          const sp = baseSp * (0.28 + (k / perArm) * 0.85);
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.34, Math.cos(v) * sp + 2.0, Math.sin(v) * Math.sin(u) * sp * 0.72);
          spawnParticle(center, tmpVel, pick(b + k), 2.6 + Math.random() * 1.1, k === perArm - 1 ? 15.0 : 10.5, 0.954, 3.0, k % 2, 2.0);
        }
      }
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 5. 韩国首尔 · 汉江世界烟花节（压轴是横贯江面的「黄金瀑布」：几万发金菊同时炸开、垂柳雨帘般落下）
    if (fwSpec.style === 'mega_seoul') {
      triggerFlash(center, 0xffd258, 26, 13);
      // 主菊：金白大球
      for (let i = 0; i < 460; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const sp = (i % 3 === 0 ? 24.5 : i % 3 === 1 ? 16.5 : 9.5) * (0.85 + Math.random() * 0.3);
        tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.38, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.78);
        spawnParticle(center, tmpVel, palette[i % 4 === 0 ? 3 : 0], 4.0 + Math.random() * 1.3, 15.5, 0.958, 2.4, i % 3 === 0 ? 1 : 0, 2.0);
      }
      // 黄金瀑布：从高处整片倾泻而下的金丝帘幕（宽、长、重力大）
      for (let i = 0; i < 760; i++) {
        const p = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 72, 13 + (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9));
        tmpVel.set((Math.random() - 0.5) * 1.8, 0.6 + Math.random() * 1.6, (Math.random() - 0.5) * 1.4);
        spawnParticle(p, tmpVel, palette[i % 3 === 0 ? 3 : 0], 5.0 + Math.random() * 1.6, 12.8, 0.966, 3.6, i % 6 === 0 ? 1 : 0, 3.0);
      }
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 6. 美国纽约 · 梅西独立日（Macy's 4th of July：白星铺满夜空，红蓝是芯不是瓣——
    // 层层叠叠的「星条旗」配色，最后一齐射满全屏）
    if (fwSpec.style === 'mega_macys') {
      triggerFlash(center, 0xffffff, 26, 14);
      const white = new THREE.Color(0xfdfdff);
      const red = new THREE.Color(0xff2e4c);
      const blue = new THREE.Color(0x2c82ff);
      // 外层：密密的白星（细锦丝，参考千轮金冠的观感）
      for (let i = 0; i < 700; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const sp = (i % 2 === 0 ? 18.5 : 13.5) * (0.85 + Math.random() * 0.3);
        tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.3, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.72);
        spawnParticle(center, tmpVel, white, 4.4 + Math.random() * 1.2, 13.5, 0.952, 3.2, i % 5 === 0 ? 1 : 0, 2.0);
      }
      // 中层：红蓝星条（离外层更近，别拉得太开）
      for (let i = 0; i < 420; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const sp = 15.0 * (0.85 + Math.random() * 0.28);
        tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.24, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.72);
        spawnParticle(center, tmpVel, i % 2 === 0 ? red : blue, 3.8 + Math.random() * 1.1, 12.0, 0.952, 2.8, i % 4 === 0 ? 1 : 0, 2.0);
      }
      // 芯：白炽小球（红蓝在芯上）
      for (let i = 0; i < 240; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const sp = 5.4 * (0.85 + Math.random() * 0.3);
        tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.2, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.7);
        spawnParticle(center, tmpVel, i % 3 === 0 ? red : i % 3 === 1 ? blue : white, 2.4 + Math.random() * 0.8, 12.0, 0.95, 1.6, 0, 0.0);
      }
      // 一齐射满全屏的小星群
      for (let s = 0; s < 12; s++) {
        const ang = (s / 12) * Math.PI * 2;
        const rad = 13 + Math.random() * 8;
        const subPos = center.clone().add(new THREE.Vector3(Math.cos(ang) * rad * 1.3, Math.sin(ang) * rad * 0.7, (Math.random() - 0.5) * 3));
        subBursts.push({ delay: 0.35 + Math.random() * 0.45, pos: subPos, colors: [0xffffff, 0xff2e4c, 0x2c82ff], count: 46, speed: 8.4, strobe: 1 });
      }
      if (typeof onBurst === 'function') onBurst(fwSpec);
      return;
    }

    // 7. 其他经典满屏巨幕（长冈黄金凤凰瀑布 / 悉尼彩虹巨幕 / 迪拜满天星 / 浏阳七彩祥云 / 巴黎巨幕爱心）
    if (fwSpec.style === 'mega_phoenix') {
      // 长冈「復興祈願花火鳳凰」：压轴的一整排同高烟花沿信浓川铺开约 2 公里，
      // 层层叠叠铺满夜空，再落下一片金色垂柳。所以每一发都是中等大小的金菊，
      // 连成一条横贯天空的金线，而不是一颗孤零零的大球。
      const shellIdx = fwSpec.shellIdx ?? 0;
      triggerFlash(center, 0xffd86b, 16, 9);
      const branches = 22;
      const perBranch = 8;
      for (let b = 0; b < branches; b++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const baseSp = 12.5 + Math.random() * 4.0;
        for (let k = 0; k < perBranch; k++) {
          const sp = baseSp * (0.22 + (k / perBranch) * 0.9);
          // 压扁成横向铺开；不给向上的速度，免得高处留残粒
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.95, Math.cos(v) * sp * 0.34, Math.sin(v) * Math.sin(u) * sp * 0.85);
          spawnParticle(center, tmpVel, pick(k), 5.0 + Math.random() * 1.3, 13.5, 0.955, 4.2, k % 4 === 0 ? 1 : 0, 3.0);
        }
      }
      // 金色垂柳瀑：只由中间那一发带下来（整片金雨，而不是每一发都下一场）
      if (shellIdx === 6) {
        for (let i = 0; i < 520; i++) {
          const p = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 62, 6 + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6));
          tmpVel.set((Math.random() - 0.5) * 1.6, 0.9 + Math.random() * 1.4, (Math.random() - 0.5) * 1.2);
          spawnParticle(p, tmpVel, pick(i), 5.4 + Math.random() * 1.6, 12.5, 0.965, 3.6, i % 5 === 0 ? 1 : 0, 3.0);
        }
      }
    } else if (fwSpec.style === 'mega_sydney') {
      // 悉尼跨年（海港大桥）：一层层多彩巨菊 + 金色垂柳，末段满屏齐射
      triggerFlash(center, 0x7ce6ff, 28, 14);
      [
        { count: 320, speed: 22.5, size: 16.5, life: 4.7, grav: 2.6 },
        { count: 250, speed: 15.0, size: 14.5, life: 4.2, grav: 2.4 },
        { count: 190, speed: 8.5, size: 13.0, life: 3.6, grav: 2.0 },
      ].forEach((lg, li) => {
        for (let i = 0; i < lg.count; i++) {
          const u = Math.random() * Math.PI * 2;
          const v = Math.acos(2 * Math.random() - 1);
          const sp = lg.speed * (0.85 + Math.random() * 0.3);
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.28, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.78);
          spawnParticle(center, tmpVel, pick(i + li), lg.life + Math.random() * 0.9, lg.size, 0.956, lg.grav, li === 2 ? 1 : 0, 0.0);
        }
      });
      // 金色垂柳：海港大桥烟花末尾标志性的金雨
      for (let i = 0; i < 420; i++) {
        const p = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 52, 10 + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 7));
        tmpVel.set((Math.random() - 0.5) * 1.7, 0.8 + Math.random() * 1.5, (Math.random() - 0.5) * 1.3);
        spawnParticle(p, tmpVel, new THREE.Color(0xffc857), 6.2 + Math.random() * 1.8, 12.0, 0.966, 3.8, i % 6 === 0 ? 1 : 0, 3.0);
      }
      for (let s = 0; s < 14; s++) {
        const ang = (s / 14) * Math.PI * 2;
        const rad = 11 + Math.random() * 9;
        const subPos = center.clone().add(new THREE.Vector3(Math.cos(ang) * rad * 1.3, Math.sin(ang) * rad * 0.72, (Math.random() - 0.5) * 4));
        subBursts.push({ delay: 0.42 + Math.random() * 0.52, pos: subPos, colors: [fwSpec.colors[s % fwSpec.colors.length], 0xffffff], count: 46, speed: 8.2, strobe: 1 });
      }
    } else if (fwSpec.style === 'mega_dubai') {
      // 迪拜跨年（哈利法塔）：标志是「满天星」——大金花之后整片金色星尘从天而降
      triggerFlash(center, 0xffdf70, 26, 13);
      const gold = new THREE.Color(0xffcf45);
      const goldPale = new THREE.Color(0xfff0c0);
      for (let f = 0; f < 36; f++) {
        const u = (f / 36) * Math.PI * 2;
        const v = Math.acos(1 - 2 * ((f + 0.5) / 36));
        for (let k = 0; k < 13; k++) {
          const sp = (6.5 + k * 1.45) * (0.9 + Math.random() * 0.2);
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.35, Math.cos(v) * sp + 2.2, Math.sin(v) * Math.sin(u) * sp * 0.72);
          spawnParticle(center, tmpVel, k % 3 === 0 ? goldPale : gold, 3.9 + Math.random() * 1.1, k > 9 ? 17.5 : 12.5, 0.956, 2.9, k % 2, 2.0);
        }
      }
      // 满天星：真实是哈利法塔顶端倾泻而下的「金雨」——一道竖着的金帘挂在塔身上，
      // 受重力一路下坠、越落越暗、拖着长尾，所以范围要窄、起点要高、下坠要久。
      for (let i = 0; i < 1500; i++) {
        const p = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 15, 12 + Math.random() * 20, (Math.random() - 0.5) * 6));
        tmpVel.set((Math.random() - 0.5) * 1.8, -2.6 - Math.random() * 4.2, (Math.random() - 0.5) * 1.2);
        spawnParticle(p, tmpVel, i % 4 === 0 ? goldPale : gold, 4.6 + Math.random() * 1.8, 9.0, 0.972, 2.1, i % 13 === 0 ? 1 : 0, 3.0);
      }
    } else if (fwSpec.style === 'mega_liuyang') {
      // 浏阳「七彩祥云」：真实产品是「彩烟 + 白闪」复合技术——高空绽出云雾状造型，
      // 色彩渐变柔和、层次丰富，像瑞云从天而降缓缓飘荡；云里再闪白闪（不是彩色星点）。
      triggerFlash(new THREE.Vector3(0, 16.5, -31), 0xff82c8, 30, 14, 0.8);
      const sevenColors = [0xff2e7a, 0xff6e30, 0xffd83d, 0x2cf08e, 0x26c8ff, 0x9e52ff, 0xff68d6];
      const arcCount = 7;
      for (let idx = 0; idx < arcCount; idx++) {
        const frac = (idx / (arcCount - 1) - 0.5) * 2.0; // -1..1
        const cx = frac * 20.5;
        const cy = 15.4 + Math.cos(frac * Math.PI * 0.5) * 4.2;
        const cz = -31.5 + Math.abs(frac) * 2.0;
        const cHex = sevenColors[idx];

        // 云团：数量少一点、体积大一点、浓一点，才看得出是一朵一朵的烟云而不是一条色带
        for (let p = 0; p < 9; p++) {
          const pos = new THREE.Vector3(
            cx + (Math.random() - 0.5) * 7.2,
            cy + (Math.random() - 0.5) * 4.6,
            cz + (Math.random() - 0.5) * 3.0
          );
          const vel = new THREE.Vector3(
            frac * 1.1 + (Math.random() - 0.5) * 0.9,
            0.16 + Math.random() * 0.34,
            (Math.random() - 0.5) * 0.3
          );
          spawnCloudPuff(pos, vel, cHex, 3.4 + Math.random() * 2.2, 19.0 + Math.random() * 7.0, 7.4 + Math.random() * 1.8, 0.40);
        }

        // 云中白闪：真实祥云里的「雨滴白闪」，是白色不是彩色
        const colWhite = new THREE.Color(0xfff8e6);
        for (let k = 0; k < 34; k++) {
          const u = Math.random() * Math.PI * 2;
          const v = Math.acos(2 * Math.random() - 1);
          const sp = 3.0 + Math.random() * 5.4;
          const origin = new THREE.Vector3(cx, cy, cz);
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp * 0.72, Math.sin(v) * Math.sin(u) * sp * 0.5);
          spawnParticle(origin, tmpVel, colWhite, 3.2 + Math.random() * 1.1, 10.5, 0.945, 0.85, 1, 1.0);
        }
      }
    } else {
      triggerFlash(center, 0xff68a8, 24, 11);
      [1.0, 0.68].forEach((scale, layerIdx) => {
        const n = layerIdx === 0 ? 220 : 140;
        for (let i = 0; i < n; i++) {
          const t = (i / n) * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(t), 3) * 0.88 * scale;
          const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.88 * scale;
          tmpVel
            .copy(tmpRight)
            .multiplyScalar(hx + (Math.random() - 0.5) * 0.65)
            .addScaledVector(tmpUp, hy + (Math.random() - 0.5) * 0.65)
            .addScaledVector(tmpFwd, (Math.random() - 0.5) * 1.8);
          spawnParticle(center, tmpVel, palette[layerIdx], 3.5 + Math.random() * 0.9, 15.5, 0.925, 0.85, 1, 1.0);
        }
      });
      for (let i = 0; i < 220; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const sp = 10 + Math.random() * 14;
        tmpVel.set(Math.sin(v) * Math.cos(u) * sp * 1.35, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp * 0.7);
        spawnParticle(center, tmpVel, palette[2], 3.4 + Math.random() * 1.2, 12.5, 0.955, 1.8, 1, 0.0);
      }
    }

    if (typeof onBurst === 'function') onBurst(fwSpec);
  };

  // 3. 自动燃放调度器 + 用户配置
  const config = {
    type: 'all',        // 'all' | 'cute' | 'china' | 'world' | 具体 id
    frequency: 'medium',
    onAutoBurst: null,
  };

  const getFreqSpec = () =>
    FIREWORK_FREQUENCIES.find((f) => f.id === config.frequency) || FIREWORK_FREQUENCIES[2];

  const pickFireworkSpec = (explicitId = null) => {
    const key = explicitId || config.type;
    if (key === 'all') {
      return FIREWORK_CATALOG[Math.floor(Math.random() * FIREWORK_CATALOG.length)];
    }
    if (key === 'cute' || key === 'china' || key === 'world') {
      const pool = FIREWORK_CATALOG.filter((f) => f.category === key);
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return FIREWORK_CATALOG.find((f) => f.id === key) || FIREWORK_CATALOG[0];
  };

  const senrin = createSenrin(root, triggerFlash, triggerSkyWash, spawnPyroSmoke);
  let senrinSide = -1;
  const rockets = [];
  let autoCooldown = 2.2;

  const launchFirework = ({ typeId = null, onBurst = null } = {}) => {
    const fwSpec = pickFireworkSpec(typeId);
    const cb = onBurst || config.onAutoBurst;

    // 满屏多发齐射：日本长冈黄金凤凰（3发横跨天际） / 鸿巢鳳凰乱舞（5发极速狂舞连射！） / 美国梅西独立日（3发红白蓝驳船齐射）
    if (fwSpec.style === 'mega_phoenix') {
      // 长岡「復興祈願花火鳳凰」：一整排同高烟花沿信浓川铺开约 2 公里，
      // 几乎同时绽开，连成一条横贯天空的金线（金雨由中间那一发带下来）。
      const xs = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];
      xs.forEach((tx, idx) => {
        const start = new THREE.Vector3(tx + (Math.random() - 0.5) * 2.0, 8.0, -35);
        const target = new THREE.Vector3(tx, 15.2 + Math.random() * 0.4, -31.5);
        rockets.push({
          start,
          target,
          age: -idx * 0.055,
          duration: 0.9 + Math.random() * 0.16,
          fwSpec: { ...fwSpec, shellIdx: idx },
          onBurst: idx === 6 ? cb : null,
        });
      });
      return fwSpec;
    }

    if (fwSpec.style === 'mega_phoenix_dance') {
      // 鴻巣「鳳凰乱舞」是压轴的连发：连续发射尺玉以上的大型烟花，
      // 横铺一整片荒川河川敷，靠连发的密度拼出凤凰的翅与身。
      const xs = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];
      xs.forEach((tx, idx) => {
        const start = new THREE.Vector3(tx + (Math.random() - 0.5) * 2.0, 9.0, -36);
        const target = new THREE.Vector3(tx, 15.0 + (idx % 2) * 1.2 + Math.random() * 1.0, -31.5);
        rockets.push({ start, target, age: -idx * 0.075, duration: 0.86 + Math.random() * 0.18, fwSpec, onBurst: idx % 3 === 0 ? cb : null });
      });
      return fwSpec;
    }

    if (fwSpec.style === 'mega_macys') {
      const xs = [-15, 0, 15];
      xs.forEach((tx, idx) => {
        const start = new THREE.Vector3(tx, 9.5, -34);
        const target = new THREE.Vector3(tx, 16.6 + (idx === 1 ? 2.2 : 0.4), -31);
        rockets.push({ start, target, age: -idx * 0.12, duration: 0.84, fwSpec, onBurst: idx === 1 ? cb : null });
      });
      return fwSpec;
    }

    // 大曲「大会提供花火」：沿一条横线排成一列，依次升空的长排连发
    if (fwSpec.style === 'japan_ogiri_enshatsu') {
      const n = 11;
      const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const tx = (u - 0.5) * 24.0;
        const ty = 18.0 + Math.sin(u * Math.PI) * 1.2;
        rockets.push({
          start: new THREE.Vector3(tx + (Math.random() - 0.5) * 1.0, Math.min(11.5, anchor.y), -30.5),
          target: new THREE.Vector3(tx, ty, -30.5),
          age: -i * 0.13,
          duration: 0.9 + Math.random() * 0.2,
          fwSpec,
          onBurst: i === 0 ? cb : null,
        });
      }
      return fwSpec;
    }

    // 土浦「光之瀑布」：近乎每分钟百发的密集连射，从高处一路铺满
    if (fwSpec.style === 'japan_tsuchiura_lightfall') {
      const n = 22;
      const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const tx = (u - 0.5) * 22.0 + (Math.random() - 0.5) * 1.6;
        const ty = 17.6 + Math.sin(u * Math.PI) * 2.4 + (Math.random() - 0.5) * 1.2;
        rockets.push({
          start: new THREE.Vector3(tx + (Math.random() - 0.5) * 1.2, Math.min(11.5, anchor.y), -30.5),
          target: new THREE.Vector3(tx, ty, -30.5),
          age: -i * 0.075,
          duration: 0.88 + Math.random() * 0.18,
          fwSpec,
          onBurst: i === 0 ? cb : null,
        });
      }
      return fwSpec;
    }

    // 阅兵式礼花弹矩阵：三行五列同时齐射，规则点阵直上直落
    if (fwSpec.style === 'china_national_matrix') {
      const cols = 5;
      const rows = 3;
      const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const tx = (c - (cols - 1) / 2) * 5.6 + (r - 1) * 0.7;
          const ty = 16.6 + r * 1.9;
          rockets.push({
            start: new THREE.Vector3(tx + (Math.random() - 0.5) * 0.6, Math.min(11.5, anchor.y), -30.5),
            target: new THREE.Vector3(tx, ty, -30.5),
            age: 0,
            duration: 0.92 + Math.random() * 0.16,
            fwSpec,
            onBurst: r === 0 && c === 0 ? cb : null,
          });
        }
      }
      return fwSpec;
    }

    // 维港两岸：左右两岸对称同时绽放
    if (fwSpec.style === 'hk_victoria_harbour') {
      const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 6; i++) {
          const u = i / 5;
          const tx = side * (9.0 + u * 7.0);
          const ty = 15.6 + u * 2.8 + (Math.random() - 0.5) * 0.6;
          rockets.push({
            start: new THREE.Vector3(tx + (Math.random() - 0.5) * 1.0, Math.min(11.5, anchor.y), -30.5),
            target: new THREE.Vector3(tx, ty, -30.5),
            age: -i * 0.11,
            duration: 0.9 + Math.random() * 0.2,
            fwSpec,
            onBurst: side === -1 && i === 0 ? cb : null,
          });
        }
      }
      return fwSpec;
    }

    // 诹访湖「水上星雷」：贴着湖面一字排开的小型爆花
    if (fwSpec.style === 'japan_suwa_lake_stars') {
      const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
      for (let i = 0; i < 5; i++) {
        const u = i / 4;
        const tx = (u - 0.5) * 26.0;
        const ty = 13.6 + Math.sin(u * Math.PI) * 1.4;
        rockets.push({
          start: new THREE.Vector3(tx + (Math.random() - 0.5) * 0.8, Math.min(11.5, anchor.y), -30.5),
          target: new THREE.Vector3(tx, ty, -30.5),
          age: -i * 0.13,
          duration: 0.9 + Math.random() * 0.2,
          fwSpec,
          onBurst: i === 0 ? cb : null,
        });
      }
      return fwSpec;
    }

    // 关门海峡「双重光影」：两岸同时绽放 + 中央巨菊
    if (fwSpec.style === 'japan_kanmon_dual') {
      const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 5; i++) {
          const u = i / 4;
          const tx = side * (8.4 + u * 7.2);
          const ty = 15.4 + u * 2.8 + (Math.random() - 0.5) * 0.6;
          rockets.push({
            start: new THREE.Vector3(tx + (Math.random() - 0.5) * 0.9, Math.min(11.5, anchor.y), -30.5),
            target: new THREE.Vector3(tx, ty, -30.5),
            age: -i * 0.1,
            duration: 0.9 + Math.random() * 0.2,
            fwSpec,
            onBurst: side === -1 && i === 0 ? cb : null,
          });
        }
      }
      rockets.push({
        start: new THREE.Vector3(0, Math.min(11.5, anchor.y), -30.5),
        target: new THREE.Vector3(0, 18.4, -30.5),
        age: -0.62,
        duration: 0.95,
        fwSpec,
        onBurst: null,
      });
      return fwSpec;
    }

    if (isSenrin(fwSpec.style)) {
      // 手动预览优先，避免上次的自动倒计时紧接着覆盖主爆。
      const emerald = fwSpec.style === 'mega_emerald_cluster';
      if (onBurst && config.frequency !== 'off') {
        autoCooldown = Math.max(getFreqSpec().min, emerald ? 5 : 0);
      }
      if (emerald) {
        // 翠闪千轮发两发：第一发从左上角升空炸开，满天菊铺左半边；
        // 第二发从画面中央升空、往右边飞，爆照覆盖右侧区域。
        rockets.push({ ...planEmerald(camera), age: 0, duration: 1.28, fwSpec, onBurst: cb });
        rockets.push({
          ...planEmeraldRight(camera),
          age: -0.35,
          duration: 1.28,
          fwSpec,
          onBurst: null,
          emeraldRight: true,
        });
        return fwSpec;
      }
      const plan = planSenrin(camera, senrinSide);
      senrinSide *= -1;
      rockets.push({ ...plan, age: 0, duration: 1.28, fwSpec, onBurst: cb });
      return fwSpec;
    }

    if (fwSpec.style === 'mega_yonshakudama') {
      const start = new THREE.Vector3((Math.random() - 0.5) * 4, 10.0, -37);
      const target = new THREE.Vector3((Math.random() - 0.5) * 4.0, 17.8, -32.5);
      rockets.push({ start, target, age: 0, duration: 1.12, fwSpec, onBurst: cb });
      return fwSpec;
    }

    // 萌系造型 & 浏阳蓝色凤凰 / 生命之树：精准落位于圣诞树左右开阔夜空，完整清晰不裁切
    let targetX;
    let targetY;
    let targetZ;
    if (fwSpec.category === 'cute') {
      const side = Math.random() < 0.5 ? -1 : 1;
      targetX = side * (9.2 + Math.random() * 3.8);
      targetY = 14.8 + Math.random() * 1.6;
      targetZ = -25.5 - Math.random() * 2.5;
    } else if (fwSpec.style === 'liuyang_life_tree') {
      // 生命之树要完整落在画面两侧的开阔夜空里：正中央被圣诞树挡住，树干会在白色树上
      // 被加色混合吃掉；左右两侧的暗天空才能看清「绿树冠 + 橙金放射树干」整棵树形。
      const side = Math.random() < 0.5 ? -1 : 1;
      targetX = side * (11.5 + Math.random() * 4.0);
      targetY = 16.6 + (Math.random() - 0.5) * 0.8;
      targetZ = -31.0 + (Math.random() - 0.5) * 1.6;
    } else if (fwSpec.style === 'china_drone_life_tree') {
      // 无人机编队：整棵编队树很宽，放到画面两侧居中，避开中央圣诞树
      const side = Math.random() < 0.5 ? -1 : 1;
      targetX = side * (14.0 + Math.random() * 2.5);
      targetY = 19.7 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.8 + (Math.random() - 0.5) * 1.6;
    } else if (fwSpec.style === 'liuyang_blue_phoenix') {
      const side = Math.random() < 0.5 ? -1 : 1;
      targetX = side * (8.8 + Math.random() * 4.5);
      targetY = 15.8 + Math.random() * 1.8;
      targetZ = -28.0 - Math.random() * 2.5;
    } else {
      targetX = (Math.random() - 0.5) * 18.0;
      targetY = 16.5 + Math.random() * 2.2;
      targetZ = -30.5 - Math.random() * 3.5;
    }

    // 新增款式各自的落位（放在原落点链之后，避免被其 else 覆盖）
    if (fwSpec.style === 'japan_torii_gate') {
      const sd = Math.random() < 0.5 ? -1 : 1;
      targetX = sd * (13.5 + Math.random() * 2.0);
      targetY = 18.5 + (Math.random() - 0.5) * 0.6;
      targetZ = -30.8 + (Math.random() - 0.5) * 1.2;
    } else if (fwSpec.style === 'australia_balloon') {
      const sd = Math.random() < 0.5 ? -1 : 1;
      targetX = sd * (11.5 + Math.random() * 2.4);
      targetY = 9.4 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.6 + (Math.random() - 0.5) * 1.4;
    } else if (fwSpec.style === 'japan_sumida_giant') {
      const sd = Math.random() < 0.5 ? -1 : 1;
      targetX = sd * (12.0 + Math.random() * 2.6);
      targetY = 17.4 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.8 + (Math.random() - 0.5) * 1.4;
    } else if (fwSpec.style === 'japan_suwa_lake_stars') {
      targetX = 0;
      targetY = 13.6;
      targetZ = -30.5;
    } else if (fwSpec.style === 'japan_adachi_gold') {
      const sd = Math.random() < 0.5 ? -1 : 1;
      targetX = sd * (9.5 + Math.random() * 2.4);
      targetY = 16.6 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.8 + (Math.random() - 0.5) * 1.4;
    } else if (fwSpec.style === 'japan_atami_niagara') {
      const sd = Math.random() < 0.5 ? -1 : 1;
      targetX = sd * (6.5 + Math.random() * 2.0);
      targetY = 17.6 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.8 + (Math.random() - 0.5) * 1.2;
    } else if (fwSpec.style === 'japan_kamakura_ice') {
      const sd = Math.random() < 0.5 ? -1 : 1;
      targetX = sd * (11.5 + Math.random() * 2.4);
      targetY = 13.6 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.6 + (Math.random() - 0.5) * 1.4;
    } else if (fwSpec.style === 'japan_kanmon_dual') {
      targetX = (Math.random() - 0.5) * 4.0;
      targetY = 16.0 + (Math.random() - 0.5) * 0.8;
      targetZ = -30.8 + (Math.random() - 0.5) * 1.2;
    }

    const anchor = launchAnchors[Math.floor(Math.random() * launchAnchors.length)];
    const start = new THREE.Vector3(targetX + (Math.random() - 0.5) * 4.0, Math.min(11.5, anchor.y), targetZ - 2.0);
    rockets.push({
      start,
      target: new THREE.Vector3(targetX, targetY, targetZ),
      age: 0,
      duration: 0.85 + Math.random() * 0.28,
      fwSpec,
      onBurst: cb,
    });
    return fwSpec;
  };

  const setConfig = ({ type, frequency, onAutoBurst } = {}) => {
    if (typeof type === 'string') config.type = type;
    if (typeof frequency === 'string') {
      config.frequency = frequency;
      const spec = getFreqSpec();
      autoCooldown = frequency === 'off' ? 999999 : Math.min(autoCooldown, spec.min * 0.65);
    }
    if (typeof onAutoBurst === 'function') config.onAutoBurst = onAutoBurst;
  };

  const getConfig = () => ({ type: config.type, frequency: config.frequency });

  const rPos = new THREE.Vector3();
  const senrinEase = (p) => p * (1.68 - 0.68 * p);
  const update = (dt, elapsed, cameraPos) => {
    if (config.frequency !== 'off') {
      autoCooldown -= dt;
      if (autoCooldown <= 0) {
        launchFirework({});
        const fSpec = getFreqSpec();
        autoCooldown = fSpec.min + Math.random() * (fSpec.max - fSpec.min);
      }
    }

    // 升空火箭
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rk = rockets[i];
      rk.age += dt;
      if (rk.age < 0) continue;
      const p = Math.min(1, rk.age / rk.duration);
      const emerald = rk.fwSpec.style === 'mega_emerald_cluster';
      const senrinRocket = isSenrin(rk.fwSpec.style);
      const ease = senrinRocket ? senrinEase(p) : p * p * (3.0 - 2.0 * p);
      rPos.lerpVectors(rk.start, rk.target, ease);
      // 火箭先抬升后减速进入引爆点，避免直线匀速穿过远山。
      if (!senrinRocket) rPos.y += Math.sin(p * Math.PI) * 0.85;

      tmpCol.setHex(senrinRocket ? 0xffdb96 : (rk.fwSpec.colors[0] || 0xffe6a6));
      if (emerald && dt > 0) {
        // 按实际飞过的距离补齐亮芯，在低帧率下也能看清从左侧升空的弧光。
        const from = senrinEase(Math.max(0, (rk.age - dt) / rk.duration));
        const steps = Math.ceil(rk.start.distanceTo(rk.target) * (ease - from) / 0.105);
        tmpVel.set(0, -0.35, 0);
        for (let k = 1; k <= steps; k++) {
          rPos.lerpVectors(rk.start, rk.target, from + (ease - from) * k / steps);
          spawnParticle(rPos, tmpVel, tmpCol, 0.2, k === steps ? 18 : 10, 0.95, 1.5);
        }
      }
      for (let k = 0; k < 3; k++) {
        tmpVel.set((Math.random() - 0.5) * 0.9, -1.8 - Math.random() * 1.4, (Math.random() - 0.5) * 0.9);
        spawnParticle(rPos, tmpVel, tmpCol, 0.42, 10.5, 0.95, 1.5, 0, 1);
      }

      if (p >= 1) {
        if (senrinRocket) {
          if (emerald) {
            if (rk.emeraldRight) senrin.emeraldRight(rk);
            else senrin.emerald(rk);
          } else senrin.kamuro(rk);
          rk.onBurst?.(rk.fwSpec);
        } else {
          detonate(rk.target, rk.fwSpec, rk.onBurst, cameraPos);
        }
        rockets.splice(i, 1);
      }
    }

    // 浏阳「天空之门蓝色流星雨」持续倾泻克莱因蓝流星瀑布（从整道门楣直坠夜空！）
    for (let i = meteorStreams.length - 1; i >= 0; i--) {
      const ms = meteorStreams[i];
      ms.age += dt;
      const emitCount = Math.max(6, Math.floor(dt * 260));
      for (let k = 0; k < emitCount; k++) {
        const fx = (Math.random() - 0.5) * 2.0 * ms.halfW;
        const archLift = Math.cos((fx / ms.halfW) * Math.PI * 0.5) * 1.3;
        const p = new THREE.Vector3(
          ms.center.x + fx,
          ms.topY + archLift - Math.random() * 0.8,
          ms.center.z + (Math.random() - 0.5) * 2.4
        );
        tmpVel.set((Math.random() - 0.5) * 1.1, -5.2 - Math.random() * 6.5, (Math.random() - 0.5) * 0.8);
        tmpCol.setHex(ms.colors[k % ms.colors.length]);
        spawnParticle(p, tmpVel, tmpCol, 2.3 + Math.random() * 0.95, 11.8, 0.985, 3.6, k % 4 === 0 ? 1 : 0, 1);
      }
      if (ms.age >= ms.duration) {
        meteorStreams.splice(i, 1);
      }
    }

    // 无人机编队：无人机从远山后陆续起飞，划过夜空落到各自位置，编队树逐步成形
    for (let i = droneReveals.length - 1; i >= 0; i--) {
      const dr = droneReveals[i];
      dr.age += dt;
      // 起飞
      while (dr.index < dr.items.length && dr.items[dr.index].delay <= dr.age) {
        const it = dr.items[dr.index++];
        it.launchT = dr.age;
        it.t = 0;
        dr.flying.push(it);
      }
      // 飞行途中：每架无人机拖着一条细光痕
      for (let k = dr.flying.length - 1; k >= 0; k--) {
        const it = dr.flying[k];
        const t = Math.min(1, (dr.age - it.launchT) / it.flight);
        const ease = 1 - Math.pow(1 - t, 2.4);
        tmpPos.lerpVectors(it.from, it.p, ease);
        tmpVel.set(0, it.rise ? it.rise : 0.1, 0);
        spawnParticle(tmpPos, tmpVel, it.col, 0.24, it.size * 0.30, 0.9, 0.02, 0, 1);
        if (t >= 1) {
          // 到位：保留编队原定渲染档位（无人机生命之树与鸟居保持 kind=5 同步呼吸高清星芒）
          spawnParticle(it.p, tmpVel, it.col, it.life, it.size, 0.9, it.rise ? 0.5 : 0.04, 1, it.kind ?? 5.0);
          dr.flying.splice(k, 1);
          dr.landed++;
        }
      }
      if (dr.index >= dr.items.length && dr.flying.length === 0 && dr.age > 9.5) {
        droneReveals.splice(i, 1);
      }
    }

    // 浏阳「生命之树」翡翠鎏金垂柳光瀑流 / 无人机编队沉降流
    for (let i = treeStreams.length - 1; i >= 0; i--) {
      const ts = treeStreams[i];
      ts.age += dt;
      let emitCount;
      if (ts.rate) {
        ts.acc = (ts.acc || 0) + dt * ts.rate;
        emitCount = Math.floor(ts.acc);
        ts.acc -= emitCount;
      } else {
        emitCount = Math.max(4, Math.floor(dt * 120));
      }
      const perTick = ts.perTick || 1; // 一次发射几颗：成串成簇地垂下
      for (let k = 0; k < emitCount * perTick; k++) {
        const anchor = ts.anchors[Math.floor(Math.random() * ts.anchors.length)];
        const p = anchor.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8));
        tmpVel.set((Math.random() - 0.5) * 1.4, -(ts.fallMin ?? 2.2) - Math.random() * (ts.fallMax ?? 3.4), (Math.random() - 0.5) * 0.6);
        const cHex = ts.colors
          ? ts.colors[k % ts.colors.length]
          : k % 3 === 0
            ? 0x3cf29c
            : k % 3 === 1
              ? 0xffd858
              : 0x56ecff;
        tmpCol.setHex(cHex);
        const tsEndCol = ts.endColor !== undefined ? new THREE.Color(ts.endColor) : null;
        spawnParticle(
          p,
          tmpVel,
          tmpCol,
          ts.life ?? 2.2 + Math.random() * 0.9,
          ts.size ?? 10.2,
          ts.drag ?? 0.978,
          ts.grav ?? 2.2,
          k % 3 === 0 ? 1 : 0,
          ts.kind ?? 2.0,
          tsEndCol
        );
      }
      if (ts.age >= ts.duration) {
        treeStreams.splice(i, 1);
      }
    }

    // 浏阳「七彩祥云」及写实爆炸受照硝烟雾更新
    for (const cp of cloudPuffs) {
      if (cp.age < cp.maxAge) {
        cp.age += dt;
        const t = Math.min(1, cp.age / cp.maxAge);
        cp.sprite.position.addScaledVector(cp.vel, dt);
        cp.vel.multiplyScalar(Math.pow(0.96, dt * 60));
        const sc = THREE.MathUtils.lerp(cp.startScale, cp.endScale, 1 - Math.pow(1 - t, 2.2));
        cp.sprite.scale.set(sc * 1.35, sc * 0.88, 1);
        const fadeIn = Math.min(1, t / 0.14);
        const fadeOut = 1 - THREE.MathUtils.smoothstep(t, 0.55, 1.0);
        cp.mat.opacity = cp.maxOpacity * fadeIn * fadeOut;
        if (t >= 1) {
          cp.sprite.visible = false;
        }
      }
    }

    // 延迟钛粉裂变星火，模拟真实礼花弹的末段噼啪闪烁
    for (let i = crackleBursts.length - 1; i >= 0; i--) {
      const cb = crackleBursts[i];
      cb.delay -= dt;
      if (cb.delay <= 0) {
        const crackleColor = new THREE.Color(cb.color);
        triggerFlash(cb.pos, cb.color, 3.6, 1.4, 0.16);
        for (let k = 0; k < 34; k++) {
          const az = Math.random() * Math.PI * 2;
          const elev = (Math.random() - 0.5) * 0.9;
          const sp = 3.6 + Math.random() * 5.5;
          tmpVel.set(Math.cos(az) * sp, elev * sp + 1.2, Math.sin(az) * sp);
          spawnParticle(cb.pos, tmpVel, k % 4 === 0 ? new THREE.Color(0xfff7cf) : crackleColor, 0.72 + Math.random() * 0.55, 4.2 + Math.random() * 2.0, 0.90, 5.2, 1, 1, new THREE.Color(0xffa84d));
        }
        crackleBursts.splice(i, 1);
      }
    }

    senrin.update(dt);

    // 常规礼花的二次裂变
    for (let i = subBursts.length - 1; i >= 0; i--) {
      const sb = subBursts[i];
      sb.delay -= dt;
      if (sb.delay <= 0) {
        triggerFlash(sb.pos, sb.colors[0], 7.5, 3.5, 0.42);
        for (let k = 0; k < sb.count; k++) {
          const u = Math.random() * Math.PI * 2;
          const v = Math.acos(2 * Math.random() - 1);
          const sp = sb.speed * (0.58 + Math.random() * 0.52);
          tmpVel.set(Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp, Math.sin(v) * Math.sin(u) * sp);
          tmpCol.setHex(sb.colors[k % sb.colors.length]);
          spawnParticle(sb.pos, tmpVel, tmpCol, 2.1 + Math.random() * 0.9, 10.5, 0.95, 2.1, sb.strobe);
        }
        subBursts.splice(i, 1);
      }
    }

    // 粒子物理更新 + 3段真实重力弯曲抛物线流光丝尾迹同步
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const baseV = i * TRAIL_SEGS * 2;
      if (pLife[i] > 0) {
        dirty = true;
        pLife[i] = Math.max(0, pLife[i] - dt / pMaxLife[i]);
        const i3 = i * 3;
        const px = (pPos[i3] += pVel[i3] * dt);
        const py = (pPos[i3 + 1] += pVel[i3 + 1] * dt);
        const pz = (pPos[i3 + 2] += pVel[i3 + 2] * dt);
        const d = Math.pow(pDrag[i], dt * 60);
        const vx = (pVel[i3] *= d);
        const vy = (pVel[i3 + 1] = pVel[i3 + 1] * d - pGrav[i] * dt);
        const vz = (pVel[i3 + 2] *= d);

        const kind = pKind[i];
        const grav = pGrav[i];
        const life = pLife[i];
        const ageFrac = 1.0 - life;

        // 破裂星飞到周边后二次爆开：中心先亮、外圈一层层炸
        if (kind > 3.5 && pBreakAt[i] > 0 && ageFrac >= pBreakAt[i]) {
          pBreakAt[i] = 0;
          breakStar(pPos[i3], pPos[i3 + 1], pPos[i3 + 2], pCol[i3], pCol[i3 + 1], pCol[i3 + 2]);
          pLife[i] = Math.min(pLife[i], 0.28); // 母星炸完就暗下去
        }
        const colBlend = Math.min(1, Math.max(0, (ageFrac - 0.28) / 0.58));
        const cr = pCol[i3] * (1 - colBlend) + pColEnd[i3] * colBlend;
        const cg = pCol[i3 + 1] * (1 - colBlend) + pColEnd[i3 + 1] * colBlend;
        const cb = pCol[i3 + 2] * (1 - colBlend) + pColEnd[i3 + 2] * colBlend;

        // 超长垂金锦冠雨(0.52s)、千轮锦冠细丝(0.28s)、常规礼花写实拖尾(0.16s)、造型礼花细腻微弧(0.042s)
        const totalT = kind > 2.5 ? 0.52 : (kind > 1.5 ? 0.28 : (kind > 0.5 ? 0.042 : 0.16));
        const baseAlpha = kind > 0.5 && kind < 1.5 ? life * 0.48 : Math.min(0.95, life * 1.24);

        for (let seg = 0; seg < TRAIL_SEGS; seg++) {
          const frac0 = seg / TRAIL_SEGS;
          const frac1 = (seg + 1) / TRAIL_SEGS;
          const t0 = frac0 * totalT;
          const t1 = frac1 * totalT;
          // 精确逆向运动学抛物线采样：p(-t) = p - v*t - 0.5*g*t^2（重力向上补偿形成真实弯曲弧线！）
          const x0 = px - vx * t0;
          const y0 = py - vy * t0 - 0.5 * grav * t0 * t0;
          const z0 = pz - vz * t0;
          const x1 = px - vx * t1;
          const y1 = py - vy * t1 - 0.5 * grav * t1 * t1;
          const z1 = pz - vz * t1;

          const vIdx = baseV + seg * 2;
          const pIdx = vIdx * 3;
          fwTrailPos[pIdx] = x0;
          fwTrailPos[pIdx + 1] = y0;
          fwTrailPos[pIdx + 2] = z0;
          fwTrailPos[pIdx + 3] = x1;
          fwTrailPos[pIdx + 4] = y1;
          fwTrailPos[pIdx + 5] = z1;

          // 物理黑体沿尾迹色温渐变：头部炽白烧蚀尖 -> 中段纯正焰色 -> 尾端熔橙与暗炭红平滑熄灭
          const w0 = seg === 0 ? 0.34 : 0.0;
          const emberMix = Math.max(0, (frac1 - 0.45) / 0.55);
          const cool1 = 1.0 - frac1 * 0.48;
          fwTrailCol[pIdx] = Math.min(1, cr + w0);
          fwTrailCol[pIdx + 1] = Math.min(1, cg + w0);
          fwTrailCol[pIdx + 2] = Math.min(1, cb + w0);
          fwTrailCol[pIdx + 3] = Math.min(1, cr * cool1 * (1 - emberMix * 0.15) + emberMix * 0.28);
          fwTrailCol[pIdx + 4] = cg * cool1 * (1 - emberMix * 0.42);
          fwTrailCol[pIdx + 5] = cb * cool1 * (1 - emberMix * 0.65);

          fwTrailAlpha[vIdx] = baseAlpha * Math.pow(1.0 - frac0, 1.38);
          fwTrailAlpha[vIdx + 1] = baseAlpha * Math.pow(1.0 - frac1, 1.38);
        }
      } else if (fwTrailAlpha[baseV] > 0) {
        dirty = true;
        for (let k = 0; k < TRAIL_SEGS * 2; k++) {
          fwTrailAlpha[baseV + k] = 0;
        }
      }
    }
    if (dirty) {
      fwGeo.attributes.position.needsUpdate = true;
      fwGeo.attributes.aColor.needsUpdate = true;
      fwGeo.attributes.aColorEnd.needsUpdate = true;
      fwGeo.attributes.aLife.needsUpdate = true;
      fwGeo.attributes.aSize.needsUpdate = true;
      fwGeo.attributes.aStrobe.needsUpdate = true;
      fwGeo.attributes.aKind.needsUpdate = true;
      fwTrailGeo.attributes.position.needsUpdate = true;
      fwTrailGeo.attributes.aColor.needsUpdate = true;
      fwTrailGeo.attributes.aAlpha.needsUpdate = true;
    }

    // 爆炸闪光冲击波环与夜空辉光
    for (const fr of flashRings) {
      if (fr.age < fr.maxAge) {
        fr.age += dt;
        const t = Math.min(1, fr.age / fr.maxAge);
        // 冲击波只活 0.3 秒：真实爆炸的空气波纹转瞬即逝，不能一直挂在天上
        const rt = Math.min(1, fr.age / 0.3);
        const rs = (0.55 + rt * 0.95) * Math.min(fr.maxScale, 18);
        fr.mesh.scale.setScalar(rs);
        fr.mat.uniforms.uOpacity.value = Math.pow(1 - rt, 1.8) * 0.5;
        if (cameraPos) fr.mesh.lookAt(cameraPos);

        // 爆闪光晕收在爆点附近，别糊住整片夜空
        const ss = 1.8 + t * Math.min(fr.maxScale, 16) * 0.95;
        fr.sprite.scale.set(ss, ss, 1);
        fr.sMat.opacity = Math.pow(1 - t, 2.6) * (fr.maxOpacity !== undefined ? fr.maxOpacity : 0.82) * 0.9;

        if (t >= 1) {
          fr.mesh.visible = false;
          fr.sprite.visible = false;
        }
      }
    }

    // 全屏夜空大气散射光幕平滑衰减
    if (skyWashState.age < skyWashState.maxAge) {
      skyWashState.age += dt;
      const wt = Math.min(1, skyWashState.age / skyWashState.maxAge);
      const env = wt < 0.14 ? wt / 0.14 : Math.pow(1 - (wt - 0.14) / 0.86, 1.8);
      skyWashMat.uniforms.uOpacity.value = skyWashState.peakOpacity * env;
      if (wt >= 1) {
        skyWashMat.uniforms.uOpacity.value = 0;
        skyWashMesh.visible = false;
      }
    }

    if (skyFlashPower > 0.02) {
      skyFlashPower *= Math.pow(0.84, dt * 60);
      skyFlashLight.intensity = skyFlashPower;
    } else {
      skyFlashLight.intensity = 0;
    }
  };

  scene.add(root);

  return {
    root,
    launchFirework,
    setConfig,
    getConfig,
    update,
  };
}
