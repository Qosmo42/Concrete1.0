import * as THREE from 'three';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 网上柳州 · 纯代码日漫都市 AAA 级零 Emoji 店招 / 竖向霓虹 / 屋顶巨幅钢架招牌图集（ShopSignAtlas）
 *
 * 1. 水平店招与商场铭牌图集：2048×2048（4 列 × 12 行，44 格柳州临街商铺 + 4 格大型商场铭牌）
 *    - 4 大干净清透日漫视觉品类：老字号朱金/宣纸匾额、两广霓虹灯箱（纯 Canvas 2D 矢量徽标，0 系统 Emoji）、
 *      暖调现代街铺、红点阵 LED 走字屏；配独立选择性 Emissive 夜景自发光遮罩。
 * 2. 3D 挑出竖向霓虹灯箱图集：1024×1024（4 列 × 4 行，16 格柳州竖排双面霓虹灯箱）
 *    - 针对 1:3.3 竖箱比例预先做字形纵横比补偿，3D 实景中文字挺拔方正绝不拉扁。
 * 3. 屋顶巨幅中式钢架招牌图集：1024×1024（2 列 × 4 行，8 格东亚城市标志性巨幅屋顶看板）
 *    - 柳州百货 / 龙城大酒店 / 城中商厦 / 五星美食城 / 江滨广场 / 东门老街 / 龙城书城 / 柳江夜茶。
 * - 支持昼夜自发光动态过渡与 B 键纯白模模式（pbrMix = 0）自动隐藏，Node 无头环境安全降级。
 */

export const SIGN_ATLAS = { cols: 4, rows: 12, shopCells: 44, mallCells: 4 };
export const VERTICAL_SIGN_ATLAS = { cols: 4, rows: 4, cells: 16 };
export const ROOFTOP_SIGN_ATLAS = { cols: 2, rows: 4, cells: 8 };

const FONT_HEAVY = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const FONT_SERIF = '"Songti SC","STSong","Noto Serif CJK SC","PingFang SC",serif';
const FONT_LATIN = '"Avenir Next","Helvetica Neue","PingFang SC",sans-serif';

