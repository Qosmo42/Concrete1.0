import { EMOTES, EMOTE_PAGES } from '../player/Emotes.js';
import { getEmoteIconInner, renderEmoteGlyphSVG } from './EmoteIcons.js';

/**
 * 表情与动作轮盘（Tab）
 * - 现代二次元高净纯白 #ffffff + 2px 炭黑 #14181f 轮廓 + 荧光青柠 #ccf73a 撞色径向轮盘
 * - 全部 32 项采用统一极简几何线条 SVG 图标（EmoteIcons.js），绝无系统彩色 Emoji
 * - 中心炭黑青柠当前表情名，激活扇区荧光青柠 #ccf73a 高光配炭黑字/线，1–4 或滚轮换页，Esc 关闭
 */

const R_OUT = 194;
const R_IN = 78;
const R_DEAD = 44;
const N = 8;
const GLYPH_SIZE = 28;
const GLYPH_SCALE = (GLYPH_SIZE / 24).toFixed(4);

const EMOTE_WHEEL_CSS = `
body #lz-emote-wheel{
  position:fixed;inset:0;z-index:55;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;
  background:radial-gradient(circle at center,rgba(20,24,31,.24) 0%,rgba(20,24,31,.08) 56%,transparent 100%);
  user-select:none;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
}
body #lz-emote-wheel[hidden]{display:none!important}
body #lz-emote-wheel .ew-dial{
  position:relative;width:min(428px,86vw);aspect-ratio:1/1;
  filter:drop-shadow(6px 6px 0 rgba(20,24,31,.18));
}
body #lz-emote-wheel svg{width:100%;height:100%;overflow:visible}
body #lz-emote-wheel .ew-outer-ring{
  fill:none;stroke:#14181f;stroke-width:2.2;stroke-dasharray:6 5;opacity:.45;
}
body #lz-emote-wheel .ew-inner-ring{
  fill:#14181f;stroke:#ccf73a;stroke-width:2.5;
}
body #lz-emote-wheel .ew-slice .ew-wedge{
  fill:#ffffff;stroke:#14181f;stroke-width:2;
  transition:fill .12s ease,stroke-width .12s ease,filter .12s ease;
  cursor:pointer;
}
body #lz-emote-wheel .ew-slice.active .ew-wedge{
  fill:#ccf73a;stroke:#14181f;stroke-width:2.6;
  filter:url(#ew-lime-glow);
}
body #lz-emote-wheel .ew-slice.empty .ew-wedge{
  fill:#f4f6f9;stroke:rgba(20,24,31,.25);stroke-width:1.5;cursor:default;
}
body #lz-emote-wheel .ew-glyph{
  color:#14181f;stroke:currentColor;fill:none;pointer-events:none;
  transition:color .12s ease;
}
body #lz-emote-wheel .ew-glyph .ew-acc{stroke:#00b894;transition:stroke .12s ease}
body #lz-emote-wheel .ew-glyph .ew-fill{fill:currentColor;stroke:none}
body #lz-emote-wheel .ew-glyph .ew-acc-fill{fill:#00b894;stroke:none}
body #lz-emote-wheel .ew-slice.active .ew-glyph{color:#14181f}
body #lz-emote-wheel .ew-slice.active .ew-glyph .ew-acc{stroke:#14181f}
body #lz-emote-wheel .ew-slice.active .ew-glyph .ew-acc-fill{fill:#14181f}
body #lz-emote-wheel .ew-name{
  font-size:13px;fill:#14181f;text-anchor:middle;font-weight:800;pointer-events:none;
}
body #lz-emote-wheel .ew-slice.active .ew-name{fill:#14181f;font-weight:900}
body #lz-emote-wheel .ew-centre{
  position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  width:130px;display:flex;flex-direction:column;align-items:center;justify-content:center;
  text-align:center;gap:3px;pointer-events:none;
}
body #lz-emote-wheel .ew-preview{
  color:#ccf73a;display:flex;align-items:center;justify-content:center;
  transition:transform .14s ease;
}
body #lz-emote-wheel .ew-preview.has-cur{transform:scale(1.12)}
body #lz-emote-wheel .ew-preview svg{display:block;width:28px;height:28px}
body #lz-emote-wheel .ew-preview .ew-acc{stroke:#ccf73a;opacity:1}
body #lz-emote-wheel .ew-preview .ew-fill{fill:currentColor;stroke:none}
body #lz-emote-wheel .ew-preview .ew-acc-fill{fill:#ccf73a;stroke:none}
body #lz-emote-wheel .ew-title{
  font-size:15.5px;font-weight:900;letter-spacing:.03em;color:#ccf73a;line-height:1.15;
}
body #lz-emote-wheel .ew-hint{
  font-size:10px;font-weight:700;color:rgba(244,246,249,.78);max-width:116px;line-height:1.25;
}
body #lz-emote-wheel .ew-pages{
  display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:14px;
  background:#ffffff;border:2px solid #14181f;
  box-shadow:5px 5px 0 rgba(20,24,31,.16);
}
body #lz-emote-wheel .ew-pages button{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;
  padding:7px 12px;border-radius:9px;
  background:#f4f6f9;border:1.5px solid rgba(20,24,31,.18);
  color:#14181f;font-size:12.5px;font-weight:800;
  transition:background .12s,color .12s,transform .12s,box-shadow .12s;
}
body #lz-emote-wheel .ew-pages button:hover{
  background:#14181f;color:#ccf73a;border-color:#14181f;
}
body #lz-emote-wheel .ew-pages button.active{
  background:#14181f;color:#ccf73a;border-color:#14181f;
  box-shadow:3px 3px 0 #ccf73a;transform:translateY(-1px);
}
body #lz-emote-wheel .ew-pages button kbd{
  font:900 10.5px/1 var(--font-ui);padding:2px 5px;border-radius:4px;
  background:#ffffff;color:#14181f;border:1.5px solid #14181f;
}
body #lz-emote-wheel .ew-pages button.active kbd,
body #lz-emote-wheel .ew-pages button:hover kbd{
  background:#ccf73a;color:#14181f;border-color:#ccf73a;
}
body #lz-emote-wheel .ew-pages button small{
  font-size:10px;font-weight:700;opacity:.65;letter-spacing:.04em;
}
body #lz-emote-wheel .ew-close{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:none;align-items:center;justify-content:center;
  position:fixed;
  top:max(12px,env(safe-area-inset-top,0px));
  right:max(12px,env(safe-area-inset-right,0px));
  z-index:4;width:42px;height:42px;border-radius:50%;
  background:#ffffff;color:#14181f;
  border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.22);
  transition:background .12s ease,transform .12s ease;
}
body #lz-emote-wheel .ew-close svg{width:18px;height:18px;display:block}
body #lz-emote-wheel .ew-close:active{background:#ccf73a;transform:scale(.94)}
body.lz-touch-active #lz-emote-wheel .ew-close{display:inline-flex}
body.lz-touch-active #lz-emote-wheel .ew-pages button kbd,
body.lz-touch-active #lz-emote-wheel .ew-pages button small{display:none}
@media (pointer:coarse){
  body #lz-emote-wheel .ew-close{display:inline-flex}
  body #lz-emote-wheel .ew-pages button kbd,
  body #lz-emote-wheel .ew-pages button small{display:none}
}
@media (max-width:768px) and (orientation:portrait){
  body #lz-emote-wheel{
    gap:12px;
    padding:max(12px,env(safe-area-inset-top,0px)) 10px max(14px,env(safe-area-inset-bottom,0px));
    box-sizing:border-box;
  }
  body #lz-emote-wheel .ew-close{display:inline-flex}
  body #lz-emote-wheel .ew-dial{width:clamp(216px,min(80%,54vh),336px)}
  body #lz-emote-wheel .ew-centre{width:34%;max-width:112px;gap:2px}
  body #lz-emote-wheel .ew-preview svg{width:22px;height:22px}
  body #lz-emote-wheel .ew-title{font-size:13.5px}
  body #lz-emote-wheel .ew-hint{font-size:9.5px;max-width:96px}
  body #lz-emote-wheel .ew-pages{
    max-width:calc(100% - 20px);box-sizing:border-box;
    overflow-x:auto;flex-wrap:nowrap;gap:5px;padding:5px 6px;
    scrollbar-width:none;-webkit-overflow-scrolling:touch;
  }
  body #lz-emote-wheel .ew-pages::-webkit-scrollbar{display:none}
  body #lz-emote-wheel .ew-pages button{
    white-space:nowrap;flex-shrink:0;padding:7px 11px;font-size:12px;gap:4px;
  }
  body #lz-emote-wheel .ew-pages button kbd,
  body #lz-emote-wheel .ew-pages button small{display:none}
}
@media (max-height:560px) and (orientation:landscape){
  body #lz-emote-wheel{
    gap:8px;
    padding:max(6px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
    box-sizing:border-box;
  }
  body #lz-emote-wheel .ew-close{display:inline-flex;width:38px;height:38px}
  body #lz-emote-wheel .ew-dial{width:clamp(158px,min(60vh,46vw),272px)}
  body #lz-emote-wheel .ew-centre{width:33%;max-width:94px;gap:1px}
  body #lz-emote-wheel .ew-preview svg{width:18px;height:18px}
  body #lz-emote-wheel .ew-title{font-size:12px}
  body #lz-emote-wheel .ew-hint{font-size:8.5px;max-width:84px;line-height:1.2}
  body #lz-emote-wheel .ew-pages{
    max-width:calc(100% - 24px);box-sizing:border-box;
    overflow-x:auto;flex-wrap:nowrap;gap:5px;padding:4px 6px;
    scrollbar-width:none;-webkit-overflow-scrolling:touch;
  }
  body #lz-emote-wheel .ew-pages::-webkit-scrollbar{display:none}
  body #lz-emote-wheel .ew-pages button{
    white-space:nowrap;flex-shrink:0;padding:5px 10px;font-size:11.5px;gap:4px;
  }
  body #lz-emote-wheel .ew-pages button kbd,
  body #lz-emote-wheel .ew-pages button small{display:none}
}
`;

