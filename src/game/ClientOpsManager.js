/**
 * 网上柳州（LIUZHOU ONLINE）· 运营与安全控制中心（ClientOpsManager）
 *
 * 职责：
 * - installClientErrorTelemetry(): 全局 JS error / unhandledrejection 采集（去重 + <=10/min 限流 + keepalive/sendBeacon）
 * - createClientOpsManager():
 *   · GET /api/client/bootstrap 水合维护态 / 版本 / Feature Flags / 注册策略 / 经济倍率 / 世界导演 / 公告 / 宝箱 / 广告 / O2O 商户 / 未读邮件
 *   · 绑定 MultiplayerClient 全部 Wave 1 WS 运营事件（ops_maintenance / ops_kick / ops_flags / ops_economy / ops_version / ops_marquee / ops_mail_new / gm_save_sync / ops_treasures / ops_ads / ops_merchants / leaderboard_invalidated）
 *   · Neo-Pop 弹窗：登录公告（once / per_version / always）、系统邮箱（阅读 + 领奖 + hydrateFromServer）、玩家举报/反馈（零朋友圈/论坛入口）、优雅踢线提示
 *   · 顶部维护倒计时条（剩余 <=10s 预刷云端存档 + WS save）与版本更新刷新条（保存进度并刷新）
 *
 * 视觉严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop，零深色毛玻璃，零系统 Emoji）。
 */

import { getLatestBuiltInReleaseNote, getAllBuiltInReleaseNotes, getSponsorConfig } from './ReleaseNotes.js';
import { sanitizeUrl } from '../ui/SafeDom.js';

const ANN_SEEN_PREFIX = 'lz_ann_seen_v1_';
const DEFAULT_VERSION_REFRESH_MSG = '新版本已上线，点击「保存进度并刷新」立即体验（刷新后仍在当前位置）。';
const VERSION_POLL_INTERVAL_MS = 3 * 60 * 1000;
const VERSION_FOCUS_THROTTLE_MS = 45 * 1000;
const ERROR_RATE_LIMIT_MAX = 10;
const ERROR_RATE_WINDOW_MS = 60 * 1000;
const ERROR_DEDUPE_WINDOW_MS = 60 * 1000;

const FEATURE_LABELS = Object.freeze({
  stall: '街头摆摊',
  fishing: '柳江钓鱼',
  ring_toss: '电玩城套圈',
  street_games: '街头玩法',
  river_rush: '柳江冲冲冲',
  treasure_radar: '城市探索宝箱',
  otherworld: '里世界奇观',
  chat_world: '全城聊天',
  chat_nearby: '附近聊天',
  shop: '柳州杂货铺',
  leaderboard: '全城排行榜',
  monorail: '龙城云轨',
  schools: '公办名校互动',
  speed_traps: '街头测速点',
  o2o_coupons: 'O2O 福利商户',
});

const REPORT_CATEGORIES = Object.freeze([
  { id: 'chat', label: '聊天违规' },
  { id: 'player', label: '恶意玩家' },
  { id: 'cheat', label: '疑似外挂' },
  { id: 'bug', label: '游戏异常 / 反馈' },
  { id: 'other', label: '其他建议' },
]);

const DEFAULT_FEATURE_FLAGS = Object.freeze({
  stall: true,
  fishing: true,
  ring_toss: true,
  street_games: true,
  river_rush: true,
  treasure_radar: true,
  otherworld: true,
  chat_world: true,
  chat_nearby: true,
  shop: true,
  leaderboard: true,
  monorail: true,
  schools: true,
  speed_traps: true,
  o2o_coupons: false,
});

const DEFAULT_ECONOMY = Object.freeze({
  globalCoinMult: 1,
  globalXpMult: 1,
  fishingRareBonusPct: 0,
  byCategory: Object.freeze({
    stall: 1,
    fishing: 1,
    ringtoss: 1,
    riverrush: 1,
    speedtrap: 1,
    drift: 1,
    explore: 1,
    boardgames: 1,
  }),
});

const OPS_ICON = {
  close: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  mail: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="4.5" width="14.8" height="11" rx="2"/><path d="M3.2 5.4l6.8 5.2 6.8-5.2"/></svg>`,
  gift: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8.2" width="14" height="8.6" rx="1.6"/><path d="M2.4 5.8h15.2v2.4H2.4zM10 5.8v11"/><path d="M10 5.8c-.4-1.8-2.2-2.8-3.4-2-1.1.8-.6 2 1.2 2H10zm0 0c.4-1.8 2.2-2.8 3.4-2 1.1.8.6 2-1.2 2H10z"/></svg>`,
  megaphone: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.2h2.8l7.6-3.8v11.2L6 11.8H3.2a1 1 0 0 1-1-1V9.2a1 1 0 0 1 1-1z"/><path d="M5.4 11.8l1.2 4.1a.9.9 0 0 0 .86.65h1.1"/><path d="M16 7.5a3.6 3.6 0 0 1 0 5"/></svg>`,
  flag: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 3.4v13.2"/><path d="M4.5 4.2h10.2l-1.9 3.6 1.9 3.6H4.5"/></svg>`,
  alert: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.2L2.6 16.2h14.8L10 3.2z"/><path d="M10 8v3.6"/><circle cx="10" cy="14" r=".7" fill="currentColor"/></svg>`,
  refresh: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16.2 10a6.2 6.2 0 1 1-1.7-4.3"/><path d="M16.5 3.6v3.4h-3.4"/></svg>`,
  check: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.6 3.6 7.4-7.8"/></svg>`,
  heart: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M10 16.6s-5.8-3.6-7.2-7.2C1.9 7.1 3.3 4.5 5.9 4.5c1.6 0 3 .9 4.1 2.3 1.1-1.4 2.5-2.3 4.1-2.3 2.6 0 4 2.6 3.1 4.9-1.4 3.6-7.2 7.2-7.2 7.2z"/></svg>`,
  chevronDown: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 7.5L10 12l4.5-4.5"/></svg>`,
  zoomIn: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="5.6"/><path d="M13.2 13.2L17 17"/><path d="M9 6.6v4.8M6.6 9h4.8"/></svg>`,
  qrScan: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 6.8V4.6a1.4 1.4 0 0 1 1.4-1.4h2.2M13.2 3.2h2.2a1.4 1.4 0 0 1 1.4 1.4v2.2M16.8 13.2v2.2a1.4 1.4 0 0 1-1.4 1.4h-2.2M6.8 16.8H4.6a1.4 1.4 0 0 1-1.4-1.4v-2.2"/><path d="M5.5 10h9"/></svg>`,
};