// 44 个柳州本土临街商铺（0 系统 Emoji）
const SHOPS = [
  // --- A. 老字号朱金 / 奶白 / 墨青匾额（14 格）---
  { style: 'heritage', name: '聚宝老牌螺蛳粉', sub: '石螺老汤 · 1998', seal: '螺香', bg: '#7c1b1d', bg2: '#581013', fg: '#f8e3aa', border: '#e5bc67', glow: '#ffd67a' },
  { style: 'heritage', name: '青云冰渣豆花', sub: '手工石磨 · 老街', seal: '冰甜', bg: '#f4ecd8', bg2: '#e7dac0', fg: '#2b211a', border: '#b3432b', glow: '#fff0cf', lightBg: true },
  { style: 'heritage', name: '谷埠老街牛杂', sub: '秘制牛腩 · 现剪', seal: '谷埠', bg: '#5a1e18', bg2: '#3f130f', fg: '#fae6b8', border: '#d9a452', glow: '#ffcc75' },
  { style: 'heritage', name: '东门鸭脚煲', sub: '酥烂脱骨 · 现煲', seal: '东门', bg: '#1e352f', bg2: '#13241f', fg: '#f6e1aa', border: '#d4af5c', glow: '#ffe199' },
  { style: 'heritage', name: '阿婆酸嘢铺', sub: '秘制椒盐 · 鲜切', seal: '脆爽', bg: '#f6eedc', bg2: '#e9dec7', fg: '#78221e', border: '#c45b38', glow: '#ffe7c4', lightBg: true },
  { style: 'heritage', name: '五星老炒冰', sub: '鲜果现炒 · 1996', seal: '清凉', bg: '#1b3048', bg2: '#101f32', fg: '#f7e7ba', border: '#d7b56d', glow: '#ffe7a6' },
  { style: 'heritage', name: '融安滤粉', sub: '老牌烧炙 · 现榨', seal: '融安', bg: '#6e211b', bg2: '#4d1410', fg: '#fce8b8', border: '#e3b25a', glow: '#ffd782' },
  { style: 'heritage', name: '老街烧烤城', sub: '炭火现烤 · 夜市', seal: '烟火', bg: '#261b18', bg2: '#18100e', fg: '#ffcf7d', border: '#e0643b', glow: '#ff9d57' },
  { style: 'heritage', name: '柳城云片糕', sub: '非遗手工 · 伴手礼', seal: '柳城', bg: '#f3ebd8', bg2: '#e5d8bc', fg: '#2b241d', border: '#8c3128', glow: '#ffeed0', lightBg: true },
  { style: 'heritage', name: '东门凉茶铺', sub: '古方草本 · 清火', seal: '草本', bg: '#19362b', bg2: '#10241c', fg: '#f5e2ae', border: '#c8a85c', glow: '#ffe08f' },
  { style: 'heritage', name: '百年米粉馆', sub: '骨汤鲜粉 · 早餐', seal: '百年', bg: '#75221e', bg2: '#501513', fg: '#fbf0cf', border: '#e3bb69', glow: '#ffe39c' },
  { style: 'heritage', name: '柳江柠檬鸭', sub: '高峰酸姜 · 爆炒', seal: '桂味', bg: '#2c221a', bg2: '#1c1510', fg: '#f9df9b', border: '#db9c44', glow: '#ffd275' },
  { style: 'heritage', name: '阿妹露水汤圆', sub: '手搓糯米 · 黑芝麻', seal: '老街', bg: '#f5eedc', bg2: '#e8dcc4', fg: '#22382e', border: '#2e6f56', glow: '#e8f5df', lightBg: true },
  { style: 'heritage', name: '三江油茶馆', sub: '现打油茶 · 酥米花', seal: '侗香', bg: '#3e2419', bg2: '#29160e', fg: '#f8e3ae', border: '#d49d4c', glow: '#ffd888' },

  // --- B. 两广霓虹灯箱（13 格，纯 Canvas 矢量图标）---
  { style: 'neon', name: '龙城夜茶室', sub: 'NIGHT TEA HOUSE', icon: 'teacup', bg: '#0e2826', neon: '#ffd46b', accent: '#3de0b8' },
  { style: 'neon', name: '柳江大排档', sub: '江畔烟火 · 宵夜', icon: 'bowl', bg: '#261116', neon: '#ff7d4d', accent: '#ffd06b' },
  { style: 'neon', name: '桂B机车洗护', sub: 'MOTO DETAILING', icon: 'wheel', bg: '#0f1b2e', neon: '#52e4ff', accent: '#ccf73a' },
  { style: 'neon', name: '九号潮改社', sub: 'NINEBOT STUDIO', icon: 'bolt', bg: '#131920', neon: '#ccf73a', accent: '#54e8ff' },
  { style: 'neon', name: '红星复古冰室', sub: '冰沙 · 菠萝油', icon: 'cup', bg: '#281224', neon: '#ff96c5', accent: '#ffe17d' },
  { style: 'neon', name: '东门型格理发', sub: 'BARBER & HAIR', icon: 'scissors', bg: '#151a28', neon: '#ff5f6d', accent: '#5be0ff' },
  { style: 'neon', name: '江畔精酿吧', sub: 'CRAFT TAPROOM', icon: 'mug', bg: '#191426', neon: '#ffb84d', accent: '#ff6f61' },
  { style: 'neon', name: '百里夜宵摊', sub: '螺蛳鸭脚 · 烤串', icon: 'lantern', bg: '#241310', neon: '#ff6f47', accent: '#ffdb6e' },
  { style: 'neon', name: '柳州甜品工坊', sub: '手工芋圆 · 糖水', icon: 'bowl', bg: '#24172b', neon: '#ffd480', accent: '#ff8fb8' },
  { style: 'neon', name: '龙城数码快修', sub: 'DIGITAL LAB', icon: 'bolt', bg: '#0e1f33', neon: '#59d6ff', accent: '#a8ff78' },
  { style: 'neon', name: '五星潮流买手', sub: 'STREET SELECT', icon: 'diamond', bg: '#171a20', neon: '#c8f748', accent: '#ffffff' },
  { style: 'neon', name: '柳南夜钓渔具', sub: '矶竿 · 路亚 · 饵料', icon: 'hook', bg: '#0c2228', neon: '#56f0c4', accent: '#7ce0ff' },
  { style: 'neon', name: '河东桌游台球', sub: 'BILLIARDS · 24H', icon: 'diamond', bg: '#1a132c', neon: '#ff7db8', accent: '#5ee3ff' },

  // --- C. 现代极简暖调街铺（13 格）---
  { style: 'minimal', name: '江畔手冲咖啡', sub: 'RIVERSIDE COFFEE', icon: 'coffee', bg: '#f4eee2', fg: '#2b211b', accent: '#a4603c', glow: '#ffeed4' },
  { style: 'minimal', name: '紫荆花艺馆', sub: 'BAUHINIA FLORAL', icon: 'flower', bg: '#f7eff2', fg: '#3c222c', accent: '#d16a91', glow: '#ffe3ee' },
  { style: 'minimal', name: '柳州本土书屋', sub: 'LOCAL BOOKSHOP', icon: 'book', bg: '#24323c', fg: '#f4eee0', accent: '#d4a964', glow: '#ffe7bd', dark: true },
  { style: 'minimal', name: '24H 便利店', sub: 'CONVENIENCE MART', icon: 'mart', bg: '#f2f6f4', fg: '#17372d', accent: '#00a878', glow: '#d7ffef' },
  { style: 'minimal', name: '康民大药房', sub: 'PHARMACY · 医保', icon: 'cross', bg: '#eff7f2', fg: '#154434', accent: '#1d9a6c', glow: '#d9ffe8' },
  { style: 'minimal', name: '麦香烘焙坊', sub: 'ARTISAN BAKERY', icon: 'bread', bg: '#f6ebd7', fg: '#4a2b17', accent: '#c97434', glow: '#ffe6bd' },
  { style: 'minimal', name: '鲜果园', sub: 'FRESH FRUIT MARKET', icon: 'leaf', bg: '#e3eee2', fg: '#1e3e26', accent: '#3d8f4e', glow: '#e0fad9' },
  { style: 'minimal', name: '时光胶片社', sub: 'ANALOG PHOTO LAB', icon: 'camera', bg: '#282624', fg: '#f4efe6', accent: '#e08b46', glow: '#ffe2be', dark: true },
  { style: 'minimal', name: '明亮视光眼镜', sub: 'OPTICAL STUDIO', icon: 'glasses', bg: '#edf2f6', fg: '#1d2d3d', accent: '#3f76a8', glow: '#e2f1ff' },
  { style: 'minimal', name: '晨光文具小站', sub: 'STATIONERY & PRINT', icon: 'pencil', bg: '#f7f2e4', fg: '#27313d', accent: '#d95d44', glow: '#fff0d8' },
  { style: 'minimal', name: '步步运动鞋坊', sub: 'SNEAKER LAB', icon: 'diamond', bg: '#232830', fg: '#f5f6f8', accent: '#ccf73a', glow: '#e8ff9e', dark: true },
  { style: 'minimal', name: '青禾有机超市', sub: 'FRESH GROCERY', icon: 'leaf', bg: '#e8f0e6', fg: '#1d3a24', accent: '#328246', glow: '#e2f7dc' },
  { style: 'minimal', name: '柳岸宠物之家', sub: 'PET CARE & SPA', icon: 'flower', bg: '#f5ede4', fg: '#3b2b20', accent: '#d98448', glow: '#ffebd6' },

  // --- D. 红点阵 LED 走字屏（4 格）---
  { style: 'led', name: '现煮螺蛳粉 · 加炸蛋鸭脚', ledColor: '#ff3b30', ledAccent: '#ffb340' },
  { style: 'led', name: '冰渣豆花 · 现磨营业中', ledColor: '#ff4238', ledAccent: '#ffd166' },
  { style: 'led', name: '炭火宵夜烧烤 · 通宵营业', ledColor: '#ff3b30', ledAccent: '#ff9f43' },
  { style: 'led', name: '老牌猪脚粉 · 24小时营业', ledColor: '#ff473d', ledAccent: '#ffc94d' },
];

// 4 格大型商场建筑铭牌
const MALLS = [
  { name: '柳州百货大楼', sub: 'LIUZHOU DEPARTMENT STORE', bg: '#1c2432', bg2: '#111722', fg: '#f7e5b7', border: '#d4af5a', glow: '#ffe49e' },
  { name: '城中购物中心', sub: 'CENTRAL PLAZA MALL', bg: '#261c1a', bg2: '#18110f', fg: '#faebd0', border: '#d9a05b', glow: '#ffe1a8' },
  { name: '江滨时代广场', sub: 'RIVERFRONT TIMES SQUARE', bg: '#16292e', bg2: '#0d1b1f', fg: '#f2f7f5', border: '#7cd4c0', glow: '#b8fff0' },
  { name: '龙城国际商厦', sub: 'LONGCHENG COMMERCIAL PLAZA', bg: '#231e2c', bg2: '#14111b', fg: '#f9e7be', border: '#e0b868', glow: '#ffe6a3' },
];

