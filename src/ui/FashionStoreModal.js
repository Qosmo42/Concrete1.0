import * as THREE from 'three';
import {
  createStreetAvatar,
  DEFAULT_LOOK,
  normalizeAvatarLook,
} from '../player/StreetAvatar.js';
import { EMOTE_BY_ID } from '../player/Emotes.js';
import {
  captureStudioThumbnail,
  getCachedStudioThumbnail,
} from './LiveStudioViewport.js';
import {
  OUTFIT_CATALOG,
  BACKPACK_CATALOG,
  HANDHELD_CATALOG,
  PRO_EMOTE_CATALOG,
  SUMMON_VFX_CATALOG,
  TITLE_FRAME_CATALOG,
  CHAT_BUBBLE_CATALOG,
  FRIEND_CARD_CATALOG,
  SCHOOL_UNIFORM_THEMES,
  DEFAULT_EQUIPPED_COSMETICS,
  resolveSchoolUniformTheme,
  getWardrobeItem,
  getTitleFrameDef,
  getChatBubbleDef,
  getFriendCardDef,
  normalizeCosmeticId,
} from '../player/WardrobeCatalog.js';

/**
 * 网上柳州 · 万象城·五星高定潮牌店（FashionStoreModal）
 *
 * - Anime Neo-Pop 实体亮色设计，严格复用 `--lz-*` 令牌，0 系统 Emoji，20x20 线性矢量图标；
 * - 4 大核心页签：
 *   1) 高定套装（含 29 所柳州母校复古校服自动印名 + 29 校实时试穿预览）
 *   2) 背饰手持（3D 潮牌背饰自动转背面视角 + 常驻手持件自动转右侧视角）
 *   3) 进阶动作与特效（点击实时在 3D 舞台试播含道具的潮玩/双人动作 + 座驾召唤特效）
 *   4) 联机名片皮肤（头顶称号框 + 聊天气泡 + 好友名片，现场实时合成渲染预览）
 * - 右侧 3D 实时试穿舞台严格复用主 `engine.renderer` 离屏 `WebGLRenderTarget`
 *   （绝不创建第二个 WebGLRenderer），Linear->sRGB LUT 精准色彩 + `try...finally` 完整恢复 renderer 状态。
 */

const RT_W = 440;
const RT_H = 560;

const LINEAR_TO_SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

const CAM_PRESETS = {
  full: {
    pos: new THREE.Vector3(0.0, 1.05, 3.65),
    look: new THREE.Vector3(0.0, 0.90, 0.0),
  },
  closeup: {
    pos: new THREE.Vector3(0.0, 1.38, 1.98),
    look: new THREE.Vector3(0.0, 1.24, 0.0),
  },
  hand: {
    pos: new THREE.Vector3(-0.18, 1.08, 2.38),
    look: new THREE.Vector3(-0.14, 0.92, 0.0),
  },
};

const TABS = [
  { id: 'outfits', label: '高定套装', en: 'OUTFITS' },
  { id: 'accessories', label: '背饰手持', en: 'GEAR & PROPS' },
  { id: 'emotes_vfx', label: '动作特效', en: 'EMOTES & VFX' },
  { id: 'social_skins', label: '名片皮肤', en: 'SOCIAL SKINS' },
];

const RARITY_LABELS = {
  1: { label: '基础', bg: '#f0f3f7', text: '#5b6676', border: '#c5ceda' },
  2: { label: '潮流', bg: '#e6faf4', text: '#0b7a62', border: '#00b894' },
  3: { label: '限定', bg: '#ccf73a', text: '#14181f', border: '#14181f' },
  4: { label: '高定', bg: '#fff4d6', text: '#8f5200', border: '#f59e0b' },
  5: { label: '典藏', bg: '#14181f', text: '#fde68a', border: '#f59e0b' },
};

