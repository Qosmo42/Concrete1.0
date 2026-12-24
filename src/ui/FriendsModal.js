/**
 * 网上柳州（LIUZHOU ONLINE）· 柳州好友与 1v1 私聊面板（FriendsModal）
 *
 * 视觉严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop）：
 * - 云白 #f4f6f9 外壳 + 纯白 #ffffff 内容卡 + 2px–2.5px 炭黑 #14181f 硬轮廓与硬偏移投影
 * - 电光青柠 #ccf73a 主 CTA 严格配炭黑字，动态数字全量 tabular-nums
 * - 层级严格使用 --lz-z-modal (56)，零系统 Emoji，全部采用 20x20 线性手写 SVG
 */

import { outdoorFriend } from '../game/FriendTravel.js';
import { outingLabel } from '../game/OutingLabels.js';
import { createMeetupPane, MEETUP_STYLE } from './MeetupPane.js';
import { getVehicleDef } from '../player/VehicleRegistry.js';
import { getPropertyDef, getWatercraftDef } from '../game/EconomyCatalog.js';

const STYLE_ID = 'lz-friends-modal-style';
const TELEPORT_COOLDOWN_MS = 20_000;

const FRIEND_CARD_SKIN_META = Object.freeze({
  card_liujiang_wave: Object.freeze({ cls: 'fr-skin-liujiang', label: '柳江翡翠名片' }),
  card_mixc_neon: Object.freeze({ cls: 'fr-skin-mixc', label: '万象青柠名片' }),
  card_diwang_gold: Object.freeze({ cls: 'fr-skin-diwang', label: '地王黑金名片' }),
});

const INVITE_TAG_RE = /^\[LZ_INVITE:(home|yacht)\|([^\]]+)\]$/;

function encodePartyInviteText({ mode = 'home', targetId = 'apt_1802', targetName = '柳江湾景公寓 1802 室', themeId = 'native_oak', aquariumTier = 'tank_8' } = {}) {
  const safeName = String(targetName || '').replace(/[\|\]]/g, '').trim().slice(0, 28) || '柳江湾景公寓 1802 室';
  const safeId = String(targetId || '').replace(/[\|\]]/g, '').trim().slice(0, 36);
  if (mode === 'yacht') {
    return `[LZ_INVITE:yacht|${safeId || 'party_yacht'}|${safeName}]`;
  }
  const safeTheme = String(themeId || 'native_oak').replace(/[\|\]]/g, '').trim().slice(0, 24);
  const safeAq = String(aquariumTier || 'tank_8').replace(/[\|\]]/g, '').trim().slice(0, 16);
  return `[LZ_INVITE:home|${safeId || 'apt_1802'}|${safeName}|${safeTheme}|${safeAq}]`;
}

function parsePartyInviteText(text) {
  const raw = String(text || '').trim();
  const m = INVITE_TAG_RE.exec(raw);
  if (!m) return null;
  const mode = m[1];
  const parts = m[2].split('|');
  if (mode === 'yacht') {
    const boatId = (parts[0] || 'party_yacht').trim();
    const boatDef = getWatercraftDef(boatId);
    return {
      mode: 'yacht',
      boatId,
      targetName: (parts[1] || boatDef?.name || '百里柳江双层派对游艇').trim(),
    };
  }
  const propertyId = (parts[0] || 'apt_1802').trim();
  const propDef = getPropertyDef(propertyId);
  return {
    mode: 'home',
    propertyId,
    targetName: (parts[1] || propDef?.name || '柳江湾景公寓 1802 室').trim(),
    themeId: (parts[2] || 'native_oak').trim(),
    aquariumTier: (parts[3] || 'tank_8').trim(),
  };
}

function formatDmPreviewText(text) {
  const inv = parsePartyInviteText(text);
  if (!inv) return text;
  return inv.mode === 'yacht' ? `[登船游江邀请] ${inv.targetName}` : `[来做客邀请] ${inv.targetName}`;
}

const ICON = Object.freeze({
  users: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.4" cy="7.2" r="2.7"/><path d="M2.8 15.8c.5-2.6 2.3-4.1 4.6-4.1s4.1 1.5 4.6 4.1"/><circle cx="13.8" cy="7.8" r="2.1"/><path d="M12.5 11.8c1.9.1 3.7 1.3 4.3 3.7"/></svg>`,
  userPlus: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="7" r="2.8"/><path d="M3 16c.6-2.7 2.4-4.2 5-4.2 2 0 3.5.9 4.4 2.5"/><path d="M15.2 6.8v5.2M12.6 9.4h5.2"/></svg>`,
  search: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.8" cy="8.8" r="5.3"/><path d="M12.8 12.8l4 4"/></svg>`,
  refresh: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M16.2 9.8a6.2 6.2 0 1 1-1.6-4.2"/><path d="M16.2 3.8v3.2H13"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6"/></svg>`,
  nav: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16.6 3.6l-6.1 13-1.8-5.3-5.3-1.8 13.2-5.9z"/></svg>`,
  teleport: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11.2 2.8L4.8 11h4.8l-.8 6.2 6.4-8.2h-4.8l.8-6.2z"/></svg>`,
  trash: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 5.6h12.4"/><path d="M7.6 5.6V4.1a1 1 0 0 1 1-1h2.8a1 1 0 0 1 1 1v1.5"/><path d="M5.6 5.6l.8 10.2a1.4 1.4 0 0 0 1.4 1.3h4.4a1.4 1.4 0 0 0 1.4-1.3l.8-10.2"/></svg>`,
  send: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3.4L9.2 11.2"/><path d="M17 3.4l-4.8 13.2-3-5.4-5.4-3L17 3.4z"/></svg>`,
  copy: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M13 7V5a1.6 1.6 0 0 0-1.6-1.6H5A1.6 1.6 0 0 0 3.4 5v6.4A1.6 1.6 0 0 0 5 13h2"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.4l3.8 3.8 7.8-8.2"/></svg>`,
  chat: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.8h12a1.6 1.6 0 0 1 1.6 1.6v6.8a1.6 1.6 0 0 1-1.6 1.6H8.4L4.4 17v-2.2H4a1.6 1.6 0 0 1-1.6-1.6V6.4A1.6 1.6 0 0 1 4 4.8z"/></svg>`,
  pin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17.2s5.2-4.6 5.2-8.7a5.2 5.2 0 1 0-10.4 0c0 4.1 5.2 8.7 5.2 8.7z"/><circle cx="10" cy="8.5" r="1.9"/></svg>`,
  car: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 12.2l1.2-4a1.6 1.6 0 0 1 1.5-1.1h7.8a1.6 1.6 0 0 1 1.5 1.1l1.2 4"/><rect x="2.6" y="11.6" width="14.8" height="3.8" rx="1.4"/><circle cx="5.8" cy="15.8" r="1.3"/><circle cx="14.2" cy="15.8" r="1.3"/></svg>`,
  ticket: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 6.4A1.6 1.6 0 0 1 4.8 4.8h10.4a1.6 1.6 0 0 1 1.6 1.6v2.1a1.5 1.5 0 0 0 0 3v2.1a1.6 1.6 0 0 1-1.6 1.6H4.8a1.6 1.6 0 0 1-1.6-1.6v-2.1a1.5 1.5 0 0 0 0-3V6.4z"/><path d="M11.6 5v10" stroke-dasharray="2 2"/></svg>`,
  arrow: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10h11"/><path d="M10.8 5.2L15.6 10l-4.8 4.8"/></svg>`,
  alert: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M10 6.4v4.2"/><circle cx="10" cy="13.6" r=".8" fill="currentColor" stroke="none"/></svg>`,
  home: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.4L10 3.6l7 5.8"/><path d="M5 8.2v7.8h10V8.2"/><path d="M8.5 16v-4h3v4"/></svg>`,
  yacht: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 12.6L4.4 16h11.2l1.8-3.4H2.6z"/><path d="M5.4 12.6L7.4 7.8h5.2l2 4.8"/><path d="M10 7.8V4.6h2.6"/></svg>`,
});