// 16 格 3D 竖向霓虹灯箱（4×4 = 16）
const VERTICAL_SIGNS = [
  { text: '螺蛳粉', bg: '#5a1216', neon: '#ffcb57', accent: '#ff5947', badge: '老' },
  { text: '夜宵', bg: '#241118', neon: '#ff6f47', accent: '#ffd36b', badge: '夜' },
  { text: '茶室', bg: '#0f2b26', neon: '#6bf0c6', accent: '#ffe182', badge: '茶' },
  { text: '豆花', bg: '#1a273b', neon: '#ffdf7d', accent: '#7ce2ff', badge: '冰' },
  { text: '牛杂', bg: '#471512', neon: '#ffb84d', accent: '#ff5d47', badge: '煲' },
  { text: '烧烤', bg: '#211311', neon: '#ff5e3a', accent: '#ffce5c', badge: '炭' },
  { text: '酸嘢', bg: '#2a1628', neon: '#ff8ec7', accent: '#ffe27a', badge: '鲜' },
  { text: '鸭脚', bg: '#3e1810', neon: '#ffd066', accent: '#ff7043', badge: '香' },
  { text: '咖啡', bg: '#1f1814', neon: '#f2c98a', accent: '#ffffff', badge: '豆' },
  { text: '书屋', bg: '#172533', neon: '#8ce0ff', accent: '#f7e5b4', badge: '文' },
  { text: '冰室', bg: '#24132b', neon: '#ff85b8', accent: '#6ce8ff', badge: '冰' },
  { text: '理发', bg: '#131a29', neon: '#5ee3ff', accent: '#ff5f6d', badge: '剪' },
  { text: '药房', bg: '#0f2d21', neon: '#6bffb8', accent: '#ffffff', badge: '十' },
  { text: '花艺', bg: '#2e1624', neon: '#ffa3cc', accent: '#ffe694', badge: '花' },
  { text: '便利', bg: '#112924', neon: '#ccf73a', accent: '#64f0c8', badge: '24' },
  { text: '米粉', bg: '#4f1915', neon: '#ffe082', accent: '#ff734a', badge: '粉' },
];

// 8 格屋顶巨幅中式钢架看板（2×4 = 8，每格 512×256）
const ROOFTOP_SIGNS = [
  { name: '柳州百货', sub: 'LIUZHOU DEPARTMENT · 1958', bg: '#8a1c20', bg2: '#5a0e12', fg: '#fff1c8', border: '#f2c76b', glow: '#ffe28a', accent: '#ff6947', icon: 'diamond' },
  { name: '龙城大酒店', sub: 'LONGCHENG GRAND HOTEL', bg: '#132442', bg2: '#0b162a', fg: '#fce7b2', border: '#e5be64', glow: '#ffe496', accent: '#64d8ff', icon: 'lantern' },
  { name: '城中商厦', sub: 'CENTRAL PLAZA · 城中核心', bg: '#123832', bg2: '#0a221f', fg: '#f4fff8', border: '#ccf73a', glow: '#d8ff6e', accent: '#56f0c4', icon: 'mart' },
  { name: '五星美食城', sub: 'WUXING GOURMET STREET', bg: '#6e1915', bg2: '#420c0a', fg: '#ffdf8c', border: '#ff8447', glow: '#ffc25c', accent: '#ffe07d', icon: 'bowl' },
  { name: '江滨广场', sub: 'LIUJIANG RIVERFRONT PLAZA', bg: '#152c3e', bg2: '#0d1b28', fg: '#eef9ff', border: '#59e2ff', glow: '#9ef0ff', accent: '#ccf73a', icon: 'diamond' },
  { name: '东门老街', sub: 'DONGMEN HERITAGE QUARTER', bg: '#f5edd9', bg2: '#e6d8bc', fg: '#6b1918', border: '#b8352a', glow: '#ffefd0', accent: '#d99e46', icon: 'lantern', lightBg: true },
  { name: '龙城书城', sub: 'LONGCHENG BOOK CITY', bg: '#1c303a', bg2: '#111f26', fg: '#f7efd8', border: '#e2b360', glow: '#ffe1a1', accent: '#75e0c2', icon: 'book' },
  { name: '柳江夜茶', sub: 'LIUJIANG NIGHT TEA HOUSE', bg: '#2c1324', bg2: '#1a0a16', fg: '#ffd985', border: '#ff8cb8', glow: '#ffd17a', accent: '#5ee3ff', icon: 'teacup' },
];

