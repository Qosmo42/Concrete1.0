// The scene remains visible behind both tables. Suppress only walk-mode HUD.
export function installTableStyles() {
  if (document.getElementById('lz-table-styles')) return;
  const style = document.createElement('style');
  style.id = 'lz-table-styles';
  style.textContent = `
    body.lz-table-live :is(#lz-hud,#lz-day1-card,#lz-day1-ribbon,#lz-hotspot-pill,.lz-mp-top,.lz-bar-hud-stack,
      #lz-prompt-stack,.lz-bar-pill,#lz-touch-controls,.lz-mp-sponsor-btn,.lz-mp-chat-toggle,#lz-mp-hud) {
      visibility:hidden!important;pointer-events:none!important
    }
    .lz-dc-ov.table-active {padding:0;background:none;-webkit-backdrop-filter:none;backdrop-filter:none}
    .lz-table-ui {
      position:fixed;inset:0;z-index:var(--lz-z-modal);overflow:hidden;touch-action:none;
      --gap:clamp(9px,1.8vmin,20px);--top:max(var(--gap),env(safe-area-inset-top));
      --left:max(var(--gap),env(safe-area-inset-left));--right:max(var(--gap),env(safe-area-inset-right));
      --bottom:max(var(--gap),env(safe-area-inset-bottom));
      color:var(--lz-ink);font:750 15px/1.36 var(--font-ui);font-variant-numeric:tabular-nums;
      -webkit-user-select:none;user-select:none
    }
    .lz-table-ui *{box-sizing:border-box}
    .lz-table-ui [hidden]{display:none!important}
    .lz-table-ui button{touch-action:manipulation;font:inherit;white-space:nowrap;cursor:pointer}
    .lz-table-ui button:disabled{cursor:default}
    .lz-table-ui .lz-btn {min-height:40px}
    .lz-table-ui .lz-close {font-size:22px;background:white;display:grid;place-items:center;width:39px;height:39px;flex-shrink:0;padding:0}
    .lz-table-ui .tb-box{border:var(--lz-stroke) solid var(--lz-ink);background:var(--lz-white);box-shadow:var(--lz-shadow-ink);border-radius:var(--lz-r-lg)}
    .lz-table-ui small{font-size:.81em;color:var(--lz-muted);font-weight:700}
    .dt-meta,.dt-tools,.dt-head,.dt-bottom,.dt-sheet{position:absolute;z-index:2}
    .dt-meta{left:var(--left);top:var(--top);padding:8px 14px;display:grid}
    .dt-head {top:var(--top);left:50%;transform:translateX(-50%);padding:9px 16px;display:flex;align-items:center;gap:12px;text-align:center}
    .dt-head b,.dt-seat b {display:flex;align-items:center;gap:6px;justify-content:center;font-weight:900}
    .dt-head b {font-size:1.1em}
    .dt-head span{padding:5px 10px;border-radius:var(--lz-r-sm);background:var(--lz-jade-bg);color:var(--lz-jade-ink);white-space:nowrap}
    .dt-head time{font-weight:900}
    .dt-head.your-call span,.dt-seat.is-turn{background:var(--lz-lime);color:var(--lz-ink)}
    .dt-tools{top:var(--top);right:var(--right);display:flex;gap:8px;align-items:center}
    .dt-places{position:absolute;inset:0;pointer-events:none;transition:opacity .18s}
    .dt-seat {position:absolute;z-index:1;display:grid;justify-items:center;gap:2px;text-align:center;pointer-events:none;
      padding:6px 11px;max-width:min(24vw,200px);min-width:74px;overflow-wrap:anywhere;
      left:clamp(10vw,var(--tx,50vw),90vw);top:clamp(18vh,var(--ty,42vh),62vh);transform:translate(-50%,-50%)}
    .dt-seat[data-seat="1"]{transform:translate(-92%,-50%);left:max(13vw,var(--tx,22vw))}
    .dt-seat[data-seat="3"]{transform:translate(-8%,-50%);left:min(87vw,var(--tx,78vw))}
    .dt-seat.is-last {box-shadow:0 0 0 3px var(--lz-lime),var(--lz-shadow-ink-lg)}
    .dt-seat.is-last span {font-weight:950;color:var(--lz-jade-ink)}
    .dt-seat small {font-size:.72em;color:var(--lz-ink);opacity:.7}
    .dt-seat em {position:absolute;bottom:calc(100% + 8px);background:white;border:2px solid var(--lz-ink);
      border-radius:12px;padding:5px 10px;width:max-content;max-width:190px;font-size:.88em;font-style:normal;animation:dt-bubble 4s ease both}
    @keyframes dt-bubble {0%,88%{opacity:1}100%{opacity:0}}
    .dt-bottom {bottom:var(--bottom);left:50%;transform:translateX(-50%);max-width:calc(100vw - var(--left) - var(--right) - 8px);width:max-content}
    .dt-bottom [data-dc-deck]{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:10px 12px}
    .dt-bottom [data-dc-deck]>*,.dt-line>*{min-width:0}
    .dt-line b,.dt-line small{overflow-wrap:anywhere}
    .dt-line,.dt-hand,.dt-faces{display:flex;gap:7px;align-items:center;justify-content:center}
    .dt-line {flex-wrap:wrap}
    .dt-info {font-size:.88em}
    .dt-hand,.dt-faces{gap:4px}
    .dt-info .lz-btn {padding:6px 11px}
    .dt-note {font-size:.92em;line-height:1.4;padding:0 8px}
    .dt-note small{display:block}
    .dt-sheet {right:var(--right);top:calc(var(--top) + 54px);width:min(334px,90vw);padding:14px;display:grid;
      grid-template-rows:auto minmax(0,1fr) auto;gap:10px;max-height:calc(100% - var(--top) - var(--bottom) - 56px);z-index:4;touch-action:pan-y}
    .dt-sheet header,.dt-event{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .dt-scroll {display:grid;overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
    .dt-event {padding:9px 3px;border-top:1px solid var(--lz-line,#e2e5e9);font-size:14px}
    .dt-event span{flex:1;overflow-wrap:anywhere}
    .dt-event:first-child{background:var(--lz-lime-soft)}
    .dt-sheet footer{font-size:13px;color:var(--lz-jade-ink);line-height:1.6}
    .dt-bottom [data-dc-notice]{border:2px solid var(--lz-ink);border-radius:var(--lz-r-md);padding:6px;background:white;margin-bottom:6px}
    @media(max-height:520px),(max-width:850px){
      .lz-table-ui{font-size:13px;--gap:8px}
      .lz-table-ui .lz-btn,.lz-table-ui .lz-close {padding:6px 9px;min-height:34px}
      .lz-table-ui .lz-close{height:34px;width:34px;font-size:20px;padding:0}
      .dt-tools,.dt-hand,.dt-line,.dt-info,.dt-faces{gap:4px}
      .dt-meta,.dt-head,.dt-seat{padding:4px 8px}
      .dt-meta{display:none}
      .dt-head {left:var(--left);transform:none;gap:6px;max-width:calc(100vw - var(--left) - var(--right) - 132px)}
      .dt-head b{font-size:1em}
      .dt-head span{padding:3px 6px}
      .dt-bottom [data-dc-deck]{gap:4px;padding:5px 7px}
      .dt-line.dt-main .lz-btn{min-height:35px}
      .dt-bottom .dt-faces button{padding:3px}
      .dt-info .dt-note small {font-size:11px}
      .dt-seat .dt-hand{gap:1px}
      .dt-seat .dt-hand svg{width:15px;height:15px}
      .dt-seat[data-seat="1"]{left:var(--left);transform:translateY(-50%)}
      .dt-seat[data-seat="3"]{left:auto;right:var(--right);transform:translateY(-50%)}
      .dt-seat[data-seat="2"]{top:clamp(21vh,var(--ty,40vh),46vh)}
      .dt-sheet{top:calc(var(--top) + 42px);padding:10px}
    }
    @media(max-width:530px){
      .dt-head{display:grid}
      .dt-tools [data-dc-history]{padding:5px 6px}
      .dt-head b{flex-wrap:wrap}
      .dt-line{gap:6px}
      .dt-info .dt-note{order:8;width:100%;font-size:13px;text-align:center}
      .dt-info .dt-note small{display:inline}
      .dt-line .dt-note{padding:0 3px}
      .dt-seat{min-width:64px;max-width:29vw;padding:4px}
      .dt-seat[data-seat="2"]{top:clamp(28vh,var(--ty,32vh),34vh)}
      .dt-hand{gap:2px}
      .dt-faces{order:5;width:100%}
      .dt-seat .dt-hand svg{width:13px}
      .dt-info .dt-hand svg{width:19px}
      .dt-seat[data-seat="1"],.dt-seat[data-seat="3"]{top:clamp(32vh,var(--ty,46vh),46vh)}
    }
    .dt-standalone{position:fixed;inset:0;z-index:var(--lz-z-modal);background:var(--lz-ink)}
    .dt-standalone .lz-dc-vp-mount{height:100%;width:100%}
    .dt-standalone .dt-seat[data-seat="2"] {top:22%}
    .dt-standalone .dt-seat[data-seat="0"] {top:60%}
    .tb-stakes,.dt-command,.dt-options,.dt-commit,.dt-numbers {display:flex;gap:6px;align-items:center;justify-content:center}
    .dt-command{gap:15px}
    .tb-stakes{flex-wrap:wrap}
    .lz-table-ui .tb-stakes button,.dt-options button,.dt-numbers button,.tb-stakes input {
      display:grid;place-items:center;padding:4px 9px;min-width:36px;height:38px;line-height:1;
      background:var(--lz-white);border:2px solid var(--lz-ink);border-radius:var(--lz-r-sm);font-weight:850;color:var(--lz-ink)
    }
    .tb-stakes input{display:inline-block;width:7em;user-select:auto;font:inherit}
    .lz-table-ui button:disabled {opacity:.34;cursor:default}
    .lz-table-ui button[aria-pressed=true] {background:var(--lz-lime);box-shadow:0 2px var(--lz-ink)}
    .lz-table-ui .tb-urgent {color:var(--lz-red,#ab172d)}
    .dt-commit button {min-width:78px}
    .dt-commit [data-dc-bid]{min-width:124px}
    .dt-commit [data-dc-challenge] {background:var(--lz-coral);color:var(--lz-ink)}
    .dt-options button {padding:4px;width:40px;height:42px}
    .dt-options button[data-dc-zhai] {width:52px}
    .dt-numbers {flex-wrap:wrap}
    .dt-numbers button{flex:1 1 35px;max-width:60px;padding:3px}
    .dt-bottom:has(.dt-numbers){width:min(750px,100%)}
    .dt-bottom .dt-info {justify-content:space-between}
    .dt-info small{font-size:.95em}
    .dt-info .lz-btn{min-height:31px;font-size:.95em}
    .dt-bottom:has(.dt-numbers) [data-dc-deck] {gap:9px}
    .dt-seat b,.dt-event span{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .dt-head b{overflow-wrap:anywhere;min-width:0}
    .dt-seat {grid-template-columns:minmax(0,1fr)}
    .dt-seat b>span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
    .dt-seat b>small {flex:none}
    .dt-scroll{min-height:0}
    .dt-sheet p{margin:0}
    .dt-sheet:has([data-dc-leave-now]){left:50%;top:44%;transform:translate(-50%,-50%);width:min(390px,92vw)}
    @media (max-height:540px),(max-width:780px) {
      .dt-command,.dt-options,.dt-commit,.dt-numbers,.tb-stakes{gap:4px}
      .dt-options button,.dt-options button[data-dc-zhai],.dt-numbers button,.lz-table-ui .tb-stakes button {height:34px;min-width:31px;padding:3px}
      .dt-options button{width:35px}
      .dt-options button[data-dc-zhai]{width:42px}
      .dt-commit [data-dc-bid]{min-width:95px}
      .dt-commit button{min-width:55px}
      .dt-numbers button{flex-basis:30px}
      .dt-bottom:has(.dt-numbers){width:min(628px,100%)}
      .dt-bottom:has(.dt-numbers) [data-dc-deck]{gap:5px}
      .dt-info .lz-btn{padding:2px 8px;min-height:26px}
      .dt-info small {font-size:12px}
      .dt-seat b{flex-wrap:wrap;gap:1px 4px;max-width:100%;min-width:0}
      .dt-seat small{font-size:11px}
    }
    @media(max-width:620px) {
      .dt-command{flex-wrap:wrap;gap:6px}
      .dt-numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(31px,1fr));justify-items:stretch}
      .dt-options,.dt-commit{width:100%;gap:5px}
      .dt-options{display:grid;grid-template-columns:repeat(6,minmax(0,1fr)) repeat(2,minmax(0,1.15fr))}
      .dt-options button,.dt-options button[data-dc-zhai]{width:100%;min-width:0;padding:2px}
      .dt-options button svg{max-width:100%;height:auto}
      .dt-commit button{flex:auto}
      .dt-info small{order:4;width:100%;text-align:center}
      .dt-numbers button,.dt-options button,.dt-options button[data-dc-zhai]{height:36px}
      .dt-head{max-width:calc(100vw - 154px)}
      .dt-head b{font-size:13px}
      .dt-tools .lz-btn{font-size:12px}
      .dt-bottom{min-width:min(330px,calc(100vw - var(--left) - var(--right) - 8px))}
      .dt-seat.is-last span{font-size:12px}
    }
    @media(max-width:365px) {
      .dt-bottom{max-width:calc(100vw - var(--left) - var(--right))}
      .dt-bottom [data-dc-deck]{padding-inline:5px}
      .dt-numbers{grid-template-columns:repeat(auto-fit,minmax(29px,1fr));gap:3px}
      .dt-numbers button{min-width:0;padding:2px}
      .dt-options{gap:3px}
      .dt-info .dt-hand svg{width:17px}
      .dt-info .lz-btn{padding-inline:5px}
      .dt-info strong{font-size:11px}
      .dt-info small{font-size:11px}
      .dt-seat .dt-hand svg{width:11px}
      .dt-head{max-width:calc(100vw - 136px)}
    }
    @media(max-height:530px){
      .dt-seat:is([data-seat="1"],[data-seat="3"]){top:clamp(26vh,var(--ty),43vh)}
      .dt-seat[data-seat="2"]{top:23vh}
      .dt-seat{font-size:12px}
      .dt-options button svg{width:21px}
      .dt-bottom [data-dc-notice]{padding:2px}
    }
  `;
  document.head.appendChild(style);
}