const OPS_CSS = `
/* ===== 顶部维护倒计时条 (#lz-ops-maint-banner) ===== */
#lz-ops-maint-banner{
  position:fixed;top:64px;left:50%;transform:translateX(-50%);
  z-index:var(--lz-z-commentary,35);
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;
  max-width:min(760px,92vw);padding:8px 14px;border-radius:12px;
  background:#fff8e6;color:var(--lz-ink,#14181f);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 var(--lz-ink,#14181f);
  font-family:var(--font-ui);pointer-events:auto;
}
#lz-ops-maint-banner[hidden]{display:none!important}
.ops-mb-badge{
  display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:6px;
  background:var(--lz-coral,#ff4d5a);color:#ffffff;border:1.5px solid var(--lz-ink,#14181f);
  font:900 11px/1.1 var(--font-ui);white-space:nowrap;
}
.ops-mb-badge svg{width:13px;height:13px;flex:none}
.ops-mb-timer{
  padding:2px 8px;border-radius:6px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 15px/1.15 var(--font-display);font-variant-numeric:tabular-nums;letter-spacing:.04em;
}
.ops-mb-text{
  font:800 12.5px/1.35 var(--font-ui);color:var(--lz-ink,#14181f);
}

/* ===== 版本更新非阻塞提示条 (#lz-ops-version-banner) ===== */
#lz-ops-version-banner{
  position:fixed;right:22px;bottom:86px;
  z-index:var(--lz-z-toast,34);
  width:min(340px,calc(100vw - 44px));
  padding:12px 14px;border-radius:14px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:5px 5px 0 var(--lz-ink,#14181f);
  font-family:var(--font-ui);
  display:flex;flex-direction:column;gap:8px;
}
#lz-ops-version-banner[hidden]{display:none!important}
.ops-vb-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ops-vb-tag{
  display:inline-flex;align-items:center;gap:5px;padding:2.5px 8px;border-radius:6px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);font:900 11px/1.1 var(--font-ui);
}
.ops-vb-tag svg{width:13px;height:13px;flex:none;display:block}
.ops-vb-ver{
  font:800 11px/1 var(--font-mono);color:var(--lz-sub,#5b6675);font-variant-numeric:tabular-nums;
}
.ops-vb-msg{font:700 12.5px/1.45 var(--font-ui);color:var(--lz-ink,#14181f)}
.ops-vb-acts{display:flex;align-items:center;gap:8px}
.ops-vb-acts .lz-btn{padding:8px 12px;font-size:12px;white-space:nowrap}
.ops-vb-acts .lz-btn svg{width:15px;height:15px;flex:none;display:block}

/* ===== 通用 Neo-Pop Ops 模态层 ===== */
.lz-ops-modal{
  position:fixed;inset:0;z-index:var(--lz-z-modal,56);
  display:grid;place-items:center;padding:18px;
  font-family:var(--font-ui);color:var(--lz-ink,#14181f);
  user-select:none;
}
.lz-ops-modal .lz-btn{white-space:nowrap;flex-shrink:0}
.lz-ops-modal .lz-btn svg{width:16px;height:16px;flex:none;display:block}
.lz-ops-modal .lz-close svg{width:16px;height:16px;display:block}
.lz-ops-modal.ops-z-result{z-index:var(--lz-z-result,57)}
.lz-ops-modal[hidden]{display:none!important}
.lz-ops-backdrop{
  position:absolute;inset:0;
  background:var(--lz-backdrop,rgba(16,22,32,.44));
  backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);
}
.lz-ops-shell{
  position:relative;z-index:1;
  width:min(680px,94vw);max-height:min(88vh,780px);
  display:flex;flex-direction:column;overflow:hidden;
  background:radial-gradient(ellipse 62% 38% at 58% 0%, rgba(204,247,58,.16), transparent 62%), var(--lz-bg,#f4f6f9);
  border:2.5px solid var(--lz-ink,#14181f);
  border-radius:var(--lz-r-xl,20px);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20), 0 24px 56px rgba(15,22,34,.20));
  animation:lzOpsPop .18s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
.lz-ops-shell.wide{width:min(820px,95vw)}
.lz-ops-shell.compact{width:min(480px,92vw)}
@keyframes lzOpsPop{from{opacity:0;transform:scale(.985) translateY(8px)}to{opacity:1;transform:none}}

.lz-ops-hd{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:15px 18px;background:var(--lz-white,#ffffff);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.lz-ops-hd-l{display:flex;align-items:center;gap:10px;min-width:0}
.lz-ops-hd-ico{
  width:34px;height:34px;border-radius:10px;flex:none;
  display:grid;place-items:center;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);box-shadow:2px 2px 0 var(--lz-ink,#14181f);
}
.lz-ops-hd-ico.coral{background:var(--lz-coral,#ff4d5a);color:#ffffff}
.lz-ops-hd-ico svg{width:18px;height:18px}
.lz-ops-kicker{
  font:900 10.5px/1 var(--font-display);letter-spacing:.14em;color:var(--lz-sub,#5b6675);text-transform:uppercase;
}
.lz-ops-title{
  margin-top:2px;font:900 18px/1.15 var(--font-ui);color:var(--lz-ink,#14181f);
}
.lz-ops-hd-r{display:flex;align-items:center;gap:8px;flex:none}
.lz-ops-body{
  flex:1;min-height:0;overflow-y:auto;padding:16px 18px;
  display:flex;flex-direction:column;gap:12px;
}
.lz-ops-foot{
  display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;
  padding:12px 18px;background:var(--lz-white,#ffffff);
  border-top:2px solid var(--lz-ink,#14181f);
}

/* 公告卡片列表 */
.ops-ann-card{
  padding:14px 16px;border-radius:14px;
  background:var(--lz-white,#ffffff);border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  display:flex;flex-direction:column;gap:8px;
}
.ops-ann-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ops-ann-title{font:900 15.5px/1.3 var(--font-ui);color:var(--lz-ink,#14181f)}
.ops-ann-date{margin-left:auto;font:700 11px/1 var(--font-mono);color:var(--lz-muted,#677384);font-variant-numeric:tabular-nums}
.ops-ann-content{
  font:600 13px/1.68 var(--font-ui);color:#2d3748;
  white-space:pre-line;word-break:break-word;user-select:text;
}
.ops-ann-ver-pill{
  padding:2.5px 8px;border-radius:6px;
  background:var(--lz-surface-soft,#eef2f7);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
  font:800 11px/1.1 var(--font-mono);font-variant-numeric:tabular-nums;
}
.ops-ann-items{
  margin:4px 0 0;padding:0;list-style:none;
  display:flex;flex-direction:column;gap:6px;
}
.ops-ann-item{
  display:flex;align-items:flex-start;gap:8px;
  padding:7px 10px;border-radius:10px;
  background:var(--lz-surface-soft,#f4f7fb);
  border:1.5px solid rgba(20,24,31,.12);
  font:600 12.6px/1.52 var(--font-ui);color:#1f2937;
  user-select:text;
}
.ops-ann-item-tag{
  flex:none;display:inline-flex;align-items:center;
  padding:2px 7px;border-radius:6px;margin-top:1px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
  font:900 10.5px/1.15 var(--font-ui);white-space:nowrap;
}
.ops-ann-item-tag.opt{background:#e0f2fe;color:#0f172a}
.ops-ann-item-tag.social{background:#ffe4e6;color:#0f172a}
.ops-ann-hd-ver{
  margin-top:3px;font:700 11px/1.1 var(--font-mono);color:var(--lz-muted,#677384);
}

/* 自愿赞助暖心折叠卡（置顶显示 · 默认折叠 · 零压迫感） */
.ops-sponsor-card{
  padding:10px 13px;border-radius:14px;
  background:linear-gradient(135deg,#fffaf0 0%,#fff4e6 100%);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
  display:flex;flex-direction:column;gap:8px;
}
.ops-sponsor-top{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
}
.ops-sponsor-info{
  flex:1;min-width:220px;display:flex;flex-direction:column;gap:5px;
}
.ops-sponsor-badge-row{
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;
}
.ops-sponsor-pill{
  display:inline-flex;align-items:center;gap:4px;
  padding:2.5px 8px;border-radius:999px;
  background:#ffe4e6;color:#9f1239;
  border:1.5px solid var(--lz-ink,#14181f);
  font:900 10.5px/1.1 var(--font-ui);
}
.ops-sponsor-pill svg{width:12px;height:12px;flex:none;display:block}
.ops-sponsor-free-tag{
  font:800 11px/1.1 var(--font-ui);color:#9a3412;
}
.ops-sponsor-msg{
  font:600 12.2px/1.58 var(--font-ui);color:#43302b;
  user-select:text;
}
.ops-sponsor-toggle{
  flex:none;display:inline-flex;align-items:center;gap:5px;cursor:pointer;
  padding:8px 13px;border-radius:10px;
  background:#ffffff;color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:2.5px 2.5px 0 var(--lz-ink,#14181f);
  font:900 12.5px/1.1 var(--font-ui);white-space:nowrap;
  transition:transform .12s,background .12s,box-shadow .12s;
}
.ops-sponsor-toggle:hover{
  background:#fffbeb;transform:translate(-1px,-1px);
  box-shadow:3.5px 3.5px 0 var(--lz-ink,#14181f);
}
.ops-sponsor-toggle[aria-expanded="true"]{
  background:var(--lz-lime,#ccf73a);
}
.ops-sponsor-toggle svg{width:14px;height:14px;flex:none;display:block;transition:transform .18s}
.ops-sponsor-toggle[aria-expanded="true"] .ops-sp-chev svg{transform:rotate(180deg)}
.ops-sponsor-drawer{
  padding-top:10px;border-top:1.5px dashed rgba(20,24,31,.22);
  display:flex;flex-direction:column;gap:10px;
  animation:lzOpsPop .16s ease-out;
}
.ops-sponsor-drawer[hidden]{display:none!important}
.ops-sponsor-promise{
  text-align:center;font:800 11.8px/1.35 var(--font-ui);color:#7c2d12;
  background:rgba(255,255,255,.72);padding:6px 10px;border-radius:8px;
  border:1.5px solid rgba(20,24,31,.12);
}
.ops-sponsor-grid{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(264px,100%),1fr));
  gap:14px;justify-items:center;
}
.ops-sponsor-qr-card{
  width:100%;max-width:288px;padding:12px;border-radius:14px;
  background:#ffffff;border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  display:flex;flex-direction:column;align-items:center;gap:8px;box-sizing:border-box;
}
.ops-sponsor-ch-tag{
  padding:3px 11px;border-radius:999px;font:900 11.5px/1.15 var(--font-ui);
  border:1.5px solid var(--lz-ink,#14181f);
}
.ops-sponsor-ch-tag.wechat{background:#dcfce7;color:#14532d}
.ops-sponsor-ch-tag.alipay{background:#dbeafe;color:#1e3a8a}
.ops-sponsor-qr-box{
  width:min(240px,68vw);height:min(240px,68vw);border-radius:12px;overflow:hidden;
  background:#f8fafc;border:1.5px dashed rgba(20,24,31,.28);
  display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:6px;padding:10px;text-align:center;box-sizing:border-box;
}
.ops-sponsor-qr-box.has-img{
  border:2px solid var(--lz-ink,#14181f);
  padding:8px;background:#ffffff;cursor:zoom-in;
  transition:transform .13s var(--lz-ease,cubic-bezier(.2,.8,.2,1)),box-shadow .13s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
.ops-sponsor-qr-box.has-img:hover{
  transform:translate(-1px,-1px);
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
}
.ops-sponsor-qr-box img{
  width:100%;height:100%;object-fit:contain;display:block;border-radius:4px;
  background:#ffffff;
  image-rendering:-webkit-optimize-contrast;
  image-rendering:crisp-edges;
}
.ops-sponsor-zoom-pill{
  all:unset;box-sizing:border-box;cursor:zoom-in;
  display:inline-flex;align-items:center;justify-content:center;gap:5px;
  padding:4.5px 12px;border-radius:999px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
  font:900 11.5px/1.15 var(--font-ui);white-space:nowrap;
  transition:transform .12s,box-shadow .12s,background .12s;
}
.ops-sponsor-zoom-pill:hover{
  background:var(--lz-lime-hi,#dbff5c);transform:translate(-1px,-1px);
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
}
.ops-sponsor-zoom-pill svg{width:13px;height:13px;flex:none;display:block}
.ops-sponsor-qr-placeholder-title{
  font:900 12.5px/1.25 var(--font-ui);color:#334155;
}
.ops-sponsor-qr-placeholder-sub{
  font:600 11px/1.45 var(--font-ui);color:#64748b;
}
.ops-sponsor-qr-hint{
  font:700 11.5px/1.25 var(--font-ui);color:#475569;text-align:center;
}
.ops-sponsor-foot{
  text-align:center;font:600 11.2px/1.45 var(--font-ui);color:#78716c;
}

/* 全屏高清扫码灯箱 (#lz-ops-qr-lightbox) */
#lz-ops-qr-lightbox{
  position:fixed;inset:0;z-index:9999;
  display:grid;place-items:center;padding:18px;
  font-family:var(--font-ui);color:var(--lz-ink,#14181f);
  user-select:none;
}
#lz-ops-qr-lightbox[hidden]{display:none!important}
.ops-qr-lb-backdrop{
  position:absolute;inset:0;
  background:rgba(12,16,24,.84);
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  cursor:zoom-out;
}
.ops-qr-lb-card{
  position:relative;z-index:1;
  width:min(460px,94vw);max-height:94vh;overflow-y:auto;
  padding:16px 18px 18px;border-radius:20px;box-sizing:border-box;
  background:#ffffff;color:var(--lz-ink,#14181f);
  border:3px solid var(--lz-ink,#14181f);
  box-shadow:7px 7px 0 var(--lz-lime,#ccf73a),0 26px 60px rgba(0,0,0,.46);
  display:flex;flex-direction:column;align-items:center;gap:12px;
  animation:lzOpsPop .16s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
.ops-qr-lb-hd{
  width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;
}
.ops-qr-lb-hd-l{
  display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;
}
.ops-qr-lb-title{
  font:900 15.5px/1.2 var(--font-ui);color:var(--lz-ink,#14181f);
}
.ops-qr-lb-stage{
  padding:16px;border-radius:16px;background:#ffffff;
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 rgba(20,24,31,.14);
  display:flex;align-items:center;justify-content:center;
}
.ops-qr-lb-img{
  width:min(380px,82vw);height:min(380px,82vw);
  object-fit:contain;display:block;background:#ffffff;
  image-rendering:-webkit-optimize-contrast;
  image-rendering:crisp-edges;
}
.ops-qr-lb-scan-tip{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:6px 14px;border-radius:999px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:2.5px 2.5px 0 var(--lz-ink,#14181f);
  font:900 12.5px/1.2 var(--font-ui);text-align:center;
}
.ops-qr-lb-scan-tip svg{width:15px;height:15px;flex:none;display:block}
.ops-qr-lb-sub{
  font:700 12px/1.4 var(--font-ui);color:var(--lz-sub,#5b6675);text-align:center;
}
.ops-qr-lb-foot{
  width:100%;display:flex;justify-content:center;padding-top:2px;
}

/* 矮屏先露出本次更新和路线。保留顶部赞赏入口，展开时仍显示完整说明。 */
@media (orientation:landscape) and (max-height:540px){
  #lz-ops-ann-modal{
    padding:max(8px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right))
            max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));
    grid-template:minmax(0,1fr)/minmax(0,1fr);
  }
  #lz-ops-ann-modal .lz-ops-shell{box-sizing:border-box;width:min(720px,100%);max-height:100%}
  #lz-ops-ann-modal .lz-ops-hd{padding:6px 12px}
  #lz-ops-ann-modal .lz-ops-kicker{display:none}
  #lz-ops-ann-modal .lz-ops-title{margin:0;font-size:16px}
  #lz-ops-ann-modal .lz-ops-foot{padding:5px 12px 7px}
  #lz-ops-ann-modal .lz-ops-body{padding:8px 10px 12px;gap:8px;overscroll-behavior:contain}
  #lz-ops-ann-modal .ops-sponsor-card{padding:5px 10px}
  #lz-ops-ann-modal .ops-sponsor-top{gap:6px}
  #lz-ops-ann-modal .ops-sponsor-info{min-width:150px}
  #lz-ops-ann-modal .ops-sponsor-card:has(.ops-sponsor-drawer[hidden]) .ops-sponsor-msg{display:none}
  #lz-ops-ann-modal .ops-ann-card{padding:8px 10px;gap:5px}
  #lz-ops-ann-modal .ops-ann-content{line-height:1.45}
}

/* 系统邮箱双栏 */
.ops-mail-layout{
  flex:1;min-height:360px;max-height:62vh;
  display:grid;grid-template-columns:270px minmax(0,1fr);
  overflow:hidden;
}
@media (max-width:680px){
  .ops-mail-layout{grid-template-columns:1fr;grid-template-rows:180px minmax(0,1fr)}
}
.ops-mail-list{
  border-right:2px solid var(--lz-ink,#14181f);
  background:var(--lz-white,#ffffff);overflow-y:auto;
  padding:10px;display:flex;flex-direction:column;gap:7px;
}
@media (max-width:680px){
  .ops-mail-list{border-right:none;border-bottom:2px solid var(--lz-ink,#14181f)}
}
.ops-mail-item{
  all:unset;box-sizing:border-box;cursor:pointer;
  padding:10px 11px;border-radius:11px;
  background:var(--lz-surface-soft,#eef2f7);
  border:2px solid transparent;
  display:flex;flex-direction:column;gap:5px;
  transition:background .13s,border-color .13s,box-shadow .13s;
}
.ops-mail-item:hover{background:#ffffff;border-color:var(--lz-ink,#14181f)}
.ops-mail-item.active{
  background:var(--lz-lime-soft,#f7fee0);border-color:var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
}
.ops-mail-item-top{display:flex;align-items:center;gap:6px}
.ops-mail-dot{
  width:8px;height:8px;border-radius:50%;flex:none;
  background:var(--lz-coral,#ff4d5a);border:1.5px solid var(--lz-ink,#14181f);
}
.ops-mail-item-title{
  flex:1;min-width:0;font:800 13px/1.25 var(--font-ui);color:var(--lz-ink,#14181f);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.ops-mail-item-sub{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  font:700 11px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675);
}
.ops-mail-detail{
  overflow-y:auto;padding:16px 18px;
  display:flex;flex-direction:column;gap:12px;
  background:var(--lz-bg,#f4f6f9);
}
.ops-mail-empty{
  margin:auto;text-align:center;padding:28px 16px;
  color:var(--lz-sub,#5b6675);font:700 13px/1.6 var(--font-ui);
}
.ops-mail-d-card{
  padding:14px 16px;border-radius:14px;
  background:var(--lz-white,#ffffff);border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
  display:flex;flex-direction:column;gap:10px;
}
.ops-mail-d-title{font:900 16.5px/1.3 var(--font-ui);color:var(--lz-ink,#14181f)}
.ops-mail-d-meta{
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  font:700 11.5px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675);
}
.ops-mail-d-body{
  font:600 13px/1.7 var(--font-ui);color:#1f2937;
  white-space:pre-line;word-break:break-word;user-select:text;
}
.ops-mail-att-box{
  padding:12px 14px;border-radius:12px;
  background:var(--lz-gold-bg,#fff8e6);border:2px solid var(--lz-ink,#14181f);
  display:flex;flex-direction:column;gap:10px;
}
.ops-mail-att-hd{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font:900 12.5px/1 var(--font-ui);color:var(--lz-ink,#14181f);
}
.ops-mail-att-list{display:flex;flex-wrap:wrap;gap:7px}
.ops-mail-att-chip{
  display:inline-flex;align-items:center;gap:5px;
  padding:5px 10px;border-radius:8px;
  background:var(--lz-white,#ffffff);border:1.5px solid var(--lz-ink,#14181f);
  font:800 12px/1 var(--font-ui);color:var(--lz-ink,#14181f);font-variant-numeric:tabular-nums;
}

/* 举报 / 反馈表单 */
.ops-rep-cats{display:flex;flex-wrap:wrap;gap:7px}
.ops-rep-cat{
  all:unset;box-sizing:border-box;cursor:pointer;
  padding:7px 12px;border-radius:9px;
  background:var(--lz-white,#ffffff);color:var(--lz-sub,#5b6675);
  border:2px solid var(--lz-border-soft,#cbd5e1);
  font:800 12.5px/1 var(--font-ui);transition:all .13s;
}
.ops-rep-cat:hover{border-color:var(--lz-ink,#14181f);color:var(--lz-ink,#14181f)}
.ops-rep-cat.active{
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  border-color:var(--lz-ink,#14181f);box-shadow:2px 2px 0 var(--lz-lime,#ccf73a);
}
.ops-field{display:flex;flex-direction:column;gap:6px}
.ops-field label{
  display:flex;align-items:center;justify-content:space-between;
  font:800 12.5px/1.2 var(--font-ui);color:var(--lz-ink,#14181f);
}
.ops-field label small{font:700 11px/1 var(--font-mono);color:var(--lz-muted,#677384);font-variant-numeric:tabular-nums}
.ops-input,.ops-textarea{
  box-sizing:border-box;width:100%;
  padding:9px 12px;border-radius:10px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  font:600 13px/1.5 var(--font-ui);outline:none;user-select:text;
}
.ops-textarea{min-height:108px;resize:vertical}
.ops-input:focus,.ops-textarea:focus{box-shadow:0 0 0 3px rgba(204,247,58,.55)}
.ops-snippet-box{
  padding:9px 12px;border-radius:10px;
  background:var(--lz-surface-soft,#eef2f7);border:1.5px solid var(--lz-border-soft,#cbd5e1);
  font:700 12px/1.5 var(--font-ui);color:#334155;word-break:break-word;
}
.ops-ctx-strip{
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  padding:7px 11px;border-radius:9px;
  background:var(--lz-white,#ffffff);border:1.5px solid var(--lz-border-soft,#cbd5e1);
  font:700 11px/1.2 var(--font-mono);color:var(--lz-sub,#5b6675);font-variant-numeric:tabular-nums;
}
.ops-err-box{
  padding:9px 12px;border-radius:10px;
  background:#fff1f2;border:2px solid var(--lz-coral,#ff4d5a);
  color:#be123c;font:800 12px/1.45 var(--font-ui);
}
.ops-err-box[hidden]{display:none!important}

/* 优雅踢线提示卡 */
.ops-kick-card{
  padding:14px 16px;border-radius:14px;
  background:var(--lz-white,#ffffff);border:2px solid var(--lz-ink,#14181f);
  display:flex;flex-direction:column;gap:8px;
}
.ops-kick-msg{font:700 13.5px/1.6 var(--font-ui);color:var(--lz-ink,#14181f);white-space:pre-line}
.ops-kick-sub{font:700 12px/1.5 var(--font-ui);color:var(--lz-jade-ink,#0c6b58)}
`;

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTime(tsMs) {
  const n = Number(tsMs);
  if (!Number.isFinite(n) || n <= 0) return '';
  try {
    const d = new Date(n);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day} ${hh}:${mm}`;
  } catch {
    return '';
  }
}

function formatBanTimeLabel(tsMs) {
  const n = Number(tsMs);
  if (!Number.isFinite(n) || n <= 0 || n >= 4102444800000 || n - Date.now() > 30 * 365 * 86400 * 1000) {
    return '永久封禁';
  }
  return `解封时间：${formatDateTime(n)}`;
}

function formatCountdownMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hashSignature(input) {
  let h = 2166136261;
  const s = String(input || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `ce_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function getBuildVersion() {
  if (typeof window !== 'undefined' && typeof window.__LZ_BUILD_VERSION__ === 'string' && window.__LZ_BUILD_VERSION__.trim()) {
    return window.__LZ_BUILD_VERSION__.trim();
  }
  return 'dev';
}

function safeLsGet(key) {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeLsSet(key, val) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(val));
  } catch {
    /* ignore */
  }
}

function ensureOpsStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('lz-client-ops-style')) return;
  const style = document.createElement('style');
  style.id = 'lz-client-ops-style';
  style.textContent = OPS_CSS;
  document.head.appendChild(style);
}

/**
 * 全局客户端异常遥测采集器（去重 + <=10/min 限流 + keepalive/sendBeacon）
 */
