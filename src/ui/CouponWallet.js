import { escapeHtml as esc } from './SafeDom.js';
import { couponValidity, isUsableCoupon } from '../game/CouponTerms.js';
export { isUsableCoupon };

export const COUPON_WALLET_CSS = `
/* ===== 我的 O2O 合作门店优惠券弹窗 (#lz-o2o-coupons-modal，Anime Neo-Pop) ===== */
#lz-o2o-coupons-modal{
  position:fixed;inset:0;z-index:var(--lz-z-modal,56);
  display:grid;place-items:center;padding:18px;
  background:var(--lz-backdrop,rgba(16,22,32,.44));
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
  font-family:var(--font-ui,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
}
#lz-o2o-coupons-modal[hidden]{display:none!important}
.oc-shell{
  width:min(760px,95vw);max-height:min(720px,90vh);
  display:flex;flex-direction:column;overflow:hidden;
  border-radius:var(--lz-r-xl,20px);
  background:var(--lz-bg,#f4f6f9);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.20);
}
.oc-hd{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:14px 18px;background:var(--lz-white,#ffffff);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.oc-hd-l{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.oc-hd-ico{
  width:36px;height:36px;border-radius:10px;display:grid;place-items:center;flex:none;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);box-shadow:2px 2px 0 var(--lz-ink,#14181f);
}
.oc-hd-ico svg{width:18px;height:18px}
.oc-kicker{font:900 10px/1 var(--font-display,sans-serif);letter-spacing:.12em;color:var(--lz-sub,#5b6675);text-transform:uppercase}
.oc-title{margin-top:2px;font:900 18px/1.15 var(--font-ui,sans-serif);color:var(--lz-ink,#14181f)}
.oc-hd-r{display:flex;align-items:center;gap:8px;flex-shrink:0}
.oc-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:7px 12px;border-radius:9px;white-space:nowrap;flex-shrink:0;
  border:2px solid var(--lz-ink,#14181f);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  font:800 12.5px/1 var(--font-ui,sans-serif);
  box-shadow:2px 2px 0 rgba(20,24,31,.14);
}
body.lz-touch-active .oc-kbd-hint{display:none}
@media (pointer:coarse){
  .oc-kbd-hint{display:none}
}
.oc-btn:hover{background:var(--lz-lime,#ccf73a)}
.oc-btn.primary{background:var(--lz-lime,#ccf73a)}
.oc-body{flex:1;min-height:0;overflow-y:auto;padding:16px 18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
.oc-empty{
  grid-column:1/-1;padding:28px 18px;text-align:center;
  border-radius:14px;background:var(--lz-white,#ffffff);
  border:2px dashed var(--lz-border-soft,#cbd5e1);
  color:var(--lz-sub,#5b6675);font:700 13.5px/1.65 var(--font-ui,sans-serif);
}
.oc-card{
  display:flex;flex-direction:column;gap:8px;padding:13px 14px;
  border-radius:14px;background:var(--lz-white,#ffffff);
  border:2px solid var(--lz-ink,#14181f);box-shadow:3px 3px 0 rgba(20,24,31,.14);
}
.oc-card.is-used,.oc-card.is-expired{opacity:.68}
.oc-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.oc-card-merchant{font:900 14.5px/1.2 var(--font-ui,sans-serif);color:var(--lz-ink,#14181f)}
.oc-status{
  padding:3px 8px;border-radius:999px;font:900 11px/1 var(--font-ui,sans-serif);
  border:1.5px solid var(--lz-ink,#14181f);background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
}
.oc-status.used{background:#eef2f7;color:#5b6675}
.oc-status.expired{background:#ffe8ec;color:#b42318}
.oc-card-desc{font:700 12.5px/1.4 var(--font-ui,sans-serif);color:var(--lz-sub,#5b6675)}
.oc-code-row{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:7px 10px;border-radius:9px;background:var(--lz-surface-soft,#eef2f7);
  border:1.5px solid var(--lz-ink,#14181f);
}
.oc-code{font:900 13px/1 monospace;letter-spacing:.04em;color:var(--lz-ink,#14181f);font-variant-numeric:tabular-nums;user-select:text}
.oc-card-meta{font:700 11.5px/1.3 var(--font-ui,sans-serif);color:var(--lz-sub,#5b6675);font-variant-numeric:tabular-nums}
@media (max-width:768px) and (orientation:portrait){
  #lz-o2o-coupons-modal{padding:10px;box-sizing:border-box}
  .oc-shell{width:100%;max-height:92%;border-radius:16px}
  .oc-hd{padding:10px 12px;gap:8px;flex-wrap:wrap}
  .oc-hd-ico{width:32px;height:32px}
  .oc-title{font-size:15px}
  .oc-hd-r{width:100%;justify-content:flex-end;gap:6px}
  .oc-btn{padding:6px 10px;font-size:12px}
  .oc-body{padding:12px;grid-template-columns:minmax(0,1fr);gap:10px}
}
@media (max-height:560px) and (orientation:landscape){
  #lz-o2o-coupons-modal{padding:8px;box-sizing:border-box}
  .oc-shell{width:min(740px,96%);max-height:94%;border-radius:14px}
  .oc-hd{padding:8px 12px;gap:8px}
  .oc-hd-ico{width:30px;height:30px}
  .oc-title{font-size:15px}
  .oc-btn{padding:6px 10px;font-size:12px}
  .oc-body{padding:10px 12px;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
}

`;

