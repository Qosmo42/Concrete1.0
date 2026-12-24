/**
 * 网上柳州（LIUZHOU ONLINE）· 城市手记主页与四个个人展台「柳州生活中心」主弹窗（LifestyleHubModal）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop）：
 * - 云白底 #f4f6f9 + 纯白卡片 #ffffff + 炭黑硬描边 #14181f + 荧光青柠 #ccf73a（严禁配白字）
 * - Z-Index 严格使用 var(--lz-z-modal, 56)，0 系统 Emoji，全量 20×20 线性 SVG，tabular-nums
 * - 统一收口 4 大个人第二人生消费入口（全城排面烟花/16屏/红包雨/星海加场统一归口运营后台 `/admin/` 投放，前端仅保留全服接收与渲染）：
 *     1. fashion   高定潮牌   -> FashionStoreModal.mountIntoContainer
 *     2. estate    柳州安居   -> RealEstateModal.mountPropertiesInto（含 5 套房产 + 1802 精装 + 城市典藏摆件）
 *     3. pets      萌宠伙伴   -> RealEstateModal.mountPetsInto
 *     4. boats     私家船坞   -> BoatDockModal.mountIntoContainer
 * - 切签与关闭时严格卸载旧面板（unmountFromContainer / unmountEmbedded），确保任意时刻最多仅 1 个 3D 实时棚拍视口运行。
 */

const STYLE_ID = 'lz-lifestyle-hub-modal-style-v1';