let _material = null;
let _verticalMaterial = null;
let _rooftopMaterial = null;
let _currentEmissiveShop = 0.08;
let _currentEmissiveVertical = 0.10;
let _currentEmissiveRooftop = 0.12;
let _currentPbrMix = 1.0;

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/** 纯 Canvas 2D 矢量商铺徽标（0 系统 Emoji） */
function drawVectorIcon(ctx, icon, cx, cy, size, strokeColor, accentColor) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = Math.max(2.6, size * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = size * 0.42;

  switch (icon) {
    case 'bowl': {
      ctx.beginPath();
      ctx.arc(0, r * 0.15, r * 0.85, 0, Math.PI);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, r * 0.98);
      ctx.lineTo(r * 0.45, r * 0.98);
      ctx.moveTo(-r * 0.45, -r * 0.35);
      ctx.quadraticCurveTo(-r * 0.65, -r * 0.7, -r * 0.35, -r * 0.95);
      ctx.moveTo(r * 0.15, -r * 0.35);
      ctx.quadraticCurveTo(-r * 0.05, -r * 0.7, r * 0.25, -r * 0.95);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(r * 0.25, r * 0.05);
      ctx.lineTo(r * 0.95, -r * 0.65);
      ctx.stroke();
      break;
    }
    case 'teacup':
    case 'coffee': {
      roundRectPath(ctx, -r * 0.72, -r * 0.15, r * 1.2, r * 0.95, r * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.48, r * 0.30, r * 0.32, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.32, -r * 0.42);
      ctx.quadraticCurveTo(-r * 0.48, -r * 0.72, -r * 0.22, -r * 0.95);
      ctx.moveTo(r * 0.08, -r * 0.42);
      ctx.quadraticCurveTo(-r * 0.08, -r * 0.72, r * 0.18, -r * 0.95);
      ctx.stroke();
      break;
    }
    case 'cup':
    case 'mug': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, -r * 0.35);
      ctx.lineTo(-r * 0.45, r * 0.88);
      ctx.lineTo(r * 0.45, r * 0.88);
      ctx.lineTo(r * 0.62, -r * 0.35);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, r * 0.05);
      ctx.lineTo(r * 0.52, r * 0.05);
      ctx.moveTo(r * 0.1, -r * 0.35);
      ctx.lineTo(r * 0.38, -r * 0.96);
      ctx.stroke();
      break;
    }
    case 'scissors': {
      ctx.beginPath();
      ctx.arc(-r * 0.48, r * 0.52, r * 0.30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.48, r * 0.52, r * 0.30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.26, r * 0.28);
      ctx.lineTo(r * 0.55, -r * 0.85);
      ctx.moveTo(r * 0.26, r * 0.28);
      ctx.lineTo(-r * 0.55, -r * 0.85);
      ctx.stroke();
      break;
    }
    case 'wheel': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5;
        ctx.moveTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
        ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
      }
      ctx.stroke();
      break;
    }
    case 'bolt': {
      ctx.beginPath();
      ctx.moveTo(r * 0.15, -r * 0.95);
      ctx.lineTo(-r * 0.58, r * 0.08);
      ctx.lineTo(r * 0.04, r * 0.08);
      ctx.lineTo(-r * 0.18, r * 0.95);
      ctx.lineTo(r * 0.62, -r * 0.12);
      ctx.lineTo(-r * 0.02, -r * 0.12);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'lantern': {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.62, r * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.28, r * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.32, -r * 0.76);
      ctx.lineTo(r * 0.32, -r * 0.76);
      ctx.moveTo(-r * 0.32, r * 0.76);
      ctx.lineTo(r * 0.32, r * 0.76);
      ctx.moveTo(0, r * 0.76);
      ctx.lineTo(0, r * 1.05);
      ctx.stroke();
      break;
    }
    case 'hook': {
      ctx.beginPath();
      ctx.moveTo(r * 0.22, -r * 0.88);
      ctx.lineTo(r * 0.22, r * 0.25);
      ctx.arc(-r * 0.16, r * 0.25, r * 0.38, 0, Math.PI, false);
      ctx.lineTo(-r * 0.36, -r * 0.02);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, r * 0.86);
      ctx.quadraticCurveTo(-r * 0.42, r * 0.62, 0, r * 0.86);
      ctx.quadraticCurveTo(r * 0.42, r * 1.08, r * 0.85, r * 0.86);
      ctx.stroke();
      break;
    }
    case 'flower': {
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5 - Math.PI * 0.5;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * 0.32, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'book': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.52);
      ctx.quadraticCurveTo(-r * 0.45, -r * 0.75, -r * 0.86, -r * 0.45);
      ctx.lineTo(-r * 0.86, r * 0.68);
      ctx.quadraticCurveTo(-r * 0.45, r * 0.42, 0, r * 0.68);
      ctx.quadraticCurveTo(r * 0.45, r * 0.42, r * 0.86, r * 0.68);
      ctx.lineTo(r * 0.86, -r * 0.45);
      ctx.quadraticCurveTo(r * 0.45, -r * 0.75, 0, -r * 0.52);
      ctx.moveTo(0, -r * 0.52);
      ctx.lineTo(0, r * 0.68);
      ctx.stroke();
      break;
    }
    case 'cross': {
      ctx.fillStyle = accentColor;
      ctx.fillRect(-r * 0.24, -r * 0.78, r * 0.48, r * 1.56);
      ctx.fillRect(-r * 0.78, -r * 0.24, r * 1.56, r * 0.48);
      break;
    }
    case 'mart': {
      roundRectPath(ctx, -r * 0.78, -r * 0.25, r * 1.56, r * 1.05, r * 0.15);
      ctx.stroke();
      ctx.fillStyle = accentColor;
      ctx.fillRect(-r * 0.86, -r * 0.68, r * 1.72, r * 0.42);
      break;
    }
    case 'bread': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 0.76, Math.PI, 0);
      ctx.lineTo(r * 0.76, r * 0.72);
      ctx.lineTo(-r * 0.76, r * 0.72);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -r * 0.35);
      ctx.lineTo(-r * 0.14, r * 0.10);
      ctx.moveTo(r * 0.14, -r * 0.35);
      ctx.lineTo(r * 0.34, r * 0.10);
      ctx.stroke();
      break;
    }
    case 'leaf': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, r * 0.72);
      ctx.quadraticCurveTo(-r * 0.76, -r * 0.62, r * 0.76, -r * 0.76);
      ctx.quadraticCurveTo(r * 0.62, r * 0.76, -r * 0.72, r * 0.72);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, r * 0.72);
      ctx.lineTo(r * 0.45, -r * 0.45);
      ctx.stroke();
      break;
    }
    case 'camera': {
      roundRectPath(ctx, -r * 0.86, -r * 0.45, r * 1.72, r * 1.18, r * 0.18);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.14, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = accentColor;
      ctx.fillRect(-r * 0.42, -r * 0.72, r * 0.52, r * 0.26);
      break;
    }
    case 'glasses': {
      ctx.beginPath();
      ctx.arc(-r * 0.48, 0, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.48, 0, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.10, 0);
      ctx.lineTo(r * 0.10, 0);
      ctx.stroke();
      break;
    }
    case 'pencil': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, r * 0.65);
      ctx.lineTo(-r * 0.35, r * 0.05);
      ctx.lineTo(r * 0.45, -r * 0.75);
      ctx.lineTo(r * 0.78, -r * 0.42);
      ctx.lineTo(-r * 0.02, r * 0.38);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'diamond':
    default: {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.86);
      ctx.lineTo(r * 0.82, 0);
      ctx.lineTo(0, r * 0.86);
      ctx.lineTo(-r * 0.82, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.44);
      ctx.lineTo(r * 0.42, 0);
      ctx.lineTo(0, r * 0.44);
      ctx.lineTo(-r * 0.42, 0);
      ctx.closePath();
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function drawFittedText(ctx, text, x, y, maxW, fontStr, align = 'left') {
  ctx.save();
  ctx.font = fontStr;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const measured = ctx.measureText(text).width;
  const sx = measured > maxW && measured > 0 ? maxW / measured : 1;
  ctx.translate(x, y);
  if (sx < 1) ctx.scale(sx, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function makeCanvasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.flipY = true;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 16 });
}

