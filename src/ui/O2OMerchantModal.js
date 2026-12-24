/**
 * 网上柳州（LIUZHOU ONLINE）· 线下合作商户与领券弹窗（O2OMerchantModal）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop）：
 * - 云白外壳 #f4f6f9 + 纯白卡片 #ffffff + 炭黑硬轮廓 #14181f + 荧光青柠 #ccf73a（严禁配白字）
 * - 0 深色毛玻璃、0 系统 Emoji（统一 20×20 线性 SVG）、z-index: var(--lz-z-modal, 56)
 * - 功能：门店封面/品类/商圈/地址/介绍、实时库存优惠券列表、一键领券（POST /api/o2o/coupons/:id/claim）、
 *         核销码 LZCP-XXXX-XXXX 一键复制、设为 GPS 导航、直达我的卡券包
 */

import { copyOwnedCoupon, getAccountCoupons } from './CouponWallet.js';
import { couponValidity, isUsableCoupon } from '../game/CouponTerms.js';
import { sanitizeUrl, sanitizeCssColor } from './SafeDom.js';

const STYLE_ID = 'lz-o2o-merchant-modal-style';

const ICON = {
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  pin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17.2s5.4-4.5 5.4-9a5.4 5.4 0 1 0-10.8 0c0 4.5 5.4 9 5.4 9z"/><circle cx="10" cy="8.2" r="2"/></svg>`,
  nav: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 9.6l13.6-6-5.2 13.6-2.2-5.4-6.2-2.2z"/></svg>`,
  ticket: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.2A1.7 1.7 0 0 1 4.7 4.5h10.6A1.7 1.7 0 0 1 17 6.2v2.1a1.7 1.7 0 0 0 0 3.4v2.1a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 13.8v-2.1a1.7 1.7 0 0 0 0-3.4V6.2z"/><path d="M12.2 5v10" stroke-dasharray="2 2"/></svg>`,
  copy: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.4l3.6 3.6 7.4-7.8"/></svg>`,
  bag: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h11l-.9 9.5H5.4L4.5 7z"/><path d="M7.5 7V5.6a2.5 2.5 0 0 1 5 0V7"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.2 7.2L10 10.4l2.8-3.2M10 10.4v4M7.4 11.4h5.2M7.4 13.4h5.2"/></svg>`,
};

const CSS = `
#lz-o2o-modal{
  position:fixed;inset:0;z-index:var(--lz-z-modal,56);
  display:grid;place-items:center;padding:clamp(14px,2.4vh,28px) clamp(14px,3vw,36px);
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
  animation:o2oFade .18s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
#lz-o2o-modal[hidden]{display:none!important}
@keyframes o2oFade{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:none}}

.o2o-backdrop{
  position:absolute;inset:0;
  background:var(--lz-backdrop,rgba(16,22,32,.44));
  backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);
}

