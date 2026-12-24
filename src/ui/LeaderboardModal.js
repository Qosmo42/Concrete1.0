/**
 * 网上柳州（LIUZHOU ONLINE）· 全城真实排行榜弹窗 & 结算内联榜单组件（LeaderboardModal）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop 轻潮漫画体系）：
 * - 高明度云白 #f4f6f9 + 纯白 #ffffff 卡片 + 2px/2.5px 炭黑 #14181f 硬轮廓 + 荧光青柠 #ccf73a（必配炭黑字）
 * - 零系统 Emoji：全部图标为统一 20x20 线性内联 SVG
 * - 全部数值开启 font-variant-numeric: tabular-nums
 * - 100% 真实注册玩家数据，零虚拟 NPC
 * - 导出：
 *   1) createLeaderboardModal({ leaderboardClient, authClient, progressStore, sound, onOpenChange, onOpenAuth, onNavigateToBoard })
 *   2) mountInlineLeaderboard({ container, leaderboardClient, board, subKey, title, limit, initialPeriod, initialData, onOpenFull })
 */

import {
  LEADERBOARD_BOARDS,
  SPEED_TRAP_SUBKEYS,
  getSpeedTrapMeta,
  normalizeBoardId,
} from '../game/LeaderboardClient.js';
import { getNetWorthTier } from '../game/EconomyCatalog.js';

const STYLE_ID = 'lz-leaderboard-modal-style';

// ---------------------------------------------------------------------------
// 1. 统一 20x20 线性内联 SVG 图标集（0 系统 Emoji）
// ---------------------------------------------------------------------------
const ICON = Object.freeze({
  trophy: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h8v4.8a4 4 0 0 1-8 0V3.5Z"/><path d="M6 5.2H3.4a1.9 1.9 0 0 0 1.9 3.2H6M14 5.2h2.6a1.9 1.9 0 0 1-1.9 3.2H14"/><path d="M10 12.3v3.5M6.8 16.5h6.4"/></svg>`,
  crown: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14.5L4.4 6.5l3.7 3.2L10 4.8l1.9 4.9 3.7-3.2 1.4 8H3Z"/><path d="M4.2 16.8h11.6"/></svg>`,
  waves: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.2c1.7-1.5 3.3-1.5 5 0s3.3 1.5 5 0 3.3-1.5 5 0"/><path d="M2.5 11.4c1.7-1.5 3.3-1.5 5 0s3.3 1.5 5 0 3.3-1.5 5 0"/><path d="M2.5 15.4c1.7-1.4 3.3-1.4 5 0s3.3 1.4 5 0 3.3-1.4 5 0"/></svg>`,
  gauge: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14.2a7 7 0 1 1 13 0"/><path d="M10 12.8l3.5-4.4"/><circle cx="10" cy="13.2" r="1.4" fill="currentColor"/><path d="M5.5 15.8h9"/></svg>`,
  fish: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10c2.1-3.3 5.2-4.6 8.5-4.3 2 .2 3.6 1.6 4.5 4.3-.9 2.7-2.5 4.1-4.5 4.3-3.3.3-6.4-1-8.5-4.3Z"/><path d="M4.2 10L2 7.2v5.6L4.2 10Z"/><circle cx="13.5" cy="9.2" r="0.9" fill="currentColor"/></svg>`,
  basketball: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M2.8 10h14.4M10 2.8v14.4"/><path d="M5 4.9c2.5 2 2.5 8.2 0 10.2M15 4.9c-2.5 2-2.5 8.2 0 10.2"/></svg>`,
  music: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 14.6V5.2l8.5-1.7v9.4"/><circle cx="5.8" cy="14.8" r="2.2"/><circle cx="14.3" cy="13.1" r="2.2"/></svg>`,
  wealth: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 4.2h9.2l2.6 4.2L10 16.5 2.8 8.4l2.6-4.2Z"/><path d="M2.8 8.4h14.4M7.2 4.2L10 16.5l2.8-12.3"/></svg>`,
  refresh: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16.2 9.8a6.2 6.2 0 1 1-1.6-4.2"/><path d="M16.5 3.6v3.8h-3.8"/></svg>`,
  users: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.4" cy="7.2" r="2.5"/><circle cx="13.6" cy="7.8" r="2"/><path d="M2.8 16c.5-2.6 2.3-4 4.6-4s4.1 1.4 4.6 4"/><path d="M11.8 12.4c.6-.2 1.2-.3 1.8-.3 1.9 0 3.3 1.2 3.7 3.5"/></svg>`,
  globe: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M2.8 10h14.4M10 2.8c2.2 2 3.2 4.4 3.2 7.2s-1 5.2-3.2 7.2c-2.2-2-3.2-4.4-3.2-7.2s1-5.2 3.2-7.2Z"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  arrow: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10h11.6M11.2 5.4L15.8 10l-4.6 4.6"/></svg>`,
  clock: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><path d="M10 6v4.2l2.8 1.6"/></svg>`,
  info: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><path d="M10 9v4.2"/><circle cx="10" cy="6.4" r="0.8" fill="currentColor"/></svg>`,
  starFilled: `<svg viewBox="0 0 20 20" fill="#f59e0b" stroke="#14181f" stroke-width="1.7" stroke-linejoin="round"><path d="M10 2.4l2.3 4.7 5.2.75-3.75 3.65.88 5.2L10 14.2l-4.63 2.5.88-5.2L2.5 7.85l5.2-.75L10 2.4Z"/></svg>`,
  starEmpty: `<svg viewBox="0 0 20 20" fill="#eef2f7" stroke="#94a3b8" stroke-width="1.6" stroke-linejoin="round"><path d="M10 2.4l2.3 4.7 5.2.75-3.75 3.65.88 5.2L10 14.2l-4.63 2.5.88-5.2L2.5 7.85l5.2-.75L10 2.4Z"/></svg>`,
  shield: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.8l5.8 2.4v4.4c0 3.7-2.4 6.5-5.8 7.8-3.4-1.3-5.8-4.1-5.8-7.8V5.2L10 2.8Z"/><path d="M7.4 10.1l1.8 1.8 3.6-3.8"/></svg>`,
  spark: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.4l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9L10 2.4Z"/></svg>`,
});

const FISHING_RARITY_META = Object.freeze({
  common: Object.freeze({ label: '常见河鲜', cls: 'is-sky' }),
  rare: Object.freeze({ label: '珍稀江产', cls: 'is-jade' }),
  curio: Object.freeze({ label: '柳江盲盒', cls: 'is-coral' }),
  boss: Object.freeze({ label: '传说鱼王', cls: 'is-gold' }),
});

// ---------------------------------------------------------------------------
// 2. 格式化与工具函数
// ---------------------------------------------------------------------------
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function exitPointerLockSafe() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  } catch {
    /* ignore */
  }
}

function formatRushTime(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n < 0) return '--:--.--';
  const totalCs = Math.round(n * 100);
  const mins = Math.floor(totalCs / 6000);
  const remCs = totalCs % 6000;
  const secs = Math.floor(remCs / 100);
  const cs = remCs % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatInt(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return Math.round(v).toLocaleString('zh-CN');
}

function formatCompactYuan(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '0';
  if (v >= 100000) return `${(v / 10000).toFixed(1)}万`;
  return Math.round(v).toLocaleString('zh-CN');
}

function formatShortResidentNo(residentNo) {
  const s = typeof residentNo === 'string' ? residentNo.trim() : '';
  if (!s) return '';
  if (s.length > 4) return `No.${s.slice(-4)}`;
  return `No.${s}`;
}

function getEntryNick(entry) {
  if (!entry || typeof entry !== 'object') return '柳州市民';
  const raw = entry.nick || entry.nickname || entry.name || entry.username || '';
  return String(raw).trim() || '柳州市民';
}

function getEntryMeta(entry) {
  if (!entry || typeof entry !== 'object') return {};
  if (entry.meta && typeof entry.meta === 'object') return entry.meta;
  if (typeof entry.metaJson === 'string') {
    try {
      const parsed = JSON.parse(entry.metaJson);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* ignore */
    }
  }
  return {};
}

function renderStarsInline(stars) {
  const count = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
  let html = '';
  for (let i = 0; i < 3; i++) {
    html += `<span class="lb-star-ico">${i < count ? ICON.starFilled : ICON.starEmpty}</span>`;
  }
  return `<span class="lb-stars-pill" title="${count} 星达标">${html}</span>`;
}

function formatScoreParts(boardId, entry, period = 'all') {
  const score = Number(entry?.score);
  if (boardId === 'river_rush') {
    return { value: formatRushTime(score), unit: '', caption: '完赛用时' };
  }
  if (boardId === 'speed_trap') {
    return {
      value: Number.isFinite(score) ? score.toFixed(1) : '--',
      unit: 'km/h',
      caption: '抓拍极速',
    };
  }
  if (boardId === 'fishing_weight') {
    return {
      value: Number.isFinite(score) ? score.toFixed(2) : '--',
      unit: 'kg',
      caption: '最大单尾',
    };
  }
  if (boardId === 'fishing_count') {
    return {
      value: formatInt(score),
      unit: '尾',
      caption: '累计钓获',
    };
  }
  if (boardId === 'basketball') {
    return {
      value: formatInt(score),
      unit: '分',
      caption: '单局最高',
    };
  }
  if (boardId === 'busking') {
    return {
      value: formatInt(score),
      unit: '分',
      caption: '演出得分',
    };
  }
  if (boardId === 'net_worth') {
    if (period === 'weekly') {
      return {
        value: `+¥${formatInt(score)}`,
        unit: '',
        caption: '本周净增',
      };
    }
    return {
      value: `¥${formatInt(score)}`,
      unit: '',
      caption: '总身价',
    };
  }
  if (boardId === 'social_generosity') {
    return {
      value: `¥${formatInt(score)}`,
      unit: '',
      caption: period === 'weekly' ? '本周豪气' : '累计豪气',
    };
  }
  return { value: Number.isFinite(score) ? String(score) : '--', unit: '', caption: '' };
}