function drawHorizontalCell(aCtx, eCtx, x0, y0, w, h, def, isMall) {
  aCtx.save();
  eCtx.save();
  aCtx.beginPath();
  aCtx.rect(x0, y0, w, h);
  aCtx.clip();
  eCtx.beginPath();
  eCtx.rect(x0, y0, w, h);
  eCtx.clip();

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(x0, y0, w, h);

  if (isMall) {
    const grad = aCtx.createLinearGradient(x0, y0, x0, y0 + h);
    grad.addColorStop(0, def.bg);
    grad.addColorStop(1, def.bg2);
    aCtx.fillStyle = grad;
    aCtx.fillRect(x0, y0, w, h);

    aCtx.strokeStyle = def.border;
    aCtx.lineWidth = 3;
    aCtx.strokeRect(x0 + 8, y0 + 8, w - 16, h - 16);
    aCtx.lineWidth = 1.4;
    aCtx.strokeRect(x0 + 14, y0 + 14, w - 28, h - 28);

    eCtx.strokeStyle = def.border;
    eCtx.lineWidth = 2;
    eCtx.strokeRect(x0 + 10, y0 + 10, w - 20, h - 20);

    const titleFont = `900 58px ${FONT_HEAVY}`;
    const subFont = `700 18px ${FONT_LATIN}`;
    aCtx.fillStyle = def.fg;
    drawFittedText(aCtx, def.name, x0 + w * 0.5, y0 + h * 0.44, w - 56, titleFont, 'center');
    eCtx.fillStyle = def.glow;
    drawFittedText(eCtx, def.name, x0 + w * 0.5, y0 + h * 0.44, w - 56, titleFont, 'center');

    aCtx.fillStyle = def.border;
    drawFittedText(aCtx, def.sub, x0 + w * 0.5, y0 + h * 0.77, w - 68, subFont, 'center');
    eCtx.fillStyle = def.border;
    eCtx.globalAlpha = 0.75;
    drawFittedText(eCtx, def.sub, x0 + w * 0.5, y0 + h * 0.77, w - 68, subFont, 'center');

    aCtx.restore();
    eCtx.restore();
    return;
  }

  if (def.style === 'heritage') {
    const grad = aCtx.createLinearGradient(x0, y0, x0, y0 + h);
    grad.addColorStop(0, def.bg);
    grad.addColorStop(1, def.bg2);
    aCtx.fillStyle = grad;
    aCtx.fillRect(x0, y0, w, h);

    aCtx.fillStyle = def.lightBg ? 'rgba(90,65,35,0.045)' : 'rgba(255,235,190,0.035)';
    for (let sx = 0; sx < w; sx += 16) {
      aCtx.fillRect(x0 + sx, y0, 2, h);
    }

    aCtx.strokeStyle = def.border;
    aCtx.lineWidth = 3;
    aCtx.strokeRect(x0 + 8, y0 + 8, w - 16, h - 16);
    aCtx.lineWidth = 1.4;
    aCtx.strokeRect(x0 + 15, y0 + 15, w - 30, h - 30);

    const sealS = 44;
    const sealX = x0 + 28;
    const sealY = y0 + (h - sealS) * 0.5;
    aCtx.fillStyle = '#b92b27';
    roundRectPath(aCtx, sealX, sealY, sealS, sealS, 5);
    aCtx.fill();
    aCtx.strokeStyle = '#f5d48a';
    aCtx.lineWidth = 1.6;
    roundRectPath(aCtx, sealX + 3, sealY + 3, sealS - 6, sealS - 6, 3);
    aCtx.stroke();
    aCtx.fillStyle = '#fff5dc';
    aCtx.font = `900 17px ${FONT_SERIF}`;
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'middle';
    const sTxt = def.seal || '柳味';
    aCtx.fillText(sTxt[0] || '柳', sealX + sealS * 0.5, sealY + sealS * 0.31);
    aCtx.fillText(sTxt[1] || '味', sealX + sealS * 0.5, sealY + sealS * 0.71);

    const tx = sealX + sealS + 22;
    const maxW = x0 + w - tx - 26;
    const titleFont = `900 54px ${FONT_SERIF}`;
    const subFont = `700 20px ${FONT_HEAVY}`;

    aCtx.fillStyle = def.lightBg ? 'rgba(60,30,15,0.16)' : 'rgba(10,4,4,0.52)';
    drawFittedText(aCtx, def.name, tx + 2, y0 + h * 0.42 + 2, maxW, titleFont, 'left');
    aCtx.fillStyle = def.fg;
    drawFittedText(aCtx, def.name, tx, y0 + h * 0.42, maxW, titleFont, 'left');

    aCtx.fillStyle = def.border;
    drawFittedText(aCtx, def.sub, tx + 2, y0 + h * 0.77, maxW, subFont, 'left');

    if (def.lightBg) {
      eCtx.fillStyle = def.glow;
      eCtx.globalAlpha = 0.58;
      eCtx.fillRect(x0 + 16, y0 + 16, w - 32, h - 32);
      eCtx.globalAlpha = 1.0;
      eCtx.fillStyle = '#1b120e';
      drawFittedText(eCtx, def.name, tx, y0 + h * 0.42, maxW, titleFont, 'left');
    } else {
      eCtx.strokeStyle = def.border;
      eCtx.lineWidth = 2.2;
      eCtx.globalAlpha = 0.7;
      eCtx.strokeRect(x0 + 12, y0 + 12, w - 24, h - 24);
      eCtx.globalAlpha = 1.0;
      eCtx.fillStyle = def.glow;
      drawFittedText(eCtx, def.name, tx, y0 + h * 0.42, maxW, titleFont, 'left');
      eCtx.globalAlpha = 0.65;
      drawFittedText(eCtx, def.sub, tx + 2, y0 + h * 0.77, maxW, subFont, 'left');
    }
  } else if (def.style === 'neon') {
    aCtx.fillStyle = def.bg;
    aCtx.fillRect(x0, y0, w, h);

    const rad = aCtx.createRadialGradient(x0 + w * 0.5, y0 + h * 0.5, 24, x0 + w * 0.5, y0 + h * 0.5, w * 0.55);
    rad.addColorStop(0, 'rgba(255,255,255,0.06)');
    rad.addColorStop(1, 'rgba(0,0,0,0.35)');
    aCtx.fillStyle = rad;
    aCtx.fillRect(x0, y0, w, h);

    for (const target of [aCtx, eCtx]) {
      target.strokeStyle = def.neon;
      target.lineWidth = 4.2;
      roundRectPath(target, x0 + 10, y0 + 10, w - 20, h - 20, 18);
      target.stroke();
      target.strokeStyle = def.accent;
      target.lineWidth = 1.8;
      roundRectPath(target, x0 + 18, y0 + 18, w - 36, h - 36, 12);
      target.stroke();
    }

    const iconCx = x0 + 64;
    const iconCy = y0 + h * 0.5;
    drawVectorIcon(aCtx, def.icon, iconCx, iconCy, 66, def.neon, def.accent);
    drawVectorIcon(eCtx, def.icon, iconCx, iconCy, 66, def.neon, def.accent);

    const tx = x0 + 114;
    const maxW = w - 144;
    const titleFont = `900 54px ${FONT_HEAVY}`;
    const subFont = `800 19px ${FONT_LATIN}`;

    aCtx.fillStyle = def.neon;
    drawFittedText(aCtx, def.name, tx, y0 + h * 0.42, maxW, titleFont, 'left');
    eCtx.fillStyle = def.neon;
    drawFittedText(eCtx, def.name, tx, y0 + h * 0.42, maxW, titleFont, 'left');

    aCtx.fillStyle = def.accent;
    drawFittedText(aCtx, def.sub, tx + 2, y0 + h * 0.76, maxW, subFont, 'left');
    eCtx.fillStyle = def.accent;
    eCtx.globalAlpha = 0.85;
    drawFittedText(eCtx, def.sub, tx + 2, y0 + h * 0.76, maxW, subFont, 'left');
  } else if (def.style === 'minimal') {
    aCtx.fillStyle = def.bg;
    aCtx.fillRect(x0, y0, w, h);

    aCtx.fillStyle = def.accent;
    aCtx.fillRect(x0, y0, 16, h);

    aCtx.strokeStyle = def.dark ? 'rgba(255,255,255,0.22)' : 'rgba(20,24,31,0.18)';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(x0 + 4, y0 + 4, w - 8, h - 8);

    const iconCx = x0 + 66;
    const iconCy = y0 + h * 0.5;
    drawVectorIcon(aCtx, def.icon, iconCx, iconCy, 58, def.fg, def.accent);

    aCtx.fillStyle = def.accent;
    aCtx.globalAlpha = 0.45;
    aCtx.fillRect(x0 + 104, y0 + 32, 2, h - 64);
    aCtx.globalAlpha = 1.0;

    const tx = x0 + 124;
    const maxW = w - 150;
    const titleFont = `900 50px ${FONT_HEAVY}`;
    const subFont = `700 18px ${FONT_LATIN}`;

    aCtx.fillStyle = def.fg;
    drawFittedText(aCtx, def.name, tx, y0 + h * 0.41, maxW, titleFont, 'left');
    aCtx.fillStyle = def.accent;
    drawFittedText(aCtx, def.sub, tx + 2, y0 + h * 0.76, maxW, subFont, 'left');

    if (def.dark) {
      eCtx.fillStyle = def.glow;
      drawFittedText(eCtx, def.name, tx, y0 + h * 0.41, maxW, titleFont, 'left');
      drawVectorIcon(eCtx, def.icon, iconCx, iconCy, 58, def.glow, def.accent);
      eCtx.fillStyle = def.accent;
      eCtx.globalAlpha = 0.8;
      drawFittedText(eCtx, def.sub, tx + 2, y0 + h * 0.76, maxW, subFont, 'left');
    } else {
      eCtx.fillStyle = def.glow;
      eCtx.globalAlpha = 0.52;
      eCtx.fillRect(x0 + 18, y0 + 12, w - 26, h - 24);
      eCtx.globalAlpha = 1.0;
      eCtx.fillStyle = '#14181f';
      drawFittedText(eCtx, def.name, tx, y0 + h * 0.41, maxW, titleFont, 'left');
      drawVectorIcon(eCtx, def.icon, iconCx, iconCy, 58, '#14181f', '#14181f');
    }
  } else if (def.style === 'led') {
    aCtx.fillStyle = '#121418';
    aCtx.fillRect(x0, y0, w, h);
    aCtx.strokeStyle = '#343a44';
    aCtx.lineWidth = 6;
    aCtx.strokeRect(x0 + 3, y0 + 3, w - 6, h - 6);

    aCtx.fillStyle = '#16080a';
    aCtx.fillRect(x0 + 12, y0 + 12, w - 24, h - 24);

    aCtx.fillStyle = 'rgba(120,24,24,0.28)';
    for (let py = y0 + 16; py < y0 + h - 14; py += 7) {
      for (let px = x0 + 16; px < x0 + w - 14; px += 7) {
        aCtx.fillRect(px, py, 3, 3);
      }
    }

    const ledFont = `900 44px ${FONT_HEAVY}`;
    const drawLedText = (target) => {
      target.fillStyle = def.ledColor;
      drawFittedText(target, def.name, x0 + w * 0.5, y0 + h * 0.50, w - 48, ledFont, 'center');
      target.fillStyle = '#120608';
      for (let py = y0 + 12; py < y0 + h - 12; py += 6) {
        target.fillRect(x0 + 12, py, w - 24, 1.8);
      }
      for (let px = x0 + 12; px < x0 + w - 12; px += 6) {
        target.fillRect(px, y0 + 12, 1.6, h - 24);
      }
      target.fillStyle = def.ledAccent;
      for (let px = x0 + 22; px < x0 + w - 22; px += 14) {
        target.fillRect(px, y0 + 18, 5, 4);
        target.fillRect(px, y0 + h - 22, 5, 4);
      }
    };
    drawLedText(aCtx);
    drawLedText(eCtx);
  }

  aCtx.restore();
  eCtx.restore();
}