// 商户窗口和券包都从当前用户的云存档读取，不在组件中保留券码副本。
export function getAccountCoupons(authClient, progressStore) {
  if (!authClient?.getToken?.() || authClient.isLoggedIn?.() === false) return [];
  const entries = progressStore?.getCoupons?.() ?? progressStore?.getProfile?.()?.coupons;
  return Array.isArray(entries) ? entries : [];
}

function couponCode(coupon) {
  return String(typeof coupon === 'string' ? coupon : coupon?.code || coupon?.couponCode || '').trim();
}

export async function copyOwnedCoupon({ code, authClient, progressStore, notify }) {
  const token = authClient?.getToken?.();
  const owns = () =>
    token &&
    token === authClient.getToken() &&
    getAccountCoupons(authClient, progressStore).some((coupon) => couponCode(coupon) === code && isUsableCoupon(coupon));
  if (!code || !owns()) return false;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
      copied = true;
    }
  } catch {
    // 部分移动端浏览器没有剪贴板权限。
  }
  if (!copied && owns()) {
    const area = document.createElement('textarea');
    try {
      area.value = code;
      area.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(area);
      area.select();
      copied = Boolean(document.execCommand('copy'));
    } catch {
      copied = false;
    } finally {
      area.remove();
    }
  }
  if (owns()) notify?.(copied ? '已复制核销码' : '请在券包内手动复制核销码', 2400);
  return copied;
}