function formatMetaBadgesHtml(boardId, entry, { period = 'all', subKey = '', compact = false } = {}) {
  const meta = getEntryMeta(entry);
  const parts = [];

  if (boardId === 'river_rush') {
    const mode = typeof meta.mode === 'string' ? meta.mode : '';
    const falls = Number.isFinite(Number(meta.falls)) ? Math.max(0, Math.floor(Number(meta.falls))) : null;
    const clears = Number.isFinite(Number(meta.clears)) ? Math.max(0, Math.floor(Number(meta.clears))) : 0;
    const isOneLifeClean = mode === 'tv' && falls === 0;
    if (isOneLifeClean) {
      parts.push(`<span class="lb-chip is-lime">${ICON.shield}<span>一命 0 落水</span></span>`);
    } else if (mode === 'tv' && falls !== null) {
      parts.push(`<span class="lb-chip is-soft">电视挑战 · ${falls} 落水</span>`);
    } else if (mode === 'party') {
      parts.push(`<span class="lb-chip is-soft">派对模式</span>`);
    }
    if (clears > 0 && !compact) {
      parts.push(`<span class="lb-chip is-ink-outline">通关 ${clears} 次</span>`);
    }
    return parts.join('');
  }

  if (boardId === 'speed_trap') {
    const stars = Math.max(0, Math.min(3, Math.floor(Number(meta.stars) || 0)));
    if (stars > 0) {
      parts.push(renderStarsInline(stars));
    }
    if (!subKey) {
      const trapId = typeof meta.trapId === 'string' ? meta.trapId : typeof entry?.subKey === 'string' ? entry.subKey : '';
      const trapMeta = trapId ? getSpeedTrapMeta(trapId) : null;
      const trapLabel = trapMeta?.label || (typeof meta.trapName === 'string' ? meta.trapName : '');
      if (trapLabel) {
        parts.push(`<span class="lb-chip is-soft">${escapeHtml(trapLabel)}</span>`);
      }
    }
    return parts.join('');
  }

  if (boardId === 'fishing_weight') {
    const fishName = typeof meta.fishName === 'string' && meta.fishName.trim() ? meta.fishName.trim() : '柳江鱼获';
    const rarityKey = typeof meta.rarity === 'string' ? meta.rarity.trim().toLowerCase() : 'common';
    const rarity = FISHING_RARITY_META[rarityKey] || FISHING_RARITY_META.common;
    parts.push(`<span class="lb-chip is-ink-outline">${escapeHtml(fishName)}</span>`);
    parts.push(`<span class="lb-chip ${rarity.cls}">${escapeHtml(rarity.label)}</span>`);
    if (!compact && typeof meta.spotName === 'string' && meta.spotName.trim()) {
      parts.push(`<span class="lb-meta-note">${escapeHtml(meta.spotName.trim())}</span>`);
    }
    return parts.join('');
  }

  if (boardId === 'fishing_count') {
    const speciesCount = Number.isFinite(Number(meta.speciesCount))
      ? Math.max(0, Math.min(30, Math.floor(Number(meta.speciesCount))))
      : 0;
    parts.push(`<span class="lb-chip is-jade">图鉴 ${speciesCount}/30</span>`);
    if (!compact && Number.isFinite(Number(meta.bestWeightKg)) && Number(meta.bestWeightKg) > 0) {
      parts.push(`<span class="lb-chip is-soft">单尾最重 ${Number(meta.bestWeightKg).toFixed(2)} kg</span>`);
    }
    return parts.join('');
  }

  if (boardId === 'basketball') {
    const streak = Math.max(0, Math.floor(Number(meta.maxStreak ?? entry?.tieBreaker ?? 0) || 0));
    parts.push(`<span class="lb-chip is-gold">最高 ${streak} 连击</span>`);
    return parts.join('');
  }

  if (boardId === 'busking') {
    const grade = typeof meta.grade === 'string' && meta.grade.trim() ? meta.grade.trim().toUpperCase() : '';
    const combo = Math.max(0, Math.floor(Number(meta.maxCombo ?? entry?.tieBreaker ?? 0) || 0));
    const crowd = Math.max(0, Math.floor(Number(meta.crowdCount) || 0));
    if (grade) {
      const gradeCls = grade.startsWith('S') ? 'is-gold' : grade === 'A' ? 'is-jade' : 'is-soft';
      parts.push(`<span class="lb-chip ${gradeCls}">${escapeHtml(grade)} 级</span>`);
    }
    parts.push(`<span class="lb-chip is-ink-outline">最高 ${combo} 连击</span>`);
    if (!compact && crowd > 0) {
      parts.push(`<span class="lb-meta-note">围观 ${crowd} 人</span>`);
    }
    return parts.join('');
  }

  if (boardId === 'net_worth') {
    const level = Math.max(1, Math.floor(Number(meta.level) || 1));
    const coins = Number(meta.coins) || 0;
    const garageValue = (Number(meta.garageValue) || 0) + (Number(meta.vehicleModsAndPlatesValue) || 0);
    const estateValue = Number(meta.realEstateAndDecorValue ?? meta.decorValue) || 0;
    const otherAssets = (Number(meta.wardrobeAndPetValue) || 0) + (Number(meta.watercraftAndGearValue) || 0) + (Number(meta.shopEquityValue) || 0);
    const totalNetWorth = Number.isFinite(Number(meta.totalNetWorth))
      ? Number(meta.totalNetWorth)
      : coins + garageValue + estateValue + otherAssets;
    const tierInfo = getNetWorthTier(totalNetWorth);
    const tierBadge = meta.tierBadge || tierInfo.tierBadge;
    const tierTitle = meta.tierTitle || tierInfo.tierTitle;
    const badgeCls = tierBadge === 'MAX' || tierBadge === 'T7' ? 'is-gold' : tierBadge === 'T5' || tierBadge === 'T6' ? 'is-lime' : 'is-ink-outline';
    parts.push(`<span class="lb-chip ${badgeCls}">${escapeHtml(tierBadge)} · ${escapeHtml(tierTitle)}</span>`);
    if (period === 'weekly') {
      parts.push(`<span class="lb-chip is-soft">当前总身价 ¥${formatCompactYuan(totalNetWorth)}</span>`);
      parts.push(`<span class="lb-chip is-jade">Lv.${level}</span>`);
    } else {
      const extraText = otherAssets > 0 ? ` / 奢藏旺铺 ¥${formatCompactYuan(otherAssets)}` : '';
      parts.push(
        `<span class="lb-meta-breakdown">车库 ¥${formatCompactYuan(garageValue)} / 房产 ¥${formatCompactYuan(estateValue)}${extraText}</span>`
      );
      parts.push(`<span class="lb-chip is-jade">Lv.${level}</span>`);
    }
    return parts.join('');
  }

  if (boardId === 'social_generosity') {
    const fw = Number(meta.fireworks) || 0;
    const scr = Number(meta.screens) || 0;
    const rp = Number(meta.redPackets) || 0;
    const ow = Number(meta.otherworld) || 0;
    const cnt = Math.max(0, Math.floor(Number(meta.count ?? entry?.tieBreaker ?? 0) || 0));
    if (fw > 0) parts.push(`<span class="lb-chip is-gold">烟花 ¥${formatCompactYuan(fw)}</span>`);
    if (scr > 0) parts.push(`<span class="lb-chip is-lime">霸屏 ¥${formatCompactYuan(scr)}</span>`);
    if (rp > 0) parts.push(`<span class="lb-chip is-coral">红包 ¥${formatCompactYuan(rp)}</span>`);
    if (ow > 0) parts.push(`<span class="lb-chip is-sky">星海 ¥${formatCompactYuan(ow)}</span>`);
    if (cnt > 0 && parts.length === 0) {
      parts.push(`<span class="lb-chip is-lime">全城排面 ${cnt} 次</span>`);
    }
    return parts.join('');
  }

  return '';
}

function getBoardDisplayLabel(boardId) {
  if (boardId === 'fishing_weight') return '柳江钓王榜 · 最大单尾';
  if (boardId === 'fishing_count') return '柳江钓王榜 · 总钓获尾数';
  const found = LEADERBOARD_BOARDS.find((b) => b.id === boardId || b.boardId === boardId);
  return found ? found.label : '全城排行榜';
}

function resolveTabAndInternalBoard(rawBoard) {
  const b = typeof rawBoard === 'string' ? rawBoard.trim() : '';
  if (b === 'fishing_weight' || b === 'fishing') {
    return { tab: 'fishing', fishingSub: 'fishing_weight' };
  }
  if (b === 'fishing_count') {
    return { tab: 'fishing', fishingSub: 'fishing_count' };
  }
  if (LEADERBOARD_BOARDS.some((item) => item.id === b)) {
    return { tab: b, fishingSub: null };
  }
  return { tab: null, fishingSub: null };
}

function formatWeekResetHint(data) {
  const weekKey = typeof data?.weekKey === 'string' && data.weekKey.trim() ? data.weekKey.trim() : '';
  if (weekKey) {
    return `${weekKey} · 每周一 00:00 重置`;
  }
  return '每周一 00:00 (北京时间) 重置';
}

