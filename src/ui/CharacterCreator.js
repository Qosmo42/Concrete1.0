import * as THREE from 'three';
import { createDressingMirror } from './DressingMirror.js';
import { openRegistrationDesk } from './RegistrationDesk.js';
import {
  createStreetAvatar,
  DEFAULT_LOOK,
  FEMALE_DEFAULT_LOOK,
  EYE_STYLES,
  BROW_STYLES,
  MOUTH_STYLES,
  FACE_MARKS,
  ACCESSORY_STYLES,
  TOP_STYLES,
  EYE_COLOR_SWATCHES,
  HAIR_STYLES_BY_GENDER,
  BOTTOM_STYLES_BY_GENDER,
  LOOK_PRESETS_BY_GENDER,
  normalizeAvatarLook,
} from '../player/StreetAvatar.js';

/**
 * 网上柳州 · 四页签模块化动漫角色定制与公寓衣柜界面（CharacterCreator）
 * - 支持双模式：
 *   * mode = 'onboarding'（首次进城建档：登记柜台 → 3D 穿衣镜四页签定制 → 前往公安局办证）
 *   * mode = 'wardrobe'（江景公寓衣柜换装：保存新穿搭 / 取消）
 * - 四页签离散模块化捏脸换装（零滑块、零色轮、零系统 Emoji）：
 *   * Tab 1 精选套装（每性别 6 套柳州潮流预设 + 一键随机）
 *   * Tab 2 五官捏脸（眼型 6 + 瞳色 8 + 眉形 4 + 嘴型 4 + 脸部细节 5 + 肤色 5，自动切面部特写正面）
 *   * Tab 3 发型配饰（发型 6 + 发色 8 + 脸部/头部配饰 6 + 帽饰色板，自动切面部特写正面）
 *   * Tab 4 穿搭色板（上衣版型 5 + 下装款式 3 + 斜挎包开关 + 上衣/外套/下装/球鞋色板，自动切全身视角）
 * - 右侧 3D 实时旋转展示 StreetAvatar：严格复用主 engine.renderer 离屏渲染至内部 WebGLRenderTarget
 *   （严禁创建第二个 WebGLRenderer），Linear→sRGB LUT 精准色彩 + try...finally 100% 恢复 renderer 状态。
 */

const RT_W = 480;
const RT_H = 640;

const LINEAR_TO_SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

const LIUZHOU_NICKNAMES = [
  '螺蛳粉战神',
  '柳江浪里白条',
  '龙城车神',
  '窑埠青衫客',
  '文惠桥头客',
  '风情港夜行者',
  '马鞍山观星人',
  '紫荆花下客',
  '东门古渡客',
  '壶城漂移手',
  '五星街潮人',
  '百里江风',
  '白沙帆影',
  '桂B拓海',
  '青云早茶客',
  '江滨慢跑侠',
  '鱼峰清音',
  '龙城漫游者',
];

const CREATOR_TABS = Object.freeze([
  { id: 'presets', label: '精选套装', cam: 'full' },
  { id: 'face', label: '五官捏脸', cam: 'closeup' },
  { id: 'hair', label: '发型配饰', cam: 'closeup' },
  { id: 'outfit', label: '穿搭色板', cam: 'full' },
]);

const SWATCHES = {
  skin: [
    { name: '瓷白', hex: 0xf6d4bc },
    { name: '自然暖', hex: 0xe9b48f },
    { name: '浅蜜糖', hex: 0xdca078 },
    { name: '健康麦', hex: 0xc88961 },
    { name: '阳光古铜', hex: 0xa66d4a },
  ],
  hair: [
    { name: '曜石黑', hex: 0x1c1a22 },
    { name: '栗子棕', hex: 0x4a3126 },
    { name: '焦糖茶', hex: 0x7c4e32 },
    { name: '亚麻灰', hex: 0x76747d },
    { name: '冷雾蓝', hex: 0x2c4266 },
    { name: '柳江青', hex: 0x215c58 },
    { name: '紫荆粉', hex: 0xc97b96 },
    { name: '霜银白', hex: 0xe3e4ea },
  ],
  cap: [
    { name: '墨夜蓝', hex: 0x1e2330, brim: 0xff5a3c },
    { name: '象牙白', hex: 0xf2f2ec, brim: 0x8fe048 },
    { name: '柳江青', hex: 0x1e6b63, brim: 0xddecaf },
    { name: '珊瑚红', hex: 0xd94e4a, brim: 0xf7f1e3 },
    { name: '深炭黑', hex: 0x16181e, brim: 0xffb02e },
    { name: '雾紫荆', hex: 0x8b6794, brim: 0xf6e6f0 },
  ],
  hoodie: [
    { name: '米白', hex: 0xf2efe6 },
    { name: '柳江蓝', hex: 0x3b8ea5 },
    { name: '柠霜青', hex: 0x8eb86a },
    { name: '樱花粉', hex: 0xebb7c5 },
    { name: '曜石灰', hex: 0x343844 },
    { name: '暖杏橙', hex: 0xe89b5a },
  ],
  vest: [
    { name: '深碳灰', hex: 0x23272e, trim: 0xffb02e },
    { name: '奶白', hex: 0xf1ede2, trim: 0x8fe048 },
    { name: '藏青', hex: 0x25385c, trim: 0xffc857 },
    { name: '军绿', hex: 0x3c4d3e, trim: 0xddecaf },
    { name: '酒红', hex: 0x6e2b36, trim: 0xf5d491 },
    { name: '雾霾蓝', hex: 0x4a6378, trim: 0xe8f4f8 },
  ],
  pants: [
    { name: '工装橄榄', hex: 0x7d8063 },
    { name: '深丹宁', hex: 0x2e3748 },
    { name: '卡其沙', hex: 0xb59b78 },
    { name: '曜石黑', hex: 0x23252c },
    { name: '冷岩灰', hex: 0x5c646d },
    { name: '浅米灰', hex: 0xc9c4b8 },
  ],
  shoe: [
    { name: '白红拼', hex: 0xf6f4ef, accent: 0xff5a3c },
    { name: '白青柠', hex: 0xf7f8f3, accent: 0x8fe048 },
    { name: '黑青瓷', hex: 0x22262f, accent: 0x38d9c0 },
    { name: '奶咖', hex: 0xe8dfd1, accent: 0xc97b4b },
    { name: '樱粉白', hex: 0xf9f0f3, accent: 0xe67e9c },
  ],
};