function slicePath(i, rIn = R_IN, rOut = R_OUT) {
  const gap = 0.022;
  const a0 = ((i - 0.5) / N) * Math.PI * 2 + gap;
  const a1 = ((i + 0.5) / N) * Math.PI * 2 - gap;
  const p = (r, a) => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
  return `M${p(rIn, a0)} L${p(rOut, a0)} A${rOut} ${rOut} 0 0 1 ${p(rOut, a1)} L${p(rIn, a1)} A${rIn} ${rIn} 0 0 0 ${p(rIn, a0)}Z`;
}

export function createEmoteWheel({ player, toast, sound = null, onTriggerEmote = null, canOpen = null }) {
  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);
  const wheelAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const wheelSig = wheelAbortCtrl ? { signal: wheelAbortCtrl.signal } : undefined;
  const wheelCaptureSig = wheelAbortCtrl ? { capture: true, signal: wheelAbortCtrl.signal } : { capture: true };
  const wheelWheelSig = wheelAbortCtrl
    ? { passive: false, capture: true, signal: wheelAbortCtrl.signal }
    : { passive: false, capture: true };
  let styleEl = document.getElementById('lz-emote-wheel-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'lz-emote-wheel-style';
    styleEl.textContent = EMOTE_WHEEL_CSS;
    document.head.appendChild(styleEl);
  }
  const root = document.createElement('div');
  root.id = 'lz-emote-wheel';
  root.hidden = true;
  root.innerHTML = `
    <button type="button" class="ew-close" data-ew-close aria-label="关闭表情轮盘">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    <div class="ew-dial">
      <svg viewBox="-208 -208 416 416">
        <defs>
          <filter id="ew-lime-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#ccf73a" flood-opacity="0.72"/>
          </filter>
        </defs>
        <circle cx="0" cy="0" r="201" class="ew-outer-ring"/>
        <g class="ew-slices"></g>
        <circle cx="0" cy="0" r="70" class="ew-inner-ring"/>
      </svg>
      <div class="ew-centre">
        <div class="ew-preview">${renderEmoteGlyphSVG('action', 26)}</div>
        <b class="ew-title">表情与动作</b>
        <small class="ew-hint">指向一格 · 松开 Tab</small>
      </div>
    </div>
    <nav class="ew-pages">${EMOTE_PAGES.map(
      (p, i) => `<button type="button" data-page="${p.id}"><kbd>${i + 1}</kbd><span class="ew-plabel">${p.label}</span><small>${p.en}</small></button>`
    ).join('')}</nav>`;
  document.body.appendChild(root);

  const svgG = root.querySelector('.ew-slices');
  const preview = root.querySelector('.ew-preview');
  const title = root.querySelector('.ew-title');
  const hint = root.querySelector('.ew-hint');
  const dial = root.querySelector('.ew-dial');

  const isTouchUi = () =>
    typeof document !== 'undefined' &&
    (document.body.classList.contains('lz-touch-active') ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(pointer: coarse)')?.matches &&
        (navigator.maxTouchPoints || 0) > 0));

  let opened = false;
  let disposed = false;
  let prevInputLocked = false;
  let page = 'action';
  let selected = -1;
  let tabDownAt = 0;
  let tabHeld = false;

  const BLOCKING_MODAL_SELECTORS = [
    '#game-menu:not([hidden])',
    '.wmap.lz-overlay:not([hidden])',
    '#lz-school-modal:not([hidden])',
    '#lz-photo-preview:not([hidden])',
    '#lz-rename-modal:not([hidden])',
    '#lz-auth-modal:not([hidden])',
    '#lz-garage:not([hidden])',
    '#lz-leaderboard-modal:not([hidden])',
    '#lz-friends-overlay:not([hidden])',
    '#lz-o2o-modal:not([hidden])',
    '#lz-char-creator:not([hidden])',
    '#lz-rush-setup:not([hidden])',
    '#lz-rush-result:not([hidden])',
    '#lz-receipt-modal:not([hidden])',
    '.lz-sg-backdrop.is-open',
    '.lz-ops-modal:not([hidden])',
  ];

  function hasActiveBlockingModal() {
    if (typeof canOpen === 'function' && !canOpen()) return true;
    for (let i = 0; i < BLOCKING_MODAL_SELECTORS.length; i++) {
      if (document.querySelector(BLOCKING_MODAL_SELECTORS[i])) return true;
    }
    return false;
  }

  const items = () => EMOTES.filter((e) => e.page === page).slice(0, N);

  function render() {
    const list = items();
    let html = '';
    for (let i = 0; i < N; i++) {
      const e = list[i];
      const active = i === selected && !!e;
      const a = (i / N) * Math.PI * 2;
      const rOut = active ? R_OUT + 4 : R_OUT;
      const rIn = active ? R_IN - 2 : R_IN;
      const rMid = (rIn + rOut) / 2;
      const x = Math.sin(a) * rMid;
      const y = -Math.cos(a) * rMid;
      const gx = (x - GLYPH_SIZE / 2).toFixed(1);
      const gy = (y - 23).toFixed(1);
      html += `<g class="ew-slice${e ? '' : ' empty'}${active ? ' active' : ''}" data-i="${i}">
        <path class="ew-wedge" d="${slicePath(i, rIn, rOut)}"></path>
        ${
          e
            ? `<g class="ew-glyph" transform="translate(${gx}, ${gy}) scale(${GLYPH_SCALE})">${getEmoteIconInner(e.id)}</g><text x="${x.toFixed(1)}" y="${(y + 22).toFixed(1)}" class="ew-name">${e.name}</text>`
            : ''
        }
      </g>`;
    }
    svgG.innerHTML = html;
    root.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
    const cur = list[selected];
    const pageMeta = EMOTE_PAGES.find((p) => p.id === page) || EMOTE_PAGES[0];
    const touchUi = isTouchUi();
    if (cur) {
      preview.innerHTML = renderEmoteGlyphSVG(cur.id, 28);
      preview.classList.add('has-cur');
      title.textContent = cur.name;
      hint.textContent = cur.loop ? '持续动作 · 移动即停' : touchUi ? '轻点播放' : '点击或松开 Tab 播放';
    } else {
      preview.innerHTML = renderEmoteGlyphSVG(page, 26);
      preview.classList.remove('has-cur');
      title.textContent = pageMeta.label;
      hint.textContent = touchUi ? '点选动作 · 点空白关闭' : '指向一格 · 滚轮换页';
    }
  }

  function open() {
    if (opened || disposed) return;
    if (hasActiveBlockingModal()) return;
    if (player.mode !== 'foot') {
      toast && toast(isTouchUi() ? '骑车时不能做表情动作，请先下车' : '骑车时不能做表情动作，先按 E 下车');
      return;
    }
    opened = true;
    selected = -1;
    prevInputLocked = Boolean(
      typeof player.isInputLocked === 'function' ? player.isInputLocked() : player.inputLocked
    );
    root.hidden = false;
    player.setInputLocked(true);
    sfx()?.playEmoteOpen?.();
    render();
  }
  function close() {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    player.setInputLocked(prevInputLocked);
    prevInputLocked = false;
  }
  function choose(i) {
    const e = items()[i];
    if (!e) return;
    close();
    sfx()?.playEmotePop?.();
    sfx()?.playEmoteSpecial?.(e.id);
    player.playEmote(e.id);
    onTriggerEmote?.(e.id, e);
  }
  function setPage(id) {
    if (page !== id) sfx()?.playEmotePage?.();
    page = id;
    selected = -1;
    render();
  }

  function pickFromPointer(clientX, clientY) {
    const r = dial.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const scale = r.width / 416;
    if (Math.hypot(dx, dy) < R_DEAD * scale) return -1;
    let a = Math.atan2(dx, -dy);
    if (a < 0) a += Math.PI * 2;
    return Math.round(a / ((Math.PI * 2) / N)) % N;
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Tab') {
        if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
        if (!opened && hasActiveBlockingModal()) return;
        e.preventDefault();
        if (e.repeat) return;
        if (!player.enabled) return;
        if (player.photo && player.mode !== 'foot') return;
        if (!opened) {
          open();
          if (opened) {
            tabDownAt = performance.now();
            tabHeld = true;
          }
        } else {
          close();
        }
        return;
      }
      if (!opened) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      } else if (/^Digit[1-4]$/.test(e.code)) {
        setPage(EMOTE_PAGES[Number(e.code.slice(5)) - 1].id);
      }
    },
    wheelCaptureSig
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code !== 'Tab' || !opened) return;
      tabHeld = false;
      const held = performance.now() - tabDownAt;
      if (held > 260 && selected >= 0) choose(selected);
    },
    wheelCaptureSig
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!opened) return;
      const i = pickFromPointer(e.clientX, e.clientY);
      if (i !== selected) {
        selected = i;
        if (i >= 0 && items()[i]) sfx()?.playUiHover?.();
        render();
      }
    },
    wheelSig
  );
  root.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-ew-close]')) {
      e.preventDefault();
      close();
      return;
    }
    const pageBtn = e.target.closest('[data-page]');
    if (pageBtn) {
      e.preventDefault();
      setPage(pageBtn.dataset.page);
      return;
    }
    if (e.target.closest('.ew-pages')) return;
    const isTouchPointer = e.pointerType === 'touch' || isTouchUi();
    if (isTouchPointer && !e.target.closest('.ew-dial')) {
      e.preventDefault();
      close();
      return;
    }
    const i = pickFromPointer(e.clientX, e.clientY);
    if (i >= 0 && items()[i]) {
      e.preventDefault();
      choose(i);
      if (!isTouchPointer) {
        const c = document.getElementById('viewport');
        if (c && c.requestPointerLock) {
          try {
            const p = c.requestPointerLock();
            if (p && p.catch) p.catch(() => {});
          } catch (err) {
            /* ignore */
          }
        }
      }
    } else if (!e.target.closest('.ew-dial')) {
      close();
    }
  });
  window.addEventListener(
    'wheel',
    (e) => {
      if (!opened) return;
      e.preventDefault();
      const idx = EMOTE_PAGES.findIndex((p) => p.id === page);
      const next = (idx + (e.deltaY > 0 ? 1 : -1) + EMOTE_PAGES.length) % EMOTE_PAGES.length;
      setPage(EMOTE_PAGES[next].id);
    },
    wheelWheelSig
  );
  window.addEventListener('blur', close, wheelSig);

  function dispose() {
    if (disposed) return;
    disposed = true;
    close();
    try {
      wheelAbortCtrl?.abort();
    } catch {
      // ignore
    }
    root.remove();
  }

  return {
    open,
    close,
    dispose,
    toggle: () => (opened ? close() : open()),
    setPage,
    get page() {
      return page;
    },
    get isOpen() {
      return opened;
    },
  };
}