const ICON = Object.freeze({
  hub: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5l1.9 4.9 4.9 1.9-4.9 1.9L10 16.1l-1.9-4.9-4.9-1.9 4.9-1.9L10 2.5z"/></svg>`,
  fashion: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6.8 3.6L10 5.6l3.2-2 3.2 2.4-1.8 3.4-1.6-.8V16.4H7V8.6l-1.6.8-1.8-3.4 3.2-2.4z"/></svg>`,
  estate: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.2L10 3.4l7 5.8"/><path d="M5 8.2v8.2h10V8.2"/><path d="M8.5 16.4v-4.2h3v4.2"/></svg>`,
  pets: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.2" cy="7.2" r="1.6"/><circle cx="13.8" cy="7.2" r="1.6"/><circle cx="10" cy="5.4" r="1.6"/><path d="M6.2 13.8c0-2.1 1.7-3.6 3.8-3.6s3.8 1.5 3.8 3.6c0 1.4-1.1 2.4-2.5 2.4h-2.6c-1.4 0-2.5-1-2.5-2.4z"/></svg>`,
  boats: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13.2h14l-1.8 3.2H4.8L3 13.2z"/><path d="M10 13.2V4.4l5.2 6.8H10"/><path d="M2.6 17.8c2-.9 4-.9 6 0s4 .9 6 0 2.8-.6 3.2-.4"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.5 7.4L10 10.2l2.5-2.8M10 10.2v4.4M7.7 11.4h4.6M7.7 13.3h4.6"/></svg>`,
  crown: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 14.8L4.6 6.4l3.8 3.2L10 4.6l1.6 5 3.8-3.2 1.4 8.4H3.2z"/><path d="M3.8 16.8h12.4"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
});

export const LIFESTYLE_HUB_TABS = Object.freeze([
  Object.freeze({ id: 'fashion', label: '高定潮牌', sub: '万象高定与动作皮肤', icon: 'fashion' }),
  Object.freeze({ id: 'estate', label: '柳州安居', sub: '5大地标房产与精装摆件', icon: 'estate' }),
  Object.freeze({ id: 'pets', label: '萌宠伙伴', sub: '3D 伴行萌宠与配饰', icon: 'pets' }),
  Object.freeze({ id: 'boats', label: '私家船坞', sub: '游艇画舫摩托艇', icon: 'boats' }),
]);

const HOME = { id:'notes', label:'柳州手记' };
const VALID_TAB_IDS = new Set([HOME.id, ...LIFESTYLE_HUB_TABS.map(t => t.id)]);

const CSS = `
#lz-lifestyle-hub-modal{
  position:fixed;inset:0;z-index:var(--lz-z-modal,56);
  display:grid;place-items:center;
  box-sizing:border-box;
  padding:clamp(8px,1.6vh,18px) clamp(8px,1.8vw,22px);
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
}
#lz-lifestyle-hub-modal[hidden]{display:none!important}
.lsh-backdrop{
  position:absolute;inset:0;
  background:var(--lz-backdrop,rgba(16,22,32,.46));
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
}
body.lz-no-blur .lsh-backdrop{
  backdrop-filter:none!important;-webkit-backdrop-filter:none!important;
  background:rgba(16,22,32,.74)!important;
}
.lsh-shell{
  position:relative;z-index:1;
  width:min(1180px,96vw);height:min(820px,92vh);
  display:flex;flex-direction:column;overflow:hidden;
  border-radius:var(--lz-r-xl,20px);
  background:
    radial-gradient(ellipse 60% 34% at 52% 0%,rgba(204,247,58,.18),transparent 62%),
    var(--lz-bg,#f4f6f9);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.22));
  animation:lshPop .16s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
@keyframes lshPop{from{opacity:0;transform:scale(.986) translateY(6px)}to{opacity:1;transform:none}}

.lsh-hd{
  flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding:11px 18px;background:var(--lz-white,#ffffff);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.lsh-hd-l{display:flex;align-items:center;gap:11px;min-width:0}
.lsh-home{
  all:unset;cursor:pointer;display:flex;align-items:center;gap:7px;border-radius:11px;
  border:2px solid var(--lz-ink,#14181f);background:#fff;font:900 14px/1 var(--font-ui,sans-serif);
  padding:8px 11px;box-shadow:2px 2px 0 var(--lz-ink,#14181f);white-space:nowrap;
}
.lsh-home svg{width:18px;height:18px}
.lsh-home:hover,.lsh-home[aria-pressed=true]{background:var(--lz-lime,#ccf73a)}
.lsh-home:focus-visible,.lsh-tab:focus-visible,.lsh-close:focus-visible{outline:3px solid #0c6b58;outline-offset:2px}
.lsh-ico{
  width:36px;height:36px;border-radius:10px;flex:none;
  display:grid;place-items:center;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);box-shadow:2.5px 2.5px 0 var(--lz-ink,#14181f);
}
.lsh-ico svg{width:19px;height:19px}
.lsh-kicker{font:900 10px/1 var(--font-display,sans-serif);letter-spacing:.13em;color:var(--lz-sub,#5b6675);text-transform:uppercase}
.lsh-title{margin-top:2px;font:900 19px/1.15 var(--font-ui,sans-serif);color:var(--lz-ink,#14181f)}

.lsh-hd-r{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lsh-pill{
  display:inline-flex;align-items:center;gap:6px;
  padding:6px 11px;border-radius:999px;
  border:2px solid var(--lz-ink,#14181f);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  font:900 12.5px/1 var(--font-ui,sans-serif);
  box-shadow:2px 2px 0 rgba(20,24,31,.14);
  font-variant-numeric:tabular-nums;
}
.lsh-pill svg{width:15px;height:15px;flex:none}
.lsh-pill-tier{background:var(--lz-lime-soft,#f7fee0)}
.lsh-pill-tier span{max-width:132px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lsh-close{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;
  padding:7px 12px;border-radius:10px;
  border:2px solid var(--lz-ink,#14181f);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  font:900 12.5px/1 var(--font-ui,sans-serif);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
  transition:transform .1s,background .12s;
}
.lsh-close svg{width:15px;height:15px}
.lsh-close:hover{background:var(--lz-lime,#ccf73a);transform:translateY(-1px)}

.lsh-tabs{
  flex:none;display:flex;align-items:center;gap:8px;overflow-x:auto;
  padding:9px 18px;background:var(--lz-surface-soft,#eef2f7);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.lsh-tab{
  all:unset;box-sizing:border-box;cursor:pointer;flex:none;
  display:inline-flex;align-items:center;gap:7px;
  padding:8px 14px;border-radius:10px;
  border:2px solid var(--lz-ink,#14181f);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  font:900 13px/1 var(--font-ui,sans-serif);
  box-shadow:2px 2px 0 rgba(20,24,31,.14);
  transition:transform .1s,background .12s,box-shadow .12s;
}
.lsh-tab svg{width:16px;height:16px;flex:none}
.lsh-tab:hover{transform:translateY(-1px);background:var(--lz-lime-soft,#f7fee0)}
.lsh-tab.is-active{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
}

.lsh-stage{
  flex:1;min-height:0;position:relative;overflow:hidden;
  display:flex;flex-direction:column;
  background:var(--lz-bg,#f4f6f9);
}
.lsh-panel-host{
  flex:1;min-height:0;width:100%;height:100%;
  display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;
}
.lsh-panel-host > *{flex:1;min-height:0}
.lsh-loading{
  flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
  padding:32px;color:var(--lz-sub,#5b6675);font:800 14px/1.4 var(--font-ui,sans-serif);
}
.lsh-loading-badge{
  padding:5px 12px;border-radius:999px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);font:900 11.5px/1 var(--font-display,sans-serif);
  letter-spacing:.1em;
}
.lsh-err{
  margin:24px auto;max-width:460px;padding:18px 20px;border-radius:14px;
  background:var(--lz-white,#ffffff);border:2px solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 rgba(20,24,31,.16);text-align:center;
  font:800 13.5px/1.6 var(--font-ui,sans-serif);
}

/* 竖屏手机（<=768px）：紧致单行顶栏 <=54px + 单行横滑 4 标签（私家船坞零裁切）+ 右上固定关闭钮 */
@media (max-width:768px){
  #lz-lifestyle-hub-modal{padding:6px}
  .lsh-shell{
    width:100%;max-width:100%;height:100%;max-height:100%;
    border-radius:16px;
  }
  .lsh-hd{
    padding:7px 10px;gap:6px;flex-wrap:nowrap;min-height:46px;
  }
  .lsh-hd-l{gap:7px;min-width:0;flex:1}
  .lsh-home{gap:4px;font-size:12px;padding:6px 7px;border-radius:8px}
  .lsh-home svg{width:14px;height:14px}
  .lsh-ico{width:28px;height:28px;border-radius:8px;box-shadow:2px 2px 0 var(--lz-ink,#14181f)}
  .lsh-ico svg{width:15px;height:15px}
  .lsh-kicker{display:none}
  .lsh-title{margin-top:0;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .lsh-hd-r{flex-wrap:nowrap;gap:6px;flex:none}
  .lsh-pill-tier{display:none}
  .lsh-pill{padding:5px 9px;font-size:12px;gap:4px;white-space:nowrap}
  .lsh-pill svg{width:13px;height:13px}
  .lsh-close{
    flex:0 0 auto;width:34px;height:34px;min-width:34px;padding:0;
    justify-content:center;border-radius:9px;touch-action:manipulation;
  }
  .lsh-close span{display:none}
  .lsh-tabs{
    padding:6px 8px;gap:5px;flex-wrap:nowrap;overflow-x:auto;
    -webkit-overflow-scrolling:touch;scrollbar-width:none;
  }
  .lsh-tabs::-webkit-scrollbar{display:none}
  .lsh-tab{
    padding:6px 8px;font-size:11.5px;gap:4px;white-space:nowrap;border-radius:9px;
    touch-action:manipulation;
  }
  .lsh-tab svg{width:13px;height:13px}
}

/* 短屏/横屏（<=560px 高且横屏，覆盖 874×290 / 874×402 / 980×440 / 820×520，零死区；桌面 1440×900 零影响） */
@media (max-height:560px) and (orientation:landscape){
  #lz-lifestyle-hub-modal{padding:5px}
  .lsh-shell{
    width:100%;max-width:100%;height:100%;max-height:100%;
    border-radius:14px;
    display:grid;
    grid-template-columns:auto minmax(0,1fr) auto;
    grid-template-rows:42px minmax(0,1fr);
  }
  .lsh-hd{display:contents}
  .lsh-hd-l{
    grid-row:1;grid-column:1;height:42px;padding:0 6px 0 10px;gap:6px;
    background:var(--lz-white,#ffffff);border-bottom:2px solid var(--lz-ink,#14181f);
    align-items:center;
  }
  .lsh-ico{width:24px;height:24px;border-radius:7px;box-shadow:1.5px 1.5px 0 var(--lz-ink,#14181f)}
  .lsh-ico svg{width:14px;height:14px}
  .lsh-kicker{display:none}
  .lsh-title{margin-top:0;font-size:13.5px;white-space:nowrap}
  .lsh-tabs{
    grid-row:1;grid-column:2;height:42px;padding:0 6px;gap:5px;
    background:var(--lz-white,#ffffff);border-bottom:2px solid var(--lz-ink,#14181f);
    flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;
    align-items:center;
  }
  .lsh-tabs::-webkit-scrollbar{display:none}
  .lsh-tab{
    padding:5px 9px;font-size:11.5px;gap:4px;border-radius:8px;white-space:nowrap;
    box-shadow:1.5px 1.5px 0 rgba(20,24,31,.14);touch-action:manipulation;
  }
  .lsh-tab svg{width:13px;height:13px}
  .lsh-hd-r{
    grid-row:1;grid-column:3;height:42px;padding:0 8px 0 4px;gap:6px;
    background:var(--lz-white,#ffffff);border-bottom:2px solid var(--lz-ink,#14181f);
    flex-wrap:nowrap;align-items:center;
  }
  .lsh-pill-tier{display:none}
  .lsh-pill{padding:4px 8px;font-size:11.5px;gap:4px;white-space:nowrap}
  .lsh-pill svg{width:13px;height:13px}
  .lsh-close{
    flex:0 0 auto;width:30px;height:30px;min-width:30px;padding:0;
    justify-content:center;border-radius:8px;touch-action:manipulation;
  }
  .lsh-close span{display:none}
  .lsh-stage{grid-row:2;grid-column:1 / -1;min-height:0;height:100%;overflow:hidden}
  .lsh-panel-host{overflow:hidden}
}
@media (max-height:350px) and (orientation:landscape){
  #lz-lifestyle-hub-modal{padding:3px}
  .lsh-shell{grid-template-rows:36px minmax(0,1fr);border-radius:12px}
  .lsh-hd-l,.lsh-tabs,.lsh-hd-r{height:36px}
  .lsh-tab{padding:3px 7px;font-size:11px}
  .lsh-close{width:28px;height:28px;min-width:28px}
}
@media(max-width:490px),(orientation:landscape) and (max-height:520px) {
  .lsh-kicker,.lsh-title{display:none}
  .lsh-home{padding:6px 8px;font-size:12px;gap:4px}
  .lsh-home svg{width:15px;height:15px}
}
@media (min-width:810px) and (min-height:561px){
  .lsh-shell{
    display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-rows:62px minmax(0,1fr);
  }
  .lsh-hd{display:contents}
  .lsh-hd-l,.lsh-hd-r,.lsh-tabs{
    height:100%;padding:0;flex-wrap:nowrap;white-space:nowrap;
    border-bottom:2px solid var(--lz-ink,#14181f);background:#fff;gap:8px;
  }
  .lsh-hd-l{grid-area:1/1;padding-left:16px;gap:15px}
  .lsh-hd-l>div{order:-1}
  .lsh-title{font-size:17px}
  .lsh-kicker{font-size:9px;letter-spacing:.063em}
  .lsh-tabs{grid-area:1/2;padding:0 7px 0 9px;scrollbar-width:thin}
  .lsh-tab,.lsh-home{padding:8px 10px;font-size:13px;gap:5px}
  .lsh-hd-r{grid-area:1/3;padding-right:16px}
  .lsh-pill{font-size:12px;padding:7px 10px}
  .lsh-stage{grid-area:2/1/3/-1}
}
@media (min-width:810px) and (max-width:1179px) and (min-height:561px) {
  .lsh-pill-tier{display:none}
}
@media (min-width:810px) and (max-width:984px) and (min-height:561px) {
  .lsh-hd-l>div{display:none}
}
@media (min-width:810px) and (max-width:924px) and (min-height:561px) {
  .lsh-tabs,.lsh-hd-r,.lsh-tab{gap:5px}
  .lsh-tab{padding-inline:7px}
  .lsh-close{padding:8px}
  .lsh-close span{display:none}
}
@media(max-width:490px) and (orientation:portrait){
  .lsh-tabs{gap:6px;justify-content:space-between;padding:6px 8px 8px}
  .lsh-tabs .lsh-tab{display:flex;flex:1;justify-content:center;padding:7px 3px;gap:4px;min-width:0;font-size:12px}
  .lsh-hd{padding:7px 9px 8px}
  .lsh-tabs .lsh-tab svg{width:12px;height:12px}
  .lsh-tabs .lsh-tab span{white-space:nowrap}
}
@media(max-width:361px) and (orientation:portrait){
  .lsh-tabs .lsh-tab svg{display:none}
}
@media(max-width:735px) and (orientation:landscape) {
  .lsh-home svg,.lsh-tabs .lsh-tab svg{display:none}
  .lsh-hd-r .lsh-pill{display:none}
}
`;

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  document.head.appendChild(st);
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

export function createLifestyleHubModal({
  progressStore = null,
  sound = null,
  hud = null,
  loadNotes = null,
  loadFashionPanel = null,
  loadRealEstatePanel = null,
  loadBoatDockPanel = null,
  onOpenChange = null,
} = {}) {
  ensureStyles();

  let root = null;
  let coinsEl = null;
  let tierEl = null;
  let tabsEl = null;
  let hostEl = null;
  let openState = false;
  let disposed = false;
  let activeTab = HOME.id;
  let mountSeq = 0;
  let activeUnmount = null;

  function ensureDom() {
    if (root) return root;
    if (typeof document === 'undefined' || !document.body) return null;
    root = document.createElement('div');
    root.id = 'lz-lifestyle-hub-modal';
    root.hidden = true;
    root.innerHTML = `
      <div class="lsh-backdrop" data-lsh-close></div>
      <div class="lsh-shell" role="dialog" aria-modal="true" aria-label="柳州生活中心">
        <header class="lsh-hd">
          <div class="lsh-hd-l">
            <button type="button" class="lsh-home" data-lsh-home title="回到手记首页" aria-pressed="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M2 3.8q4-1.5 8 1 4-2.5 8-1v12q-4-1.5-8 1-4-2.5-8-1zm8 1v12M5 7h2m-2 3h2m6-3h2"/></svg>
              柳州手记
            </button>
            <div>
              <div class="lsh-kicker">LIUZHOU LIFESTYLE HUB</div>
              <div class="lsh-title">柳州生活中心</div>
            </div>
          </div>
          <div class="lsh-hd-r">
            <span class="lsh-pill lsh-pill-tier" data-lsh-tier>${ICON.crown}<span>T1 · 柳州新市民</span></span>
            <span class="lsh-pill" data-lsh-coins>${ICON.coin}<span>¥0</span></span>
            <button type="button" class="lsh-close" data-lsh-close title="关闭 (Esc)">${ICON.close}<span>关闭</span></button>
          </div>
        </header>
        <nav class="lsh-tabs" data-lsh-tabs role="tablist" aria-label="生活中心分区">
          ${LIFESTYLE_HUB_TABS.map(
            (t) => `
              <button type="button" class="lsh-tab${t.id === activeTab ? ' is-active' : ''}" role="tab" aria-selected="${t.id === activeTab ? 'true' : 'false'}" data-lsh-tab="${t.id}" title="${t.sub}">
                ${ICON[t.icon] || ''}
                <span>${t.label}</span>
              </button>
            `
          ).join('')}
        </nav>
        <section class="lsh-stage">
          <div class="lsh-panel-host" data-lsh-host></div>
        </section>
      </div>
    `;
    document.body.appendChild(root);
    coinsEl = root.querySelector('[data-lsh-coins] span');
    tierEl = root.querySelector('[data-lsh-tier] span');
    tabsEl = root.querySelector('[data-lsh-tabs]');
    hostEl = root.querySelector('[data-lsh-host]');
    root.addEventListener('click', handleRootClick);
    return root;
  }

  function renderHeader() {
    if (!root) return;
    const isInf = Boolean(progressStore?.isInfiniteCoins?.());
    const coins = Math.max(0, Math.round(Number(progressStore?.getCoins?.() ?? progressStore?.getProfile?.()?.coins ?? 0) || 0));
    if (coinsEl) {
      coinsEl.textContent = isInf ? '¥∞' : `¥${coins.toLocaleString('zh-CN')}`;
    }
    const nw = progressStore?.getNetWorthSummary?.();
    if (tierEl) {
      const badge = nw?.tierBadge || 'T1';
      const title = nw?.tierTitle || '柳州新市民';
      const total = Math.max(0, Math.round(Number(nw?.totalNetWorth) || coins));
      tierEl.textContent = `${badge} · ${title}`;
      tierEl.title = `${badge} · ${title} · 身价 ¥${total.toLocaleString('zh-CN')}`;
    }
  }

  function renderTabs() {
    if (!tabsEl) return;
    root.querySelector('[data-lsh-home]').setAttribute('aria-pressed',String(activeTab===HOME.id));
    const btns = tabsEl.querySelectorAll('[data-lsh-tab]');
    for (let i = 0; i < btns.length; i++) {
      const btn = btns[i];
      const active = btn.dataset.lshTab === activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  function unmountActivePanel() {
    if (typeof activeUnmount === 'function') {
      const fn = activeUnmount;
      activeUnmount = null;
      try {
        fn();
      } catch (err) {
        console.warn('[LifestyleHubModal] unmount panel error:', err);
      }
    }
    if (hostEl) {
      hostEl.innerHTML = '';
    }
  }

  async function mountTab(tabId, subOpts = null) {
    const cleanTab = VALID_TAB_IDS.has(tabId) ? tabId : HOME.id;
    activeTab = cleanTab;
    renderTabs();
    renderHeader();

    const mySeq = ++mountSeq;
    unmountActivePanel();
    if (!hostEl) return false;

    const tabMeta = LIFESTYLE_HUB_TABS.find((t) => t.id === cleanTab) || HOME;
    hostEl.innerHTML = `
      <div class="lsh-loading">
        <span>正在打开「${tabMeta.label}」…</span>
      </div>
    `;

    try {
      let panel = null;
      if (cleanTab === HOME.id) {
        panel = await loadNotes?.();
      } else if (cleanTab === 'fashion') {
        panel = typeof loadFashionPanel === 'function' ? await loadFashionPanel() : null;
      } else if (cleanTab === 'estate' || cleanTab === 'pets') {
        panel = typeof loadRealEstatePanel === 'function' ? await loadRealEstatePanel() : null;
      } else if (cleanTab === 'boats') {
        panel = typeof loadBoatDockPanel === 'function' ? await loadBoatDockPanel() : null;
      }

      if (disposed || !openState || mySeq !== mountSeq || !hostEl) return false;
      if (!panel) {
        hostEl.innerHTML = `<div class="lsh-err">「${tabMeta.label}」模块暂未就绪，请稍后重试。</div>`;
        return false;
      }

      hostEl.innerHTML = '';
      if (cleanTab === HOME.id) {
        activeUnmount = panel.mount(hostEl, subOpts || {}, {close, setTab});
      } else if (cleanTab === 'fashion' && typeof panel.mountIntoContainer === 'function') {
        const fashionTab = typeof subOpts === 'string' ? subOpts : (subOpts?.tab || subOpts?.initialTab || null);
        panel.mountIntoContainer(hostEl, fashionTab);
        activeUnmount = () => panel.unmountFromContainer?.();
      } else if (cleanTab === 'estate' && typeof panel.mountPropertiesInto === 'function') {
        const estateOpts = {
          ...(subOpts && typeof subOpts === 'object' ? subOpts : {}),
          initialSubTab:
            subOpts && typeof subOpts === 'object'
              ? subOpts.initialSubTab || subOpts.subTab || (subOpts.tab && subOpts.tab !== 'pets' ? subOpts.tab : undefined)
              : typeof subOpts === 'string'
                ? subOpts
                : undefined,
          onCloseHost: () => close(),
        };
        panel.mountPropertiesInto(hostEl, estateOpts);
        activeUnmount = () => panel.unmountEmbedded?.();
      } else if (cleanTab === 'pets' && typeof panel.mountPetsInto === 'function') {
        const petOpts = {
          ...(subOpts && typeof subOpts === 'object' ? subOpts : {}),
          petId: typeof subOpts === 'string' ? subOpts : subOpts?.petId,
          onCloseHost: () => close(),
        };
        panel.mountPetsInto(hostEl, petOpts);
        activeUnmount = () => panel.unmountEmbedded?.();
      } else if (cleanTab === 'boats' && typeof panel.mountIntoContainer === 'function') {
        const dockRaw = typeof subOpts === 'string' ? subOpts : (subOpts?.dockId ?? subOpts?.dock ?? null);
        const dockId = typeof dockRaw === 'string' ? dockRaw : (dockRaw?.id || null);
        panel.mountIntoContainer(hostEl, {
          dockId: dockId || undefined,
          craftId: subOpts?.craftId,
          onRequestClose: () => close(),
        });
        activeUnmount = () => panel.unmountFromContainer?.();
      } else {
        hostEl.innerHTML = `<div class="lsh-err">「${tabMeta.label}」暂未提供内嵌视图接口。</div>`;
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[LifestyleHubModal] mountTab failed:', cleanTab, err);
      if (!disposed && openState && mySeq === mountSeq && hostEl) {
        hostEl.innerHTML = `<div class="lsh-err">加载「${tabMeta.label}」失败，请切换页签或关闭后重试。</div>`;
        hud?.toast?.(`加载「${tabMeta.label}」失败`, 2200);
      }
      return false;
    }
  }

  function handleRootClick(e) {
    if (e.target.closest('[data-lsh-close]')) {
      sound?.playUiClick?.();
      close();
      return;
    }
    if (e.target.closest('[data-lsh-home]')) {
      sound?.playUiClick?.();
      void mountTab(HOME.id);
      return;
    }
    const tabBtn = e.target.closest('[data-lsh-tab]');
    if (tabBtn) {
      const next = tabBtn.dataset.lshTab;
      if (next && VALID_TAB_IDS.has(next)) {
        sound?.playUiClick?.();
        if (next !== activeTab) {
          void mountTab(next);
        }
      }
    }
  }

  function handleKeyDown(e) {
    if (!openState) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      sound?.playUiClick?.();
      close();
    }
  }

  function open(tabId = null, subOpts = null) {
    if (disposed) return false;
    const el = ensureDom();
    if (!el) return false;
    const targetTab = tabId && VALID_TAB_IDS.has(tabId) ? tabId : HOME.id;
    const wasOpen = openState;
    openState = true;
    el.hidden = false;
    exitPointerLockSafe();
    if (!wasOpen) {
      if (typeof window !== 'undefined') {
        window.addEventListener('keydown', handleKeyDown, { capture: true });
      }
      onOpenChange?.(true);
    }
    void mountTab(targetTab, subOpts);
    return true;
  }

  function close() {
    if (!openState) return false;
    openState = false;
    mountSeq++;
    unmountActivePanel();
    if (root) root.hidden = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    }
    onOpenChange?.(false);
    return true;
  }

  function toggle(tabId = null, subOpts = null) {
    if (openState) {
      if (tabId && VALID_TAB_IDS.has(tabId) && tabId !== activeTab) {
        return open(tabId, subOpts);
      }
      return close();
    }
    return open(tabId, subOpts);
  }

  function setTab(tabId, subOpts = null) {
    if (!VALID_TAB_IDS.has(tabId)) return false;
    if (!openState) return open(tabId, subOpts);
    void mountTab(tabId, subOpts);
    return true;
  }

  function refresh() {
    if (openState) renderHeader();
  }

  let unsubProgress = null;
  if (typeof progressStore?.onChange === 'function') {
    unsubProgress = progressStore.onChange(() => {
      if (openState) renderHeader();
    });
  }

  function dispose() {
    if (disposed) return;
    close();
    disposed = true;
    try {
      unsubProgress?.();
    } catch {
      /* ignore */
    }
    if (root) {
      root.removeEventListener('click', handleRootClick);
      root.remove();
      root = null;
    }
    coinsEl = null;
    tierEl = null;
    tabsEl = null;
    hostEl = null;
  }

  return {
    get isOpen() {
      return openState;
    },
    get activeTab() {
      return activeTab;
    },
    tabs: LIFESTYLE_HUB_TABS,
    open,
    close,
    toggle,
    setTab,
    refresh,
    dispose,
  };
}