// ---------------------------------------------------------------------------
// 3. 统一样式注入（严格复用 src/ui/ui-tokens.css Token）
// ---------------------------------------------------------------------------
const CSS = `
#lz-leaderboard-modal {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: grid;
  place-items: center;
  padding: clamp(10px, 2vh, 22px) clamp(12px, 2vw, 24px);
  font-family: var(--font-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
  user-select: none;
  animation: lzLbFade 0.18s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}
#lz-leaderboard-modal[hidden] {
  display: none !important;
}
@keyframes lzLbFade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes lzLbPop {
  from { opacity: 0; transform: scale(0.985) translateY(6px); }
  to { opacity: 1; transform: none; }
}
@keyframes lzLbSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes lzLbPulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

.lb-backdrop {
  position: absolute;
  inset: 0;
  background: var(--lz-backdrop, rgba(16, 22, 32, 0.44));
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.lb-shell {
  position: relative;
  z-index: 1;
  width: min(1040px, 96vw);
  height: min(668px, 92vh);
  display: grid;
  grid-template-rows: auto auto auto minmax(0, 1fr) auto;
  overflow: hidden;
  background:
    radial-gradient(ellipse 62% 38% at 58% 0%, rgba(204, 247, 58, 0.2), transparent 62%),
    var(--lz-bg, #f4f6f9);
  color: var(--lz-ink, #14181f);
  border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-xl, 20px);
  box-shadow: var(--lz-shadow-lg, 8px 8px 0 rgba(20, 24, 31, 0.2), 0 24px 56px rgba(15, 22, 34, 0.2));
  animation: lzLbPop 0.18s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}

/* 顶部标题栏与分段切换 */
.lb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 13px 18px 11px;
  background: var(--lz-white, #ffffff);
  border-bottom: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
}
.lb-head-left {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.lb-head-ico {
  width: 40px;
  height: 40px;
  border-radius: var(--lz-r-md, 12px);
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.lb-head-ico svg {
  width: 21px;
  height: 21px;
}
.lb-head-text {
  min-width: 0;
}
.lb-eyebrow-row {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.lb-eyebrow {
  display: inline-block;
  padding: 2.5px 8px;
  border-radius: 5px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 800 10px/1.1 var(--font-display, sans-serif);
  letter-spacing: 0.16em;
}
.lb-count-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2.5px 8px;
  border-radius: var(--lz-r-pill, 999px);
  background: var(--lz-jade-bg, #e6faf4);
  border: 1.5px solid var(--lz-jade, #00b894);
  color: var(--lz-jade-ink, #0c6b58);
  font: 800 10.5px/1.1 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}
.lb-title {
  margin-top: 3px;
  font: italic 900 22px/1.05 var(--font-display, sans-serif);
  letter-spacing: 0.02em;
  color: var(--lz-ink, #14181f);
}

.lb-head-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.lb-seg {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  gap: 3px;
  background: var(--lz-surface-soft, #eef2f7);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-sm, 9px);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
}
.lb-seg-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 6px 11px;
  border-radius: 6px;
  font: 800 12px/1 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
  transition: background 0.14s ease, color 0.14s ease, transform 0.12s var(--lz-ease, ease);
}
.lb-seg-btn svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
.lb-seg-btn:hover:not(.is-active) {
  color: var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
}
.lb-seg-btn.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  box-shadow: inset 0 0 0 1.5px var(--lz-ink, #14181f);
}
.lb-seg-btn.is-active-ink {
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
}

.lb-icon-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  width: 34px;
  height: 34px;
  border-radius: var(--lz-r-sm, 9px);
  display: grid;
  place-items: center;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
  transition: background 0.14s ease, transform 0.14s var(--lz-ease, ease);
}
.lb-icon-btn svg {
  width: 16px;
  height: 16px;
}
.lb-icon-btn:hover {
  background: var(--lz-lime, #ccf73a);
  transform: translateY(-1px);
}
.lb-icon-btn.is-spinning svg {
  animation: lzLbSpin 0.65s linear infinite;
}

.lb-close-btn {
  width: 34px;
  height: 34px;
}
.lb-close-btn svg {
  width: 16px;
  height: 16px;
}

/* 6 大核心榜单标签栏 */
.lb-tabs {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 7px;
  padding: 10px 18px 8px;
}
.lb-tab {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8.5px 8px;
  border-radius: var(--lz-r-sm, 9px);
  background: var(--lz-white, #ffffff);
  color: var(--lz-sub, #5b6675);
  border: var(--lz-stroke, 2px) solid rgba(20, 24, 31, 0.22);
  font: 800 12.5px/1.1 var(--font-ui, sans-serif);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: transform 0.13s var(--lz-ease, ease), background 0.13s ease, color 0.13s ease, border-color 0.13s ease, box-shadow 0.13s ease;
}
.lb-tab svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}
.lb-tab:hover:not(.is-active) {
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  transform: translateY(-1px);
}
.lb-tab.is-active {
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  border-color: var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-lime, 3px 3px 0 #ccf73a);
}

/* 子筛选条与提示条 */
.lb-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 0 18px 9px;
}
.lb-subbar-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.lb-subbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.lb-subpill {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: var(--lz-r-pill, 999px);
  background: var(--lz-white, #ffffff);
  color: var(--lz-sub, #5b6675);
  border: 1.5px solid var(--lz-border-soft, #cbd5e1);
  font: 800 11.5px/1.1 var(--font-ui, sans-serif);
  transition: background 0.13s ease, color 0.13s ease, border-color 0.13s ease, box-shadow 0.13s ease;
}
.lb-subpill:hover:not(.is-active) {
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
}
.lb-subpill.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}

.lb-rule-note {
  font: 700 12px/1.3 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
}
.lb-notice-banner {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4.5px 10px;
  border-radius: var(--lz-r-xs, 6px);
  background: var(--lz-gold-bg, #fff8e6);
  border: 1.5px solid var(--lz-gold, #f59e0b);
  color: var(--lz-ink, #14181f);
  font: 800 11.5px/1.2 var(--font-ui, sans-serif);
}
.lb-notice-banner svg {
  width: 14px;
  height: 14px;
  color: #b45309;
  flex-shrink: 0;
}
.lb-week-hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: var(--lz-r-xs, 6px);
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.5px solid var(--lz-border-soft, #cbd5e1);
  color: var(--lz-sub, #5b6675);
  font: 800 11px/1.1 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
}
.lb-week-hint svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}

/* 主榜单滚动区 */
.lb-list-wrap {
  min-height: 0;
  overflow-y: auto;
  padding: 2px 18px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lb-list-wrap::-webkit-scrollbar {
  width: 7px;
}
.lb-list-wrap::-webkit-scrollbar-thumb {
  background: rgba(20, 24, 31, 0.22);
  border-radius: 4px;
}

.lb-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1.15fr) minmax(0, 1.25fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--lz-white, #ffffff);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 12px);
  box-shadow: 3px 3px 0 rgba(20, 24, 31, 0.12);
  transition: transform 0.13s var(--lz-ease, ease), box-shadow 0.13s ease;
}
.lb-row:hover {
  transform: translateY(-1px);
  box-shadow: 4px 4px 0 rgba(20, 24, 31, 0.18);
}
.lb-row.is-rank-1 {
  background: linear-gradient(90deg, #fff8e2 0%, #ffffff 48%);
  box-shadow: 4px 4px 0 rgba(245, 158, 11, 0.34);
}
.lb-row.is-rank-2 {
  background: linear-gradient(90deg, #f1f5f9 0%, #ffffff 45%);
}
.lb-row.is-rank-3 {
  background: linear-gradient(90deg, #fff1e6 0%, #ffffff 45%);
}
.lb-row.is-me {
  background: linear-gradient(90deg, var(--lz-lime-soft, #f7fee0) 0%, #ffffff 62%);
  box-shadow: 4px 4px 0 var(--lz-lime, #ccf73a);
}

.lb-rank-badge {
  width: 40px;
  height: 36px;
  border-radius: var(--lz-r-sm, 9px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font: 900 17px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  border: 1.8px solid rgba(20, 24, 31, 0.22);
}
.lb-rank-badge svg {
  width: 14px;
  height: 14px;
}
.lb-rank-badge.is-r1 {
  background: var(--lz-gold, #f59e0b);
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.lb-rank-badge.is-r2 {
  background: #dce3ec;
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.22);
}
.lb-rank-badge.is-r3 {
  background: #f5c396;
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.22);
}

.lb-player {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lb-player-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.lb-online-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--lz-jade, #00b894);
  border: 1.5px solid var(--lz-ink, #14181f);
  flex-shrink: 0;
}
.lb-nick {
  font: 900 14.5px/1.2 var(--font-ui, sans-serif);
  color: var(--lz-ink, #14181f);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lb-player-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.lb-title-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.2px solid var(--lz-border-soft, #cbd5e1);
  color: var(--lz-sub, #5b6675);
  font: 800 10.5px/1.1 var(--font-ui, sans-serif);
  max-width: 150px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lb-res-no {
  font: 800 11px/1.1 var(--font-mono, monospace);
  font-variant-numeric: tabular-nums;
  color: var(--lz-muted, #677384);
}
.lb-me-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 10px/1 var(--font-ui, sans-serif);
  flex-shrink: 0;
}
.lb-friend-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--lz-jade-bg, #e6faf4);
  color: var(--lz-jade-ink, #0c6b58);
  border: 1.4px solid var(--lz-jade, #00b894);
  font: 900 10px/1 var(--font-ui, sans-serif);
  flex-shrink: 0;
}

.lb-meta-col {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.lb-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: var(--lz-r-xs, 6px);
  font: 800 11px/1.15 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.lb-chip svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}
.lb-chip.is-lime {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lb-chip.is-gold {
  background: var(--lz-gold-bg, #fff8e6);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-gold, #f59e0b);
}
.lb-chip.is-jade {
  background: var(--lz-jade-bg, #e6faf4);
  color: var(--lz-jade-ink, #0c6b58);
  border: 1.5px solid var(--lz-jade, #00b894);
}
.lb-chip.is-coral {
  background: var(--lz-coral, #ff4d5a);
  color: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lb-chip.is-sky {
  background: var(--lz-sky, #dff0f8);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid #7dd3fc;
}
.lb-chip.is-soft {
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-border-soft, #cbd5e1);
}
.lb-chip.is-ink-outline {
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lb-meta-note,
.lb-meta-breakdown {
  font: 700 11.5px/1.3 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-sub, #5b6675);
}
.lb-stars-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2.5px 6px;
  border-radius: var(--lz-r-xs, 6px);
  background: var(--lz-gold-bg, #fff8e6);
  border: 1.5px solid var(--lz-gold, #f59e0b);
}
.lb-star-ico {
  display: inline-flex;
  width: 13px;
  height: 13px;
}
.lb-star-ico svg {
  width: 13px;
  height: 13px;
}

.lb-score-col {
  text-align: right;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  min-width: 96px;
}
.lb-score-main {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  font: 900 22px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
  letter-spacing: 0.01em;
}
.lb-score-unit {
  font: 800 11.5px/1 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
}
.lb-score-cap {
  margin-top: 2px;
  font: 700 10.5px/1.1 var(--font-ui, sans-serif);
  color: var(--lz-muted, #677384);
}

/* 空态与加载骨架 */
.lb-empty-card {
  margin: auto 0;
  padding: 34px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  background: var(--lz-white, #ffffff);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-lg, 16px);
  box-shadow: var(--lz-shadow-md, 5px 5px 0 rgba(20, 24, 31, 0.18));
}
.lb-empty-ico {
  width: 50px;
  height: 50px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.lb-empty-ico svg {
  width: 24px;
  height: 24px;
}
.lb-empty-title {
  font: 900 16px/1.25 var(--font-ui, sans-serif);
  color: var(--lz-ink, #14181f);
}
.lb-empty-sub {
  max-width: 420px;
  font: 600 12.5px/1.5 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
}
.lb-empty-actions {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.lb-skel-row {
  height: 56px;
  border-radius: var(--lz-r-md, 12px);
  background: var(--lz-white, #ffffff);
  border: 2px solid rgba(20, 24, 31, 0.12);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 14px;
  animation: lzLbPulse 1.1s ease-in-out infinite;
}
.lb-skel-box {
  height: 16px;
  border-radius: 6px;
  background: var(--lz-surface-soft, #eef2f7);
}

/* 底部固定「我的当前排名」栏 */
.lb-mybar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 11px 18px;
  background: var(--lz-white, #ffffff);
  border-top: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
}
.lb-mybar.is-ranked {
  background: linear-gradient(90deg, var(--lz-lime-soft, #f7fee0) 0%, #ffffff 55%);
}
.lb-mybar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
}
.lb-mybar-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: var(--lz-r-xs, 6px);
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 900 11px/1.1 var(--font-ui, sans-serif);
  letter-spacing: 0.04em;
  flex-shrink: 0;
}
.lb-mybar-rank {
  font: 900 22px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
}
.lb-mybar-text {
  font: 700 12.5px/1.35 var(--font-ui, sans-serif);
  color: var(--lz-ink, #14181f);
}
.lb-mybar-sub {
  font: 700 12px/1.3 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
}
.lb-mybar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.lb-mybar-score {
  font: 900 20px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
}
.lb-mybar-score small {
  font: 800 11px/1 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
  margin-left: 3px;
}

.lb-action-btn {
  padding: 8px 13px;
  font-size: 12px;
}
.lb-action-btn svg {
  width: 14px;
  height: 14px;
}

/* =========================================================================
 * 结算内联迷你排行榜卡片（mountInlineLeaderboard）
 * ========================================================================= */
.lz-ilb-card {
  width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 12px);
  box-shadow: var(--lz-shadow-sm, 3px 3px 0 rgba(20, 24, 31, 0.16));
  font-family: var(--font-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
}
.lz-ilb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.lz-ilb-title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.lz-ilb-ico {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.lz-ilb-ico svg {
  width: 14px;
  height: 14px;
}
.lz-ilb-title {
  font: 900 13px/1.15 var(--font-ui, sans-serif);
  color: var(--lz-ink, #14181f);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-ilb-pb-badge {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 10px/1 var(--font-ui, sans-serif);
  flex-shrink: 0;
}
.lz-ilb-seg {
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: 7px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.5px solid var(--lz-ink, #14181f);
  flex-shrink: 0;
}
.lz-ilb-seg-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 5px;
  font: 800 11px/1 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
  transition: background 0.12s ease, color 0.12s ease;
}
.lz-ilb-seg-btn.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  box-shadow: inset 0 0 0 1.2px var(--lz-ink, #14181f);
}

.lz-ilb-rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.lz-ilb-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--lz-bg, #f4f6f9);
  border: 1.5px solid rgba(20, 24, 31, 0.14);
}
.lz-ilb-row.is-r1 {
  background: var(--lz-gold-bg, #fff8e6);
  border-color: var(--lz-gold, #f59e0b);
}
.lz-ilb-row.is-me {
  background: var(--lz-lime-soft, #f7fee0);
  border-color: var(--lz-ink, #14181f);
}
.lz-ilb-rank {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  font: 900 12.5px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid rgba(20, 24, 31, 0.25);
}
.lz-ilb-rank.is-r1 {
  background: var(--lz-gold, #f59e0b);
  border-color: var(--lz-ink, #14181f);
}
.lz-ilb-rank.is-r2 {
  background: #dce3ec;
  border-color: var(--lz-ink, #14181f);
}
.lz-ilb-rank.is-r3 {
  background: #f5c396;
  border-color: var(--lz-ink, #14181f);
}
.lz-ilb-name-col {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 5px;
}
.lz-ilb-nick {
  font: 800 12px/1.2 var(--font-ui, sans-serif);
  color: var(--lz-ink, #14181f);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-ilb-score {
  font: 900 14.5px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
  white-space: nowrap;
}
.lz-ilb-score small {
  font: 800 10px/1 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
  margin-left: 2px;
}

.lz-ilb-empty {
  padding: 12px 10px;
  text-align: center;
  border-radius: 8px;
  background: var(--lz-bg, #f4f6f9);
  border: 1.5px dashed var(--lz-border-soft, #cbd5e1);
  font: 700 11.5px/1.4 var(--font-ui, sans-serif);
  color: var(--lz-sub, #5b6675);
}
.lz-ilb-myrank {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 7px;
  background: var(--lz-lime-soft, #f7fee0);
  border: 1.5px dashed var(--lz-ink, #14181f);
  font: 800 11.5px/1.2 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
}
.lz-ilb-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
}
.lz-ilb-foot-hint {
  font: 700 10.5px/1.2 var(--font-ui, sans-serif);
  color: var(--lz-muted, #677384);
}
.lz-ilb-full-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border-radius: 7px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  font: 900 11px/1 var(--font-ui, sans-serif);
  transition: transform 0.12s var(--lz-ease, ease), background 0.12s ease;
}
.lz-ilb-full-btn svg {
  width: 12px;
  height: 12px;
}
.lz-ilb-full-btn:hover {
  background: var(--lz-lime-hi, #dbff5c);
  transform: translateY(-1px);
}

/* 响应式适配（窄屏与低高视口） */
@media (max-width: 920px) and (min-height: 561px), (max-width: 920px) and (orientation: portrait) {
  .lb-tabs {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .lb-row {
    grid-template-columns: 44px minmax(0, 1fr) auto;
  }
  .lb-meta-col {
    grid-column: 2 / 4;
    order: 4;
  }
}
@media (max-width: 768px) and (min-height: 561px), (max-width: 768px) and (orientation: portrait) {
  #lz-leaderboard-modal {
    padding: max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px));
    box-sizing: border-box;
  }
  .lb-shell {
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    grid-template-columns: minmax(0, 1fr);
    box-sizing: border-box;
    border-radius: var(--lz-r-lg, 16px);
  }
  .lb-head {
    padding: 10px 12px;
    gap: 8px;
  }
  .lb-tabs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 8px 12px 6px;
  }
  .lb-subbar,
  .lb-list-wrap,
  .lb-mybar {
    padding-left: 12px;
    padding-right: 12px;
  }
  .lb-title {
    font-size: 19px;
  }
}
@media (max-width: 768px) and (max-height: 560px) and (orientation: portrait) {
  .lb-head {
    padding: 7px 10px;
  }
  .lb-eyebrow-row {
    display: none;
  }
  .lb-tabs {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 6px;
    padding: 6px 10px 5px;
  }
  .lb-tabs::-webkit-scrollbar {
    display: none;
  }
  .lb-tab {
    flex: 0 0 auto;
    padding: 5px 10px;
    font-size: 11.5px;
  }
  .lb-mybar {
    padding: 6px 10px;
  }
}
@media (max-height: 560px) and (orientation: landscape) {
  #lz-leaderboard-modal {
    padding: max(6px, env(safe-area-inset-top, 0px)) max(10px, env(safe-area-inset-right, 0px)) max(6px, env(safe-area-inset-bottom, 0px)) max(10px, env(safe-area-inset-left, 0px));
    box-sizing: border-box;
  }
  .lb-shell {
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    grid-template-columns: minmax(0, 1fr);
    box-sizing: border-box;
    border-radius: 14px;
  }
  .lb-head {
    padding: 6px 12px;
    gap: 8px;
    flex-wrap: nowrap;
    min-width: 0;
  }
  .lb-head-left {
    gap: 8px;
    min-width: 0;
    overflow: hidden;
  }
  .lb-head-ico {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    border-radius: 8px;
    box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  }
  .lb-head-ico svg {
    width: 15px;
    height: 15px;
  }
  .lb-eyebrow-row {
    display: none;
  }
  .lb-title {
    margin-top: 0;
    font-size: 16px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lb-head-controls {
    gap: 6px;
    flex-wrap: nowrap;
    flex-shrink: 0;
  }
  .lb-seg {
    padding: 2px;
    gap: 2px;
  }
  .lb-seg-btn {
    padding: 4px 8px;
    font-size: 11px;
    white-space: nowrap;
  }
  .lb-seg-btn svg {
    width: 12px;
    height: 12px;
  }
  .lb-icon-btn,
  .lb-close-btn {
    width: 30px;
    height: 30px;
    flex-shrink: 0;
  }
  .lb-tabs {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 6px;
    padding: 6px 12px 5px;
  }
  .lb-tabs::-webkit-scrollbar {
    display: none;
  }
  .lb-tab {
    flex: 0 0 auto;
    padding: 5px 10px;
    font-size: 11.5px;
    overflow: visible;
  }
  .lb-tab svg {
    width: 13px;
    height: 13px;
  }
  .lb-subbar {
    padding: 0 12px 5px;
    gap: 6px;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .lb-subbar:empty {
    display: none;
  }
  .lb-subbar::-webkit-scrollbar {
    display: none;
  }
  .lb-subbar-left {
    flex-wrap: nowrap;
  }
  .lb-subpill {
    flex: 0 0 auto;
    white-space: nowrap;
    padding: 3.5px 8px;
    font-size: 11px;
  }
  .lb-rule-note,
  .lb-notice-banner,
  .lb-week-hint {
    white-space: nowrap;
    font-size: 11px;
  }
  .lb-list-wrap {
    padding: 2px 12px 8px;
    gap: 6px;
  }
  .lb-row {
    grid-template-columns: 40px minmax(0, 1fr) minmax(0, 1.1fr) auto;
    gap: 8px;
    padding: 7px 10px;
  }
  .lb-rank-badge {
    width: 34px;
    height: 30px;
    font-size: 14px;
  }
  .lb-score-main {
    font-size: 17px;
  }
  .lb-empty-card {
    padding: 14px 16px;
    gap: 6px;
  }
  .lb-empty-ico {
    width: 34px;
    height: 34px;
    border-radius: 10px;
  }
  .lb-empty-ico svg {
    width: 18px;
    height: 18px;
  }
  .lb-empty-title {
    font-size: 14px;
  }
  .lb-empty-sub {
    font-size: 11.5px;
    line-height: 1.4;
  }
  .lb-mybar {
    padding: 6px 12px;
    gap: 8px;
    flex-wrap: nowrap;
  }
  .lb-mybar-left {
    gap: 6px;
    flex-wrap: nowrap;
    overflow: hidden;
  }
  .lb-mybar-rank {
    font-size: 16px;
  }
  .lb-mybar-text,
  .lb-mybar-sub {
    font-size: 11.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lb-mybar-score {
    font-size: 16px;
  }
  .lb-action-btn {
    padding: 5px 10px;
    font-size: 11px;
    white-space: nowrap;
  }
}
@media (max-height: 360px) and (orientation: landscape) {
  .lb-head {
    padding: 4px 10px;
  }
  .lb-tabs {
    padding: 4px 10px 3px;
  }
  .lb-tab {
    padding: 4px 8px;
    font-size: 11px;
  }
  .lb-mybar {
    padding: 4px 10px;
  }
}
@media (max-width: 540px) and (max-height: 560px) and (orientation: landscape) {
  .lb-head {
    padding: 5px 8px;
    gap: 5px;
  }
  .lb-head-ico {
    display: none;
  }
  .lb-title {
    font-size: 14px;
  }
  .lb-seg-btn {
    padding: 3px 6px;
    font-size: 10.5px;
  }
  .lb-seg-btn svg {
    display: none;
  }
  .lb-icon-btn,
  .lb-close-btn {
    width: 28px;
    height: 28px;
  }
  .lb-mybar {
    padding: 5px 8px;
    gap: 5px;
    min-width: 0;
  }
  .lb-mybar-sub {
    display: none;
  }
}
`;

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