export function installClientErrorTelemetry({
  getContext = null,
  apiBase = '',
  authClient = null,
} = {}) {
  if (typeof window === 'undefined') {
    return { uninstall() {}, reportError() {} };
  }
  if (window.__LZ_ERROR_TELEMETRY_HANDLE__) {
    return window.__LZ_ERROR_TELEMETRY_HANDLE__;
  }

  const baseUrl = String(apiBase || authClient?.getApiBase?.() || '').replace(/\/+$/, '');
  const recentTimestamps = [];
  const recentErrors = [];
  const MAX_RECENT_ERRORS = 40;
  const seenSignatures = new Map();
  let uninstalled = false;

  function sendTelemetryPayload(payload) {
    const url = `${baseUrl}/api/telemetry/client-error`;
    const serialized = JSON.stringify(payload);
    const token = authClient?.getToken?.() || '';
    try {
      if (typeof fetch === 'function') {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        void fetch(url, {
          method: 'POST',
          headers,
          body: serialized,
          keepalive: true,
        }).catch(() => {});
        return true;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([serialized], { type: 'application/json' });
        return navigator.sendBeacon(url, blob);
      }
    } catch {
      /* ignore telemetry errors */
    }
    return false;
  }

  function reportError(errOrMsg, extra = {}) {
    if (uninstalled) return false;
    const now = Date.now();
    while (recentTimestamps.length > 0 && now - recentTimestamps[0] > ERROR_RATE_WINDOW_MS) {
      recentTimestamps.shift();
    }
    if (recentTimestamps.length >= ERROR_RATE_LIMIT_MAX) {
      return false;
    }

    let message = '';
    let stack = '';
    if (errOrMsg instanceof Error) {
      message = errOrMsg.message || String(errOrMsg);
      stack = errOrMsg.stack || '';
    } else if (errOrMsg && typeof errOrMsg === 'object') {
      message = String(errOrMsg.message || errOrMsg.reason || errOrMsg.error || 'Unknown error');
      stack = String(errOrMsg.stack || '');
    } else {
      message = String(errOrMsg || 'Unknown client error');
    }
    const cleanMsg = message.trim().slice(0, 600) || 'Unknown client error';
    const cleanStack = stack.trim().slice(0, 4000);
    const firstFrame = (cleanStack.split(/\r?\n/)[1] || cleanStack.split(/\r?\n/)[0] || '').trim();
    const signature = hashSignature(`${cleanMsg.slice(0, 160)}|${firstFrame.slice(0, 160)}`);

    const lastSentAt = seenSignatures.get(signature) || 0;
    if (now - lastSentAt < ERROR_DEDUPE_WINDOW_MS) {
      return false;
    }
    seenSignatures.set(signature, now);
    if (seenSignatures.size > 120) {
      for (const [k, ts] of seenSignatures) {
        if (now - ts > ERROR_DEDUPE_WINDOW_MS) seenSignatures.delete(k);
      }
    }
    recentTimestamps.push(now);
    recentErrors.push({
      ts: now,
      message: cleanMsg,
      source: extra && typeof extra.source === 'string' ? extra.source : 'client',
      stack: cleanStack.slice(0, 800),
    });
    if (recentErrors.length > MAX_RECENT_ERRORS) {
      recentErrors.splice(0, recentErrors.length - MAX_RECENT_ERRORS);
    }

    let ctx = {};
    try {
      const rawCtx = typeof getContext === 'function' ? getContext() : null;
      if (rawCtx && typeof rawCtx === 'object') ctx = rawCtx;
    } catch {
      ctx = {};
    }

    const payload = {
      signature,
      message: cleanMsg,
      stack: cleanStack,
      buildVersion: getBuildVersion(),
      userId: String(ctx.userId || ctx.uid || authClient?.getUser?.()?.id || '').slice(0, 64),
      context: {
        pos: ctx.pos || null,
        district: typeof ctx.district === 'string' ? ctx.district : '',
        quality: typeof ctx.quality === 'string' ? ctx.quality : '',
        mode: typeof ctx.mode === 'string' ? ctx.mode : '',
        url: typeof location !== 'undefined' ? `${location.pathname}${location.search}` : '',
        ua: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 220) : '',
        ...(extra && typeof extra === 'object' ? extra : {}),
      },
    };
    return sendTelemetryPayload(payload);
  }

  const onWindowError = (event) => {
    const err = event?.error;
    const msg = err?.message || event?.message || 'Script error';
    const stack =
      err?.stack ||
      (event?.filename ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}` : '');
    reportError({ message: msg, stack }, { source: 'window.error' });
  };

  function safeStringify(value, fallback = 'Unhandled promise rejection') {
    if (value == null) return fallback;
    if (typeof value === 'string') return value || fallback;
    try {
      const out = JSON.stringify(value);
      if (typeof out === 'string' && out.length > 0) return out.slice(0, 600);
    } catch {
      // circular structure or BigInt fallback
    }
    try {
      return String(value).slice(0, 600) || fallback;
    } catch {
      return fallback;
    }
  }

  const onUnhandledRejection = (event) => {
    const reason = event?.reason;
    if (reason instanceof Error) {
      reportError(reason, { source: 'unhandledrejection' });
    } else {
      reportError(
        {
          message: safeStringify(reason, 'Unhandled promise rejection'),
          stack: '',
        },
        { source: 'unhandledrejection' }
      );
    }
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  const handle = {
    reportError,
    getRecentErrors() {
      return recentErrors.slice();
    },
    clearRecentErrors() {
      recentErrors.length = 0;
    },
    uninstall() {
      uninstalled = true;
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      if (window.__LZ_ERROR_TELEMETRY_HANDLE__ === handle) {
        delete window.__LZ_ERROR_TELEMETRY_HANDLE__;
      }
    },
  };
  window.__LZ_ERROR_TELEMETRY_HANDLE__ = handle;
  return handle;
}

/**
 * 客户端运营与安全编排器
 */
export function createClientOpsManager({
  authClient = null,
  progressStore: initialProgressStore = null,
  getProgressStore = null,
  getMultiplayer = () => null,
  getHud = () => null,
  getMultiplayerHud = () => null,
  getStartMenu = () => null,
  getAuthModal = () => null,
  getPlayerContext = () => ({}),
  onReturnToTitle = null,
  onAbortDisabledFeature = null,
  onWorldDirectorUpdate = null,
  onFireworkShowChange = null,
  onFireworkCue = null,
  onTreasuresUpdate = null,
  onAdsUpdate = null,
  onMerchantsUpdate = null,
  onLeaderboardInvalidated = null,
  onModalToggle = null,
  sound = null,
} = {}) {
  ensureOpsStyles();

  let progressStoreRef = initialProgressStore;
  const getStore = () => (typeof getProgressStore === 'function' ? getProgressStore() : null) || progressStoreRef;
  let handlers = {
    onReturnToTitle,
    onAbortDisabledFeature,
    onWorldDirectorUpdate,
    onFireworkShowChange,
    onFireworkCue,
    onTreasuresUpdate,
    onAdsUpdate,
    onMerchantsUpdate,
    onLeaderboardInvalidated,
    onModalToggle,
  };

  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);
  const apiBase = String(authClient?.getApiBase?.() || '').replace(/\/+$/, '');

  const state = {
    bootstrapped: false,
    buildVersion: getBuildVersion(),
    whitelisted: false,
    maintenance: {
      enabled: false,
      title: '系统停服维护中',
      message: '正在进行版本更新与优化，请稍后再试。',
      etaText: '',
      scheduledAtMs: 0,
      countdownEndsAtMs: 0,
      kickTriggeredAtMs: 0,
    },
    version: {
      latestVersion: '',
      minVersion: '',
      message: DEFAULT_VERSION_REFRESH_MSG,
      forceRefresh: false,
    },
    sponsor: {
      ...(getSponsorConfig?.() || {
        enabled: true,
        badge: '为爱发电 · 完全自愿',
        ctaLabel: '请作者嗦碗粉',
        ctaOpenLabel: '收起赞助码',
        message: '',
        promiseText: '',
        footnote: '',
        wechatQrUrl: '',
        wechatHint: '微信扫码 · 随缘请嗦碗粉',
        alipayQrUrl: '',
        alipayHint: '支付宝扫码 · 帮服务器续一天',
      }),
    },
    featureFlags: { ...DEFAULT_FEATURE_FLAGS },
    registration: {
      mode: 'invite',
      closed: false,
      notice: '',
    },
    economy: {
      globalCoinMult: 1,
      globalXpMult: 1,
      fishingRareBonusPct: 0,
      byCategory: { ...DEFAULT_ECONOMY.byCategory },
    },
    worldDirector: null,
    fireworkShow: null,
    announcements: [],
    activeMarquees: [],
    treasures: [],
    ads: [],
    merchants: [],
    unreadMailCount: 0,
  };

  let disposed = false;
  let mpUnsubs = [];
  let storeUnsub = null;
  let authUnsub = null;
  let countdownTimer = 0;
  let preemptiveSavedEndsAt = 0;
  let versionDismissedSig = '';
  let sessionDismissedAlwaysAnns = new Set();

  let mailItems = [];
  let selectedMailId = '';
  let mailLoading = false;
  let mailClaimingId = '';
  let reportBusy = false;

  // ---------- HTTP Helper ----------
  async function opsFetchJson(path, { method = 'GET', body, auth = true, timeoutMs = 10000 } = {}) {
    if (typeof fetch !== 'function') {
      return { ok: false, status: 0, data: null, error: '当前环境不支持网络请求' };
    }
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = auth ? authClient?.getToken?.() || '' : '';
    if (token) headers.Authorization = `Bearer ${token}`;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const ms = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 10000;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try {
      const res = await fetch(`${apiBase}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl?.signal,
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (auth && token !== (authClient?.getToken?.() || '')) {
        return { ok: false, skipped: true, reason: 'session_changed' };
      }
      return {
        ok: Boolean(res.ok && data && data.ok !== false),
        status: res.status,
        data,
        error:
          (data && typeof data.error === 'string' && data.error) ||
          (data && typeof data.message === 'string' && !res.ok ? data.message : '') ||
          '',
      };
    } catch (err) {
      const isTimeout = Boolean(err && err.name === 'AbortError');
      return {
        ok: false,
        status: 0,
        data: null,
        error: isTimeout ? '网络请求超时，请稍后重试' : '网络连接异常，请稍后重试',
      };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  function releasePointerLock() {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
  }

  // ---------- DOM: Maintenance Countdown Banner ----------
  const maintBannerEl = document.createElement('div');
  maintBannerEl.id = 'lz-ops-maint-banner';
  maintBannerEl.hidden = true;
  maintBannerEl.setAttribute('role', 'status');
  maintBannerEl.setAttribute('aria-live', 'polite');
  maintBannerEl.innerHTML = `
    <span class="ops-mb-badge">${OPS_ICON.alert}<span>停服维护倒计时</span></span>
    <span class="ops-mb-timer" data-ops-mb-timer>00:00</span>
    <span class="ops-mb-text" data-ops-mb-text>服务器即将进入维护，请及时结束当前玩法</span>
  `;
  document.body.appendChild(maintBannerEl);
  const mbTimerEl = maintBannerEl.querySelector('[data-ops-mb-timer]');
  const mbTextEl = maintBannerEl.querySelector('[data-ops-mb-text]');

  function stopMaintenanceCountdown() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = 0;
    }
    maintBannerEl.hidden = true;
  }

  function getServerNowMs() {
    const mp = getMultiplayer?.();
    if (mp && typeof mp.getServerNowMs === 'function') {
      return mp.getServerNowMs();
    }
    return Date.now();
  }

  function tickMaintenanceCountdown() {
    const endsAt = Number(state.maintenance.countdownEndsAtMs) || 0;
    if (!endsAt || endsAt <= 0) {
      stopMaintenanceCountdown();
      return;
    }
    const remMs = endsAt - getServerNowMs();
    if (remMs <= 0) {
      if (mbTimerEl) mbTimerEl.textContent = '00:00';
      if (mbTextEl) mbTextEl.textContent = '正在进入停服维护并自动保存全部进度…';
      maintBannerEl.hidden = false;
      return;
    }
    maintBannerEl.hidden = false;
    if (mbTimerEl) mbTimerEl.textContent = formatCountdownMMSS(remMs);
    const title = state.maintenance.title || '系统停服维护';
    const etaPart = state.maintenance.etaText ? ` · 预计恢复：${state.maintenance.etaText}` : '';
    if (remMs <= 10000) {
      if (preemptiveSavedEndsAt !== endsAt) {
        preemptiveSavedEndsAt = endsAt;
        void getStore()?.flushCloudSave?.();
        getMultiplayer?.()?.sendSaveNow?.();
      }
      if (mbTextEl) mbTextEl.textContent = `${title}即将开始 · 正在自动保存全部进度…${etaPart}`;
    } else {
      if (mbTextEl) mbTextEl.textContent = `${title} · 请及时收尾当前玩法，倒计时结束将自动存盘${etaPart}`;
    }
  }

  function syncMaintenanceCountdown() {
    const endsAt = Number(state.maintenance.countdownEndsAtMs) || 0;
    if (endsAt > getServerNowMs() && !state.maintenance.enabled) {
      if (!countdownTimer) {
        countdownTimer = setInterval(tickMaintenanceCountdown, 1000);
      }
      tickMaintenanceCountdown();
    } else {
      stopMaintenanceCountdown();
    }
  }

  // ---------- DOM: Version Refresh Banner ----------
  const versionBannerEl = document.createElement('div');
  versionBannerEl.id = 'lz-ops-version-banner';
  versionBannerEl.hidden = true;
  versionBannerEl.setAttribute('role', 'status');
  versionBannerEl.innerHTML = `
    <div class="ops-vb-hd">
      <span class="ops-vb-tag">${OPS_ICON.refresh}<span>版本更新</span></span>
      <span class="ops-vb-ver" data-ops-vb-ver></span>
    </div>
    <div class="ops-vb-msg" data-ops-vb-msg>${DEFAULT_VERSION_REFRESH_MSG}</div>
    <div class="ops-vb-acts">
      <button type="button" class="lz-btn lz-btn-primary" data-ops-vb-reload>保存进度并刷新</button>
      <button type="button" class="lz-btn lz-btn-ghost" data-ops-vb-dismiss>稍后</button>
    </div>
  `;
  document.body.appendChild(versionBannerEl);
  const vbVerEl = versionBannerEl.querySelector('[data-ops-vb-ver]');
  const vbMsgEl = versionBannerEl.querySelector('[data-ops-vb-msg]');
  const vbReloadBtn = versionBannerEl.querySelector('[data-ops-vb-reload]');
  const vbDismissBtn = versionBannerEl.querySelector('[data-ops-vb-dismiss]');

  function checkVersionMismatch() {
    const cur = getBuildVersion();
    state.buildVersion = cur;
    const latest = String(state.version.latestVersion || '').trim();
    const min = String(state.version.minVersion || '').trim();
    const forceRefresh = Boolean(state.version.forceRefresh);
    if (!forceRefresh && !latest && !min) {
      versionBannerEl.hidden = true;
      return false;
    }
    if (!forceRefresh && cur === 'dev') {
      versionBannerEl.hidden = true;
      return false;
    }
    const belowMin = Boolean(min && cur !== min && cur < min);
    const outdated = Boolean(latest && cur !== latest);
    const needsRefresh = forceRefresh || belowMin || outdated;
    if (!needsRefresh) {
      versionBannerEl.hidden = true;
      return false;
    }
    const sig = `${latest}|${min}|${forceRefresh ? 1 : 0}`;
    const mandatory = forceRefresh || belowMin;
    if (!mandatory && versionDismissedSig === sig) {
      versionBannerEl.hidden = true;
      return false;
    }
    if (vbVerEl) {
      vbVerEl.textContent = latest ? `${cur} -> ${latest}` : cur;
    }
    if (vbMsgEl) {
      vbMsgEl.textContent = state.version.message || DEFAULT_VERSION_REFRESH_MSG;
    }
    if (vbDismissBtn) {
      vbDismissBtn.hidden = mandatory;
    }
    versionBannerEl.hidden = false;
    return true;
  }

  vbDismissBtn?.addEventListener('click', () => {
    sfx()?.playUiClick?.();
    versionDismissedSig = `${state.version.latestVersion || ''}|${state.version.minVersion || ''}|${state.version.forceRefresh ? 1 : 0}`;
    versionBannerEl.hidden = true;
  });

  vbReloadBtn?.addEventListener('click', async () => {
    if (vbReloadBtn.disabled) return;
    sfx()?.playUiClick?.();
    vbReloadBtn.disabled = true;
    vbReloadBtn.textContent = '正在保存进度…';
    try {
      const mp = getMultiplayer?.();
      mp?.sendSaveNow?.();
      mp?.flushUnloadSave?.();
      await Promise.race([
        Promise.resolve(getStore()?.flushCloudSave?.()),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    } catch {
      /* proceed with reload */
    }
    window.location.reload();
  });

  // ---------- DOM: Announcements Modal ----------
  const annModalEl = document.createElement('div');
  annModalEl.id = 'lz-ops-ann-modal';
  annModalEl.className = 'lz-ops-modal';
  annModalEl.hidden = true;
  annModalEl.innerHTML = `
    <div class="lz-ops-backdrop" data-ops-ann-close></div>
    <div class="lz-ops-shell" role="dialog" aria-modal="true" aria-label="网上柳州官方公告">
      <header class="lz-ops-hd">
        <div class="lz-ops-hd-l">
          <div class="lz-ops-hd-ico">${OPS_ICON.megaphone}</div>
          <div>
            <div class="lz-ops-kicker">LIUZHOU ONLINE · UPDATE NOTICE</div>
            <div class="lz-ops-title">官方公告与版本更新速报</div>
            <div class="ops-ann-hd-ver" data-ops-ann-ver></div>
          </div>
        </div>
        <div class="lz-ops-hd-r">
          <button type="button" class="lz-close" data-ops-ann-close title="关闭 (Esc)">${OPS_ICON.close}</button>
        </div>
      </header>
      <div class="lz-ops-body" data-ops-ann-list></div>
      <footer class="lz-ops-foot">
        <button type="button" class="lz-btn lz-btn-primary" data-ops-ann-ack>${OPS_ICON.check}<span>我知道了，开始体验</span></button>
      </footer>
    </div>
  `;
  document.body.appendChild(annModalEl);
  const annListEl = annModalEl.querySelector('[data-ops-ann-list]');
  const annHdVerEl = annModalEl.querySelector('[data-ops-ann-ver]');
  let currentlyShownAnns = [];
  let pendingAnnCloseCallback = null;

  function isAnnouncementActiveNow(ann) {
    if (!ann || ann.active === false) return false;
    if ((ann.type || 'popup') !== 'popup') return false;
    const now = Date.now();
    if (Number(ann.startsAt) > 0 && now < Number(ann.startsAt)) return false;
    if (Number(ann.endsAt) > 0 && now > Number(ann.endsAt)) return false;
    return true;
  }

  function isAnnouncementPending(ann, { force = false } = {}) {
    if (!isAnnouncementActiveNow(ann)) return false;
    if (force) return true;
    const mode = String(ann.showMode || ann.show_mode || 'once').toLowerCase();
    const id = String(ann.id || '').trim();
    if (!id) return true;
    if (mode === 'always') {
      return !sessionDismissedAlwaysAnns.has(id);
    }
    const stored = safeLsGet(`${ANN_SEEN_PREFIX}${id}`);
    if (mode === 'per_version') {
      return stored !== getBuildVersion();
    }
    return !stored;
  }

  function getEffectivePopupAnnouncements({ force = false } = {}) {
    const serverPopups = state.announcements.filter((a) => isAnnouncementActiveNow(a));
    if (force) {
      const merged = [];
      const seenIds = new Set();
      for (const a of serverPopups) {
        const key = String(a.id || '');
        if (key) seenIds.add(key);
        merged.push(a);
      }
      const builtIns = getAllBuiltInReleaseNotes();
      for (const b of builtIns) {
        const key = String(b?.id || '');
        if (!b || (key && seenIds.has(key))) continue;
        merged.push(b);
      }
      return merged;
    }
    // 后台已配置生效中的弹窗公告时优先展示后台公告；后台为空时自动兜底展示随版最新更新日志
    if (serverPopups.length > 0) {
      return serverPopups;
    }
    const latestBuiltIn = getLatestBuiltInReleaseNote();
    return latestBuiltIn ? [latestBuiltIn] : [];
  }

  function markAnnouncementsSeen(list) {
    const ver = getBuildVersion();
    for (const ann of list) {
      const id = String(ann?.id || '').trim();
      if (!id) continue;
      const mode = String(ann.showMode || ann.show_mode || 'once').toLowerCase();
      if (mode === 'always') {
        sessionDismissedAlwaysAnns.add(id);
      } else if (mode === 'per_version') {
        safeLsSet(`${ANN_SEEN_PREFIX}${id}`, ver);
      } else {
        safeLsSet(`${ANN_SEEN_PREFIX}${id}`, '1');
      }
    }
  }

  function closeAnnouncementModal() {
    if (annModalEl.hidden) return;
    closeQrLightbox();
    if (currentlyShownAnns.length > 0) {
      markAnnouncementsSeen(currentlyShownAnns);
      currentlyShownAnns = [];
    }
    annModalEl.hidden = true;
    notifyModalStateChange();
    const cb = pendingAnnCloseCallback;
    pendingAnnCloseCallback = null;
    if (typeof cb === 'function') {
      try {
        cb();
      } catch (err) {
        console.warn('[ClientOpsManager] announcement onClose callback error:', err);
      }
    }
  }

  function renderAnnouncementItemTagClass(tag) {
    const s = String(tag || '');
    if (/优化|修复|性能|平衡/.test(s)) return 'ops-ann-item-tag opt';
    if (/萌宠|互动|社交|活动|福利/.test(s)) return 'ops-ann-item-tag social';
    return 'ops-ann-item-tag';
  }

  function getNormalizedSponsorState() {
    const def = getSponsorConfig?.() || {};
    const cur = state.sponsor && typeof state.sponsor === 'object' ? state.sponsor : {};
    return {
      enabled: cur.enabled !== undefined ? Boolean(cur.enabled) : def.enabled !== false,
      badge: (typeof cur.badge === 'string' && cur.badge.trim()) ? cur.badge.trim() : (def.badge || '为爱发电 · 完全自愿'),
      ctaLabel: (typeof cur.ctaLabel === 'string' && cur.ctaLabel.trim()) ? cur.ctaLabel.trim() : (def.ctaLabel || '请作者嗦碗粉'),
      ctaOpenLabel: (typeof cur.ctaOpenLabel === 'string' && cur.ctaOpenLabel.trim()) ? cur.ctaOpenLabel.trim() : (def.ctaOpenLabel || '收起赞助码'),
      message: (typeof cur.message === 'string' && cur.message.trim()) ? cur.message.trim() : (def.message || ''),
      promiseText: (typeof cur.promiseText === 'string' && cur.promiseText.trim()) ? cur.promiseText.trim() : (def.promiseText || ''),
      footnote: (typeof cur.footnote === 'string' && cur.footnote.trim()) ? cur.footnote.trim() : (def.footnote || ''),
      wechatQrUrl: typeof cur.wechatQrUrl === 'string' ? cur.wechatQrUrl.trim() : (def.wechatQrUrl || ''),
      wechatHint: (typeof cur.wechatHint === 'string' && cur.wechatHint.trim()) ? cur.wechatHint.trim() : (def.wechatHint || '微信扫码 · 随缘请嗦碗粉'),
      alipayQrUrl: typeof cur.alipayQrUrl === 'string' ? cur.alipayQrUrl.trim() : (def.alipayQrUrl || ''),
      alipayHint: (typeof cur.alipayHint === 'string' && cur.alipayHint.trim()) ? cur.alipayHint.trim() : (def.alipayHint || '支付宝扫码 · 帮服务器续一天'),
    };
  }

  function renderSponsorQrGridHtml(sp) {
    const channels = [
      { id: 'wechat', label: '微信赞赏', accent: 'wechat', hint: sp.wechatHint, imageUrl: sp.wechatQrUrl },
      { id: 'alipay', label: '支付宝', accent: 'alipay', hint: sp.alipayHint, imageUrl: sp.alipayQrUrl },
    ];
    const withImages = channels.filter((c) => c.imageUrl);
    // 已在后台上传真实二维码时只展示已传渠道（单码自动居中，双码并排）；未上传时展示占位槽位引导后台配置
    const displayChannels = withImages.length > 0 ? withImages : channels;
    return displayChannels
      .map((ch) => {
        const cleanUrl = sanitizeUrl(ch.imageUrl, { allowDataImage: true, fallback: '' });
        const hasImg = Boolean(cleanUrl);
        const safeUrl = escapeHtml(cleanUrl);
        const safeLabel = escapeHtml(ch.label);
        const safeAccent = escapeHtml(ch.accent);
        const safeHint = escapeHtml(ch.hint || '');
        const zoomAttrs = hasImg
          ? ` data-ops-qr-zoom="1" data-qr-src="${safeUrl}" data-qr-label="${safeLabel}" data-qr-accent="${safeAccent}" data-qr-hint="${safeHint}"`
          : '';
        const qrInner = hasImg
          ? `<img src="${safeUrl}" alt="${safeLabel}" loading="lazy" />`
          : `
            <div class="ops-sponsor-qr-placeholder-title">${safeLabel}码待配置</div>
            <div class="ops-sponsor-qr-placeholder-sub">在管理后台 /admin/<br/>运维控制页上传即可生效</div>
          `;
        return `
          <div class="ops-sponsor-qr-card">
            <span class="ops-sponsor-ch-tag ${ch.accent}">${safeLabel}</span>
            <div class="ops-sponsor-qr-box${hasImg ? ' has-img' : ''}"${zoomAttrs}${hasImg ? ' role="button" tabindex="0" title="点击放大高清扫码"' : ''}>${qrInner}</div>
            ${
              hasImg
                ? `<button type="button" class="ops-sponsor-zoom-pill"${zoomAttrs}>${OPS_ICON.zoomIn}<span>点击放大高清扫码</span></button>`
                : ''
            }
            ${ch.hint ? `<div class="ops-sponsor-qr-hint">${safeHint}</div>` : ''}
          </div>
        `;
      })
      .join('');
  }

  function renderSponsorCardHtml({ expanded = false } = {}) {
    const sp = getNormalizedSponsorState();
    if (!sp.enabled) return '';
    const cardsHtml = renderSponsorQrGridHtml(sp);
    if (expanded) {
      return `
        <aside class="ops-sponsor-card" data-ops-sponsor-card>
          <div class="ops-sponsor-info">
            <div class="ops-sponsor-badge-row">
              <span class="ops-sponsor-pill">${OPS_ICON.heart}<span>${escapeHtml(sp.badge)}</span></span>
              <span class="ops-sponsor-free-tag">全程免费 · 零内购</span>
            </div>
            <div class="ops-sponsor-msg">${escapeHtml(sp.message)}</div>
          </div>
          <div class="ops-sponsor-drawer">
            ${sp.promiseText ? `<div class="ops-sponsor-promise">${escapeHtml(sp.promiseText)}</div>` : ''}
            <div class="ops-sponsor-grid">${cardsHtml}</div>
            ${sp.footnote ? `<div class="ops-sponsor-foot">${escapeHtml(sp.footnote)}</div>` : ''}
          </div>
        </aside>
      `;
    }
    return `
      <aside class="ops-sponsor-card" data-ops-sponsor-card>
        <div class="ops-sponsor-top">
          <div class="ops-sponsor-info">
            <div class="ops-sponsor-badge-row">
              <span class="ops-sponsor-pill">${OPS_ICON.heart}<span>${escapeHtml(sp.badge)}</span></span>
              <span class="ops-sponsor-free-tag">全程免费 · 零内购</span>
            </div>
            <div class="ops-sponsor-msg">${escapeHtml(sp.message)}</div>
          </div>
          <button
            type="button"
            class="ops-sponsor-toggle"
            data-ops-sponsor-toggle
            data-label-closed="${escapeHtml(sp.ctaLabel)}"
            data-label-open="${escapeHtml(sp.ctaOpenLabel)}"
            aria-expanded="false"
          >
            ${OPS_ICON.heart}
            <span data-ops-sponsor-btn-txt>${escapeHtml(sp.ctaLabel)}</span>
            <span class="ops-sp-chev" style="display:inline-flex">${OPS_ICON.chevronDown}</span>
          </button>
        </div>
        <div class="ops-sponsor-drawer" data-ops-sponsor-drawer hidden>
          ${sp.promiseText ? `<div class="ops-sponsor-promise">${escapeHtml(sp.promiseText)}</div>` : ''}
          <div class="ops-sponsor-grid">${cardsHtml}</div>
          ${sp.footnote ? `<div class="ops-sponsor-foot">${escapeHtml(sp.footnote)}</div>` : ''}
        </div>
      </aside>
    `;
  }

  // ---------- DOM: Dedicated Sponsor Modal (快捷键 Z / 右上角快捷按钮直达) ----------
  const sponsorModalEl = document.createElement('div');
  sponsorModalEl.id = 'lz-ops-sponsor-modal';
  sponsorModalEl.className = 'lz-ops-modal';
  sponsorModalEl.hidden = true;
  sponsorModalEl.innerHTML = `
    <div class="lz-ops-backdrop" data-ops-sp-close></div>
    <div class="lz-ops-shell compact" style="width:min(660px,95vw);" role="dialog" aria-modal="true" aria-label="请作者嗦碗粉">
      <header class="lz-ops-hd">
        <div class="lz-ops-hd-l">
          <div class="lz-ops-hd-ico" style="background:#ffe4e6;color:#9f1239;">${OPS_ICON.heart}</div>
          <div>
            <div class="lz-ops-kicker">LIUZHOU ONLINE · VOLUNTARY SUPPORT</div>
            <div class="lz-ops-title" data-ops-sp-title>为爱发电 · 请作者嗦碗粉</div>
          </div>
        </div>
        <div class="lz-ops-hd-r">
          <button type="button" class="lz-close" data-ops-sp-close title="关闭 (Esc / Z)">${OPS_ICON.close}</button>
        </div>
      </header>
      <div class="lz-ops-body" data-ops-sp-body></div>
      <footer class="lz-ops-foot">
        <button type="button" class="lz-btn lz-btn-primary" data-ops-sp-close>${OPS_ICON.check}<span>继续开心逛柳州</span></button>
      </footer>
    </div>
  `;
  document.body.appendChild(sponsorModalEl);
  const sponsorModalTitleEl = sponsorModalEl.querySelector('[data-ops-sp-title]');
  const sponsorModalBodyEl = sponsorModalEl.querySelector('[data-ops-sp-body]');

  // ---------- DOM: Fullscreen High-Contrast QR Scan Lightbox (#lz-ops-qr-lightbox) ----------
  const qrLightboxEl = document.createElement('div');
  qrLightboxEl.id = 'lz-ops-qr-lightbox';
  qrLightboxEl.hidden = true;
  qrLightboxEl.innerHTML = `
    <div class="ops-qr-lb-backdrop" data-ops-qr-lb-close></div>
    <div class="ops-qr-lb-card" role="dialog" aria-modal="true" aria-label="高清赞赏扫码">
      <div class="ops-qr-lb-hd">
        <div class="ops-qr-lb-hd-l">
          <span class="ops-sponsor-ch-tag wechat" data-ops-qr-lb-badge>微信赞赏</span>
          <span class="ops-qr-lb-title">高清扫码 · 请作者嗦碗粉</span>
        </div>
        <button type="button" class="lz-close" data-ops-qr-lb-close title="关闭 (Esc)">${OPS_ICON.close}</button>
      </div>
      <div class="ops-qr-lb-stage">
        <img class="ops-qr-lb-img" data-ops-qr-lb-img alt="高清赞赏二维码" />
      </div>
      <div class="ops-qr-lb-scan-tip">${OPS_ICON.qrScan}<span>手机微信 / 支付宝对准即可扫码</span></div>
      <div class="ops-qr-lb-sub" data-ops-qr-lb-hint hidden></div>
      <div class="ops-qr-lb-foot">
        <button type="button" class="lz-btn lz-btn-ghost" data-ops-qr-lb-close>${OPS_ICON.close}<span>关闭放大视图</span></button>
      </div>
    </div>
  `;
  document.body.appendChild(qrLightboxEl);
  const qrLbBadgeEl = qrLightboxEl.querySelector('[data-ops-qr-lb-badge]');
  const qrLbImgEl = qrLightboxEl.querySelector('[data-ops-qr-lb-img]');
  const qrLbHintEl = qrLightboxEl.querySelector('[data-ops-qr-lb-hint]');

  function closeQrLightbox() {
    if (qrLightboxEl.hidden) return false;
    qrLightboxEl.hidden = true;
    notifyModalStateChange();
    return true;
  }

  function openQrLightbox({ src = '', label = '微信赞赏', accent = 'wechat', hint = '' } = {}) {
    const cleanSrc = String(src || '').trim();
    if (!cleanSrc) return false;
    releasePointerLock();
    if (qrLbBadgeEl) {
      qrLbBadgeEl.textContent = String(label || '赞赏扫码').trim();
      qrLbBadgeEl.className = `ops-sponsor-ch-tag ${accent === 'alipay' ? 'alipay' : 'wechat'}`;
    }
    if (qrLbImgEl) {
      qrLbImgEl.src = cleanSrc;
      qrLbImgEl.alt = `${String(label || '赞赏').trim()}高清二维码`;
    }
    if (qrLbHintEl) {
      const cleanHint = String(hint || '').trim();
      qrLbHintEl.textContent = cleanHint;
      qrLbHintEl.hidden = !cleanHint;
    }
    qrLightboxEl.hidden = false;
    notifyModalStateChange();
    return true;
  }

  function isQrLightboxOpen() {
    return !qrLightboxEl.hidden;
  }

  function tryOpenQrLightboxFromTarget(target) {
    const trigger = target?.closest?.('[data-ops-qr-zoom]');
    if (!trigger) return false;
    const src = trigger.getAttribute('data-qr-src') || '';
    if (!src) return false;
    sfx()?.playUiClick?.();
    return openQrLightbox({
      src,
      label: trigger.getAttribute('data-qr-label') || '赞赏扫码',
      accent: trigger.getAttribute('data-qr-accent') || 'wechat',
      hint: trigger.getAttribute('data-qr-hint') || '',
    });
  }

  qrLightboxEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-ops-qr-lb-close]')) {
      sfx()?.playUiClick?.();
      closeQrLightbox();
    }
  });

  function renderSponsorModalContent() {
    const sp = getNormalizedSponsorState();
    if (sponsorModalTitleEl) {
      sponsorModalTitleEl.textContent = `为爱发电 · ${sp.ctaLabel || '请作者嗦碗粉'}`;
    }
    if (sponsorModalBodyEl) {
      sponsorModalBodyEl.innerHTML = renderSponsorCardHtml({ expanded: true });
    }
  }

  function closeSponsorModal() {
    if (sponsorModalEl.hidden) return;
    closeQrLightbox();
    sponsorModalEl.hidden = true;
    notifyModalStateChange();
  }

  function openSponsorModal() {
    const sp = getNormalizedSponsorState();
    if (!sp.enabled) {
      getHud?.()?.toast?.('赞赏入口暂未开启', 2000);
      return false;
    }
    closeAnnouncementModal();
    closeMailModal();
    closeReportModal();
    releasePointerLock();
    renderSponsorModalContent();
    sponsorModalEl.hidden = false;
    notifyModalStateChange();
    return true;
  }

  function toggleSponsorModal() {
    if (!sponsorModalEl.hidden) {
      closeSponsorModal();
      return false;
    }
    return openSponsorModal();
  }

  function isSponsorModalOpen() {
    return !sponsorModalEl.hidden;
  }

  sponsorModalEl.addEventListener('click', (e) => {
    if (tryOpenQrLightboxFromTarget(e.target)) return;
    if (e.target.closest('[data-ops-sp-close]')) {
      sfx()?.playUiClick?.();
      closeSponsorModal();
    }
  });
  sponsorModalEl.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('.ops-sponsor-qr-box.has-img')) {
      e.preventDefault();
      tryOpenQrLightboxFromTarget(e.target);
    }
  });

  function applySponsorToUI() {
    const sp = getNormalizedSponsorState();
    getMultiplayerHud?.()?.setSponsorConfig?.(sp);
    if (!sponsorModalEl.hidden) {
      if (!sp.enabled) closeSponsorModal();
      else renderSponsorModalContent();
    }
  }

  function showPendingAnnouncements({ force = false, onClose = null } = {}) {
    const candidates = getEffectivePopupAnnouncements({ force });
    const pending = candidates.filter((a) => isAnnouncementPending(a, { force }));
    if (pending.length === 0) return false;
    closeSponsorModal();
    closeMailModal();
    closeReportModal();
    releasePointerLock();
    currentlyShownAnns = pending;
    pendingAnnCloseCallback = typeof onClose === 'function' ? onClose : null;
    if (annHdVerEl) {
      const ver = getBuildVersion();
      annHdVerEl.textContent = ver && ver !== 'dev' ? `当前版本 ${ver}` : '本地开发版 · 更新日志预览';
    }
    if (annListEl) {
      const cardsHtml = pending
        .map((ann) => {
          const badge = String(ann.badge || (ann.pinned ? '置顶公告' : '官方公告')).trim();
          const badgeCls = ann.pinned ? 'lz-badge lz-badge-lime' : 'lz-badge';
          const verPill = typeof ann.versionLabel === 'string' && ann.versionLabel.trim()
            ? `<span class="ops-ann-ver-pill">${escapeHtml(ann.versionLabel.trim())}</span>`
            : '';
          const dateStr = typeof ann.date === 'string' && ann.date.trim()
            ? ann.date.trim()
            : formatDateTime(ann.updatedAt || ann.createdAt);
          const bodyText = ann.intro || ann.content || '';
          const itemsHtml = Array.isArray(ann.items) && ann.items.length > 0
            ? `<ul class="ops-ann-items">${ann.items
                .map((it) => {
                  const tag = typeof it?.tag === 'string' && it.tag.trim() ? it.tag.trim() : '更新';
                  const txt = typeof it?.text === 'string' ? it.text : String(it || '');
                  return `<li class="ops-ann-item"><span class="${renderAnnouncementItemTagClass(tag)}">${escapeHtml(tag)}</span><span>${escapeHtml(txt)}</span></li>`;
                })
                .join('')}</ul>`
            : '';
          return `
            <article class="ops-ann-card">
              <div class="ops-ann-meta">
                <span class="${badgeCls}">${escapeHtml(badge)}</span>
                ${verPill}
                ${ann.pinned && !verPill ? '<span class="lz-badge lz-badge-coral">置顶</span>' : ''}
                ${dateStr ? `<span class="ops-ann-date">${escapeHtml(dateStr)}</span>` : ''}
              </div>
              <div class="ops-ann-title">${escapeHtml(ann.title || '系统公告')}</div>
              ${bodyText ? `<div class="ops-ann-content">${escapeHtml(bodyText)}</div>` : ''}
              ${itemsHtml}
            </article>
          `;
        })
        .join('');
      // 暖心赞助折叠卡置于顶部默认折起：无需滑动即可一眼看见，且零压迫感、不挡正文
      annListEl.innerHTML = `${renderSponsorCardHtml({ expanded: false })}${cardsHtml}`;
      annListEl.scrollTop = 0;
    }
    annModalEl.hidden = false;
    notifyModalStateChange();
    return true;
  }

  function openAnnouncements() {
    return showPendingAnnouncements({ force: true });
  }

  annModalEl.addEventListener('click', (e) => {
    if (tryOpenQrLightboxFromTarget(e.target)) return;
    const spBtn = e.target.closest('[data-ops-sponsor-toggle]');
    if (spBtn) {
      sfx()?.playUiClick?.();
      const card = spBtn.closest('[data-ops-sponsor-card]');
      const drawer = card?.querySelector('[data-ops-sponsor-drawer]');
      if (drawer) {
        const nextOpen = drawer.hidden;
        drawer.hidden = !nextOpen;
        spBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        const txtEl = spBtn.querySelector('[data-ops-sponsor-btn-txt]');
        if (txtEl) {
          txtEl.textContent = nextOpen
            ? (spBtn.getAttribute('data-label-open') || '收起赞助码')
            : (spBtn.getAttribute('data-label-closed') || '请作者嗦碗粉');
        }
      }
      return;
    }
    if (e.target.closest('[data-ops-ann-close]') || e.target.closest('[data-ops-ann-ack]')) {
      sfx()?.playUiClick?.();
      closeAnnouncementModal();
    }
  });
  annModalEl.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('.ops-sponsor-qr-box.has-img')) {
      e.preventDefault();
      tryOpenQrLightboxFromTarget(e.target);
    }
  });

  // ---------- DOM: System Mail Modal ----------
  const mailModalEl = document.createElement('div');
  mailModalEl.id = 'lz-ops-mail-modal';
  mailModalEl.className = 'lz-ops-modal';
  mailModalEl.hidden = true;
  mailModalEl.innerHTML = `
    <div class="lz-ops-backdrop" data-ops-mail-close></div>
    <div class="lz-ops-shell wide" role="dialog" aria-modal="true" aria-label="系统邮件箱">
      <header class="lz-ops-hd">
        <div class="lz-ops-hd-l">
          <div class="lz-ops-hd-ico">${OPS_ICON.mail}</div>
          <div>
            <div class="lz-ops-kicker">LIUZHOU MAILBOX · 系统邮箱</div>
            <div class="lz-ops-title">系统邮件与奖励附件</div>
          </div>
        </div>
        <div class="lz-ops-hd-r">
          <button type="button" class="lz-btn lz-btn-ghost" data-ops-mail-refresh style="padding:7px 11px;font-size:12px">${OPS_ICON.refresh}<span>刷新</span></button>
          <button type="button" class="lz-close" data-ops-mail-close title="关闭 (Esc)">${OPS_ICON.close}</button>
        </div>
      </header>
      <div class="ops-mail-layout">
        <aside class="ops-mail-list" data-ops-mail-list></aside>
        <section class="ops-mail-detail" data-ops-mail-detail></section>
      </div>
    </div>
  `;
  document.body.appendChild(mailModalEl);
  const mailListEl = mailModalEl.querySelector('[data-ops-mail-list]');
  const mailDetailEl = mailModalEl.querySelector('[data-ops-mail-detail]');

  function closeMailModal() {
    if (mailModalEl.hidden) return;
    mailModalEl.hidden = true;
    notifyModalStateChange();
  }

  function recomputeUnreadFromMails() {
    const count = mailItems.reduce((acc, m) => acc + (!m.isRead || m.claimable ? 1 : 0), 0);
    applyUnreadMailCount(count);
  }

  function renderAttachmentChips(att) {
    if (!att || typeof att !== 'object') return [];
    const chips = [];
    if (Number(att.coins) > 0) chips.push(`柳州币 +¥${Math.round(Number(att.coins))}`);
    if (Number(att.xp) > 0) chips.push(`居民经验 +${Math.round(Number(att.xp))} XP`);
    if (att.items && typeof att.items === 'object') {
      for (const [k, qty] of Object.entries(att.items)) {
        if (Number(qty) > 0) chips.push(`道具 ${k} ×${Math.floor(Number(qty))}`);
      }
    }
    if (Array.isArray(att.vehicles)) {
      for (const vid of att.vehicles) {
        if (vid) chips.push(`载具解锁：${vid}`);
      }
    }
    if (isFeatureEnabled('o2o_coupons') && Array.isArray(att.coupons) && att.coupons.length > 0) {
      chips.push(`O2O 优惠券 ×${att.coupons.length}`);
    }
    return chips;
  }

  function renderMailUI() {
    if (!mailListEl || !mailDetailEl) return;
    if (!authClient?.isLoggedIn?.()) {
      mailListEl.innerHTML = `<div class="ops-mail-empty">未登录居民账号</div>`;
      mailDetailEl.innerHTML = `<div class="ops-mail-empty">请先登录网上柳州居民账号，即可查看官方邮件与领取奖励附件。</div>`;
      return;
    }
    if (mailLoading && mailItems.length === 0) {
      mailListEl.innerHTML = `<div class="ops-mail-empty">正在加载系统邮件…</div>`;
      mailDetailEl.innerHTML = `<div class="ops-mail-empty">正在连接柳州邮政服务…</div>`;
      return;
    }
    if (mailItems.length === 0) {
      mailListEl.innerHTML = `<div class="ops-mail-empty">暂无系统邮件</div>`;
      mailDetailEl.innerHTML = `<div class="ops-mail-empty">你的系统邮箱目前空空如也，活动发奖与官方通知将会送达这里。</div>`;
      return;
    }

    if (!selectedMailId || !mailItems.some((m) => m.id === selectedMailId)) {
      selectedMailId = mailItems[0].id;
    }

    mailListEl.innerHTML = mailItems
      .map((m) => {
        const active = m.id === selectedMailId;
        const showDot = !m.isRead || m.claimable;
        const tagHtml = m.hasAttachments
          ? m.isClaimed
            ? `<span class="lz-badge lz-badge-jade">已领取</span>`
            : `<span class="lz-badge lz-badge-lime">含附件</span>`
          : '';
        return `
          <button type="button" class="ops-mail-item${active ? ' active' : ''}" data-ops-mail-pick="${escapeHtml(m.id)}">
            <div class="ops-mail-item-top">
              ${showDot ? '<span class="ops-mail-dot"></span>' : ''}
              <span class="ops-mail-item-title">${escapeHtml(m.title || '系统通知')}</span>
            </div>
            <div class="ops-mail-item-sub">
              <span>${escapeHtml(m.senderName || '网上柳州运营团队')}</span>
              ${tagHtml || `<span>${escapeHtml(formatDateTime(m.createdAt).slice(5, 16))}</span>`}
            </div>
          </button>
        `;
      })
      .join('');

    const cur = mailItems.find((m) => m.id === selectedMailId) || mailItems[0];
    if (!cur) return;
    const attChips = renderAttachmentChips(cur.attachments);
    const hasAtt = Boolean(cur.hasAttachments || attChips.length > 0);
    const claiming = mailClaimingId === cur.id;
    const claimBtnHtml = hasAtt
      ? cur.isClaimed
        ? `<button type="button" class="lz-btn lz-btn-ghost" disabled>${OPS_ICON.check}<span>附件已领取</span></button>`
        : `<button type="button" class="lz-btn lz-btn-primary" data-ops-mail-claim="${escapeHtml(cur.id)}"${claiming ? ' disabled' : ''}>${OPS_ICON.gift}<span>${claiming ? '正在领取…' : '领取全部附件'}</span></button>`
      : '';

    mailDetailEl.innerHTML = `
      <div class="ops-mail-d-card">
        <div class="ops-mail-d-title">${escapeHtml(cur.title || '系统通知')}</div>
        <div class="ops-mail-d-meta">
          <span>发件人：${escapeHtml(cur.senderName || '网上柳州运营团队')}</span>
          ${cur.createdAt ? `<span>时间：${escapeHtml(formatDateTime(cur.createdAt))}</span>` : ''}
          ${cur.expiresAt > 0 ? `<span>有效期至：${escapeHtml(formatDateTime(cur.expiresAt))}</span>` : ''}
        </div>
        <div class="ops-mail-d-body">${escapeHtml(cur.body || '')}</div>
        ${
          hasAtt
            ? `
          <div class="ops-mail-att-box">
            <div class="ops-mail-att-hd">
              <span>随信奖励附件</span>
              <span class="lz-badge ${cur.isClaimed ? 'lz-badge-jade' : 'lz-badge-gold'}">${cur.isClaimed ? '已入账' : '待领取'}</span>
            </div>
            <div class="ops-mail-att-list">
              ${attChips.map((c) => `<span class="ops-mail-att-chip">${escapeHtml(c)}</span>`).join('')}
            </div>
            <div>${claimBtnHtml}</div>
          </div>
        `
            : ''
        }
      </div>
    `;
  }

  async function markMailReadIfNeeded(mail) {
    if (!mail || mail.isRead) return;
    mail.isRead = true;
    mail.readAt = Date.now();
    recomputeUnreadFromMails();
    renderMailUI();
    await opsFetchJson(`/api/client/mails/${encodeURIComponent(mail.id)}/read`, {
      method: 'POST',
      auth: true,
    });
  }

  async function loadMails() {
    if (!authClient?.isLoggedIn?.()) {
      mailItems = [];
      renderMailUI();
      return;
    }
    mailLoading = true;
    renderMailUI();
    const res = await opsFetchJson('/api/client/mails', { method: 'GET', auth: true });
    mailLoading = false;
    if (res.ok && res.data) {
      const list = Array.isArray(res.data.items)
        ? res.data.items
        : Array.isArray(res.data.mails)
          ? res.data.mails
          : [];
      mailItems = list.map((m) => ({
        ...m,
        isRead: Boolean(m.isRead || Number(m.readAt) > 0),
        isClaimed: Boolean(m.isClaimed || Number(m.claimedAt) > 0),
        hasAttachments: Boolean(m.hasAttachments || renderAttachmentChips(m.attachments).length > 0),
        claimable: Boolean((m.hasAttachments || renderAttachmentChips(m.attachments).length > 0) && !(m.isClaimed || Number(m.claimedAt) > 0)),
      }));
      recomputeUnreadFromMails();
      renderMailUI();
      const first = mailItems.find((m) => m.id === selectedMailId) || mailItems[0];
      if (first && !first.isRead) {
        void markMailReadIfNeeded(first);
      }
    } else {
      renderMailUI();
      if (res.error) getHud?.()?.toast?.(res.error, 2600);
    }
  }

  async function claimMail(mailId) {
    if (!mailId || mailClaimingId) return;
    const target = mailItems.find((m) => m.id === mailId);
    if (!target || target.isClaimed) return;
    const token = authClient?.getToken?.();
    mailClaimingId = mailId;
    renderMailUI();
    const saved = await getStore()?.flushPendingCloudSave?.();
    if (token !== authClient?.getToken?.()) return;
    if (saved?.ok === false) {
      mailClaimingId = '';
      renderMailUI();
      getHud?.()?.toast?.('进度尚未保存，请稍后再领取附件', 2800);
      return;
    }
    const res = await opsFetchJson(`/api/client/mails/${encodeURIComponent(mailId)}/claim`, {
      method: 'POST',
      auth: true,
    });
    if (token !== authClient?.getToken?.()) return;
    mailClaimingId = '';
    if (res.ok && res.data) {
      target.isClaimed = true;
      target.isRead = true;
      target.claimable = false;
      target.claimedAt = Number(res.data.claimedAt) || Date.now();
      if (res.data.profile) {
        const resNo = authClient?.getUser?.()?.residentNo || '';
        const rev = Number.isFinite(Number(res.data.saveRevision)) ? Number(res.data.saveRevision) : null;
        getStore()?.hydrateFromServer?.(res.data.profile, resNo, rev);
      }
      recomputeUnreadFromMails();
      renderMailUI();
      const granted = res.data.granted || {};
      const parts = [];
      if (Number(granted.coins) > 0) parts.push(`柳州币 +¥${Math.round(Number(granted.coins))}`);
      if (Number(granted.xp) > 0) parts.push(`经验 +${Math.round(Number(granted.xp))}`);
      if (Array.isArray(granted.vehicles) && granted.vehicles.length) parts.push(`载具 ${granted.vehicles.join('、')}`);
      if (isFeatureEnabled('o2o_coupons') && Array.isArray(granted.coupons) && granted.coupons.length) parts.push(`优惠券 ×${granted.coupons.length}`);
      getHud?.()?.toast?.(parts.length ? `附件已领取：${parts.join(' · ')}` : '邮件附件领取成功！', 3200);
    } else {
      renderMailUI();
      getHud?.()?.toast?.(res.error || '领取附件失败，请稍后重试', 2800);
    }
  }

  async function openMailInbox() {
    closeAnnouncementModal();
    closeReportModal();
    releasePointerLock();
    mailModalEl.hidden = false;
    notifyModalStateChange();
    await loadMails();
  }

  mailModalEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-ops-mail-close]')) {
      sfx()?.playUiClick?.();
      closeMailModal();
      return;
    }
    if (e.target.closest('[data-ops-mail-refresh]')) {
      sfx()?.playUiClick?.();
      void loadMails();
      return;
    }
    const pickBtn = e.target.closest('[data-ops-mail-pick]');
    if (pickBtn) {
      sfx()?.playUiClick?.();
      selectedMailId = pickBtn.dataset.opsMailPick || '';
      const found = mailItems.find((m) => m.id === selectedMailId);
      renderMailUI();
      if (found && !found.isRead) void markMailReadIfNeeded(found);
      return;
    }
    const claimBtn = e.target.closest('[data-ops-mail-claim]');
    if (claimBtn) {
      sfx()?.playUiClick?.();
      void claimMail(claimBtn.dataset.opsMailClaim || '');
    }
  });

  // ---------- DOM: Report / Bug Feedback Modal ----------
  const reportModalEl = document.createElement('div');
  reportModalEl.id = 'lz-ops-report-modal';
  reportModalEl.className = 'lz-ops-modal';
  reportModalEl.hidden = true;
  reportModalEl.innerHTML = `
    <div class="lz-ops-backdrop" data-ops-rep-close></div>
    <div class="lz-ops-shell" role="dialog" aria-modal="true" aria-label="举报与反馈">
      <header class="lz-ops-hd">
        <div class="lz-ops-hd-l">
          <div class="lz-ops-hd-ico coral">${OPS_ICON.flag}</div>
          <div>
            <div class="lz-ops-kicker">SAFETY &amp; FEEDBACK · 社区治理</div>
            <div class="lz-ops-title">玩家举报与异常反馈</div>
          </div>
        </div>
        <div class="lz-ops-hd-r">
          <button type="button" class="lz-close" data-ops-rep-close title="关闭 (Esc)">${OPS_ICON.close}</button>
        </div>
      </header>
      <form class="lz-ops-body" data-ops-rep-form novalidate>
        <div class="ops-field">
          <label><span>反馈类型</span><small>CATEGORY</small></label>
          <div class="ops-rep-cats" data-ops-rep-cats>
            ${REPORT_CATEGORIES.map((c) => `<button type="button" class="ops-rep-cat" data-ops-rep-cat="${c.id}">${c.label}</button>`).join('')}
          </div>
        </div>
        <div class="ops-field" data-ops-rep-target-wrap>
          <label for="ops-rep-target"><span>举报对象昵称（选填）</span><small>TARGET PLAYER</small></label>
          <input id="ops-rep-target" type="text" class="ops-input" maxlength="48" placeholder="输入对方昵称或编号（若为游戏 Bug 可留空）" data-ops-rep-target />
        </div>
        <div class="ops-snippet-box" data-ops-rep-snippet hidden></div>
        <div class="ops-field">
          <label for="ops-rep-reason"><span>详细说明</span><small data-ops-rep-count>0 / 500</small></label>
          <textarea id="ops-rep-reason" class="ops-textarea" maxlength="500" placeholder="请简述具体情况、复现步骤或违规行为，我们将尽快核查处理…" data-ops-rep-reason></textarea>
        </div>
        <div class="ops-ctx-strip" data-ops-rep-ctx></div>
        <div class="ops-err-box" data-ops-rep-err hidden></div>
      </form>
      <footer class="lz-ops-foot">
        <button type="button" class="lz-btn lz-btn-ghost" data-ops-rep-close>取消</button>
        <button type="button" class="lz-btn lz-btn-primary" data-ops-rep-submit>提交反馈</button>
      </footer>
    </div>
  `;
  document.body.appendChild(reportModalEl);
  const repCatsEl = reportModalEl.querySelector('[data-ops-rep-cats]');
  const repTargetInp = reportModalEl.querySelector('[data-ops-rep-target]');
  const repSnippetEl = reportModalEl.querySelector('[data-ops-rep-snippet]');
  const repReasonInp = reportModalEl.querySelector('[data-ops-rep-reason]');
  const repCountEl = reportModalEl.querySelector('[data-ops-rep-count]');
  const repCtxEl = reportModalEl.querySelector('[data-ops-rep-ctx]');
  const repErrEl = reportModalEl.querySelector('[data-ops-rep-err]');
  const repSubmitBtn = reportModalEl.querySelector('[data-ops-rep-submit]');

  let reportCategory = 'bug';
  let reportTargetUserId = '';
  let reportSnippet = '';

  function closeReportModal() {
    if (reportModalEl.hidden) return;
    reportModalEl.hidden = true;
    reportBusy = false;
    notifyModalStateChange();
  }

  function syncReportCategoryUI() {
    repCatsEl?.querySelectorAll('[data-ops-rep-cat]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.opsRepCat === reportCategory);
    });
  }

  function setReportError(msg) {
    if (!repErrEl) return;
    if (!msg) {
      repErrEl.hidden = true;
      repErrEl.textContent = '';
    } else {
      repErrEl.textContent = String(msg);
      repErrEl.hidden = false;
    }
  }

  function openReportModal(prefill = {}) {
    if (!authClient?.isLoggedIn?.()) {
      getHud?.()?.toast?.('请先登录居民账号后再提交举报或反馈', 2800);
      return;
    }
    closeAnnouncementModal();
    closeMailModal();
    releasePointerLock();
    const validCat = REPORT_CATEGORIES.some((c) => c.id === prefill?.category)
      ? prefill.category
      : prefill?.targetNick || prefill?.targetUserId
        ? 'chat'
        : 'bug';
    reportCategory = validCat;
    reportTargetUserId = String(prefill?.targetUserId || '').trim();
    reportSnippet = String(prefill?.snippet || '').trim().slice(0, 300);
    if (repTargetInp) repTargetInp.value = String(prefill?.targetNick || '').trim();
    if (repReasonInp) repReasonInp.value = String(prefill?.reason || '').trim();
    if (repCountEl && repReasonInp) repCountEl.textContent = `${repReasonInp.value.length} / 500`;
    if (repSnippetEl) {
      if (reportSnippet) {
        repSnippetEl.textContent = `关联证据：${reportSnippet}`;
        repSnippetEl.hidden = false;
      } else {
        repSnippetEl.hidden = true;
        repSnippetEl.textContent = '';
      }
    }
    const ctx = safeGetPlayerContext();
    if (repCtxEl) {
      const posTxt =
        ctx.pos && Number.isFinite(Number(ctx.pos.x))
          ? `(${Math.round(Number(ctx.pos.x))}, ${Math.round(Number(ctx.pos.y) || 0)}, ${Math.round(Number(ctx.pos.z))})`
          : '未知坐标';
      repCtxEl.textContent = `自动附带诊断：区域 ${ctx.district || '柳州城区'} · 坐标 ${posTxt} · 版本 ${getBuildVersion()}`;
    }
    setReportError('');
    syncReportCategoryUI();
    if (repSubmitBtn) {
      repSubmitBtn.disabled = false;
      repSubmitBtn.textContent = '提交反馈';
    }
    reportModalEl.hidden = false;
    notifyModalStateChange();
    requestAnimationFrame(() => repReasonInp?.focus?.());
  }

  async function submitReport() {
    if (reportBusy) return;
    if (!authClient?.isLoggedIn?.()) {
      setReportError('请先登录居民账号后再提交举报或反馈');
      return;
    }
    const reason = (repReasonInp?.value || '').trim();
    const targetNick = (repTargetInp?.value || '').trim();
    if (reason.length < 2) {
      setReportError('请至少填写 2 个字的说明内容');
      repReasonInp?.focus?.();
      return;
    }
    setReportError('');
    reportBusy = true;
    if (repSubmitBtn) {
      repSubmitBtn.disabled = true;
      repSubmitBtn.textContent = '正在提交…';
    }
    const ctx = safeGetPlayerContext();
    const res = await opsFetchJson('/api/client/report', {
      method: 'POST',
      auth: true,
      body: {
        targetUserId: reportTargetUserId,
        targetNick,
        category: reportCategory,
        reason,
        evidence: {
          snippet: reportSnippet,
          pos: ctx.pos || null,
          district: ctx.district || '',
          buildVersion: getBuildVersion(),
          quality: ctx.quality || '',
          mode: ctx.mode || '',
        },
      },
    });
    reportBusy = false;
    if (repSubmitBtn) {
      repSubmitBtn.disabled = false;
      repSubmitBtn.textContent = '提交反馈';
    }
    if (res.ok) {
      closeReportModal();
      getHud?.()?.toast?.('已提交，感谢你共同维护网上柳州社区秩序！', 3200);
    } else {
      setReportError(res.error || '提交失败，请稍后重试');
    }
  }

  repReasonInp?.addEventListener('input', () => {
    if (repCountEl) repCountEl.textContent = `${repReasonInp.value.length} / 500`;
  });
  [repTargetInp, repReasonInp].forEach((inp) => {
    inp?.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeReportModal();
        return;
      }
      e.stopPropagation();
    });
  });
  reportModalEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-ops-rep-close]')) {
      sfx()?.playUiClick?.();
      closeReportModal();
      return;
    }
    const catBtn = e.target.closest('[data-ops-rep-cat]');
    if (catBtn) {
      sfx()?.playUiClick?.();
      reportCategory = catBtn.dataset.opsRepCat || 'bug';
      syncReportCategoryUI();
      return;
    }
    if (e.target.closest('[data-ops-rep-submit]')) {
      sfx()?.playUiClick?.();
      void submitReport();
    }
  });

  // ---------- DOM: Graceful Kick / Maintenance / Ban Notice Modal ----------
  const kickModalEl = document.createElement('div');
  kickModalEl.id = 'lz-ops-kick-modal';
  kickModalEl.className = 'lz-ops-modal ops-z-result';
  kickModalEl.hidden = true;
  kickModalEl.innerHTML = `
    <div class="lz-ops-backdrop" data-ops-kick-close></div>
    <div class="lz-ops-shell compact" role="dialog" aria-modal="true" aria-label="系统提示">
      <header class="lz-ops-hd">
        <div class="lz-ops-hd-l">
          <div class="lz-ops-hd-ico coral">${OPS_ICON.alert}</div>
          <div>
            <div class="lz-ops-kicker" data-ops-kick-kicker>SYSTEM NOTICE</div>
            <div class="lz-ops-title" data-ops-kick-title>连接已断开</div>
          </div>
        </div>
        <div class="lz-ops-hd-r">
          <button type="button" class="lz-close" data-ops-kick-close title="关闭">${OPS_ICON.close}</button>
        </div>
      </header>
      <div class="lz-ops-body">
        <div class="ops-kick-card">
          <div class="ops-kick-msg" data-ops-kick-msg></div>
          <div class="ops-kick-sub" data-ops-kick-sub>你的游戏进度已自动同步保存至云端。</div>
        </div>
      </div>
      <footer class="lz-ops-foot">
        <button type="button" class="lz-btn lz-btn-primary" data-ops-kick-close>确认</button>
      </footer>
    </div>
  `;
  document.body.appendChild(kickModalEl);
  const kickKickerEl = kickModalEl.querySelector('[data-ops-kick-kicker]');
  const kickTitleEl = kickModalEl.querySelector('[data-ops-kick-title]');
  const kickMsgEl = kickModalEl.querySelector('[data-ops-kick-msg]');
  const kickSubEl = kickModalEl.querySelector('[data-ops-kick-sub]');

  function closeKickModal() {
    if (kickModalEl.hidden) return;
    kickModalEl.hidden = true;
    notifyModalStateChange();
  }

  function showKickNoticeModal({ kicker = 'SYSTEM NOTICE', title = '连接已断开', message = '', sub = '' } = {}) {
    releasePointerLock();
    if (kickKickerEl) kickKickerEl.textContent = kicker;
    if (kickTitleEl) kickTitleEl.textContent = title;
    if (kickMsgEl) kickMsgEl.textContent = message;
    if (kickSubEl) {
      kickSubEl.textContent = sub || '你的游戏进度已自动保存。';
      kickSubEl.hidden = !kickSubEl.textContent;
    }
    kickModalEl.hidden = false;
    notifyModalStateChange();
  }

  kickModalEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-ops-kick-close]')) {
      sfx()?.playUiClick?.();
      closeKickModal();
    }
  });

  // ---------- Global Esc Handler for Ops Modals ----------
  function isMailModalOpen() {
    return !mailModalEl.hidden;
  }

  function hasNonMailModalOpen() {
    return !qrLightboxEl.hidden || !annModalEl.hidden || !sponsorModalEl.hidden || !reportModalEl.hidden || !kickModalEl.hidden;
  }

  function toggleMailModal() {
    if (!mailModalEl.hidden) {
      closeMailModal();
      return false;
    }
    void openMailInbox();
    return true;
  }

  function isAnyModalOpen() {
    return !qrLightboxEl.hidden || !annModalEl.hidden || !sponsorModalEl.hidden || !mailModalEl.hidden || !reportModalEl.hidden || !kickModalEl.hidden;
  }

  function notifyModalStateChange() {
    try {
      handlers.onModalToggle?.(isAnyModalOpen());
    } catch {
      /* ignore */
    }
  }

  function closeAllModals() {
    closeQrLightbox();
    closeAnnouncementModal();
    closeSponsorModal();
    closeMailModal();
    closeReportModal();
    closeKickModal();
  }

  const onWindowKeyDown = (e) => {
    if (e.code !== 'Escape') return;
    if (!qrLightboxEl.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeQrLightbox();
    } else if (!kickModalEl.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeKickModal();
    } else if (!reportModalEl.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeReportModal();
    } else if (!sponsorModalEl.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeSponsorModal();
    } else if (!mailModalEl.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeMailModal();
    } else if (!annModalEl.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeAnnouncementModal();
    }
  };
  window.addEventListener('keydown', onWindowKeyDown, { capture: true });

  // ---------- Context & State Hydration Helpers ----------
  function safeGetPlayerContext() {
    try {
      const ctx = typeof getPlayerContext === 'function' ? getPlayerContext() : null;
      return ctx && typeof ctx === 'object' ? ctx : {};
    } catch {
      return {};
    }
  }

  function applyMaintenanceToUI() {
    const startMenu = getStartMenu?.();
    startMenu?.setMaintenanceState?.({
      enabled: state.maintenance.enabled,
      title: state.maintenance.title,
      message: state.maintenance.message,
      etaText: state.maintenance.etaText,
      whitelisted: state.whitelisted,
    });
    syncMaintenanceCountdown();
  }

  function applyRegistrationToUI() {
    getAuthModal?.()?.setRegistrationConfig?.({
      mode: state.registration.mode,
      closed: state.registration.closed,
      notice: state.registration.notice,
    });
  }

  function applyEconomyToStore() {
    getStore()?.setLiveEconomyMultipliers?.(state.economy);
  }

  function applyUnreadMailCount(count) {
    const n = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0;
    state.unreadMailCount = n;
    authClient?.setUnreadMailCount?.(n);
    getHud?.()?.setMailUnreadCount?.(n);
  }

  // 晚到的 HTTP 快照不得覆盖更新的实时开关、商户或广告。
  let catalogRevision = 0;
  let bootstrapRequest = 0;
  function applyCatalog({ ads, merchants, reset = false }) {
    const enabled = state.featureFlags.o2o_coupons === true;
    if (Array.isArray(ads)) {
      state.ads = ads.filter((c) => enabled || c?.isPlayerBooking === true).map((c) => ({ ...c }));
      handlers.onAdsUpdate?.(state.ads);
    }
    // 启动时兜底接口也可直接给场景填入门店。关停时即使快照为空也清一次场景。
    if (Array.isArray(merchants) && (reset || enabled || state.merchants.length)) {
      state.merchants = enabled ? merchants.map((m) => ({ ...m })) : [];
      if (handlers.onMerchantsUpdate) handlers.onMerchantsUpdate(state.merchants);
      else getHud?.()?.setO2OMerchantPois?.(state.merchants);
    }
  }

  function applyFeatureFlags(rawFlags, { notifyAbort = false } = {}) {
    if (!rawFlags || typeof rawFlags !== 'object') return;
    const prev = { ...state.featureFlags };
    const next = { ...DEFAULT_FEATURE_FLAGS, ...state.featureFlags };
    for (const [k, v] of Object.entries(rawFlags)) {
      if (typeof v === 'boolean') next[k] = v;
    }
    state.featureFlags = next;
    if (prev.o2o_coupons !== next.o2o_coupons) {
      getHud?.()?.setO2OEnabled?.(next.o2o_coupons);
      if (!mailModalEl.hidden) renderMailUI();
      if (!next.o2o_coupons) {
        handlers.onAbortDisabledFeature?.('o2o_coupons', { ...next });
        applyCatalog({ ads: state.ads, merchants: [], reset: true });
      }
    }
    getMultiplayerHud?.()?.setChatFlags?.({
      world: next.chat_world !== false,
      nearby: next.chat_nearby !== false,
    });
    if (notifyAbort) {
      for (const [k, v] of Object.entries(next)) {
        if (k !== 'o2o_coupons' && prev[k] !== false && v === false) {
          try {
            handlers.onAbortDisabledFeature?.(k, { ...next });
          } catch (err) {
            console.warn('[ClientOpsManager] onAbortDisabledFeature error:', err);
          }
          const lbl = FEATURE_LABELS[k] || k;
          getHud?.()?.toast?.(`「${lbl}」已进入临时维护，暂不可用`, 3200);
        }
      }
    }
  }

  function applyMaintenancePatch(rawMaint, whitelistedOpt = undefined) {
    if (rawMaint && typeof rawMaint === 'object') {
      state.maintenance = {
        enabled: Boolean(rawMaint.enabled),
        title: typeof rawMaint.title === 'string' && rawMaint.title.trim() ? rawMaint.title.trim() : '系统停服维护中',
        message:
          typeof rawMaint.message === 'string' && rawMaint.message.trim()
            ? rawMaint.message.trim()
            : '正在进行版本更新与优化，请稍后再试。',
        etaText: typeof rawMaint.etaText === 'string' ? rawMaint.etaText.trim() : '',
        scheduledAtMs: Number(rawMaint.scheduledAtMs) || 0,
        countdownEndsAtMs: Number(rawMaint.countdownEndsAtMs) || 0,
        kickTriggeredAtMs: Number(rawMaint.kickTriggeredAtMs) || 0,
      };
    }
    if (typeof whitelistedOpt === 'boolean') {
      state.whitelisted = whitelistedOpt;
    }
    applyMaintenanceToUI();
  }

  function applyOpsStateSnapshot(ops, { fromBootstrap = false, isVersionPoll = false, staleCatalog = false } = {}) {
    if (!fromBootstrap) catalogRevision++;
    if (!ops || typeof ops !== 'object') return;
    if (ops.maintenance) {
      const wl =
        typeof ops.whitelisted === 'boolean'
          ? ops.whitelisted
          : typeof ops.maintenance.whitelisted === 'boolean'
            ? ops.maintenance.whitelisted
            : undefined;
      applyMaintenancePatch(ops.maintenance, wl);
    } else if (typeof ops.whitelisted === 'boolean') {
      state.whitelisted = ops.whitelisted;
      applyMaintenanceToUI();
    }

    const ver = ops.version;
    if (ver && typeof ver === 'object') {
      const serverFallbackVer =
        typeof ops.buildVersion === 'string' && ops.buildVersion.trim() && ops.buildVersion.trim() !== 'dev'
          ? ops.buildVersion.trim()
          : '';
      state.version = {
        latestVersion:
          (typeof ver.latestVersion === 'string' && ver.latestVersion.trim())
            ? ver.latestVersion.trim()
            : serverFallbackVer,
        minVersion: typeof ver.minVersion === 'string' ? ver.minVersion.trim() : '',
        message:
          typeof ver.message === 'string' && ver.message.trim()
            ? ver.message.trim()
            : DEFAULT_VERSION_REFRESH_MSG,
        forceRefresh: Boolean(ver.forceRefresh),
      };
      checkVersionMismatch();
    } else if (typeof ops.buildVersion === 'string' && ops.buildVersion.trim() && ops.buildVersion.trim() !== 'dev') {
      state.version.latestVersion = ops.buildVersion.trim();
      checkVersionMismatch();
    }

    if (ops.sponsor && typeof ops.sponsor === 'object') {
      state.sponsor = { ...state.sponsor, ...ops.sponsor };
      applySponsorToUI();
    }

    const flags = ops.featureFlags || ops.feature_flags;
    if (!staleCatalog && flags && typeof flags === 'object') {
      applyFeatureFlags(flags, { notifyAbort: !fromBootstrap });
    }

    if (ops.registration && typeof ops.registration === 'object') {
      state.registration = {
        mode: ops.registration.mode === 'open' ? 'open' : 'invite',
        closed: Boolean(ops.registration.closed),
        notice: typeof ops.registration.notice === 'string' ? ops.registration.notice.trim() : '',
      };
      applyRegistrationToUI();
    }

    if (ops.economy && typeof ops.economy === 'object') {
      state.economy = {
        globalCoinMult: Number(ops.economy.globalCoinMult) || 1,
        globalXpMult: Number(ops.economy.globalXpMult) || 1,
        fishingRareBonusPct: Number(ops.economy.fishingRareBonusPct) || 0,
        byCategory: {
          ...DEFAULT_ECONOMY.byCategory,
          ...(ops.economy.byCategory && typeof ops.economy.byCategory === 'object' ? ops.economy.byCategory : {}),
        },
      };
      applyEconomyToStore();
    }

    const rawWd = ops.worldDirector || ops.world_director;
    const rawEnv = ops.worldEnv && typeof ops.worldEnv === 'object' ? ops.worldEnv : null;
    const wd =
      rawWd && typeof rawWd === 'object'
        ? rawEnv
          ? { ...rawWd, ...rawEnv }
          : rawWd
        : rawEnv;
    if (wd && typeof wd === 'object') {
      state.worldDirector = { ...wd };
      const mpConnected = Boolean(getMultiplayer?.()?.isConnected?.());
      const skipLiveEnvOverride = Boolean(isVersionPoll && mpConnected);
      if (!skipLiveEnvOverride) {
        try {
          handlers.onWorldDirectorUpdate?.(state.worldDirector, {
            fromBootstrap: Boolean(fromBootstrap),
            isVersionPoll: Boolean(isVersionPoll),
            mpConnected,
          });
        } catch (err) {
          console.warn('[ClientOpsManager] onWorldDirectorUpdate error:', err);
        }
      }
    }

    const fw = ops.fireworkShow || ops.firework_show;
    if (fw && typeof fw === 'object') {
      const srvNow = Number(fw.serverNowMs || ops.serverTimeMs || ops.serverNowMs || 0);
      state.fireworkShow = srvNow > 0 ? { ...fw, serverNowMs: srvNow } : { ...fw };
      try {
        handlers.onFireworkShowChange?.(state.fireworkShow, srvNow);
      } catch (err) {
        console.warn('[ClientOpsManager] onFireworkShowChange error:', err);
      }
    }

    const rawAnns = ops.announcements || ops.activeAnnouncements;
    if (Array.isArray(rawAnns)) {
      state.announcements = rawAnns.map((a) => ({ ...a }));
      state.activeMarquees = state.announcements.filter((a) => a.type === 'marquee');
    }
    if (Array.isArray(ops.activeMarquees)) {
      state.activeMarquees = ops.activeMarquees.map((a) => ({ ...a }));
    }

    const treasures = ops.treasures || ops.activeTreasures;
    if (Array.isArray(treasures)) {
      state.treasures = treasures.map((t) => ({ ...t }));
      try {
        handlers.onTreasuresUpdate?.(state.treasures);
      } catch (err) {
        console.warn('[ClientOpsManager] onTreasuresUpdate error:', err);
      }
    }

    if (!staleCatalog) {
      applyCatalog({
        ads: ops.ads || ops.campaigns || ops.activeAds,
        merchants: ops.merchants || ops.activeMerchants,
      });
    }

    const rawUnread = ops.unreadMailCount ?? ops.unreadCount;
    if (rawUnread !== undefined && Number.isFinite(Number(rawUnread))) {
      applyUnreadMailCount(Number(rawUnread));
    }

    // 同步当前账号的禁言状态
    const user = authClient?.getUser?.();
    if (user && Number(user.mutedUntil) > Date.now()) {
      getMultiplayerHud?.()?.setMutedUntil?.(Number(user.mutedUntil));
    }
  }

  async function fetchBootstrap({ isVersionPoll = false } = {}) {
    const revision = catalogRevision;
    const request = ++bootstrapRequest;
    const res = await opsFetchJson('/api/client/bootstrap', { method: 'GET', auth: true });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'bootstrap failed', state: getState() };
    }
    state.bootstrapped = true;
    applyOpsStateSnapshot(res.data, {
      fromBootstrap: true, isVersionPoll,
      staleCatalog: revision !== catalogRevision || request !== bootstrapRequest,
    });
    return { ok: true, data: res.data, state: getState() };
  }

  // ---------- Graceful Kick Handler ----------
  async function handleOpsKick(msg = {}) {
    stopMaintenanceCountdown();
    const mp = getMultiplayer?.();
    try {
      mp?.sendSaveNow?.();
      mp?.flushUnloadSave?.();
      await Promise.race([
        Promise.resolve(getStore()?.flushCloudSave?.()),
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    } catch {
      /* ignore save error on kick */
    }
    mp?.disconnect?.({ allowReconnect: false });
    closeQrLightbox();
    closeSponsorModal();
    closeAnnouncementModal();
    closeMailModal();
    closeReportModal();

    try {
      handlers.onReturnToTitle?.(msg);
    } catch (err) {
      console.warn('[ClientOpsManager] onReturnToTitle error:', err);
    }

    const code = String(msg.code || 'gm_kick');
    if (code === 'maintenance') {
      applyMaintenancePatch(
        {
          ...state.maintenance,
          enabled: true,
          title: msg.title || state.maintenance.title || '系统停服维护中',
          message: msg.message || state.maintenance.message || '服务器已进入维护阶段，请稍后再试。',
          etaText: msg.etaText || state.maintenance.etaText || '',
          countdownEndsAtMs: 0,
        },
        false
      );
      getAuthModal?.()?.showNotice?.({
        status: 503,
        code: 'maintenance',
        title: state.maintenance.title,
        message: state.maintenance.message,
        etaText: state.maintenance.etaText,
      });
      showKickNoticeModal({
        kicker: 'MAINTENANCE · 停服维护',
        title: state.maintenance.title,
        message: `${state.maintenance.message}${state.maintenance.etaText ? `\n预计恢复：${state.maintenance.etaText}` : ''}`,
        sub: '你的全部游戏进度已在离线前自动保存，感谢耐心等待！',
      });
      return;
    }

    if (code === 'banned') {
      const banReason = msg.reason || msg.message || '违反社区规范，账号已被限制登录';
      const unbanLabel = formatBanTimeLabel(msg.bannedUntil);
      getAuthModal?.()?.showNotice?.({
        status: 403,
        code: 'banned',
        reason: banReason,
        bannedUntil: msg.bannedUntil,
      });
      showKickNoticeModal({
        kicker: 'ACCOUNT SUSPENDED · 封禁通知',
        title: '账号已被限制登录',
        message: `封禁原因：${banReason}\n${unbanLabel}`,
        sub: '如有异议请联系网上柳州官方客服申诉。',
      });
      return;
    }

    showKickNoticeModal({
      kicker: 'SESSION ENDED · 离线提示',
      title: '你已离开当前联机会话',
      message: msg.reason || msg.message || '你已被管理员请离当前会话，请稍后重新进入。',
      sub: '你的游戏进度已自动同步保存至云端。',
    });
  }

  // ---------- GM Live Save Sync ----------
  async function handleGmSaveSync(msg = {}) {
    if (!authClient || typeof authClient.restoreSession !== 'function') return;
    const res = await authClient.restoreSession();
    if (res?.ok && res.profile) {
      if (msg.reason === 'coupon_redeemed' || msg.reason === 'coupon_redeem') {
        getStore()?.applyServerCoinSync?.(res.profile.coins, res.saveRevision, 'o2o:redeemed');
        getStore()?.setCoupons?.(res.profile.coupons || []);
      } else {
        getStore()?.hydrateFromServer?.(res.profile, res.user?.residentNo || '', res.saveRevision);
      }
      if (Number.isFinite(Number(res.unreadMailCount))) {
        applyUnreadMailCount(Number(res.unreadMailCount));
      }
      if (res.user) {
        getMultiplayerHud?.()?.setMutedUntil?.(Number(res.user.mutedUntil) || 0);
      }
      if (!state.featureFlags.o2o_coupons && (msg.reason === 'coupon_redeem' || msg.reason === 'coupon_redeemed')) return;
      const label =
        (msg?.reason === 'coupon_redeem' || msg?.reason === 'coupon_redeemed')
          ? '你的 O2O 优惠券已完成核销，卡包已同步'
          : msg?.mailNotify
            ? '收到官方福利同步，请查收系统邮件'
            : '服务端已更新你的市民档案，进度已实时同步';
      getHud?.()?.toast?.(label, 3400);
    }
  }

  // ---------- Bind Multiplayer WS Ops Events ----------
  function unbindMultiplayer() {
    for (const off of mpUnsubs) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
    mpUnsubs = [];
  }

  function bindMultiplayer(multiplayer) {
    unbindMultiplayer();
    if (!multiplayer || typeof multiplayer.onOpsEvent !== 'function') return;

    const add = (unsub) => {
      if (typeof unsub === 'function') mpUnsubs.push(unsub);
    };

    const existingOps = multiplayer.getOpsState?.();
    if (existingOps && typeof existingOps === 'object') {
      applyOpsStateSnapshot(existingOps, { fromBootstrap: false });
    }

    add(
      multiplayer.onOpsEvent('ops_state', (opsState) => {
        applyOpsStateSnapshot(opsState, { fromBootstrap: false });
        if (Array.isArray(opsState?.activeMarquees) && opsState.activeMarquees.length > 0) {
          const top = opsState.activeMarquees[0];
          getHud?.()?.showOpsMarquee?.({
            badge: top.badge || '全城广播',
            title: top.title || '',
            content: top.content || '',
            durationSec: Number(top.durationSec) || 14,
          });
        }
      })
    );

    add(
      multiplayer.onOpsEvent('ops_maintenance', (msg) => {
        const hadCountdown = (Number(state.maintenance.countdownEndsAtMs) || 0) > getServerNowMs();
        applyMaintenancePatch(msg);
        const nowCountdown = (Number(state.maintenance.countdownEndsAtMs) || 0) > getServerNowMs();
        if (!hadCountdown && nowCountdown) {
          getHud?.()?.toast?.('服务器即将进入停服维护，请留意顶部倒计时', 3600);
        } else if (hadCountdown && !nowCountdown && !state.maintenance.enabled) {
          getHud?.()?.toast?.('停服维护计划已取消，可继续畅游柳州', 3000);
        }
      })
    );

    add(
      multiplayer.onOpsEvent('ops_kick', (msg) => {
        void handleOpsKick(msg);
      })
    );

    add(
      multiplayer.onOpsEvent('ops_flags', (flags) => {
        catalogRevision++;
        applyFeatureFlags(flags, { notifyAbort: true });
      })
    );

    add(
      multiplayer.onOpsEvent('ops_economy', (economy) => {
        if (!economy || typeof economy !== 'object') return;
        state.economy = {
          globalCoinMult: Number(economy.globalCoinMult) || 1,
          globalXpMult: Number(economy.globalXpMult) || 1,
          fishingRareBonusPct: Number(economy.fishingRareBonusPct) || 0,
          byCategory: {
            ...DEFAULT_ECONOMY.byCategory,
            ...(economy.byCategory && typeof economy.byCategory === 'object' ? economy.byCategory : {}),
          },
        };
        applyEconomyToStore();
        const boosted =
          state.economy.globalCoinMult > 1 ||
          state.economy.globalXpMult > 1 ||
          state.economy.fishingRareBonusPct > 0;
        getHud?.()?.toast?.(
          boosted
            ? `全城福利倍率生效中：柳币 ×${state.economy.globalCoinMult} · 经验 ×${state.economy.globalXpMult}`
            : '全城收益倍率已恢复常规配置',
          3200
        );
      })
    );

    add(
      multiplayer.onOpsEvent('ops_version', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        state.version = {
          latestVersion: typeof msg.latestVersion === 'string' ? msg.latestVersion.trim() : '',
          minVersion: typeof msg.minVersion === 'string' ? msg.minVersion.trim() : '',
          message:
            typeof msg.message === 'string' && msg.message.trim()
              ? msg.message.trim()
              : DEFAULT_VERSION_REFRESH_MSG,
          forceRefresh: Boolean(msg.forceRefresh),
        };
        versionDismissedSig = '';
        checkVersionMismatch();
      })
    );

    add(
      multiplayer.onOpsEvent('ops_sponsor', (sp) => {
        if (!sp || typeof sp !== 'object') return;
        state.sponsor = { ...state.sponsor, ...sp };
        applySponsorToUI();
      })
    );

    add(
      multiplayer.onOpsEvent('ops_marquee', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        getHud?.()?.showOpsMarquee?.({
          badge: msg.badge || '全城广播',
          title: msg.title || '',
          content: msg.content || msg.text || msg.message || '',
          durationSec: Number(msg.durationSec) || 14,
        });
      })
    );

    add(
      multiplayer.onOpsEvent('ops_mail_new', (msg) => {
        applyUnreadMailCount(state.unreadMailCount + 1);
        const title = typeof msg?.title === 'string' && msg.title.trim() ? `「${msg.title.trim()}」` : '';
        getHud?.()?.toast?.(`收到新系统邮件${title}，点击右上角邮件查看`, 3400);
        if (!mailModalEl.hidden) {
          void loadMails();
        }
      })
    );

    add(
      multiplayer.onOpsEvent('gm_save_sync', (msg) => {
        void handleGmSaveSync(msg);
      })
    );

    add(
      multiplayer.onOpsEvent('ops_treasures', (treasures) => {
        state.treasures = Array.isArray(treasures) ? treasures.map((t) => ({ ...t })) : [];
        try {
          handlers.onTreasuresUpdate?.(state.treasures);
        } catch (err) {
          console.warn('[ClientOpsManager] onTreasuresUpdate error:', err);
        }
      })
    );

    add(multiplayer.onOpsEvent('ops_ads', (ads) => {
      catalogRevision++;
      applyCatalog({ ads });
    }));
    add(multiplayer.onOpsEvent('ops_merchants', (merchants) => {
      catalogRevision++;
      applyCatalog({ merchants });
    }));

    add(
      multiplayer.onOpsEvent('leaderboard_invalidated', (boardId) => {
        try {
          handlers.onLeaderboardInvalidated?.(boardId || 'all');
        } catch (err) {
          console.warn('[ClientOpsManager] onLeaderboardInvalidated error:', err);
        }
      })
    );

    add(
      multiplayer.onOpsEvent('ops_fireworks', (fw, rawMsg) => {
        if (!fw || typeof fw !== 'object') return;
        const srvNow = Number(rawMsg?.serverNowMs || fw.serverNowMs || Date.now());
        state.fireworkShow = { ...fw, serverNowMs: srvNow };
        try {
          handlers.onFireworkShowChange?.(state.fireworkShow, srvNow);
        } catch (err) {
          console.warn('[ClientOpsManager] onFireworkShowChange error:', err);
        }
      })
    );

    add(
      multiplayer.onOpsEvent('firework_cue', (cue, rawMsg) => {
        if (!cue || typeof cue !== 'object') return;
        try {
          handlers.onFireworkCue?.(cue, Number(rawMsg?.serverNowMs) || Date.now());
        } catch (err) {
          console.warn('[ClientOpsManager] onFireworkCue error:', err);
        }
      })
    );

    if (typeof multiplayer.on === 'function') {
      add(
        multiplayer.on('error', (err) => {
          if (!err || typeof err !== 'object') return;
          if (err.code === 'feature_disabled') {
            getHud?.()?.toast?.(err.msg || err.message || '该功能临时维护中', 2800);
          } else if (err.code === 'muted') {
            if (Number(err.mutedUntil) > Date.now()) {
              getMultiplayerHud?.()?.setMutedUntil?.(Number(err.mutedUntil));
            } else {
              const m = String(err.msg || '').match(/(\d+)\s*分钟/);
              if (m) {
                getMultiplayerHud?.()?.setMutedUntil?.(Date.now() + Number(m[1]) * 60000);
              }
              void authClient?.restoreSession?.().then((res) => {
                if (res?.ok && Number(res.user?.mutedUntil) > Date.now()) {
                  getMultiplayerHud?.()?.setMutedUntil?.(Number(res.user.mutedUntil));
                }
              });
            }
          } else if (err.code === 'unmuted') {
            authClient?.applyServerUserPatch?.({ mutedUntil: 0 });
            getMultiplayerHud?.()?.setMutedUntil?.(0);
            getHud?.()?.toast?.('你的禁言已解除', 2600);
          }
        })
      );
    }
  }

  // ---------- Subscribe to ProgressStore & AuthClient ----------
  function attachProgressStore(store) {
    if (storeUnsub) {
      storeUnsub();
      storeUnsub = null;
    }
    progressStoreRef = store || null;
    if (progressStoreRef && typeof progressStoreRef.onChange === 'function') {
      storeUnsub = progressStoreRef.onChange((_prof, meta) => {
        if (meta?.reason === 'staleRevisionSync') {
          getHud?.()?.toast?.('检测到服务端档案已更新，已自动同步最新进度', 3200);
        }
      });
    }
    applyEconomyToStore();
  }

  function setHandlers(patch = {}) {
    if (!patch || typeof patch !== 'object') return;
    for (const key of Object.keys(handlers)) {
      if (key in patch) handlers[key] = patch[key];
    }
  }

  if (getStore()) {
    attachProgressStore(getStore());
  }

  if (authClient && typeof authClient.onAuthChange === 'function') {
    authUnsub = authClient.onAuthChange((user, { loggedIn, reason }) => {
      if (!loggedIn || reason === 'login' || reason === 'register') {
        mailItems = [];
        selectedMailId = '';
        mailLoading = false;
        mailClaimingId = '';
        renderMailUI();
      }
      if (loggedIn && user) {
        getMultiplayerHud?.()?.setMutedUntil?.(Number(user.mutedUntil) || 0);
        if (reason === 'login' || reason === 'register') {
          void fetchBootstrap();
        }
      } else {
        getMultiplayerHud?.()?.setMutedUntil?.(0);
        applyUnreadMailCount(0);
        if (reason === 'logout') {
          state.whitelisted = false;
          applyMaintenanceToUI();
        }
      }
    });
  }

  function isFeatureEnabled(key) {
    if (!key) return true;
    return state.featureFlags[key] !== false;
  }

  function syncUiRefs() {
    applyMaintenanceToUI();
    applyRegistrationToUI();
    applyUnreadMailCount(state.unreadMailCount);
    applySponsorToUI();
    getMultiplayerHud?.()?.setChatFlags?.({
      world: state.featureFlags.chat_world !== false,
      nearby: state.featureFlags.chat_nearby !== false,
    });
    const user = authClient?.getUser?.();
    getMultiplayerHud?.()?.setMutedUntil?.(Number(user?.mutedUntil) || 0);
    getHud?.()?.setO2OEnabled?.(state.featureFlags.o2o_coupons);
    if (state.merchants.length > 0) {
      getHud?.()?.setO2OMerchantPois?.(state.merchants);
    }
    checkVersionMismatch();
  }

  function getState() {
    return {
      bootstrapped: state.bootstrapped,
      buildVersion: state.buildVersion,
      whitelisted: state.whitelisted,
      maintenance: { ...state.maintenance },
      version: { ...state.version },
      featureFlags: { ...state.featureFlags },
      registration: { ...state.registration },
      economy: {
        ...state.economy,
        byCategory: { ...state.economy.byCategory },
      },
      worldDirector: state.worldDirector ? { ...state.worldDirector } : null,
      fireworkShow: state.fireworkShow ? { ...state.fireworkShow } : null,
      announcements: state.announcements.map((a) => ({ ...a })),
      activeMarquees: state.activeMarquees.map((a) => ({ ...a })),
      treasures: state.treasures.map((t) => ({ ...t })),
      ads: state.ads.map((c) => ({ ...c })),
      merchants: state.merchants.map((m) => ({ ...m })),
      unreadMailCount: state.unreadMailCount,
    };
  }

  // 生产环境静默保底检查新版本（照顾停留在标题页未建 WS 或后台切回的旧页面）
  let lastVersionPollAt = Date.now();
  let versionPollTimer = null;
  function maybePollForNewVersion(minGapMs = VERSION_FOCUS_THROTTLE_MS) {
    if (disposed || getBuildVersion() === 'dev') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    if (now - lastVersionPollAt < minGapMs) return;
    lastVersionPollAt = now;
    void fetchBootstrap({ isVersionPoll: true }).catch(() => null);
  }
  const onDocumentVisibilityChange = () => {
    if (!document.hidden) {
      maybePollForNewVersion(VERSION_FOCUS_THROTTLE_MS);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onDocumentVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    versionPollTimer = window.setInterval(() => {
      maybePollForNewVersion(VERSION_POLL_INTERVAL_MS - 5000);
    }, VERSION_POLL_INTERVAL_MS);
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    stopMaintenanceCountdown();
    unbindMultiplayer();
    if (versionPollTimer) {
      window.clearInterval(versionPollTimer);
      versionPollTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onDocumentVisibilityChange);
    }
    if (storeUnsub) {
      storeUnsub();
      storeUnsub = null;
    }
    if (authUnsub) {
      authUnsub();
      authUnsub = null;
    }
    window.removeEventListener('keydown', onWindowKeyDown, { capture: true });
    maintBannerEl.remove();
    versionBannerEl.remove();
    annModalEl.remove();
    sponsorModalEl.remove();
    qrLightboxEl.remove();
    mailModalEl.remove();
    reportModalEl.remove();
    kickModalEl.remove();
  }

  return {
    fetchBootstrap,
    bindMultiplayer,
    attachProgressStore,
    setHandlers,
    isFeatureEnabled,
    showPendingAnnouncements,
    openAnnouncements,
    openSponsorModal,
    closeSponsorModal,
    toggleSponsorModal,
    isSponsorModalOpen,
    openQrLightbox,
    closeQrLightbox,
    isQrLightboxOpen,
    openMailInbox,
    openMailModal: openMailInbox,
    closeMailModal,
    toggleMailModal,
    isMailModalOpen,
    hasNonMailModalOpen,
    openReportModal,
    isAnyModalOpen,
    closeAllModals,
    syncUiRefs,
    getState,
    destroy,
  };
}