function darkenHex(hex, factor = 0.84) {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

function hexToCss(hex) {
  return `#${(Number(hex) >>> 0).toString(16).padStart(6, '0')}`;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function getItemLabel(item) {
  return item?.label || item?.name || item?.id || '';
}

function getPresetLook(preset, gender) {
  if (!preset || typeof preset !== 'object') {
    return gender === 'female' ? FEMALE_DEFAULT_LOOK : DEFAULT_LOOK;
  }
  return preset.look && typeof preset.look === 'object' ? preset.look : preset;
}

function normalizeLook(base, fallbackGender = 'male') {
  const g =
    base?.gender === 'female'
      ? 'female'
      : base?.gender === 'male'
        ? 'male'
        : fallbackGender === 'female'
          ? 'female'
          : 'male';
  const merged = { ...(base || {}), gender: g };
  const L =
    typeof normalizeAvatarLook === 'function'
      ? { ...normalizeAvatarLook(merged) }
      : { ...(g === 'female' ? FEMALE_DEFAULT_LOOK : DEFAULT_LOOK), ...merged };
  L.gender = g;
  L.hoodieTrim = darkenHex(L.hoodie, 0.86);
  L.pantsPocket = darkenHex(L.pants, 0.84);
  L.brows = L.hair;
  return L;
}

function isSamePreset(currentLook, presetLook) {
  if (!currentLook || !presetLook) return false;
  const checkKeys = [
    'hairStyle',
    'bottomStyle',
    'topStyle',
    'eyeStyle',
    'eyes',
    'browStyle',
    'mouthStyle',
    'faceMark',
    'accessory',
    'showBag',
    'hair',
    'hoodie',
    'vest',
    'pants',
  ];
  for (let i = 0; i < checkKeys.length; i++) {
    const k = checkKeys[i];
    if (presetLook[k] !== undefined && currentLook[k] !== presetLook[k]) return false;
  }
  return true;
}

const ICON = {
  sparkle: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.6l1.6 4.4 4.4 1.6-4.4 1.6L10 14.6l-1.6-4.4L4 8.6 8.4 7 10 2.6z"/><path d="M15.6 13.8v2.6M14.3 15.1h2.6"/></svg>`,
  rotate: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 10a6 6 0 1 1-1.8-4.2"/><path d="M16.2 3.8v3h-3"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.4l3.6 3.6 7.4-7.8"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  zoom: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.2" cy="9.2" r="5.4"/><path d="M13.2 13.2L17 17M9.2 6.8v4.8M6.8 9.2h4.8"/></svg>`,
  smile: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.8"/><path d="M7.2 11.6c.7 1.3 1.7 1.9 2.8 1.9s2.1-.6 2.8-1.9"/><circle cx="7.7" cy="8.4" r=".7" fill="currentColor"/><circle cx="12.3" cy="8.4" r=".7" fill="currentColor"/></svg>`,
  cool: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.8"/><path d="M7.3 12.4h5.4"/><path d="M6.8 8.4h2.2M11 8.4h2.2"/></svg>`,
};

const CSS = `
#lz-char-creator{
  position:fixed;inset:0;z-index:52;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:#14181f;user-select:none;
  background:
    radial-gradient(ellipse 64% 52% at 76% 18%,rgba(204,247,58,.20),transparent 58%),
    radial-gradient(ellipse 58% 52% at 18% 86%,rgba(0,184,148,.12),transparent 62%),
    linear-gradient(145deg,#f4f6f9 0%,#eef2f7 52%,#f8fafc 100%);
  display:grid;grid-template-rows:auto minmax(0,1fr);
  padding:clamp(16px,2.8vh,28px) clamp(20px,3.6vw,50px);
  gap:clamp(12px,1.8vh,20px);
  animation:ccFade .22s cubic-bezier(.2,.8,.2,1);
}
#lz-char-creator[hidden]{display:none}
@keyframes ccFade{from{opacity:0}to{opacity:1}}

.cc-top{
  display:flex;align-items:flex-end;justify-content:space-between;gap:16px;
  padding-bottom:12px;border-bottom:2.5px solid #14181f;
}
.cc-eyebrow{
  display:inline-block;padding:3px 10px;border-radius:4px;
  background:#14181f;color:#ccf73a;
  font-family:var(--font-display);font-size:10.5px;font-weight:800;
  letter-spacing:.20em;
}
.cc-title{
  margin-top:6px;
  font:italic 900 clamp(26px,3.6vh,38px)/.98 var(--font-display);
  letter-spacing:.02em;color:#14181f;
  transform:skew(-5deg);transform-origin:left bottom;
}
.cc-top-right{display:flex;align-items:center;gap:10px}
.cc-step-pill{
  padding:6px 13px;border-radius:99px;font-size:11.5px;font-weight:800;letter-spacing:.08em;
  background:#ffffff;border:2px solid #14181f;color:#14181f;
  box-shadow:3px 3px 0 #ccf73a;
}
.cc-close{
  all:unset;cursor:pointer;width:36px;height:36px;border-radius:10px;
  display:grid;place-items:center;color:#14181f;
  background:#ffffff;border:2px solid #14181f;
  transition:background .15s,color .15s;
}
.cc-close[hidden]{display:none}
.cc-close svg{width:17px;height:17px}
.cc-close:hover{background:#14181f;color:#ccf73a}

.cc-body{
  display:grid;
  grid-template-columns:minmax(360px,480px) minmax(0,1fr);
  gap:clamp(16px,2.2vw,30px);
  min-height:0;
}
@media (max-width:860px) and (orientation:portrait){
  .cc-body{grid-template-columns:1fr;grid-template-rows:minmax(220px,36vh) 1fr}
  .cc-stage{order:-1}
}
@media (max-height:560px) and (orientation:landscape){
  #lz-char-creator:not(.cc-desk){padding:8px 12px;gap:8px}
  #lz-char-creator:not(.cc-desk) .cc-top{padding-bottom:6px;gap:8px}
  #lz-char-creator:not(.cc-desk) .cc-title{font-size:17px}
  #lz-char-creator:not(.cc-desk) .cc-sub{display:none}
  #lz-char-creator:not(.cc-desk) .cc-body{grid-template-columns:minmax(260px, 56%) minmax(180px, 1fr);gap:10px}
  #lz-char-creator:not(.cc-desk) .cc-tabs{padding:6px 8px;gap:4px}
  #lz-char-creator:not(.cc-desk) .cc-tab{padding:5px 4px;font-size:11px}
  #lz-char-creator:not(.cc-desk) .cc-scroll{padding:8px 10px;gap:8px}
  #lz-char-creator:not(.cc-desk) .cc-actions{padding:7px 10px;gap:8px}
  #lz-char-creator:not(.cc-desk) .cc-btn-primary,
  #lz-char-creator:not(.cc-desk) .cc-btn-cancel{padding:8px 12px;font-size:12.5px}
  #lz-char-creator:not(.cc-desk) .cc-stage-hint{bottom:6px;padding:3px 10px;font-size:10.5px}
  #lz-char-creator:not(.cc-desk) .cc-stage-tools{top:8px;right:8px;gap:4px}
  #lz-char-creator:not(.cc-desk) .cc-mini-btn{padding:4px 8px;font-size:11px}
}

.cc-panel{
  display:flex;flex-direction:column;min-height:0;overflow:hidden;
  background:#ffffff;
  border:2.5px solid #14181f;border-radius:16px;
  box-shadow:6px 6px 0 rgba(20,24,31,.14);
}
.cc-tabs{
  display:grid;grid-template-columns:repeat(4,1fr);gap:6px;
  padding:12px 16px 10px;
  border-bottom:2px solid #e2e8f0;
  background:#f8fafc;
}
.cc-tab{
  all:unset;cursor:pointer;text-align:center;
  padding:8px 4px;border-radius:9px;
  font-size:12px;font-weight:900;letter-spacing:.03em;white-space:nowrap;
  background:#ffffff;border:1.8px solid #cbd5e1;color:#334155;
  transition:background .14s,color .14s,border-color .14s,box-shadow .14s,transform .12s;
}
.cc-tab:hover{border-color:#14181f;color:#14181f;transform:translateY(-1px)}
.cc-tab.active{
  background:#14181f;color:#ccf73a;border-color:#14181f;
  box-shadow:2.5px 2.5px 0 #ccf73a;
}

.cc-scroll{
  flex:1;min-height:0;overflow-y:auto;padding:16px 18px;
  display:flex;flex-direction:column;gap:14px;
}
.cc-scroll::-webkit-scrollbar{width:5px}
.cc-scroll::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:3px}

.cc-field{display:flex;flex-direction:column;gap:8px}
.cc-field[hidden],.cc-seg[hidden]{display:none!important}
.cc-seg-row.wardrobe-only{grid-template-columns:1fr}
.cc-seg-row.wardrobe-only .cc-mini-btn{justify-content:center;padding:10px 14px}
.cc-lbl-row{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12.5px;font-weight:800;letter-spacing:.05em;color:#14181f;
}
.cc-lbl-row small{font-family:var(--font-display);font-size:10px;font-weight:800;letter-spacing:.14em;color:#00a383}

.cc-mini-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:7px 11px;border-radius:9px;font-size:12px;font-weight:800;white-space:nowrap;
  background:#ffffff;border:2px solid #14181f;color:#14181f;
  box-shadow:2px 2px 0 rgba(20,24,31,.14);
  transition:background .14s,color .14s,transform .14s,box-shadow .14s;
}
.cc-mini-btn svg{width:14px;height:14px;flex-shrink:0}
.cc-mini-btn:hover{background:#14181f;color:#ccf73a;transform:translateY(-1px)}
.cc-mini-btn.active{background:#14181f;color:#ccf73a;box-shadow:2px 2px 0 #ccf73a}

.cc-style-grid{display:flex;flex-wrap:wrap;gap:7px;padding:2px 0}
.cc-style-btn{
  all:unset;cursor:pointer;padding:7px 12px;border-radius:8px;
  font-size:12px;font-weight:800;letter-spacing:.03em;white-space:nowrap;
  background:#f4f6f9;border:1.5px solid #cbd5e1;color:#334155;
  transition:background .14s,border-color .14s,color .14s,box-shadow .14s;
}
.cc-style-btn:hover{background:#e8edf3;color:#14181f;border-color:#14181f}
.cc-style-btn.active{
  background:#14181f;border-color:#14181f;color:#ccf73a;
  box-shadow:2px 2px 0 #ccf73a;
}

.cc-preset-grid{
  display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;
}
.cc-preset-card{
  all:unset;cursor:pointer;
  display:flex;flex-direction:column;gap:7px;
  padding:11px 12px;border-radius:11px;
  background:#f4f6f9;border:2px solid #cbd5e1;color:#14181f;
  transition:background .14s,border-color .14s,box-shadow .14s,transform .12s;
}
.cc-preset-card:hover{
  background:#ffffff;border-color:#14181f;transform:translateY(-1px);
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
}
.cc-preset-card.active{
  background:#14181f;border-color:#14181f;color:#ccf73a;
  box-shadow:3px 3px 0 #ccf73a;
}
.cc-preset-head{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
}
.cc-preset-name{font-size:13px;font-weight:900;letter-spacing:.03em}
.cc-preset-tag{
  font-size:10px;font-weight:800;padding:2px 6px;border-radius:99px;
  background:rgba(20,24,31,.08);color:#475569;white-space:nowrap;
}
.cc-preset-card.active .cc-preset-tag{background:rgba(204,247,58,.18);color:#ccf73a}
.cc-preset-dots{display:flex;align-items:center;gap:5px}
.cc-preset-dot{
  width:14px;height:14px;border-radius:50%;
  border:1.5px solid rgba(20,24,31,.35);
}
.cc-preset-card.active .cc-preset-dot{border-color:rgba(255,255,255,.55)}

.cc-seg-row{display:grid;grid-template-columns:1fr 1fr auto;gap:8px}
.cc-seg{
  all:unset;cursor:pointer;padding:9px 10px;border-radius:9px;text-align:center;
  font-size:12.5px;font-weight:800;letter-spacing:.03em;
  background:#f4f6f9;border:1.5px solid #cbd5e1;color:#334155;
  transition:background .15s,color .15s,border-color .15s,box-shadow .15s;
}
.cc-seg:hover{background:#e8edf3;color:#14181f;border-color:#14181f}
.cc-seg.active{
  background:#14181f;color:#ccf73a;border-color:#14181f;
  box-shadow:0 3px 0 #ccf73a;
}

.cc-swatch-grid{display:flex;flex-wrap:wrap;gap:10px;padding:5px 4px 7px}
.cc-swatch{
  all:unset;cursor:pointer;position:relative;
  width:32px;height:32px;border-radius:9px;
  border:2px solid rgba(20,24,31,.28);
  box-shadow:inset 0 1px 2px rgba(255,255,255,.35),0 2px 5px rgba(20,24,31,.12);
  transition:transform .14s,border-color .14s,box-shadow .14s;
  overflow:hidden;
}
.cc-swatch:hover{transform:translateY(-2px);border-color:#14181f}
.cc-swatch.active{
  border-color:#14181f;transform:scale(1.1);
  box-shadow:0 0 0 2px #ffffff,0 0 0 4.5px #14181f,3px 3px 0 3px #ccf73a;
}
.cc-swatch-dot{
  position:absolute;right:2px;bottom:2px;width:9px;height:9px;border-radius:50%;
  border:1.5px solid rgba(20,24,31,.45);
}

.cc-actions{
  padding:13px 18px 16px;border-top:2px solid #e2e8f0;
  background:#f8fafc;display:flex;gap:10px;
}
.cc-btn-primary{
  all:unset;cursor:pointer;flex:1;position:relative;overflow:hidden;
  display:flex;align-items:center;justify-content:center;gap:8px;
  padding:13px 18px;border-radius:10px;
  background:#ccf73a;color:#14181f;
  border:2.5px solid #14181f;
  font-size:14.5px;font-weight:900;letter-spacing:.05em;
  box-shadow:4px 4px 0 #14181f;
  transition:background .15s,transform .14s,box-shadow .14s;
}
.cc-btn-primary svg{width:16px;height:16px}
.cc-btn-primary:hover{background:#d8ff52;transform:translate(-1px,-1px);box-shadow:5px 5px 0 #14181f}
.cc-btn-cancel{
  all:unset;cursor:pointer;padding:13px 18px;border-radius:10px;
  background:#ffffff;border:2px solid #14181f;
  color:#14181f;font-size:13.5px;font-weight:800;
  transition:background .14s,color .14s;
}
.cc-btn-cancel[hidden]{display:none}
.cc-btn-cancel:hover{background:#14181f;color:#ccf73a}

/* 右侧 3D 明亮摄影棚展台 */
.cc-stage{
  position:relative;min-width:0;min-height:0;border-radius:16px;overflow:hidden;
  background:
    radial-gradient(ellipse 72% 58% at 50% 42%,#ffffff 0%,#e9eff5 76%),
    linear-gradient(180deg,#f4f7fa,#e4ebf2);
  border:2.5px solid #14181f;
  box-shadow:6px 6px 0 rgba(20,24,31,.14);
  display:grid;place-items:center;
}
.cc-stage::before,.cc-stage::after{
  content:"";position:absolute;width:16px;height:16px;pointer-events:none;
  border-color:#14181f;border-style:solid;opacity:.7;z-index:2;
}
.cc-stage::before{left:12px;top:12px;border-width:2px 0 0 2px}
.cc-stage::after{right:12px;bottom:12px;border-width:0 2px 2px 0}
.cc-canvas{
  max-width:100%;max-height:100%;width:auto;height:100%;aspect-ratio:480 / 640;
  object-fit:contain;display:block;cursor:grab;touch-action:none;
}
.cc-canvas:active{cursor:grabbing}
.cc-stage-hint{
  position:absolute;left:50%;bottom:16px;transform:translateX(-50%);
  padding:6px 14px;border-radius:99px;font-size:11.5px;font-weight:800;
  background:#ffffff;border:2px solid #14181f;
  color:#14181f;box-shadow:3px 3px 0 rgba(20,24,31,.14);pointer-events:none;white-space:nowrap;
}
.cc-stage-tools{
  position:absolute;right:14px;top:14px;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:7px;
  max-width:calc(100% - 28px);z-index:3;
}
#viewport.cc-mirror-active {position:fixed;inset:0;z-index:9989}
#lz-char-creator.cc-desk {display:block;padding:0;background:transparent;z-index:9990;color:#14181f}
#lz-char-creator.cc-desk[hidden] {display:none}
.cc-quick {display:none}
.cc-fields {display:flex;flex-direction:column;gap:14px}
[data-cc-tab-content] {display:flex;flex-direction:column;gap:15px}
.cc-desk [data-cc-tab-content] {gap:13px}
.cc-desk .cc-top,.cc-desk .cc-lbl-row small,.cc-desk .cc-stage::before,.cc-desk .cc-stage::after {display:none}
.cc-desk .cc-body {height:100%;display:flex;align-items:center;justify-content:flex-end;padding:0 5.5vw}
.cc-desk .cc-stage {position:absolute;inset:3% 45% 2% 6%;background:none;border:0;box-shadow:none;border-radius:0}
.cc-desk .cc-canvas {width:100%;height:100%;opacity:0;touch-action:none}
.cc-desk .cc-stage-tools {position:static;justify-content:flex-start;max-width:100%;margin-top:4px}
.cc-desk .cc-stage-hint,.cc-desk .cc-stage-tools button {background:#ffffff;color:#14181f;border:2px solid #14181f;border-radius:8px;box-shadow:3px 3px 0 rgba(20,24,31,.16)}
.cc-desk .cc-stage-tools button:hover,.cc-desk .cc-stage-tools button.active {background:#14181f;color:#ccf73a}
.cc-desk .cc-stage-hint {bottom:1%;font-size:12.5px}
.cc-desk .cc-panel {position:relative;width:clamp(340px,38vw,510px);max-height:86%;max-height:86dvh;background:#f4f6f9;border:2.5px solid #14181f;border-radius:16px;box-shadow:7px 7px 0 rgba(20,24,31,.20)}
.cc-desk .cc-tabs {background:#ffffff;padding:10px 14px 9px}
.cc-desk .cc-scroll {padding:14px 18px 10px;gap:12px}
.cc-desk .cc-quick {display:block}
.cc-desk .cc-quick h2 {margin:0 0 2px;padding-bottom:6px;border-bottom:2.5px solid #14181f;font:italic 900 clamp(20px,1.9vw,24px)/1.1 var(--font-display);color:#14181f}
.cc-desk .cc-swatch {width:27px;height:27px;border-radius:7px;border:2px solid #14181f;box-shadow:none}
.cc-desk .cc-swatch.active {box-shadow:0 0 0 2px #ffffff,0 0 0 4px #14181f,2px 2px 0 2px #ccf73a;transform:scale(1.06)}
.cc-desk .cc-swatch-dot {display:none}
.cc-desk .cc-fields {padding:2px 0}
.cc-desk .cc-lbl-row {color:#14181f}
.cc-desk .cc-fields button:not(.cc-swatch):not(.cc-preset-card) {background:#ffffff;color:#14181f;border:1.5px solid #cbd5e1;box-shadow:none}
.cc-desk .cc-fields .cc-preset-card {background:#ffffff;border-color:#cbd5e1}
.cc-desk .cc-fields .active {background:#14181f!important;color:#ccf73a!important;border-color:#14181f!important;box-shadow:2px 2px 0 #ccf73a!important}
.cc-desk .cc-actions {background:#ffffff;border-top:2px solid #e2e8f0;padding:12px 18px 15px}
.cc-desk .cc-btn-primary {background:#ccf73a;color:#14181f;border:2.5px solid #14181f;border-radius:10px;box-shadow:4px 4px 0 #14181f;padding:11px 16px}
.cc-desk :is(button,select):focus-visible {outline:2px solid #00b894;outline-offset:2px}
@media(max-width:700px) and (orientation:portrait) {
 .cc-desk .cc-body {display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;align-items:stretch;padding:1dvh 5vw max(3dvh,env(safe-area-inset-bottom));gap:8px}
 .cc-desk .cc-stage {position:relative;inset:auto;grid-row:1;order:0}
 .cc-desk .cc-panel {width:100%;max-height:48dvh;grid-row:2}
 .cc-desk .cc-stage-tools button {padding:5px 8px;font-size:11px}
 .cc-desk .cc-scroll {padding:10px 14px 6px}
 .cc-desk .cc-actions {padding:8px 14px 12px}
}
@media(max-height:500px) and (orientation:landscape) {
 .cc-desk .cc-panel {max-height:94dvh;width:46%}
 .cc-desk .cc-tabs {padding:6px 10px 5px}
 .cc-desk .cc-scroll {padding:8px 12px 6px;gap:8px}
 .cc-desk .cc-actions {padding:7px 12px 8px}
 .cc-desk .cc-btn-primary {padding:8px 12px;font-size:13px}
 .cc-desk .cc-stage {right:50%}
 .cc-desk .cc-stage-tools button {font-size:11px;padding:4px 7px}
}
`;

export function createCharacterCreator({ engine, sound = null, onComplete = null, onCancel = null, validateName = null } = {}) {
  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);

  let styleEl = document.getElementById('lz-char-creator-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'lz-char-creator-style';
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
  }

  const root = document.createElement('div');
  root.id = 'lz-char-creator';
  root.hidden = true;
  root.innerHTML = `
    <header class="cc-top">
      <div>
        <div class="cc-eyebrow" data-cc-eyebrow>LIUZHOU RESIDENT · 角色建档</div>
        <div class="cc-title" data-cc-title>定制你的柳州形象</div>
      </div>
      <div class="cc-top-right">
        <span class="cc-step-pill" data-cc-step>STEP 1 / 2 · 形象定制</span>
        <button type="button" class="cc-close" data-cc-cancel hidden title="取消">${ICON.close}</button>
      </div>
    </header>

    <div class="cc-body">
      <aside class="cc-panel">
        <nav class="cc-tabs" data-cc-tabs>
          ${CREATOR_TABS.map(
            (t, idx) =>
              `<button type="button" class="cc-tab${idx === 0 ? ' active' : ''}" data-cc-tab="${t.id}">${escapeHtml(t.label)}</button>`
          ).join('')}
        </nav>

        <div class="cc-scroll" data-cc-scroll>
          <div class="cc-quick">
            <h2>整理形象</h2>
          </div>
          <div class="cc-fields" data-cc-fields>
            <div data-cc-tab-content></div>
          </div>
        </div>

        <div class="cc-actions">
          <button type="button" class="cc-btn-cancel" data-cc-cancel hidden>取消</button>
          <button type="button" class="cc-btn-primary" data-cc-submit>${ICON.check}<span data-cc-submit-lbl>确认形象 · 拍证件照</span></button>
        </div>
      </aside>

      <section class="cc-stage">
        <div class="cc-stage-tools">
          <button type="button" class="cc-mini-btn" data-cc-cam-mode title="切换全身 / 面部特写视角">${ICON.zoom}<span data-cc-cam-lbl>面部特写</span></button>
          <button type="button" class="cc-mini-btn" data-cc-expr="happy" title="开心表情预览">${ICON.smile}<span>开心</span></button>
          <button type="button" class="cc-mini-btn" data-cc-expr="neutral" title="酷冷常态预览">${ICON.cool}<span>酷冷</span></button>
          <button type="button" class="cc-mini-btn" data-cc-wave title="挥手动作预览">${ICON.sparkle}<span>挥手</span></button>
          <button type="button" class="cc-mini-btn" data-cc-reset-rot title="重置视角">${ICON.rotate}<span>正面</span></button>
        </div>
        <canvas class="cc-canvas" width="${RT_W}" height="${RT_H}" data-cc-canvas></canvas>
        <div class="cc-stage-hint">左右拖拽 360° 旋转角色 · 实时 3D 渲染</div>
      </section>
    </div>
  `;
  document.body.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const eyebrowEl = $('[data-cc-eyebrow]');
  const titleEl = $('[data-cc-title]');
  const stepEl = $('[data-cc-step]');
  const scrollEl = $('[data-cc-scroll]');
  const tabContentEl = $('[data-cc-tab-content]');
  const camModeBtn = $('[data-cc-cam-mode]');
  const camModeLbl = $('[data-cc-cam-lbl]');
  const submitLbl = $('[data-cc-submit-lbl]');
  const displayCanvas = $('[data-cc-canvas]');
  const displayCtx = displayCanvas.getContext('2d');
  const displayImageData = displayCtx.createImageData(RT_W, RT_H);

  const stage = $('.cc-stage');
  const fieldsWrap = $('[data-cc-fields]');
  const previewTools = $('.cc-stage-tools');
  let mirror = null;
  let resumeWorld = false;
  let opened = false;
  let closeRegistration = null;
  let disposed = false;
  let mode = 'onboarding';
  let activeTab = 'presets'; // 'presets' | 'face' | 'hair' | 'outfit'
  let gender = 'male';
  let lockedName = '';
  let lockedGender = 'male';
  let currentLook = normalizeLook(DEFAULT_LOOK, 'male');
  let yaw = 0.22;
  let targetYaw = 0.22;
  let camMode = 'full'; // 'full' | 'closeup'
  let previewExpr = 'neutral'; // 'neutral' | 'happy'
  const camCurPos = new THREE.Vector3(0, 0.95, 4.63);
  const camCurLook = new THREE.Vector3(0, 0.83, 0);
  const CAM_PRESETS = {
    full: { pos: new THREE.Vector3(0, 0.95, 4.63), look: new THREE.Vector3(0, 0.83, 0) },
    closeup: { pos: new THREE.Vector3(0, 1.46, 2.00), look: new THREE.Vector3(0, 1.41, 0) },
  };
  let dragging = false;
  let dragStartX = 0;
  let dragStartYaw = 0;
  let rafId = 0;
  let lastFrameT = 0;
  let waveTimer = 0;
  let previewDirty = true;
  let cachedStageRect = null;
  let stageResizeObserver = null;

  function refreshStageRect() {
    if (!stage) return null;
    cachedStageRect = stage.getBoundingClientRect();
    return cachedStageRect;
  }
  if (stage && typeof ResizeObserver !== 'undefined') {
    stageResizeObserver = new ResizeObserver(() => {
      cachedStageRect = stage.getBoundingClientRect();
      if (opened) markPreviewDirty();
    });
    stageResizeObserver.observe(stage);
  }
  const onWindowResize = () => {
    cachedStageRect = null;
    if (opened) markPreviewDirty();
  };
  window.addEventListener('resize', onWindowResize);

  // ---------- 独立离屏 3D 预览舞台（严格复用主 engine.renderer） ----------
  let rt = null;
  let pixelBuf = null;
  let studioScene = null;
  let studioCam = null;
  let avatarHolder = null;
  let previewAvatar = null;
  let studioDisposables = [];
  const prevClearColor = new THREE.Color();

  function disposeStudio() {
    if (previewAvatar) {
      previewAvatar.removeFromParent();
      previewAvatar.dispose?.();
      previewAvatar = null;
    }
    for (let i = 0; i < studioDisposables.length; i++) {
      try {
        studioDisposables[i]?.dispose?.();
      } catch {
        // ignore
      }
    }
    studioDisposables = [];
    if (rt) {
      try {
        rt.dispose();
      } catch {
        // ignore
      }
      rt = null;
    }
    pixelBuf = null;
    studioScene = null;
    studioCam = null;
    avatarHolder = null;
  }

  function scheduleTick() {
    if (!opened || disposed || rafId) return;
    rafId = requestAnimationFrame(tickLoop);
  }

  function markPreviewDirty() {
    previewDirty = true;
    scheduleTick();
  }

  function ensureStudio() {
    if (studioScene) return;
    rt = new THREE.WebGLRenderTarget(RT_W, RT_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
    });
    pixelBuf = new Uint8Array(RT_W * RT_H * 4);

    studioScene = new THREE.Scene();
    studioScene.background = new THREE.Color(0xeef3f7);

    studioCam = new THREE.PerspectiveCamera(30, RT_W / RT_H, 0.1, 30);
    studioCam.position.copy(camCurPos);
    studioCam.lookAt(camCurLook);
    studioCam.layers.set(0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.45);
    const key = new THREE.DirectionalLight(0xfff9f0, 2.05);
    key.position.set(3.2, 5.2, 4.4);
    const rim = new THREE.DirectionalLight(0xccf73a, 0.72);
    rim.position.set(-3.4, 3.6, -3.2);
    studioScene.add(hemi, key, rim);

    // 明亮摄影棚展台底盘 + 荧光青柠光环
    const pedGeo = new THREE.CylinderGeometry(0.68, 0.74, 0.08, 36);
    const pedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.08 });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.04;
    const ringGeo = new THREE.RingGeometry(0.65, 0.71, 48);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x14181f, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.003;
    const limeGeo = new THREE.RingGeometry(0.71, 0.75, 48);
    const limeMat = new THREE.MeshBasicMaterial({ color: 0xccf73a, side: THREE.DoubleSide });
    const limeRing = new THREE.Mesh(limeGeo, limeMat);
    limeRing.rotation.x = -Math.PI / 2;
    limeRing.position.y = 0.002;
    studioDisposables = [pedGeo, pedMat, ringGeo, ringMat, limeGeo, limeMat];
    studioScene.add(ped, ring, limeRing);

    avatarHolder = new THREE.Group();
    studioScene.add(avatarHolder);
  }

  function rebuildPreviewAvatar() {
    if (!mirror) ensureStudio();
    if (previewAvatar) {
      previewAvatar.removeFromParent();
      previewAvatar.dispose?.();
      previewAvatar = null;
    }
    previewAvatar = createStreetAvatar(engine?.materials || null, currentLook);
    previewAvatar.traverse((o) => {
      o.layers.set(0);
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
      }
    });
    (mirror?.holder || avatarHolder).add(previewAvatar);
    renderPreviewFrame(0);
    markPreviewDirty();
  }

  function renderPreviewFrame(dt) {
    const renderer = engine?.renderer;
    if (!renderer || (!mirror && !rt)) return;

    const camTarget = CAM_PRESETS[camMode] || CAM_PRESETS.full;
    const camLerp = dt > 0 ? Math.min(1, dt * 8.5) : 1;
    camCurPos.lerp(camTarget.pos, camLerp);
    camCurLook.lerp(camTarget.look, camLerp);
    if (!mirror) {
      studioCam.position.copy(camCurPos);
      studioCam.lookAt(camCurLook);
    }

    yaw += (targetYaw - yaw) * (dt > 0 ? Math.min(1, dt * 10) : 1);
    if (previewAvatar) {
      previewAvatar.rotation.y = yaw;
      let emoteObj = null;
      if (waveTimer > 0) {
        waveTimer = Math.max(0, waveTimer - dt);
        const t = 1.6 - waveTimer;
        emoteObj = {
          def: {
            id: 'wave',
            face: 'happy',
            pose: (pt) => ({
              sR: [0.15, 0, -2.55],
              eR: [-0.45 + Math.sin(pt * 11) * 0.4, 0, 0],
              hR: [0, 0, 0],
              neck: [0, -0.12, 0.08],
            }),
          },
          t,
          w: Math.min(1, Math.min(t / 0.2, waveTimer / 0.25)),
        };
      }
      previewAvatar.userData?.animate?.(dt, {
        speed: 0,
        grounded: true,
        velY: 0,
        turnRate: 0,
        face: waveTimer > 0 ? 'happy' : previewExpr,
        emote: emoteObj,
      });
    }

    if (mirror) {
      const bounds = cachedStageRect || refreshStageRect();
      if (bounds) mirror.render(camMode === 'closeup', bounds);
      return;
    }
    const prevRT = renderer.getRenderTarget();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    const prevShadowAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : false;
    const prevShadowNeeds = renderer.shadowMap ? renderer.shadowMap.needsUpdate : false;
    const prevToneMapping = renderer.toneMapping;
    const prevExposure = renderer.toneMappingExposure;
    const prevColorSpace = renderer.outputColorSpace;
    const prevXrEnabled = renderer.xr ? renderer.xr.enabled : false;

    try {
      if (renderer.xr) renderer.xr.enabled = false;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
      }
      renderer.autoClear = true;
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0xeef3f7, 1);
      renderer.clear(true, true, false);
      renderer.render(studioScene, studioCam);
      renderer.readRenderTargetPixels(rt, 0, 0, RT_W, RT_H, pixelBuf);

      const dst = displayImageData.data;
      const rowBytes = RT_W * 4;
      for (let y = 0; y < RT_H; y++) {
        const srcRow = (RT_H - 1 - y) * rowBytes;
        const dstRow = y * rowBytes;
        for (let x = 0; x < rowBytes; x += 4) {
          dst[dstRow + x] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x]];
          dst[dstRow + x + 1] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 1]];
          dst[dstRow + x + 2] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 2]];
          dst[dstRow + x + 3] = 255;
        }
      }
      displayCtx.putImageData(displayImageData, 0, 0);
    } catch (err) {
      console.warn('[CharacterCreator] preview render failed:', err);
    } finally {
      renderer.setRenderTarget(prevRT);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = prevShadowAuto;
        renderer.shadowMap.needsUpdate = prevShadowNeeds;
      }
      renderer.toneMapping = prevToneMapping;
      renderer.toneMappingExposure = prevExposure;
      renderer.outputColorSpace = prevColorSpace;
      if (renderer.xr) renderer.xr.enabled = prevXrEnabled;
    }
  }

  function needsPreviewUpdate() {
    if (previewDirty || dragging || waveTimer > 0) return true;
    if (Math.abs(targetYaw - yaw) > 0.002) return true;
    const camTarget = CAM_PRESETS[camMode] || CAM_PRESETS.full;
    if (
      camCurPos.distanceToSquared(camTarget.pos) > 1e-5 ||
      camCurLook.distanceToSquared(camTarget.look) > 1e-5
    ) {
      return true;
    }
    return false;
  }

  function tickLoop(now) {
    rafId = 0;
    if (!opened || disposed) return;
    if (!needsPreviewUpdate()) {
      lastFrameT = 0;
      return;
    }
    if (lastFrameT > 0 && now - lastFrameT < 33) {
      rafId = requestAnimationFrame(tickLoop);
      return;
    }
    const dt = lastFrameT > 0 ? Math.min(0.05, (now - lastFrameT) / 1000) : 0.016;
    lastFrameT = now;
    previewDirty = false;
    const hadWave = waveTimer > 0;
    renderPreviewFrame(dt);
    if (hadWave && waveTimer <= 0) {
      updateStageExprUI();
    }
    if (needsPreviewUpdate()) {
      rafId = requestAnimationFrame(tickLoop);
    } else {
      lastFrameT = 0;
    }
  }

  function updateCamModeUI() {
    const isClose = camMode === 'closeup';
    if (camModeBtn) camModeBtn.classList.toggle('active', isClose);
    if (camModeLbl) camModeLbl.textContent = isClose ? '全身视角' : '面部特写';
  }

  function updateStageExprUI() {
    root.querySelectorAll('[data-cc-expr]').forEach((btn) => {
      btn.classList.toggle('active', waveTimer <= 0 && btn.dataset.ccExpr === previewExpr);
    });
    const waveBtn = $('[data-cc-wave]');
    if (waveBtn) waveBtn.classList.toggle('active', waveTimer > 0);
  }

  function renderSwatchRow(key, label, en, list, currentHex, attrName = 'data-cc-sw') {
    return `<div class="cc-field">
      <div class="cc-lbl-row"><span>${escapeHtml(label)}</span><small>${escapeHtml(en)}</small></div>
      <div class="cc-swatch-grid">
        ${list
          .map((sw, idx) => {
            const active = currentHex === sw.hex;
            const secHex = sw.brim ?? sw.trim ?? sw.accent ?? null;
            const title = getItemLabel(sw);
            return `<button type="button" class="cc-swatch${active ? ' active' : ''}" ${attrName}="${key}" data-cc-idx="${idx}" title="${escapeHtml(title)}" style="background:${hexToCss(sw.hex)}">${
              secHex != null ? `<span class="cc-swatch-dot" style="background:${hexToCss(secHex)}"></span>` : ''
            }</button>`;
          })
          .join('')}
      </div>
    </div>`;
  }

  function renderChipRow(label, en, items, activeId, attrName) {
    return `<div class="cc-field">
      <div class="cc-lbl-row"><span>${escapeHtml(label)}</span><small>${escapeHtml(en)}</small></div>
      <div class="cc-style-grid">
        ${items
          .map(
            (item) =>
              `<button type="button" class="cc-style-btn${activeId === item.id ? ' active' : ''}" ${attrName}="${escapeHtml(item.id)}">${escapeHtml(getItemLabel(item))}</button>`
          )
          .join('')}
      </div>
    </div>`;
  }

  function renderPanel() {
    root.querySelectorAll('[data-cc-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ccTab === activeTab);
    });
    updateStageExprUI();

    const isWardrobe = mode === 'wardrobe';
    const hairs = HAIR_STYLES_BY_GENDER[gender] || HAIR_STYLES_BY_GENDER.male || [];
    const bottoms = BOTTOM_STYLES_BY_GENDER[gender] || BOTTOM_STYLES_BY_GENDER.male || [];
    const presets = LOOK_PRESETS_BY_GENDER[gender] || LOOK_PRESETS_BY_GENDER.male || [];
    const topLabelMap = new Map((TOP_STYLES || []).map((t) => [t.id, getItemLabel(t)]));

    let html = '';

    if (activeTab === 'presets') {
      html += `<div class="cc-field" data-cc-gender-field>
        <div class="cc-lbl-row"><span>${isWardrobe ? '快速搭配' : '性别与风格'}</span><small>${isWardrobe ? 'QUICK OUTFIT' : 'GENDER & STYLE'}</small></div>
        <div class="cc-seg-row${isWardrobe ? ' wardrobe-only' : ''}" data-cc-seg-row>
          <button type="button" class="cc-seg${gender === 'male' ? ' active' : ''}" data-cc-gender="male"${isWardrobe ? ' hidden' : ''}>男 · 街头潮流</button>
          <button type="button" class="cc-seg${gender === 'female' ? ' active' : ''}" data-cc-gender="female"${isWardrobe ? ' hidden' : ''}>女 · 轻盈元气</button>
          <button type="button" class="cc-mini-btn" data-cc-rand-look title="一键随机形象">${ICON.sparkle}<span>一键随机</span></button>
        </div>
      </div>`;

      html += `<div class="cc-field">
        <div class="cc-lbl-row"><span>柳州精选套装</span><small>LIUZHOU PRESETS</small></div>
        <div class="cc-preset-grid">
          ${presets
            .map((p, idx) => {
              const pLook = getPresetLook(p, gender);
              const active = isSamePreset(currentLook, pLook);
              const pName = getItemLabel(p) || `套装 ${idx + 1}`;
              const topTag = topLabelMap.get(pLook.topStyle) || '街头风';
              const dotColors = [pLook.hair, pLook.hoodie, pLook.vest, pLook.pants].filter(
                (v) => typeof v === 'number' && Number.isFinite(v)
              );
              return `<button type="button" class="cc-preset-card${active ? ' active' : ''}" data-cc-preset="${idx}">
                <div class="cc-preset-head">
                  <span class="cc-preset-name">${escapeHtml(pName)}</span>
                  <span class="cc-preset-tag">${escapeHtml(topTag)}</span>
                </div>
                <div class="cc-preset-dots">
                  ${dotColors.map((hex) => `<span class="cc-preset-dot" style="background:${hexToCss(hex)}"></span>`).join('')}
                </div>
              </button>`;
            })
            .join('')}
        </div>
      </div>`;
    } else if (activeTab === 'face') {
      html += renderChipRow('眼型', 'EYE SHAPE', EYE_STYLES || [], currentLook.eyeStyle, 'data-cc-eye-style');
      html += renderSwatchRow('eyes', '瞳色', 'IRIS COLOR', EYE_COLOR_SWATCHES || [], currentLook.eyes, 'data-cc-eye-color');
      html += renderChipRow('眉形', 'EYEBROW', BROW_STYLES || [], currentLook.browStyle, 'data-cc-brow');
      html += renderChipRow('常态嘴型', 'MOUTH', MOUTH_STYLES || [], currentLook.mouthStyle, 'data-cc-mouth');
      html += renderChipRow('脸部细节', 'FACE MARK', FACE_MARKS || [], currentLook.faceMark, 'data-cc-face-mark');
      html += renderSwatchRow('skin', '肤色', 'SKIN TONE', SWATCHES.skin, currentLook.skin);
    } else if (activeTab === 'hair') {
      html += renderChipRow(
        gender === 'female' ? '发型与发饰' : '发型与帽型',
        'HAIR STYLE',
        hairs,
        currentLook.hairStyle,
        'data-cc-hair'
      );
      html += renderSwatchRow('hair', '发色', 'HAIR COLOR', SWATCHES.hair, currentLook.hair);
      html += renderChipRow('脸部 / 头部配饰', 'ACCESSORY', ACCESSORY_STYLES || [], currentLook.accessory, 'data-cc-accessory');
      html += renderSwatchRow(
        'cap',
        gender === 'female' ? '发饰 / 帽饰色板' : '帽饰色板',
        'HEADGEAR COLOR',
        SWATCHES.cap,
        currentLook.cap
      );
    } else if (activeTab === 'outfit') {
      html += renderChipRow('上衣版型', 'TOP SILHOUETTE', TOP_STYLES || [], currentLook.topStyle, 'data-cc-top');
      html += renderChipRow('下装款式', 'BOTTOM STYLE', bottoms, currentLook.bottomStyle, 'data-cc-bottom');
      html += `<div class="cc-field">
        <div class="cc-lbl-row"><span>斜挎包</span><small>CROSSBODY BAG</small></div>
        <div class="cc-style-grid">
          <button type="button" class="cc-style-btn${currentLook.showBag !== false ? ' active' : ''}" data-cc-bag="true">背斜挎包</button>
          <button type="button" class="cc-style-btn${currentLook.showBag === false ? ' active' : ''}" data-cc-bag="false">不背</button>
        </div>
      </div>`;
      html += renderSwatchRow('hoodie', gender === 'female' ? '内搭 / 主上衣' : '上衣主色', 'TOP COLOR', SWATCHES.hoodie, currentLook.hoodie);
      html += renderSwatchRow('vest', gender === 'female' ? '外套 / 开衫色' : '外套 / 坎肩色', 'OUTERWEAR', SWATCHES.vest, currentLook.vest);
      html += renderSwatchRow('pants', gender === 'female' ? '下装 / 裙装色' : '下装色', 'BOTTOM COLOR', SWATCHES.pants, currentLook.pants);
      html += renderSwatchRow('shoe', '球鞋配色', 'SHOES', SWATCHES.shoe, currentLook.shoe);
    }

    if (tabContentEl) {
      tabContentEl.innerHTML = html;
    }
  }

  function setActiveTab(nextTab, { autoCam = true } = {}) {
    const def = CREATOR_TABS.find((t) => t.id === nextTab) || CREATOR_TABS[0];
    activeTab = def.id;
    if (autoCam) {
      camMode = def.cam;
      if (camMode === 'closeup') {
        targetYaw = 0.06;
        if (activeTab === 'face') {
          previewExpr = 'neutral';
          waveTimer = 0;
        }
      }
      updateCamModeUI();
      markPreviewDirty();
    }
    if (scrollEl) scrollEl.scrollTop = 0;
    renderPanel();
  }

  function applySwatch(key, idx) {
    const sw = SWATCHES[key]?.[idx];
    if (!sw) return;
    currentLook[key] = sw.hex;
    if (key === 'cap' && sw.brim != null) currentLook.capBrim = sw.brim;
    if (key === 'vest' && sw.trim != null) currentLook.vestTrim = sw.trim;
    if (key === 'shoe' && sw.accent != null) currentLook.shoeAccent = sw.accent;
    currentLook = normalizeLook(currentLook, gender);
    renderPanel();
    rebuildPreviewAvatar();
  }

  function applyEyeColorSwatch(idx) {
    const sw = EYE_COLOR_SWATCHES?.[idx];
    if (!sw || typeof sw.hex !== 'number') return;
    currentLook = normalizeLook({ ...currentLook, gender, eyes: sw.hex }, gender);
    renderPanel();
    rebuildPreviewAvatar();
  }

  function applyPreset(idx) {
    const presets = LOOK_PRESETS_BY_GENDER[gender] || LOOK_PRESETS_BY_GENDER.male || [];
    const preset = presets[idx];
    if (!preset) return;
    currentLook = normalizeLook({ ...getPresetLook(preset, gender), gender }, gender);
    waveTimer = 1.25;
    renderPanel();
    rebuildPreviewAvatar();
  }

  function randomizeLook() {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const cap = pick(SWATCHES.cap);
    const vest = pick(SWATCHES.vest);
    const shoe = pick(SWATCHES.shoe);
    const hairs = HAIR_STYLES_BY_GENDER[gender] || HAIR_STYLES_BY_GENDER.male || [];
    const bottoms = BOTTOM_STYLES_BY_GENDER[gender] || BOTTOM_STYLES_BY_GENDER.male || [];
    const eyeSwatches = EYE_COLOR_SWATCHES || [{ hex: 0x1a1720 }];
    currentLook = normalizeLook(
      {
        ...currentLook,
        gender,
        hairStyle: pick(hairs).id,
        bottomStyle: pick(bottoms).id,
        topStyle: pick(TOP_STYLES).id,
        eyeStyle: pick(EYE_STYLES).id,
        eyes: pick(eyeSwatches).hex,
        browStyle: pick(BROW_STYLES).id,
        mouthStyle: pick(MOUTH_STYLES).id,
        faceMark: pick(FACE_MARKS).id,
        accessory: Math.random() < 0.45 ? 'none' : pick(ACCESSORY_STYLES).id,
        showBag: Math.random() < 0.65,
        skin: pick(SWATCHES.skin).hex,
        hair: pick(SWATCHES.hair).hex,
        cap: cap.hex,
        capBrim: cap.brim,
        hoodie: pick(SWATCHES.hoodie).hex,
        vest: vest.hex,
        vestTrim: vest.trim,
        pants: pick(SWATCHES.pants).hex,
        shoe: shoe.hex,
        shoeAccent: shoe.accent,
      },
      gender
    );
    waveTimer = 1.4;
    renderPanel();
    rebuildPreviewAvatar();
  }

  // ---------- 交互绑定 ----------
  root.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-cc-tab]');
    if (tabBtn) {
      sfx()?.playUiClick?.();
      setActiveTab(tabBtn.dataset.ccTab, { autoCam: true });
      return;
    }
    const gBtn = e.target.closest('[data-cc-gender]');
    if (gBtn) {
      if (mode === 'wardrobe') return;
      sfx()?.playUiClick?.();
      gender = gBtn.dataset.ccGender === 'female' ? 'female' : 'male';
      const firstPreset = (LOOK_PRESETS_BY_GENDER[gender] || [])[0];
      currentLook = normalizeLook(
        firstPreset ? getPresetLook(firstPreset, gender) : gender === 'female' ? FEMALE_DEFAULT_LOOK : DEFAULT_LOOK,
        gender
      );
      waveTimer = 1.3;
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const presetBtn = e.target.closest('[data-cc-preset]');
    if (presetBtn) {
      sfx()?.playUiClick?.();
      applyPreset(Number(presetBtn.dataset.ccPreset));
      return;
    }
    const eyeStyleBtn = e.target.closest('[data-cc-eye-style]');
    if (eyeStyleBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, eyeStyle: eyeStyleBtn.dataset.ccEyeStyle }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const eyeColorBtn = e.target.closest('[data-cc-eye-color]');
    if (eyeColorBtn) {
      sfx()?.playUiClick?.();
      applyEyeColorSwatch(Number(eyeColorBtn.dataset.ccIdx));
      return;
    }
    const browBtn = e.target.closest('[data-cc-brow]');
    if (browBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, browStyle: browBtn.dataset.ccBrow }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const mouthBtn = e.target.closest('[data-cc-mouth]');
    if (mouthBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, mouthStyle: mouthBtn.dataset.ccMouth }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const markBtn = e.target.closest('[data-cc-face-mark]');
    if (markBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, faceMark: markBtn.dataset.ccFaceMark }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const accBtn = e.target.closest('[data-cc-accessory]');
    if (accBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, accessory: accBtn.dataset.ccAccessory }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const topBtn = e.target.closest('[data-cc-top]');
    if (topBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, topStyle: topBtn.dataset.ccTop }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const bagBtn = e.target.closest('[data-cc-bag]');
    if (bagBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, showBag: bagBtn.dataset.ccBag === 'true' }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const hairBtn = e.target.closest('[data-cc-hair]');
    if (hairBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, hairStyle: hairBtn.dataset.ccHair }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    const bottomBtn = e.target.closest('[data-cc-bottom]');
    if (bottomBtn) {
      sfx()?.playUiClick?.();
      currentLook = normalizeLook({ ...currentLook, gender, bottomStyle: bottomBtn.dataset.ccBottom }, gender);
      renderPanel();
      rebuildPreviewAvatar();
      return;
    }
    if (e.target.closest('[data-cc-cam-mode]')) {
      sfx()?.playUiClick?.();
      camMode = camMode === 'full' ? 'closeup' : 'full';
      if (camMode === 'closeup') targetYaw = 0.06;
      updateCamModeUI();
      markPreviewDirty();
      return;
    }
    const exprBtn = e.target.closest('[data-cc-expr]');
    if (exprBtn) {
      sfx()?.playUiClick?.();
      previewExpr = exprBtn.dataset.ccExpr === 'happy' ? 'happy' : 'neutral';
      waveTimer = 0;
      updateStageExprUI();
      renderPreviewFrame(0);
      markPreviewDirty();
      return;
    }
    if (e.target.closest('[data-cc-rand-look]')) {
      sfx()?.playUiClick?.();
      randomizeLook();
      return;
    }
    const swBtn = e.target.closest('[data-cc-sw]');
    if (swBtn) {
      sfx()?.playUiClick?.();
      applySwatch(swBtn.dataset.ccSw, Number(swBtn.dataset.ccIdx));
      return;
    }
    if (e.target.closest('[data-cc-wave]')) {
      sfx()?.playEmotePop?.();
      waveTimer = 1.6;
      updateStageExprUI();
      markPreviewDirty();
      return;
    }
    if (e.target.closest('[data-cc-reset-rot]')) {
      sfx()?.playUiClick?.();
      targetYaw = 0.06;
      yaw = 0.06;
      renderPreviewFrame(0);
      markPreviewDirty();
      return;
    }
    if (e.target.closest('[data-cc-cancel]')) {
      sfx()?.playUiClick?.();
      close();
      onCancel?.();
      return;
    }
    if (e.target.closest('[data-cc-submit]')) {
      const isWardrobe = mode === 'wardrobe';
      const finalName = lockedName || (isWardrobe ? '柳州市民' : LIUZHOU_NICKNAMES[0]);
      const finalGender = isWardrobe ? lockedGender : gender;
      sfx()?.playTeleport?.();
      const payload = {
        name: finalName,
        gender: finalGender,
        avatarLook: normalizeLook({ ...currentLook, gender: finalGender }, finalGender),
      };
      close();
      onComplete?.(payload);
    }
  });

  displayCanvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragStartX = e.clientX;
    dragStartYaw = targetYaw;
    displayCanvas.setPointerCapture(e.pointerId);
    markPreviewDirty();
  });
  displayCanvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    targetYaw = dragStartYaw + (e.clientX - dragStartX) * 0.012;
    markPreviewDirty();
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    markPreviewDirty();
  };
  displayCanvas.addEventListener('pointerup', endDrag);
  displayCanvas.addEventListener('pointercancel', endDrag);

  const onKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Escape' && mode === 'wardrobe') {
      e.preventDefault();
      e.stopImmediatePropagation();
      sfx()?.playUiClick?.();
      close();
      onCancel?.();
    }
  };
  window.addEventListener('keydown', onKeyDown, { capture: true });

  function open({ mode: nextMode = 'onboarding', initialProfile = null, resumeAppearance = false } = {}) {
    if (disposed) return;
    mode = nextMode === 'wardrobe' ? 'wardrobe' : 'onboarding';
    gender = initialProfile?.gender === 'female' || initialProfile?.avatarLook?.gender === 'female' ? 'female' : 'male';
    lockedGender = gender;
    lockedName = (initialProfile?.name || '').trim() || (mode === 'onboarding' ? LIUZHOU_NICKNAMES[0] : '柳州市民');
    currentLook = normalizeLook(
      initialProfile?.avatarLook || (gender === 'female' ? FEMALE_DEFAULT_LOOK : DEFAULT_LOOK),
      gender
    );

    const isWardrobe = mode === 'wardrobe';
    if (isWardrobe) stage.prepend(previewTools);
    else fieldsWrap.append(previewTools);
    root.classList.toggle('cc-desk', !isWardrobe);
    $('.cc-stage-hint').textContent = isWardrobe ? '左右拖拽 360° 旋转角色' : '左右拖动转身';
    eyebrowEl.textContent = isWardrobe ? 'APARTMENT WARDROBE · 公寓衣柜' : 'LIUZHOU RESIDENT · 角色建档';
    titleEl.textContent = isWardrobe ? '更换柳州街头穿搭' : '定制你的柳州形象';
    stepEl.textContent = isWardrobe ? '江景公寓 · 衣柜换装' : 'STEP 1 / 2 · 形象定制';
    submitLbl.textContent = isWardrobe ? '保存新穿搭' : '确认形象 · 拍证件照';
    root.querySelectorAll('[data-cc-cancel]').forEach((el) => {
      el.hidden = !isWardrobe;
    });

    activeTab = 'presets';
    camMode = 'full';
    previewExpr = 'neutral';
    camCurPos.copy(CAM_PRESETS.full.pos);
    camCurLook.copy(CAM_PRESETS.full.look);
    updateCamModeUI();
    yaw = 0.22;
    targetYaw = 0.22;
    waveTimer = isWardrobe ? 1.2 : 0;
    opened = true;
    if (!isWardrobe && !resumeAppearance) {
      try {
        closeRegistration = openRegistrationDesk({
          engine,
          name: initialProfile?.name,
          validateName,
          onRegister(value) {
            closeRegistration = null;
            const trimmed = (value || '').trim();
            if (trimmed) lockedName = trimmed;
            sfx()?.playUiClick?.();
            showAppearance();
          },
        });
        return;
      } catch (error) {
        console.warn('[网上柳州] 登记柜台未能打开，使用角色登记表', error);
      }
    }
    showAppearance();
  }

  function showAppearance() {
    resumeWorld = Boolean(engine?.isRunning);
    engine?.pause?.();
    if (mode === 'onboarding') {
      mirror = createDressingMirror(engine.renderer);
      engine.renderer.domElement.classList.add('cc-mirror-active');
    }
    root.hidden = false;
    refreshStageRect();
    renderPanel();
    rebuildPreviewAvatar();
    lastFrameT = 0;
    cancelAnimationFrame(rafId);
    rafId = 0;
    markPreviewDirty();
  }

  function close() {
    if (!opened) return;
    opened = false;
    dragging = false;
    closeRegistration?.();
    closeRegistration = null;
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastFrameT = 0;
    root.hidden = true;
    if (mirror) {
      previewAvatar?.removeFromParent();
      previewAvatar?.dispose?.();
      previewAvatar = null;
      mirror.dispose();
      mirror = null;
      engine?.renderer?.domElement?.classList?.remove('cc-mirror-active');
    }
    disposeStudio();
    if (resumeWorld) {
      resumeWorld = false;
      engine?.resume?.();
    }
  }

  function dispose() {
    disposed = true;
    close();
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    window.removeEventListener('resize', onWindowResize);
    try {
      stageResizeObserver?.disconnect();
    } catch {
      // ignore
    }
    stageResizeObserver = null;
    disposeStudio();
    root.remove();
  }

  return {
    open,
    close,
    get isOpen() {
      return opened;
    },
    dispose,
  };
}