const CSS = `
#lz-friends-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: grid;
  place-items: center;
  padding: 16px;
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
}
#lz-friends-overlay[hidden] {
  display: none !important;
}
.fr-backdrop {
  position: fixed;
  inset: 0;
  background: var(--lz-backdrop, rgba(16, 22, 32, 0.44));
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.fr-shell {
  position: relative;
  z-index: 1;
  width: min(960px, calc(100vw - 24px));
  height: min(676px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(ellipse 60% 34% at 62% 0%, rgba(204, 247, 58, 0.2), transparent 64%),
    var(--lz-bg, #f4f6f9);
  border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-xl, 20px);
  box-shadow: var(--lz-shadow-lg, 8px 8px 0 rgba(20, 24, 31, 0.2), 0 24px 56px rgba(15, 22, 34, 0.2));
  animation: frPopIn 0.18s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}
@keyframes frPopIn {
  from { opacity: 0; transform: scale(0.985) translateY(6px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

/* Header */
.fr-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
.fr-head-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.fr-head-ico {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.fr-head-ico svg { width: 22px; height: 22px; }
.fr-head-text { min-width: 0; }
.fr-eyebrow-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.fr-eyebrow {
  font: 900 10.5px/1 var(--font-display, sans-serif);
  letter-spacing: 0.14em;
  color: var(--lz-sub, #5b6675);
}
.fr-online-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--lz-jade-bg, #e6faf4);
  color: var(--lz-jade-ink, #0c6b58);
  border: 1.5px solid var(--lz-jade, #00b894);
  font: 800 11px/1.2 var(--font-ui);
  font-variant-numeric: tabular-nums;
}
.fr-online-pill-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--lz-jade, #00b894);
}
.fr-title {
  margin-top: 2px;
  font-size: 21px;
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: -0.01em;
}
.fr-head-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.fr-icon-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
  transition: transform 0.14s var(--lz-ease), background 0.14s ease;
}
.fr-icon-btn:hover {
  background: var(--lz-lime, #ccf73a);
  transform: translateY(-1px);
}
.fr-icon-btn svg { width: 17px; height: 17px; }
.fr-icon-btn.is-spinning svg { animation: frSpin 0.8s linear infinite; }
@keyframes frSpin { to { transform: rotate(360deg); } }
.fr-close-btn svg { width: 17px; height: 17px; }

/* Guest View */
.fr-guest-wrap {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px;
  overflow-y: auto;
}
.fr-guest-card {
  width: min(490px, 100%);
  padding: 28px 26px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.fr-guest-ico {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
}
.fr-guest-ico svg { width: 28px; height: 28px; }
.fr-guest-title {
  font-size: 20px;
  font-weight: 900;
}
.fr-guest-sub {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--lz-sub, #5b6675);
}
.fr-guest-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.fr-guest-cta {
  margin-top: 4px;
  padding: 12px 22px;
  font-size: 14px;
}
.fr-guest-cta svg { width: 16px; height: 16px; }

/* Main 2-column body */
.fr-main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 344px minmax(0, 1fr);
}
.fr-main[hidden],
.fr-guest-wrap[hidden] {
  display: none !important;
}

/* Left Sidebar */
.fr-sidebar {
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-bg, #f4f6f9);
}
.fr-tabs {
  flex: none;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  padding: 10px 12px;
  background: var(--lz-white, #ffffff);
  border-bottom: 1.5px solid var(--lz-border-soft, #cbd5e1);
}
.fr-tab-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  height: 34px;
  padding: 0 8px;
  border-radius: var(--lz-r-sm, 9px);
  border: 2px solid transparent;
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-sub, #5b6675);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font: 800 12.5px/1 var(--font-ui);
  font-variant-numeric: tabular-nums;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}
.fr-tab-btn:hover {
  background: var(--lz-surface-hover, #e6ebf2);
  color: var(--lz-ink, #14181f);
}
.fr-tab-btn.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.fr-tab-dot {
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--lz-coral, #ff4d5a);
  color: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 10px/1 var(--font-ui);
  font-variant-numeric: tabular-nums;
}
.fr-tab-dot[hidden] { display: none !important; }

.fr-pane-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.fr-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.fr-pane[hidden] { display: none !important; }

.fr-list-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Friend Row */
.fr-row {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 11px;
  border-radius: 13px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
  transition: transform 0.12s var(--lz-ease), background 0.12s ease, box-shadow 0.12s ease;
}
.fr-row:hover {
  background: var(--lz-lime-soft, #f7fee0);
  transform: translateY(-1px);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.fr-row.is-selected {
  background: var(--lz-lime, #ccf73a);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.fr-avatar {
  position: relative;
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  border: 2px solid var(--lz-ink, #14181f);
  font: 900 15px/1 var(--font-ui);
}
.fr-row.is-selected .fr-avatar {
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
}
.fr-status-dot {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2px solid var(--lz-white, #ffffff);
  background: #94a3b8;
}
.fr-status-dot.is-online { background: var(--lz-jade, #00b894); }
.fr-row.is-selected .fr-status-dot { border-color: var(--lz-lime, #ccf73a); }

.fr-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.fr-row-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.fr-nick {
  font-size: 13.5px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fr-res-tag {
  flex: none;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1px solid var(--lz-border-soft, #cbd5e1);
  color: var(--lz-sub, #5b6675);
  font: 800 10px/1.2 var(--font-mono, monospace);
  font-variant-numeric: tabular-nums;
}
.fr-row.is-selected .fr-res-tag {
  background: rgba(255, 255, 255, 0.72);
  border-color: var(--lz-ink, #14181f);
  color: var(--lz-ink, #14181f);
}
.fr-row-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 11px;
  font-weight: 700;
  color: var(--lz-sub, #5b6675);
}
.fr-row.is-selected .fr-row-meta {
  color: var(--lz-ink, #14181f);
}
.fr-loc-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--lz-jade-bg, #e6faf4);
  color: var(--lz-jade-ink, #0c6b58);
  border: 1px solid var(--lz-jade, #00b894);
  font-size: 10.5px;
  font-weight: 800;
  max-width: 100%;
  min-width: 0;
}
.fr-loc-chip svg,
.fr-veh-chip svg { width: 11px; height: 11px; flex: none; }
.fr-loc-chip > span,
.fr-veh-chip > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fr-veh-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--lz-gold-bg, #fff8e6);
  color: var(--lz-ink, #14181f);
  border: 1px solid var(--lz-gold, #f59e0b);
  font-size: 10.5px;
  font-weight: 800;
  max-width: 136px;
  min-width: 0;
  overflow: hidden;
}
.fr-peer-status .fr-veh-chip {
  max-width: 260px;
}
.fr-preview {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--lz-muted, #677384);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fr-row.is-selected .fr-preview {
  color: rgba(20, 24, 31, 0.78);
}
.fr-unread-badge {
  flex: none;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--lz-coral, #ff4d5a);
  color: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 10.5px/1 var(--font-ui);
  font-variant-numeric: tabular-nums;
}

/* Requests & Directory Cards */
.fr-section-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 2px 0;
  font-size: 11.5px;
  font-weight: 900;
  color: var(--lz-sub, #5b6675);
  letter-spacing: 0.03em;
  font-variant-numeric: tabular-nums;
}
.fr-person-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 11px;
  border-radius: 13px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
}
.fr-person-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.fr-mini-btn {
  padding: 6px 10px;
  font-size: 11.5px;
  border-radius: 8px;
}
.fr-mini-btn svg { width: 13px; height: 13px; }
.fr-mini-btn.is-done {
  background: var(--lz-jade-bg, #e6faf4);
  color: var(--lz-jade-ink, #0c6b58);
  border-color: var(--lz-jade, #00b894);
  opacity: 1;
}

/* Search bar & Invite card in Discover tab */
.fr-discover-top {
  flex: none;
  padding: 10px 12px 6px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.fr-search-box {
  position: relative;
  display: flex;
  align-items: center;
}
.fr-search-ico {
  position: absolute;
  left: 10px;
  display: grid;
  place-items: center;
  color: var(--lz-sub, #5b6675);
  pointer-events: none;
}
.fr-search-ico svg { width: 15px; height: 15px; }
.fr-search-input {
  width: 100%;
  height: 36px;
  padding: 0 32px 0 32px;
  border-radius: var(--lz-r-sm, 9px);
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  font: 700 12.5px/1 var(--font-ui);
  outline: none;
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
}
.fr-search-input:focus {
  box-shadow: 0 0 0 2.5px var(--lz-lime, #ccf73a), 2px 2px 0 var(--lz-ink, #14181f);
}
.fr-search-clear {
  all: unset;
  cursor: pointer;
  position: absolute;
  right: 7px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-sub, #5b6675);
}
.fr-search-clear:hover { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
.fr-search-clear svg { width: 12px; height: 12px; }
.fr-search-clear[hidden] { display: none !important; }

.fr-invite-card {
  padding: 10px 12px;
  border-radius: 13px;
  background: var(--lz-lime-soft, #f7fee0);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.fr-invite-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.fr-invite-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 900;
}
.fr-invite-title svg { width: 15px; height: 15px; }
.fr-invite-quota {
  font-size: 10.5px;
  font-weight: 800;
  color: var(--lz-sub, #5b6675);
  font-variant-numeric: tabular-nums;
}
.fr-invite-code-row {
  display: flex;
  align-items: center;
  gap: 7px;
}
.fr-invite-code {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  background: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-ink, #14181f);
  display: flex;
  align-items: center;
  font: 900 13px/1 var(--font-mono, monospace);
  letter-spacing: 0.08em;
  user-select: text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fr-invite-note {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--lz-sub, #5b6675);
}

/* Right Detail & DM Pane */
.fr-detail {
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--lz-white, #ffffff);
}
.fr-detail-empty {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 28px;
  text-align: center;
  background: var(--lz-bg, #f4f6f9);
}
.fr-detail-empty[hidden],
.fr-chat-shell[hidden] { display: none !important; }
.fr-empty-box {
  max-width: 340px;
  padding: 24px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.fr-empty-ico {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  background: var(--lz-surface-soft, #eef2f7);
  border: 2px solid var(--lz-ink, #14181f);
  color: var(--lz-ink, #14181f);
}
.fr-empty-ico svg { width: 22px; height: 22px; }
.fr-empty-title { font-size: 15px; font-weight: 900; }
.fr-empty-sub {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--lz-sub, #5b6675);
}

.fr-chat-shell {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.fr-peer-head {
  flex: none;
  padding: 12px 16px;
  background: var(--lz-bg, #f4f6f9);
  border-bottom: 2px solid var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.fr-peer-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.fr-peer-id {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.fr-peer-info { min-width: 0; }
.fr-peer-name-row {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.fr-peer-nick {
  font-size: 16px;
  font-weight: 900;
  line-height: 1.2;
}
.fr-peer-status {
  margin-top: 3px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--lz-sub, #5b6675);
}
.fr-peer-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.fr-act-btn {
  padding: 7px 11px;
  font-size: 12px;
  border-radius: 9px;
  font-variant-numeric: tabular-nums;
}
.fr-act-btn svg { width: 14px; height: 14px; flex: none; }
.fr-act-btn.is-remove {
  margin-left: auto;
  color: var(--lz-coral, #ff4d5a);
  border-color: var(--lz-coral, #ff4d5a);
}
.fr-act-btn.is-remove:hover:not(:disabled) {
  background: #fff1f2;
}
.fr-act-btn.is-remove-confirm {
  margin-left: auto;
}

/* DM Message List */
.fr-dm-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--lz-white, #ffffff);
  user-select: text;
}
.fr-dm-empty {
  margin: auto;
  text-align: center;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--lz-muted, #677384);
  line-height: 1.6;
}
.fr-dm-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 82%;
  gap: 3px;
}
.fr-dm-row.is-self {
  align-self: flex-end;
  align-items: flex-end;
}
.fr-dm-bubble {
  padding: 8px 12px;
  border-radius: 13px;
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.14);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.48;
  word-break: break-word;
  white-space: pre-wrap;
}
.fr-dm-row.is-self .fr-dm-bubble {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}

/* Friend Card Skins (Phase 2/3 Cosmetics) */
.fr-row.fr-skin-liujiang {
  background: linear-gradient(125deg, #e6faf4 0%, #ffffff 68%, #d2f5eb 100%);
  border-color: #00997a;
}
.fr-row.fr-skin-mixc {
  background: linear-gradient(125deg, #f7fee0 0%, #ffffff 70%, #eefcc0 100%);
  box-shadow: 3px 3px 0 #ccf73a, 3px 3px 0 1px #14181f;
}
.fr-row.fr-skin-diwang {
  background: linear-gradient(125deg, #1d2330 0%, #2a3140 100%);
  border-color: #f59e0b;
  color: #ffffff;
}
.fr-row.fr-skin-diwang .fr-nick { color: #fff8e6; }
.fr-row.fr-skin-diwang .fr-row-meta,
.fr-row.fr-skin-diwang .fr-preview { color: rgba(244, 246, 249, 0.78); }
.fr-row.fr-skin-diwang.is-selected {
  background: linear-gradient(125deg, #14181f 0%, #272f3d 100%);
  box-shadow: 3px 3px 0 #f59e0b;
}
.fr-peer-head.fr-skin-liujiang {
  background: linear-gradient(115deg, #e6faf4 0%, #f4f6f9 75%);
  border-bottom-color: #00997a;
}
.fr-peer-head.fr-skin-mixc {
  background: linear-gradient(115deg, #f7fee0 0%, #f4f6f9 75%);
}
.fr-peer-head.fr-skin-diwang {
  background: linear-gradient(115deg, #1a202c 0%, #262e3d 100%);
  color: #ffffff;
}
.fr-peer-head.fr-skin-diwang .fr-peer-nick { color: #fff8e6; }
.fr-peer-head.fr-skin-diwang .fr-peer-status { color: rgba(244, 246, 249, 0.8); }

.fr-party-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font-size: 10px;
  font-weight: 900;
}
.fr-party-chip svg { width: 11px; height: 11px; flex: none; }
.fr-skin-tag {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 900;
  border: 1.5px solid var(--lz-ink, #14181f);
  background: var(--lz-gold-bg, #fff8e6);
  color: var(--lz-ink, #14181f);
}

/* Clickable Home-Visit / Yacht-Board DM Invite Card */
.fr-invite-dm-card {
  width: min(296px, 100%);
  padding: 11px 12px;
  border-radius: 13px;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.fr-invite-dm-card.is-yacht {
  background: linear-gradient(145deg, #eaf6fc 0%, #ffffff 72%);
}
.fr-invite-dm-card.is-home {
  background: linear-gradient(145deg, #f7fee0 0%, #ffffff 72%);
}
.fr-invite-dm-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.fr-invite-dm-ico {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--lz-lime, #ccf73a);
  border: 1.5px solid var(--lz-ink, #14181f);
  display: grid;
  place-items: center;
  flex: none;
}
.fr-invite-dm-ico svg { width: 16px; height: 16px; }
.fr-invite-dm-kicker {
  font-size: 10.5px;
  font-weight: 900;
  color: var(--lz-sub, #5b6675);
}
.fr-invite-dm-title {
  font-size: 13.5px;
  font-weight: 900;
  line-height: 1.25;
}
.fr-invite-dm-btn {
  width: 100%;
  padding: 7px 10px;
  font-size: 12px;
}
.fr-invite-dm-btn svg { width: 14px; height: 14px; }
.fr-dm-time {
  padding: 0 4px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--lz-muted, #677384);
  font-variant-numeric: tabular-nums;
}

/* DM Composer */
.fr-dm-composer {
  flex: none;
  background: var(--lz-bg, #f4f6f9);
  border-top: 2px solid var(--lz-ink, #14181f);
  padding: 10px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.fr-dm-err {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #fff1f2;
  color: #be123c;
  border: 1.5px solid var(--lz-coral, #ff4d5a);
  font-size: 12px;
  font-weight: 800;
}
.fr-dm-err svg { width: 14px; height: 14px; flex: none; }
.fr-dm-err[hidden] { display: none !important; }
.fr-dm-form {
  display: flex;
  align-items: center;
  gap: 8px;
}
.fr-dm-input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border-radius: var(--lz-r-sm, 9px);
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  font: 600 13px/1 var(--font-ui);
  outline: none;
}
.fr-dm-input:focus {
  box-shadow: 0 0 0 2.5px var(--lz-lime, #ccf73a);
}
.fr-dm-count {
  flex: none;
  font-size: 11px;
  font-weight: 800;
  color: var(--lz-muted, #677384);
  font-variant-numeric: tabular-nums;
}
.fr-dm-send {
  flex: none;
  height: 38px;
  padding: 0 15px;
}
.fr-dm-send svg { width: 15px; height: 15px; }

/* Small list empty card */
.fr-list-empty {
  margin: auto 0;
  padding: 24px 14px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
}

@media (max-width: 768px) and (min-height: 561px), (max-width: 768px) and (orientation: portrait) {
  #lz-friends-overlay {
    padding: max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px));
    box-sizing: border-box;
  }
  .fr-shell {
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    box-sizing: border-box;
    border-radius: var(--lz-r-lg, 16px);
  }
  .fr-main {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(180px, 44%) minmax(0, 56%);
  }
  .fr-sidebar {
    border-right: none;
    border-bottom: 2px solid var(--lz-ink, #14181f);
  }
  .fr-head {
    padding: 10px 12px;
  }
  .fr-title {
    font-size: 18px;
  }
  .fr-peer-head {
    padding: 9px 12px;
  }
}
@media (max-height: 560px) and (orientation: landscape) {
  #lz-friends-overlay {
    padding: max(6px, env(safe-area-inset-top, 0px)) max(10px, env(safe-area-inset-right, 0px)) max(6px, env(safe-area-inset-bottom, 0px)) max(10px, env(safe-area-inset-left, 0px));
    box-sizing: border-box;
  }
  .fr-shell {
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    box-sizing: border-box;
    border-radius: 14px;
  }
  .fr-head {
    padding: 7px 12px;
    gap: 8px;
  }
  .fr-head-left {
    gap: 8px;
  }
  .fr-head-ico {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  }
  .fr-head-ico svg {
    width: 16px;
    height: 16px;
  }
  .fr-eyebrow {
    display: none;
  }
  .fr-title {
    margin-top: 0;
    font-size: 16px;
  }
  .fr-icon-btn,
  .fr-close-btn {
    width: 32px;
    height: 32px;
  }
  .fr-guest-wrap {
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 10px 16px;
    overflow-y: auto;
  }
  .fr-guest-card {
    margin: auto;
    width: min(560px, 100%);
    padding: 14px 18px;
    gap: 8px;
  }
  .fr-guest-ico {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  }
  .fr-guest-ico svg {
    width: 20px;
    height: 20px;
  }
  .fr-guest-title {
    font-size: 16px;
  }
  .fr-guest-sub {
    font-size: 12px;
    line-height: 1.45;
  }
  .fr-guest-tags {
    gap: 5px;
  }
  .fr-guest-cta {
    margin-top: 2px;
    padding: 9px 18px;
    font-size: 13px;
  }
  .fr-main {
    grid-template-columns: clamp(180px, 33%, 270px) minmax(0, 1fr);
  }
  .fr-tabs {
    padding: 6px 8px;
    gap: 5px;
  }
  .fr-tab-btn {
    height: 30px;
    font-size: 11.5px;
  }
  .fr-list-scroll {
    padding: 8px 8px 10px;
    gap: 6px;
  }
  .fr-row {
    padding: 7px 9px;
  }
  .fr-peer-head {
    padding: 7px 10px;
  }
  .fr-dm-list {
    padding: 8px 10px;
    gap: 7px;
  }
  .fr-dm-composer {
    padding: 6px 10px 8px;
    gap: 5px;
  }
  .fr-dm-input,
  .fr-dm-send {
    height: 34px;
  }
}
@media (max-height: 360px) and (orientation: landscape) {
  .fr-head {
    padding: 5px 10px;
  }
  .fr-guest-wrap {
    padding: 6px 12px;
  }
  .fr-guest-card {
    padding: 10px 14px;
    gap: 6px;
  }
  .fr-guest-ico {
    display: none;
  }
  .fr-guest-title {
    font-size: 15px;
  }
  .fr-guest-sub {
    font-size: 11.5px;
    line-height: 1.38;
  }
  .fr-guest-cta {
    padding: 7px 16px;
    font-size: 12.5px;
  }
}
`;

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS + MEETUP_STYLE;
  document.head.appendChild(style);
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitialChar(nick) {
  const s = String(nick || '').trim();
  return s ? s.slice(0, 1).toUpperCase() : '柳';
}