// ---------------------------------------------------------------------------
// 4. 全城统一排行榜 Modal（createLeaderboardModal）
// ---------------------------------------------------------------------------
export function createLeaderboardModal({
  leaderboardClient = null,
  authClient = null,
  progressStore = null,
  sound = null,
  onOpenChange = null,
  onOpenAuth = null,
  onOpenFriends = null,
  onNavigateToBoard = null,
} = {}) {
  ensureStyles();

  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);

  const root = document.createElement('div');
  root.id = 'lz-leaderboard-modal';
  root.hidden = true;
  root.innerHTML = `
    <div class="lb-backdrop" data-lb-close></div>
    <div class="lb-shell" role="dialog" aria-modal="true" aria-label="柳州全城排行榜">
      <header class="lb-head">
        <div class="lb-head-left">
          <div class="lb-head-ico" aria-hidden="true">${ICON.trophy}</div>
          <div class="lb-head-text">
            <div class="lb-eyebrow-row">
              <span class="lb-eyebrow">LIUZHOU HALL OF FAME</span>
              <span class="lb-count-pill" data-lb-total>真实注册市民榜</span>
            </div>
            <div class="lb-title">柳州全城排行榜</div>
          </div>
        </div>
        <div class="lb-head-controls">
          <div class="lb-seg" role="group" aria-label="榜单周期">
            <button type="button" class="lb-seg-btn is-active" data-lb-period="all">总榜</button>
            <button type="button" class="lb-seg-btn" data-lb-period="weekly">本周榜</button>
          </div>
          <div class="lb-seg" role="group" aria-label="榜单范围">
            <button type="button" class="lb-seg-btn is-active-ink" data-lb-scope="global">${ICON.globe}<span>全服</span></button>
            <button type="button" class="lb-seg-btn" data-lb-scope="friends">${ICON.users}<span>好友</span></button>
          </div>
          <button type="button" class="lb-icon-btn" data-lb-refresh title="刷新榜单">${ICON.refresh}</button>
          <button type="button" class="lz-close lb-close-btn" data-lb-close title="关闭排行榜 (K / Esc)">${ICON.close}</button>
        </div>
      </header>

      <nav class="lb-tabs" aria-label="玩法榜单分类" data-lb-tabs>
        ${LEADERBOARD_BOARDS.map(
          (b) =>
            `<button type="button" class="lb-tab${b.id === 'river_rush' ? ' is-active' : ''}" data-lb-tab="${escapeHtml(b.id)}">${ICON[b.icon] || ICON.trophy}<span>${escapeHtml(b.label)}</span></button>`
        ).join('')}
      </nav>

      <div class="lb-subbar" data-lb-subbar></div>

      <main class="lb-list-wrap" data-lb-list aria-live="polite"></main>

      <footer class="lb-mybar" data-lb-mybar></footer>
    </div>
  `;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const totalEl = $('[data-lb-total]');
  const subbarEl = $('[data-lb-subbar]');
  const listEl = $('[data-lb-list]');
  const mybarEl = $('[data-lb-mybar]');
  const refreshBtn = $('[data-lb-refresh]');

  let opened = false;
  let disposed = false;
  let activeBoardTab = 'river_rush'; // 'river_rush' | 'speed_trap' | 'fishing' | 'basketball' | 'busking' | 'net_worth'
  let fishingSubBoard = 'fishing_weight'; // 'fishing_weight' | 'fishing_count'
  let speedTrapSubKey = ''; // '' | bridge trapId
  let activePeriod = 'all'; // 'all' | 'weekly'
  let activeScope = 'global'; // 'global' | 'friends'
  let loading = false;
  let reqSeq = 0;
  let lastData = null;
  let lastError = '';

  function getActiveInternalBoardId() {
    if (activeBoardTab === 'fishing') return fishingSubBoard;
    return activeBoardTab;
  }

  function getActiveSubKey() {
    return activeBoardTab === 'speed_trap' ? speedTrapSubKey : '';
  }

  function isAuthed() {
    if (typeof leaderboardClient?.isAuthenticated === 'function') {
      return Boolean(leaderboardClient.isAuthenticated());
    }
    const token = typeof authClient?.getToken === 'function' ? authClient.getToken() : '';
    if (!token) return false;
    if (typeof authClient?.isAuthenticated === 'function') return Boolean(authClient.isAuthenticated());
    if (typeof authClient?.isLoggedIn === 'function') return Boolean(authClient.isLoggedIn());
    return true;
  }

  function isAuthorAccountClient() {
    try {
      const user = typeof authClient?.getUser === 'function' ? authClient.getUser() : null;
      if (user && (user.infiniteCoins === true || user.role === 'author' || user.isAuthor === true)) {
        return true;
      }
      if (!user && typeof progressStore?.isInfiniteCoins === 'function' && isAuthed()) {
        return Boolean(progressStore.isInfiniteCoins());
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  function getLocalNick() {
    try {
      const pName = progressStore?.getProfile?.()?.name;
      if (typeof pName === 'string' && pName.trim()) return pName.trim();
      const user = authClient?.getUser?.();
      if (user?.nickname) return user.nickname;
      if (user?.username) return user.username;
    } catch {
      /* ignore */
    }
    return '我';
  }

  function syncControlStates() {
    root.querySelectorAll('[data-lb-period]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.lbPeriod === activePeriod);
    });
    root.querySelectorAll('[data-lb-scope]').forEach((btn) => {
      btn.classList.toggle('is-active-ink', btn.dataset.lbScope === activeScope);
    });
    root.querySelectorAll('[data-lb-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.lbTab === activeBoardTab);
    });
    if (refreshBtn) {
      refreshBtn.classList.toggle('is-spinning', loading);
    }
  }

  function renderSubbar() {
    const boardSpec = LEADERBOARD_BOARDS.find((b) => b.id === activeBoardTab) || LEADERBOARD_BOARDS[0];
    let leftHtml = '';

    if (activeBoardTab === 'speed_trap') {
      leftHtml = SPEED_TRAP_SUBKEYS.map(
        (site) =>
          `<button type="button" class="lb-subpill${speedTrapSubKey === site.id ? ' is-active' : ''}" data-lb-subkey="${escapeHtml(site.id)}">${escapeHtml(site.label)}</button>`
      ).join('');
    } else if (activeBoardTab === 'fishing') {
      leftHtml = `
        <button type="button" class="lb-subpill${fishingSubBoard === 'fishing_weight' ? ' is-active' : ''}" data-lb-fishsub="fishing_weight">最大单尾 (kg)</button>
        <button type="button" class="lb-subpill${fishingSubBoard === 'fishing_count' ? ' is-active' : ''}" data-lb-fishsub="fishing_count">总钓获尾数</button>
        <span class="lb-rule-note">百里柳江真实渔获排行（盲盒古董不计入单尾重量）</span>
      `;
    } else if (activeBoardTab === 'net_worth') {
      leftHtml = `
        <span class="lb-notice-banner">${ICON.info}<span>总身价 2.0 覆盖 8 档至 ¥1,000,000 · 无限币作者号不参与排名</span></span>
        <span class="lb-rule-note">${activePeriod === 'weekly' ? '按本周净增身价排名' : '现金 + 车库潮改 + 房产摆件 + 高定萌宠 + 游艇旺铺'}</span>
      `;
    } else if (activeBoardTab === 'social_generosity') {
      leftHtml = `
        <span class="lb-notice-banner">${ICON.spark}<span>官方活动定制烟花、16 屏霸屏、品牌红包雨与星海观测令赞助记录</span></span>
        <span class="lb-rule-note">${activePeriod === 'weekly' ? '本周累计全城排面豪气值' : '历史累计全城排面豪气值'}</span>
      `;
    } else {
      leftHtml = `<span class="lb-rule-note">${escapeHtml(boardSpec.subtitle)}</span>`;
    }

    const rightParts = [];
    if (activePeriod === 'weekly') {
      rightParts.push(
        `<span class="lb-week-hint">${ICON.clock}<span>${escapeHtml(formatWeekResetHint(lastData))}</span></span>`
      );
    }

    subbarEl.innerHTML = `
      <div class="lb-subbar-left">${leftHtml}</div>
      ${rightParts.length ? `<div class="lb-subbar-right">${rightParts.join('')}</div>` : ''}
    `;
  }

  function renderRankBadge(rank) {
    const r = Math.max(1, Math.floor(Number(rank) || 0));
    if (r === 1) {
      return `<div class="lb-rank-badge is-r1" title="第 1 名">${ICON.crown}<span>1</span></div>`;
    }
    if (r === 2) {
      return `<div class="lb-rank-badge is-r2" title="第 2 名"><span>2</span></div>`;
    }
    if (r === 3) {
      return `<div class="lb-rank-badge is-r3" title="第 3 名"><span>3</span></div>`;
    }
    return `<div class="lb-rank-badge"><span>#${r}</span></div>`;
  }

  function renderEntriesList() {
    const boardId = getActiveInternalBoardId();
    const subKey = getActiveSubKey();

    if (loading && !lastData) {
      listEl.innerHTML = Array.from({ length: 5 })
        .map(
          (_, i) => `
          <div class="lb-skel-row">
            <div class="lb-skel-box" style="width:40px;height:32px"></div>
            <div class="lb-skel-box" style="width:${32 + (i % 3) * 10}%"></div>
            <div class="lb-skel-box" style="margin-left:auto;width:84px"></div>
          </div>`
        )
        .join('');
      return;
    }

    if (lastError && (!lastData || !lastData.ok)) {
      listEl.innerHTML = `
        <div class="lb-empty-card">
          <div class="lb-empty-ico">${ICON.info}</div>
          <div class="lb-empty-title">榜单加载失败</div>
          <div class="lb-empty-sub">${escapeHtml(lastError)}</div>
          <div class="lb-empty-actions">
            <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-refresh>${ICON.refresh}<span>重新加载</span></button>
          </div>
        </div>
      `;
      return;
    }

    const entries = Array.isArray(lastData?.entries) ? lastData.entries : [];
    const totalPlayers = Number.isFinite(Number(lastData?.totalPlayers)) ? Number(lastData.totalPlayers) : entries.length;
    if (totalEl) {
      totalEl.textContent =
        activeScope === 'friends'
          ? `好友上榜 ${totalPlayers} 位`
          : `全服上榜 ${totalPlayers} 位`;
    }

    if (entries.length === 0) {
      if (activeScope === 'friends' && (lastData?.requiresAuth || !isAuthed())) {
        listEl.innerHTML = `
          <div class="lb-empty-card">
            <div class="lb-empty-ico">${ICON.users}</div>
            <div class="lb-empty-title">登录后查看好友排行</div>
            <div class="lb-empty-sub">登录居民账号即可同步柳州好友列表，与好友同场冲榜比拼真实战绩。</div>
            <div class="lb-empty-actions">
              <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-auth><span>立即登录</span>${ICON.arrow}</button>
              <button type="button" class="lz-btn lz-btn-ghost lb-action-btn" data-lb-scope="global">${ICON.globe}<span>查看全服榜</span></button>
            </div>
          </div>
        `;
        return;
      }

      if (activeScope === 'friends') {
        listEl.innerHTML = `
          <div class="lb-empty-card">
            <div class="lb-empty-ico">${ICON.users}</div>
            <div class="lb-empty-title">好友暂未上榜</div>
            <div class="lb-empty-sub">好友暂未上榜，快去添加柳州好友或分享邀请码一起冲榜</div>
            <div class="lb-empty-actions">
              <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-open-friends>${ICON.users}<span>添加好友</span></button>
              <button type="button" class="lz-btn lz-btn-ghost lb-action-btn" data-lb-navigate><span>前往挑战</span>${ICON.arrow}</button>
              <button type="button" class="lz-btn lz-btn-ghost lb-action-btn" data-lb-scope="global">${ICON.globe}<span>切回全服榜</span></button>
            </div>
          </div>
        `;
        return;
      }

      listEl.innerHTML = `
        <div class="lb-empty-card">
          <div class="lb-empty-ico">${ICON.trophy}</div>
          <div class="lb-empty-title">虚位以待，成为首位上榜市民</div>
          <div class="lb-empty-sub">${escapeHtml(
            activePeriod === 'weekly'
              ? '本周该榜单尚无真实玩家纪录，现在出发即可抢占本周榜首！'
              : '该榜单 100% 仅统计真实注册玩家战绩，立即前往挑战拿下全服第一！'
          )}</div>
          <div class="lb-empty-actions">
            <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-navigate><span>前往挑战</span>${ICON.arrow}</button>
          </div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = entries
      .map((entry, idx) => {
        const rank = Number.isFinite(Number(entry?.rank)) && Number(entry.rank) > 0 ? Math.floor(Number(entry.rank)) : idx + 1;
        const nick = getEntryNick(entry);
        const title = typeof entry?.title === 'string' && entry.title.trim() ? entry.title.trim() : '柳州新市民';
        const shortNo = formatShortResidentNo(entry?.residentNo);
        const isMe = Boolean(entry?.isMe);
        const isFriend = Boolean(entry?.isFriend);
        const online = Boolean(entry?.online);
        const rankCls = rank === 1 ? ' is-rank-1' : rank === 2 ? ' is-rank-2' : rank === 3 ? ' is-rank-3' : '';
        const meCls = isMe ? ' is-me' : '';
        const scoreParts = formatScoreParts(boardId, entry, activePeriod);
        const metaHtml = formatMetaBadgesHtml(boardId, entry, { period: activePeriod, subKey, compact: false });

        return `
          <article class="lb-row${rankCls}${meCls}">
            ${renderRankBadge(rank)}
            <div class="lb-player">
              <div class="lb-player-top">
                ${online ? `<span class="lb-online-dot" title="当前在线"></span>` : ''}
                <span class="lb-nick">${escapeHtml(nick)}</span>
                ${isMe ? `<span class="lb-me-tag">我</span>` : ''}
                ${isFriend && !isMe ? `<span class="lb-friend-tag">好友</span>` : ''}
              </div>
              <div class="lb-player-sub">
                <span class="lb-title-tag">${escapeHtml(title)}</span>
                ${shortNo ? `<span class="lb-res-no">${escapeHtml(shortNo)}</span>` : ''}
              </div>
            </div>
            <div class="lb-meta-col">${metaHtml}</div>
            <div class="lb-score-col">
              <div class="lb-score-main">
                <span>${escapeHtml(scoreParts.value)}</span>
                ${scoreParts.unit ? `<span class="lb-score-unit">${escapeHtml(scoreParts.unit)}</span>` : ''}
              </div>
              ${scoreParts.caption ? `<div class="lb-score-cap">${escapeHtml(scoreParts.caption)}</div>` : ''}
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderMyBar() {
    const boardId = getActiveInternalBoardId();
    const authed = isAuthed();
    mybarEl.classList.remove('is-ranked');

    if (!authed) {
      mybarEl.innerHTML = `
        <div class="lb-mybar-left">
          <span class="lb-mybar-label">我的当前排名</span>
          <span class="lb-mybar-text">登录后即可记录成绩并参与全服排行</span>
        </div>
        <div class="lb-mybar-right">
          <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-auth><span>立即登录</span>${ICON.arrow}</button>
        </div>
      `;
      return;
    }

    const excludedAsAuthor =
      boardId === 'net_worth' &&
      (lastData?.myExcludedReason === 'author_infinite_coins' || (!lastData?.myEntry && isAuthorAccountClient()));

    if (excludedAsAuthor) {
      mybarEl.innerHTML = `
        <div class="lb-mybar-left">
          <span class="lb-mybar-label">我的当前排名</span>
          <span class="lb-chip is-gold">作者号</span>
          <span class="lb-mybar-text">作者号（无限柳币）不参与富豪身价榜，欢迎挑战其余 5 项操作榜</span>
        </div>
        <div class="lb-mybar-right">
          <button type="button" class="lz-btn lz-btn-ghost lb-action-btn" data-lb-tab="river_rush"><span>去挑战操作榜</span>${ICON.arrow}</button>
        </div>
      `;
      return;
    }

    const myEntry = lastData?.myEntry && typeof lastData.myEntry === 'object' ? lastData.myEntry : null;
    if (myEntry && Number.isFinite(Number(myEntry.rank)) && Number(myEntry.rank) > 0) {
      mybarEl.classList.add('is-ranked');
      const scoreParts = formatScoreParts(boardId, myEntry, activePeriod);
      const nick = getEntryNick(myEntry);
      mybarEl.innerHTML = `
        <div class="lb-mybar-left">
          <span class="lb-mybar-label">我的当前排名</span>
          <span class="lb-mybar-rank">#${Math.floor(Number(myEntry.rank))}</span>
          <span class="lb-mybar-text">${escapeHtml(nick)}</span>
          ${myEntry.title ? `<span class="lb-title-tag">${escapeHtml(myEntry.title)}</span>` : ''}
        </div>
        <div class="lb-mybar-right">
          <span class="lb-mybar-score">${escapeHtml(scoreParts.value)}${scoreParts.unit ? `<small>${escapeHtml(scoreParts.unit)}</small>` : ''}</span>
          <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-navigate><span>去刷新纪录</span>${ICON.arrow}</button>
        </div>
      `;
      return;
    }

    mybarEl.innerHTML = `
      <div class="lb-mybar-left">
        <span class="lb-mybar-label">我的当前排名</span>
        <span class="lb-chip is-soft">暂未上榜</span>
        <span class="lb-mybar-sub">${escapeHtml(getLocalNick())} · 完成一次挑战即可实时登记真实排名</span>
      </div>
      <div class="lb-mybar-right">
        <button type="button" class="lz-btn lz-btn-primary lb-action-btn" data-lb-navigate><span>去刷新纪录</span>${ICON.arrow}</button>
      </div>
    `;
  }

  function renderAll() {
    syncControlStates();
    renderSubbar();
    renderEntriesList();
    renderMyBar();
  }

  async function loadCurrentBoard({ force = false } = {}) {
    if (disposed) return null;
    const seq = ++reqSeq;
    loading = true;
    lastError = '';
    if (force) {
      lastData = null;
    }
    renderAll();

    if (!leaderboardClient || typeof leaderboardClient.fetchLeaderboard !== 'function') {
      loading = false;
      lastError = '排行榜客户端尚未初始化';
      lastData = null;
      renderAll();
      return null;
    }

    const res = await leaderboardClient.fetchLeaderboard({
      board: getActiveInternalBoardId(),
      period: activePeriod,
      scope: activeScope,
      subKey: getActiveSubKey(),
      limit: 50,
      force,
    });

    if (disposed || seq !== reqSeq) return res;
    loading = false;
    if (res && res.ok) {
      lastData = res;
      lastError = '';
    } else {
      lastData = res || null;
      lastError = res?.error || '排行榜加载失败，请稍后重试';
    }
    renderAll();
    return res;
  }

  function applyOpenOptions(opts = {}) {
    if (!opts || typeof opts !== 'object') return;
    if (typeof opts.board === 'string' && opts.board.trim()) {
      const resolved = resolveTabAndInternalBoard(opts.board);
      if (resolved.tab) activeBoardTab = resolved.tab;
      if (resolved.fishingSub) fishingSubBoard = resolved.fishingSub;
    }
    if (opts.period === 'all' || opts.period === 'weekly') {
      activePeriod = opts.period;
    }
    if (opts.scope === 'global' || opts.scope === 'friends') {
      activeScope = opts.scope;
    }
    if (typeof opts.subKey === 'string') {
      speedTrapSubKey = opts.subKey.trim();
    }
  }

  function open(opts = {}) {
    if (disposed) return;
    applyOpenOptions(opts);
    const wasOpen = opened;
    opened = true;
    root.hidden = false;
    exitPointerLockSafe();
    if (!wasOpen) {
      (sfx()?.playGarageOpen || sfx()?.playUiClick)?.call(sfx());
      onOpenChange?.(true);
    }
    lastData = null;
    void loadCurrentBoard({ force: Boolean(opts?.force) });
  }

  function close() {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    onOpenChange?.(false);
  }

  function toggle(opts = {}) {
    if (opened) close();
    else open(opts);
  }

  function isOpen() {
    return opened;
  }

  function refresh() {
    if (disposed) return Promise.resolve(null);
    return loadCurrentBoard({ force: true });
  }

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-lb-close]')) {
      sfx()?.playUiClick?.();
      close();
      return;
    }

    const tabBtn = e.target.closest('[data-lb-tab]');
    if (tabBtn) {
      const nextTab = tabBtn.dataset.lbTab;
      if (nextTab && nextTab !== activeBoardTab) {
        sfx()?.playUiClick?.();
        activeBoardTab = nextTab;
        lastData = null;
        void loadCurrentBoard({ force: false });
      }
      return;
    }

    const periodBtn = e.target.closest('[data-lb-period]');
    if (periodBtn) {
      const nextPeriod = periodBtn.dataset.lbPeriod === 'weekly' ? 'weekly' : 'all';
      if (nextPeriod !== activePeriod) {
        sfx()?.playUiClick?.();
        activePeriod = nextPeriod;
        lastData = null;
        void loadCurrentBoard({ force: false });
      }
      return;
    }

    const scopeBtn = e.target.closest('[data-lb-scope]');
    if (scopeBtn) {
      const nextScope = scopeBtn.dataset.lbScope === 'friends' ? 'friends' : 'global';
      if (nextScope !== activeScope) {
        sfx()?.playUiClick?.();
        activeScope = nextScope;
        lastData = null;
        void loadCurrentBoard({ force: false });
      }
      return;
    }

    const subkeyBtn = e.target.closest('[data-lb-subkey]');
    if (subkeyBtn) {
      const nextSubKey = subkeyBtn.dataset.lbSubkey ?? '';
      if (nextSubKey !== speedTrapSubKey) {
        sfx()?.playUiClick?.();
        speedTrapSubKey = nextSubKey;
        lastData = null;
        void loadCurrentBoard({ force: false });
      }
      return;
    }

    const fishSubBtn = e.target.closest('[data-lb-fishsub]');
    if (fishSubBtn) {
      const nextFishSub = fishSubBtn.dataset.lbFishsub === 'fishing_count' ? 'fishing_count' : 'fishing_weight';
      if (nextFishSub !== fishingSubBoard) {
        sfx()?.playUiClick?.();
        fishingSubBoard = nextFishSub;
        lastData = null;
        void loadCurrentBoard({ force: false });
      }
      return;
    }

    if (e.target.closest('[data-lb-refresh]')) {
      sfx()?.playUiClick?.();
      void loadCurrentBoard({ force: true });
      return;
    }

    if (e.target.closest('[data-lb-auth]')) {
      sfx()?.playUiClick?.();
      onOpenAuth?.();
      return;
    }

    if (e.target.closest('[data-lb-open-friends]')) {
      sfx()?.playUiClick?.();
      close();
      onOpenFriends?.({ tab: 'discover' });
      return;
    }

    if (e.target.closest('[data-lb-navigate]')) {
      sfx()?.playUiClick?.();
      const navBoard = activeBoardTab;
      const navSubKey = getActiveSubKey();
      close();
      onNavigateToBoard?.(navBoard, navSubKey);
    }
  });

  const onKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      sfx()?.playUiClick?.();
      close();
    }
  };
  window.addEventListener('keydown', onKeyDown, { capture: true });

  const unsubAuth =
    typeof authClient?.onAuthChange === 'function'
      ? authClient.onAuthChange(() => {
          leaderboardClient?.clearCache?.();
          if (opened) {
            void loadCurrentBoard({ force: true });
          }
        })
      : null;

  function destroy() {
    if (disposed) return;
    disposed = true;
    close();
    unsubAuth?.();
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    root.remove();
  }

  return {
    open,
    close,
    toggle,
    isOpen,
    refresh,
    destroy,
  };
}

