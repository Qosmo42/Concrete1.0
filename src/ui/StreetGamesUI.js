// 仅保留随身弹唱。固定机台与对弈由室内电玩城管理。
function mountInlineLeaderboardLazy(opts) {
  let inner = null;
  let destroyed = false;
  let pendingRefresh = null;
  import('./LeaderboardModal.js')
    .then((mod) => {
      if (destroyed || typeof mod?.mountInlineLeaderboard !== 'function') return;
      inner = mod.mountInlineLeaderboard(opts);
      if (pendingRefresh && inner) {
        inner.refresh?.(pendingRefresh);
        pendingRefresh = null;
      }
    })
    .catch((err) => {
      console.warn('[StreetGamesUI] lazy mountInlineLeaderboard failed:', err?.message || err);
    });
  return {
    refresh(arg) {
      if (destroyed) return;
      if (inner) inner.refresh?.(arg);
      else pendingRefresh = arg || { force: true };
    },
    destroy() {
      destroyed = true;
      pendingRefresh = null;
      if (inner) {
        inner.destroy?.();
        inner = null;
      }
    },
  };
}

const STYLE_ID = 'lz-street-games-ui-style-v1';
const BUSK_PB_KEY = 'lz_sg_busk_pb_v1';

const FREE_REWARD_COOLDOWN_MS = 60_000;
const SVG = Object.freeze({
  busk: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7.5" fill="#f59e0b" stroke="#14181f"/><path d="M7.2 7.2 10 10.3l2.8-3.1M7 10.8h6M7 13h6M10 10.3v4.2" stroke="#14181f" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  bot: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="6" width="13" height="10" rx="2.5"/><path d="M10 3v3M7.5 10.5h.01M12.5 10.5h.01M7.5 13.5h5"/></svg>`,
  pvp: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="2.5"/><circle cx="13.5" cy="7" r="2.5"/><path d="M2.5 16c.5-2.6 2.3-4 4.5-4s4 1.4 4.5 4M11 12.2c.7-.2 1.6-.2 2.5-.2 2 0 3.6 1.3 4 4"/></svg>`,
  crowd: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="6.5" r="2.4"/><circle cx="4.8" cy="8" r="1.8"/><circle cx="15.2" cy="8" r="1.8"/><path d="M6 16c.4-2.4 1.9-3.6 4-3.6s3.6 1.2 4 3.6M1.8 15.8c.3-1.6 1.3-2.5 2.9-2.5M18.2 15.8c-.3-1.6-1.3-2.5-2.9-2.5"/></svg>`,
  trophy: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h8v4.5a4 4 0 0 1-8 0V4Z"/><path d="M6 5.5H3.5a2 2 0 0 0 2 3.2M14 5.5h2.5a2 2 0 0 1-2 3.2M10 12.5V16M7 16h6"/></svg>`,
  close: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>`,
});
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readLocalInt(key, fallback = 0) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalInt(key, val) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, String(Math.max(0, Math.floor(Number(val) || 0))));
    }
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// 2. 样式注入（严格复用 ui-tokens.css Token）
// ---------------------------------------------------------------------------
function ensureStreetGamesStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .lz-sg-backdrop {
      position: fixed;
      inset: 0;
      z-index: var(--lz-z-modal, 56);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: var(--lz-backdrop, rgba(16, 22, 32, 0.44));
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      font-family: var(--font-ui, sans-serif);
    }
    .lz-sg-backdrop.is-open { display: flex; }

    /* 实景半透明 HUD 贴底模式：弹唱时保留围观街坊 */
    .lz-sg-backdrop.is-live-overlay {
      background: transparent !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      align-items: flex-end;
      justify-content: center;
      padding: 10px 16px 14px;
      pointer-events: none;
    }
    .lz-sg-backdrop.is-live-overlay .lz-sg-shell {
      pointer-events: auto;
      width: min(96vw, 940px);
      max-height: 62vh;
      background: rgba(244, 246, 249, 0.80);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      box-shadow: 6px 6px 0 rgba(20, 24, 31, 0.28), 0 16px 36px rgba(15, 22, 34, 0.24);
    }
    .lz-sg-backdrop.is-live-overlay .lz-sg-header {
      padding: 9px 14px;
      background: rgba(255, 255, 255, 0.88);
    }
    .lz-sg-backdrop.is-live-overlay .lz-sg-body {
      padding: 10px 14px 12px;
      gap: 12px;
    }
    .lz-sg-backdrop.is-live-overlay .lz-sg-stage {
      background: rgba(255, 255, 255, 0.72);
      padding: 10px;
    }
    .lz-sg-backdrop.is-live-overlay .lz-sg-panel,
    .lz-sg-backdrop.is-live-overlay .lz-sg-banter {
      background: rgba(255, 255, 255, 0.84);
    }
    .lz-sg-live-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 9px;
      border-radius: 999px;
      background: #14181f;
      color: #ccf73a;
      font: 900 11px/1 var(--font-ui, sans-serif);
      letter-spacing: 0.03em;
    }
      display: grid;
      place-items: center;
      height: 50px;
      color: var(--lz-ink, #14181f);
      margin: 2px 0;
    }
      animation: lz-cm-shake 0.22s ease-in-out infinite alternate;
    }
      animation: lz-cm-pop 0.3s cubic-bezier(0.22, 1.35, 0.36, 1) forwards;
    }
      padding: 7px 12px;
      border-radius: 999px;
      background: #14181f;
      color: #ccf73a;
      border: 2px solid #14181f;
      font: 900 14px/1.1 var(--font-ui, sans-serif);
      text-align: center;
      letter-spacing: 0.08em;
    }
    @keyframes lz-cm-shake {
      from { transform: translateY(-4px) rotate(-6deg); }
      to { transform: translateY(4px) rotate(6deg); }
    }
    @keyframes lz-cm-pop {
      0% { transform: scale(0.92); }
      60% { transform: scale(1.05); }
      100% { transform: scale(1); }
    }

    .lz-sg-shell {
      position: relative;
      width: min(96vw, 960px);
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background:
        radial-gradient(ellipse 62% 38% at 58% 0%, rgba(204, 247, 58, 0.2), transparent 62%),
        var(--lz-bg, #f4f6f9);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-xl, 20px);
      box-shadow: var(--lz-shadow-lg, 8px 8px 0 rgba(20, 24, 31, 0.2), 0 24px 56px rgba(15, 22, 34, 0.2));
    }

    .lz-sg-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: var(--lz-white, #ffffff);
      border-bottom: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
    }
    .lz-sg-head-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .lz-sg-badge-ico {
      width: 38px;
      height: 38px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .lz-sg-title-wrap { min-width: 0; }
    .lz-sg-title {
      font: 900 18px/1.15 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lz-sg-sub {
      font: 700 12px/1.3 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      margin-top: 2px;
    }
    .lz-sg-head-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .lz-sg-coin-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--lz-r-pill, 999px);
      background: var(--lz-gold-bg, #fff8e6);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
      font: 900 13px/1 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
    }

    .lz-sg-tabs {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px 0;
      flex-wrap: wrap;
    }
    .lz-sg-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: var(--lz-r-sm, 9px);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 800 13px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      transition: transform 0.12s ease, background 0.12s ease;
    }
    .lz-sg-tab:hover { background: var(--lz-surface-hover, #e6ebf2); }
    .lz-sg-tab.is-active {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
      transform: translateY(-1px);
    }

    .lz-sg-body {
      padding: 16px 18px 18px;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1.38fr) minmax(250px, 0.85fr);
      gap: 16px;
      align-items: start;
    }

    .lz-sg-stage {
      background: var(--lz-white, #ffffff);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-lg, 16px);
      box-shadow: var(--lz-shadow-sm, 3px 3px 0 rgba(20, 24, 31, 0.16));
      padding: 14px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }

    .lz-sg-side {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .lz-sg-panel {
      background: var(--lz-white, #ffffff);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-lg, 16px);
      box-shadow: var(--lz-shadow-sm, 3px 3px 0 rgba(20, 24, 31, 0.16));
      padding: 12px 14px;
    }
    .lz-sg-panel-title {
      font: 900 12px/1.1 var(--font-ui, sans-serif);
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--lz-sub, #5b6675);
      margin-bottom: 9px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .lz-sg-seg {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .lz-sg-seg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 9px 10px;
      border-radius: var(--lz-r-sm, 9px);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      background: var(--lz-surface-soft, #eef2f7);
      color: var(--lz-ink, #14181f);
      font: 800 12.5px/1.1 var(--font-ui, sans-serif);
      cursor: pointer;
    }
    .lz-sg-seg-btn.is-active {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
    }

    .lz-sg-stakes {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }
    .lz-sg-stake-btn {
      padding: 8px 4px;
      border-radius: var(--lz-r-sm, 9px);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 900 12.5px/1 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    .lz-sg-stake-btn.is-active {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
    }
    .lz-sg-stake-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .lz-sg-banter {
      position: relative;
      padding: 10px 12px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-lime-soft, #f7fee0);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      font: 800 13px/1.4 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-sg-banter-speaker {
      font: 900 11px/1 var(--font-ui, sans-serif);
      color: var(--lz-jade-ink, #0c6b58);
      margin-bottom: 4px;
    }

    .lz-sg-status-bar {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-surface-soft, #eef2f7);
      border: var(--lz-stroke-sm, 1.5px) solid var(--lz-ink, #14181f);
      font: 800 13px/1.2 var(--font-ui, sans-serif);
    }
    .lz-sg-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: var(--lz-r-pill, 999px);
      border: 1.5px solid var(--lz-ink, #14181f);
      font: 800 11.5px/1 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
    }
    .lz-sg-pill.is-lime { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
    .lz-sg-pill.is-jade { background: var(--lz-jade-bg, #e6faf4); color: var(--lz-jade-ink, #0c6b58); }
    .lz-sg-pill.is-coral { background: var(--lz-coral, #ff4d5a); color: #ffffff; }
    .lz-sg-pill.is-gold { background: var(--lz-gold-bg, #fff8e6); color: var(--lz-ink, #14181f); }

    .lz-sg-canvas-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
      position: relative;
    }
    .lz-sg-canvas {
      display: block;
      max-width: 100%;
      height: auto;
      border-radius: var(--lz-r-md, 12px);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
      cursor: pointer;
      touch-action: manipulation;
    }
    .lz-sg-canvas-square {
      width: min(100%, 460px);
      aspect-ratio: 1 / 1;
    }
    .lz-sg-canvas-busk {
      width: min(100%, 500px);
      aspect-ratio: 2 / 1;
      background: transparent;
    }

    /* Busking Rhythm Lane Pads */
    .lz-bk-pads {
      width: 100%;
      max-width: 520px;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    .lz-bk-pad {
      min-height: 48px;
      padding: 10px 6px;
      border-radius: var(--lz-r-md, 12px);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
      font: 900 15px/1.1 var(--font-ui, sans-serif);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      touch-action: none;
      transition: transform 0.06s ease, background 0.06s ease;
    }
    @media (pointer: coarse) {
      .lz-bk-pad-key { display: none; }
    }
    body.lz-touch-active .lz-bk-pad-key { display: none; }
    .lz-bk-pad small {
      font: 800 11px/1 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
    }
    .lz-bk-pad.is-flash {
      transform: translate(2px, 2px);
      box-shadow: 1px 1px 0 var(--lz-ink, #14181f);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
    }

    .lz-sg-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      width: 100%;
    }
    .lz-sg-actions .lz-btn { flex: 1; min-width: 108px; }

    .lz-sg-result-banner {
      width: 100%;
      padding: 10px 14px;
      border-radius: var(--lz-r-md, 12px);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
      font: 900 14px/1.3 var(--font-ui, sans-serif);
      text-align: center;
    }
    .lz-sg-result-banner.is-loss {
      background: #ffe9ec;
      color: #9f1239;
    }
    .lz-sg-result-banner.is-draw {
      background: var(--lz-surface-soft, #eef2f7);
      color: var(--lz-ink, #14181f);
    }

    .lz-sg-table-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 150px;
      overflow-y: auto;
    }
    .lz-sg-table-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border-radius: var(--lz-r-sm, 9px);
      border: 1.5px solid var(--lz-ink, #14181f);
      background: var(--lz-surface-soft, #eef2f7);
      font: 800 12px/1.2 var(--font-ui, sans-serif);
    }
    .lz-sg-tip-toast {
      width: 100%;
      padding: 8px 12px;
      border-radius: var(--lz-r-sm, 9px);
      background: var(--lz-gold-bg, #fff8e6);
      border: 2px solid var(--lz-ink, #14181f);
      color: var(--lz-ink, #14181f);
      font: 900 12.5px/1.3 var(--font-ui, sans-serif);
      text-align: center;
    }
    .lz-sg-metric-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }
    .lz-sg-metric {
      padding: 8px 10px;
      border-radius: var(--lz-r-sm, 9px);
      background: var(--lz-surface-soft, #eef2f7);
      border: 1.5px solid var(--lz-border-soft, #cbd5e1);
    }
    .lz-sg-metric small {
      display: block;
      font: 800 11px/1.1 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
    }
    .lz-sg-metric b {
      display: block;
      margin-top: 3px;
      font: 900 16px/1.1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
    }
    .lz-sg-lb-slot {
      width: 100%;
    }
    .lz-sc-stake-banner {
      width: 100%;
      padding: 10px 14px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font: 900 13.5px/1.25 var(--font-ui, sans-serif);
    }
    .lz-sc-stake-chip {
      padding: 3px 9px;
      border-radius: var(--lz-r-pill, 999px);
      background: var(--lz-ink, #14181f);
      color: var(--lz-lime, #ccf73a);
      font: 900 11px/1.2 var(--font-ui, sans-serif);
      letter-spacing: 0.03em;
      white-space: nowrap;
    }
    .lz-sc-players {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .lz-sc-player-card {
      padding: 9px 10px;
      border-radius: var(--lz-r-md, 12px);
      border: 2px solid var(--lz-border-soft, #cbd5e1);
      background: var(--lz-surface-soft, #eef2f7);
      display: flex;
      flex-direction: column;
      gap: 4px;
      transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
    }
    .lz-sc-player-card.is-turn {
      background: var(--lz-lime-soft, #f7fee0);
      border-color: var(--lz-ink, #14181f);
      box-shadow: 2.5px 2.5px 0 var(--lz-ink, #14181f);
    }
    .lz-sc-player-role {
      font: 900 11px/1 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }
    .lz-sc-player-name {
      font: 900 13.5px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lz-sc-resign-confirm {
      padding: 10px 12px;
      border-radius: var(--lz-r-md, 12px);
      background: #fff1f2;
      border: 2px solid #ff4d5a;
      color: #9f1239;
      font: 800 12.5px/1.4 var(--font-ui, sans-serif);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .lz-sc-resign-confirm-btns {
      display: flex;
      gap: 8px;
    }
    .lz-sc-btn-danger {
      flex: 1;
      padding: 8px 10px;
      border-radius: var(--lz-r-sm, 9px);
      border: 2px solid var(--lz-ink, #14181f);
      background: #ff4d5a;
      color: #ffffff;
      font: 900 12.5px/1 var(--font-ui, sans-serif);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
      cursor: pointer;
    }
    .lz-sc-btn-danger:hover { filter: brightness(1.06); }
    .lz-sc-settle-card {
      width: 100%;
      padding: 13px 15px;
      border-radius: var(--lz-r-md, 12px);
      border: 2.5px solid var(--lz-ink, #14181f);
      box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      display: flex;
      flex-direction: column;
      gap: 6px;
      text-align: center;
    }
    .lz-sc-settle-card.is-loss {
      background: #ffe9ec;
      color: #9f1239;
    }
    .lz-sc-settle-card.is-draw {
      background: var(--lz-surface-soft, #eef2f7);
      color: var(--lz-ink, #14181f);
    }
    .lz-sc-settle-title {
      font: 900 17px/1.2 var(--font-ui, sans-serif);
    }
    .lz-sc-settle-detail {
      font: 800 13px/1.35 var(--font-ui, sans-serif);
    }

    /* Responsive layout rules placed last so they cleanly override base component styles */
    @media (max-width: 780px) and (orientation: portrait) {
      .lz-sg-backdrop { padding: 8px; box-sizing: border-box; }
      .lz-sg-shell {
        width: 100%;
        max-height: calc(100% - 12px);
        max-height: calc(100dvh - 16px);
      }
      .lz-sg-header { padding: 8px 12px; gap: 8px; }
      .lz-sg-badge-ico { width: 32px; height: 32px; border-radius: 9px; }
      .lz-sg-title { font-size: 15.5px; }
      .lz-sg-sub { display: none; }
      .lz-sg-coin-pill { padding: 4px 10px; font-size: 12px; }
      .lz-sg-tabs { padding: 6px 10px 0; gap: 6px; }
      .lz-sg-tab { padding: 6px 10px; font-size: 12px; }
      .lz-sg-body {
        grid-template-columns: 1fr;
        padding: 8px 10px 10px;
        gap: 8px;
      }
      .lz-sg-stage { padding: 8px 10px; gap: 7px; }
      .lz-sg-side { gap: 7px; }
      .lz-sg-panel { padding: 8px 10px; }
      .lz-sg-panel-title { margin-bottom: 5px; font-size: 11px; }
      .lz-sg-banter { padding: 7px 10px; font-size: 12px; }
      .lz-sg-seg-btn { padding: 6px 8px; font-size: 12px; }
      .lz-sg-stake-btn { padding: 6px 4px; font-size: 12px; }
      .lz-sg-backdrop.is-live-overlay { padding: 6px 8px 8px; }
      .lz-sg-backdrop.is-live-overlay .lz-sg-shell { width: 100%; max-height: 82dvh; }
      .lz-sg-backdrop.is-live-overlay .lz-sg-actions { order: -1; }
    }
    @media (max-height: 560px) and (orientation: landscape) {
      .lz-sg-backdrop { padding: 6px; box-sizing: border-box; }
      .lz-sg-backdrop.is-live-overlay { padding: 4px 8px 6px; align-items: flex-end; }
      .lz-sg-shell {
        width: min(98vw, 960px);
        max-height: calc(100% - 8px);
        max-height: calc(100dvh - 10px);
      }
      .lz-sg-backdrop.is-live-overlay .lz-sg-shell {
        width: min(98vw, 940px);
        max-height: 94%;
        max-height: 94dvh;
      }
      .lz-sg-header { padding: 5px 10px; gap: 8px; }
      .lz-sg-badge-ico { width: 28px; height: 28px; border-radius: 8px; }
      .lz-sg-title { font-size: 14px; }
      .lz-sg-sub { display: none; }
      .lz-sg-coin-pill { padding: 4px 9px; font-size: 11.5px; }
      .lz-sg-tabs { padding: 4px 10px 0; gap: 6px; }
      .lz-sg-tab { padding: 5px 10px; font-size: 11.5px; }
      .lz-sg-body {
        grid-template-columns: minmax(0, 1.35fr) minmax(210px, 0.85fr);
        padding: 6px 10px 8px;
        gap: 8px;
        align-items: start;
      }
      .lz-sg-stage { padding: 6px 8px; gap: 5px; }
      .lz-sg-status-bar { padding: 4px 8px; font-size: 11px; }
      .lz-sg-side { gap: 6px; }
      .lz-sg-panel { padding: 6px 9px; }
      .lz-sg-panel-title { margin-bottom: 5px; font-size: 11px; }
      .lz-sg-banter { padding: 6px 8px; font-size: 11.5px; }
      .lz-sg-actions { order: -1; }
      .lz-sg-actions .lz-btn { padding: 7px 10px; font-size: 12.5px; }
      .lz-sg-canvas-busk { max-height: clamp(86px, calc(100dvh - 180px), 178px); width: auto; max-width: 100%; }
      .lz-sg-canvas-square { max-height: clamp(160px, calc(100dvh - 115px), 330px); width: auto; max-width: 100%; }
      .lz-bk-pads { gap: 6px; }
      .lz-bk-pad { padding: 6px 4px; min-height: 48px; font-size: 13px; }
    }
    @media (max-width: 480px) {
    }
  `;
  document.head.appendChild(style);
}

export const BUSK_SONGS = Object.freeze([
  Object.freeze({
    id: 'liujiang_breeze',
    name: '《柳江晚风》',
    tag: '轻松民谣 · 96 BPM',
    bpm: 96,
    durationSec: 28,
    baseReward: 52,
    climaxStartFrac: 0.56,
    climaxEndFrac: 0.88,
    chordRoots: [130.81, 196.0, 220.0, 174.61], // C3 - G3 - A3 - F3
    laneFreqs: [261.63, 293.66, 329.63, 392.0], // C4, D4, E4, G4
    melodyNotes: [329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63, 293.66],
    // 严格 4/4 节拍步进（0.5 / 1.0 / 1.5 / 2.0 拍），0 越拍飘移；支持长按延音音符
    phrase: [
      { lane: 0, step: 1.0 },
      { lane: 2, step: 1.0 },
      { lane: 1, step: 1.0 },
      { lane: 3, step: 1.0, hold: 1.0 },
      { lane: 2, step: 1.0 },
      { lane: 1, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 0, step: 2.0, hold: 1.0 },
    ],
  }),
  Object.freeze({
    id: 'bauhinia_spring',
    name: '《紫荆花开满城中》',
    tag: '明快流行 · 108 BPM',
    bpm: 108,
    durationSec: 30,
    baseReward: 64,
    climaxStartFrac: 0.54,
    climaxEndFrac: 0.88,
    chordRoots: [196.0, 146.83, 164.81, 130.81], // G3 - D3 - E3 - C3
    laneFreqs: [293.66, 329.63, 392.0, 440.0], // D4, E4, G4, A4
    melodyNotes: [392.0, 440.0, 493.88, 587.33, 523.25, 493.88, 440.0, 392.0],
    phrase: [
      { lane: 0, step: 1.0 },
      { lane: 1, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 1.0 },
      { lane: 3, step: 1.0, hold: 1.0 },
      { lane: 2, step: 0.5 },
      { lane: 1, step: 0.5 },
      { lane: 0, step: 1.0 },
      { lane: 1, step: 1.0 },
      { lane: 2, step: 1.0, hold: 1.0 },
    ],
  }),
  Object.freeze({
    id: 'yaobu_moonlight',
    name: '《窑埠月下鼓楼》',
    tag: '国风五声 · 104 BPM',
    bpm: 104,
    durationSec: 30,
    baseReward: 70,
    climaxStartFrac: 0.52,
    climaxEndFrac: 0.86,
    chordRoots: [146.83, 220.0, 196.0, 164.81], // D3 - A3 - G3 - E3
    laneFreqs: [293.66, 329.63, 369.99, 440.0], // D4, E4, F#4, A4
    melodyNotes: [440.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0, 369.99],
    phrase: [
      { lane: 3, step: 1.0, hold: 1.0 },
      { lane: 2, step: 0.5 },
      { lane: 1, step: 0.5 },
      { lane: 0, step: 1.0 },
      { lane: 2, step: 1.0 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 1, step: 1.0 },
      { lane: 0, step: 1.0, hold: 1.0 },
      { lane: 1, step: 1.0 },
    ],
  }),
  Object.freeze({
    id: 'fengqing_night',
    name: '《夜游风情港》',
    tag: '城市放克 · 120 BPM',
    bpm: 120,
    durationSec: 32,
    baseReward: 78,
    climaxStartFrac: 0.5,
    climaxEndFrac: 0.88,
    chordRoots: [220.0, 174.61, 130.81, 196.0], // Am - F - C - G
    laneFreqs: [329.63, 392.0, 440.0, 523.25], // E4, G4, A4, C5
    melodyNotes: [523.25, 440.0, 392.0, 523.25, 587.33, 659.25, 587.33, 440.0],
    phrase: [
      { lane: 0, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 3, step: 1.0 },
      { lane: 1, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 0, step: 1.0, hold: 1.0 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 1, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 1.0 },
      { lane: 1, step: 1.0 },
    ],
  }),
  Object.freeze({
    id: 'wenhui_synthwave',
    name: '《文惠双拱霓虹》',
    tag: '霓虹浪潮 · 126 BPM',
    bpm: 126,
    durationSec: 32,
    baseReward: 88,
    climaxStartFrac: 0.5,
    climaxEndFrac: 0.9,
    chordRoots: [174.61, 196.0, 164.81, 220.0], // F - G - Em - Am
    laneFreqs: [349.23, 392.0, 440.0, 523.25], // F4, G4, A4, C5
    melodyNotes: [523.25, 587.33, 659.25, 698.46, 659.25, 587.33, 523.25, 440.0],
    phrase: [
      { lane: 0, step: 0.5 },
      { lane: 1, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 1.0, hold: 1.0 },
      { lane: 1, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 0, step: 0.5 },
      { lane: 1, step: 1.0 },
      { lane: 3, step: 1.0, hold: 1.0 },
      { lane: 2, step: 1.0 },
    ],
  }),
  Object.freeze({
    id: 'longcheng_encore',
    name: '《龙城摇滚安可》',
    tag: '燃情返场 · 136 BPM',
    bpm: 136,
    durationSec: 34,
    baseReward: 98,
    climaxStartFrac: 0.46,
    climaxEndFrac: 0.92,
    chordRoots: [164.81, 130.81, 196.0, 146.83], // Em - C - G - D
    laneFreqs: [329.63, 392.0, 493.88, 587.33], // E4, G4, B4, D5
    melodyNotes: [659.25, 587.33, 493.88, 587.33, 659.25, 783.99, 659.25, 587.33],
    phrase: [
      { lane: 0, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 1, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 1, step: 1.0, hold: 1.0 },
      { lane: 0, step: 0.5 },
      { lane: 1, step: 0.5 },
      { lane: 2, step: 0.5 },
      { lane: 3, step: 0.5 },
      { lane: 2, step: 1.0 },
      { lane: 3, step: 1.0, hold: 1.0 },
    ],
  }),
]);

/**
 * 严格 4/4 拍表生成（所有音符严格落在 0.5 拍整数倍网格上，零 0.75 拍飘移；包含长按延音条与高潮 Fever 段）
 */
export function buildBuskChart(song) {
  const out = [];
  const beatSec = 60 / (Number(song?.bpm) || 100);
  const durationSec = Number(song?.durationSec) || 28;
  const climaxStart = durationSec * (Number(song?.climaxStartFrac) || 0.55);
  const climaxEnd = durationSec * (Number(song?.climaxEndFrac) || 0.88);
  const phrase = Array.isArray(song?.phrase) && song.phrase.length > 0 ? song.phrase : [{ lane: 0, step: 1.0 }];
  const melody = Array.isArray(song?.melodyNotes) ? song.melodyNotes : [329.63, 392.0, 440.0, 523.25];
  const laneFreqs = Array.isArray(song?.laneFreqs) ? song.laneFreqs : [261.63, 293.66, 329.63, 392.0];

  // 从第 4 拍（完整 1 小节前奏）起拍，确保首音与鼓点第 1 拍 100% 同频对齐
  let beatPos = 4.0;
  let idx = 0;
  while (beatPos * beatSec < durationSec - 1.5) {
    const item = phrase[idx % phrase.length];
    const lane = Math.max(0, Math.min(3, Number(item.lane) || 0));
    const t = beatPos * beatSec;
    const isClimax = t >= climaxStart && t <= climaxEnd;
    const holdBeats = item.hold ? Math.min(item.hold, Math.max(0.5, item.step)) : 0;
    const holdDur = holdBeats > 0 ? holdBeats * beatSec * 0.86 : 0;
    out.push({
      beat: beatPos,
      time: t,
      lane,
      holdDur,
      holdProgress: 0,
      holding: false,
      holdCompleted: false,
      isClimax,
      freq: melody[idx % melody.length] || laneFreqs[lane],
      hit: false,
      missed: false,
    });
    // 高潮段在原本 1 拍空隙保留严整 0.5/1.0 拍步进
    const stepBeats = Math.round((Number(item.step) || 1.0) * 2) / 2;
    beatPos += Math.max(0.5, stepBeats);
    idx++;
  }
  return out;
}

function createGuitarSynth() {
  let ctx = null;
  let ownsCtx = false;
  function getCtx() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      // 优先复用全局 AudioContext，避免新建第二个上下文逼近 iOS AudioContext 上限
      const sharedCtx =
        window.__LZ_SOUND__?.getAudioContext?.() ||
        window.__LZ_AUDIO_CTX__ ||
        null;
      if (sharedCtx && sharedCtx.state !== 'closed') {
        ctx = sharedCtx;
        ownsCtx = false;
      } else {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        try {
          ctx = new Ctor();
          ownsCtx = true;
        } catch {
          return null;
        }
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function pluck(freq = 329.63, gainLevel = 0.14, bright = true, timbre = 'acoustic', withHoloStage = false) {
    const ac = getCtx();
    if (!ac) return;
    try {
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const osc2 = ac.createOscillator();
      const filter = ac.createBiquadFilter();
      const gain = ac.createGain();
      let lfo = null;
      let lfoGain = null;
      let holoOsc = null;
      let holoGain = null;

      if (timbre === 'electric_guitar') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(freq * 1.498, now); // Power-fifth crunch
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(bright ? 1850 : 980, now);
        filter.Q.setValueAtTime(1.8, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(gainLevel * 1.05, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);
      } else if (timbre === 'jazz_sax') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 0.5, now);
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(freq, now);
        lfo = ac.createOscillator();
        lfoGain = ac.createGain();
        lfo.frequency.setValueAtTime(5.4, now);
        lfoGain.gain.setValueAtTime(3.6, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start(now);
        lfo.stop(now + 0.68);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(bright ? 1550 : 880, now);
        filter.Q.setValueAtTime(2.2, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(gainLevel * 0.95, now + 0.055);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 2, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(bright ? 2400 : 1200, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.42);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(gainLevel, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.52);
      }

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);

      if (withHoloStage && bright) {
        holoOsc = ac.createOscillator();
        holoGain = ac.createGain();
        holoOsc.type = 'sine';
        holoOsc.frequency.setValueAtTime(freq * 1.25, now);
        holoGain.gain.setValueAtTime(0.001, now);
        holoGain.gain.linearRampToValueAtTime(gainLevel * 0.36, now + 0.03);
        holoGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.58);
        holoOsc.connect(holoGain);
        holoGain.connect(ac.destination);
        holoOsc.start(now);
        holoOsc.stop(now + 0.6);
      }

      const stopAt = timbre === 'jazz_sax' ? now + 0.68 : timbre === 'electric_guitar' ? now + 0.64 : now + 0.55;
      osc.onended = () => {
        try {
          osc.disconnect();
          osc2.disconnect();
          filter.disconnect();
          gain.disconnect();
          if (lfo) lfo.disconnect();
          if (lfoGain) lfoGain.disconnect();
          if (holoOsc) holoOsc.disconnect();
          if (holoGain) holoGain.disconnect();
        } catch {
          // ignore
        }
      };

      osc.start(now);
      osc2.start(now);
      osc.stop(stopAt);
      osc2.stop(stopAt);
    } catch {
      /* ignore Web Audio restrictions */
    }
  }

  function beatKick(accent = false) {
    const ac = getCtx();
    if (!ac) return;
    try {
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(accent ? 115 : 88, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      gain.gain.setValueAtTime(accent ? 0.09 : 0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      osc.start(now);
      osc.stop(now + 0.12);
    } catch {
      /* ignore */
    }
  }

  function playBackingBeat(beatInBar = 0, chordRootHz = 130.81, timbre = 'acoustic', isClimax = false) {
    const ac = getCtx();
    if (!ac) return;
    try {
      const now = ac.currentTime;
      // 1) 4/4 底鼓（第 1、3 拍）+ 军鼓/拍手（第 2、4 拍）
      if (beatInBar === 0 || beatInBar === 2) {
        beatKick(beatInBar === 0);
      } else {
        // 轻脆军鼓拍点
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
        g.gain.setValueAtTime(isClimax ? 0.065 : 0.042, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(g);
        g.connect(ac.destination);
        osc.onended = () => {
          try {
            osc.disconnect();
            g.disconnect();
          } catch {
            /* ignore */
          }
        };
        osc.start(now);
        osc.stop(now + 0.09);
      }

      // 2) 和弦贝斯 + 扫弦伴奏（第 1 拍重和弦，第 3 拍高潮补和弦）
      if (beatInBar === 0 || (isClimax && beatInBar === 2)) {
        const chordRatios = beatInBar === 0 ? [1.0, 1.5, 2.0] : [1.25, 1.5];
        for (let ci = 0; ci < chordRatios.length; ci++) {
          const osc = ac.createOscillator();
          const filter = ac.createBiquadFilter();
          const g = ac.createGain();
          osc.type = timbre === 'electric_guitar' ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(chordRootHz * chordRatios[ci], now + ci * 0.015);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(isClimax ? 960 : 680, now);
          const peak = (isClimax ? 0.042 : 0.032) / (ci === 0 ? 1 : 1.35);
          g.gain.setValueAtTime(0.001, now + ci * 0.015);
          g.gain.linearRampToValueAtTime(peak, now + ci * 0.015 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
          osc.connect(filter);
          filter.connect(g);
          g.connect(ac.destination);
          osc.onended = () => {
            try {
              osc.disconnect();
              filter.disconnect();
              g.disconnect();
            } catch {
              /* ignore */
            }
          };
          osc.start(now + ci * 0.015);
          osc.stop(now + 0.45);
        }
      }
    } catch {
      /* ignore */
    }
  }

  function suspend() {
    if (ctx && ownsCtx && ctx.state === 'running') {
      try {
        ctx.suspend().catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }

  function dispose() {
    if (ctx) {
      if (ownsCtx) {
        try {
          ctx.close();
        } catch {
          /* ignore */
        }
      }
      ctx = null;
      ownsCtx = false;
    }
  }

  return {
    pluck,
    beatKick,
    playBackingBeat,
    suspend,
    dispose,
  };
}

// ---------------------------------------------------------------------------
// 7. 主 UI 工厂：createStreetGamesUI
// ---------------------------------------------------------------------------
export function createStreetGamesUI({
  onAwardCoins = () => {},
  onSpendCoins = () => ({ ok: true }),
  getCoins = () => 0,
  buskingGearCatalog = [],
  getBuskingGearState = () => ({ owned: [], activeInstrumentId: '', activeStageId: '' }),
  buyBuskingGear = () => ({ ok: false, error: '暂未接入演艺器材商店' }),
  equipBuskingGear = () => ({ ok: false }),
  getBuskingTipCapStatus = () => ({ dailyReceived: 0, dailyReceiveCap: 500, pairDailyCap: 100, pairCooldownSec: 60 }),
  onBuskStateChange = () => {},
  getCrowdCount = () => 0,
  onClose = () => {},
  sound = null,
  hud = null,
  leaderboardClient = null,
  onOpenLeaderboard = null,
  getLuckBuffMult = null,
  onBuskBeat = () => {},
  onGameComplete = () => {},
} = {}) {
  let lbClient = leaderboardClient;
  let openLeaderboardCb = onOpenLeaderboard;
  let luckGetter = typeof getLuckBuffMult === 'function' ? getLuckBuffMult : null;
  function getEffectiveLuckMult() {
    try {
      const v = Number(luckGetter?.());
      return Number.isFinite(v) && v > 1 ? v : 1;
    } catch {
      return 1;
    }
  }
  let disposed = false;
  let open = false;
  let currentVenue = null; // { id, type, name, shortName, ... }
  let activeGame = null;
  let activeCleanup = null;
  let activeNetHandler = null;
  let activeTipHandler = null;
  // 免费局奖励冷却记录（防刷币但保持爽感）
  const lastFreeRewardAt = {
    busking: 0,
  };

  let backdropEl = null;
  let shellEl = null;
  let headerIconEl = null;
  let headerTitleEl = null;
  let headerSubEl = null;
  let coinValEl = null;
  let tabsEl = null;
  let bodyEl = null;

  const guitarSynth = createGuitarSynth();

  function refreshCoinDisplay() {
    if (!coinValEl) return;
    const c = getCoins();
    coinValEl.textContent = c >= 900000000 ? '∞' : `¥${c}`;
  }

  function computeFreeReward(kind, fullAmt, reducedAmt) {
    const now = Date.now();
    const last = lastFreeRewardAt[kind] || 0;
    if (now - last >= FREE_REWARD_COOLDOWN_MS) {
      lastFreeRewardAt[kind] = now;
      return { amount: fullAmt, cooled: false };
    }
    return { amount: reducedAmt, cooled: true };
  }

  function ensureDom() {
    if (typeof document === 'undefined' || !document.body) return false;
    ensureStreetGamesStyles();
    if (backdropEl) return true;

    backdropEl = document.createElement('div');
    backdropEl.className = 'lz-sg-backdrop';
    backdropEl.dataset.sgModal = 'root';
    backdropEl.innerHTML = `
      <div class="lz-sg-shell" role="dialog" aria-modal="true" data-sg-shell>
        <div class="lz-sg-header">
          <div class="lz-sg-head-left">
            <div class="lz-sg-badge-ico" data-sg-ico></div>
            <div class="lz-sg-title-wrap">
              <div class="lz-sg-title" data-sg-title>柳州街头弹唱</div>
              <div class="lz-sg-sub" data-sg-sub>选一首歌，跟着节拍演奏</div>
            </div>
          </div>
          <div class="lz-sg-head-right">
            <div class="lz-sg-coin-pill">${SVG.coin}<span data-sg-coins>¥0</span></div>
            <button type="button" class="lz-close" data-sg-close title="关闭（Esc）">${SVG.close}</button>
          </div>
        </div>
        <div class="lz-sg-tabs" data-sg-tabs></div>
        <div class="lz-sg-body" data-sg-body></div>
      </div>
    `;
    document.body.appendChild(backdropEl);
    shellEl = backdropEl.querySelector('[data-sg-shell]');
    headerIconEl = backdropEl.querySelector('[data-sg-ico]');
    headerTitleEl = backdropEl.querySelector('[data-sg-title]');
    headerSubEl = backdropEl.querySelector('[data-sg-sub]');
    coinValEl = backdropEl.querySelector('[data-sg-coins]');
    tabsEl = backdropEl.querySelector('[data-sg-tabs]');
    bodyEl = backdropEl.querySelector('[data-sg-body]');

    backdropEl.querySelector('[data-sg-close]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      close();
    });
    backdropEl.addEventListener('click', (e) => {
      if (e.target === backdropEl) {
        sound?.playUiClick?.();
        close();
      }
    });
    return true;
  }

  function cleanupCurrentGame() {
    if (typeof activeCleanup === 'function') {
      try {
        activeCleanup();
      } catch (err) {
        console.warn('[StreetGamesUI] cleanup error:', err);
      }
    }
    activeCleanup = null;
    activeNetHandler = null;
    activeTipHandler = null;
  }

  function mountBusking() {
    activeGame = 'busking';
    let songIdx = 0;
    let phase = 'ready'; // 'ready' | 'playing' | 'summary'
    let elapsed = 0;
    let notes = [];
    let score = 0;
    let combo = 0;
    let maxCombo = 0;
    let perfects = 0;
    let goods = 0;
    let misses = 0;
    let tipsReceived = 0;
    let lastBeatIdx = -1;
    let feverActive = false;
    const isTouchBusk = Boolean(
      typeof document !== 'undefined' &&
        (document.body?.classList?.contains('lz-touch-active') ||
          (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches))
    );
    let judgeText = isTouchBusk ? '点击下方 4 弦弹唱 · 长按音条持续扫弦！' : '按 D / F / J / K 弹唱 · 长按音条持续扫弦！';
    let judgeColor = '#14181f';
    let rafId = null;
    let lastTs = 0;
    let crowdSnapshot = 0;
    let bestScore = readLocalInt(BUSK_PB_KEY, 0);

    const LANE_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
    const LANE_LABELS = ['D', 'F', 'J', 'K'];
    const LANE_NAMES = ['宫', '商', '角', '徵'];
    const LANE_COLORS = ['#ff4d5a', '#f59e0b', '#00b894', '#ccf73a'];
    const heldLanes = [false, false, false, false];
    const eqBars = [0.2, 0.35, 0.25, 0.4, 0.3, 0.45, 0.25, 0.35];

    function getActiveGearMeta() {
      const st = getBuskingGearState() || { owned: [], activeInstrumentId: '', activeStageId: '' };
      const instDef = buskingGearCatalog.find((g) => g.id === st.activeInstrumentId) || null;
      const stageDef = buskingGearCatalog.find((g) => g.id === st.activeStageId) || null;
      const timbre = instDef?.soundStyle || 'acoustic';
      const hasHoloStage = Boolean(stageDef && stageDef.id === 'busk_holo_stage');
      const instMult = Number(instDef?.tipMult) || 1.0;
      const stageMult = Number(stageDef?.tipMult) || 1.0;
      const combinedMult =
        instMult > 1 && stageMult > 1
          ? Number((Math.max(instMult, stageMult) + 0.35).toFixed(2))
          : Number(Math.max(instMult, stageMult).toFixed(2));
      const label = instDef?.name || '原声民谣吉他';
      return { state: st, instDef, stageDef, timbre, hasHoloStage, combinedMult, label };
    }

    bodyEl.innerHTML = `
      <div class="lz-sg-stage">
        <div class="lz-sg-status-bar">
          <span data-bk-judge>${escapeHtml(judgeText)}</span>
          <span style="display:inline-flex;gap:6px;align-items:center">
            <span class="lz-sg-pill is-coral" data-bk-fever style="display:none">FEVER ×1.5</span>
            <span class="lz-sg-pill is-lime" data-bk-combo>0 连击</span>
          </span>
        </div>
        <div class="lz-sg-canvas-wrap" style="background:transparent">
          <canvas class="lz-sg-canvas lz-sg-canvas-busk" data-bk-canvas width="500" height="250"></canvas>
        </div>
        <div class="lz-bk-pads" data-bk-pads>
          ${LANE_LABELS.map(
            (k, i) =>
              `<button type="button" class="lz-bk-pad" data-bk-lane="${i}"><span class="lz-bk-pad-key">${k}</span><span>${LANE_NAMES[i]}弦</span></button>`
          ).join('')}
        </div>
        <div data-bk-tip-wrap style="width:100%"></div>
        <div data-bk-result style="width:100%"></div>
      </div>
      <div class="lz-sg-side">
        <div class="lz-sg-panel">
          <div class="lz-sg-panel-title"><span>6 首柳州 Live 曲单</span><span class="lz-sg-pill is-jade" data-bk-timbre-pill>原声民谣</span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px" data-bk-songs>
            ${BUSK_SONGS.map(
              (s, i) =>
                `<button type="button" class="lz-sg-seg-btn${i === songIdx ? ' is-active' : ''}" style="flex-direction:column;align-items:flex-start;padding:6px 8px;gap:2px" data-bk-song="${i}"><span style="font-size:11.5px">${escapeHtml(s.name)}</span><small style="opacity:0.72;font-size:10px">${escapeHtml(s.tag)}</small></button>`
            ).join('')}
          </div>
        </div>
        <div class="lz-sg-panel" data-bk-gear-panel>
          <div class="lz-sg-panel-title"><span>高阶乐器与 Live 舞台</span><span class="lz-sg-pill is-lime" data-bk-mult-pill>收益 ×1.00</span></div>
          <div style="display:flex;flex-direction:column;gap:5px" data-bk-gear-list></div>
        </div>
        <div class="lz-sg-panel">
          <div class="lz-sg-panel-title"><span>现场人气与打赏</span></div>
          <div class="lz-sg-metric-grid">
            <div class="lz-sg-metric"><small>演出得分</small><b data-bk-score>0</b></div>
            <div class="lz-sg-metric"><small>最佳纪录</small><b data-bk-pb>${bestScore}</b></div>
            <div class="lz-sg-metric"><small>${SVG.crowd} 围观街坊</small><b data-bk-crowd>0 人</b></div>
            <div class="lz-sg-metric"><small>${SVG.coin} 玩家打赏（日限 ¥1,500）</small><b data-bk-tips>¥0</b></div>
          </div>
        </div>
        <div class="lz-sg-actions">
          <button type="button" class="lz-btn lz-btn-primary" data-bk-start>开始街头 Live 弹唱</button>
        </div>
        <div class="lz-sg-lb-slot" data-bk-lb></div>
      </div>
    `;

    const canvas = bodyEl.querySelector('[data-bk-canvas]');
    const ctx = canvas.getContext('2d');
    const judgeEl = bodyEl.querySelector('[data-bk-judge]');
    const comboEl = bodyEl.querySelector('[data-bk-combo]');
    const feverEl = bodyEl.querySelector('[data-bk-fever]');
    const scoreEl = bodyEl.querySelector('[data-bk-score]');
    const pbEl = bodyEl.querySelector('[data-bk-pb]');
    const crowdEl = bodyEl.querySelector('[data-bk-crowd]');
    const tipsEl = bodyEl.querySelector('[data-bk-tips]');
    const tipWrapEl = bodyEl.querySelector('[data-bk-tip-wrap]');
    const resultEl = bodyEl.querySelector('[data-bk-result]');
    const startBtn = bodyEl.querySelector('[data-bk-start]');
    const lbSlotEl = bodyEl.querySelector('[data-bk-lb]');
    const gearListEl = bodyEl.querySelector('[data-bk-gear-list]');
    const timbrePillEl = bodyEl.querySelector('[data-bk-timbre-pill]');
    const multPillEl = bodyEl.querySelector('[data-bk-mult-pill]');
    const padEls = Array.from(bodyEl.querySelectorAll('[data-bk-lane]'));

    function renderGearShop() {
      if (!gearListEl) return;
      const meta = getActiveGearMeta();
      const ownedSet = new Set(meta.state.owned || []);
      const coins = Number(getCoins()) || 0;
      if (timbrePillEl) {
        timbrePillEl.textContent = meta.hasHoloStage ? `${meta.label} + 全息舞台` : meta.label;
      }
      if (multPillEl) {
        multPillEl.textContent = `收益 ×${meta.combinedMult.toFixed(2)}`;
      }

      const defaultAcousticActive = !meta.state.activeInstrumentId;
      const itemsHtml = [
        `<div class="lz-sg-table-item">
          <div style="min-width:0">
            <div style="font-weight:900">原声民谣吉他</div>
            <div style="font-size:11px;color:var(--lz-sub)">基础五声木吉他 · ×1.00</div>
          </div>
          <button type="button" class="lz-sg-seg-btn ${defaultAcousticActive ? 'is-active' : ''}" style="padding:5px 10px;font-size:11.5px;flex:none" data-bk-equip-slot="instrument" data-bk-equip-id="">${defaultAcousticActive ? '使用中' : '切换'}</button>
        </div>`,
        ...buskingGearCatalog.map((item) => {
          const owned = ownedSet.has(item.id);
          const isStage = item.slot === 'stage';
          const equipped = isStage
            ? meta.state.activeStageId === item.id
            : meta.state.activeInstrumentId === item.id;
          const canAfford = coins >= item.price;
          const actBtn = owned
            ? `<button type="button" class="lz-sg-seg-btn ${equipped ? 'is-active' : ''}" style="padding:5px 10px;font-size:11.5px;flex:none" data-bk-equip-slot="${escapeHtml(item.slot)}" data-bk-equip-id="${escapeHtml(equipped && isStage ? '' : item.id)}">${equipped ? (isStage ? '已展开' : '演奏中') : '装备'}</button>`
            : `<button type="button" class="lz-sg-seg-btn" style="padding:5px 10px;font-size:11.5px;flex:none;background:${canAfford ? 'var(--lz-lime)' : 'var(--lz-surface-soft)'}" data-bk-buy-gear="${escapeHtml(item.id)}" ${canAfford ? '' : 'disabled'}>¥${item.price.toLocaleString()}</button>`;
          return `
            <div class="lz-sg-table-item">
              <div style="min-width:0">
                <div style="font-weight:900">${escapeHtml(item.name)}</div>
                <div style="font-size:11px;color:var(--lz-sub)">收益 ×${Number(item.tipMult || 1).toFixed(2)} · ${escapeHtml(isStage ? '全息光环舞台' : item.soundStyle === 'jazz_sax' ? '爵士萨克斯音色' : '电吉他过载音色')}</div>
              </div>
              ${actBtn}
            </div>
          `;
        }),
      ].join('');
      gearListEl.innerHTML = itemsHtml;

      gearListEl.querySelectorAll('[data-bk-buy-gear]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const gid = btn.getAttribute('data-bk-buy-gear');
          if (!gid) return;
          sound?.playUiClick?.();
          const res = buyBuskingGear(gid);
          if (res?.ok) {
            const nextMeta = getActiveGearMeta();
            const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
            guitarSynth.pluck(song.laneFreqs[2], 0.16, true, nextMeta.timbre, nextMeta.hasHoloStage);
          }
          refreshCoinDisplay();
          renderGearShop();
        });
      });

      gearListEl.querySelectorAll('[data-bk-equip-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slot = btn.getAttribute('data-bk-equip-slot') || 'instrument';
          const gid = btn.getAttribute('data-bk-equip-id') || '';
          sound?.playUiClick?.();
          equipBuskingGear(slot, gid);
          const nextMeta = getActiveGearMeta();
          const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
          guitarSynth.pluck(song.laneFreqs[1], 0.16, true, nextMeta.timbre, nextMeta.hasHoloStage);
          renderGearShop();
        });
      });
    }
    renderGearShop();

    const lbMount = lbSlotEl
      ? mountInlineLeaderboardLazy({
          container: lbSlotEl,
          leaderboardClient: lbClient,
          board: 'busking',
          title: '街头弹唱卖艺 Top 5',
          limit: 5,
          initialPeriod: 'all',
          onOpenFull:
            typeof openLeaderboardCb === 'function'
              ? ({ board, period, subKey } = {}) => {
                  sound?.playUiClick?.();
                  close();
                  openLeaderboardCb?.({
                    board: board || 'busking',
                    period: period || 'all',
                    subKey: subKey || '',
                  });
                }
              : null,
        })
      : null;

    const W = 500;
    const H = 250;
    const HIT_Y = H - 38;
    const LOOKAHEAD = 1.6;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    function syncStats() {
      crowdSnapshot = Math.max(crowdSnapshot, Number(getCrowdCount()) || 0);
      scoreEl.textContent = String(score);
      pbEl.textContent = String(bestScore);
      comboEl.textContent = `${combo} 连击`;
      if (feverEl) feverEl.style.display = feverActive ? 'inline-flex' : 'none';
      const tipCap = getBuskingTipCapStatus?.() || { dailyReceived: 0, dailyReceiveCap: 500 };
      crowdEl.textContent = `${crowdSnapshot} 人`;
      tipsEl.textContent = `¥${tipsReceived} (日${tipCap.dailyReceived}/${tipCap.dailyReceiveCap})`;
      judgeEl.textContent = judgeText;
      judgeEl.style.color = judgeColor;
    }

    function startPerformance() {
      const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
      phase = 'playing';
      elapsed = 0;
      lastBeatIdx = -1;
      feverActive = false;
      score = 0;
      combo = 0;
      maxCombo = 0;
      perfects = 0;
      goods = 0;
      misses = 0;
      heldLanes.fill(false);
      crowdSnapshot = Number(getCrowdCount()) || 0;
      notes = buildBuskChart(song);
      judgeText = `正在弹唱 ${song.name} · 4/4 和弦伴奏已启动！`;
      judgeColor = '#14181f';
      resultEl.innerHTML = '';
      startBtn.textContent = '结束演出并领赏';
      onBuskStateChange(true, song.id);
      const gm = getActiveGearMeta();
      guitarSynth.pluck(song.laneFreqs[0], 0.15, true, gm.timbre, gm.hasHoloStage);
      syncStats();
    }

    function finishPerformance(early = false) {
      if (phase !== 'playing') return;
      const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
      const gm = getActiveGearMeta();
      phase = 'summary';
      feverActive = false;
      heldLanes.fill(false);
      onBuskStateChange(false, song.id);
      startBtn.textContent = '再唱一首';

      const total = Math.max(1, perfects + goods + misses);
      const acc = Math.round(((perfects + goods * 0.68) / total) * 100);
      const grade = acc >= 95 ? 'S' : acc >= 85 ? 'A' : acc >= 70 ? 'B' : acc >= 55 ? 'C' : 'D';
      const finalCrowd = Math.max(crowdSnapshot, Number(getCrowdCount()) || 0);
      const perfBase = early
        ? Math.round((score / Math.max(1, notes.length * 110)) * song.baseReward)
        : Math.round(song.baseReward * (0.5 + (acc / 100) * 0.9));
      const crowdBonus = finalCrowd * 8;
      const comboBonus = Math.min(35, Math.floor(maxCombo * 0.9));
      const basePayout = Math.max(early && score === 0 ? 0 : 14, perfBase + crowdBonus + comboBonus);
      const rawPayout = Math.min(260, Math.round(basePayout * gm.combinedMult));
      const luckMult = getEffectiveLuckMult();
      const cooledAmt = rawPayout > 0 ? computeFreeReward('busking', rawPayout, Math.max(12, Math.round(rawPayout * 0.55))).amount : 0;
      const reward = cooledAmt > 0 ? Math.round(cooledAmt * luckMult) : 0;

      if (score > bestScore) {
        bestScore = score;
        writeLocalInt(BUSK_PB_KEY, bestScore);
      }
      if (reward > 0) {
        onAwardCoins(reward, 'street_busking');
        sound?.playCoinChime?.();
      }
      sound?.playCrowdCheer?.();
      onGameComplete('busking', { score, grade, reward, xp: 26 });

      const gearTag = gm.combinedMult > 1 ? ` · 器材收益 ×${gm.combinedMult.toFixed(2)}` : '';
      const luckTag = luckMult > 1 ? ` · 鸿运 ×${luckMult.toFixed(2)}` : '';
      resultEl.innerHTML = `<div class="lz-sg-result-banner">演出掌声雷动！评级 ${grade} · 精准度 ${acc}% · 最高 ${maxCombo} 连击 · 演出收入 ¥${reward}（含 ${finalCrowd} 位围观街坊${gearTag}${luckTag}）${tipsReceived > 0 ? ` + 玩家打赏 ¥${tipsReceived}` : ''}！</div>`;
      hud?.toast?.(`街头 Live 完成！评级 ${grade} · 入账 ¥${reward}${luckTag}`, 2800);
      syncStats();
      refreshCoinDisplay();

      if (score > 0 && lbClient && typeof lbClient.submitScore === 'function') {
        const submittedScore = Math.max(1, Math.round(score));
        const submittedMaxCombo = Math.max(0, Math.round(maxCombo));
        const submittedCrowdCount = Math.max(0, Math.round(finalCrowd));
        Promise.resolve()
          .then(() =>
            lbClient.submitScore({
              board: 'busking',
              score: submittedScore,
              tieBreaker: submittedMaxCombo,
              meta: {
                maxCombo: submittedMaxCombo,
                grade,
                crowdCount: submittedCrowdCount,
              },
            })
          )
          .then((res) => {
            if (disposed || !open || activeGame !== 'busking') return;
            if (res && res.ok) {
              lbMount?.refresh?.({ initialData: res });
            }
          })
          .catch(() => {});
      }
    }

    function triggerLane(lane) {
      const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
      const pad = padEls[lane];
      heldLanes[lane] = true;
      if (pad) pad.classList.add('is-flash');

      const gm = getActiveGearMeta();
      for (let bi = 0; bi < eqBars.length; bi++) {
        eqBars[bi] = Math.min(1, 0.5 + Math.random() * 0.5);
      }

      if (phase !== 'playing') {
        guitarSynth.pluck(song.laneFreqs[lane], 0.14, true, gm.timbre, gm.hasHoloStage);
        return;
      }

      let bestNote = null;
      let bestAbs = Infinity;
      for (const n of notes) {
        if (n.hit || n.missed || n.lane !== lane) continue;
        const diff = Math.abs(n.time - elapsed);
        if (diff < 0.23 && diff < bestAbs) {
          bestAbs = diff;
          bestNote = n;
        }
      }

      if (bestNote) {
        bestNote.hit = true;
        if (bestNote.holdDur > 0) {
          bestNote.holding = true;
        }
        guitarSynth.pluck(bestNote.freq, 0.17, true, gm.timbre, gm.hasHoloStage);
        const feverMult = feverActive ? 1.5 : 1.0;
        if (bestAbs <= 0.115) {
          perfects++;
          combo++;
          const gain = Math.round((100 + Math.min(90, combo * 5)) * feverMult);
          score += gain;
          judgeText = `${feverActive ? 'FEVER ' : ''}PERFECT! +${gain}（${combo} 连击）`;
          judgeColor = '#0c6b58';
          onBuskBeat({ grade: 'perfect', combo, fever: feverActive });
        } else {
          goods++;
          combo++;
          const gain = Math.round(65 * feverMult);
          score += gain;
          judgeText = `${feverActive ? 'FEVER ' : ''}GOOD! +${gain}`;
          judgeColor = '#b45309';
          onBuskBeat({ grade: 'good', combo, fever: feverActive });
        }
        if (combo > maxCombo) maxCombo = combo;
        feverActive = bestNote.isClimax && combo >= 8;
      } else {
        guitarSynth.pluck(song.laneFreqs[lane] * 0.5, 0.08, false, gm.timbre, false);
        combo = 0;
        feverActive = false;
        judgeText = '空弦 · 踩稳 4/4 鼓点！';
        judgeColor = '#9f1239';
      }
      syncStats();
    }

    function releaseLane(lane) {
      heldLanes[lane] = false;
      const pad = padEls[lane];
      if (pad) pad.classList.remove('is-flash');
      if (phase !== 'playing') return;
      for (const n of notes) {
        if (n.holding && n.lane === lane) {
          n.holding = false;
          if (!n.holdCompleted && elapsed >= n.time + n.holdDur * 0.65) {
            n.holdCompleted = true;
            const bonus = Math.round(55 * (feverActive ? 1.5 : 1));
            score += bonus;
            judgeText = `延音完美收弦 +${bonus}！`;
            judgeColor = '#0c6b58';
            syncStats();
          }
        }
      }
    }

    function drawRhythm() {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = feverActive ? 'rgba(24, 18, 36, 0.78)' : 'rgba(18, 24, 34, 0.72)';
      ctx.fillRect(0, 0, W, H);
      const laneW = W / 4;

      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = heldLanes[i]
          ? 'rgba(204, 247, 58, 0.16)'
          : i % 2 === 0
            ? 'rgba(255, 255, 255, 0.04)'
            : 'rgba(255, 255, 255, 0.09)';
        ctx.fillRect(i * laneW, 0, laneW, H);
        if (i > 0) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(i * laneW, 0);
          ctx.lineTo(i * laneW, H);
          ctx.stroke();
        }
      }

      const gm = getActiveGearMeta();
      const bw = W / eqBars.length;
      for (let bi = 0; bi < eqBars.length; bi++) {
        eqBars[bi] = Math.max(0.1, eqBars[bi] * 0.93);
        const bh = eqBars[bi] * (feverActive ? 92 : gm.hasHoloStage ? 74 : 46);
        ctx.fillStyle = feverActive
          ? bi % 2 === 0
            ? 'rgba(255, 77, 90, 0.30)'
            : 'rgba(204, 247, 58, 0.30)'
          : bi % 2 === 0
            ? 'rgba(204, 247, 58, 0.22)'
            : 'rgba(0, 184, 148, 0.20)';
        ctx.fillRect(bi * bw + 6, H - bh, bw - 12, bh);
      }

      const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
      const beatSec = 60 / song.bpm;
      if (phase === 'playing') {
        const firstBeat = Math.ceil(elapsed / beatSec);
        for (let b = firstBeat; b * beatSec <= elapsed + LOOKAHEAD; b++) {
          const dtBeat = b * beatSec - elapsed;
          const by = HIT_Y - (dtBeat / LOOKAHEAD) * (HIT_Y - 14);
          ctx.strokeStyle = b % 4 === 0 ? 'rgba(204, 247, 58, 0.45)' : 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = b % 4 === 0 ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(0, by);
          ctx.lineTo(W, by);
          ctx.stroke();
        }
      }

      ctx.fillStyle = feverActive ? 'rgba(255, 77, 90, 0.34)' : 'rgba(204, 247, 58, 0.30)';
      ctx.fillRect(0, HIT_Y - 11, W, 22);
      ctx.strokeStyle = feverActive ? '#ff4d5a' : '#ccf73a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, HIT_Y);
      ctx.lineTo(W, HIT_Y);
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const cx = i * laneW + laneW * 0.5;
        ctx.beginPath();
        ctx.arc(cx, HIT_Y, 16, 0, Math.PI * 2);
        ctx.fillStyle = heldLanes[i] ? '#ccf73a' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#14181f';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#14181f';
        ctx.font = '900 12.5px var(--font-ui, sans-serif)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(LANE_LABELS[i], cx, HIT_Y);
      }

      for (const n of notes) {
        if (n.missed) continue;
        if (n.hit && (!n.holdDur || !n.holding || n.holdCompleted)) continue;
        const headDt = n.time - elapsed;
        const tailDt = n.time + (n.holdDur || 0) - elapsed;
        if (headDt > LOOKAHEAD || tailDt < -0.22) continue;

        const headY = Math.min(HIT_Y, HIT_Y - (headDt / LOOKAHEAD) * (HIT_Y - 14));
        const x = n.lane * laneW + 14;
        const w = laneW - 28;

        if (n.holdDur > 0) {
          const tailY = Math.max(8, HIT_Y - (tailDt / LOOKAHEAD) * (HIT_Y - 14));
          const barH = Math.max(8, headY - tailY);
          ctx.fillStyle = n.holding ? '#ccf73a' : 'rgba(255, 255, 255, 0.42)';
          ctx.strokeStyle = LANE_COLORS[n.lane];
          ctx.lineWidth = 2;
          ctx.fillRect(x + w * 0.24, tailY, w * 0.52, barH);
          ctx.strokeRect(x + w * 0.24, tailY, w * 0.52, barH);
        }

        if (!n.hit) {
          ctx.fillStyle = n.isClimax ? '#ccf73a' : LANE_COLORS[n.lane];
          ctx.strokeStyle = '#14181f';
          ctx.lineWidth = 2.2;
          ctx.fillRect(x, headY - 10, w, 20);
          ctx.strokeRect(x, headY - 10, w, 20);
        }
      }

      const prog = phase === 'playing' ? Math.min(1, elapsed / song.durationSec) : 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(0, 0, W, 6);
      ctx.fillStyle = feverActive ? '#ff4d5a' : '#ccf73a';
      ctx.fillRect(0, 0, W * prog, 6);
    }

    function loop(ts) {
      if (disposed || !open || activeGame !== 'busking') return;
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      if (phase === 'playing') {
        const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
        const gm = getActiveGearMeta();
        elapsed += dt;
        const beatSec = 60 / song.bpm;
        const beatIdx = Math.floor(elapsed / beatSec);
        const isClimaxNow =
          elapsed >= song.durationSec * (song.climaxStartFrac || 0.55) &&
          elapsed <= song.durationSec * (song.climaxEndFrac || 0.88);
        if (beatIdx !== lastBeatIdx) {
          lastBeatIdx = beatIdx;
          const barIdx = Math.floor(beatIdx / 4);
          const chordRoots = song.chordRoots || [130.81, 196.0, 220.0, 174.61];
          const rootHz = chordRoots[barIdx % chordRoots.length];
          guitarSynth.playBackingBeat(beatIdx % 4, rootHz, gm.timbre, isClimaxNow);
          syncStats();
        }
        for (const n of notes) {
          if (n.holding && !n.holdCompleted && n.holdDur > 0) {
            if (!heldLanes[n.lane]) {
              n.holding = false;
            } else {
              n.holdProgress += dt;
              if (elapsed >= n.time + n.holdDur) {
                n.holdCompleted = true;
                n.holding = false;
                const holdBonus = Math.round(70 * (feverActive ? 1.5 : 1));
                score += holdBonus;
                guitarSynth.pluck(n.freq * 1.5, 0.12, true, gm.timbre, gm.hasHoloStage);
                onBuskBeat({ grade: 'perfect', combo, fever: feverActive });
                judgeText = `延音满弦 +${holdBonus}！`;
                judgeColor = '#0c6b58';
                syncStats();
              }
            }
          }
          if (!n.hit && !n.missed && elapsed - n.time > 0.23) {
            n.missed = true;
            misses++;
            combo = 0;
            feverActive = false;
            judgeText = 'MISS · 漏拍了';
            judgeColor = '#9f1239';
            syncStats();
          }
        }
        if (elapsed >= song.durationSec) {
          finishPerformance(false);
        }
      }

      drawRhythm();
      rafId = requestAnimationFrame(loop);
    }

    function onKeyDown(e) {
      if (e.repeat) return;
      const idx = LANE_KEYS.indexOf(e.code);
      if (idx >= 0) {
        e.preventDefault();
        triggerLane(idx);
      }
    }

    function onKeyUp(e) {
      const idx = LANE_KEYS.indexOf(e.code);
      if (idx >= 0) {
        e.preventDefault();
        releaseLane(idx);
      }
    }

    bodyEl.querySelectorAll('[data-bk-song]').forEach((b) => {
      b.addEventListener('click', () => {
        if (phase === 'playing') return;
        sound?.playUiClick?.();
        songIdx = Number(b.dataset.bkSong) || 0;
        bodyEl.querySelectorAll('[data-bk-song]').forEach((el) => {
          el.classList.toggle('is-active', Number(el.dataset.bkSong) === songIdx);
        });
      });
    });

    const lanePointers = [new Set(), new Set(), new Set(), new Set()];
    padEls.forEach((p, idx) => {
      p.addEventListener('pointerdown', (ev) => {
        if (ev.cancelable) ev.preventDefault();
        lanePointers[idx].add(ev.pointerId);
        try {
          p.setPointerCapture?.(ev.pointerId);
        } catch {
          /* ignore */
        }
        triggerLane(idx);
      });
      const releasePadPointer = (ev) => {
        if (ev && ev.pointerId !== undefined) {
          lanePointers[idx].delete(ev.pointerId);
        } else {
          lanePointers[idx].clear();
        }
        if (lanePointers[idx].size === 0 && heldLanes[idx]) {
          releaseLane(idx);
        }
      };
      p.addEventListener('pointerup', releasePadPointer);
      p.addEventListener('pointercancel', releasePadPointer);
      p.addEventListener('lostpointercapture', releasePadPointer);
    });

    startBtn.addEventListener('click', () => {
      sound?.playUiClick?.();
      if (phase === 'playing') finishPerformance(true);
      else startPerformance();
    });

    activeTipHandler = ({ fromName, amount, cappedReason }) => {
      const amt = Math.max(0, Number(amount) || 0);
      tipsReceived += amt;
      if (cappedReason) {
        tipWrapEl.innerHTML = `<div class="lz-sg-tip-toast">感谢「${escapeHtml(fromName || '热心市民')}」捧场！（${escapeHtml(cappedReason)}）</div>`;
      } else {
        tipWrapEl.innerHTML = `<div class="lz-sg-tip-toast">收到附近玩家「${escapeHtml(fromName || '热心市民')}」现场打赏 ¥${amt}！</div>`;
      }
      syncStats();
      refreshCoinDisplay();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    rafId = requestAnimationFrame(loop);

    activeCleanup = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      lbMount?.destroy?.();
      if (phase === 'playing') {
        const song = BUSK_SONGS[songIdx] || BUSK_SONGS[0];
        onBuskStateChange(false, song.id);
      }
    };
  }

  function openVenue(venue) {
    if (disposed || venue?.type !== 'busking') return false;
    if (!ensureDom()) return false;
    cleanupCurrentGame();

    currentVenue = venue;
    open = true;
    backdropEl.classList.add('is-live-overlay');
    backdropEl.classList.add('is-open');
    refreshCoinDisplay();

    headerIconEl.innerHTML = SVG.busk;
    headerTitleEl.textContent = venue.name;
    headerSubEl.textContent = venue.desc;
    tabsEl.hidden = true;
    mountBusking();
    return true;
  }

  function close() {
    if (!open) return;
    cleanupCurrentGame();
    guitarSynth.suspend();
    open = false;
    activeGame = null;
    currentVenue = null;
    if (backdropEl) {
      backdropEl.classList.remove('is-open');
      backdropEl.classList.remove('is-live-overlay');
    }
    onClose();
  }

  function handleNetMessage(msg) {
    if (typeof activeNetHandler === 'function') {
      activeNetHandler(msg);
    }
  }

  function notifyTipReceived(payload) {
    if (typeof activeTipHandler === 'function') {
      activeTipHandler(payload);
    }
  }

  function onGlobalKeyDown(e) {
    if (!open) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      sound?.playUiClick?.();
      close();
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onGlobalKeyDown, true);
  }

  function dispose() {
    if (disposed) return;
    close();
    disposed = true;
    guitarSynth.dispose();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onGlobalKeyDown, true);
    }
    if (backdropEl && backdropEl.parentNode) {
      backdropEl.parentNode.removeChild(backdropEl);
    }
    backdropEl = null;
  }

  return {
    openVenue,
    close,
    isOpen: () => open,
    getActiveGame: () => activeGame,
    getCurrentVenue: () => currentVenue,
    handleNetMessage,
    notifyTipReceived,
    refreshCoinDisplay,
    setLeaderboardClient(client) {
      lbClient = client || null;
    },
    setOnOpenLeaderboard(fn) {
      openLeaderboardCb = typeof fn === 'function' ? fn : null;
    },
    dispose,
  };
}
