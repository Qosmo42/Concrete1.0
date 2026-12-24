/**
 * 网上柳州 · 新手三格漫图解弹窗（FirstPlayTutorialModal）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop）：
 * - 仅使用 var(--lz-*) 变量，炭黑硬描边 + 荧光青柠高亮配炭黑字 + 零系统 Emoji
 * - 3 大玩法主题：'fishing' | 'driving' | 'riverrush'
 * - 每主题固定 3 格粗黑描边日漫矢量插画 + 醒目键帽 + <= 10 字短提示（零长段文字）
 */

const CLOSE_ICON = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`;
const CHECK_ICON = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.6 3.6 7.4-8"/></svg>`;

const PANEL_SVG = {
  fishing_1: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#e6faf4"/>
    <circle cx="182" cy="34" r="24" fill="#ffffff" opacity="0.65"/>
    <path d="M0 104 Q42 96 84 104 T168 104 T240 104 L240 150 L0 150 Z" fill="#77cfe6" stroke="#14181f" stroke-width="2.4"/>
    <path d="M0 112 L92 112 L84 150 L0 150 Z" fill="#e6cfa8" stroke="#14181f" stroke-width="2.4"/>
    <path d="M28 112 L36 88 L56 88 L60 112 M32 100 L58 100" stroke="#14181f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="32" y="84" width="26" height="6" rx="3" fill="#ccf73a" stroke="#14181f" stroke-width="2.2"/>
    <circle cx="48" cy="52" r="11" fill="#f6d4bc" stroke="#14181f" stroke-width="2.4"/>
    <path d="M38 48 Q48 38 59 47" fill="#14181f"/>
    <path d="M41 64 L58 66 L64 86 L42 86 Z" fill="#ffffff" stroke="#14181f" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M56 72 L74 68" stroke="#14181f" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M74 68 Q120 34 170 46" stroke="#14181f" stroke-width="3" stroke-linecap="round"/>
    <path d="M170 46 Q188 78 190 112" stroke="#14181f" stroke-width="1.8" stroke-dasharray="4 4"/>
    <circle cx="190" cy="116" r="6" fill="#ff4d5a" stroke="#14181f" stroke-width="2.2"/>
    <path d="M184 116 H196" stroke="#ffffff" stroke-width="2.2"/>
    <ellipse cx="190" cy="126" rx="22" ry="5" stroke="#ffffff" stroke-width="2.2"/>
    <path d="M211 58v36m-10-12 10 12 10-12" stroke="#14181f" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M160 114l-9-5 M161 122l-10 2 M218 111l10-6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  fishing_2: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#daf2ff"/>
    <g stroke="#14181f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <rect x="15" y="54" width="210" height="27" rx="13.5" fill="#ff966d"/>
      <path d="M42 55h156v25H42z" fill="white"/>
      <rect x="84" y="54" width="70" height="27" rx="4" fill="#ccf73a"/>
      <path d="M119 42v49" stroke-width="8"/>
      <path d="M94 34h-36l11-9m-11 9 11 9M148 34h36l-11-9m11 9-11 9"/>
      <rect x="24" y="104" width="82" height="32" rx="10" fill="white"/>
      <rect x="134" y="104" width="82" height="32" rx="10" fill="#ccf73a"/>
    </g>
    <g font-size="16" font-weight="900" fill="#14181f" text-anchor="middle">
      <text x="65" y="127">松手</text><text x="175" y="127">收线</text>
    </g>
  </svg>`,

  fishing_3: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#fff8e6"/>
    <circle cx="146" cy="74" r="46" fill="#ffffff" opacity="0.72"/>
    <g stroke="#14181f" stroke-width="3" stroke-linejoin="round">
      <path d="M23 103l31-25v14h57v22H54v14z" fill="#ccf73a"/>
      <path d="M124 33h54V20l29 23-29 23V53h-54Z" fill="#ff8651"/>
    </g>
    <text x="59" y="69" font-size="18" font-weight="900" fill="#14181f">左压</text>
    <g transform="translate(168 95) scale(-1 1) rotate(-9)">
      <path d="M-38 0 C-22 -24 14 -24 34 -4 L50 -16 L46 0 L50 16 L34 4 C14 24 -22 24 -38 0 Z" fill="#f59e0b" stroke="#14181f" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M-8 -16 C0 -28 14 -26 18 -14" fill="#ccf73a" stroke="#14181f" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="-18" cy="-4" r="4.5" fill="#ffffff" stroke="#14181f" stroke-width="2"/>
      <circle cx="-19" cy="-4" r="2" fill="#14181f"/>
      <path d="M-6 4 Q4 8 14 2" stroke="#14181f" stroke-width="2" stroke-linecap="round"/>
    </g>
  </svg>`,

  driving_1: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#f7fee0"/>
    <path d="M0 112 L240 112 L240 150 L0 150 Z" fill="#eef2f7" stroke="#14181f" stroke-width="2.4"/>
    <path d="M18 130 H58 M88 130 H128 M158 130 H202" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
    <path d="M18 54 H70 M28 70 H64 M14 86 H56" stroke="#14181f" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M22 62 H60" stroke="#ccf73a" stroke-width="4" stroke-linecap="round"/>
    <circle cx="96" cy="108" r="15" fill="#14181f" stroke="#14181f" stroke-width="2.4"/>
    <circle cx="96" cy="108" r="6" fill="#ccf73a"/>
    <circle cx="176" cy="108" r="15" fill="#14181f" stroke="#14181f" stroke-width="2.4"/>
    <circle cx="176" cy="108" r="6" fill="#ccf73a"/>
    <path d="M90 98 L120 98 L142 74 L168 74 L176 96 L154 104 L96 106 Z" fill="#ffffff" stroke="#14181f" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M150 52 L166 52 L172 74 L156 74 Z" fill="#14181f" stroke="#14181f" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M172 64 L198 56 L194 74 Z" fill="#ccf73a" stroke="#14181f" stroke-width="2" stroke-linejoin="round"/>
    <path d="M100 84 L132 82 L128 92 L96 92 Z" fill="#14181f"/>
  </svg>`,

  driving_2: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#dff0f8"/>
    <path d="M0 116 L240 116 L240 150 L0 150 Z" fill="#eef2f7" stroke="#14181f" stroke-width="2.4"/>
    <circle cx="48" cy="108" r="12" fill="#ffffff" stroke="#14181f" stroke-width="2.2"/>
    <circle cx="64" cy="102" r="15" fill="#ffffff" stroke="#14181f" stroke-width="2.2"/>
    <circle cx="80" cy="108" r="11" fill="#ffffff" stroke="#14181f" stroke-width="2.2"/>
    <g transform="translate(132 84) rotate(-22)">
      <circle cx="-30" cy="24" r="14" fill="#14181f"/>
      <circle cx="-30" cy="24" r="5" fill="#ccf73a"/>
      <circle cx="38" cy="24" r="14" fill="#14181f"/>
      <circle cx="38" cy="24" r="5" fill="#ccf73a"/>
      <path d="M-36 16 L-4 14 L18 -8 L42 -8 L44 14 L-32 22 Z" fill="#ffffff" stroke="#14181f" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M22 -24 L36 -24 L40 -8 L26 -8 Z" fill="#14181f"/>
      <rect x="-28" y="4" width="28" height="8" rx="4" fill="#ff4d5a" stroke="#14181f" stroke-width="2"/>
    </g>
    <path d="M188 46 Q204 34 206 58" stroke="#14181f" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M200 54 L207 62 L212 52" stroke="#14181f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M148 128 Q182 128 216 118" stroke="#14181f" stroke-width="3" stroke-dasharray="7 5" stroke-linecap="round"/>
  </svg>`,

  driving_3: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#fff8e6"/>
    <path d="M0 112 L240 112 L240 150 L0 150 Z" fill="#eef2f7" stroke="#14181f" stroke-width="2.4"/>
    <path d="M18 82 L56 62 L48 82 L84 62 L62 100 L68 82 L30 100 Z" fill="#ccf73a" stroke="#14181f" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M104 96 L116 68 L174 68 L194 84 L208 90 L208 106 L104 106 Z" fill="#ffffff" stroke="#14181f" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M124 72 L166 72 L178 84 L120 84 Z" fill="#dff0f8" stroke="#14181f" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M104 94 H208" stroke="#14181f" stroke-width="3"/>
    <circle cx="128" cy="108" r="14" fill="#14181f"/>
    <circle cx="128" cy="108" r="5" fill="#ccf73a"/>
    <circle cx="186" cy="108" r="14" fill="#14181f"/>
    <circle cx="186" cy="108" r="5" fill="#ccf73a"/>
    <path d="M174 36 L192 46 L174 56 M192 36 L210 46 L192 56" stroke="#00b894" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  riverrush_1: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#dff0f8"/>
    <path d="M0 112 Q36 104 72 112 T144 112 T216 112 T240 112 L240 150 L0 150 Z" fill="#77cfe6" stroke="#14181f" stroke-width="2.4"/>
    <rect x="22" y="102" width="54" height="16" rx="7" fill="#ff4d5a" stroke="#14181f" stroke-width="2.4"/>
    <rect x="148" y="102" width="62" height="16" rx="7" fill="#ccf73a" stroke="#14181f" stroke-width="2.4"/>
    <path d="M56 96 Q110 22 174 92" stroke="#14181f" stroke-width="2.4" stroke-dasharray="6 5" stroke-linecap="round"/>
    <path d="M164 88 L175 94 L173 81" stroke="#14181f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="translate(110 48)">
      <circle cx="0" cy="-14" r="10" fill="#f6d4bc" stroke="#14181f" stroke-width="2.4"/>
      <path d="M-8 -2 L10 -2 L6 16 L-10 16 Z" fill="#ccf73a" stroke="#14181f" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M-6 16 L-18 28 M6 16 L18 24 M-8 2 L-20 -6 M10 2 L22 -4" stroke="#14181f" stroke-width="3.6" stroke-linecap="round"/>
    </g>
  </svg>`,

  riverrush_2: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#fff8e6"/>
    <path d="M0 116 L240 116 L240 150 L0 150 Z" fill="#77cfe6" stroke="#14181f" stroke-width="2.4"/>
    <rect x="24" y="104" width="192" height="16" rx="6" fill="#ffffff" stroke="#14181f" stroke-width="2.4"/>
    <rect x="22" y="34" width="22" height="70" rx="5" fill="#14181f"/>
    <path d="M44 58 H88" stroke="#14181f" stroke-width="6" stroke-linecap="round"/>
    <rect x="82" y="42" width="32" height="30" rx="12" fill="#ff4d5a" stroke="#14181f" stroke-width="2.6"/>
    <circle cx="176" cy="74" r="24" fill="#ccf73a" stroke="#14181f" stroke-width="2.6"/>
    <circle cx="176" cy="74" r="8" fill="#14181f"/>
    <path d="M176 50 V98 M152 74 H200" stroke="#14181f" stroke-width="2.2"/>
    <path d="M126 94 Q134 74 142 94" stroke="#00b894" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M132 28 L138 38 L126 38 Z" fill="#ff4d5a" stroke="#14181f" stroke-width="2"/>
  </svg>`,

  riverrush_3: `<svg viewBox="0 0 240 150" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="150" fill="#e6faf4"/>
    <path d="M16 130 Q84 126 118 46 L142 46 L142 130 Z" fill="#ccf73a" stroke="#14181f" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M118 46 L118 22 L152 22 L152 38" stroke="#14181f" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M140 38 C140 28 164 28 164 38 L168 54 H136 Z" fill="#f59e0b" stroke="#14181f" stroke-width="2.4" stroke-linejoin="round"/>
    <circle cx="152" cy="58" r="4" fill="#14181f"/>
    <rect x="176" y="46" width="44" height="84" rx="8" fill="#ffffff" stroke="#14181f" stroke-width="2.6"/>
    <path d="M198 46 V130 M176 92 H220" stroke="#14181f" stroke-width="2.2"/>
    <path d="M192 64 V80 M204 64 V80" stroke="#00b894" stroke-width="3" stroke-linecap="round"/>
    <path d="M74 36 L78 26 L82 36 L92 40 L82 44 L78 54 L74 44 L64 40 Z" fill="#f59e0b" stroke="#14181f" stroke-width="2" stroke-linejoin="round"/>
  </svg>`,
};