function buildHorizontalTextures() {
  const size = 2048;
  const { cols, rows } = SIGN_ATLAS;
  const cw = size / cols;

  const albedoSurf = createScaledCanvas2D(size, size);
  const emissiveSurf = createScaledCanvas2D(size, size);
  if (!albedoSurf || !emissiveSurf) return null;
  const { canvas: albedoCanvas, ctx: aCtx } = albedoSurf;
  const { canvas: emissiveCanvas, ctx: eCtx } = emissiveSurf;

  aCtx.fillStyle = '#181c24';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const total = SIGN_ATLAS.shopCells + SIGN_ATLAS.mallCells;
  for (let i = 0; i < total; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x0 = col * cw;
    const y0 = Math.round((row * size) / rows);
    const y1 = Math.round(((row + 1) * size) / rows);
    const ch = y1 - y0;
    if (i < SIGN_ATLAS.shopCells) {
      drawHorizontalCell(aCtx, eCtx, x0, y0, cw, ch, SHOPS[i % SHOPS.length], false);
    } else {
      drawHorizontalCell(aCtx, eCtx, x0, y0, cw, ch, MALLS[(i - SIGN_ATLAS.shopCells) % MALLS.length], true);
    }
  }

  return {
    albedoTex: makeCanvasTexture(albedoCanvas),
    emissiveTex: makeCanvasTexture(emissiveCanvas),
  };
}

function drawVerticalCell(aCtx, eCtx, x0, y0, cw, ch, def) {
  aCtx.save();
  eCtx.save();
  aCtx.beginPath();
  aCtx.rect(x0, y0, cw, ch);
  aCtx.clip();
  eCtx.beginPath();
  eCtx.rect(x0, y0, cw, ch);
  eCtx.clip();

  aCtx.fillStyle = def.bg;
  aCtx.fillRect(x0, y0, cw, ch);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(x0, y0, cw, ch);

  for (const target of [aCtx, eCtx]) {
    target.strokeStyle = def.neon;
    target.lineWidth = 6;
    target.strokeRect(x0 + 12, y0 + 6, cw - 24, ch - 12);
    target.strokeStyle = def.accent;
    target.lineWidth = 2.5;
    target.strokeRect(x0 + 24, y0 + 12, cw - 48, ch - 24);
  }

  const badgeCx = x0 + cw * 0.5;
  const badgeCy = y0 + 34;
  for (const target of [aCtx, eCtx]) {
    target.fillStyle = def.accent;
    target.beginPath();
    target.ellipse(badgeCx, badgeCy, 42, 16, 0, 0, Math.PI * 2);
    target.fill();
  }
  aCtx.save();
  aCtx.translate(badgeCx, badgeCy + 1);
  aCtx.scale(2.1, 0.85);
  aCtx.fillStyle = def.bg;
  aCtx.font = `900 22px ${FONT_HEAVY}`;
  aCtx.textAlign = 'center';
  aCtx.textBaseline = 'middle';
  aCtx.fillText(def.badge, 0, 0);
  aCtx.restore();

  const chars = Array.from(def.text);
  const n = chars.length;
  const topY = y0 + 64;
  const availH = ch - 82;
  const stepY = availH / n;
  const glyphPx = n <= 2 ? 78 : 58;

  for (let i = 0; i < n; i++) {
    const cy = topY + (i + 0.5) * stepY;
    for (const target of [aCtx, eCtx]) {
      target.save();
      target.translate(x0 + cw * 0.5, cy);
      target.scale(2.25, 0.92);
      target.font = `900 ${glyphPx}px ${FONT_HEAVY}`;
      target.textAlign = 'center';
      target.textBaseline = 'middle';
      target.fillStyle = def.neon;
      target.fillText(chars[i], 0, 0);
      target.restore();
    }
  }

  aCtx.restore();
  eCtx.restore();
}