function formatShortResidentNo(residentNo) {
  const raw = String(residentNo || '').trim();
  if (!raw) return '';
  return raw.length > 14 ? `${raw.slice(0, 14)}` : raw;
}

const hasValidCoord = outdoorFriend;

function formatVehicleLabel(vehicleId) {
  const vid = String(vehicleId || '').trim();
  if (!vid) return '';
  const def = getVehicleDef(vid);
  return def?.shortName || def?.name || vid;
}

function formatDmTime(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  const d = new Date(n);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return `${hh}:${mm}`;
  }
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${mo}-${da} ${hh}:${mm}`;
}

function exitPointerLockSafe() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  } catch {
    /* ignore */
  }
}

async function copyTextWithFallback(text) {
  const str = String(text || '').trim();
  if (!str) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function createFriendsModal({
  friendsClient = null,
  walkInvites = null,
  authClient = null,
  cityPulse = null,
  progressStore = null,
  realEstate = null,
  realEstateSystem = null,
  sound = null,
  onOpenChange = null,
  onOpenAuth = null,
  onNavigateToFriend = null,
  onTeleportToFriend = null,
  onInviteFriendToHome = null,
  onInviteFriendToYacht = null,
  onVisitFriendHome = null,
  onBoardFriendYacht = null,
  getFriendCosmetics = null,
  getRemoteWatercraftPose = null,
  getSelfPartyInfo = null,
  onToast = null,
  onFriendsChanged = null,
} = {}) {
  ensureStyles();

  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);

  const root = document.createElement('div');
  root.id = 'lz-friends-overlay';
  root.hidden = true;
  root.innerHTML = `
    <div class="fr-backdrop" data-fr-close></div>
    <div class="fr-shell" role="dialog" aria-modal="true" aria-label="我的柳州好友">
      <header class="fr-head">
        <div class="fr-head-left">
          <div class="fr-head-ico" aria-hidden="true">${ICON.users}</div>
          <div class="fr-head-text">
            <div class="fr-eyebrow-row">
              <span class="fr-eyebrow">LIUZHOU SOCIAL</span>
              <span class="fr-online-pill" data-fr-online-pill>
                <span class="fr-online-pill-dot"></span>
                <span data-fr-online-text>0 人在线</span>
              </span>
            </div>
            <div class="fr-title">我的柳州好友</div>
          </div>
        </div>
        <div class="fr-head-controls">
          <button type="button" class="mt-btn" data-fr-walk aria-pressed="false" hidden>约朋友</button>
          <button type="button" class="fr-icon-btn" data-fr-refresh title="刷新好友与状态">${ICON.refresh}</button>
          <button type="button" class="lz-close fr-close-btn" data-fr-close title="关闭好友面板 (I / Esc)">${ICON.close}</button>
        </div>
      </header>

      <section class="mt-pane" data-fr-walk-pane aria-label="和朋友一起逛" hidden></section>
      <div class="fr-guest-wrap" data-fr-guest hidden>
        <div class="lz-card fr-guest-card">
          <div class="fr-guest-ico" aria-hidden="true">${ICON.users}</div>
          <div class="fr-guest-title">登录柳州居民账号，结识同城好友</div>
          <div class="fr-guest-sub">登录后即可添加柳州市民为好友，查看实时所在城区与座驾，随时 1v1 私聊、一键导航或传送找 TA，并在排行榜好友榜同场切磋。</div>
          <div class="fr-guest-tags">
            <span class="lz-badge lz-badge-jade">实时在线城区</span>
            <span class="lz-badge lz-badge-lime">1v1 市民私聊</span>
            <span class="lz-badge">导航 / 传送找 TA</span>
            <span class="lz-badge lz-badge-gold">好友排行榜</span>
          </div>
          <button type="button" class="lz-btn lz-btn-primary fr-guest-cta" data-fr-auth>
            <span>立即登录 / 注册</span>
            ${ICON.arrow}
          </button>
        </div>
      </div>

      <div class="fr-main" data-fr-main hidden>
        <aside class="fr-sidebar">
          <nav class="fr-tabs" aria-label="好友功能切换">
            <button type="button" class="fr-tab-btn is-active" data-fr-tab="friends">
              <span>好友</span>
              <span data-fr-friends-count>(0)</span>
            </button>
            <button type="button" class="fr-tab-btn" data-fr-tab="requests">
              <span>申请</span>
              <span class="fr-tab-dot" data-fr-req-dot hidden>0</span>
            </button>
            <button type="button" class="fr-tab-btn" data-fr-tab="discover">
              <span>找市民</span>
            </button>
          </nav>

          <div class="fr-pane-wrap">
            <div class="fr-pane" data-fr-pane="friends">
              <div class="fr-list-scroll" data-fr-friends-list></div>
            </div>

            <div class="fr-pane" data-fr-pane="requests" hidden>
              <div class="fr-list-scroll" data-fr-requests-list></div>
            </div>

            <div class="fr-pane" data-fr-pane="discover" hidden>
              <div class="fr-discover-top">
                <div class="fr-search-box">
                  <span class="fr-search-ico" aria-hidden="true">${ICON.search}</span>
                  <input type="text" class="fr-search-input" data-fr-search maxlength="40" autocomplete="off" placeholder="搜索昵称或居民号…" />
                  <button type="button" class="fr-search-clear" data-fr-search-clear title="清空搜索" hidden>${ICON.close}</button>
                </div>
                <div class="fr-invite-card" data-fr-invite-card></div>
              </div>
              <div class="fr-list-scroll" data-fr-discover-list></div>
            </div>
          </div>
        </aside>

        <section class="fr-detail">
          <div class="fr-detail-empty" data-fr-detail-empty>
            <div class="lz-card fr-empty-box">
              <div class="fr-empty-ico" aria-hidden="true">${ICON.chat}</div>
              <div class="fr-empty-title">选择一位好友开始互动</div>
              <div class="fr-empty-sub">点击左侧好友即可发起 1v1 私聊，好友在线时还可一键设置导航路线或传送到 TA 身边。</div>
            </div>
          </div>

          <div class="fr-chat-shell" data-fr-chat-shell hidden>
            <div class="fr-peer-head" data-fr-peer-head></div>
            <div class="fr-dm-list" data-fr-dm-list aria-live="polite"></div>
            <div class="fr-dm-composer">
              <div class="fr-dm-err" data-fr-dm-err hidden></div>
              <form class="fr-dm-form" data-fr-dm-form>
                <input type="text" class="fr-dm-input" data-fr-dm-input maxlength="300" autocomplete="off" placeholder="发一条私信给好友… (Enter 发送)" />
                <span class="fr-dm-count" data-fr-dm-count hidden>0/300</span>
                <button type="submit" class="lz-btn lz-btn-primary fr-dm-send" data-fr-dm-send>
                  ${ICON.send}
                  <span>发送</span>
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const onlinePillEl = $('[data-fr-online-pill]');
  const onlineTextEl = $('[data-fr-online-text]');
  const refreshBtn = $('[data-fr-refresh]');
  const guestEl = $('[data-fr-guest]');
  const mainEl = $('[data-fr-main]');
  const friendsCountEl = $('[data-fr-friends-count]');
  const reqDotEl = $('[data-fr-req-dot]');
  const friendsListEl = $('[data-fr-friends-list]');
  const requestsListEl = $('[data-fr-requests-list]');
  const discoverListEl = $('[data-fr-discover-list]');
  const inviteCardEl = $('[data-fr-invite-card]');
  const searchInputEl = $('[data-fr-search]');
  const searchClearEl = $('[data-fr-search-clear]');
  const detailEmptyEl = $('[data-fr-detail-empty]');
  const chatShellEl = $('[data-fr-chat-shell]');
  const peerHeadEl = $('[data-fr-peer-head]');
  const dmListEl = $('[data-fr-dm-list]');
  const dmErrEl = $('[data-fr-dm-err]');
  const dmFormEl = $('[data-fr-dm-form]');
  const dmInputEl = $('[data-fr-dm-input]');
  const dmCountEl = $('[data-fr-dm-count]');
  const dmSendBtnEl = $('[data-fr-dm-send]');

  let opened = false;
  let disposed = false;
  let activeTab = 'friends'; // 'friends' | 'requests' | 'discover'
  let selectedPeerId = '';
  let dmLoadingPeerId = '';
  let dmSending = false;
  let dmErrorText = '';
  let removeConfirmPeerId = '';
  let removeConfirmTimer = null;
  let searchDebounceTimer = null;
  let searchLoading = false;
  let busyActionKey = '';
  let inviteCopied = false;
  let inviteCopyTimer = null;
  let teleportCooldownUntil = 0;
  let teleportTimer = null;
  let lastRenderedDmPeerId = '';
  let lastRenderedDmCount = -1;
  const livePartyInvitesByPeer = new Map(); // peerId -> { mode, propertyId, boatId, targetName, themeId, aquariumTier, ts }

  function resolveFriendCardSkin(friend) {
    if (!friend) return null;
    const extra = typeof getFriendCosmetics === 'function' ? getFriendCosmetics(friend.userId) : null;
    const skinId = String(
      friend.friendCard ||
        friend.cardSkin ||
        friend.cosmetics?.friendCard ||
        extra?.friendCard ||
        ''
    ).trim();
    return FRIEND_CARD_SKIN_META[skinId] || null;
  }

  function resolveSelfHomeInviteInfo() {
    const reRef = realEstate || realEstateSystem || null;
    const props = progressStore?.getPropertiesState?.() || null;
    const externalInfo = typeof getSelfPartyInfo === 'function' ? getSelfPartyInfo() : null;
    const isVisitingOther = Boolean(reRef?.getVisitingSession?.());
    const rawActivePid = !isVisitingOther ? String(reRef?.getActivePropertyId?.() || '').trim() : '';
    const ownedSet = new Set(Array.isArray(props?.owned) ? props.owned : ['apt_1802']);
    const unlockAll = Boolean(progressStore?.isUnlockAll?.());
    const activePid =
      rawActivePid &&
      getPropertyDef(rawActivePid) &&
      (ownedSet.has(rawActivePid) || unlockAll || Number(getPropertyDef(rawActivePid)?.price) <= 0)
        ? rawActivePid
        : '';
    const externalPid = String(externalInfo?.propertyId || '').trim();
    const primaryPid = String(reRef?.getPrimaryPropertyId?.() || props?.primaryId || '').trim();

    const pid =
      activePid ||
      (externalPid && getPropertyDef(externalPid) ? externalPid : '') ||
      (primaryPid && getPropertyDef(primaryPid) ? primaryPid : '') ||
      'apt_1802';
    const def = getPropertyDef(pid);
    const propertyName =
      (pid === externalPid && externalInfo?.propertyName) ||
      def?.name ||
      '柳江湾景公寓 1802 室';
    const propertyShortLabel = def?.shortLabel || propertyName;
    const wc = progressStore?.getWatercraftState?.();
    const boatId = externalInfo?.boatId || wc?.activeWatercraftId || (wc?.owned?.[0] || '');
    const boatDef = boatId ? getWatercraftDef(boatId) : null;
    return {
      ...(externalInfo && typeof externalInfo === 'object' ? externalInfo : {}),
      propertyId: pid,
      propertyName,
      propertyShortLabel,
      themeId: props?.themeByProperty?.[pid] || (pid === externalPid ? externalInfo?.themeId : '') || 'native_oak',
      aquariumTier: props?.aquariumTier || externalInfo?.aquariumTier || 'tank_8',
      boatId: boatId || 'party_yacht',
      boatName: externalInfo?.boatName || boatDef?.name || '百里柳江双层派对游艇',
      hasYacht: Boolean(externalInfo?.hasYacht ?? (boatId || props?.owned?.includes('fengqing_yacht_cabin'))),
    };
  }

  function receivePartyInvite(payload) {
    if (!payload || typeof payload !== 'object') return;
    const peerId = String(payload.fromUserId || payload.hostUserId || payload.userId || '').trim();
    if (!peerId) return;
    livePartyInvitesByPeer.set(peerId, {
      mode: payload.mode === 'yacht' ? 'yacht' : 'home',
      hostId: String(payload.hostId || payload.fromId || '').trim(),
      propertyId: String(payload.propertyId || 'apt_1802'),
      boatId: String(payload.boatId || payload.wcId || 'party_yacht'),
      targetName: String(payload.targetName || payload.yachtName || payload.propertyName || payload.boatName || '柳江湾景公寓 1802 室'),
      themeId: String(payload.themeId || 'native_oak'),
      aquariumTier: String(payload.aquariumTier || 'tank_8'),
      hostNick: String(payload.fromNick || payload.hostNick || '柳州好友'),
      ts: Date.now(),
    });
    if (opened && !disposed) renderAll();
  }

  const walkBtn=$('[data-fr-walk]');
  let walkOpen=false, initialPlace=null;
  const walkPane=walkInvites && createMeetupPane({
    node:$('[data-fr-walk-pane]'), client:walkInvites, escape:escapeHtml,
    friendList:getSortedFriends, close, toast:(...a)=>onToast?.(...a),
    click:()=>sfx()?.playUiClick?.(),
    showChat(uid) {
      walkOpen=false;
      open({peerId:uid});
    },
    showDirectory() {
      walkOpen=false;
      activeTab='discover';
      renderAll();
      void friendsClient?.searchDirectory?.(searchInputEl.value.trim());
    },
  });
  const stopWalk=walkInvites?.onChange(()=>{
    if (opened && !disposed) renderAll();
  });
  function isAuthed() {
    if (typeof authClient?.isLoggedIn === 'function') return Boolean(authClient.isLoggedIn());
    if (typeof friendsClient?.isAuthed === 'function') return Boolean(friendsClient.isAuthed());
    return false;
  }

  function getSelfUserId() {
    return String(authClient?.getUser?.()?.id || '').trim();
  }

  function getDistrictLabel(item) {
    if (!hasValidCoord(item)) return '';
    try {
      const place=outingLabel(item.x,item.z,item.y);
      if (place) return place;
      const d = cityPulse?.getDistrictNameAt?.(Number(item.x), Number(item.z));
      return typeof d === 'string' && d.trim() ? d.trim() : '柳州城中';
    } catch {
      return '柳州城中';
    }
  }

  function getTeleportCooldownRemainSec() {
    const rem = teleportCooldownUntil - Date.now();
    return rem > 0 ? Math.ceil(rem / 1000) : 0;
  }

  function inviteLabel(yacht,seconds) {
    return seconds>0 ? `传送冷却 ${seconds}s` : yacht ? '一键登船游江' : '一键传送做客';
  }

  function refreshInviteButtons() {
    const seconds=getTeleportCooldownRemainSec();
    // 只更新收到的邀请，不重建聊天记录、改变滚动位置或启用自己发出的卡片。
    for (const btn of dmListEl.querySelectorAll('.fr-dm-row:not(.is-self) .fr-invite-dm-btn')) {
      btn.disabled = seconds>0;
      const text=inviteLabel('frAcceptYachtInvite' in btn.dataset,seconds);
      const label=btn.querySelector('span');
      if (label && label.textContent!==text) label.textContent=text;
    }
  }

  function ensureTeleportCooldownTicker() {
    if (teleportTimer !== null) return;
    teleportTimer = setInterval(() => {
      if (disposed) {
        clearInterval(teleportTimer);
        teleportTimer = null;
        return;
      }
      if (getTeleportCooldownRemainSec() <= 0) {
        clearInterval(teleportTimer);
        teleportTimer = null;
      }
      if (opened && selectedPeerId) {
        renderPeerHeader();
        refreshInviteButtons();
      }
    }, 500);
  }

  function startTeleportCooldown(ms = TELEPORT_COOLDOWN_MS) {
    const dur = Math.max(1000, Number(ms) || TELEPORT_COOLDOWN_MS);
    teleportCooldownUntil = Math.max(teleportCooldownUntil, Date.now() + dur);
    ensureTeleportCooldownTicker();
    if (opened && selectedPeerId) {
      renderPeerHeader();
      refreshInviteButtons();
    }
  }

  function clearRemoveConfirm() {
    removeConfirmPeerId = '';
    if (removeConfirmTimer !== null) {
      clearTimeout(removeConfirmTimer);
      removeConfirmTimer = null;
    }
  }

  function setDmError(msg) {
    dmErrorText = typeof msg === 'string' ? msg.trim() : '';
    if (dmErrorText) {
      dmErrEl.hidden = false;
      dmErrEl.innerHTML = `${ICON.alert}<span>${escapeHtml(dmErrorText)}</span>`;
    } else {
      dmErrEl.hidden = true;
      dmErrEl.innerHTML = '';
    }
  }

  function syncDmCharCount() {
    const len = dmInputEl.value.length;
    if (len >= 180) {
      dmCountEl.hidden = false;
      dmCountEl.textContent = `${len}/300`;
    } else {
      dmCountEl.hidden = true;
    }
  }

  function syncTabsUI() {
    root.querySelectorAll('[data-fr-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.frTab === activeTab);
    });
    root.querySelectorAll('[data-fr-pane]').forEach((pane) => {
      pane.hidden = pane.dataset.frPane !== activeTab;
    });
  }

  function getSortedFriends(snap) {
    const list = Array.isArray(snap?.friends) ? [...snap.friends] : [];
    list.sort((a, b) => {
      if (Boolean(a.online) !== Boolean(b.online)) return a.online ? -1 : 1;
      const ua = Number(a.unreadCount) || 0;
      const ub = Number(b.unreadCount) || 0;
      if (ua !== ub) return ub - ua;
      const ta = Number(a.lastMessageAt) || Number(a.sinceAt) || 0;
      const tb = Number(b.lastMessageAt) || Number(b.sinceAt) || 0;
      if (ta !== tb) return tb - ta;
      return String(a.nick || '').localeCompare(String(b.nick || ''), 'zh-CN');
    });
    return list;
  }

  function renderHeaderStats(snap) {
    const authed = isAuthed();
    if (!authed) {
      onlinePillEl.hidden = true;
      return;
    }
    onlinePillEl.hidden = false;
    const friends = Array.isArray(snap?.friends) ? snap.friends : [];
    const onlineCnt = friends.reduce((acc, f) => acc + (f.online ? 1 : 0), 0);
    onlineTextEl.textContent = `${onlineCnt} 人在线`;
    friendsCountEl.textContent = `(${friends.length})`;

    const reqCount = Array.isArray(snap?.incomingRequests) ? snap.incomingRequests.length : 0;
    if (reqCount > 0) {
      reqDotEl.hidden = false;
      reqDotEl.textContent = reqCount > 99 ? '99+' : String(reqCount);
    } else {
      reqDotEl.hidden = true;
    }
  }

  function renderFriendsTab(snap) {
    const sorted = getSortedFriends(snap);
    if (sorted.length === 0) {
      friendsListEl.innerHTML = `
        <div class="fr-list-empty">
          <div class="fr-empty-ico" aria-hidden="true">${ICON.users}</div>
          <div class="fr-empty-title">还没有柳州好友</div>
          <div class="fr-empty-sub">去「找市民」搜索同城玩家，或分享你的邀请码让朋友一键互加好友。</div>
          <button type="button" class="lz-btn lz-btn-primary fr-mini-btn" data-fr-jump-discover>
            ${ICON.userPlus}
            <span>去找柳州市民</span>
          </button>
        </div>
      `;
      return;
    }

    friendsListEl.innerHTML = sorted
      .map((f) => {
        const isSel = f.userId === selectedPeerId;
        const district = getDistrictLabel(f);
        const vehLabel = f.online ? formatVehicleLabel(f.vehicle) : '';
        const unreadCnt = Number(f.unreadCount) || 0;
        const shortNo = formatShortResidentNo(f.residentNo);
        const skin = resolveFriendCardSkin(f);
        const liveInvite = livePartyInvitesByPeer.get(f.userId) || null;
        const liveWcPose = f.online ? getRemoteWatercraftPose?.(f.userId) || null : null;
        const openHomeId = f.openHomePropertyId || f.partyPropertyId || (liveInvite?.mode === 'home' ? liveInvite.propertyId : '');
        const hasLiveYacht = Boolean(
          liveWcPose ||
            f.activeYacht ||
            f.watercraftId === 'party_yacht' ||
            f.watercraftId === 'yaobu_huafang' ||
            liveInvite?.mode === 'yacht'
        );
        const preview = f.lastMessage
          ? formatDmPreviewText(f.lastMessage)
          : f.online
            ? '点击查看动态或发送私信'
            : '离线中 · 留言后上线可见';

        return `
          <button type="button" class="fr-row${skin ? ` ${skin.cls}` : ''}${isSel ? ' is-selected' : ''}" data-fr-select="${escapeHtml(f.userId)}">
            <div class="fr-avatar" aria-hidden="true">
              <span>${escapeHtml(getInitialChar(f.nick))}</span>
              <span class="fr-status-dot${f.online ? ' is-online' : ''}"></span>
            </div>
            <div class="fr-row-main">
              <div class="fr-row-top">
                <span class="fr-nick">${escapeHtml(f.nick)}</span>
                ${shortNo ? `<span class="fr-res-tag">${escapeHtml(shortNo)}</span>` : ''}
              </div>
              <div class="fr-row-meta">
                ${
                  f.online
                    ? `<span class="fr-loc-chip">${ICON.pin}<span>${escapeHtml(district || '在线')}</span></span>`
                    : `<span>离线</span>`
                }
                ${vehLabel ? `<span class="fr-veh-chip">${ICON.car}<span>${escapeHtml(vehLabel)}</span></span>` : ''}
                ${f.online && openHomeId ? `<span class="fr-party-chip">${ICON.home}<span>可做客</span></span>` : ''}
                ${f.online && hasLiveYacht ? `<span class="fr-party-chip">${ICON.yacht}<span>可登船</span></span>` : ''}
              </div>
              <div class="fr-preview">${escapeHtml(preview)}</div>
            </div>
            ${
              unreadCnt > 0
                ? `<span class="fr-unread-badge">${unreadCnt > 99 ? '99+' : unreadCnt}</span>`
                : ''
            }
          </button>
        `;
      })
      .join('');
  }

  function renderRequestsTab(snap) {
    const incoming = Array.isArray(snap?.incomingRequests) ? snap.incomingRequests : [];
    const outgoing = Array.isArray(snap?.outgoingRequests) ? snap.outgoingRequests : [];

    if (incoming.length === 0 && outgoing.length === 0) {
      requestsListEl.innerHTML = `
        <div class="fr-list-empty">
          <div class="fr-empty-ico" aria-hidden="true">${ICON.userPlus}</div>
          <div class="fr-empty-title">暂无待处理申请</div>
          <div class="fr-empty-sub">收到好友申请时会在这里出现，你也可以在「找市民」中主动结交同城玩家。</div>
        </div>
      `;
      return;
    }

    const parts = [];
    if (incoming.length > 0) {
      parts.push(`<div class="fr-section-hd"><span>收到的好友申请 (${incoming.length})</span></div>`);
      for (const req of incoming) {
        const shortNo = formatShortResidentNo(req.residentNo);
        const busy = busyActionKey === `resp:${req.userId}`;
        parts.push(`
          <div class="fr-person-card">
            <div class="fr-avatar" aria-hidden="true">
              <span>${escapeHtml(getInitialChar(req.nick))}</span>
              <span class="fr-status-dot${req.online ? ' is-online' : ''}"></span>
            </div>
            <div class="fr-row-main">
              <div class="fr-row-top">
                <span class="fr-nick">${escapeHtml(req.nick)}</span>
                ${shortNo ? `<span class="fr-res-tag">${escapeHtml(shortNo)}</span>` : ''}
              </div>
              <div class="fr-row-meta">
                <span>${escapeHtml(req.title || '柳州新市民')}</span>
                <span>· ${req.online ? '当前在线' : '离线'}</span>
              </div>
            </div>
            <div class="fr-person-actions">
              <button type="button" class="lz-btn lz-btn-primary fr-mini-btn" data-fr-accept="${escapeHtml(req.userId)}" ${busy ? 'disabled' : ''}>同意</button>
              <button type="button" class="lz-btn lz-btn-ghost fr-mini-btn" data-fr-decline="${escapeHtml(req.userId)}" ${busy ? 'disabled' : ''}>拒绝</button>
            </div>
          </div>
        `);
      }
    }

    if (outgoing.length > 0) {
      parts.push(`<div class="fr-section-hd" style="margin-top:${incoming.length > 0 ? '6px' : '0'}"><span>已发出的申请 (${outgoing.length})</span></div>`);
      for (const req of outgoing) {
        const shortNo = formatShortResidentNo(req.residentNo);
        const busy = busyActionKey === `cancel:${req.userId}`;
        parts.push(`
          <div class="fr-person-card">
            <div class="fr-avatar" aria-hidden="true">
              <span>${escapeHtml(getInitialChar(req.nick))}</span>
              <span class="fr-status-dot${req.online ? ' is-online' : ''}"></span>
            </div>
            <div class="fr-row-main">
              <div class="fr-row-top">
                <span class="fr-nick">${escapeHtml(req.nick)}</span>
                ${shortNo ? `<span class="fr-res-tag">${escapeHtml(shortNo)}</span>` : ''}
              </div>
              <div class="fr-row-meta">
                <span>等待对方确认</span>
              </div>
            </div>
            <div class="fr-person-actions">
              <button type="button" class="lz-btn lz-btn-ghost fr-mini-btn" data-fr-cancel-req="${escapeHtml(req.userId)}" ${busy ? 'disabled' : ''}>撤回</button>
            </div>
          </div>
        `);
      }
    }

    requestsListEl.innerHTML = parts.join('');
  }

  function renderInviteCard() {
    const user = authClient?.getUser?.() || null;
    const code = String(user?.personalInviteCode || '').trim();
    const rem = Number.isFinite(Number(user?.personalInviteRemaining)) ? Number(user.personalInviteRemaining) : null;
    const max = Number.isFinite(Number(user?.personalInviteMax)) ? Number(user.personalInviteMax) : null;
    const quotaText = rem !== null && max !== null && max > 0 ? `剩余 ${rem}/${max} 次` : '';

    inviteCardEl.innerHTML = `
      <div class="fr-invite-head">
        <span class="fr-invite-title">${ICON.ticket}<span>我的好友邀请码</span></span>
        ${quotaText ? `<span class="fr-invite-quota">${escapeHtml(quotaText)}</span>` : ''}
      </div>
      <div class="fr-invite-code-row">
        <div class="fr-invite-code" data-fr-invite-code>${escapeHtml(code || '暂无可用邀请码')}</div>
        <button type="button" class="lz-btn lz-btn-primary fr-mini-btn" data-fr-copy-invite ${code ? '' : 'disabled'}>
          ${inviteCopied ? ICON.check : ICON.copy}
          <span>${inviteCopied ? '已复制' : '复制'}</span>
        </button>
      </div>
      <div class="fr-invite-note">好友使用你的邀请码注册后将自动互加好友</div>
    `;
  }

  function renderDiscoverList(snap) {
    renderInviteCard();
    const selfId = getSelfUserId();
    const rawDir = Array.isArray(snap?.directory) ? snap.directory : [];
    const list = rawDir.filter((u) => u && u.userId && u.userId !== selfId);
    const q = searchInputEl.value.trim();
    searchClearEl.hidden = !q;

    if (searchLoading && list.length === 0) {
      discoverListEl.innerHTML = `<div class="fr-list-empty"><div class="fr-empty-sub">正在搜索柳州注册市民…</div></div>`;
      return;
    }

    if (list.length === 0) {
      discoverListEl.innerHTML = `
        <div class="fr-list-empty">
          <div class="fr-empty-ico" aria-hidden="true">${ICON.search}</div>
          <div class="fr-empty-title">${q ? '未找到匹配市民' : '暂无可添加的市民'}</div>
          <div class="fr-empty-sub">${q ? '请尝试输入其他昵称关键字或完整居民号' : '分享你的邀请码，邀好友一起逛柳州吧！'}</div>
        </div>
      `;
      return;
    }

    discoverListEl.innerHTML = list
      .map((u) => {
        const rel = friendsClient?.getRelation?.(u.userId) || u.relation || 'none';
        const shortNo = formatShortResidentNo(u.residentNo);
        const busy = busyActionKey === `add:${u.userId}` || busyActionKey === `resp:${u.userId}`;
        let btnHtml = '';
        if (rel === 'friend') {
          btnHtml = `<button type="button" class="lz-btn fr-mini-btn is-done" disabled>${ICON.check}<span>已是好友</span></button>`;
        } else if (rel === 'pending_out') {
          btnHtml = `<button type="button" class="lz-btn lz-btn-ghost fr-mini-btn" disabled>已申请</button>`;
        } else if (rel === 'pending_in') {
          btnHtml = `<button type="button" class="lz-btn lz-btn-primary fr-mini-btn" data-fr-accept="${escapeHtml(u.userId)}" ${busy ? 'disabled' : ''}>同意</button>`;
        } else {
          btnHtml = `<button type="button" class="lz-btn lz-btn-primary fr-mini-btn" data-fr-add="${escapeHtml(u.userId)}" ${busy ? 'disabled' : ''}>${ICON.userPlus}<span>加好友</span></button>`;
        }

        return `
          <div class="fr-person-card">
            <div class="fr-avatar" aria-hidden="true">
              <span>${escapeHtml(getInitialChar(u.nick))}</span>
              <span class="fr-status-dot${u.online ? ' is-online' : ''}"></span>
            </div>
            <div class="fr-row-main">
              <div class="fr-row-top">
                <span class="fr-nick">${escapeHtml(u.nick)}</span>
                ${shortNo ? `<span class="fr-res-tag">${escapeHtml(shortNo)}</span>` : ''}
              </div>
              <div class="fr-row-meta">
                <span>${escapeHtml(u.title || '柳州新市民')}</span>
                <span>· ${u.online ? '在线' : '离线'}</span>
              </div>
            </div>
            <div class="fr-person-actions">${btnHtml}</div>
          </div>
        `;
      })
      .join('');
  }

  function renderPeerHeader() {
    const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
    if (!friend) {
      detailEmptyEl.hidden = false;
      chatShellEl.hidden = true;
      return;
    }
    detailEmptyEl.hidden = true;
    chatShellEl.hidden = false;

    const canLocate = hasValidCoord(friend);
    const district = canLocate ? getDistrictLabel(friend) : '';
    const vehLabel = friend.online ? formatVehicleLabel(friend.vehicle) : '';
    const cdSec = getTeleportCooldownRemainSec();
    const tpDisabled = !canLocate || cdSec > 0;
    const tpLabel = cdSec > 0 ? `传送冷却 ${cdSec}s` : '传送去身边';
    const confirmingRemove = removeConfirmPeerId === friend.userId;
    const shortNo = formatShortResidentNo(friend.residentNo);
    const skin = resolveFriendCardSkin(friend);
    const liveInvite = livePartyInvitesByPeer.get(friend.userId) || null;
    const liveWcPose = friend.online ? getRemoteWatercraftPose?.(friend.userId) || null : null;
    const friendOpenHomeId = friend.openHomePropertyId || friend.partyPropertyId || (liveInvite?.mode === 'home' ? liveInvite.propertyId : '');
    const friendHasYacht = Boolean(
      liveWcPose ||
        friend.activeYacht ||
        friend.watercraftId === 'party_yacht' ||
        friend.watercraftId === 'yaobu_huafang' ||
        liveInvite?.mode === 'yacht'
    );
    const intimacy = progressStore?.getFriendIntimacy?.(friend.userId) || null;
    const intimacyPoints = Number(intimacy?.points || 0);
    const intimacyLabel =
      intimacyPoints > 0
        ? String(intimacy?.tierName || intimacy?.label || `默契 ${intimacyPoints}`)
        : '';
    const selfInvite = resolveSelfHomeInviteInfo();
    const inviteHomeShort = selfInvite.propertyShortLabel || selfInvite.propertyName || '我的主宅';

    peerHeadEl.className = `fr-peer-head${skin ? ` ${skin.cls}` : ''}`;
    peerHeadEl.innerHTML = `
      <div class="fr-peer-top">
        <div class="fr-peer-id">
          <div class="fr-avatar" aria-hidden="true">
            <span>${escapeHtml(getInitialChar(friend.nick))}</span>
            <span class="fr-status-dot${friend.online ? ' is-online' : ''}"></span>
          </div>
          <div class="fr-peer-info">
            <div class="fr-peer-name-row">
              <span class="fr-peer-nick">${escapeHtml(friend.nick)}</span>
              ${shortNo ? `<span class="fr-res-tag">${escapeHtml(shortNo)}</span>` : ''}
              <span class="lz-badge">${escapeHtml(friend.title || '柳州新市民')}</span>
              ${intimacyLabel ? `<span class="fr-party-chip"><span>${escapeHtml(intimacyLabel)}</span></span>` : ''}
              ${skin ? `<span class="fr-skin-tag">${escapeHtml(skin.label)}</span>` : ''}
            </div>
            <div class="fr-peer-status">
              ${
                friend.online
                  ? `<span class="fr-loc-chip">${ICON.pin}<span>在线 · ${escapeHtml(district || '柳州城中')}</span></span>`
                  : `<span>当前离线</span>`
              }
              ${vehLabel ? `<span class="fr-veh-chip">${ICON.car}<span>${escapeHtml(vehLabel)}</span></span>` : ''}
            </div>
          </div>
        </div>
      </div>

      <div class="fr-peer-actions">
        <button type="button" class="lz-btn lz-btn-ghost fr-act-btn" data-fr-nav ${canLocate ? '' : 'disabled'} title="${canLocate ? '在地图与导航路线标出 TA 的实时位置' : '好友在线且在室外时可导航'}">
          ${ICON.nav}
          <span>导航找 TA</span>
        </button>
        <button type="button" class="lz-btn lz-btn-primary fr-act-btn" data-fr-tp ${tpDisabled ? 'disabled' : ''} title="${canLocate ? (cdSec > 0 ? `传送冷却中，剩余 ${cdSec} 秒` : '立即传送到好友身边') : '好友在线且在室外时可传送'}">
          ${ICON.teleport}
          <span>${escapeHtml(tpLabel)}</span>
        </button>
        <button type="button" class="lz-btn lz-btn-ghost fr-act-btn" data-fr-invite-home title="发送「${escapeHtml(selfInvite.propertyName)}」做客邀请卡，好友点击即可传送进你的房产">
          ${ICON.home}
          <span>邀来做客 · ${escapeHtml(inviteHomeShort)}</span>
        </button>
        <button type="button" class="lz-btn lz-btn-ghost fr-act-btn" data-fr-invite-yacht title="发送「登船游江」邀请卡，邀好友同乘百里柳江游艇">
          ${ICON.yacht}
          <span>邀来登船</span>
        </button>
        ${
          friendOpenHomeId
            ? `
              <button type="button" class="lz-btn lz-btn-primary fr-act-btn" data-fr-visit-home-direct="${escapeHtml(friendOpenHomeId)}" ${cdSec > 0 ? 'disabled' : ''}>
                ${ICON.home}
                <span>去 TA 家做客</span>
              </button>
            `
            : ''
        }
        ${
          friendHasYacht
            ? `
              <button type="button" class="lz-btn lz-btn-primary fr-act-btn" data-fr-board-yacht-direct ${cdSec > 0 ? 'disabled' : ''}>
                ${ICON.yacht}
                <span>登船游江</span>
              </button>
            `
            : ''
        }
        ${
          confirmingRemove
            ? `
              <button type="button" class="lz-btn lz-btn-danger fr-act-btn is-remove-confirm" data-fr-remove-confirm>
                ${ICON.trash}
                <span>确认删除?</span>
              </button>
              <button type="button" class="lz-btn lz-btn-ghost fr-act-btn" data-fr-remove-cancel>取消</button>
            `
            : `
              <button type="button" class="lz-btn lz-btn-ghost fr-act-btn is-remove" data-fr-remove>
                ${ICON.trash}
                <span>删除好友</span>
              </button>
            `
        }
      </div>
    `;
  }

  function renderDmMessages({ forceScroll = false } = {}) {
    const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
    if (!friend) return;

    const selfId = getSelfUserId();
    const msgs = friendsClient?.getDmMessages?.(friend.userId) || [];
    const peerChanged = lastRenderedDmPeerId !== friend.userId;
    const countChanged = lastRenderedDmCount !== msgs.length;
    lastRenderedDmPeerId = friend.userId;
    lastRenderedDmCount = msgs.length;

    if (dmLoadingPeerId === friend.userId && msgs.length === 0) {
      dmListEl.innerHTML = `<div class="fr-dm-empty">正在加载私聊记录…</div>`;
      return;
    }

    if (msgs.length === 0) {
      dmListEl.innerHTML = `<div class="fr-dm-empty">和 ${escapeHtml(friend.nick)} 还没有私聊消息<br/>发一句问候，开启柳州同行吧！</div>`;
      return;
    }

    const wasNearBottom = dmListEl.scrollHeight - dmListEl.scrollTop - dmListEl.clientHeight < 64;
    const cdSec = getTeleportCooldownRemainSec();
    dmListEl.innerHTML = msgs
      .map((m) => {
        const isSelf = Boolean(selfId && m.fromId === selfId);
        const timeStr = formatDmTime(m.createdAt);
        const inv = parsePartyInviteText(m.text);
        if (inv) {
          const isYacht = inv.mode === 'yacht';
          const btnAttr = isYacht
            ? `data-fr-accept-yacht-invite="${escapeHtml(inv.boatId)}" data-fr-inv-name="${escapeHtml(inv.targetName)}" data-fr-inv-host="${escapeHtml(m.fromId || friend.userId)}" data-fr-inv-nick="${escapeHtml(isSelf ? '我' : friend.nick)}"`
            : `data-fr-accept-home-invite="${escapeHtml(inv.propertyId)}" data-fr-inv-name="${escapeHtml(inv.targetName)}" data-fr-inv-theme="${escapeHtml(inv.themeId)}" data-fr-inv-aq="${escapeHtml(inv.aquariumTier)}" data-fr-inv-host="${escapeHtml(m.fromId || friend.userId)}" data-fr-inv-nick="${escapeHtml(isSelf ? '我' : friend.nick)}"`;
          const ctaLabel = isSelf
            ? (isYacht ? '已发出登船邀请' : '已发出做客邀请')
            : inviteLabel(isYacht,cdSec);
          return `
            <div class="fr-dm-row${isSelf ? ' is-self' : ''}">
              <div class="fr-invite-dm-card ${isYacht ? 'is-yacht' : 'is-home'}">
                <div class="fr-invite-dm-top">
                  <div class="fr-invite-dm-ico" aria-hidden="true">${isYacht ? ICON.yacht : ICON.home}</div>
                  <div>
                    <div class="fr-invite-dm-kicker">${isYacht ? '百里柳江 · 游艇登船邀请卡' : '柳州安居 · 上门做客邀请卡'}</div>
                    <div class="fr-invite-dm-title">${escapeHtml(inv.targetName)}</div>
                  </div>
                </div>
                <button type="button" class="lz-btn ${isSelf ? 'lz-btn-ghost' : 'lz-btn-primary'} fr-invite-dm-btn" ${btnAttr} ${(isSelf || cdSec > 0) ? 'disabled' : ''}>
                  ${ICON.teleport}
                  <span>${escapeHtml(ctaLabel)}</span>
                </button>
              </div>
              ${timeStr ? `<span class="fr-dm-time">${escapeHtml(timeStr)}</span>` : ''}
            </div>
          `;
        }
        return `
          <div class="fr-dm-row${isSelf ? ' is-self' : ''}">
            <div class="fr-dm-bubble">${escapeHtml(m.text)}</div>
            ${timeStr ? `<span class="fr-dm-time">${escapeHtml(timeStr)}</span>` : ''}
          </div>
        `;
      })
      .join('');

    if (forceScroll || peerChanged || (countChanged && wasNearBottom)) {
      dmListEl.scrollTop = dmListEl.scrollHeight;
    }
  }

  function renderAll({ forceScrollDm = false } = {}) {
    if (disposed) return;
    const authed = isAuthed();
    const snap = friendsClient?.getSnapshot?.() || {
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      directory: [],
      unread: { total: 0 },
    };

    renderHeaderStats(snap);
    walkBtn.hidden=!authed || !walkPane;
    if (walkBtn.hidden) walkOpen=false;
    const state=walkInvites?.read();
    const pending=Boolean(walkInvites?.incoming());
    walkBtn.textContent=walkOpen?'回好友页':pending?'收到邀约':state?.current?'我的相约':'约朋友';
    walkBtn.dataset.pending=String(pending && !walkOpen);
    walkBtn.setAttribute('aria-pressed',String(walkOpen));
    if (walkOpen) {
      guestEl.hidden=true;
      mainEl.hidden=true;
      walkPane.activate(snap,initialPlace,getSelfUserId());
      initialPlace=null;
      return;
    }
    walkPane?.hide();

    if (!authed) {
      guestEl.hidden = false;
      mainEl.hidden = true;
      return;
    }

    guestEl.hidden = true;
    mainEl.hidden = false;
    syncTabsUI();

    // 若当前选中的好友已被删除，清空选中态
    if (selectedPeerId && !snap.friends.some((f) => f.userId === selectedPeerId)) {
      selectedPeerId = '';
      clearRemoveConfirm();
      setDmError('');
    }

    renderFriendsTab(snap);
    renderRequestsTab(snap);
    renderDiscoverList(snap);
    renderPeerHeader();
    renderDmMessages({ forceScroll: forceScrollDm });
  }

  async function selectFriend(peerId, { focusInput = false } = {}) {
    const pid = String(peerId || '').trim();
    if (!pid) return;
    const switched = selectedPeerId !== pid;
    selectedPeerId = pid;
    if (switched) {
      clearRemoveConfirm();
      setDmError('');
      lastRenderedDmPeerId = '';
      lastRenderedDmCount = -1;
    }
    dmLoadingPeerId = pid;
    renderAll({ forceScrollDm: true });

    const res = await friendsClient?.loadDm?.(pid, 60);
    if (disposed) return;
    if (dmLoadingPeerId === pid) dmLoadingPeerId = '';
    if (res && !res.ok && res.error && selectedPeerId === pid) {
      setDmError(res.error);
    }
    if (opened && selectedPeerId === pid) {
      renderAll({ forceScrollDm: true });
      if (focusInput) {
        dmInputEl.focus();
      }
    }
  }

  async function refresh() {
    if (disposed) return null;
    if (!isAuthed()) {
      renderAll();
      return null;
    }
    refreshBtn.classList.add('is-spinning');
    const res = await friendsClient?.refresh?.({ q: searchInputEl.value.trim() });
    refreshBtn.classList.remove('is-spinning');
    if (disposed) return res;
    if (opened) {
      renderAll();
      if (!walkOpen && selectedPeerId && friendsClient?.isFriend?.(selectedPeerId)) {
        await friendsClient.loadDm(selectedPeerId, 60);
        if (opened) renderAll({ forceScrollDm: false });
      }
    }
    return res;
  }

  function open(opts = {}) {
    if (disposed) return;
    initialPlace=opts?.walk || null;
    walkOpen=Boolean(walkPane && (initialPlace || (!opts?.peerId && !opts?.tab && walkInvites.incoming())));
    if (opts && typeof opts === 'object') {
      if (opts.tab === 'friends' || opts.tab === 'requests' || opts.tab === 'discover') {
        activeTab = opts.tab;
      }
      if (typeof opts.peerId === 'string' && opts.peerId.trim()) {
        selectedPeerId = opts.peerId.trim();
        activeTab = 'friends';
      }
    }
    const wasOpen = opened;
    opened = true;
    root.hidden = false;
    exitPointerLockSafe();
    clearRemoveConfirm();
    setDmError('');

    if (!wasOpen) {
      (sfx()?.playGarageOpen || sfx()?.playUiClick)?.call(sfx());
      onOpenChange?.(true);
    }

    renderAll({ forceScrollDm: true });

    if (isAuthed()) {
      void refresh().then(() => {
        if (!opened || disposed) return;
        const snap = friendsClient?.getSnapshot?.();
        if (!walkOpen && selectedPeerId && friendsClient?.isFriend?.(selectedPeerId)) {
          void selectFriend(selectedPeerId);
        } else if (!walkOpen && !selectedPeerId && activeTab === 'friends' && snap?.friends?.length > 0) {
          const sorted = getSortedFriends(snap);
          if (sorted[0]) {
            void selectFriend(sorted[0].userId);
          }
        }
      });
    }
  }

  function close() {
    if (!opened) return;
    opened = false;
    walkOpen=false;
    initialPlace=null;
    walkPane?.hide();
    root.hidden = true;
    clearRemoveConfirm();
    setDmError('');
    if (document.activeElement && root.contains(document.activeElement)) {
      document.activeElement.blur?.();
    }
    onOpenChange?.(false);
  }

  function toggle(opts = {}) {
    if (opened) close();
    else open(opts);
  }

  async function handleSendDm() {
    if (dmSending || !selectedPeerId || !isAuthed()) return;
    const text = dmInputEl.value.trim();
    if (!text) {
      setDmError('请输入要发送的内容');
      return;
    }
    setDmError('');
    dmSending = true;
    dmSendBtnEl.disabled = true;
    const res = await friendsClient?.sendDm?.(selectedPeerId, text);
    dmSending = false;
    dmSendBtnEl.disabled = false;
    if (disposed) return;

    if (res && res.ok) {
      dmInputEl.value = '';
      syncDmCharCount();
      sfx()?.playUiClick?.();
      renderAll({ forceScrollDm: true });
    } else {
      setDmError(res?.error || '发送私信失败，请稍后重试');
    }
  }

  function triggerSearchDebounced() {
    const q = searchInputEl.value.trim();
    searchClearEl.hidden = !q;
    if (searchDebounceTimer !== null) clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(async () => {
      searchDebounceTimer = null;
      if (disposed || !isAuthed()) return;
      searchLoading = true;
      renderDiscoverList(friendsClient?.getSnapshot?.());
      await friendsClient?.searchDirectory?.(q);
      searchLoading = false;
      if (opened && !disposed) {
        renderDiscoverList(friendsClient?.getSnapshot?.());
      }
    }, 280);
  }

  // Event wiring
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-fr-close]')) {
      sfx()?.playUiClick?.();
      close();
      return;
    }

    if (e.target.closest('[data-fr-walk]') && walkPane) {
      sfx()?.playUiClick?.();
      if (walkOpen) {
        walkOpen=false;
        open({tab:'friends'});
      } else {
        walkOpen=true;
        renderAll();
        void refresh();
      }
      return;
    }

    if (e.target.closest('[data-fr-refresh]')) {
      sfx()?.playUiClick?.();
      void refresh();
      return;
    }

    if (e.target.closest('[data-fr-auth]')) {
      sfx()?.playUiClick?.();
      onOpenAuth?.();
      return;
    }

    const tabBtn = e.target.closest('[data-fr-tab]');
    if (tabBtn) {
      const next = tabBtn.dataset.frTab;
      if (next && next !== activeTab) {
        sfx()?.playUiClick?.();
        activeTab = next;
        renderAll();
        if (activeTab === 'discover' && isAuthed()) {
          void friendsClient?.searchDirectory?.(searchInputEl.value.trim());
        }
      }
      return;
    }

    if (e.target.closest('[data-fr-jump-discover]')) {
      sfx()?.playUiClick?.();
      activeTab = 'discover';
      renderAll();
      void friendsClient?.searchDirectory?.(searchInputEl.value.trim());
      return;
    }

    if (e.target.closest('[data-fr-search-clear]')) {
      sfx()?.playUiClick?.();
      searchInputEl.value = '';
      searchClearEl.hidden = true;
      triggerSearchDebounced();
      searchInputEl.focus();
      return;
    }

    if (e.target.closest('[data-fr-copy-invite]')) {
      const code = String(authClient?.getUser?.()?.personalInviteCode || '').trim();
      if (!code) return;
      const ok = await copyTextWithFallback(code);
      if (ok) {
        sfx()?.playUiClick?.();
        inviteCopied = true;
        renderInviteCard();
        onToast?.('已复制好友邀请码，发给朋友注册即可自动互加好友', 2800);
        if (inviteCopyTimer !== null) clearTimeout(inviteCopyTimer);
        inviteCopyTimer = setTimeout(() => {
          inviteCopyTimer = null;
          inviteCopied = false;
          if (opened) renderInviteCard();
        }, 2000);
      } else {
        onToast?.('复制失败，请手动选中邀请码复制', 2200);
      }
      return;
    }

    const selRow = e.target.closest('[data-fr-select]');
    if (selRow) {
      const pid = selRow.dataset.frSelect;
      if (pid) {
        sfx()?.playUiClick?.();
        void selectFriend(pid);
      }
      return;
    }

    const addBtn = e.target.closest('[data-fr-add]');
    if (addBtn) {
      const uid = addBtn.dataset.frAdd;
      if (!uid || busyActionKey) return;
      sfx()?.playUiClick?.();
      busyActionKey = `add:${uid}`;
      renderAll();
      const res = await friendsClient?.requestFriend?.({ targetUserId: uid });
      busyActionKey = '';
      if (disposed) return;
      if (res?.ok) {
        if (res.status === 'accepted' || res.alreadyFriends) {
          onToast?.('已互加为柳州好友！', 2400);
          onFriendsChanged?.('accepted');
        } else {
          onToast?.('好友申请已发送，等待对方确认', 2400);
        }
      } else {
        onToast?.(res?.error || '发送好友申请失败', 2600);
      }
      if (opened) renderAll();
      return;
    }

    const acceptBtn = e.target.closest('[data-fr-accept]');
    if (acceptBtn) {
      const uid = acceptBtn.dataset.frAccept;
      if (!uid || busyActionKey) return;
      sfx()?.playUiClick?.();
      busyActionKey = `resp:${uid}`;
      renderAll();
      const res = await friendsClient?.respondFriend?.(uid, true);
      busyActionKey = '';
      if (disposed) return;
      if (res?.ok) {
        onToast?.('已同意好友申请，你们现在是柳州好友了！', 2600);
        onFriendsChanged?.('accepted');
      } else {
        onToast?.(res?.error || '操作失败', 2400);
      }
      if (opened) renderAll();
      return;
    }

    const declineBtn = e.target.closest('[data-fr-decline]');
    if (declineBtn) {
      const uid = declineBtn.dataset.frDecline;
      if (!uid || busyActionKey) return;
      sfx()?.playUiClick?.();
      busyActionKey = `resp:${uid}`;
      renderAll();
      const res = await friendsClient?.respondFriend?.(uid, false);
      busyActionKey = '';
      if (disposed) return;
      if (res?.ok) {
        onToast?.('已拒绝该好友申请', 2000);
        onFriendsChanged?.('declined');
      } else {
        onToast?.(res?.error || '操作失败', 2400);
      }
      if (opened) renderAll();
      return;
    }

    const cancelReqBtn = e.target.closest('[data-fr-cancel-req]');
    if (cancelReqBtn) {
      const uid = cancelReqBtn.dataset.frCancelReq;
      if (!uid || busyActionKey) return;
      sfx()?.playUiClick?.();
      busyActionKey = `cancel:${uid}`;
      renderAll();
      const res = await friendsClient?.removeFriend?.(uid);
      busyActionKey = '';
      if (disposed) return;
      if (res?.ok) {
        onToast?.('已撤回好友申请', 2000);
        onFriendsChanged?.('removed');
      } else {
        onToast?.(res?.error || '撤回失败', 2400);
      }
      if (opened) renderAll();
      return;
    }

    if (e.target.closest('[data-fr-nav]')) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || !hasValidCoord(friend)) return;
      sfx()?.playUiClick?.();
      close();
      onNavigateToFriend?.(friend);
      return;
    }

    if (e.target.closest('[data-fr-tp]')) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || !hasValidCoord(friend) || getTeleportCooldownRemainSec() > 0) return;
      const result = onTeleportToFriend?.(friend);
      if (result && typeof result === 'object') {
        if (result.ok === false) {
          if (Number.isFinite(Number(result.cooldownRemainSec)) && Number(result.cooldownRemainSec) > 0) {
            startTeleportCooldown(Number(result.cooldownRemainSec) * 1000);
          }
          return;
        }
        startTeleportCooldown(Number(result.cooldownMs) || TELEPORT_COOLDOWN_MS);
        close();
      } else if (result !== false) {
        startTeleportCooldown(TELEPORT_COOLDOWN_MS);
        close();
      }
      return;
    }

    if (e.target.closest('[data-fr-invite-home]')) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || !isAuthed()) return;
      const info = resolveSelfHomeInviteInfo();
      const tagText = encodePartyInviteText({
        mode: 'home',
        targetId: info.propertyId,
        targetName: info.propertyName,
        themeId: info.themeId,
        aquariumTier: info.aquariumTier,
      });
      sfx()?.playUiClick?.();
      const res = await friendsClient?.sendDm?.(friend.userId, tagText);
      onInviteFriendToHome?.(friend, info);
      if (res?.ok) {
        onToast?.(`已向「${friend.nick}」发送「${info.propertyName}」做客邀请卡！`, 2600);
        renderAll({ forceScrollDm: true });
      } else {
        onToast?.(res?.error || '发送邀请卡失败，请稍后重试', 2400);
      }
      return;
    }

    if (e.target.closest('[data-fr-invite-yacht]')) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || !isAuthed()) return;
      const info = resolveSelfHomeInviteInfo();
      sfx()?.playUiClick?.();
      const invRes = onInviteFriendToYacht?.(friend, info);
      if (invRes === false || invRes?.ok === false) {
        return;
      }
      const resolvedBoatId = invRes?.wcId || info.boatId || 'party_yacht';
      const resolvedBoatName = invRes?.yachtName || info.boatName || '百里柳江双层派对游艇';
      const tagText = encodePartyInviteText({
        mode: 'yacht',
        targetId: resolvedBoatId,
        targetName: resolvedBoatName,
      });
      const res = await friendsClient?.sendDm?.(friend.userId, tagText);
      if (res?.ok) {
        onToast?.(`已向「${friend.nick}」发送「${resolvedBoatName}」登船游江邀请卡！`, 2600);
        renderAll({ forceScrollDm: true });
      } else {
        onToast?.(res?.error || '发送登船邀请失败，请稍后重试', 2400);
      }
      return;
    }

    const directVisitBtn = e.target.closest('[data-fr-visit-home-direct]');
    if (directVisitBtn) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || getTeleportCooldownRemainSec() > 0) return;
      const propId = directVisitBtn.dataset.frVisitHomeDirect || 'apt_1802';
      const liveInv = livePartyInvitesByPeer.get(friend.userId) || null;
      const result = onVisitFriendHome?.({
        hostUserId: friend.userId,
        hostId: friend.userId,
        hostNick: friend.nick,
        propertyId: propId,
        homeKey: `${friend.userId}:${propId}`,
        themeId: liveInv?.themeId || friend.homeTheme || 'native_oak',
        aquariumTier: liveInv?.aquariumTier || 'tank_8',
      });
      if (result && result.ok === false) return;
      startTeleportCooldown(TELEPORT_COOLDOWN_MS);
      close();
      return;
    }

    if (e.target.closest('[data-fr-board-yacht-direct]')) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || getTeleportCooldownRemainSec() > 0) return;
      const liveInv = livePartyInvitesByPeer.get(friend.userId) || null;
      const livePose = getRemoteWatercraftPose?.(friend.userId) || null;
      const result = onBoardFriendYacht?.({
        hostId: livePose?.hostId || liveInv?.hostId || friend.peerId || friend.userId,
        hostUserId: friend.userId,
        hostNick: friend.nick,
        boatId: livePose?.craftId || friend.watercraftId || liveInv?.boatId || 'party_yacht',
        friend,
      });
      if (result && result.ok === false) return;
      startTeleportCooldown(TELEPORT_COOLDOWN_MS);
      close();
      return;
    }

    const acceptHomeBtn = e.target.closest('[data-fr-accept-home-invite]');
    if (acceptHomeBtn) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || getTeleportCooldownRemainSec() > 0) return;
      const propertyId = acceptHomeBtn.dataset.frAcceptHomeInvite || 'apt_1802';
      const hostUid = acceptHomeBtn.dataset.frInvHost || friend.userId;
      const payload = {
        hostId: hostUid,
        hostUserId: hostUid,
        hostNick: acceptHomeBtn.dataset.frInvNick || friend.nick,
        propertyId,
        homeKey: `${hostUid}:${propertyId}`,
        propertyName: acceptHomeBtn.dataset.frInvName || '',
        themeId: acceptHomeBtn.dataset.frInvTheme || 'native_oak',
        aquariumTier: acceptHomeBtn.dataset.frInvAq || 'tank_8',
      };
      const result = onVisitFriendHome?.(payload);
      if (result && result.ok === false) return;
      startTeleportCooldown(TELEPORT_COOLDOWN_MS);
      close();
      return;
    }

    const acceptYachtBtn = e.target.closest('[data-fr-accept-yacht-invite]');
    if (acceptYachtBtn) {
      const friend = selectedPeerId ? friendsClient?.getFriendById?.(selectedPeerId) : null;
      if (!friend || getTeleportCooldownRemainSec() > 0) return;
      const hostUid = acceptYachtBtn.dataset.frInvHost || friend.userId;
      const liveInv = livePartyInvitesByPeer.get(hostUid) || livePartyInvitesByPeer.get(friend.userId) || null;
      const livePose = getRemoteWatercraftPose?.(hostUid) || null;
      const payload = {
        hostId: livePose?.hostId || liveInv?.hostId || friend.peerId || hostUid,
        hostUserId: hostUid,
        hostNick: acceptYachtBtn.dataset.frInvNick || friend.nick,
        boatId: livePose?.craftId || acceptYachtBtn.dataset.frAcceptYachtInvite || friend.watercraftId || 'party_yacht',
        boatName: acceptYachtBtn.dataset.frInvName || '',
        friend,
      };
      const result = onBoardFriendYacht?.(payload);
      if (result && result.ok === false) return;
      startTeleportCooldown(TELEPORT_COOLDOWN_MS);
      close();
      return;
    }

    if (e.target.closest('[data-fr-remove]')) {
      if (!selectedPeerId) return;
      sfx()?.playUiClick?.();
      clearRemoveConfirm();
      removeConfirmPeerId = selectedPeerId;
      renderPeerHeader();
      removeConfirmTimer = setTimeout(() => {
        removeConfirmTimer = null;
        if (removeConfirmPeerId) {
          removeConfirmPeerId = '';
          if (opened) renderPeerHeader();
        }
      }, 4200);
      return;
    }

    if (e.target.closest('[data-fr-remove-cancel]')) {
      sfx()?.playUiClick?.();
      clearRemoveConfirm();
      renderPeerHeader();
      return;
    }

    if (e.target.closest('[data-fr-remove-confirm]')) {
      const uid = selectedPeerId;
      if (!uid || busyActionKey) return;
      sfx()?.playUiClick?.();
      clearRemoveConfirm();
      busyActionKey = `remove:${uid}`;
      const res = await friendsClient?.removeFriend?.(uid);
      busyActionKey = '';
      if (disposed) return;
      if (res?.ok) {
        selectedPeerId = '';
        setDmError('');
        onToast?.('已删除该好友', 2200);
        onFriendsChanged?.('removed');
      } else {
        onToast?.(res?.error || '删除好友失败', 2400);
      }
      if (opened) renderAll();
    }
  });

  searchInputEl.addEventListener('input', () => {
    triggerSearchDebounced();
  });

  searchInputEl.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    e.stopPropagation();
  });

  dmInputEl.addEventListener('input', () => {
    syncDmCharCount();
    if (dmErrorText) setDmError('');
  });

  dmInputEl.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    e.stopPropagation();
  });

  dmFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    void handleSendDm();
  });

  const onWindowKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      sfx()?.playUiClick?.();
      close();
    }
  };
  window.addEventListener('keydown', onWindowKeyDown, { capture: true });

  const unsubClient =
    typeof friendsClient?.onChange === 'function'
      ? friendsClient.onChange((_snap, reason) => {
          if (!opened || disposed) return;
          if (!walkOpen && reason === 'dm_new' && selectedPeerId) {
            const snap = friendsClient.getSnapshot();
            const cur = snap.friends.find((f) => f.userId === selectedPeerId);
            if (cur && cur.unreadCount > 0) {
              // 正在查看该好友聊天窗口时自动拉取并标记已读
              void friendsClient.loadDm(selectedPeerId, 60);
            }
          }
          renderAll({ forceScrollDm: reason === 'dm_send' || reason === 'dm_new' });
        })
      : null;

  const unsubAuth =
    typeof authClient?.onAuthChange === 'function'
      ? authClient.onAuthChange(() => {
          if (opened && !disposed) {
            renderAll();
          }
        })
      : null;

  const unsubProgress =
    typeof progressStore?.onChange === 'function'
      ? progressStore.onChange(() => {
          if (opened && !disposed && !walkOpen && selectedPeerId) {
            renderPeerHeader();
          }
        })
      : null;

  function dispose() {
    if (disposed) return;
    disposed = true;
    close();
    clearRemoveConfirm();
    if (searchDebounceTimer !== null) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (inviteCopyTimer !== null) {
      clearTimeout(inviteCopyTimer);
      inviteCopyTimer = null;
    }
    if (teleportTimer !== null) {
      clearInterval(teleportTimer);
      teleportTimer = null;
    }
    unsubClient?.();
    unsubAuth?.();
    unsubProgress?.();
    stopWalk?.();
    window.removeEventListener('keydown', onWindowKeyDown, { capture: true });
    root.remove();
  }

  return {
    open,
    close,
    toggle,
    refresh,
    receivePartyInvite,
    get isOpen() {
      return opened;
    },
    getActivePeerId: () => (opened && !walkOpen ? selectedPeerId : ''),
    dispose,
  };
}