const STYLE_ID = 'lz-fashion-store-styles';

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#lz-fashion-modal {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: none;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: rgba(15, 21, 32, 0.56);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  font-family: var(--lz-font-sans, "PingFang SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
  box-sizing: border-box;
}
#lz-fashion-modal.open {
  display: flex;
}
#lz-fashion-modal *, #lz-fashion-modal *::before, #lz-fashion-modal *::after,
.lz-fs-shell, .lz-fs-shell *, .lz-fs-shell *::before, .lz-fs-shell *::after {
  box-sizing: border-box;
}
.lz-fs-shell {
  width: min(1160px, 100%);
  height: min(760px, calc(100vh - 36px));
  background: var(--lz-bg, #f4f6f9);
  border: 3px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-xl, 24px);
  box-shadow: 8px 8px 0 var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  font-family: var(--lz-font-sans, "PingFang SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
}
.lz-fs-shell.is-embedded {
  width: 100%;
  height: 100%;
  border: none;
  border-radius: 0;
  box-shadow: none;
}
.lz-fs-shell.is-embedded .lz-fs-header {
  display: none;
}
.lz-fs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 20px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2.5px solid var(--lz-ink, #14181f);
  flex-shrink: 0;
}
.lz-fs-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.lz-fs-brand-badge {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--lz-lime, #ccf73a);
  border: 2.5px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--lz-ink, #14181f);
}
.lz-fs-title-wrap {
  min-width: 0;
}
.lz-fs-title {
  margin: 0;
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.4px;
  color: var(--lz-ink, #14181f);
  display: flex;
  align-items: center;
  gap: 8px;
}
.lz-fs-title-pill {
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
}
.lz-fs-sub {
  margin: 2px 0 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--lz-ink-3, #677384);
}
.lz-fs-header-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.lz-fs-wallet {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  background: var(--lz-lime, #ccf73a);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  font-size: 14px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
  font-variant-numeric: tabular-nums;
}
.lz-fs-owned-chip {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 12px;
  border-radius: 999px;
  background: var(--lz-bg, #f4f6f9);
  border: 2px solid var(--lz-ink, #14181f);
  font-size: 12px;
  font-weight: 800;
  color: var(--lz-ink, #14181f);
  font-variant-numeric: tabular-nums;
}
.lz-fs-close {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  color: var(--lz-ink, #14181f);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.12s ease, background 0.12s ease;
}
.lz-fs-close:hover {
  background: #ffece9;
  transform: translate(-1px, -1px);
}
.lz-fs-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
  flex-shrink: 0;
  overflow-x: auto;
}
.lz-fs-tab {
  appearance: none;
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: 12px;
  background: var(--lz-bg, #f4f6f9);
  color: var(--lz-ink, #14181f);
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}
.lz-fs-tab:hover {
  background: #eaf0f6;
}
.lz-fs-tab.active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  transform: translate(-1px, -1px);
}
.lz-fs-tab-en {
  font-size: 9.5px;
  font-weight: 800;
  opacity: 0.7;
  letter-spacing: 0.5px;
}
.lz-fs-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) 390px;
  overflow: hidden;
}
.lz-fs-catalog {
  overflow-y: auto;
  padding: 16px 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.lz-fs-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}
.lz-fs-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
  display: flex;
  align-items: center;
  gap: 8px;
}
.lz-fs-section-dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  background: var(--lz-lime, #ccf73a);
  border: 2px solid var(--lz-ink, #14181f);
  display: inline-block;
}
.lz-fs-section-hint {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--lz-ink-3, #677384);
}
.lz-fs-school-bar {
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: 14px;
  padding: 10px 12px;
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lz-fs-school-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.lz-fs-school-title {
  font-size: 12px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
  display: flex;
  align-items: center;
  gap: 6px;
}
.lz-fs-school-badge {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1.5px solid var(--lz-ink, #14181f);
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  font-size: 11px;
  font-weight: 900;
}
.lz-fs-school-select {
  appearance: none;
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: 10px;
  background: var(--lz-bg, #f4f6f9);
  color: var(--lz-ink, #14181f);
  font-size: 12px;
  font-weight: 800;
  padding: 5px 10px;
  cursor: pointer;
}
.lz-fs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 12px;
}
.lz-fs-grid.compact {
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
}
.lz-fs-card {
  position: relative;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: 16px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
  text-align: left;
  color: var(--lz-ink, #14181f);
}
.lz-fs-card:hover {
  transform: translate(-2px, -2px);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
}
.lz-fs-card.selected {
  background: #fbffe6;
  border-width: 2.5px;
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
  transform: translate(-1px, -1px);
}
.lz-fs-card.equipped {
  border-color: var(--lz-ink, #14181f);
}
.lz-fs-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.lz-fs-rarity {
  font-size: 10px;
  font-weight: 900;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1.5px solid var(--lz-ink, #14181f);
  letter-spacing: 0.3px;
}
.lz-fs-status {
  font-size: 10px;
  font-weight: 900;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lz-fs-status.equipped {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
}
.lz-fs-status.owned {
  background: #e6faf4;
  color: #0b7a62;
  border-color: #00b894;
}
.lz-fs-status.price {
  background: var(--lz-bg, #f4f6f9);
  color: var(--lz-ink, #14181f);
  font-variant-numeric: tabular-nums;
}
.lz-fs-visual-strip {
  height: 54px;
  border-radius: 12px;
  border: 2px solid var(--lz-ink, #14181f);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  position: relative;
  overflow: hidden;
  background: #eef3f8;
}
.lz-fs-thumb-box {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  min-height: 104px;
  border-radius: 11px;
  border: 2px solid var(--lz-ink, #14181f);
  background: linear-gradient(145deg, #f2f6fa 0%, #e4ecf4 100%);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.lz-fs-thumb-box.is-dark {
  background: linear-gradient(145deg, #162033 0%, #0d1320 100%);
}
.lz-fs-thumb-box img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.lz-fs-thumb-ph {
  width: 100%;
  height: 100%;
  background: linear-gradient(110deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0) 70%);
  background-size: 220% 100%;
  animation: lzFsShimmer 1.2s linear infinite;
}
@keyframes lzFsShimmer {
  from { background-position: 160% 0; }
  to { background-position: -60% 0; }
}
.lz-fs-thumb-badge {
  position: absolute;
  left: 7px;
  bottom: 7px;
  font-size: 10px;
  font-weight: 900;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  pointer-events: none;
  max-width: calc(100% - 14px);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-fs-thumb-badge.is-playing {
  background: var(--lz-lime, #ccf73a);
}
.lz-fs-swatch-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.lz-fs-swatch-dot {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.35);
}
.lz-fs-card-name {
  font-size: 14px;
  font-weight: 900;
  line-height: 1.25;
  color: var(--lz-ink, #14181f);
}
.lz-fs-card-en {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.4px;
  color: var(--lz-ink-3, #677384);
  margin-top: -4px;
}
.lz-fs-card-desc {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--lz-ink-2, #374151);
  flex: 1;
}
.lz-fs-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.lz-fs-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--lz-bg, #f4f6f9);
  border: 1px solid rgba(20, 24, 31, 0.25);
  color: var(--lz-ink-2, #374151);
}
.lz-fs-tag.dual {
  background: #fff0f6;
  border-color: #d6336c;
  color: #9b1647;
}
/* Social skin live mini-previews inside cards */
.lz-fs-skin-preview {
  min-height: 58px;
  border-radius: 12px;
  border: 1.5px dashed rgba(20, 24, 31, 0.28);
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
}
.lz-fs-mini-nameplate {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 2px solid #14181f;
  font-size: 12px;
  font-weight: 900;
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.85);
}
.lz-fs-mini-bubble {
  position: relative;
  padding: 6px 11px;
  border-radius: 12px;
  border: 2px solid #14181f;
  font-size: 11.5px;
  font-weight: 800;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-fs-mini-fcard {
  width: 100%;
  border-radius: 10px;
  border: 2px solid #14181f;
  padding: 7px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  font-weight: 900;
}

/* Right 3D Live Preview Column */
.lz-fs-stage-col {
  border-left: 2.5px solid var(--lz-ink, #14181f);
  background: linear-gradient(180deg, #edf2f7 0%, #e5ecf3 100%);
  display: flex;
  flex-direction: column;
  min-height: 0;
  position: relative;
}
.lz-fs-stage-wrap {
  position: relative;
  flex: 1;
  min-height: 260px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.lz-fs-stage-wrap.dragging {
  cursor: grabbing;
}
.lz-fs-canvas {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.lz-fs-stage-top {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  pointer-events: none;
}
.lz-fs-tryon-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  font-size: 11px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
}
.lz-fs-tryon-pill.unowned {
  background: var(--lz-lime, #ccf73a);
}
.lz-fs-reset-btn {
  pointer-events: auto;
  appearance: none;
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: 999px;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.lz-fs-reset-btn:hover {
  background: #ffece9;
}
.lz-fs-cam-bar {
  position: absolute;
  bottom: 10px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  border: 2px solid var(--lz-ink, #14181f);
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.lz-fs-cam-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--lz-ink, #14181f);
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
}
.lz-fs-cam-btn.active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
}
.lz-fs-social-overlay {
  position: absolute;
  top: 48px;
  left: 12px;
  right: 12px;
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.lz-fs-social-overlay.visible {
  display: flex;
}
.lz-fs-inspector {
  background: var(--lz-white, #ffffff);
  border-top: 2.5px solid var(--lz-ink, #14181f);
  padding: 14px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex-shrink: 0;
}
.lz-fs-insp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.lz-fs-insp-name {
  margin: 0;
  font-size: 16px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
}
.lz-fs-insp-sub {
  font-size: 11px;
  font-weight: 700;
  color: var(--lz-ink-3, #677384);
  margin-top: 2px;
}
.lz-fs-insp-price {
  font-size: 16px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.lz-fs-insp-desc {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--lz-ink-2, #374151);
}
.lz-fs-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lz-fs-cta {
  flex: 1;
  appearance: none;
  border: 2.5px solid var(--lz-ink, #14181f);
  border-radius: 12px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  padding: 10px 14px;
  font-size: 13.5px;
  font-weight: 900;
  cursor: pointer;
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
  font-variant-numeric: tabular-nums;
}
.lz-fs-cta:hover:not(:disabled) {
  transform: translate(-1px, -1px);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
}
.lz-fs-cta:disabled {
  background: #e2e8f0;
  color: #64748b;
  cursor: not-allowed;
  box-shadow: none;
}
.lz-fs-cta.secondary {
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
}
.lz-fs-cta.jade {
  background: #00b894;
  color: #ffffff;
}
.lz-fs-sub-btn {
  appearance: none;
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: 12px;
  background: var(--lz-bg, #f4f6f9);
  color: var(--lz-ink, #14181f);
  padding: 10px 12px;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
  white-space: nowrap;
}
.lz-fs-sub-btn:hover {
  background: #e6edf5;
}

@media (max-width: 768px) {
  #lz-fashion-modal {
    padding: 6px;
  }
  .lz-fs-shell:not(.is-embedded) {
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
    border-radius: 16px;
  }
  .lz-fs-header {
    padding: 8px 10px;
    gap: 8px;
  }
  .lz-fs-brand-badge {
    width: 30px;
    height: 30px;
    border-radius: 8px;
  }
  .lz-fs-title {
    font-size: 14.5px;
    white-space: nowrap;
  }
  .lz-fs-title-pill,
  .lz-fs-sub,
  .lz-fs-owned-chip {
    display: none;
  }
  .lz-fs-wallet {
    padding: 5px 10px;
    font-size: 12px;
  }
  .lz-fs-close {
    flex: 0 0 34px;
    width: 34px;
    height: 34px;
  }
  .lz-fs-tabs {
    padding: 6px 8px;
    gap: 5px;
    scrollbar-width: none;
  }
  .lz-fs-tabs::-webkit-scrollbar {
    display: none;
  }
  .lz-fs-tab {
    padding: 6px 10px;
    font-size: 12px;
    gap: 5px;
    flex: 0 0 auto;
    border-radius: 9px;
  }
  .lz-fs-tab-en {
    display: none;
  }
  .lz-fs-body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
  }
  .lz-fs-stage-col {
    order: -1;
    border-left: none;
    border-bottom: 2px solid var(--lz-ink, #14181f);
    overflow: hidden;
    flex: none;
  }
  .lz-fs-stage-wrap {
    flex: none;
    height: clamp(128px, 21%, 184px);
    min-height: 120px;
  }
  .lz-fs-stage-top {
    top: 6px;
    left: 8px;
    right: 8px;
  }
  .lz-fs-tryon-pill,
  .lz-fs-reset-btn {
    padding: 3px 8px;
    font-size: 10.5px;
  }
  .lz-fs-cam-bar {
    bottom: 6px;
    padding: 3px;
  }
  .lz-fs-cam-btn {
    padding: 3px 7px;
    font-size: 10.5px;
  }
  .lz-fs-inspector {
    padding: 8px 10px 9px;
    gap: 5px;
  }
  .lz-fs-insp-name {
    font-size: 14.5px;
  }
  .lz-fs-insp-price {
    font-size: 14.5px;
  }
  .lz-fs-insp-sub {
    display: none;
  }
  .lz-fs-insp-desc {
    font-size: 11px;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-line-clamp: 1;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .lz-fs-cta {
    padding: 8px 12px;
    font-size: 12.5px;
  }
  .lz-fs-sub-btn {
    padding: 8px 10px;
    font-size: 11.5px;
  }
  .lz-fs-catalog {
    padding: 10px 10px 14px;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .lz-fs-school-bar {
    padding: 8px 10px;
    gap: 6px;
    min-width: 0;
  }
  .lz-fs-school-top {
    min-width: 0;
    gap: 6px;
  }
  .lz-fs-school-select {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lz-fs-grid,
  .lz-fs-grid.compact {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .lz-fs-card {
    padding: 8px;
    gap: 5px;
    border-radius: 12px;
  }
  .lz-fs-thumb-box {
    min-height: 76px;
  }
}

@media (max-height: 560px) and (orientation: landscape) {
  #lz-fashion-modal {
    padding: 5px;
  }
  .lz-fs-shell:not(.is-embedded) {
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
    border-radius: 14px;
  }
  .lz-fs-header {
    padding: 5px 10px;
    gap: 8px;
  }
  .lz-fs-brand-badge {
    width: 26px;
    height: 26px;
    border-radius: 7px;
  }
  .lz-fs-title {
    font-size: 14px;
    white-space: nowrap;
  }
  .lz-fs-title-pill,
  .lz-fs-sub,
  .lz-fs-owned-chip {
    display: none;
  }
  .lz-fs-wallet {
    padding: 4px 9px;
    font-size: 11.5px;
  }
  .lz-fs-close {
    flex: 0 0 32px;
    width: 32px;
    height: 32px;
  }
  .lz-fs-tabs {
    padding: 4px 10px;
    gap: 6px;
    scrollbar-width: none;
  }
  .lz-fs-tabs::-webkit-scrollbar {
    display: none;
  }
  .lz-fs-tab {
    padding: 4px 10px;
    font-size: 11.5px;
    gap: 5px;
    flex: 0 0 auto;
    border-radius: 8px;
  }
  .lz-fs-tab-en {
    display: none;
  }
  .lz-fs-body {
    grid-template-columns: minmax(0, 1fr) minmax(240px, 38%);
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
  }
  .lz-fs-catalog {
    padding: 8px 10px 12px;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .lz-fs-grid,
  .lz-fs-grid.compact {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .lz-fs-card {
    padding: 8px;
    gap: 5px;
    border-radius: 12px;
  }
  .lz-fs-thumb-box {
    min-height: 72px;
  }
  .lz-fs-stage-col {
    order: 0;
    border-left: 2px solid var(--lz-ink, #14181f);
    border-bottom: none;
    overflow: hidden;
    min-height: 0;
  }
  .lz-fs-stage-wrap {
    flex: 1 1 80px;
    min-height: 68px;
  }
  .lz-fs-stage-top {
    top: 5px;
    left: 6px;
    right: 6px;
  }
  .lz-fs-tryon-pill,
  .lz-fs-reset-btn {
    padding: 3px 7px;
    font-size: 10px;
  }
  .lz-fs-cam-bar {
    bottom: 5px;
    padding: 2px;
  }
  .lz-fs-cam-btn {
    padding: 2px 6px;
    font-size: 10px;
  }
  .lz-fs-inspector {
    padding: 6px 10px 8px;
    gap: 5px;
    flex: none;
  }
  .lz-fs-insp-name,
  .lz-fs-insp-price {
    font-size: 13.5px;
  }
  .lz-fs-insp-sub,
  .lz-fs-insp-desc {
    display: none;
  }
  .lz-fs-cta {
    padding: 7px 10px;
    font-size: 12px;
    border-radius: 10px;
    touch-action: manipulation;
  }
  .lz-fs-sub-btn {
    padding: 7px 9px;
    font-size: 11px;
    touch-action: manipulation;
  }
}
`;
  document.head.appendChild(style);
}

// ---------- 20x20 线性矢量图标（严格 0 系统 Emoji） ----------
const ICONS = {
  brand: `<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3l3 2 3-2 4 3-2 4h-2v7H7v-7H5L3 6l4-3z"/></svg>`,
  coin: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><path d="M7.5 7l2.5 3 2.5-3M10 10v4.5M7.5 12h5"/></svg>`,
  close: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>`,
  outfits: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5l3 2 3-2 4 2.8-1.8 3.7H13v6.5H7V10H4.8L3 6.3 7 3.5z"/></svg>`,
  accessories: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="6" width="11" height="11" rx="3"/><path d="M7.5 6V4.8a2.5 2.5 0 015 0V6M7.5 11h5"/></svg>`,
  emotes_vfx: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5l1.9 4.7 5.1.4-3.9 3.3 1.2 5-4.3-2.7-4.3 2.7 1.2-5L3 7.6l5.1-.4L10 2.5z"/></svg>`,
  social_skins: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="15" height="12" rx="2.5"/><circle cx="7" cy="9.5" r="1.8"/><path d="M11 8.5h4.5M11 11.5h3.2"/></svg>`,
  vfx: `<svg width="26" height="26" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v4M10 14v4M2 10h4M14 10h4M4.3 4.3l2.8 2.8M12.9 12.9l2.8 2.8M15.7 4.3l-2.8 2.8M7.1 12.9l-2.8 2.8"/></svg>`,
  play: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6,4 16,10 6,16"/></svg>`,
};

function fmtCoins(n) {
  return `¥${Math.max(0, Math.round(Number(n) || 0)).toLocaleString('zh-CN')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toCssHex(val, fallback = '#ccf73a') {
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `#${(val >>> 0).toString(16).padStart(6, '0')}`;
  }
  return fallback;
}

/**
 * 创建「万象城 · 五星高定潮牌店」全屏模态窗口
 */
export function createFashionStoreModal({
  engine = null,
  player = null,
  hud = null,
  sound = null,
  progressStore = null,
  emoteWheel = null,
  onCosmeticsChange = null,
  onPlayEmote = null,
  onOpenChange = null,
} = {}) {
  ensureStyles();

  const overlay = document.createElement('div');
  overlay.id = 'lz-fashion-modal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '万象城五星高定潮牌店');

  overlay.innerHTML = `
    <div class="lz-fs-shell">
      <header class="lz-fs-header">
        <div class="lz-fs-brand">
          <div class="lz-fs-brand-badge">${ICONS.brand}</div>
          <div class="lz-fs-title-wrap">
            <h2 class="lz-fs-title">
              <span>万象城 · 五星高定潮牌店</span>
              <span class="lz-fs-title-pill">MIXC × WUXING FLAGSHIP</span>
            </h2>
            <p class="lz-fs-sub">高定套装 · 29校复古校服自动印名 · 3D潮牌背饰手持 · 进阶双人动作 · 联机名片皮肤</p>
          </div>
        </div>
        <div class="lz-fs-header-right">
          <div class="lz-fs-owned-chip" data-role="owned-count">已收藏 0 件</div>
          <div class="lz-fs-wallet" data-role="wallet">${ICONS.coin}<span>¥0</span></div>
          <button type="button" class="lz-fs-close" data-action="close" title="关闭 (ESC)">${ICONS.close}</button>
        </div>
      </header>
      <nav class="lz-fs-tabs" data-role="tabs"></nav>
      <div class="lz-fs-body">
        <section class="lz-fs-catalog" data-role="catalog"></section>
        <aside class="lz-fs-stage-col">
          <div class="lz-fs-stage-wrap" data-role="stage-wrap">
            <canvas class="lz-fs-canvas" width="${RT_W}" height="${RT_H}" data-role="canvas"></canvas>
            <div class="lz-fs-stage-top">
              <div class="lz-fs-tryon-pill" data-role="tryon-pill">3D 实时试穿</div>
              <button type="button" class="lz-fs-reset-btn" data-action="reset-tryon" style="display:none;">还原已穿戴</button>
            </div>
            <div class="lz-fs-social-overlay" data-role="social-overlay"></div>
            <div class="lz-fs-cam-bar" data-role="cam-bar">
              <button type="button" class="lz-fs-cam-btn active" data-cam="front">正面</button>
              <button type="button" class="lz-fs-cam-btn" data-cam="back">背面</button>
              <button type="button" class="lz-fs-cam-btn" data-cam="full">全身</button>
              <button type="button" class="lz-fs-cam-btn" data-cam="closeup">特写</button>
            </div>
          </div>
          <div class="lz-fs-inspector" data-role="inspector"></div>
        </aside>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const shellEl = overlay.querySelector('.lz-fs-shell');
  const tabsEl = overlay.querySelector('[data-role="tabs"]');
  const catalogEl = overlay.querySelector('[data-role="catalog"]');
  const walletEl = overlay.querySelector('[data-role="wallet"]');
  const ownedCountEl = overlay.querySelector('[data-role="owned-count"]');
  const stageWrap = overlay.querySelector('[data-role="stage-wrap"]');
  const canvas = overlay.querySelector('[data-role="canvas"]');
  const displayCtx = canvas.getContext('2d');
  const displayImageData = displayCtx ? displayCtx.createImageData(RT_W, RT_H) : null;
  const tryonPillEl = overlay.querySelector('[data-role="tryon-pill"]');
  const resetTryonBtn = overlay.querySelector('[data-action="reset-tryon"]');
  const socialOverlayEl = overlay.querySelector('[data-role="social-overlay"]');
  const camBarEl = overlay.querySelector('[data-role="cam-bar"]');
  const inspectorEl = overlay.querySelector('[data-role="inspector"]');

  let opened = false;
  let embedded = false;
  let embeddedHost = null;
  let disposed = false;
  let activeTab = 'outfits';
  let selectedItem = OUTFIT_CATALOG[1] || OUTFIT_CATALOG[0];

  function isActive() {
    return opened || embedded;
  }

  // 当前预览态（允许免费试穿未拥有单品）
  let previewCosmetics = { ...DEFAULT_EQUIPPED_COSMETICS };
  let previewSchoolOverride = '';
  let previewEmoteId = '';
  let previewEmoteElapsed = 0;

  // 相机与旋转控制
  let camMode = 'full';
  let facingMode = 'front';
  let yaw = 0.22;
  let targetYaw = 0.22;
  const camCurPos = CAM_PRESETS.full.pos.clone();
  const camCurLook = CAM_PRESETS.full.look.clone();
  let dragging = false;
  let dragStartX = 0;
  let dragStartYaw = 0;
  let previewDirty = true;
  let rafId = 0;
  let lastFrameTs = 0;

  // 离屏 3D 渲染舞台（严格复用 engine.renderer，零第二 WebGLRenderer，零动态光源）
  let rt = null;
  let pixelBuf = null;
  let studioScene = null;
  let studioCam = null;
  let avatarHolder = null;
  let previewAvatar = null;
  let studioDisposables = [];
  let lastAvatarBuildKey = '';
  const prevClearColor = new THREE.Color();

  function getCoins() {
    return progressStore?.getCoins?.() ?? 0;
  }

  function getEquipped() {
    const raw = progressStore?.getEquippedCosmetics?.() || {};
    return {
      ...DEFAULT_EQUIPPED_COSMETICS,
      ...raw,
    };
  }

  function getHomeSchool() {
    if (previewSchoolOverride) return previewSchoolOverride;
    const life = progressStore?.getLifeState?.();
    return life?.homeSchool || player?.getProfile?.()?.homeSchool || '柳州铁一中';
  }

  function getPlayerNickname() {
    const life = progressStore?.getLifeState?.();
    return (
      player?.getNickname?.() ||
      player?.getProfile?.()?.nickname ||
      life?.nickname ||
      '龙城潮人'
    );
  }

  function getPlayerTitle() {
    const life = progressStore?.getLifeState?.();
    return life?.activeTitle || life?.title || '柳江潮客';
  }

  function getBaseAvatarLook() {
    const raw =
      player?.getAppearance?.() ||
      player?.getLook?.() ||
      progressStore?.getAppearance?.() ||
      DEFAULT_LOOK;
    return normalizeAvatarLook(raw || DEFAULT_LOOK);
  }

  function isOwned(item) {
    if (!item || item.free || !item.id) return true;
    if (progressStore?.hasWardrobeItem) return Boolean(progressStore.hasWardrobeItem(item.id));
    return false;
  }

  function isEquipped(item) {
    if (!item) return false;
    if (item.slot === 'emote') return false;
    const eq = getEquipped();
    return normalizeCosmeticId(eq[item.slot]) === normalizeCosmeticId(item.id);
  }

  function hasUnownedTryOn() {
    const eq = getEquipped();
    const checkSlots = ['outfit', 'backpack', 'handheld', 'summonVfx', 'titleFrame', 'chatBubble', 'friendCard'];
    for (let i = 0; i < checkSlots.length; i++) {
      const s = checkSlots[i];
      if (normalizeCosmeticId(previewCosmetics[s]) !== normalizeCosmeticId(eq[s])) return true;
    }
    if (previewEmoteId) return true;
    if (previewSchoolOverride) return true;
    return false;
  }

  // ---------- 3D 离屏预览舞台 ----------
  function ensureStudio() {
    if (studioScene || !engine?.renderer) return;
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

    // 仅使用环境光 + 平行光（严格 0 PointLight / 0 SpotLight）
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.48);
    const key = new THREE.DirectionalLight(0xfff9f0, 2.02);
    key.position.set(3.2, 5.2, 4.4);
    const rim = new THREE.DirectionalLight(0xccf73a, 0.72);
    rim.position.set(-3.4, 3.6, -3.2);
    studioScene.add(hemi, key, rim);

    const pedGeo = new THREE.CylinderGeometry(0.68, 0.74, 0.08, 36);
    const pedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.08 });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.04;
    ped.userData.obstacle = false; // collision-allow-passthrough: offscreen UI studio turntable

    const ringGeo = new THREE.RingGeometry(0.65, 0.71, 48);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x14181f, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.003;
    ring.userData.obstacle = false; // collision-allow-passthrough: offscreen UI studio turntable

    const limeGeo = new THREE.RingGeometry(0.71, 0.76, 48);
    const limeMat = new THREE.MeshBasicMaterial({ color: 0xccf73a, side: THREE.DoubleSide });
    const limeRing = new THREE.Mesh(limeGeo, limeMat);
    limeRing.rotation.x = -Math.PI / 2;
    limeRing.position.y = 0.002;
    limeRing.userData.obstacle = false; // collision-allow-passthrough: offscreen UI studio turntable

    studioDisposables = [pedGeo, pedMat, ringGeo, ringMat, limeGeo, limeMat];
    studioScene.add(ped, ring, limeRing);

    avatarHolder = new THREE.Group();
    studioScene.add(avatarHolder);
  }

  function disposeStudio() {
    if (previewAvatar) {
      previewAvatar.removeFromParent();
      previewAvatar.dispose?.();
      previewAvatar = null;
    }
    lastAvatarBuildKey = '';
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

  function drawFallback2DCard() {
    if (!displayCtx) return;
    const outfitDef = getWardrobeItem(previewCosmetics.outfit) || OUTFIT_CATALOG[0];
    const backDef = getWardrobeItem(previewCosmetics.backpack);
    const handDef = getWardrobeItem(previewCosmetics.handheld);
    const school = resolveSchoolUniformTheme(getHomeSchool());

    displayCtx.fillStyle = '#edf2f7';
    displayCtx.fillRect(0, 0, RT_W, RT_H);

    // Neo-Pop grid background
    displayCtx.strokeStyle = 'rgba(20, 24, 31, 0.07)';
    displayCtx.lineWidth = 1;
    for (let x = 24; x < RT_W; x += 28) {
      displayCtx.beginPath();
      displayCtx.moveTo(x, 0);
      displayCtx.lineTo(x, RT_H);
      displayCtx.stroke();
    }
    for (let y = 24; y < RT_H; y += 28) {
      displayCtx.beginPath();
      displayCtx.moveTo(0, y);
      displayCtx.lineTo(RT_W, y);
      displayCtx.stroke();
    }

    // Silhouette emblem
    const mainColor =
      previewCosmetics.outfit === 'outfit_school_retro'
        ? school.secondaryHex
        : toCssHex(outfitDef?.swatch, '#ccf73a');
    displayCtx.fillStyle = '#ffffff';
    displayCtx.strokeStyle = '#14181f';
    displayCtx.lineWidth = 4;
    displayCtx.beginPath();
    displayCtx.roundRect(70, 128, 300, 310, 24);
    displayCtx.fill();
    displayCtx.stroke();

    displayCtx.fillStyle = mainColor;
    displayCtx.beginPath();
    displayCtx.roundRect(145, 198, 150, 145, 22);
    displayCtx.fill();
    displayCtx.stroke();

    displayCtx.fillStyle = '#14181f';
    displayCtx.font = '900 20px "PingFang SC", sans-serif';
    displayCtx.textAlign = 'center';
    displayCtx.fillText(outfitDef?.name || '日常自搭穿搭', RT_W / 2, 384);
    displayCtx.font = '700 13px "PingFang SC", sans-serif';
    displayCtx.fillStyle = '#475569';
    const gearLine = [
      backDef ? `背饰:${backDef.name}` : '无背饰',
      handDef ? `手持:${handDef.name}` : '空手',
    ].join('  |  ');
    displayCtx.fillText(gearLine, RT_W / 2, 412);
  }

  function syncPreviewAvatar(forceRebuild = false) {
    if (!engine?.renderer) {
      drawFallback2DCard();
      return;
    }
    ensureStudio();
    if (!avatarHolder) return;

    const baseLook = getBaseAvatarLook();
    const homeSchool = getHomeSchool();
    const outfitId = normalizeCosmeticId(previewCosmetics.outfit);
    const backpackId = normalizeCosmeticId(previewCosmetics.backpack);
    const handheldId = normalizeCosmeticId(previewCosmetics.handheld);

    const buildKey = `${JSON.stringify(baseLook)}|${outfitId}|${homeSchool}`;
    if (forceRebuild || !previewAvatar || buildKey !== lastAvatarBuildKey) {
      if (previewAvatar) {
        previewAvatar.removeFromParent();
        previewAvatar.dispose?.();
        previewAvatar = null;
      }
      previewAvatar = createStreetAvatar(engine?.materials || null, baseLook, {
        cosmetics: {
          outfit: outfitId,
          backpack: backpackId,
          handheld: handheldId,
          homeSchool,
        },
      });
      previewAvatar.traverse((o) => {
        o.layers.set(0);
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
        }
      });
      avatarHolder.add(previewAvatar);
      lastAvatarBuildKey = buildKey;
    } else {
      previewAvatar.userData?.setCosmetics?.({
        backpack: backpackId,
        handheld: handheldId,
      });
    }
    markPreviewDirty();
  }

  function markPreviewDirty() {
    previewDirty = true;
    scheduleTick();
  }

  function scheduleTick() {
    if (!isActive() || disposed || rafId) return;
    rafId = requestAnimationFrame(tickLoop);
  }

  function renderPreviewFrame(dt) {
    const renderer = engine?.renderer;
    if (!renderer || !rt || !studioScene || !studioCam) {
      drawFallback2DCard();
      return;
    }

    const camTarget = CAM_PRESETS[camMode] || CAM_PRESETS.full;
    const camLerp = dt > 0 ? Math.min(1, dt * 8.5) : 1;
    camCurPos.lerp(camTarget.pos, camLerp);
    camCurLook.lerp(camTarget.look, camLerp);
    studioCam.position.copy(camCurPos);
    studioCam.lookAt(camCurLook);

    yaw += (targetYaw - yaw) * (dt > 0 ? Math.min(1, dt * 10) : 1);

    if (previewAvatar) {
      previewAvatar.rotation.y = yaw;
      let emoteObj = null;
      let face = 'happy';
      if (previewEmoteId) {
        const def = EMOTE_BY_ID.get(previewEmoteId);
        if (def) {
          previewEmoteElapsed += dt;
          const dur = def.duration || 2.8;
          const t = def.loop ? previewEmoteElapsed : previewEmoteElapsed % (dur + 0.45);
          const w = def.loop
            ? Math.min(1, previewEmoteElapsed / 0.2)
            : t <= dur
              ? Math.min(1, Math.min(t / 0.16, Math.max(0, (dur - t) / 0.2)))
              : 0;
          emoteObj = { def, t: Math.min(t, dur), w };
          face = def.face || 'happy';
        }
      }
      previewAvatar.userData?.animate?.(dt, {
        speed: 0,
        grounded: true,
        velY: 0,
        turnRate: 0,
        face,
        emote: emoteObj,
      });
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

      if (displayImageData && displayCtx) {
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
      }
    } catch (err) {
      console.warn('[FashionStoreModal] preview render failed:', err);
      drawFallback2DCard();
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

  function needsContinuousRender() {
    if (previewDirty || dragging || Boolean(previewEmoteId)) return true;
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

  function tickLoop(ts) {
    rafId = 0;
    if (!isActive() || disposed) return;
    const dt = lastFrameTs ? Math.min(0.05, Math.max(0.001, (ts - lastFrameTs) / 1000)) : 0.016;
    lastFrameTs = ts;
    previewDirty = false;
    renderPreviewFrame(dt);
    if (needsContinuousRender()) {
      rafId = requestAnimationFrame(tickLoop);
    } else {
      lastFrameTs = 0;
    }
  }

  // ---------- UI 渲染 ----------
  function renderHeader() {
    walletEl.innerHTML = `${ICONS.coin}<span>${fmtCoins(getCoins())}</span>`;
    const ownedCount = progressStore?.getWardrobeOwned?.()?.length ?? 0;
    ownedCountEl.textContent = `已收藏 ${ownedCount} 件`;
  }

  function renderTabs() {
    tabsEl.innerHTML = TABS.map((t) => `
      <button type="button" class="lz-fs-tab ${activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">
        ${ICONS[t.id] || ''}
        <span>${t.label}</span>
        <span class="lz-fs-tab-en">${t.en}</span>
      </button>
    `).join('');
  }

  function renderRarityBadge(item) {
    const r = RARITY_LABELS[item.rarity] || RARITY_LABELS[1];
    const label = item.tier || r.label;
    return `<span class="lz-fs-rarity" style="background:${r.bg};color:${r.text};border-color:${r.border};">${escapeHtml(label)}</span>`;
  }

  function renderStatusBadge(item) {
    if (item.slot === 'emote') {
      if (isOwned(item)) {
        return `<span class="lz-fs-status owned">已解锁</span>`;
      }
      return `<span class="lz-fs-status price">${fmtCoins(item.price)}</span>`;
    }
    if (isEquipped(item)) {
      return `<span class="lz-fs-status equipped">穿戴中</span>`;
    }
    if (isOwned(item)) {
      return `<span class="lz-fs-status owned">${item.free ? '默认' : '已拥有'}</span>`;
    }
    return `<span class="lz-fs-status price">${fmtCoins(item.price)}</span>`;
  }

  // ---------- 3D 卡片棚拍缩略图异步队列（复用主 engine.renderer，零假插画、零 GPU 泄漏） ----------
  let thumbQueue = [];
  let thumbQueuedSet = new Set();
  let thumbRafId = 0;
  let thumbEpoch = 0;

  function cancelThumbQueue() {
    if (thumbRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(thumbRafId);
    }
    thumbRafId = 0;
    thumbQueue.length = 0;
    thumbQueuedSet.clear();
  }

  function buildSummonVfxThumbModel(item) {
    const grp = new THREE.Group();
    const colHex = item?.colorHex || item?.swatch || '#ccf73a';
    const mainCol = new THREE.Color(colHex);
    const secCol = new THREE.Color(item?.accent || '#38bdf8');

    // 底部多层悬浮能量光环（Toruses + 雕塑螺旋能带 TubeGeometry）
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.048, 12, 42),
      new THREE.MeshBasicMaterial({ color: mainCol })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.08;
    outerRing.userData.obstacle = false; // collision-allow-passthrough: offscreen vfx thumb
    grp.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.032, 10, 36),
      new THREE.MeshBasicMaterial({ color: secCol })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.22;
    innerRing.userData.obstacle = false; // collision-allow-passthrough: offscreen vfx thumb
    grp.add(innerRing);

    // 3 条螺旋上升光带（CatmullRomCurve3 + TubeGeometry）
    for (let k = 0; k < 3; k++) {
      const baseAng = (k / 3) * Math.PI * 2;
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        const r = 0.78 * (1 - u * 0.55);
        const a = baseAng + u * Math.PI * 1.45;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.08 + u * 1.15, Math.sin(a) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 22, 0.026, 7, false),
        new THREE.MeshStandardMaterial({
          color: k === 1 ? secCol : mainCol,
          emissive: k === 1 ? secCol : mainCol,
          emissiveIntensity: 0.75,
          roughness: 0.25,
          metalness: 0.4,
        })
      );
      tube.userData.obstacle = false; // collision-allow-passthrough: offscreen vfx thumb
      grp.add(tube);
    }

    // 中心悬空钻石菱核
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: mainCol,
        emissiveIntensity: 0.55,
        roughness: 0.16,
        metalness: 0.75,
      })
    );
    core.position.y = 0.78;
    core.rotation.set(0.35, 0.6, 0.2);
    core.userData.obstacle = false; // collision-allow-passthrough: offscreen vfx thumb
    grp.add(core);
    return grp;
  }

  function getFashionThumbSpec(item, kind) {
    if (!item) return null;
    const school = resolveSchoolUniformTheme(getHomeSchool());
    if (kind === 'outfit') {
      const suffix = item.id === 'outfit_school_retro' ? school.id : 'std';
      return {
        cacheKey: `fashion:outfit:${item.id || 'default'}:${suffix}`,
        kind,
        item,
        schoolName: school.shortName,
      };
    }
    if (kind === 'gear') {
      return {
        cacheKey: `fashion:${item.slot}:${item.id || 'none'}`,
        kind,
        item,
        schoolName: school.shortName,
      };
    }
    if (kind === 'emote') {
      return {
        cacheKey: `fashion:emote:${item.id}`,
        kind,
        item,
        schoolName: school.shortName,
      };
    }
    if (kind === 'vfx') {
      return {
        cacheKey: `fashion:vfx:${item.id || 'default'}`,
        kind,
        item,
        schoolName: school.shortName,
      };
    }
    return null;
  }

  function renderFashionThumbNow(spec) {
    if (!spec || !engine?.renderer) return null;
    const existing = getCachedStudioThumbnail(spec.cacheKey);
    if (existing) return existing;

    const baseLook = getBaseAvatarLook();
    const { item, kind, schoolName } = spec;

    if (kind === 'vfx') {
      return captureStudioThumbnail(engine, () => buildSummonVfxThumbModel(item), {
        cacheKey: spec.cacheKey,
        width: 240,
        height: 150,
        darkBackdrop: true,
        backgroundColor: 0x101827,
        rimColor: item.colorHex || '#ccf73a',
        azimuth: 0.55,
        elevation: 0.34,
        distMul: 0.96,
        groundShadow: false,
      });
    }

    const isBackpack = kind === 'gear' && item.slot === 'backpack';
    const isHandheld = kind === 'gear' && item.slot === 'handheld';
    const isEmote = kind === 'emote';
    const eq = getEquipped();

    return captureStudioThumbnail(
      engine,
      ({ materials }) => {
        const av = createStreetAvatar(materials || null, baseLook, {
          cosmetics: {
            outfit: kind === 'outfit' ? normalizeCosmeticId(item.id) : normalizeCosmeticId(eq.outfit),
            backpack: isBackpack ? normalizeCosmeticId(item.id) : '',
            handheld: isHandheld ? normalizeCosmeticId(item.id) : '',
            homeSchool: schoolName,
          },
        });
        if (isEmote && typeof av?.userData?.animate === 'function') {
          const def = EMOTE_BY_ID?.[item.id] || null;
          if (def) {
            try {
              av.userData.animate(0.52, {
                emote: { def, elapsed: 0.52, duration: def.duration || 2.4 },
              });
            } catch {
              /* ignore */
            }
          }
        }
        return av;
      },
      {
        cacheKey: spec.cacheKey,
        width: 240,
        height: 150,
        backgroundColor: 0xeaf0f6,
        azimuth: isBackpack ? Math.PI - 0.42 : isHandheld ? -0.44 : isEmote ? 0.34 : 0.26,
        elevation: isBackpack ? 0.16 : 0.14,
        distMul: isBackpack ? 0.82 : isHandheld ? 0.78 : 0.92,
        targetOffsetRatio: isHandheld ? [-0.08, 0.08, 0.04] : [0, 0.04, 0],
        groundShadow: true,
      }
    );
  }

  function drainThumbQueue() {
    thumbRafId = 0;
    if (!isActive() || thumbQueue.length === 0) {
      thumbQueue.length = 0;
      thumbQueuedSet.clear();
      return;
    }
    const epoch = thumbEpoch;
    const spec = thumbQueue.shift();
    if (!spec) return;
    thumbQueuedSet.delete(spec.cacheKey);
    const dataUrl = renderFashionThumbNow(spec);
    if (dataUrl && epoch === thumbEpoch && isActive()) {
      const box = catalogEl?.querySelector(
        `[data-fs-thumb-key="${CSS.escape ? CSS.escape(spec.cacheKey) : spec.cacheKey}"]`
      );
      if (box) {
        const badge = box.querySelector('.lz-fs-thumb-badge');
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = spec.item?.name || '';
        img.draggable = false;
        img.decoding = 'async';
        if (badge) box.replaceChildren(img, badge);
        else box.replaceChildren(img);
      }
    }
    if (isActive() && thumbQueue.length > 0 && typeof requestAnimationFrame === 'function') {
      thumbRafId = requestAnimationFrame(drainThumbQueue);
    }
  }

  function enqueueFashionThumb(spec) {
    if (!spec || !isActive() || !engine?.renderer) return;
    if (thumbQueuedSet.has(spec.cacheKey)) return;
    thumbQueuedSet.add(spec.cacheKey);
    thumbQueue.push(spec);
    if (!thumbRafId && typeof requestAnimationFrame === 'function') {
      thumbRafId = requestAnimationFrame(drainThumbQueue);
    }
  }

  function renderStudioThumbBox(item, kind, { badgeText = '', dark = false, playing = false } = {}) {
    const spec = getFashionThumbSpec(item, kind);
    const cachedUrl = spec ? getCachedStudioThumbnail(spec.cacheKey) : null;
    if (spec && !cachedUrl) {
      pendingThumbsForPass.push(spec);
    }
    const badgeHtml = badgeText
      ? `<span class="lz-fs-thumb-badge${playing ? ' is-playing' : ''}">${escapeHtml(badgeText)}</span>`
      : '';
    return `
      <div class="lz-fs-thumb-box${dark ? ' is-dark' : ''}" data-fs-thumb-key="${escapeHtml(spec?.cacheKey || '')}">
        ${
          cachedUrl
            ? `<img src="${escapeHtml(cachedUrl)}" alt="${escapeHtml(item.name || '')}" draggable="false" decoding="async" />`
            : `<div class="lz-fs-thumb-ph"></div>`
        }
        ${badgeHtml}
      </div>
    `;
  }

  let pendingThumbsForPass = [];

  function renderOutfitVisual(item) {
    const school = resolveSchoolUniformTheme(getHomeSchool());
    const badge = item.id === 'outfit_school_retro' ? school.shortName : item.brand || '高定系列';
    return renderStudioThumbBox(item, 'outfit', { badgeText: badge });
  }

  function renderItemCard(item, opts = {}) {
    const selected = selectedItem && selectedItem.slot === item.slot && selectedItem.id === item.id;
    const eq = isEquipped(item);
    let visualHtml = '';

    if (opts.kind === 'outfit') {
      visualHtml = renderOutfitVisual(item);
    } else if (opts.kind === 'gear') {
      const label = item.slot === 'backpack' ? '3D 潮流背饰' : '3D 常驻手持';
      visualHtml = renderStudioThumbBox(item, 'gear', { badgeText: label });
    } else if (opts.kind === 'emote') {
      const isPlaying = previewEmoteId === item.id;
      const badge = isPlaying ? '3D 舞台试播中' : item.dualInteract ? '双人互动动作' : '点击试播动作';
      visualHtml = renderStudioThumbBox(item, 'emote', { badgeText: badge, playing: isPlaying });
    } else if (opts.kind === 'vfx') {
      visualHtml = renderStudioThumbBox(item, 'vfx', { badgeText: '3D 召唤落位特效', dark: true });
    } else if (opts.kind === 'titleFrame') {
      const nick = getPlayerNickname();
      const title = getPlayerTitle();
      visualHtml = `
        <div class="lz-fs-skin-preview">
          <span class="lz-fs-mini-nameplate" style="background:${item.bg || '#ffffff'};border-color:${item.border || '#14181f'};color:${item.text || '#14181f'};">
            <span style="width:7px;height:7px;border-radius:99px;background:${item.accent || '#ccf73a'};border:1px solid #14181f;"></span>
            <span>${escapeHtml(title)} · ${escapeHtml(nick)}</span>
          </span>
        </div>
      `;
    } else if (opts.kind === 'chatBubble') {
      visualHtml = `
        <div class="lz-fs-skin-preview">
          <span class="lz-fs-mini-bubble" style="background:${item.bg || '#ffffff'};border-color:${item.border || '#14181f'};color:${item.text || '#14181f'};box-shadow:3px 3px 0 ${item.shadow || '#14181f'};">
            五星街走起，先整碗螺蛳粉！
          </span>
        </div>
      `;
    } else if (opts.kind === 'friendCard') {
      const nick = getPlayerNickname();
      const title = getPlayerTitle();
      visualHtml = `
        <div class="lz-fs-skin-preview">
          <div class="lz-fs-mini-fcard" style="background:${item.bg || '#ffffff'};border-color:${item.border || '#14181f'};color:${item.text || '#14181f'};">
            <span>${escapeHtml(nick)}</span>
            <span style="font-size:10px;padding:2px 6px;border-radius:999px;background:${item.accent || '#ccf73a'};color:${item.accent === '#14181f' ? '#ffffff' : '#14181f'};">${escapeHtml(title)}</span>
          </div>
        </div>
      `;
    }

    const tags = Array.isArray(item.tags) ? item.tags : [];
    const tagsHtml = tags.length
      ? `<div class="lz-fs-tags">${tags.map((t) => `<span class="lz-fs-tag">${escapeHtml(t)}</span>`).join('')}</div>`
      : '';

    return `
      <button type="button" class="lz-fs-card ${selected ? 'selected' : ''} ${eq ? 'equipped' : ''}" data-slot="${escapeHtml(item.slot)}" data-id="${escapeHtml(item.id)}">
        <div class="lz-fs-card-top">
          ${renderRarityBadge(item)}
          ${renderStatusBadge(item)}
        </div>
        ${visualHtml}
        <div class="lz-fs-card-name">${escapeHtml(item.name)}</div>
        ${item.en ? `<div class="lz-fs-card-en">${escapeHtml(item.en)}</div>` : ''}
        <div class="lz-fs-card-desc">${escapeHtml(item.desc || '')}</div>
        ${tagsHtml}
      </button>
    `;
  }

  function renderCatalog() {
    thumbEpoch++;
    cancelThumbQueue();
    pendingThumbsForPass = [];
    if (activeTab === 'outfits') {
      const curSchool = resolveSchoolUniformTheme(getHomeSchool());
      const optionsHtml = SCHOOL_UNIFORM_THEMES.map(
        (s) => `<option value="${escapeHtml(s.shortName)}" ${s.id === curSchool.id ? 'selected' : ''}>${escapeHtml(s.shortName)}（${escapeHtml(s.fullName)}）</option>`
      ).join('');
      catalogEl.innerHTML = `
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>万象城 · 五星街高定成衣系列</h3>
            <span class="lz-fs-section-hint">点击任意套装实时 3D 试穿，支持拖动旋转</span>
          </div>
          <div class="lz-fs-school-bar" style="margin-bottom:12px;">
            <div class="lz-fs-school-top">
              <div class="lz-fs-school-title">
                <span>29 所柳州母校校服印名预览</span>
                <span class="lz-fs-school-badge">${escapeHtml(curSchool.shortName)}</span>
              </div>
              <select class="lz-fs-school-select" data-action="school-preview" aria-label="试穿切换柳州母校校服">
                ${optionsHtml}
              </select>
            </div>
            <div style="font-size:11px;font-weight:600;color:#677384;">
              穿戴「柳州母校复古校服」时，上城默认自动印制你在柳州人生档案中绑定的母校校徽与校名；此处可自由切换 29 所公办学校试看效果。
            </div>
          </div>
          <div class="lz-fs-grid">
            ${OUTFIT_CATALOG.map((it) => renderItemCard(it, { kind: 'outfit' })).join('')}
          </div>
        </div>
      `;
    } else if (activeTab === 'accessories') {
      catalogEl.innerHTML = `
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>3D 潮流背饰</h3>
            <span class="lz-fs-section-hint">选中背饰自动旋转至背面视角展示</span>
          </div>
          <div class="lz-fs-grid compact">
            ${BACKPACK_CATALOG.map((it) => renderItemCard(it, { kind: 'gear' })).join('')}
          </div>
        </div>
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>常驻手持潮物</h3>
            <span class="lz-fs-section-hint">步行与街拍常驻持握，做动作时自动暂收</span>
          </div>
          <div class="lz-fs-grid compact">
            ${HANDHELD_CATALOG.map((it) => renderItemCard(it, { kind: 'gear' })).join('')}
          </div>
        </div>
      `;
    } else if (activeTab === 'emotes_vfx') {
      catalogEl.innerHTML = `
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>进阶潮玩与双人互动动作</h3>
            <span class="lz-fs-section-hint">解锁后自动加入 B 键动作轮盘「潮玩」分页</span>
          </div>
          <div class="lz-fs-grid compact">
            ${PRO_EMOTE_CATALOG.map((it) => renderItemCard(it, { kind: 'emote' })).join('')}
          </div>
        </div>
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>座驾登场召唤特效</h3>
            <span class="lz-fs-section-hint">车库召唤与换车落位时全员可见</span>
          </div>
          <div class="lz-fs-grid compact">
            ${SUMMON_VFX_CATALOG.map((it) => renderItemCard(it, { kind: 'vfx' })).join('')}
          </div>
        </div>
      `;
    } else {
      catalogEl.innerHTML = `
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>头顶称号框皮肤</h3>
            <span class="lz-fs-section-hint">全城联机玩家头顶可见</span>
          </div>
          <div class="lz-fs-grid compact">
            ${TITLE_FRAME_CATALOG.map((it) => renderItemCard(it, { kind: 'titleFrame' })).join('')}
          </div>
        </div>
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>头顶聊天气泡皮肤</h3>
            <span class="lz-fs-section-hint">世界聊天与附近喊话气泡生效</span>
          </div>
          <div class="lz-fs-grid compact">
            ${CHAT_BUBBLE_CATALOG.map((it) => renderItemCard(it, { kind: 'chatBubble' })).join('')}
          </div>
        </div>
        <div>
          <div class="lz-fs-section-head">
            <h3 class="lz-fs-section-title"><span class="lz-fs-section-dot"></span>好友与私聊名片皮肤</h3>
            <span class="lz-fs-section-hint">好友列表与 1v1 私聊顶部身份卡展示</span>
          </div>
          <div class="lz-fs-grid compact">
            ${FRIEND_CARD_CATALOG.map((it) => renderItemCard(it, { kind: 'friendCard' })).join('')}
          </div>
        </div>
      `;
    }
    for (let i = 0; i < pendingThumbsForPass.length; i++) {
      enqueueFashionThumb(pendingThumbsForPass[i]);
    }
  }

  function renderSocialOverlay() {
    const showSocial = activeTab === 'social_skins';
    socialOverlayEl.classList.toggle('visible', showSocial);
    if (!showSocial) {
      socialOverlayEl.innerHTML = '';
      return;
    }
    const frame = getTitleFrameDef(previewCosmetics.titleFrame);
    const bubble = getChatBubbleDef(previewCosmetics.chatBubble);
    const card = getFriendCardDef(previewCosmetics.friendCard);
    const nick = getPlayerNickname();
    const title = getPlayerTitle();

    socialOverlayEl.innerHTML = `
      <div class="lz-fs-mini-bubble" style="background:${bubble.bg};border-color:${bubble.border};color:${bubble.text};box-shadow:3px 3px 0 ${bubble.shadow};">
        万象城集合！一起兜风看喷泉！
      </div>
      <div class="lz-fs-mini-nameplate" style="background:${frame.bg};border-color:${frame.border};color:${frame.text};">
        <span style="width:7px;height:7px;border-radius:99px;background:${frame.accent};border:1px solid #14181f;"></span>
        <span>${escapeHtml(title)} · ${escapeHtml(nick)}</span>
      </div>
      <div class="lz-fs-mini-fcard" style="max-width:250px;background:${card.bg};border-color:${card.border};color:${card.text};box-shadow:2px 2px 0 #14181f;">
        <span>${escapeHtml(nick)} · 名片预览</span>
        <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:${card.accent};color:${card.accent === '#14181f' ? '#ffffff' : '#14181f'};">在线</span>
      </div>
    `;
  }

  function renderStageChrome() {
    const trying = hasUnownedTryOn();
    const selUnowned = selectedItem && !isOwned(selectedItem);
    tryonPillEl.classList.toggle('unowned', Boolean(selUnowned));
    if (previewEmoteId) {
      const eItem = getWardrobeItem(previewEmoteId);
      tryonPillEl.textContent = `动作试播 · ${eItem?.name || ''}`;
    } else if (selUnowned) {
      tryonPillEl.textContent = `试穿中（未拥有） · 拖动可 360° 旋转`;
    } else {
      tryonPillEl.textContent = `3D 实时预览 · 拖动可 360° 旋转`;
    }
    resetTryonBtn.style.display = trying ? 'inline-flex' : 'none';

    const btns = camBarEl.querySelectorAll('.lz-fs-cam-btn');
    for (let i = 0; i < btns.length; i++) {
      const m = btns[i].dataset.cam;
      const isActive =
        (m === 'front' && facingMode === 'front') ||
        (m === 'back' && facingMode === 'back') ||
        (m === 'full' && camMode === 'full') ||
        (m === 'closeup' && camMode === 'closeup');
      btns[i].classList.toggle('active', isActive);
    }
    renderSocialOverlay();
  }

  function renderInspector() {
    const item = selectedItem;
    if (!item) {
      inspectorEl.innerHTML = '';
      return;
    }
    const owned = isOwned(item);
    const eq = isEquipped(item);
    const coins = getCoins();
    const canAfford = coins >= (item.price || 0);

    let ctaHtml = '';
    let subBtnHtml = '';

    if (item.slot === 'emote') {
      if (owned) {
        ctaHtml = `<button type="button" class="lz-fs-cta jade" data-action="trigger-emote">上城触发此动作</button>`;
        subBtnHtml = `<button type="button" class="lz-fs-sub-btn" data-action="replay-emote">重播预览</button>`;
      } else {
        ctaHtml = `<button type="button" class="lz-fs-cta" data-action="buy" ${canAfford ? '' : 'disabled'}>${
          canAfford ? `${fmtCoins(item.price)} 解锁潮玩动作` : `龙城币不足（需 ${fmtCoins(item.price)}）`
        }</button>`;
        subBtnHtml = `<button type="button" class="lz-fs-sub-btn" data-action="replay-emote">试播</button>`;
      }
    } else if (!owned) {
      ctaHtml = `<button type="button" class="lz-fs-cta" data-action="buy" ${canAfford ? '' : 'disabled'}>${
        canAfford ? `${fmtCoins(item.price)} 购买并立即穿戴` : `龙城币不足（需 ${fmtCoins(item.price)}）`
      }</button>`;
    } else if (eq) {
      if (item.id) {
        ctaHtml = `<button type="button" class="lz-fs-cta secondary" data-action="unequip">卸下并恢复默认</button>`;
      } else {
        ctaHtml = `<button type="button" class="lz-fs-cta secondary" disabled>当前正在使用默认样式</button>`;
      }
    } else {
      ctaHtml = `<button type="button" class="lz-fs-cta" data-action="equip">${item.id ? '立即穿戴' : '切换为默认样式'}</button>`;
    }

    const priceText = owned
      ? eq
        ? '穿戴中'
        : item.free
          ? '默认'
          : '已拥有'
      : fmtCoins(item.price);

    inspectorEl.innerHTML = `
      <div class="lz-fs-insp-head">
        <div>
          <h4 class="lz-fs-insp-name">${escapeHtml(item.name)}</h4>
          <div class="lz-fs-insp-sub">${escapeHtml(item.en || item.brand || '')}${item.dualInteract ? ' · 支持与附近玩家双人联动' : ''}</div>
        </div>
        <div class="lz-fs-insp-price">${escapeHtml(priceText)}</div>
      </div>
      <p class="lz-fs-insp-desc">${escapeHtml(item.desc || '')}</p>
      <div class="lz-fs-actions">
        ${ctaHtml}
        ${subBtnHtml}
      </div>
    `;
  }

  function renderAll() {
    renderHeader();
    renderTabs();
    renderCatalog();
    renderStageChrome();
    renderInspector();
  }

  function findItemBySlotAndId(slot, id) {
    const lists = {
      outfit: OUTFIT_CATALOG,
      backpack: BACKPACK_CATALOG,
      handheld: HANDHELD_CATALOG,
      emote: PRO_EMOTE_CATALOG,
      summonVfx: SUMMON_VFX_CATALOG,
      titleFrame: TITLE_FRAME_CATALOG,
      chatBubble: CHAT_BUBBLE_CATALOG,
      friendCard: FRIEND_CARD_CATALOG,
    };
    const arr = lists[slot] || [];
    return arr.find((it) => it.id === id) || arr[0] || null;
  }

  function selectItem(item) {
    if (!item) return;
    selectedItem = item;
    sound?.playUiClick?.();

    if (item.slot === 'emote') {
      previewEmoteId = item.id;
      previewEmoteElapsed = 0;
      camMode = 'full';
      facingMode = 'front';
      targetYaw = 0.24;
    } else {
      previewEmoteId = '';
      previewCosmetics = {
        ...previewCosmetics,
        [item.slot]: item.id,
      };
      if (item.slot === 'backpack') {
        facingMode = 'back';
        camMode = 'full';
        targetYaw = Math.PI - 0.35;
      } else if (item.slot === 'handheld') {
        facingMode = 'front';
        camMode = 'hand';
        targetYaw = -0.35;
      } else if (item.slot === 'outfit') {
        facingMode = 'front';
        camMode = 'full';
        targetYaw = 0.22;
      }
    }

    syncPreviewAvatar(false);
    renderCatalog();
    renderStageChrome();
    renderInspector();
  }

  function notifyToast(msg, ms = 2600) {
    if (typeof hud?.toast === 'function') hud.toast(msg, ms);
    else if (typeof hud?.showToast === 'function') hud.showToast(msg);
  }

  function handleBuySelected() {
    const item = selectedItem;
    if (!item || !item.id || isOwned(item)) return;
    if (!progressStore?.buyWardrobeItem) {
      notifyToast('商店存档服务尚未就绪');
      return;
    }
    const res = progressStore.buyWardrobeItem(item.id, { autoEquip: true });
    if (!res || !res.ok) {
      const msg =
        res?.error ||
        (res?.reason === 'insufficient_coins'
          ? `龙城币不足，需要 ${fmtCoins(item.price)}`
          : '购买未能完成，请稍后重试');
      notifyToast(msg);
      renderAll();
      return;
    }

    if (typeof sound?.playCash === 'function') sound.playCash();
    else if (typeof sound?.playModInstall === 'function') sound.playModInstall();
    else sound?.playUiClick?.();

    const equipped = getEquipped();
    previewCosmetics = { ...equipped };
    notifyToast(
      item.slot === 'emote'
        ? `已解锁进阶动作「${item.name}」（B 键轮盘潮玩页可用）`
        : `已购入并穿戴「${item.name}」`,
      3000
    );

    if (item.slot === 'emote') {
      emoteWheel?.refresh?.();
    } else {
      onCosmeticsChange?.(equipped, {
        slot: item.slot,
        itemId: item.id,
        purchased: true,
        homeSchool: getHomeSchool(),
      });
    }
    syncPreviewAvatar(false);
    renderAll();
  }

  function handleEquipSelected(targetIdOverride = undefined) {
    const item = selectedItem;
    if (!item || item.slot === 'emote') return;
    const nextId = targetIdOverride !== undefined ? targetIdOverride : item.id;
    if (!progressStore?.equipCosmetic) return;

    const res = progressStore.equipCosmetic(item.slot, nextId);
    if (!res || !res.ok) {
      notifyToast(res?.error || '请先购买该单品后再穿戴');
      return;
    }
    sound?.playUiClick?.();
    const equipped = getEquipped();
    previewCosmetics = { ...equipped };
    notifyToast(nextId ? `已穿戴「${item.name}」` : '已恢复默认样式');
    onCosmeticsChange?.(equipped, {
      slot: item.slot,
      itemId: nextId,
      purchased: false,
      homeSchool: getHomeSchool(),
    });
    syncPreviewAvatar(false);
    renderAll();
  }

  function handleResetTryOn() {
    previewCosmetics = { ...getEquipped() };
    previewSchoolOverride = '';
    previewEmoteId = '';
    previewEmoteElapsed = 0;
    sound?.playUiClick?.();
    syncPreviewAvatar(false);
    renderAll();
  }

  function setTab(tabId) {
    if (!TABS.some((t) => t.id === tabId)) return;
    activeTab = tabId;
    previewEmoteId = '';
    if (tabId === 'outfits') {
      const curId = normalizeCosmeticId(previewCosmetics.outfit);
      selectedItem = findItemBySlotAndId('outfit', curId) || OUTFIT_CATALOG[1] || OUTFIT_CATALOG[0];
      camMode = 'full';
      facingMode = 'front';
      targetYaw = 0.22;
    } else if (tabId === 'accessories') {
      const curBack = normalizeCosmeticId(previewCosmetics.backpack);
      selectedItem = findItemBySlotAndId('backpack', curBack) || BACKPACK_CATALOG[1] || BACKPACK_CATALOG[0];
      camMode = 'full';
      facingMode = 'back';
      targetYaw = Math.PI - 0.35;
    } else if (tabId === 'emotes_vfx') {
      selectedItem = PRO_EMOTE_CATALOG[0] || SUMMON_VFX_CATALOG[0];
      if (selectedItem?.slot === 'emote') {
        previewEmoteId = selectedItem.id;
        previewEmoteElapsed = 0;
      }
      camMode = 'full';
      facingMode = 'front';
      targetYaw = 0.22;
    } else {
      const curFrame = normalizeCosmeticId(previewCosmetics.titleFrame);
      selectedItem = findItemBySlotAndId('titleFrame', curFrame) || TITLE_FRAME_CATALOG[1] || TITLE_FRAME_CATALOG[0];
      camMode = 'closeup';
      facingMode = 'front';
      targetYaw = 0.12;
    }
    syncPreviewAvatar(false);
    renderAll();
  }

  // ---------- DOM 事件 ----------
  const onOverlayClick = (e) => {
    if (e.target === overlay) {
      close();
    }
  };

  const onShellClick = (e) => {
    const closeBtn = e.target.closest('[data-action="close"]');
    if (closeBtn) {
      close();
      return;
    }
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      sound?.playUiClick?.();
      setTab(tabBtn.dataset.tab);
      return;
    }
    const cardBtn = e.target.closest('.lz-fs-card');
    if (cardBtn) {
      const item = findItemBySlotAndId(cardBtn.dataset.slot, cardBtn.dataset.id);
      if (item) selectItem(item);
      return;
    }
    const camBtn = e.target.closest('[data-cam]');
    if (camBtn) {
      const m = camBtn.dataset.cam;
      sound?.playUiClick?.();
      if (m === 'front') {
        facingMode = 'front';
        targetYaw = 0.22;
      } else if (m === 'back') {
        facingMode = 'back';
        targetYaw = Math.PI - 0.22;
      } else if (m === 'full') {
        camMode = 'full';
      } else if (m === 'closeup') {
        camMode = 'closeup';
      }
      renderStageChrome();
      markPreviewDirty();
      return;
    }
    const actEl = e.target.closest('[data-action]');
    if (!actEl) return;
    const act = actEl.dataset.action;
    if (act === 'buy') {
      handleBuySelected();
    } else if (act === 'equip') {
      handleEquipSelected();
    } else if (act === 'unequip') {
      handleEquipSelected('');
    } else if (act === 'reset-tryon') {
      handleResetTryOn();
    } else if (act === 'replay-emote') {
      if (selectedItem?.slot === 'emote') {
        previewEmoteId = selectedItem.id;
        previewEmoteElapsed = 0;
        markPreviewDirty();
      }
    } else if (act === 'trigger-emote') {
      if (selectedItem?.slot === 'emote' && isOwned(selectedItem)) {
        const eid = selectedItem.id;
        if (opened) close();
        if (onPlayEmote) {
          onPlayEmote(eid);
        } else {
          player?.playEmote?.(eid);
        }
      }
    }
  };

  const onShellChange = (e) => {
    const sel = e.target.closest('[data-action="school-preview"]');
    if (!sel) return;
    previewSchoolOverride = sel.value || '';
    // 自动选中母校校服，立刻看到切换效果
    const schoolOutfit = findItemBySlotAndId('outfit', 'outfit_school_retro');
    if (schoolOutfit) {
      selectedItem = schoolOutfit;
      previewCosmetics = { ...previewCosmetics, outfit: 'outfit_school_retro' };
    }
    syncPreviewAvatar(true);
    renderCatalog();
    renderStageChrome();
    renderInspector();
  };

  const onPointerDown = (e) => {
    if (e.target.closest('button')) return;
    dragging = true;
    dragStartX = e.clientX;
    dragStartYaw = targetYaw;
    stageWrap.classList.add('dragging');
    try {
      stageWrap.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    markPreviewDirty();
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    targetYaw = dragStartYaw + dx * 0.012;
    markPreviewDirty();
  };

  const onPointerUp = (e) => {
    if (!dragging) return;
    dragging = false;
    stageWrap.classList.remove('dragging');
    try {
      stageWrap.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const onKeyDown = (e) => {
    if (!opened) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  overlay.addEventListener('click', onOverlayClick);
  shellEl.addEventListener('click', onShellClick);
  shellEl.addEventListener('change', onShellChange);
  stageWrap.addEventListener('pointerdown', onPointerDown);
  stageWrap.addEventListener('pointermove', onPointerMove);
  stageWrap.addEventListener('pointerup', onPointerUp);
  stageWrap.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown, true);

  let unsubStore = null;
  if (typeof progressStore?.subscribe === 'function') {
    unsubStore = progressStore.subscribe(() => {
      if (!isActive()) return;
      renderHeader();
      renderCatalog();
      renderInspector();
    });
  }

  function mountIntoContainer(hostEl, initialTab = null) {
    if (disposed || !hostEl) return;
    if (opened) close();
    embedded = true;
    embeddedHost = hostEl;
    previewCosmetics = { ...getEquipped() };
    previewSchoolOverride = '';
    previewEmoteId = '';
    previewEmoteElapsed = 0;

    if (initialTab && TABS.some((t) => t.id === initialTab)) {
      activeTab = initialTab;
    }
    if (!selectedItem) {
      selectedItem = OUTFIT_CATALOG[1] || OUTFIT_CATALOG[0];
    }

    shellEl.classList.add('is-embedded');
    hostEl.replaceChildren(shellEl);
    setTab(activeTab);
    syncPreviewAvatar(true);
    lastFrameTs = 0;
    markPreviewDirty();
  }

  function unmountFromContainer() {
    if (!embedded) return;
    embedded = false;
    cancelThumbQueue();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTs = 0;
    dragging = false;
    stageWrap.classList.remove('dragging');
    shellEl.classList.remove('is-embedded');
    if (shellEl.parentNode !== overlay) {
      overlay.appendChild(shellEl);
    }
    embeddedHost = null;
  }

  function open(initialTab = null) {
    if (disposed) return;
    if (embedded) unmountFromContainer();
    opened = true;
    previewCosmetics = { ...getEquipped() };
    previewSchoolOverride = '';
    previewEmoteId = '';
    previewEmoteElapsed = 0;

    if (initialTab && TABS.some((t) => t.id === initialTab)) {
      activeTab = initialTab;
    }
    if (!selectedItem) {
      selectedItem = OUTFIT_CATALOG[1] || OUTFIT_CATALOG[0];
    }

    overlay.classList.add('open');
    player?.setInputLocked?.(true);
    onOpenChange?.(true);
    sound?.playUiClick?.();

    setTab(activeTab);
    syncPreviewAvatar(true);
    lastFrameTs = 0;
    markPreviewDirty();
  }

  function close() {
    if (!opened) return;
    opened = false;
    cancelThumbQueue();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTs = 0;
    overlay.classList.remove('open');
    player?.setInputLocked?.(false);
    onOpenChange?.(false);
  }

  function toggle(initialTab = null) {
    if (opened) close();
    else open(initialTab);
  }

  function refresh() {
    if (!isActive()) return;
    previewCosmetics = { ...getEquipped() };
    syncPreviewAvatar(true);
    renderAll();
  }

  function destroy() {
    if (disposed) return;
    unmountFromContainer();
    close();
    disposed = true;
    if (unsubStore) {
      try {
        unsubStore();
      } catch {
        // ignore
      }
      unsubStore = null;
    }
    overlay.removeEventListener('click', onOverlayClick);
    shellEl.removeEventListener('click', onShellClick);
    shellEl.removeEventListener('change', onShellChange);
    stageWrap.removeEventListener('pointerdown', onPointerDown);
    stageWrap.removeEventListener('pointermove', onPointerMove);
    stageWrap.removeEventListener('pointerup', onPointerUp);
    stageWrap.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown, true);
    disposeStudio();
    overlay.remove();
  }

  return {
    open,
    close,
    toggle,
    setTab,
    refresh,
    mountIntoContainer,
    unmountFromContainer,
    destroy,
    dispose: destroy,
    get isOpen() {
      return opened;
    },
    get isEmbedded() {
      return embedded;
    },
  };
}