// ---------------------------------------------------------------------------
// 5. 可复用结算内联 Top 5 排行榜组件（mountInlineLeaderboard）
// ---------------------------------------------------------------------------
function extractInitialState(rawData, period) {
  if (!rawData) return null;
  if (Array.isArray(rawData)) {
    return {
      entriesByPeriod: { [period]: rawData },
      myRankByPeriod: {},
      isNewBestByPeriod: {},
      myEntryByPeriod: {},
    };
  }
  if (typeof rawData !== 'object') return null;

  const entriesByPeriod = {};
  const myRankByPeriod = {};
  const isNewBestByPeriod = {};
  const myEntryByPeriod = {};

  // 形态 A：POST /api/leaderboard/submit 响应 { top5All, top5Weekly, allRank, weeklyRank, isNewAllBest, isNewWeeklyBest }
  if (Array.isArray(rawData.top5All)) entriesByPeriod.all = rawData.top5All;
  if (Array.isArray(rawData.top5Weekly)) entriesByPeriod.weekly = rawData.top5Weekly;
  if (Number.isFinite(Number(rawData.allRank)) && Number(rawData.allRank) > 0) {
    myRankByPeriod.all = Math.floor(Number(rawData.allRank));
  }
  if (Number.isFinite(Number(rawData.weeklyRank)) && Number(rawData.weeklyRank) > 0) {
    myRankByPeriod.weekly = Math.floor(Number(rawData.weeklyRank));
  }
  if (rawData.isNewAllBest === true) isNewBestByPeriod.all = true;
  if (rawData.isNewWeeklyBest === true) isNewBestByPeriod.weekly = true;
  if (rawData.entry && typeof rawData.entry === 'object') {
    myEntryByPeriod.all = rawData.entry;
  }
  if (rawData.weeklyEntry && typeof rawData.weeklyEntry === 'object') {
    myEntryByPeriod.weekly = rawData.weeklyEntry;
  }

  // 形态 B：RiverRush cachedLeaderboard { all, weekly, myAllRank, myWeeklyRank }
  if (Array.isArray(rawData.all) && !entriesByPeriod.all) entriesByPeriod.all = rawData.all;
  if (Array.isArray(rawData.weekly) && !entriesByPeriod.weekly) entriesByPeriod.weekly = rawData.weekly;
  if (Number.isFinite(Number(rawData.myAllRank)) && Number(rawData.myAllRank) > 0 && !myRankByPeriod.all) {
    myRankByPeriod.all = Math.floor(Number(rawData.myAllRank));
  }
  if (Number.isFinite(Number(rawData.myWeeklyRank)) && Number(rawData.myWeeklyRank) > 0 && !myRankByPeriod.weekly) {
    myRankByPeriod.weekly = Math.floor(Number(rawData.myWeeklyRank));
  }

  // 形态 C：GET /api/leaderboard 响应 { period, entries, myEntry }
  if (Array.isArray(rawData.entries)) {
    const p = rawData.period === 'weekly' ? 'weekly' : period;
    entriesByPeriod[p] = rawData.entries;
    if (rawData.myEntry && typeof rawData.myEntry === 'object') {
      myEntryByPeriod[p] = rawData.myEntry;
      if (Number.isFinite(Number(rawData.myEntry.rank)) && Number(rawData.myEntry.rank) > 0) {
        myRankByPeriod[p] = Math.floor(Number(rawData.myEntry.rank));
      }
    }
  }

  if (!entriesByPeriod.all && !entriesByPeriod.weekly) return null;
  return { entriesByPeriod, myRankByPeriod, isNewBestByPeriod, myEntryByPeriod };
}