export const TUTORIAL_TOPICS = Object.freeze({
  fishing: Object.freeze({
    id: 'fishing',
    eyebrow: '垂钓入门 · 提竿、控线、反压',
    title: '柳江垂钓 · 三步控竿',
    cta: '懂了，开钓！',
    panels: Object.freeze([
      Object.freeze({
        step: '01',
        svgKey: 'fishing_1',
        captionHtml: '浮漂下沉时按 <kbd class="lz-kbd">空格</kbd> 提竿',
        touchCaptionHtml: '浮漂下沉时点一下 <span class="fpt-pill">提竿</span>',
      }),
      Object.freeze({
        step: '02',
        svgKey: 'fishing_2',
        captionHtml: '按住收线，松手降张力，保持在绿区',
        touchCaptionHtml: '按住收线，松手降张力，保持在绿区',
      }),
      Object.freeze({
        step: '03',
        svgKey: 'fishing_3',
        captionHtml: '冲刺时松手，<kbd class="lz-kbd">A</kbd> / <kbd class="lz-kbd">D</kbd> 反向压竿。珍稀鱼需 1 次，鱼王需 2–3 次',
        touchCaptionHtml: '冲刺时松开收线，反向压竿。珍稀鱼需 1 次，鱼王需 2–3 次',
      }),
    ]),
  }),
  driving: Object.freeze({
    id: 'driving',
    eyebrow: 'DRIVING GUIDE · 街头驾驶三步',
    title: '街头骑行与飘移',
    cta: '懂了，出发！',
    panels: Object.freeze([
      Object.freeze({
        step: '01',
        svgKey: 'driving_1',
        captionHtml: '<kbd class="lz-kbd">WASD</kbd>+<kbd class="lz-kbd">Shift</kbd> 冲刺',
        touchCaptionHtml: '左下摇杆转向 · 右侧 <span class="fpt-pill">油门</span> 加速',
      }),
      Object.freeze({
        step: '02',
        svgKey: 'driving_2',
        captionHtml: '两轮翘头 · 四轮 <kbd class="lz-kbd">Space</kbd> 漂移',
        touchCaptionHtml: '右半屏滑视角 · <span class="fpt-pill">刹车</span> / <span class="fpt-pill">漂移</span> 过弯',
      }),
      Object.freeze({
        step: '03',
        svgKey: 'driving_3',
        captionHtml: '松手回正出弯小喷',
        touchCaptionHtml: '出弯回正小喷 · 右侧点 <span class="fpt-pill">下车</span>',
      }),
    ]),
  }),
  riverrush: Object.freeze({
    id: 'riverrush',
    eyebrow: 'RIVER RUSH · 闯关指南三步',
    title: '水上冲冲冲',
    cta: '懂了，开玩！',
    panels: Object.freeze([
      Object.freeze({
        step: '01',
        svgKey: 'riverrush_1',
        captionHtml: '<kbd class="lz-kbd">Shift</kbd> 助跑 <kbd class="lz-kbd">Space</kbd> 越垫',
        touchCaptionHtml: '左下摇杆 <span class="fpt-pill">冲刺</span> · 右下点 <span class="fpt-pill">跳跃</span>',
      }),
      Object.freeze({
        step: '02',
        svgKey: 'riverrush_2',
        captionHtml: '看时机躲拳击与滚筒',
        touchCaptionHtml: '右半屏滑动视角 · 躲拳击与滚筒',
      }),
      Object.freeze({
        step: '03',
        svgKey: 'riverrush_3',
        captionHtml: '冲坡拍钟搬大冰箱',
        touchCaptionHtml: '冲坡拍钟搬大冰箱',
      }),
    ]),
  }),
});