function buildVerticalTextures() {
  const size = 1024;
  const { cols, rows } = VERTICAL_SIGN_ATLAS;
  const cw = size / cols;
  const ch = size / rows;

  const albedoSurf = createScaledCanvas2D(size, size);
  const emissiveSurf = createScaledCanvas2D(size, size);
  if (!albedoSurf || !emissiveSurf) return null;
  const { canvas: albedoCanvas, ctx: aCtx } = albedoSurf;
  const { canvas: emissiveCanvas, ctx: eCtx } = emissiveSurf;

  aCtx.fillStyle = '#141820';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < VERTICAL_SIGN_ATLAS.cells; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    drawVerticalCell(aCtx, eCtx, col * cw, row * ch, cw, ch, VERTICAL_SIGNS[i % VERTICAL_SIGNS.length]);
  }

  return {
    albedoTex: makeCanvasTexture(albedoCanvas),
    emissiveTex: makeCanvasTexture(emissiveCanvas),
  };
}

function drawRooftopCell(aCtx, eCtx, x0, y0, cw, ch, def) {
  aCtx.save();
  eCtx.save();
  aCtx.beginPath();
  aCtx.rect(x0, y0, cw, ch);
  aCtx.clip();
  eCtx.beginPath();
  eCtx.rect(x0, y0, cw, ch);
  eCtx.clip();

  // 背景漆面渐变 + 精致建筑竖向金属肋纹
  const grad = aCtx.createLinearGradient(x0, y0, x0, y0 + ch);
  grad.addColorStop(0, def.bg);
  grad.addColorStop(1, def.bg2);
  aCtx.fillStyle = grad;
  aCtx.fillRect(x0, y0, cw, ch);

  aCtx.fillStyle = def.lightBg ? 'rgba(90,60,30,0.05)' : 'rgba(255,255,255,0.035)';
  for (let sx = 0; sx < cw; sx += 20) {
    aCtx.fillRect(x0 + sx, y0, 3, ch);
  }

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(x0, y0, cw, ch);

  // 粗犷东亚屋顶看板金属外框 + 发光灯带内框
  aCtx.strokeStyle = def.border;
  aCtx.lineWidth = 7;
  aCtx.strokeRect(x0 + 10, y0 + 10, cw - 20, ch - 20);
  aCtx.strokeStyle = def.accent;
  aCtx.lineWidth = 2.5;
  aCtx.strokeRect(x0 + 22, y0 + 22, cw - 44, ch - 44);

  // 顶部与底部建筑灯条装饰
  aCtx.fillStyle = def.border;
  aCtx.fillRect(x0 + 28, y0 + 28, cw - 56, 6);
  aCtx.fillRect(x0 + 28, y0 + ch - 34, cw - 56, 6);

  // 左侧醒目矢量标识圆徽
  const badgeCx = x0 + 86;
  const badgeCy = y0 + ch * 0.5;
  aCtx.strokeStyle = def.border;
  aCtx.lineWidth = 3.5;
  aCtx.beginPath();
  aCtx.arc(badgeCx, badgeCy, 44, 0, Math.PI * 2);
  aCtx.stroke();
  drawVectorIcon(aCtx, def.icon, badgeCx, badgeCy, 56, def.fg, def.accent);

  // 巨幅醒目中文主标题 + 副标
  const tx = x0 + 150;
  const maxW = cw - 182;
  const titleFont = `900 84px ${FONT_HEAVY}`;
  const subFont = `800 22px ${FONT_LATIN}`;

  aCtx.fillStyle = def.lightBg ? 'rgba(60,20,15,0.16)' : 'rgba(0,0,0,0.48)';
  drawFittedText(aCtx, def.name, tx + 3, y0 + ch * 0.44 + 3, maxW, titleFont, 'left');
  aCtx.fillStyle = def.fg;
  drawFittedText(aCtx, def.name, tx, y0 + ch * 0.44, maxW, titleFont, 'left');

  aCtx.fillStyle = def.border;
  drawFittedText(aCtx, def.sub, tx + 2, y0 + ch * 0.77, maxW, subFont, 'left');

  // Emissive 夜景自发光：浅底看板整版柔和内透，深底看板大字 + 徽标 + 外框灯带璀璨发光
  if (def.lightBg) {
    eCtx.fillStyle = def.glow;
    eCtx.globalAlpha = 0.68;
    eCtx.fillRect(x0 + 18, y0 + 18, cw - 36, ch - 36);
    eCtx.globalAlpha = 1.0;
    eCtx.fillStyle = '#380e0e';
    drawFittedText(eCtx, def.name, tx, y0 + ch * 0.44, maxW, titleFont, 'left');
  } else {
    eCtx.strokeStyle = def.border;
    eCtx.lineWidth = 4.5;
    eCtx.strokeRect(x0 + 14, y0 + 14, cw - 28, ch - 28);
    eCtx.strokeStyle = def.border;
    eCtx.lineWidth = 3;
    eCtx.beginPath();
    eCtx.arc(badgeCx, badgeCy, 44, 0, Math.PI * 2);
    eCtx.stroke();
    drawVectorIcon(eCtx, def.icon, badgeCx, badgeCy, 56, def.glow, def.accent);
    eCtx.fillStyle = def.glow;
    drawFittedText(eCtx, def.name, tx, y0 + ch * 0.44, maxW, titleFont, 'left');
    eCtx.fillStyle = def.accent;
    eCtx.globalAlpha = 0.82;
    drawFittedText(eCtx, def.sub, tx + 2, y0 + ch * 0.77, maxW, subFont, 'left');
  }

  aCtx.restore();
  eCtx.restore();
}