export function mountInlineLeaderboard({
  container,
  leaderboardClient = null,
  board = 'river_rush',
  subKey = '',
  title = '',
  limit = 5,
  initialPeriod = 'all',
  initialData = null,
  onOpenFull = null,
} = {}) {
  ensureStyles();

  const normBoard = normalizeBoardId(board || 'river_rush');
  const normSubKey = typeof subKey === 'string' ? subKey.trim() : '';
  const maxRows = Number.isFinite(Number(limit)) ? Math.max(1, Math.min(20, Math.floor(Number(limit)))) : 5;
  const displayTitle = (typeof title === 'string' && title.trim()) || getBoardDisplayLabel(normBoard);

  let activePeriod = initialPeriod === 'weekly' ? 'weekly' : 'all';
  let destroyed = false;
  let reqSeq = 0;
  let loading = false;

  const stateByPeriod = {
    all: { entries: null, myRank: null, myEntry: null, isNewBest: false, error: '' },
    weekly: { entries: null, myRank: null, myEntry: null, isNewBest: false, error: '' },
  };

  function absorbInitialData(raw, fallbackPeriod) {
    const parsed = extractInitialState(raw, fallbackPeriod);
    if (!parsed) return false;
    for (const p of ['all', 'weekly']) {
      if (Array.isArray(parsed.entriesByPeriod[p])) {
        stateByPeriod[p].entries = parsed.entriesByPeriod[p].slice(0, maxRows);
        stateByPeriod[p].error = '';
      }
      if (parsed.myRankByPeriod[p]) {
        stateByPeriod[p].myRank = parsed.myRankByPeriod[p];
      }
      if (parsed.myEntryByPeriod[p]) {
        stateByPeriod[p].myEntry = parsed.myEntryByPeriod[p];
      }
      if (parsed.isNewBestByPeriod[p]) {
        stateByPeriod[p].isNewBest = true;
      }
    }
    return true;
  }

  if (!container || typeof container.appendChild !== 'function') {
    return {
      refresh: () => Promise.resolve(null),
      setPeriod: () => {},
      destroy: () => {},
    };
  }

  // 清空旧挂载内容避免重复堆积
  container.innerHTML = '';

  const card = document.createElement('section');
  card.className = 'lz-ilb-card';
  card.setAttribute('aria-label', `${displayTitle} 排行榜`);
  container.appendChild(card);

  function render() {
    if (destroyed) return;
    const st = stateByPeriod[activePeriod];
    const entries = Array.isArray(st.entries) ? st.entries.slice(0, maxRows) : [];
    const authed = Boolean(leaderboardClient?.isAuthenticated?.());

    let bodyHtml = '';
    if (loading && st.entries === null) {
      bodyHtml = `<div class="lz-ilb-empty">正在同步全服真实排行...</div>`;
    } else if (st.error && st.entries === null) {
      bodyHtml = `<div class="lz-ilb-empty">${escapeHtml(st.error)}</div>`;
    } else if (entries.length === 0) {
      bodyHtml = `<div class="lz-ilb-empty">${
        authed ? '虚位以待，成为首位上榜市民' : '暂无人上榜 · 登录后提交成绩即可上榜'
      }</div>`;
    } else {
      bodyHtml = `<div class="lz-ilb-rows">${entries
        .map((entry, idx) => {
          const rank =
            Number.isFinite(Number(entry?.rank)) && Number(entry.rank) > 0 ? Math.floor(Number(entry.rank)) : idx + 1;
          const nick = getEntryNick(entry);
          const isMe = Boolean(entry?.isMe);
          const online = Boolean(entry?.online);
          const rankCls = rank === 1 ? ' is-r1' : rank === 2 ? ' is-r2' : rank === 3 ? ' is-r3' : '';
          const rowCls = `${rank === 1 ? ' is-r1' : ''}${isMe ? ' is-me' : ''}`;
          const scoreParts = formatScoreParts(normBoard, entry, activePeriod);
          return `
            <div class="lz-ilb-row${rowCls}">
              <span class="lz-ilb-rank${rankCls}">${rank}</span>
              <div class="lz-ilb-name-col">
                ${online ? `<span class="lb-online-dot" title="当前在线"></span>` : ''}
                <span class="lz-ilb-nick">${escapeHtml(nick)}</span>
                ${isMe ? `<span class="lb-me-tag">我</span>` : ''}
              </div>
              <span class="lz-ilb-score">${escapeHtml(scoreParts.value)}${
                scoreParts.unit ? `<small>${escapeHtml(scoreParts.unit)}</small>` : ''
              }</span>
            </div>
          `;
        })
        .join('')}</div>`;
    }

    const myInTop = entries.some((e) => Boolean(e?.isMe));
    const myRank = st.myRank || (Number.isFinite(Number(st.myEntry?.rank)) ? Math.floor(Number(st.myEntry.rank)) : null);
    let myExtraHtml = '';
    if (!myInTop && myRank && myRank > maxRows) {
      const myScoreText = st.myEntry
        ? (() => {
            const sp = formatScoreParts(normBoard, st.myEntry, activePeriod);
            return `${sp.value}${sp.unit ? ` ${sp.unit}` : ''}`;
          })()
        : '';
      myExtraHtml = `
        <div class="lz-ilb-myrank">
          <span>我的当前排名 #${myRank}</span>
          ${myScoreText ? `<span>${escapeHtml(myScoreText)}</span>` : ''}
        </div>
      `;
    }

    card.innerHTML = `
      <div class="lz-ilb-head">
        <div class="lz-ilb-title-wrap">
          <span class="lz-ilb-ico" aria-hidden="true">${ICON.trophy}</span>
          <span class="lz-ilb-title">${escapeHtml(displayTitle)}</span>
          ${st.isNewBest ? `<span class="lz-ilb-pb-badge">新纪录</span>` : ''}
        </div>
        <div class="lz-ilb-seg" role="group" aria-label="切换总榜与本周榜">
          <button type="button" class="lz-ilb-seg-btn${activePeriod === 'all' ? ' is-active' : ''}" data-ilb-period="all">总榜</button>
          <button type="button" class="lz-ilb-seg-btn${activePeriod === 'weekly' ? ' is-active' : ''}" data-ilb-period="weekly">本周榜</button>
        </div>
      </div>
      ${bodyHtml}
      ${myExtraHtml}
      <div class="lz-ilb-foot">
        <span class="lz-ilb-foot-hint">${activePeriod === 'weekly' ? '本周真实 Top ' + maxRows + ' · 周一重置' : '全服真实 Top ' + maxRows}</span>
        ${
          typeof onOpenFull === 'function'
            ? `<button type="button" class="lz-ilb-full-btn" data-ilb-open-full><span>查看完整榜</span>${ICON.arrow}</button>`
            : ''
        }
      </div>
    `;
  }

  async function fetchPeriod(period, { force = false } = {}) {
    if (destroyed) return null;
    if (!leaderboardClient || typeof leaderboardClient.fetchLeaderboard !== 'function') {
      render();
      return null;
    }
    const seq = ++reqSeq;
    loading = true;
    render();

    const res = await leaderboardClient.fetchLeaderboard({
      board: normBoard,
      period,
      scope: 'global',
      subKey: normSubKey,
      limit: maxRows,
      force,
    });

    if (destroyed || seq !== reqSeq) return res;
    loading = false;
    const st = stateByPeriod[period];
    if (res && res.ok) {
      st.entries = Array.isArray(res.entries) ? res.entries.slice(0, maxRows) : [];
      st.myEntry = res.myEntry || null;
      st.myRank = Number.isFinite(Number(res.myEntry?.rank)) ? Math.floor(Number(res.myEntry.rank)) : st.myRank;
      st.error = '';
    } else {
      st.error = res?.error || '榜单暂不可用';
    }
    render();
    return res;
  }

  function setPeriod(nextPeriod) {
    if (destroyed) return;
    const p = nextPeriod === 'weekly' ? 'weekly' : 'all';
    if (p === activePeriod && stateByPeriod[p].entries !== null) return;
    activePeriod = p;
    render();
    if (stateByPeriod[p].entries === null) {
      void fetchPeriod(p, { force: false });
    }
  }

  function refresh({ period, initialData: nextData = null, force = true } = {}) {
    if (destroyed) return Promise.resolve(null);
    if (period === 'all' || period === 'weekly') {
      activePeriod = period;
    }
    if (nextData) {
      absorbInitialData(nextData, activePeriod);
      render();
      if (stateByPeriod[activePeriod].entries !== null) {
        return Promise.resolve({ ok: true, entries: stateByPeriod[activePeriod].entries });
      }
    }
    return fetchPeriod(activePeriod, { force });
  }

  const onClick = (e) => {
    const pBtn = e.target.closest('[data-ilb-period]');
    if (pBtn) {
      setPeriod(pBtn.dataset.ilbPeriod);
      return;
    }
    if (e.target.closest('[data-ilb-open-full]')) {
      onOpenFull?.({ board: normBoard, period: activePeriod, subKey: normSubKey });
    }
  };
  card.addEventListener('click', onClick);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    card.removeEventListener('click', onClick);
    card.remove();
  }

  // 初始化：优先使用传入的 initialData，否则立即异步拉取当前周期真实 Top N
  const hadInit = absorbInitialData(initialData, activePeriod);
  render();
  if (!hadInit || stateByPeriod[activePeriod].entries === null) {
    void fetchPeriod(activePeriod, { force: false });
  }

  return {
    refresh,
    setPeriod,
    destroy,
  };
}