const CSS = `
#lz-first-tutorial{
  position:fixed;inset:0;z-index:calc(var(--lz-z-result,57) + 1);
  display:grid;place-items:center;padding:16px;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
  animation:fptFade .18s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
#lz-first-tutorial[hidden]{display:none}
@keyframes fptFade{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:none}}

.fpt-backdrop{
  position:absolute;inset:0;
  background:var(--lz-backdrop,rgba(16,22,32,.44));
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
}

.fpt-shell{
  position:relative;z-index:1;
  width:min(820px,92vw);max-height:90vh;overflow-y:auto;
  padding:20px 22px 18px;
  background:
    radial-gradient(ellipse 62% 38% at 58% 0%,rgba(204,247,58,.20),transparent 62%),
    var(--lz-bg,#f4f6f9);
  border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);
  border-radius:var(--lz-r-xl,20px);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.20));
  display:flex;flex-direction:column;gap:16px;
}

.fpt-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:12px;
}
.fpt-eyebrow{
  display:inline-flex;align-items:center;padding:3px 9px;
  border-radius:var(--lz-r-xs,6px);
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10.5px/1.1 var(--font-display);letter-spacing:.14em;
}
.fpt-title{
  margin:7px 0 0;
  font:italic 900 clamp(22px,2.8vw,30px)/1 var(--font-display);
  color:var(--lz-ink,#14181f);letter-spacing:.02em;
}

.fpt-close{
  all:unset;box-sizing:border-box;cursor:pointer;flex:none;
  width:36px;height:36px;border-radius:50%;
  display:grid;place-items:center;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  transition:background .14s ease,transform .18s var(--lz-ease);
}
.fpt-close svg{width:17px;height:17px}
.fpt-close:hover{background:var(--lz-lime,#ccf73a);transform:rotate(90deg)}

.fpt-grid{
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;
}
.fpt-pill{
  display:inline-flex;align-items:center;justify-content:center;
  padding:2px 7px;border-radius:6px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 11.5px/1.15 var(--font-ui);letter-spacing:.02em;
  white-space:nowrap;
}

.fpt-panel{
  display:flex;flex-direction:column;overflow:hidden;
  background:var(--lz-white,#ffffff);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  border-radius:var(--lz-r-lg,16px);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
}

.fpt-art{
  position:relative;aspect-ratio:16 / 10;overflow:hidden;
  border-bottom:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  background:var(--lz-surface-soft,#eef2f7);
}
.fpt-art svg{display:block;width:100%;height:100%}

.fpt-step{
  position:absolute;left:9px;top:9px;
  display:inline-flex;align-items:center;justify-content:center;
  min-width:28px;height:22px;padding:0 6px;
  border-radius:var(--lz-r-xs,6px);
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
  font:900 12px/1 var(--font-display);font-variant-numeric:tabular-nums;
}

.fpt-cap{
  padding:11px 10px 12px;
  display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:5px;
  text-align:center;
  font:800 13.5px/1.35 var(--font-ui);color:var(--lz-ink,#14181f);
}

.fpt-foot{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding-top:2px;
}
.fpt-hint{
  display:inline-flex;align-items:center;gap:6px;
  font:700 11.5px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675);
}

.fpt-cta{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:7px;
  min-width:176px;padding:11px 22px;
  border-radius:var(--lz-r-sm,9px);
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-ink,3px 3px 0 #14181f);
  font:900 14.5px/1 var(--font-ui);letter-spacing:.04em;
  transition:transform .14s var(--lz-ease),box-shadow .14s var(--lz-ease),background .14s ease;
}
.fpt-cta svg{width:16px;height:16px;flex:none}
.fpt-cta:hover{
  background:var(--lz-lime-hi,#dbff5c);
  transform:translateY(-1px);
  box-shadow:4px 4px 0 var(--lz-ink,#14181f);
}
.fpt-cta:active{transform:translate(1px,1px)}

@media (max-width:768px) and (min-height:501px){
  #lz-first-tutorial{padding:10px}
  .fpt-shell{
    width:calc(100vw - 20px);max-height:calc(100dvh - 20px);
    padding:14px 14px 12px;gap:10px;border-radius:16px;
    box-sizing:border-box;overflow:hidden;
  }
  .fpt-title{margin-top:4px;font-size:21px}
  .fpt-close{width:38px;height:38px}
  .fpt-grid{
    grid-template-columns:1fr;gap:8px;
    flex:1;min-height:0;overflow-y:auto;
  }
  .fpt-panel{flex-direction:row;align-items:stretch}
  .fpt-art{
    width:124px;flex:none;aspect-ratio:16 / 10;
    border-bottom:none;border-right:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  }
  .fpt-step{left:6px;top:6px;min-width:24px;height:20px;font-size:11px}
  .fpt-cap{
    flex:1;padding:8px 10px;text-align:left;
    justify-content:flex-start;align-content:center;
    font-size:13px;line-height:1.4;
  }
  .fpt-foot{flex:none;flex-direction:column;align-items:stretch;gap:7px;padding-top:2px}
  .fpt-hint{justify-content:center;text-align:center;font-size:11px}
  .fpt-cta{width:100%;min-height:44px;padding:10px 18px}
}
@media (max-height:520px) and (orientation:landscape){
  #lz-first-tutorial{padding:8px 12px}
  .fpt-shell{
    width:min(780px,calc(100vw - 24px));max-height:calc(100dvh - 16px);
    padding:10px 14px;gap:8px;border-radius:14px;
    box-sizing:border-box;overflow-y:auto;
  }
  .fpt-head{align-items:center;gap:8px}
  .fpt-eyebrow{font-size:9.5px;padding:2px 7px}
  .fpt-title{margin-top:3px;font-size:19px}
  .fpt-close{width:32px;height:32px}
  .fpt-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .fpt-art{aspect-ratio:16 / 9;max-height:112px}
  .fpt-step{left:6px;top:6px;min-width:24px;height:19px;font-size:10.5px}
  .fpt-cap{padding:7px 8px;font-size:12px;line-height:1.3}
  .fpt-foot{gap:8px;padding-top:0;flex-wrap:nowrap}
  .fpt-hint{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .fpt-cta{min-width:144px;padding:8px 18px;font-size:13px;flex-shrink:0}
}
`;