export function createCouponWallet({ authClient, progressStore, icon = '', sfx, toast, onOpen, onClose }) {
  let disposed = false;
  let opened = false;
  // 我的 O2O 合作门店优惠券弹窗 (#lz-o2o-coupons-modal，保留全部已领 LZCP 核销码查询与一键复制)
  const o2oCouponsEl = document.createElement('div');
  o2oCouponsEl.id = 'lz-o2o-coupons-modal';
  o2oCouponsEl.hidden = true;
  o2oCouponsEl.innerHTML = `
    <div class="oc-shell" role="dialog" aria-modal="true" aria-label="我的 O2O 合作门店优惠券">
      <header class="oc-hd">
        <div class="oc-hd-l">
          <span class="oc-hd-ico">${icon}</span>
          <div>
            <div class="oc-kicker">LIUZHOU O2O / COUPON WALLET</div>
            <div class="oc-title" data-oc-title>我的 O2O 合作门店优惠券</div>
          </div>
        </div>
        <div class="oc-hd-r">
          <button type="button" class="oc-btn" data-oc-refresh>刷新核销状态</button>
          <button type="button" class="oc-btn primary" data-oc-close>关闭<span class="oc-kbd-hint"> (Esc)</span></button>
        </div>
      </header>
      <div class="oc-body" data-oc-body></div>
    </div>
  `;
  document.body.appendChild(o2oCouponsEl);
  const ocTitleEl = o2oCouponsEl.querySelector('[data-oc-title]');
  const ocBodyEl = o2oCouponsEl.querySelector('[data-oc-body]');
  const ocRefreshBtn = o2oCouponsEl.querySelector('[data-oc-refresh]');
  let pending = null;
  const unsubCouponAuth = authClient?.onAuthChange?.((_user, { loggedIn, reason }) => {
    if (loggedIn && reason !== 'login' && reason !== 'register') return;
    pending?.abort();
    pending = null;
    close();
    ocTitleEl.textContent = '我的 O2O 合作门店优惠券';
    ocBodyEl.textContent = '';
  });

  const listCoupons = () => getAccountCoupons(authClient, progressStore);

  function render() {
    if (!ocBodyEl) return;
    const now = Date.now();
    const list = listCoupons();
    if (ocTitleEl) ocTitleEl.textContent = `我的 O2O 合作门店优惠券（共 ${list.length} 张）`;
    if (ocRefreshBtn) ocRefreshBtn.textContent = pending ? '同步中…' : '刷新核销状态';
    if (list.length === 0) {
      const isTouchUi =
        typeof document !== 'undefined' &&
        (document.body.classList.contains('lz-touch-active') ||
          (typeof window !== 'undefined' &&
            window.matchMedia?.('(pointer: coarse)')?.matches &&
            (navigator.maxTouchPoints || 0) > 0));
      const claimHint = isTouchUi ? '走近轻点交互按钮即可一键领券' : '走近按 <b>F</b> 即可一键领券';
      ocBodyEl.innerHTML = `<div class="oc-empty">暂未领取线下合作门店优惠券。<br/>打开地图的「福利商户」，选择营业中的门店。${claimHint}或用柳币兑换专属券。</div>`;
      return;
    }
    ocBodyEl.innerHTML = list
      .map((cp) => {
        const isRedeemed = cp.status === 'redeemed';
        const isExpired = !isRedeemed && !isUsableCoupon(cp, now);
        const statusCls = isRedeemed ? 'used' : isExpired ? 'expired' : '';
        const statusLbl = isRedeemed ? '已核销' : isExpired ? '已过期' : '待核销';
        const cardCls = isRedeemed ? ' is-used' : isExpired ? ' is-expired' : '';
        const code = couponCode(cp);
        const metaRight = couponValidity(cp);
        return `
          <article class="oc-card${cardCls}">
            <div class="oc-card-top">
              <div class="oc-card-merchant">${esc(cp.merchantName || cp.shopName || '柳州合作商户')}</div>
              <span class="oc-status ${statusCls}">${statusLbl}</span>
            </div>
            <div class="oc-card-desc">${esc(cp.title || cp.couponTitle || cp.discountText || '合作门店专享优惠券')}</div>
            ${
              code && !isRedeemed && !isExpired
                ? `<div class="oc-code-row"><span class="oc-code">${esc(code)}</span><button type="button" class="oc-btn" data-oc-copy="${esc(code)}">复制核销码</button></div>`
                : ''
            }
            ${cp.discountText && cp.discountText !== cp.title ? `<div class="oc-card-meta">${esc(cp.discountText)}</div>` : ''}
            ${cp.minSpendText ? `<div class="oc-card-meta">${esc(cp.minSpendText)}</div>` : ''}
            ${cp.address ? `<div class="oc-card-meta">${esc(cp.address)}</div>` : ''}
            <div class="oc-card-meta">${esc(cp.district || '柳州合作商圈')} · ${esc(metaRight)}</div>
          </article>
        `;
      })
      .join('');
  }

  async function refresh({ manual = false } = {}) {
    if (disposed || pending || typeof globalThis.fetch !== 'function') return listCoupons();
    let token = '';
    try {
      token = typeof authClient?.getToken === 'function' ? String(authClient.getToken() || '').trim() : '';
    } catch {
      token = '';
    }
    if (!token) return listCoupons();
    const apiBase = typeof authClient?.getApiBase === 'function' ? authClient.getApiBase().replace(/\/+$/, '') : '';
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10_000);
    pending = request;
    if (opened) render();
    try {
      const res = await globalThis.fetch(`${apiBase}/api/o2o/coupons/mine`, {
        method: 'GET',
        signal: request.signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('券包同步失败');
      const data = await res.json();
      const list = Array.isArray(data?.coupons) ? data.coupons : Array.isArray(data?.items) ? data.items : null;
      if (!data?.ok || !list) throw new Error('券包记录无效');
      if (
        disposed ||
        request !== pending ||
        token !== authClient?.getToken?.() ||
        (data?.saveRevision && data.saveRevision < progressStore?.getSaveRevision?.())
      )
        return listCoupons();
      if (typeof progressStore?.setCoupons === 'function') {
        // /mine 只含商户领取记录，不能因此移除系统邮件发放的券。
        const otherCoupons = listCoupons().filter((c) => !/^LZCP-/i.test(String(c?.code || c || '').trim()));
        progressStore.setCoupons([...list, ...otherCoupons]);
      }
    } catch {
      if (!disposed && manual && request === pending && opened) {
        toast('券包刷新失败，请稍后重试', 2400);
      }
    } finally {
      clearTimeout(timeout);
      if (pending === request) {
        pending = null;
        if (!disposed && opened) render();
      }
    }
    return listCoupons();
  }

  function close() {
    if (!opened) return false;
    opened = false;
    o2oCouponsEl.hidden = true;
    ocBodyEl.textContent = '';
    onClose();
    return true;
  }

  function open() {
    if (disposed) return false;
    onOpen();
    opened = true;
    o2oCouponsEl.hidden = false;
    try {
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    } catch {
      /* ignore */
    }
    render();
    void refresh();
    return true;
  }

  o2oCouponsEl.addEventListener('click', (e) => {
    if (e.target === o2oCouponsEl || e.target.closest('[data-oc-close]')) {
      sfx()?.playUiClick?.();
      close();
      return;
    }
    if (e.target.closest('[data-oc-refresh]')) {
      sfx()?.playUiClick?.();
      void refresh({ manual: true });
      return;
    }
    const copyBtn = e.target.closest('[data-oc-copy]');
    if (copyBtn) {
      const code = copyBtn.dataset.ocCopy || '';
      sfx()?.playUiClick?.();
      if (opened)
        void copyOwnedCoupon({
          code,
          authClient,
          progressStore,
          notify: (message, duration) => {
            if (!disposed && opened) toast(message, duration);
          },
        });
    }
  });

  const keys = new AbortController();
  window.addEventListener(
    'keydown',
    (e) => {
      if (opened && e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    },
    { capture: true, signal: keys.signal }
  );

  const unsubscribe = progressStore?.onChange?.((_profile, { reason }) => {
    if (opened && (reason.startsWith('coupons:') || reason === 'hydrateFromServer' || reason === 'staleRevisionSync'))
      render();
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    pending?.abort();
    pending = null;
    keys.abort();
    unsubCouponAuth?.();
    unsubscribe?.();
    o2oCouponsEl.remove();
  }

  return {
    open,
    close,
    refresh,
    dispose,
    isOpen: () => opened,
    activeCount: () => listCoupons().filter((c) => isUsableCoupon(c)).length,
  };
}
