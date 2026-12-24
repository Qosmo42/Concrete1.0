/**
 * 网上柳州（LIUZHOU ONLINE）· 全服柳江烟花盛典极简状态提示（FireworkShowHUD）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md & src/ui/ui-tokens.css：
 * - 极简零打扰：不提供任何特殊机位、强制视角或底部大工具栏，玩家以原生第一/第三人称自由漫步、仰望或自主前往全城各处观演
 * - 仅保留顶部细长状态胶囊（开演倒计时 / 实时幕次与进度）与开演前最后 10 秒全屏倒数
 * - 0 深色毛玻璃、0 系统 Emoji（全部使用线性 SVG）
 */

const FW_HUD_STYLE_ID = 'lz-firework-show-hud-style';

const FW_SVG = Object.freeze({
  spark: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.4l1.9 5.1 5.1 1.9-5.1 1.9L10 16.4l-1.9-5.1L3 9.4l5.1-1.9L10 2.4Z"/><path d="M15.8 3.2v2.4M14.6 4.4H17"/></svg>`,
  gift: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8.4" width="14" height="8.4" rx="1.6"/><path d="M2.4 5.8h15.2v2.6H2.4zM10 5.8v11"/><path d="M10 5.8c-.4-1.8-2.2-2.8-3.4-2-1.1.8-.6 2 1.2 2H10zm0 0c.4-1.8 2.2-2.8 3.4-2 1.1.8.6 2-1.2 2H10z"/></svg>`,
});

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtHms(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function fmtMmSs(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(FW_HUD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = FW_HUD_STYLE_ID;
  style.textContent = `
    #lz-fw-hud {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: var(--lz-z-race-hud, 36);
      font-family: var(--font-ui, "PingFang SC", "Noto Sans SC", system-ui, sans-serif);
    }
    #lz-fw-hud svg { width: 14px; height: 14px; flex-shrink: 0; }

    .lz-fw-top {
      position: fixed;
      top: 108px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      pointer-events: none;
      max-width: min(94vw, 660px);
    }
    .lz-fw-pill {
      position: relative;
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #fffdf8;
      color: #14181f;
      border: 2.2px solid #14181f;
      border-radius: 999px;
      padding: 5px 12px;
      box-shadow: 3px 3px 0 #14181f;
      font-weight: 800;
      font-size: 12.5px;
      line-height: 1.25;
      white-space: nowrap;
      max-width: 94vw;
      overflow: hidden;
    }
    .lz-fw-pill.is-live {
      background: #14181f;
      color: #fffdf8;
      border-color: #ccf73a;
      box-shadow: 3px 3px 0 #ccf73a;
    }
    .lz-fw-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 999px;
      background: #ccf73a;
      color: #14181f;
      border: 1.5px solid #14181f;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.02em;
    }
    .lz-fw-tag.pink { background: #ff8ec4; }
    .lz-fw-tag.gold { background: #ffd86b; }
    .lz-fw-title {
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 260px;
    }
    .lz-fw-timer {
      font-variant-numeric: tabular-nums;
      background: #14181f;
      color: #ccf73a;
      padding: 2px 7px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 900;
    }
    .lz-fw-pill.is-live .lz-fw-timer {
      background: #ccf73a;
      color: #14181f;
    }
    .lz-fw-gift-chip {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      border: 1.6px solid #14181f;
      background: #ffd86b;
      color: #14181f;
      font-size: 11.5px;
      font-weight: 900;
      cursor: pointer;
      transition: transform 0.1s ease, background 0.12s ease;
    }
    .lz-fw-gift-chip:hover { transform: scale(1.04); background: #ffe48d; }
    .lz-fw-pill-bar {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 3px;
      background: transparent;
      pointer-events: none;
    }
    .lz-fw-pill-bar-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #ff8ec4, #ffd86b, #ccf73a);
      transition: width 0.25s linear;
    }

    .lz-fw-cue-toast {
      pointer-events: none;
      background: #ffd86b;
      color: #14181f;
      border: 2px solid #14181f;
      border-radius: 999px;
      padding: 3px 13px;
      font-size: 12px;
      font-weight: 900;
      box-shadow: 3px 3px 0 #14181f;
    }

    /* 开演前最后 10 秒全屏倒数（纯氛围，无交互按钮） */
    .lz-fw-countdown {
      position: fixed;
      inset: 0;
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      z-index: 72;
    }
    .lz-fw-countdown.show { display: flex; }
    .lz-fw-countdown-num {
      font-size: clamp(92px, 18vw, 172px);
      font-weight: 900;
      line-height: 1;
      color: #ccf73a;
      -webkit-text-stroke: 5px #14181f;
      text-shadow: 8px 8px 0 #14181f;
      animation: lzFwPop 0.92s cubic-bezier(0.2, 0.9, 0.25, 1);
    }
    .lz-fw-countdown-sub {
      margin-top: 10px;
      background: #fffdf8;
      color: #14181f;
      border: 2.5px solid #14181f;
      border-radius: 999px;
      padding: 6px 18px;
      font-size: 15px;
      font-weight: 900;
      box-shadow: 4px 4px 0 #14181f;
    }
    @keyframes lzFwPop {
      0% { transform: scale(1.65); opacity: 0.2; }
      35% { transform: scale(0.95); opacity: 1; }
      100% { transform: scale(1.04); opacity: 1; }
    }

    @media (max-width: 760px) {
      .lz-fw-top { top: 96px; }
      .lz-fw-pill { font-size: 11.5px; padding: 4px 9px; gap: 6px; }
      .lz-fw-title { max-width: 145px; }
    }
    @media (max-height: 520px) {
      .lz-fw-top { top: 48px; max-width: min(88vw, 520px); }
      .lz-fw-pill { font-size: 11px; padding: 3px 9px; gap: 5px; }
      .lz-fw-title { max-width: 160px; }
      .lz-fw-timer { font-size: 11px; padding: 1px 6px; }
    }
  `;
  document.head.appendChild(style);
}

export function createFireworkShowHUD({
  onClaimGift = null,
  isGiftClaimed = () => false,
} = {}) {
  ensureStyles();

  const root = document.createElement('div');
  root.id = 'lz-fw-hud';
  root.innerHTML = `
    <div class="lz-fw-top" data-fw-top style="display:none;">
      <div class="lz-fw-pill" data-fw-pill>
        <span class="lz-fw-tag" data-fw-tag>${FW_SVG.spark}<span data-fw-tag-label>烟花盛典</span></span>
        <span class="lz-fw-title" data-fw-title>千人龙城夜 · 柳江烟花盛典</span>
        <span class="lz-fw-timer" data-fw-timer>00:00:00</span>
        <button type="button" class="lz-fw-gift-chip" data-fw-gift style="display:none;">${FW_SVG.gift}<span data-fw-gift-label>领庆典礼</span></button>
        <div class="lz-fw-pill-bar" data-fw-bar style="display:none;"><div class="lz-fw-pill-bar-fill" data-fw-bar-fill></div></div>
      </div>
      <div class="lz-fw-cue-toast" data-fw-cue style="display:none;"></div>
    </div>

    <div class="lz-fw-countdown" data-fw-countdown>
      <div class="lz-fw-countdown-num" data-fw-cd-num>10</div>
      <div class="lz-fw-countdown-sub" data-fw-cd-sub>百里柳江 · 烟花盛典即将绽放</div>
    </div>
  `;
  document.body.appendChild(root);

  const topEl = root.querySelector('[data-fw-top]');
  const pillEl = root.querySelector('[data-fw-pill]');
  const tagEl = root.querySelector('[data-fw-tag]');
  const tagLabelEl = root.querySelector('[data-fw-tag-label]');
  const titleEl = root.querySelector('[data-fw-title]');
  const timerEl = root.querySelector('[data-fw-timer]');
  const giftBtn = root.querySelector('[data-fw-gift]');
  const giftLabelEl = root.querySelector('[data-fw-gift-label]');
  const barWrap = root.querySelector('[data-fw-bar]');
  const barFill = root.querySelector('[data-fw-bar-fill]');
  const cueEl = root.querySelector('[data-fw-cue]');
  const cdEl = root.querySelector('[data-fw-countdown]');
  const cdNumEl = root.querySelector('[data-fw-cd-num]');
  const cdSubEl = root.querySelector('[data-fw-cd-sub]');

  let lastShowTop = null;
  let lastCueText = '';
  let lastIsLive = null;
  let lastTagClass = '';
  let lastTagText = '';
  let lastTitleText = '';
  let lastTimerText = '';
  let lastBarShow = null;
  let lastBarWidth = '';
  let lastGiftVisible = null;
  let lastGiftLabel = '';
  let lastCdVisible = null;
  let lastCdSub = '';
  let lastCountdownShown = -1;

  giftBtn.addEventListener('click', () => {
    if (isGiftClaimed?.()) return;
    onClaimGift?.();
  });

  function update(showState, { giftClaimed = false } = {}) {
    if (!showState) return;
    const claimed = Boolean(giftClaimed || isGiftClaimed?.());
    const phase = showState.phase || 'idle';
    const isLive = phase === 'playing' || phase === 'countdown' || phase === 'afterglow' || phase === 'paused';
    const showTop = isLive || Boolean(showState.inPreshow) || Boolean(showState.liveCueBanner);

    if (showTop !== lastShowTop) {
      lastShowTop = showTop;
      topEl.style.display = showTop ? 'flex' : 'none';
    }

    const cueText = showState.liveCueBanner ? String(showState.liveCueBanner) : '';
    if (cueText !== lastCueText) {
      lastCueText = cueText;
      if (cueText) {
        cueEl.textContent = cueText;
        cueEl.style.display = 'block';
      } else {
        cueEl.style.display = 'none';
      }
    }

    if (showTop) {
      if (isLive !== lastIsLive) {
        lastIsLive = isLive;
        pillEl.classList.toggle('is-live', isLive);
      }

      let nextTagClass = 'lz-fw-tag';
      let nextTagText = '今晚盛典';
      let nextTitle = showState.showName || '柳江千人烟花盛典';
      let nextTimer = showState.secondsUntilStart > 0 ? `距开演 ${fmtHms(showState.secondsUntilStart)}` : '待开演';
      let nextBarShow = false;
      let nextBarWidth = lastBarWidth;

      if (phase === 'playing') {
        nextTagClass = 'lz-fw-tag pink';
        nextTagText = '盛典中';
        nextTitle = showState.actTitle || showState.showName || '柳江烟花盛典';
        nextTimer = `${fmtMmSs(showState.elapsedSec)} / ${fmtMmSs(showState.durationSec)}`;
        nextBarShow = true;
        const pct = showState.durationSec > 0 ? Math.min(100, Math.max(0, (showState.elapsedSec / showState.durationSec) * 100)) : 0;
        nextBarWidth = `${pct.toFixed(1)}%`;
      } else if (phase === 'paused') {
        nextTagClass = 'lz-fw-tag gold';
        nextTagText = '已暂停';
        nextTitle = showState.actTitle || showState.showName || '柳江烟花盛典';
        nextTimer = fmtMmSs(showState.elapsedSec);
        nextBarShow = true;
      } else if (phase === 'countdown') {
        nextTagClass = 'lz-fw-tag gold';
        nextTagText = '倒计时';
        nextTitle = showState.showName || '柳江烟花盛典';
        nextTimer = `${showState.countdownDisplay}s`;
      } else if (phase === 'afterglow') {
        nextTagClass = 'lz-fw-tag';
        nextTagText = '余韵';
        nextTitle = `${showState.showName || '烟花盛典'} · 圆满落幕`;
        nextTimer = 'FINALE';
      }

      if (nextTagClass !== lastTagClass) {
        lastTagClass = nextTagClass;
        tagEl.className = nextTagClass;
      }
      if (nextTagText !== lastTagText) {
        lastTagText = nextTagText;
        if (tagLabelEl) tagLabelEl.textContent = nextTagText;
      }
      if (nextTitle !== lastTitleText) {
        lastTitleText = nextTitle;
        titleEl.textContent = nextTitle;
      }
      if (nextTimer !== lastTimerText) {
        lastTimerText = nextTimer;
        timerEl.textContent = nextTimer;
      }
      if (nextBarShow !== lastBarShow) {
        lastBarShow = nextBarShow;
        barWrap.style.display = nextBarShow ? 'block' : 'none';
      }
      if (nextBarShow && nextBarWidth !== lastBarWidth) {
        lastBarWidth = nextBarWidth;
        barFill.style.width = nextBarWidth;
      }

      const promo = showState.giftPromo;
      const nextGiftVisible = Boolean(promo?.enabled && !claimed && (isLive || showState.inPreshow));
      if (nextGiftVisible !== lastGiftVisible) {
        lastGiftVisible = nextGiftVisible;
        giftBtn.style.display = nextGiftVisible ? 'inline-flex' : 'none';
      }
      if (nextGiftVisible) {
        const nextGiftLabel = String(promo?.buttonLabel || '领庆典礼');
        if (nextGiftLabel !== lastGiftLabel) {
          lastGiftLabel = nextGiftLabel;
          if (giftLabelEl) giftLabelEl.textContent = nextGiftLabel;
        }
      }
    }

    const showCd = phase === 'countdown' && showState.countdownDisplay > 0;
    if (showCd !== lastCdVisible) {
      lastCdVisible = showCd;
      cdEl.classList.toggle('show', showCd);
    }
    if (showCd) {
      const nextCdSub = `${showState.showName || '百里柳江 · 烟花盛典'} 即将绽放`;
      if (nextCdSub !== lastCdSub) {
        lastCdSub = nextCdSub;
        cdSubEl.textContent = nextCdSub;
      }
      if (showState.countdownDisplay !== lastCountdownShown) {
        lastCountdownShown = showState.countdownDisplay;
        cdNumEl.textContent = String(showState.countdownDisplay);
        cdNumEl.style.animation = 'none';
        void cdNumEl.offsetWidth;
        cdNumEl.style.animation = '';
      }
    } else {
      lastCountdownShown = -1;
    }
  }

  function dispose() {
    root.remove();
  }

  return {
    update,
    dispose,
  };
}