function isTouchTutorialClient() {
  if (typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active')) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
    const coarse = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
    if (coarse && (navigator.maxTouchPoints || 0) > 0) return true;
    const ua = navigator.userAgent || '';
    if (/Android|webOS|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(ua)) return true;
  }
  return false;
}

export function createFirstPlayTutorial({ progressStore = null, sound = null, onOpenChange = null } = {}) {
  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);
  let styleEl = document.getElementById('lz-first-tutorial-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'lz-first-tutorial-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = CSS;

  const root = document.createElement('div');
  root.id = 'lz-first-tutorial';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  document.body.appendChild(root);

  let opened = false;
  let disposed = false;
  let activeTopicId = null;

  function renderTopic(topic) {
    const touchMode = isTouchTutorialClient();
    const panelsHtml = topic.panels
      .map(
        (p) => `
        <article class="fpt-panel">
          <div class="fpt-art">
            <span class="fpt-step">${p.step}</span>
            ${PANEL_SVG[p.svgKey] || ''}
          </div>
          <div class="fpt-cap">${touchMode && p.touchCaptionHtml ? p.touchCaptionHtml : p.captionHtml}</div>
        </article>`
      )
      .join('');
    const hintHtml = touchMode
      ? '左下摇杆移动 · 右半屏滑动视角 · 轻点按钮开始'
      : '<kbd class="lz-kbd">Space</kbd> / <kbd class="lz-kbd">Enter</kbd> / <kbd class="lz-kbd">Esc</kbd> 关闭';

    root.dataset.topic = topic.id;
    root.setAttribute('aria-label', topic.title);
    root.innerHTML = `
      <div class="fpt-backdrop" data-fpt-close></div>
      <div class="fpt-shell">
        <header class="fpt-head">
          <div>
            <div class="fpt-eyebrow">${topic.eyebrow}</div>
            <h2 class="fpt-title">${topic.title}</h2>
          </div>
          <button type="button" class="fpt-close" data-fpt-close title="${touchMode ? '关闭' : '关闭 (Esc)'}">${CLOSE_ICON}</button>
        </header>
        <div class="fpt-grid">${panelsHtml}</div>
        <footer class="fpt-foot">
          <span class="fpt-hint">${hintHtml}</span>
          <button type="button" class="fpt-cta" data-fpt-close>${CHECK_ICON}<span>${topic.cta || '懂了，开玩！'}</span></button>
        </footer>
      </div>
    `;
  }

  function maybeShow(topicId, { force = false } = {}) {
    if (disposed) return false;
    const topic = TUTORIAL_TOPICS[topicId];
    if (!topic) return false;
    if (!force && progressStore?.hasTutorialSeen?.(topic.id)) return false;
    if (opened && activeTopicId === topic.id) return true;

    const wasOpen = opened;
    activeTopicId = topic.id;
    renderTopic(topic);
    root.hidden = false;
    opened = true;
    sfx()?.playUiClick?.();
    if (!wasOpen) {
      onOpenChange?.(true, topic.id);
    }
    const ctaBtn = root.querySelector('.fpt-cta');
    ctaBtn?.focus?.({ preventScroll: true });
    return true;
  }

  function close() {
    if (!opened) return;
    const closedTopic = activeTopicId;
    opened = false;
    activeTopicId = null;
    root.hidden = true;
    if (closedTopic) {
      progressStore?.markTutorialSeen?.(closedTopic);
    }
    sfx()?.playUiClick?.();
    onOpenChange?.(false, closedTopic);
  }

  function isOpen() {
    return opened;
  }

  const onClick = (e) => {
    if (e.target.closest('[data-fpt-close]')) {
      close();
    }
  };
  root.addEventListener('click', onClick);

  const onKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  window.addEventListener('keydown', onKeyDown, { capture: true });

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (opened) close();
    root.removeEventListener('click', onClick);
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    root.remove();
  }

  return {
    maybeShow,
    isOpen,
    close,
    dispose,
  };
}