function buildRooftopTextures() {
  const size = 1024;
  const { cols, rows } = ROOFTOP_SIGN_ATLAS;
  const cw = size / cols; // 512
  const ch = size / rows; // 256

  const albedoSurf = createScaledCanvas2D(size, size);
  const emissiveSurf = createScaledCanvas2D(size, size);
  if (!albedoSurf || !emissiveSurf) return null;
  const { canvas: albedoCanvas, ctx: aCtx } = albedoSurf;
  const { canvas: emissiveCanvas, ctx: eCtx } = emissiveSurf;

  aCtx.fillStyle = '#141820';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < ROOFTOP_SIGN_ATLAS.cells; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    drawRooftopCell(aCtx, eCtx, col * cw, row * ch, cw, ch, ROOFTOP_SIGNS[i % ROOFTOP_SIGNS.length]);
  }

  return {
    albedoTex: makeCanvasTexture(albedoCanvas),
    emissiveTex: makeCanvasTexture(emissiveCanvas),
  };
}

/** 水平店招图集格子 → UV 矩形 [u0, v0, u1, v1]（v 向上） */
export function signCellUV(cell) {
  const { cols, rows } = SIGN_ATLAS;
  const total = cols * rows;
  const idx = ((Math.floor(Number(cell) || 0) % total) + total) % total;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  const padU = 1.5 / 2048;
  const padV = 1.5 / 2048;
  return [u0 + padU, v0 + padV, u1 - padU, v1 - padV];
}

/** 竖向霓虹灯箱图集格子 → UV 矩形 [u0, v0, u1, v1]（v 向上） */
export function verticalSignCellUV(cell) {
  const { cols, rows } = VERTICAL_SIGN_ATLAS;
  const total = cols * rows;
  const idx = ((Math.floor(Number(cell) || 0) % total) + total) % total;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  const padU = 1.5 / 1024;
  const padV = 1.5 / 1024;
  return [u0 + padU, v0 + padV, u1 - padU, v1 - padV];
}

/** 屋顶巨幅钢架招牌图集格子 → UV 矩形 [u0, v0, u1, v1]（v 向上） */
export function rooftopSignCellUV(cell) {
  const { cols, rows } = ROOFTOP_SIGN_ATLAS;
  const total = cols * rows;
  const idx = ((Math.floor(Number(cell) || 0) % total) + total) % total;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  const padU = 1.5 / 1024;
  const padV = 1.5 / 1024;
  return [u0 + padU, v0 + padV, u1 - padU, v1 - padV];
}

function syncMaterialStates() {
  const show = _currentPbrMix > 0.05;
  if (_material) {
    _material.visible = show;
    _material.emissiveIntensity = _currentEmissiveShop * _currentPbrMix;
  }
  if (_verticalMaterial) {
    _verticalMaterial.visible = show;
    _verticalMaterial.emissiveIntensity = _currentEmissiveVertical * _currentPbrMix;
  }
  if (_rooftopMaterial) {
    _rooftopMaterial.visible = show;
    _rooftopMaterial.emissiveIntensity = _currentEmissiveRooftop * _currentPbrMix;
  }
}

export function setShopSignTimeOfDay(tod) {
  if (tod === 'night') {
    _currentEmissiveShop = 1.38;
    _currentEmissiveVertical = 1.48;
    _currentEmissiveRooftop = 1.55;
  } else if (tod === 'sunset' || tod === 'dusk') {
    _currentEmissiveShop = 0.72;
    _currentEmissiveVertical = 0.84;
    _currentEmissiveRooftop = 0.92;
  } else {
    _currentEmissiveShop = 0.08;
    _currentEmissiveVertical = 0.10;
    _currentEmissiveRooftop = 0.12;
  }
  syncMaterialStates();
}

export function setShopSignAtmosphere(atmo) {
  if (!atmo || typeof atmo !== 'object') return;
  if (typeof atmo.timeOfDay === 'string' && atmo.nightGlow === undefined && atmo.night === undefined) {
    setShopSignTimeOfDay(atmo.timeOfDay);
    return;
  }
  const n = Math.max(0, Math.min(1, Number(atmo.nightGlow ?? atmo.night ?? atmo.nightFactor ?? 0)));
  if (n <= 0.4) {
    const t = n / 0.4;
    _currentEmissiveShop = 0.08 + (0.72 - 0.08) * t;
    _currentEmissiveVertical = 0.10 + (0.84 - 0.10) * t;
    _currentEmissiveRooftop = 0.12 + (0.92 - 0.12) * t;
  } else {
    const t = (n - 0.4) / 0.6;
    _currentEmissiveShop = 0.72 + (1.38 - 0.72) * t;
    _currentEmissiveVertical = 0.84 + (1.48 - 0.84) * t;
    _currentEmissiveRooftop = 0.92 + (1.55 - 0.92) * t;
  }
  syncMaterialStates();
}

export function setShopSignPbrMix(mix) {
  const m = Number(mix);
  _currentPbrMix = Number.isFinite(m) ? Math.max(0, Math.min(1, m)) : 1.0;
  syncMaterialStates();
}

export function getShopSignMaterial() {
  if (_material) return _material;
  const textures = typeof document !== 'undefined' ? buildHorizontalTextures() : null;
  _material = new THREE.MeshStandardMaterial({
    map: textures ? textures.albedoTex : null,
    emissiveMap: textures ? textures.emissiveTex : null,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: _currentEmissiveShop * _currentPbrMix,
    roughness: 0.42,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
  });
  _material.name = 'ShopSignText';
  _material.userData.shared = true;
  _material.userData.isAnimeGlass = true;
  syncMaterialStates();
  return _material;
}

export function getVerticalSignMaterial() {
  if (_verticalMaterial) return _verticalMaterial;
  const textures = typeof document !== 'undefined' ? buildVerticalTextures() : null;
  _verticalMaterial = new THREE.MeshStandardMaterial({
    map: textures ? textures.albedoTex : null,
    emissiveMap: textures ? textures.emissiveTex : null,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: _currentEmissiveVertical * _currentPbrMix,
    roughness: 0.34,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
  });
  _verticalMaterial.name = 'VerticalNeonSigns';
  _verticalMaterial.userData.shared = true;
  _verticalMaterial.userData.isAnimeGlass = true;
  syncMaterialStates();
  return _verticalMaterial;
}

export function getRooftopSignMaterial() {
  if (_rooftopMaterial) return _rooftopMaterial;
  const textures = typeof document !== 'undefined' ? buildRooftopTextures() : null;
  _rooftopMaterial = new THREE.MeshStandardMaterial({
    map: textures ? textures.albedoTex : null,
    emissiveMap: textures ? textures.emissiveTex : null,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: _currentEmissiveRooftop * _currentPbrMix,
    roughness: 0.36,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
  });
  _rooftopMaterial.name = 'RooftopGiantSigns';
  _rooftopMaterial.userData.shared = true;
  _rooftopMaterial.userData.isAnimeGlass = true;
  syncMaterialStates();
  return _rooftopMaterial;
}