.o2o-shell{
  position:relative;z-index:1;
  width:min(760px,94vw);max-height:min(760px,90vh);
  display:flex;flex-direction:column;overflow:hidden;
  border-radius:var(--lz-r-xl,20px);
  background:
    radial-gradient(ellipse 68% 36% at 55% 0%,rgba(204,247,58,.18),transparent 62%),
    var(--lz-bg,#f4f6f9);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.20));
}

.o2o-hero{
  position:relative;min-height:158px;padding:18px 22px 16px;
  border-bottom:2.5px solid var(--lz-ink,#14181f);
  display:flex;flex-direction:column;justify-content:space-between;gap:12px;
  overflow:hidden;background:#ffffff;
}
.o2o-hero-bg{
  position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.22;pointer-events:none;
}
.o2o-hero-accent{
  position:absolute;right:-32px;top:-32px;width:180px;height:180px;border-radius:50%;
  opacity:.24;pointer-events:none;
}
.o2o-hero-top{
  position:relative;z-index:1;
  display:flex;align-items:flex-start;justify-content:space-between;gap:12px;
}
.o2o-badges{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.o2o-pill{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px 10px;border-radius:var(--lz-r-xs,6px);
  border:1.8px solid var(--lz-ink,#14181f);
  background:#ffffff;color:var(--lz-ink,#14181f);
  font:800 11px/1.1 var(--font-ui);
}
.o2o-pill-ink{background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a)}
.o2o-pill-accent{background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f)}

.o2o-hero-main{position:relative;z-index:1}
.o2o-name{
  font:900 clamp(22px,3vh,30px)/1.12 var(--font-ui);
  letter-spacing:.01em;color:var(--lz-ink,#14181f);
}
.o2o-addr{
  margin-top:6px;display:inline-flex;align-items:center;gap:5px;
  font:700 12.5px/1.3 var(--font-ui);color:var(--lz-sub,#5b6675);
}
.o2o-addr svg{width:15px;height:15px;flex:none;color:var(--lz-ink,#14181f)}
.o2o-desc{
  margin-top:8px;font:600 13px/1.55 var(--font-ui);color:var(--lz-ink,#14181f);
  max-width:62ch;
}

.o2o-body{
  flex:1;min-height:0;overflow-y:auto;padding:18px 22px 14px;
  display:flex;flex-direction:column;gap:12px;
}
.o2o-body::-webkit-scrollbar{width:6px}
.o2o-body::-webkit-scrollbar-thumb{background:rgba(20,24,31,.24);border-radius:4px}

.o2o-sec-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
}
.o2o-sec-title{
  display:inline-flex;align-items:center;gap:7px;
  font:900 14.5px/1.2 var(--font-ui);color:var(--lz-ink,#14181f);
}
.o2o-sec-title svg{width:17px;height:17px}
.o2o-sec-sub{font:700 11.5px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675)}

.o2o-list{display:flex;flex-direction:column;gap:12px}

.o2o-cp-card{
  display:grid;grid-template-columns:138px minmax(0,1fr);
  border-radius:var(--lz-r-lg,16px);overflow:hidden;
  background:var(--lz-white,#ffffff);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
}
.o2o-cp-left{
  padding:14px 12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;
  text-align:center;
  background:var(--lz-lime-soft,#f7fee0);
  border-right:2px dashed var(--lz-ink,#14181f);
}
.o2o-cp-card.is-vip .o2o-cp-left{
  background:var(--lz-gold-bg,#fff8e6);
}
.o2o-cp-tier{
  display:inline-flex;align-items:center;gap:4px;
  padding:2px 7px;border-radius:6px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10px/1.1 var(--font-ui);font-variant-numeric:tabular-nums;
}
.o2o-cp-card.is-vip .o2o-cp-tier{
  background:var(--lz-gold,#f59e0b);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
}
.o2o-wallet-pill{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px 10px;border-radius:999px;
  background:var(--lz-gold-bg,#fff8e6);border:1.8px solid var(--lz-ink,#14181f);
  font:900 12px/1 var(--font-ui);font-variant-numeric:tabular-nums;color:var(--lz-ink,#14181f);
}
.o2o-wallet-pill svg{width:14px;height:14px}
.o2o-group-label{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin-top:4px;padding:5px 10px;border-radius:8px;
  background:var(--lz-surface-soft,#eef2f7);border:1.5px solid var(--lz-ink,#14181f);
  font:900 12px/1.2 var(--font-ui);color:var(--lz-ink,#14181f);
}
.o2o-cp-discount{
  font:900 22px/1.1 var(--font-display,var(--font-ui));
  color:var(--lz-ink,#14181f);font-variant-numeric:tabular-nums;
}
.o2o-cp-min{
  padding:3px 8px;border-radius:99px;
  background:#ffffff;border:1.5px solid var(--lz-ink,#14181f);
  font:800 10.5px/1.1 var(--font-ui);color:var(--lz-ink,#14181f);
}

.o2o-cp-right{
  padding:13px 15px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;
}
.o2o-cp-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.o2o-cp-title{font:900 15px/1.25 var(--font-ui);color:var(--lz-ink,#14181f)}
.o2o-cp-sub{margin-top:4px;font:600 12px/1.45 var(--font-ui);color:var(--lz-sub,#5b6675)}
.o2o-cp-stock{
  flex:none;padding:3px 8px;border-radius:6px;
  background:var(--lz-surface-soft,#eef2f7);border:1.5px solid var(--lz-border-soft,#cbd5e1);
  font:800 11px/1.1 var(--font-ui);font-variant-numeric:tabular-nums;color:var(--lz-sub,#5b6675);
}
.o2o-cp-stock.low{background:#fff0f2;border-color:var(--lz-coral,#ff4d5a);color:#be123c}

.o2o-cp-foot{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding-top:8px;border-top:1.5px dashed rgba(20,24,31,.12);
}
.o2o-cp-exp{font:700 11px/1.2 var(--font-ui);color:var(--lz-muted,#677384);font-variant-numeric:tabular-nums}

.o2o-voucher{
  display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
  padding:8px 10px;border-radius:10px;
  background:var(--lz-jade-bg,#e6faf4);border:1.8px solid var(--lz-jade,#00b894);
}
.o2o-code{
  font:900 14px/1 var(--font-mono,monospace);letter-spacing:.08em;
  color:var(--lz-jade-ink,#0c6b58);font-variant-numeric:tabular-nums;user-select:text;
}
.o2o-copy-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:5px 10px;border-radius:7px;
  background:#ffffff;border:1.6px solid var(--lz-ink,#14181f);color:var(--lz-ink,#14181f);
  font:800 11.5px/1 var(--font-ui);box-shadow:2px 2px 0 rgba(20,24,31,.14);
}
.o2o-copy-btn:hover{background:var(--lz-lime,#ccf73a)}
.o2o-copy-btn svg{width:13px;height:13px}

.o2o-empty{
  padding:32px 18px;text-align:center;
  border-radius:var(--lz-r-lg,16px);background:#ffffff;
  border:2px dashed var(--lz-border-soft,#cbd5e1);
  color:var(--lz-sub,#5b6675);font:700 13px/1.6 var(--font-ui);
}

.o2o-footer{
  padding:12px 22px 15px;border-top:2px solid rgba(20,24,31,.10);
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  background:var(--lz-white,#ffffff);
}
.o2o-foot-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
#lz-o2o-modal .lz-btn{white-space:nowrap}
#lz-o2o-modal .lz-btn svg{width:15px;height:15px;flex:none}

@media (max-width:768px) and (min-height:561px), (max-width:768px) and (orientation:portrait){
  #lz-o2o-modal{
    padding:max(10px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));
    box-sizing:border-box;
  }
  .o2o-shell{width:100%;max-width:100%;max-height:100%;box-sizing:border-box;border-radius:16px}
  .o2o-hero{min-height:auto;padding:12px 14px;gap:8px}
  .o2o-hero-top{align-items:flex-start;gap:8px}
  .o2o-hero-top .lz-close{flex-shrink:0}
  .o2o-name{font-size:20px}
  .o2o-addr{font-size:12px}
  .o2o-desc{
    margin-top:5px;font-size:12px;line-height:1.45;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
  }
  .o2o-body{padding:12px 14px;gap:10px}
  .o2o-cp-card{grid-template-columns:1fr}
  .o2o-cp-left{border-right:none;border-bottom:2px dashed var(--lz-ink,#14181f);flex-direction:row;justify-content:space-between;padding:9px 12px}
  .o2o-cp-right{padding:10px 12px;gap:8px}
  .o2o-cp-foot{gap:8px}
  .o2o-cp-foot .lz-btn,
  .o2o-foot-actions .lz-btn,
  .o2o-copy-btn{white-space:nowrap;flex-shrink:0;padding:8px 12px;font-size:12.5px}
  .o2o-footer{padding:10px 14px 12px;gap:8px}
  .o2o-footer > .o2o-sec-sub{display:none}
  .o2o-foot-actions{width:100%;display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .o2o-foot-actions .lz-btn{width:100%;justify-content:center;box-sizing:border-box}
}
@media (max-height:560px) and (orientation:landscape){
  #lz-o2o-modal{
    padding:max(6px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));
    box-sizing:border-box;
  }
  .o2o-shell{
    width:min(820px,100%);
    height:100%;max-height:100%;box-sizing:border-box;
    border-radius:14px;
  }
  .o2o-hero{min-height:auto;padding:8px 14px 7px;gap:4px}
  .o2o-hero-top{align-items:center;gap:8px}
  .o2o-hero-top .lz-close{width:30px;height:30px;flex-shrink:0}
  .o2o-badges{gap:5px}
  .o2o-pill{padding:2px 7px;font-size:10px}
  .o2o-hero-main{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 12px}
  .o2o-name{font-size:17px;line-height:1.15}
  .o2o-addr{margin-top:0;font-size:11.5px}
  .o2o-desc{display:none}
  .o2o-body{padding:8px 14px;gap:8px}
  .o2o-sec-title{font-size:13px}
  .o2o-cp-card{grid-template-columns:122px minmax(0,1fr)}
  .o2o-cp-left{
    border-right:2px dashed var(--lz-ink,#14181f);border-bottom:none;
    flex-direction:column;justify-content:center;padding:8px 10px;gap:4px;
  }
  .o2o-cp-discount{font-size:18px}
  .o2o-cp-right{padding:8px 12px;gap:6px}
  .o2o-cp-title{font-size:13.5px}
  .o2o-cp-sub{margin-top:2px;font-size:11.5px}
  .o2o-cp-foot{padding-top:6px;gap:8px;flex-wrap:nowrap}
  .o2o-cp-foot .lz-btn,
  .o2o-foot-actions .lz-btn,
  .o2o-copy-btn{white-space:nowrap;flex-shrink:0;padding:6px 11px;font-size:12px}
  .o2o-footer{padding:7px 14px;gap:8px;flex-wrap:nowrap}
  .o2o-footer > .o2o-sec-sub{display:block;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .o2o-foot-actions{width:auto;display:flex;flex-wrap:nowrap;gap:8px;flex-shrink:0}
}
@media (max-height:360px) and (orientation:landscape){
  .o2o-hero{padding:5px 12px 5px;gap:2px}
  .o2o-name{font-size:15.5px}
  .o2o-body{padding:6px 12px;gap:6px}
  .o2o-footer{padding:5px 12px}
}
`;

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createO2OMerchantModal({
  authClient = null,
  progressStore = null,
  hud = null,
  sound = null,
  onNavigate = null,
  onOpenAuth = null,
  onOpenBagCoupons = null,
  onAnalyticsEvent = null,
  onCouponClaimed = null,
  isEnabled = () => true,
  apiBase = '',
} = {}) {
  const baseUrl = typeof apiBase === 'string' ? apiBase.replace(/\/+$/, '') : '';
  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);

  let styleEl = document.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = CSS;

  const root = document.createElement('div');
  root.id = 'lz-o2o-modal';
  root.hidden = true;
  root.innerHTML = `
    <div class="o2o-backdrop" data-o2o-close></div>
    <div class="o2o-shell" role="dialog" aria-modal="true" aria-label="合作商户门店与优惠券">
      <div class="o2o-hero" data-o2o-hero></div>
      <div class="o2o-body" data-o2o-body></div>
      <footer class="o2o-footer">
        <span class="o2o-sec-sub">凭核销码到合作门店出示即可享受线下优惠 · 同步保存至卡券包</span>
        <div class="o2o-foot-actions">
          <button type="button" class="lz-btn lz-btn-ghost" data-o2o-bag>${ICON.bag}<span>我的卡券包</span></button>
          <button type="button" class="lz-btn lz-btn-ink" data-o2o-nav>${ICON.nav}<span>设为 GPS 导航</span></button>
        </div>
      </footer>
    </div>
  `;
  document.body.appendChild(root);

  const heroEl = root.querySelector('[data-o2o-hero]');
  const bodyEl = root.querySelector('[data-o2o-body]');

  let opened = false;
  let disposed = false;
  let currentMerchant = null;
  let claimingCouponId = '';
  // 只保留返回结果未知的请求编号，换号立即清空，不缓存券、核销码或余额。
  const pendingRequests = new Map();

  function getAuthToken() {
    try {
      return typeof authClient?.getToken === 'function' ? String(authClient.getToken() || '').trim() : '';
    } catch {
      return '';
    }
  }

  function isLoggedIn() {
    const tok = getAuthToken();
    if (!tok) return false;
    if (typeof authClient?.isAuthenticated === 'function') return Boolean(authClient.isAuthenticated());
    if (typeof authClient?.isLoggedIn === 'function') return Boolean(authClient.isLoggedIn());
    return true;
  }

  function render() {
    if (!currentMerchant) return;
    const m = currentMerchant;
    const accent = sanitizeCssColor(m.accentColor, '#ff5c35');
    const safePosterUrl = sanitizeUrl(m.posterUrl, { allowDataImage: false, fallback: '' });
    const coupons = Array.isArray(m.coupons) ? m.coupons : [];

    heroEl.innerHTML = `
      ${safePosterUrl ? `<img class="o2o-hero-bg" src="${escapeHtml(safePosterUrl)}" alt="" draggable="false" />` : ''}
      <div class="o2o-hero-accent" style="background:${escapeHtml(accent)}"></div>
      <div class="o2o-hero-top">
        <div class="o2o-badges">
          <span class="o2o-pill o2o-pill-ink">LIUZHOU O2O · 合作门店</span>
          <span class="o2o-pill o2o-pill-accent">${escapeHtml(m.category || '本地好店')}</span>
          <span class="o2o-pill">${escapeHtml(m.district || '柳州城中')}</span>
        </div>
        <button type="button" class="lz-close" data-o2o-close title="关闭 (Esc)">${ICON.close}</button>
      </div>
      <div class="o2o-hero-main">
        <div class="o2o-name">${escapeHtml(m.name)}</div>
        ${
          m.address
            ? `<div class="o2o-addr">${ICON.pin}<span>${escapeHtml(m.address)}</span></div>`
            : ''
        }
        ${m.description ? `<div class="o2o-desc">${escapeHtml(m.description)}</div>` : ''}
      </div>
    `;

    const currentCoins = typeof progressStore?.getCoins === 'function' ? progressStore.getCoins() : 0;
    const isInf = typeof progressStore?.isInfiniteCoins === 'function' && progressStore.isInfiniteCoins();
    const freeCoupons = coupons.filter((c) => !(Number(c.coinCost) > 0));
    const coinCoupons = coupons.filter((c) => Number(c.coinCost) > 0);

    const owned = getAccountCoupons(authClient, progressStore);
    const renderCouponCard = (cp) => {
      const myClaims = owned.filter((c) => c?.couponId === cp.id && c.code)
        .sort((a, b) => Number(isUsableCoupon(b)) - Number(isUsableCoupon(a)));
      const perLimit = Math.max(1, Number(cp.perUserLimit) || 1);
      const reachedLimit = myClaims.length >= perLimit;
      const outOfStock = cp.totalStock > 0 && cp.remainingStock === 0;
      const isBusy = claimingCouponId === cp.id;
      const terms = reachedLimit ? myClaims[0] : cp;
      const coinCost = Math.max(0, Math.floor(Number(terms.coinCost) || 0));
      const minActiveMin = Math.max(0, Math.floor(Number(cp.minActiveMin) || 0));
      const isCoinVip = coinCost > 0;
      const insufficientCoins = isCoinVip && !isInf && currentCoins < coinCost;
      const stockText =
        cp.totalStock > 0
          ? outOfStock
            ? '已领完'
            : `剩余 ${cp.remainingStock} 张`
          : '库存充足';
      const lowStock = cp.totalStock > 0 && cp.remainingStock <= 10;

      let actionArea = '';
      if (reachedLimit && myClaims[0]) {
        const claim = myClaims[0];
        const isRedeemed = claim.status === 'redeemed';
        const statusTag = isRedeemed ? '已核销' : isUsableCoupon(claim) ? '待核销' : '已过期';
        actionArea = `
          <div class="o2o-voucher">
            <div>
              <span class="lz-badge ${isRedeemed ? 'lz-badge-jade' : 'lz-badge-lime'}" style="margin-right:6px">${statusTag}</span>
              <span class="o2o-cp-exp">${escapeHtml(couponValidity(claim))}</span>
              ${isUsableCoupon(claim) ? `<span class="o2o-code">${escapeHtml(claim.code)}</span>` : ''}
            </div>
            ${isUsableCoupon(claim) ? `<button type="button" class="o2o-copy-btn" data-o2o-copy="${escapeHtml(claim.code)}">
              ${ICON.copy}<span>复制核销码</span>
            </button>` : ''}
          </div>
        `;
      } else {
        const disabledAttr = outOfStock || isBusy || (isLoggedIn() && insufficientCoins) ? ' disabled' : '';
        const btnLabel = isBusy
          ? (isCoinVip ? '兑换中…' : '领取中…')
          : outOfStock
            ? '已兑完'
            : isLoggedIn() && insufficientCoins
              ? `差 ¥${(coinCost - currentCoins).toLocaleString('zh-CN')}`
              : isCoinVip
                ? `¥${coinCost.toLocaleString('zh-CN')} 柳币兑换`
                : myClaims.length > 0
                  ? `继续领取 (${myClaims.length}/${perLimit})`
                  : '免费一键领券';
        actionArea = `
          <div class="o2o-cp-foot">
            <span class="o2o-cp-exp">${escapeHtml(couponValidity(cp))} · 每人限 ${perLimit} 张${minActiveMin > 0 ? ` · 满 ${minActiveMin} 分钟可兑` : ''}</span>
            <button type="button" class="lz-btn ${isCoinVip ? 'lz-btn-ink' : 'lz-btn-primary'}" data-o2o-claim="${escapeHtml(cp.id)}"${disabledAttr}>
              ${isCoinVip ? ICON.coin : ICON.ticket}<span>${btnLabel}</span>
            </button>
          </div>
          ${
            isUsableCoupon(myClaims[0])
              ? `<div class="o2o-voucher">
                  <span class="o2o-code">${escapeHtml(myClaims[0].code)}</span>
                  <button type="button" class="o2o-copy-btn" data-o2o-copy="${escapeHtml(myClaims[0].code)}">
                    ${ICON.copy}<span>复制核销码</span>
                  </button>
                </div>`
              : ''
          }
        `;
      }

      return `
        <article class="o2o-cp-card${isCoinVip ? ' is-vip' : ''}">
          <div class="o2o-cp-left">
            <span class="o2o-cp-tier">${isCoinVip ? `柳币 ¥${coinCost.toLocaleString('zh-CN')}` : '免费打卡'}</span>
            <div class="o2o-cp-discount">${escapeHtml(terms.discountText || '到店优惠')}</div>
            ${terms.minSpendText ? `<div class="o2o-cp-min">${escapeHtml(terms.minSpendText)}</div>` : ''}
          </div>
          <div class="o2o-cp-right">
            <div class="o2o-cp-top">
              <div>
                <div class="o2o-cp-title">${escapeHtml(terms.title)}</div>
                ${terms.subtitle ? `<div class="o2o-cp-sub">${escapeHtml(terms.subtitle)}</div>` : ''}
              </div>
              <span class="o2o-cp-stock${lowStock ? ' low' : ''}">${stockText}</span>
            </div>
            ${actionArea}
          </div>
        </article>
      `;
    };

    let couponsHtml = '';
    if (coupons.length === 0) {
      couponsHtml = `<div class="o2o-empty">该门店当前暂无可领优惠券，欢迎前往打卡探索。</div>`;
    } else {
      if (freeCoupons.length > 0) {
        couponsHtml += `<div class="o2o-group-label"><span>免费打卡福利区 (${freeCoupons.length})</span><span style="color:var(--lz-sub,#5b6675);font-weight:700;">到店打卡直接领</span></div>`;
        couponsHtml += freeCoupons.map(renderCouponCard).join('');
      }
      if (coinCoupons.length > 0) {
        couponsHtml += `<div class="o2o-group-label" style="background:var(--lz-gold-bg,#fff8e6);"><span>柳币专属惠民兑换区 (${coinCoupons.length})</span><span style="color:var(--lz-ink,#14181f);font-weight:800;">兑换后到店出示核销码</span></div>`;
        couponsHtml += coinCoupons.map(renderCouponCard).join('');
      }
    }

    bodyEl.innerHTML = `
      <div class="o2o-sec-head">
        <div class="o2o-sec-title">${ICON.ticket}<span>门店福利与柳币惠民社 (${coupons.length})</span></div>
        <span class="o2o-wallet-pill">${ICON.coin}<span>余额 ¥${isInf ? '∞' : Number(currentCoins).toLocaleString('zh-CN')}</span></span>
      </div>
      <div class="o2o-list">${couponsHtml}</div>
    `;
  }

  async function handleClaim(couponId) {
    if (!currentMerchant || claimingCouponId) return;
    if (!isLoggedIn()) {
      sfx()?.playUiClick?.();
      hud?.toast?.('请先登录市民账号后再领取合作商户优惠券', 2800);
      onOpenAuth?.();
      return;
    }

    const cp = (currentMerchant.coupons || []).find((c) => c.id === couponId);
    if (!cp) return;

    const requestToken = getAuthToken();
    const merchant = currentMerchant;
    // 保存进度和重试期间，商家可能已改价。只按玩家点击时看到的条款提交。
    const offerRevision = cp.offerRevision || 'missing';
    claimingCouponId = couponId;
    render();

    try {
      const saved = await progressStore?.flushPendingCloudSave?.();
      if (!isEnabled() || disposed || getAuthToken() !== requestToken) return;
      if (saved?.ok === false) {
        hud?.toast?.('进度尚未保存，本次未兑换。请稍后重试', 3000);
        return;
      }
      let requestId = pendingRequests.get(couponId);
      if (!requestId) {
        const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
        requestId = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
        pendingRequests.set(couponId, requestId);
      }
      let res, data;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          res = await globalThis.fetch(`${baseUrl}/api/o2o/coupons/${encodeURIComponent(couponId)}/claim`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${requestToken}`,
              'Idempotency-Key': requestId,
              'X-Coupon-Offer': offerRevision,
            },
            body: '{}',
            signal: globalThis.AbortSignal?.timeout?.(10000),
          });
          data = await res.json();
          break;
        } catch (err) {
          if (!isEnabled() || disposed || getAuthToken() !== requestToken) return;
          if (attempt === 1) throw err;
        }
      }

      // 玩家可在请求返回前退出或切换账号，旧会话不能更新新账号的券包和余额。
      if (disposed || getAuthToken() !== requestToken) return;
      if (res.status < 500) pendingRequests.delete(couponId);
      // 不让迟到的改价响应覆盖已由实时推送更新的门店。
      if (data?.code === 'offer_changed' && data.coupon?.id === couponId &&
          data.coupon.merchantId === merchant.id && (cp.offerRevision || 'missing') === offerRevision) {
        Object.assign(cp, data.coupon);
      }
      // 重传和其他玩家同时领取时，以事务中的库存为准。
      if (data?.stock && Number.isSafeInteger(data.stock.remainingStock)) {
        cp.totalStock = data.stock.totalStock;
        cp.claimedCount = data.stock.claimedCount;
        cp.remainingStock = data.stock.remainingStock;
      }
      if (!res.ok || !data?.ok) {
        if (!isEnabled()) return;
        sfx()?.playUiClick?.();
        hud?.toast?.(data?.error || '领券失败，请稍后重试', 3000);
        claimingCouponId = '';
        render();
        return;
      }

      const claim = data.claim;
      progressStore?.applyServerCoinSync?.(data.coins, data.saveRevision, 'o2o:exchange');
      // 扣款后还可能收到较新的结算推送。补入本人缺少的券，但不覆盖已核销状态。
      const existing = claim && progressStore?.getCoupons?.().find(c => c?.code === claim.code);
      if (claim && (!existing || data.saveRevision >= (progressStore?.getSaveRevision?.() || 0))) {
        progressStore?.addCoupon?.(claim, { cloudSync: false });
      }

      if (!data.stock && !data.replayed && cp.totalStock > 0 && cp.remainingStock > 0) {
        cp.remainingStock = Math.max(0, cp.remainingStock - 1);
        cp.claimedCount = (cp.claimedCount || 0) + 1;
      }

      if (!isEnabled()) return;
      (sfx()?.playCoinChime || sfx()?.playQuestStepDone || sfx()?.playUiClick)?.call(sfx());
      const spentCost = Math.max(0, Math.floor(Number(data.coinCost ?? cp.coinCost ?? 0) || 0));
      hud?.toast?.(
        spentCost > 0
          ? `已消耗 ¥${spentCost.toLocaleString('zh-CN')} 兑换成功！核销码已存入卡券包`
          : `领券成功！核销码已存入「背包 · 优惠券」`,
        3800
      );

      onAnalyticsEvent?.({
        eventType: 'coupon_claim',
        targetId: merchant.id,
        merchantId: merchant.id,
        couponId,
        district: merchant.district,
        ts: Date.now(),
      });
      onCouponClaimed?.(claim, merchant);
    } catch {
      if (isEnabled() && !disposed && getAuthToken() === requestToken) hud?.toast?.('未收到兑换结果，请重试或刷新券包核对', 3000);
    } finally {
      if (getAuthToken() === requestToken) {
        claimingCouponId = '';
        if (opened && !disposed) render();
      }
    }
  }

  function open(merchant) {
    if (disposed || !merchant) return;
    currentMerchant = merchant;
    opened = true;
    root.hidden = false;
    sfx()?.playGarageOpen?.();
    render();
    onAnalyticsEvent?.({
      eventType: 'coupon_view',
      targetId: merchant.id,
      merchantId: merchant.id,
      district: merchant.district || '柳州城中',
      ts: Date.now(),
    });
  }

  function close() {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    bodyEl.textContent = '';
  }

  function setMerchantData(merchant) {
    if (!merchant || !currentMerchant || merchant.id !== currentMerchant.id) return;
    currentMerchant = merchant;
    if (opened) render();
  }

  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-o2o-close]')) {
      sfx()?.playUiClick?.();
      close();
      return;
    }
    if (e.target.closest('[data-o2o-nav]')) {
      sfx()?.playUiClick?.();
      if (currentMerchant) {
        onNavigate?.({
          x: currentMerchant.x,
          y: currentMerchant.y,
          z: currentMerchant.z,
          name: currentMerchant.name,
        });
        hud?.toast?.(`已设置 GPS 导航前往「${currentMerchant.name}」`, 2600);
      }
      close();
      return;
    }
    if (e.target.closest('[data-o2o-bag]')) {
      sfx()?.playUiClick?.();
      close();
      onOpenBagCoupons?.();
      return;
    }
    const copyBtn = e.target.closest('[data-o2o-copy]');
    if (copyBtn) {
      sfx()?.playUiClick?.();
      const code = copyBtn.dataset.o2oCopy || '';
      if (opened) await copyOwnedCoupon({
        authClient, progressStore, code,
        notify: (message, duration) => { if (!disposed && opened) hud?.toast?.(message, duration); },
      });
      return;
    }
    const claimBtn = e.target.closest('[data-o2o-claim]');
    if (claimBtn && !claimBtn.disabled) {
      handleClaim(claimBtn.dataset.o2oClaim);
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

  const unsubAuth = authClient?.onAuthChange?.((_user, { loggedIn, reason }) => {
    if (loggedIn && reason !== 'login' && reason !== 'register') return;
    claimingCouponId = '';
    pendingRequests.clear();
    close();
    currentMerchant = null;
  });

  const unsubProgress =
    typeof progressStore?.onChange === 'function'
      ? progressStore.onChange(() => {
          if (opened) render();
        })
      : null;

  function dispose() {
    disposed = true;
    close();
    unsubProgress?.();
    unsubAuth?.();
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    root.remove();
  }

  return {
    open,
    close,
    setMerchantData,
    get isOpen() {
      return opened;
    },
    getCurrentMerchant: () => currentMerchant,
    dispose,
  };
}
