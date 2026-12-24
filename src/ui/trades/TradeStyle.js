export const TRADE_STYLE = `
#lz-trade-board,#lz-trades{font:700 13px/1.5 var(--font-ui);font-variant-numeric:tabular-nums;color:var(--lz-ink);user-select:none}
#lz-trade-board *,#lz-trades *{box-sizing:border-box}
#lz-trade-board[hidden],#lz-trades[hidden],#lz-trades [hidden],#lz-trade-board [hidden]{display:none!important}
#lz-trade-board{display:grid;place-items:center;position:fixed;inset:0;z-index:var(--lz-z-modal);isolation:isolate;padding:12px}
#lz-trade-board svg,#lz-trades svg{width:18px;height:18px;flex:none;vertical-align:middle}
#lz-trade-board p,#lz-trades p,#lz-trade-board h2,#lz-trade-board h3{margin:0}
#lz-trade-board small,#lz-trades small,.wo-shell p{font:650 12px/1.55 var(--font-ui);color:var(--lz-sub)}
#lz-trade-board h3{font-size:16px;line-height:1.45;letter-spacing:-.02em}
#lz-trade-board h2{font-size:21px;font-weight:950;white-space:nowrap}
#lz-trade-board button:focus-visible,#lz-trades button:focus-visible{outline:3px solid var(--lz-jade);outline-offset:2px}
.wo-shell{display:flex;flex-direction:column;min-height:0;max-height:100%;width:min(966px,100%);overflow:hidden;isolation:isolate}
.wo-shell header,.wo-shell footer,.wo-shell nav,.wo-line,.wo-spaced,.wo-pick,.wo-pick label,.wo-sign,.wo-stock,.wo-numbers,.wo-numbers span,.wo-stamp,.wo-entry{display:flex;align-items:center;gap:8px}
.wo-shell header{padding:14px 18px;border-bottom:2px solid var(--lz-ink);background:var(--lz-white);gap:11px}
.wo-sign{border:2px solid var(--lz-ink);background:var(--lz-lime);border-radius:var(--lz-r-sm);box-shadow:2px 2px 0 var(--lz-ink);height:34px;width:34px;justify-content:center;transform:rotate(-6deg)}
.wo-shell nav{margin:0 auto;gap:5px;background:var(--lz-bg);padding:4px;border-radius:var(--lz-r-md)}
.wo-shell nav button{display:inline-flex;gap:7px;align-items:center;padding:9px 15px;cursor:pointer;border-radius:var(--lz-r-sm);border:none;color:var(--lz-sub);background:none;font:850 14px var(--font-ui);white-space:nowrap}
.wo-shell nav button:hover{color:var(--lz-ink);background:var(--lz-surface-hover)}
.wo-shell nav button[aria-pressed=true]{background:var(--lz-ink);color:var(--lz-lime);box-shadow:var(--lz-shadow-xs)}
.wo-shell footer{padding:12px 20px;justify-content:space-between;border-top:2px solid var(--lz-ink);background:var(--lz-white)}
.wo-shell footer span{font-size:12px;color:var(--lz-sub)}
.wo-line{flex-wrap:wrap;gap:6px}
.wo-line b,.wo-spaced b{font-weight:900}
.wo-spaced,.wo-pick,.wo-numbers{justify-content:space-between}
.wo-body{display:grid;grid-template-columns:minmax(254px,31%) minmax(0,1fr);padding:18px;gap:20px;overflow:auto;overscroll-behavior:contain;align-items:start;background:var(--lz-bg)}
.wo-event{overflow:hidden}
.wo-cover{height:145px;position:relative;border-bottom:2px solid var(--lz-ink)}
.wo-cover img{width:100%;height:100%;object-fit:cover}
.wo-cover span,.wo-cover b{position:absolute;display:inline-flex;align-items:center;gap:5px;font-weight:900;padding:5px 9px;border-radius:var(--lz-r-sm);border:2px solid var(--lz-ink);left:12px}
.wo-cover b{bottom:10px;background:var(--lz-white);box-shadow:var(--lz-shadow-xs)}
.wo-cover span{top:10px;color:var(--lz-lime);background:var(--lz-ink);font-size:12px}
.wo-cover time{padding-left:6px;border-left:1px solid var(--lz-sub);font-family:var(--font-mono)}
.wo-citytext,.wo-shop,.wo-current{display:grid;gap:11px;padding:15px}
.wo-citytext .wo-spaced{font-size:12px}
.wo-citytext strong{font:950 20px/1 var(--font-display)}
.wo-rush{background:var(--lz-gold-bg);color:var(--lz-ink);font-size:12px;border-radius:var(--lz-r-sm);padding:6px 9px;border-left:4px solid var(--lz-gold)}
.wo-track{height:11px;border:1.5px solid var(--lz-ink);border-radius:var(--lz-r-pill);background:var(--lz-surface-soft);overflow:hidden}
.wo-track i{display:block;height:100%;background:var(--lz-jade)}
.wo-numbers{gap:4px;font-size:11px}
.wo-numbers span{gap:3px}
#lz-trade-board .wo-numbers svg{height:14px;width:14px}
#lz-trade-board .wo-citytext small{font-size:11px}
.wo-pick{margin:0 0 12px;gap:8px;flex-wrap:wrap}
.wo-pick label{gap:5px}
.wo-pick select{padding:6px 10px;background:var(--lz-white);color:var(--lz-ink);border:1.5px solid var(--lz-ink);border-radius:var(--lz-r-sm);font:800 13px var(--font-ui);cursor:pointer}
.wo-list{display:grid;gap:11px}
.wo-job{display:flex;align-items:center;gap:10px;min-height:117px;padding:13px 15px}
.wo-job.wo-best{box-shadow:var(--lz-shadow-ink)}
.wo-job-info{display:grid;flex:1;gap:6px}
#lz-trade-board .wo-story{color:var(--lz-jade-ink);font-weight:800}
.wo-job-info b{font-size:15px;margin-right:3px}
.wo-job-info h3 svg,.wo-current h3 svg{color:var(--lz-jade-ink)}
.wo-pay{display:grid;justify-items:center;align-content:center;border-left:1.5px dashed var(--lz-border-soft);padding-left:15px;gap:4px}
.wo-pay strong{font:950 22px/1 var(--font-display);letter-spacing:-.02em}
.wo-pay .lz-btn{min-width:93px;margin-top:1px}
.wo-contents>.wo-line,.wo-contents>.wo-spaced{margin-bottom:12px}
.wo-stock{gap:6px}
.wo-stock span{flex:1;border-radius:var(--lz-r-sm);padding:9px 6px;text-align:center;background:var(--lz-jade-bg);color:var(--lz-jade-ink)}
.wo-choice .lz-btn{padding:8px 10px;font-size:12px}
.wo-shop-tools>.lz-btn{font-size:13px;padding:10px 15px}
@media(max-width:400px){
  .wo-shop-tools{gap:7px}
  .wo-shop-tools>.lz-btn{flex:1;white-space:nowrap;padding:8px}
  .wo-shop-tools .lz-btn{font-size:12px;padding:8px 6px}
}
.wo-friends{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.wo-friend{display:grid;gap:9px;padding:12px}
.wo-friend b{font-size:15px}
.wo-friend .lz-btn{font-size:11px;padding:6px 8px;white-space:nowrap;flex:none}
.wo-relay{cursor:pointer;border:0;background:var(--lz-jade-bg);color:var(--lz-jade-ink);border-radius:var(--lz-r-sm);font:900 12px var(--font-ui);padding:7px 5px}
.wo-relay:hover{background:var(--lz-lime-soft)}
.wo-friend .wo-line{gap:4px}
.wo-keepsake{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px;background:var(--lz-surface-soft);color:var(--lz-ink);font:850 12px var(--font-ui);border:0;border-radius:var(--lz-r-sm);padding:6px 5px}
.wo-keepsake:hover{background:var(--lz-lime-soft)}
.wo-keepsake svg:first-child{fill:var(--lz-gold)}
.wo-memory{display:grid;padding:15px;gap:12px}
.wo-memory img{display:block;width:100%;aspect-ratio:16/9;border-radius:var(--lz-r-sm)}
.wo-memory>b{text-align:right;color:var(--lz-jade-ink)}
#lz-trade-board .wo-memory p{font-size:15px;line-height:1.85;color:var(--lz-ink)}
.wo-stamp{font-size:11px;padding:3px 5px;border-radius:var(--lz-r-xs);gap:3px;color:var(--lz-sub);background:var(--lz-surface-soft)}
#lz-trade-board .wo-stamp svg{height:14px;width:14px}
.wo-stamp[data-lit="1"]{background:var(--lz-lime);color:var(--lz-ink)}
.wo-notice{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);width:max-content;max-width:95%;background:var(--lz-ink);color:var(--lz-white);border-radius:var(--lz-r-md);padding:10px 18px;font-weight:800}
#lz-trades{display:flex;flex-direction:column;gap:8px;align-items:flex-end;pointer-events:none}
#lz-trades>*{pointer-events:auto}
.wo-entry{font:850 13px/1 var(--font-ui);cursor:pointer;color:var(--lz-ink);background:var(--lz-white);border:2px solid var(--lz-ink);box-shadow:var(--lz-shadow-xs);border-radius:var(--lz-r-pill);padding:6px 10px}
.wo-entry span{font-size:11px;color:var(--lz-jade-ink)}
.wo-entry:hover{background:var(--lz-lime-soft)}
.wo-entry .wo-hot{color:var(--lz-ink);background:var(--lz-lime);padding:4px 6px;border-radius:var(--lz-r-pill)}
@media(prefers-reduced-motion:no-preference){
  #lz-trades .wo-receipt:not([hidden]){animation:wo-earn .23s var(--lz-ease,ease-out)}
}
@keyframes wo-earn{from{opacity:.45;margin-top:6px}to{opacity:1;margin-top:0}}
#lz-trades .wo-entry kbd{background:var(--lz-lime);color:var(--lz-ink)}
.wo-drive,.wo-receipt{display:grid;gap:6px;padding:12px;width:min(284px,90vw);box-shadow:var(--lz-shadow-ink);line-height:1.4}
.wo-drive b,.wo-receipt b{font-size:15px}
#lz-trades .wo-drive small.wo-impact{background:var(--lz-gold);color:var(--lz-ink);padding:2px 5px;border-radius:var(--lz-r-xs)}
.wo-drive time,.wo-receipt strong{border-radius:var(--lz-r-xs);padding:4px 7px;color:var(--lz-lime);background:var(--lz-ink);font-weight:900}
#lz-trades .lz-btn{font-size:12px;padding:8px;white-space:nowrap}
.wo-receipt{background:var(--lz-white)}
.wo-receipt p{color:var(--lz-jade-ink)}
.wo-receipt .wo-detail{display:flex;flex-wrap:wrap;gap:2px 10px}
.wo-detail span{white-space:nowrap}
body.lz-touch-active #lz-trades .wo-entry kbd{display:none}
@media(max-width:900px),(max-height:560px){
  #lz-trade-board{padding:max(5px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}
  .wo-shell header{padding:8px 12px;gap:6px}
  .wo-shell footer{padding:7px 12px;font-size:12px}
  #lz-trade-board h2{font-size:17px}
  #lz-trade-board h3{font-size:14px}
  .wo-body{grid-template-columns:minmax(212px,32%) minmax(0,1fr);padding:11px;gap:12px}
  .wo-shell nav button{font-size:12px;padding:7px 10px;gap:3px}
  .wo-cover{height:101px}
  .wo-citytext,.wo-current,.wo-shop{padding:10px;gap:8px}
  .wo-job{min-height:0;padding:9px;gap:6px}
  .wo-job-info{gap:4px}
  .wo-pay{padding-left:8px}
  .wo-pay .lz-btn{min-width:66px;padding:8px}
  .wo-pick{margin-bottom:8px}
  .wo-pick select{font-size:12px}
  .wo-friends{gap:8px}
  .wo-friend{padding:9px}
  .wo-drive,.wo-receipt{width:240px;padding:8px;gap:4px}
  .wo-drive b,.wo-receipt b{font-size:13px}
  #lz-trades{gap:5px}
}
@media(max-width:710px) and (min-height:481px),(max-width:589px){
  .wo-sign,.wo-shell nav svg{display:none}
  .wo-body{display:flex;flex-direction:column}
  .wo-event,.wo-contents{width:100%;flex:none}
  .wo-event{display:grid;grid-template-columns:32% 1fr}
  .wo-cover{height:100%;border-bottom:none;border-right:2px solid var(--lz-ink)}
  .wo-cover img{position:absolute;inset:0}
  .wo-cover b,.wo-cover span{left:6px;padding:4px;font-size:11px;gap:2px}
  .wo-cover b svg{display:none}
  .wo-citytext{gap:5px}
  .wo-citytext .lz-btn{padding:6px}
  .wo-citytext p,.wo-citytext small,.wo-numbers svg{display:none}
  .wo-citytext strong{font-size:15px}
  .wo-shell footer b:last-child{display:none}
  .wo-shell footer{gap:7px;flex-wrap:wrap}
  .wo-shell nav button{padding:7px 6px}
  .wo-pick small{display:none}
}
@media(min-width:590px) and (max-height:480px){
  .wo-shell header{padding:5px 10px}
  .wo-shell .wo-sign{display:none}
  .wo-shell footer{padding:4px 10px}
  .wo-shell nav button{padding:8px 9px}
  .wo-body{grid-template-columns:minmax(193px,31%) minmax(0,1fr);gap:10px;padding:9px;touch-action:pan-y}
  .wo-cover{height:69px}
  .wo-cover b,.wo-cover span{left:6px;padding:2px 6px;font-size:11px}
  .wo-cover b{bottom:5px}
  .wo-cover span{top:5px}
  .wo-citytext{gap:6px;padding:9px}
  .wo-citytext p,.wo-citytext small{display:none}
  .wo-citytext strong{font-size:16px}
  .wo-citytext .wo-numbers svg{display:none}
  .wo-rush{padding:4px 6px;font-size:11px}
  .wo-body .wo-cover{height:60px}
  .wo-citytext{padding:7px;gap:5px}
  .wo-citytext .lz-btn{padding:7px}
  .wo-job-info .wo-line{gap:4px}
  .wo-pick small{display:none}
  .wo-contents>.wo-line,.wo-contents>.wo-spaced{margin-bottom:8px}
  .wo-shop-tools>.lz-btn{padding:9px 10px}
  .wo-choice .lz-btn{padding:8px}
  .wo-friend .wo-stamp svg{display:none}
}
/* 交接按钮必须在触控驾驶区上方。多单收据不挡住油门、漂移和下车。 */
@media(max-height:570px) and (orientation:landscape){
  body.lz-touch-active #lz-trades:has(.wo-drive:not([hidden])){position:relative}
  body.lz-touch-active #lz-trades:has(.wo-drive:not([hidden])) .wo-entry{
    position:absolute;left:-41px;top:0;width:36px;height:36px;justify-content:center;padding:0
  }
  body.lz-touch-active #lz-trades:has(.wo-drive:not([hidden])) .wo-entry :is(b,span){display:none}
  body.lz-touch-active #lz-trades .wo-drive{position:relative;width:224px;padding:6px 8px;gap:2px}
  body.lz-touch-active #lz-trades .wo-drive time{padding:2px 5px;font-size:12px}
  body.lz-touch-active #lz-trades .wo-drive :is(p,small){font-size:12px}
  body.lz-touch-active #lz-trades .wo-drive [data-work=stack]{position:absolute;right:0;top:100%;margin-top:5px;background:var(--lz-lime);padding:6px 8px}
  body.lz-touch-active #lz-trades .wo-receipt{position:fixed;left:50%;top:48px;transform:translateX(-50%);width:258px;gap:4px;max-height:58vh;overflow:auto;touch-action:pan-y}
}
@media(max-height:385px) and (orientation:landscape){
  body.lz-touch-active #lz-trades .wo-drive{grid-template-columns:1fr auto;gap:3px 5px}
  body.lz-touch-active #lz-trades .wo-drive .wo-spaced:first-child{grid-column:1/-1}
  body.lz-touch-active #lz-trades .wo-drive .wo-spaced:nth-child(3){display:contents}
  body.lz-touch-active #lz-trades .wo-drive .wo-spaced small{grid-row:3;grid-column:1}
  body.lz-touch-active #lz-trades .wo-drive .wo-spaced button{grid-column:2;grid-row:2/4;padding:7px 6px}
}
@media(max-width:510px){
  .wo-shell header{flex-wrap:wrap;padding:7px 10px}
  .wo-shell nav{order:3;width:100%;justify-content:space-between;gap:2px}
  .wo-shell nav button{flex:1;justify-content:center}
  .wo-shell .lz-close{margin-left:auto}
  .wo-shell footer{display:grid;gap:0}
  .wo-friends{grid-template-columns:1fr}
  .wo-citytext .wo-spaced{font-size:11px}
  .wo-spaced{flex-wrap:wrap}
  .wo-shell .lz-badge{font-size:10px;padding:2px 5px}
}
`;
