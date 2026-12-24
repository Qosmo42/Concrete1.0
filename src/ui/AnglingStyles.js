export const anglingStyles = `
.lz-angle, .lz-weigh, .lz-waterboard {
  --water-ink: var(--lz-ink, #14181f);
  --water-lime: var(--lz-lime, #ccf73a);
  --water-teal: #09635f;
  color: var(--water-ink); font-variant-numeric: tabular-nums;
  -webkit-user-select: none; user-select: none;
}
.lz-angle *, .lz-weigh *, .lz-waterboard * { box-sizing: border-box }
.lz-angle[hidden], .lz-angle [hidden], .lz-weigh[hidden] { display: none !important }
.lz-angle {
  z-index: var(--lz-z-controls,40); position: fixed; left: 50%; transform: translateX(-50%);
  bottom: max(18px, calc(env(safe-area-inset-bottom, 0px) + 9px)); width: min(466px, 95vw);
  font-size: 13px; font-weight: 750; display: grid; gap: 5px; pointer-events: none;
}
.lz-angle button { cursor: pointer; font: inherit; border: none; pointer-events: auto; touch-action: none; -webkit-touch-callout: none; color: inherit }
.lz-angle-top { display: flex; align-items: center; gap: 5px; justify-content: flex-end; }
.lz-angle-top span, .lz-angle-top button {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px; border-radius: 11px;
  padding: 6px 10px; color: white; background: var(--water-ink); min-height: 34px; white-space: nowrap;
}
.lz-angle-top span:first-child { color: var(--water-lime); margin-right: auto }
.lz-angle-top span:nth-child(2) { font-size: 11px; text-overflow: ellipsis; overflow: hidden; display: block; line-height: 22px }
.lz-angle-top button { color: var(--water-ink); background: #fff; border: 2px solid var(--water-ink); }
.lz-angle-top button:hover { background: var(--water-lime) }
.lz-angle-body {
  background: #fff; box-shadow: 3px 4px 0 var(--water-ink); border: 2.5px solid var(--water-ink);
  border-radius: 22px; padding: 12px 16px 13px; display: grid; gap: 10px;
}
.lz-angle-reading { display: flex; align-items: center; gap: 8px }
.lz-angle-reading b { padding: 2px 7px; background: var(--water-ink); color: #fff; font-size: 11px; border-radius: 6px }
.lz-angle-reading strong { margin-left: auto; font-size: 15px; color: var(--water-teal); white-space: nowrap }
.lz-angle-reading span:last-child { color: #535e6c; font-size: 12px }
.lz-angle-range, .lz-angle-hook { height: 6px; overflow: hidden; background: #e5ecee; border-radius: 6px; margin-top: 7px }
.lz-angle-range i,.lz-angle-hook b { display: block; height: 100%; background: var(--water-teal); border-radius: inherit }
.lz-angle-hook { margin: 0; height: 9px }
.lz-angle-hook b { background: #ea642d }
.lz-angle-counter { display:flex; align-items:center; gap:8px; font-size:12px; margin-top:6px; color:var(--water-teal) }
.lz-angle-counter.is-risk { color:#bc361e }
.lz-angle-counter>span:first-of-type { flex:1; height:6px; border-radius:6px; background:#dbe7ed; overflow:hidden }
.lz-angle-counter i { display:block; height:100%; border-radius:6px; background:currentColor }
.lz-angle-cue { font-size: 18px; text-align: center; font-weight: 900; line-height: 1.3 }
.lz-angle-cue span { margin-right: 7px; padding: 3px 7px; border-radius: 7px; font-size: 13px; background: #ceeee9; color: var(--water-teal); vertical-align: 2px }
.lz-angle[data-state=press] .lz-angle-cue span { background: #ffd37b; color: var(--water-ink) }
.lz-angle[data-state=danger] .lz-angle-cue, .lz-angle[data-state=hook] .lz-angle-cue { color: #bc361e }
.lz-angle[data-state=hook] .lz-angle-body { background: #fff5c7 }
.lz-angle-gauge { display: flex; align-items: center; gap: 10px; margin: 2px 0 5px }
.lz-angle-gauge em { font-style: normal; font-weight: 800 }
.lz-angle-gauge>div {
  position: relative; flex: 1; height: 22px; border-radius: 12px; border: 2px solid var(--water-ink);
  background: linear-gradient(90deg,#ff876f 6.5%,#ffd17b 6.5% 14%,#edf0f4 14% 86%,#ffd17b 86% 93.5%,#ff876f 93.5%);
}
.lz-angle-gauge i { position: absolute; top: 0; height: 100%; background: repeating-linear-gradient(125deg,#a3dcc2 0 6px,#87d6b2 6px 9px); border-inline: 2px solid var(--water-teal) }
.lz-angle-gauge.is-in i { background: var(--water-lime) }
.lz-angle-gauge i::after { content: ""; position: absolute; left: 32%; width: 36%; height: 100%; background: #2ca57360 }
.lz-angle-gauge b { position: absolute; height: 36px; top: -9px; width: 8px; transform: translateX(-50%); border-radius: 5px; background: var(--water-ink); border: 1.5px solid white }
.lz-angle-controls { display: flex; align-items: center; justify-content: center; gap: 10px; }
.lz-angle-controls:empty { display: none }
.lz-angle-controls button { min-height: 47px; border: 2px solid var(--water-ink); border-radius: 13px; padding: 6px 13px; font-size: 15px; font-weight: 900; background: #f1f3f7; box-shadow: 0 3px 0 var(--water-ink); flex: 1; white-space: nowrap }
.lz-angle-controls [data-a=reel], .lz-angle-controls [data-a=retry] { background: var(--water-lime); flex: 1.6 }
.lz-angle-controls kbd { font: 750 12px/1.5 var(--font-ui); border: 1px solid currentColor; border-radius: 5px; padding: 1px 4px; margin: 0 3px }
.lz-angle-controls button.is-hint { background: #ffd16a }
.lz-angle-controls button.is-held { background: var(--water-ink); color: var(--water-lime); transform: translateY(2px); box-shadow: 0 1px 0 var(--water-ink) }
.lz-angle-sub { font-size: 12px; line-height: 1.25; color: #49626c; text-align: center }
.lz-weigh { z-index: var(--lz-z-result,57); padding: 12px; }
.lz-weigh-sheet { width: min(660px, 95vw); max-height: 94dvh; overflow-y: auto; font-size: 14px; padding: 18px; display: flex; gap: 15px; flex-direction: column }
.lz-weigh-sheet>header { display: flex; align-items: center; gap: 12px; font-weight: 700; font-size: 12px }
.lz-weigh-sheet>header b { display: inline-flex; align-items: center; gap: 6px; font-size: 17px }
.lz-weigh-sheet>header .lz-close { margin-left: auto; flex-shrink: 0 }
.lz-weigh-layout { display: grid; gap: 20px; grid-template-columns: 1.05fr 1fr; align-items: center }
.lz-weigh-model { position: relative; border: 2px solid var(--water-ink); border-radius: 16px; overflow: hidden; min-height: 214px; height: 100%; background: #cbede7 }
.lz-weigh-model [data-stage] { position: absolute; inset: 0; touch-action: none }
.lz-weigh-model [data-short] { position:absolute; right:8px; top:8px; padding:6px 9px; border:1.5px solid var(--water-ink); border-radius:14px; background:white; color:var(--water-ink); font:850 11px/1 var(--font-ui); cursor:pointer }
.lz-weigh-model [data-short][aria-pressed=true] { background:var(--water-lime) }
.lz-weigh-model b, .lz-weigh-model>span { position: absolute; left: 10px; top: 10px; color: var(--water-lime); background: var(--water-ink); border-radius: 8px; padding: 4px 8px; pointer-events: none; font-size: 12px }
.lz-weigh-model>span { left: auto; top: auto; bottom: 8px; right: 8px; font-size: 10px; background: #14181f9c; color: #fff }
.lz-weigh-stats { line-height: 1.6; font-weight: 700 }
.lz-weigh-stats h3 { margin: 0; font-size: 21px }
.lz-weigh-stats>strong { display: block; font-weight: 950; font-size: 32px; color: var(--water-teal) }
.lz-weigh-stats small { font-size: 13px; color: #555e69 }
.lz-weigh-stats [data-rival]:not(:empty) { color:var(--water-teal); font-weight:800; font-size:12px }
.lz-weigh-stats p { margin: 9px 0 0; font-size: 12px; color: #4a5564 }
.lz-weigh-ledger { display: flex; align-items: center; justify-content: space-between; gap: 5px; flex-wrap: wrap; padding: 12px 0; border-top: 2px dashed #c2ccd3 }
.lz-weigh-ledger span { font-size: 12px; font-weight: 650 }
.lz-weigh-actions { display: flex; gap: 9px; }
.lz-weigh-actions .lz-btn { flex: 1; min-height: 45px; padding: 5px; white-space: nowrap }
.lz-weigh-note, .lz-weigh-tip { font-size: 12px; font-weight: 700; color: #535e6c; margin-top: 12px; text-align: center }
.lz-weigh-note { color: #bd301c }
.lz-weigh-tip button { cursor: pointer; background: none; color: var(--water-teal); border: none; font: inherit; text-decoration: underline }
@media (max-width: 600px), (pointer: coarse) {
  .lz-angle-controls kbd, .lz-angle-top span:nth-child(2) { display: none }
  .lz-angle-top button { min-width: 48px; min-height: 37px }
  .lz-angle-controls button { min-height: 52px; padding: 4px }
}
@media (max-width: 530px) {
  .lz-angle-body { padding: 11px 12px 13px }
  .lz-angle-reading { font-size: 11px; gap: 5px }
  .lz-angle-reading strong { font-size: 12px }
  .lz-angle-cue { font-size: 16px }
  .lz-weigh-sheet { gap: 10px; padding: 12px }
  .lz-weigh-layout { grid-template-columns: minmax(0,1fr); gap: 6px }
  .lz-weigh-model { height: min(25vh,205px); min-height: 140px }
  .lz-weigh-stats h3 { font-size: 17px }
  .lz-weigh-stats>strong { font-size: 25px }
  .lz-weigh-stats p { margin: 4px 0 0 }
  .lz-weigh-actions .lz-btn { font-size: 13px }
}
@media (max-height: 510px) {
  .lz-angle { bottom: 6px; gap: 3px; width: min(390px, 95vw) }
  .lz-angle-body { padding: 6px 10px 8px; gap: 6px; border-radius: 14px }
  .lz-angle-gauge>div { height: 16px }
  .lz-angle-gauge b { height: 28px }
  .lz-angle-top span,.lz-angle-top button { min-height: 30px; padding: 4px 7px }
  .lz-angle-cue { font-size: 15px }
  .lz-angle-controls button { min-height: 38px }
  .lz-angle-reading { font-size: 11px }
  .lz-angle-range { margin-top: 3px; height: 4px }
  .lz-weigh-model { min-height: 126px }
  .lz-weigh-sheet { gap: 7px; padding: 10px 14px }
  .lz-weigh-stats, .lz-weigh-stats p { line-height: 1.35 }
  .lz-weigh-stats p { margin-top: 3px }
  .lz-weigh-stats>strong { font-size: 24px }
  .lz-weigh-ledger { padding: 6px 0 }
  .lz-weigh-tip { margin-top: 7px }
}
/* 手机横屏让双手各管一侧。提竿与收线留在相同位置，鱼和漂从中间经过。 */
@media (max-height:520px) and (min-width:540px) and (orientation:landscape) {
  .lz-angle {
    top:max(9px,env(safe-area-inset-top,0px)); bottom:max(10px,env(safe-area-inset-bottom,0px));
    left:max(14px,env(safe-area-inset-left,0px)); right:max(14px,env(safe-area-inset-right,0px));
    transform:none; width:auto; display:flex; align-items:center; justify-content:flex-end; flex-direction:column;
  }
  .lz-angle-top { position:absolute; top:0; right:0; left:0; }
  .lz-angle-body { width:min(360px,49vw); margin-left:3vw; padding:7px 11px; }
  .lz-angle-controls { display:contents; }
  .lz-angle-controls button:not([data-a=retry]) { position:absolute; bottom:4px; width:9vw; min-height:clamp(46px,15vh,70px); padding:5px; font-size:16px; }
  .lz-angle-controls [data-a=left] { left:0; }
  .lz-angle-controls [data-a=right] { left:10.5vw; }
  .lz-angle-controls button[data-a=reel] { right:0; width:17vw; border-radius:21px; }
  .lz-angle-controls kbd { display:none; }
  .lz-angle-range { height:5px; }
  .lz-angle-sub { font-size:11px; }
}
`;

