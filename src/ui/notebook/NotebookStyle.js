export const STYLE = `
.jn-root {
  --ink:var(--lz-ink,#14181f);
  --sub:var(--lz-sub,#5b6675);
  --lime:var(--lz-lime,#ccf73a);
  --soft:var(--lz-lime-soft,#f7fee0);
  --jade:var(--lz-jade-ink,#0c6b58);
  --shade:3px 3px 0 rgba(20,24,31,.14);
  --line:2px solid var(--ink);
  --radius:16px;
  --space:clamp(14px,2vh,20px);
  --gap:clamp(10px,1.46vh,16px);
  display:flex;flex-direction:column;isolation:isolate;
  color:var(--ink);background:var(--lz-bg,#f4f6f9);
  font:700 14px/1.48 var(--font-ui);font-variant-numeric:tabular-nums;
  overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;color-scheme:light;
}
.jn-root,.jn-root *{box-sizing:border-box}
.jn-root [hidden]{display:none!important}
.jn-root h2,.jn-root h3,.jn-root p{margin:0;padding:0}
.jn-root button{appearance:none;border:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;
  color:inherit;background:none;padding:0;font:inherit;cursor:pointer;touch-action:manipulation;
  transition:transform .13s,background-color .13s;line-height:1.22}
.jn-root button:disabled{cursor:default}
.jn-root button:focus-visible,.jn-root select:focus-visible{outline:3px solid var(--jade);outline-offset:2px}
.jn-root button:not(:disabled):active{transform:translateY(1px)}
.jn-root .jn-ico{width:1.25em;height:1.25em;flex:none;display:inline-block;vertical-align:middle}
.jn-root h2{font:900 clamp(18px,2.6vh,24px)/1.24 var(--font-ui);letter-spacing:-.03em}
.jn-root h3{font:900 clamp(14px,1.85vh,17px)/1.32 var(--font-ui)}
.jn-root p{font-weight:600;color:var(--sub)}
.jn-root progress{height:11px;display:block;width:100%;border:1.5px solid var(--ink);
  border-radius:999px;background:#fff;overflow:hidden;appearance:none}
.jn-root progress::-webkit-progress-bar{background:#eef2f7}
.jn-root progress::-webkit-progress-value{background:var(--lime);border-right:1px solid var(--ink)}
.jn-root progress::-moz-progress-bar{background:var(--lime)}
.jn-root .jn-btn,.jn-root [data-invite]{
  white-space:nowrap;border:var(--line);border-radius:10px;background:#fff;padding:9px 13px;
  font-size:13px;min-height:38px;font-weight:900;box-shadow:2px 2px 0 var(--ink);flex:none;
}
.jn-root .jn-btn:disabled{box-shadow:none;border-color:#cbd5e1;color:var(--sub);background:#eef2f7}
.jn-root .jn-go{background:var(--lime)}
.jn-bar{display:flex;align-items:center;flex:none;justify-content:space-between;gap:6px;padding:10px var(--space);
  border-bottom:1px solid #cbd5e1;background:#fff;position:sticky;top:0;z-index:2}
.jn-bar nav{display:flex;gap:6px}
.jn-bar button{padding:8px 12px;border-radius:10px;font-size:14px;font-weight:850;color:#465263}
.jn-bar button[aria-pressed=true]{background:var(--ink);color:var(--lime)}
.jn-bar small{display:inline-grid;place-items:center;color:var(--ink);background:var(--lime);
  border-radius:7px;min-width:18px;min-height:18px;font-size:11px}
.jn-bar .jn-time{color:var(--sub);display:inline-flex;gap:6px;align-items:center;font-size:13px;white-space:nowrap}
.jn-book,.jn-goals,.jn-awards{padding:var(--space);gap:var(--space);flex:1 0 auto;display:grid}
.jn-book{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
.jn-shelf{display:flex;flex-direction:column;gap:var(--gap);min-width:0}
.jn-line{display:flex;gap:6px;align-items:baseline;justify-content:space-between}
.jn-line span{font-size:13px;color:var(--sub);white-space:nowrap}
.jn-line b{font-size:1.32em;color:var(--ink);margin-left:.14em}
.jn-grid{flex:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(96px,1fr));gap:var(--gap)}
.jn-grid .jn-area{background:#fff;border:var(--line);border-radius:var(--radius);overflow:hidden;
  box-shadow:var(--shade);display:flex;flex-direction:column;align-items:stretch;gap:0}
.jn-area[aria-pressed=true]{background:var(--lime);box-shadow:3px 3px 0 var(--ink)}
.jn-placename{display:flex;align-items:center;justify-content:space-between;gap:3px;padding:10px 11px;
  border-top:1.5px solid var(--ink);font-size:clamp(13px,1.66vh,15px);white-space:nowrap}
.jn-placename strong{font-weight:900}
.jn-dots{display:flex;gap:3px;align-items:center}
.jn-dots i{display:block;width:7px;height:7px;border-radius:50%;border:1px solid #838b96;background:#fff}
.jn-dots .complete{background:var(--ink);border-color:var(--ink)}
.jn-shot,.jn-banner{position:relative;overflow:hidden;isolation:isolate;background:#dff0f8;flex:auto}
.jn-shot img,.jn-banner img,.jn-studio img{position:absolute;inset:0;z-index:-1;width:100%;height:100%;object-fit:cover}
.jn-shot img{transition:transform .22s}
.jn-shot small,.jn-lettermark,.jn-studio span{
  position:absolute;top:7px;left:7px;padding:3px 7px;background:#fff;font:900 11px/1.04 var(--font-ui);border:1.5px solid;border-radius:7px
}
.jn-area[aria-pressed=true] small{background:var(--lime)}
.jn-lettermark{color:var(--ink);inset:7px 7px auto auto;padding:2px 5px}
.jn-lettermark[data-found=true]{background:var(--lime)}
.jn-page{
  display:flex;flex-direction:column;min-width:0;
  border:var(--line);background:#fff;box-shadow:var(--shade);border-radius:var(--radius);overflow:hidden;
}
.jn-banner{min-height:98px;flex:1 0 auto;display:flex;align-items:end;justify-content:space-between;
  padding:var(--space);border-bottom:var(--line);background:#33576b}
.jn-banner img{object-position:50% 54%}
.jn-banner:after{content:'';position:absolute;inset:0;z-index:-1;background:linear-gradient(20deg,rgba(10,22,35,.87),transparent 73%)}
.jn-banner div{color:white;text-shadow:1px 2px 2px rgba(0,0,0,.44)}
.jn-banner span{font-weight:800;font-size:12px;letter-spacing:.066em}
.jn-banner h2{font-size:clamp(24px,3.6vh,35px);margin-top:4px}
.jn-lists{display:grid;grid-template-rows:repeat(3,minmax(min-content,1fr));flex:1 0 auto;padding:0 var(--space)}
.jn-stop .jn-index{align-self:center}
.jn-stop,.jn-reward{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:var(--gap);padding:clamp(12px,1.76vh,20px) 0}
.jn-stop+.jn-stop,.jn-reward+.jn-reward{border-top:1.5px dashed #c6cdd5}
.jn-index{display:grid;place-items:center;align-self:flex-start;min-width:29px;height:29px;
  border-radius:9px;border:1.7px solid;background:#eef2f7;font-size:13px;font-weight:900}
.jn-stop[data-done=true] .jn-index{background:var(--lime)}
.jn-stop h3 small,.jn-slot{font:740 11.5px/1.4 var(--font-ui);white-space:nowrap}
.jn-stop h3 small{background:#e6faf4;padding:2px 5px;border-radius:5px;color:var(--jade);display:inline-block}
.jn-stop h3 .jn-warning{background:#fff1d4;color:#82540b}
.jn-slot{display:inline-flex;gap:5px;align-items:center;color:var(--sub);margin-top:4px}
.jn-slot .jn-ico{width:13px;height:13px}
.jn-stop p,.jn-reward p{font-size:13px;margin-top:4px;line-height:1.45}
.jn-studio{position:relative;isolation:isolate;flex:1 0 148px;min-height:148px;overflow:hidden;border-bottom:var(--line)}
.jn-studio [data-stage]{position:absolute;inset:0;touch-action:none}
.jn-studio span{font-size:12px;padding:6px 10px;top:11px;left:11px;pointer-events:none}
.jn-studio button{position:absolute;top:11px;right:11px;border:var(--line);width:34px;height:34px;
  background:#fff;box-shadow:2px 2px 0 var(--ink);border-radius:10px}
.jn-sheet{padding:var(--space);background:repeating-linear-gradient(#fff,#fff 27px,#f8f9fb 27px,#f8f9fb 28px)}
.jn-sheet p{font-size:clamp(14px,1.88vh,17px);color:#353f50;font-weight:550;line-height:1.72;margin-top:11px}
.jn-sheet h2 .jn-ico{margin-right:6px}
.jn-sign{text-align:right;margin-top:10px}
.jn-empty .jn-go{margin-top:18px}
.jn-empty .jn-banner{max-height:54%}
.jn-sheet .jn-next{margin-top:16px;background:var(--soft);display:grid;text-align:left;gap:4px;
  width:100%;padding:11px 13px;grid-template-columns:1fr auto;border-radius:10px;border:1px solid #bed481}
.jn-next span{font-size:13px;color:#485234}
.jn-next .jn-ico{grid-area:1/2/3/3}
.jn-awards{display:flex;flex-direction:column}
.jn-titles{display:grid;flex:1;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,minmax(160px,1fr));gap:var(--gap)}
.jn-title,.jn-plan,.jn-work,.jn-jobs{
  display:flex;flex-direction:column;justify-content:center;gap:11px;background:white;
  border:var(--line);border-radius:var(--radius);padding:var(--space);box-shadow:var(--shade)
}
.jn-title div,.jn-row,.jn-plansum{display:flex;align-items:center;gap:8px}
.jn-title div span,.jn-reward h3 b{margin-left:auto;white-space:nowrap}
.jn-title div .jn-ico{width:24px;height:24px}
.jn-title .jn-btn{align-self:start}
.jn-title[data-earned=true]{background:var(--soft)}
.jn-title[data-selected=true]{border-color:var(--jade);box-shadow:3px 3px 0 var(--jade)}
.jn-title[data-selected=true] .jn-btn{background:#e6faf4;color:var(--jade);border:1px solid}
.jn-root .jn-help{font-size:13px}
.jn-help button,.jn-root .jn-link{font:850 13px/1.35 var(--font-ui);color:var(--jade);text-decoration:underline;text-underline-offset:3px}
.jn-root [data-goals]{display:flex;flex:1 0 auto;min-width:0}
.jn-goals{min-width:0;width:100%;flex:1 1 0%;grid-template-columns:minmax(0,.91fr) minmax(0,1.09fr)}
.jn-goals p{font-size:13px}
.jn-goals>div:first-child{display:flex;flex-direction:column;gap:var(--gap)}
.jn-jobs{justify-content:start;gap:7px}
.jn-from-desk .jn-line{align-items:center;flex-wrap:wrap}
.jn-plan{gap:9px}
.jn-plan select{appearance:auto;background:#f4f6f9;color:var(--ink);width:100%;text-overflow:ellipsis;
  font:750 14px/1.3 var(--font-ui);padding:10px 8px;border:1.5px solid var(--ink);border-radius:9px;cursor:pointer}
.jn-plan option{background:#fff}
.jn-plansum span{color:var(--sub);font-size:13px}
.jn-plansum b{font-size:17px}
.jn-row{gap:13px;flex-wrap:wrap}
.jn-work{background:var(--soft);flex:auto;gap:7px}
.jn-work h3:not(:first-child){margin-top:10px}
.jn-work .jn-link{align-self:start}
.jn-jobs .jn-link{align-self:end;min-height:32px}
.jn-reward{flex:auto;padding:12px 0}
.jn-reward h3{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.jn-reward h3 b{font-size:13px;background:var(--lime);padding:2px 6px;border-radius:5px}
.jn-reward .jn-index{padding:0 4px;align-self:center}
.jn-target{color:var(--jade);margin-top:6px;font-size:13px}
@media(hover:hover){
  .jn-root .jn-btn:not(:disabled):hover,.jn-root [data-invite]:hover{background:var(--lime);transform:translateY(-1px)}
  .jn-grid .jn-area:hover{box-shadow:3px 3px 0 var(--ink)}
  .jn-area:hover img{transform:scale(1.045)}
  .jn-bar button[aria-pressed=false]:hover{background:#eef2f7}
  .jn-sheet .jn-next:hover{border-color:var(--ink)}
}
@media(max-width:1000px),(max-height:730px){
  .jn-root{--space:13px;--gap:9px;--radius:13px}
  .jn-banner{min-height:94px}
  .jn-placename{padding:8px 9px}
  .jn-bar{padding:7px var(--space)}
  .jn-stop,.jn-reward{padding:9px 0}
  .jn-stop p{font-size:12.5px}
  .jn-root .jn-btn,.jn-root [data-invite]{padding:7px 10px;font-size:12.5px;min-height:34px}
  .jn-sheet p{font-size:14px;line-height:1.55;margin-top:7px}
  .jn-index{font-size:12px;min-width:25px;height:25px}
  .jn-title{gap:9px}
  .jn-title h3{font-size:15px}
}
@media(max-width:920px){
  .jn-placename{padding:7px}
  .jn-dots{gap:2px}
  .jn-dots i{width:5px;height:5px}
  .jn-titles{grid-template-columns:repeat(2,1fr)}
  .jn-placename{font-size:12.5px}
  .jn-bar button{font-size:13px;padding:7px 8px}
}
@media(max-width:780px){
  .jn-root{--space:11px}
  .jn-grid .jn-area{border-radius:11px}
  .jn-book{grid-template-columns:minmax(0,.96fr) minmax(0,1.04fr)}
  .jn-root .jn-btn .jn-ico{display:none}
  .jn-stop h3{font-size:14px}
  .jn-stop .jn-index{display:none}
  .jn-stop{grid-template-columns:1fr auto}
  .jn-root .jn-placename{padding:6px}
  .jn-row{gap:7px}
}
@media(max-width:700px){
  .jn-root{--radius:12px;--gap:9px;--space:11px}
  .jn-book,.jn-goals{display:flex;flex-direction:column}
  .jn-from-desk{order:-1}
  .jn-page{flex:auto}
  .jn-root h2{font-size:17px}
  .jn-bar .jn-time{font-size:11px}
  .jn-bar nav{gap:2px}
  .jn-bar button{font-size:12.5px}
  .jn-shelf{gap:6px}
  .jn-grid{
    flex:none;display:flex;height:102px;gap:8px;overflow:auto;overscroll-behavior-x:contain;
    padding:1px 4px 6px 0;scrollbar-width:thin;scrollbar-color:#8794a1 transparent;
  }
  .jn-grid .jn-area{width:116px;flex:none}
  .jn-grid .jn-placename{font-size:12px}
  .jn-shot small{font-size:10px;top:4px;left:4px;padding:2px 4px}
  .jn-line span{font-size:12px}
  .jn-root .jn-banner h2{font-size:23px}
  .jn-banner{min-height:106px}
  .jn-banner span,.jn-stop h3 small,.jn-slot{font-size:11px}
  .jn-stop{min-height:73px;padding:10px 0}
  .jn-titles{grid-template-columns:1fr;grid-template-rows:none}
  .jn-title{display:grid;grid-template-columns:1fr auto;gap:6px 11px;justify-content:normal}
  .jn-title div{grid-column:1/-1}
  .jn-title .jn-btn{grid-column:2;grid-row:2/4;align-self:center}
  .jn-title p{font-size:12.5px}
  .jn-work h3:not(:first-child){margin-top:5px}
  .jn-studio{min-height:135px}
  .jn-studio span{padding:5px 7px;font-size:11px;left:6px;top:6px}
  .jn-studio button{top:7px;right:7px}
}
@media(max-width:584px){
  .jn-bar nav{width:100%;justify-content:space-between}
  .jn-bar button{font-size:12px;gap:3px;padding:8px 7px}
  .jn-bar button small{font-size:10px;min-width:14px;min-height:14px}
  .jn-bar .jn-time{display:none}
  .jn-reward h3 b{margin:0}
  .jn-sheet .jn-next{margin-top:8px;padding:8px}
  .jn-sign{margin-top:6px}
}
@media(max-width:390px){
  .jn-bar button{font-size:12px;gap:3px;padding:8px 6px}
  .jn-bar .jn-ico{display:none}
  .jn-line b{font-size:1.15em}
  .jn-root .jn-btn,.jn-root [data-invite]{font-size:12px;padding:6px 8px}
  .jn-root .jn-row .jn-btn{min-height:33px}
  .jn-reward{grid-template-columns:1fr auto}
  .jn-reward .jn-index{padding:0 6px;position:absolute;top:4px;right:0}
  .jn-reward{position:relative}
  .jn-reward h3{padding-right:38px}
  .jn-reward .jn-btn{align-self:end}
}
@media(orientation:landscape) and (max-height:560px) and (min-width:600px){
  .jn-root{--space:8px;--gap:7px;--radius:11px}
  .jn-bar{padding:3px 8px}
  .jn-bar button{font-size:12px;gap:4px;padding:6px 8px}
  .jn-bar .jn-time{font-size:11px}
  .jn-book,.jn-goals{display:grid;grid-template-columns:minmax(0,.94fr) minmax(0,1.06fr)}
  .jn-book .jn-grid{display:grid;flex:auto;height:auto;grid-template-rows:repeat(3,minmax(60px,1fr));padding:0;overflow:visible}
  .jn-grid .jn-area{border-radius:9px;width:auto}
  .jn-grid .jn-placename{padding:5px 7px;font-size:11px}
  .jn-grid .jn-shot small{padding:2px 4px;font-size:9px;top:3px;left:3px}
  .jn-line h2,.jn-sheet h2{font-size:15px}
  .jn-line span{font-size:11.5px}
  .jn-stop{grid-template-columns:1fr auto;padding:6px 0;min-height:52px}
  .jn-stop .jn-index{display:none}
  .jn-stop p{font-size:11px;margin-top:2px}
  .jn-slot{font-size:10px;margin-top:2px}
  .jn-stop h3{font-size:13px}
  .jn-stop h3 small{font-size:10px}
  .jn-banner{min-height:67px;padding:8px 10px}
  .jn-root .jn-banner h2{font-size:18px}
  .jn-banner span{font-size:10px}
  .jn-root .jn-btn,.jn-root [data-invite]{font-size:11px;min-height:29px;padding:5px 8px}
  .jn-root .jn-btn .jn-ico{display:none}
  .jn-page.jn-reading{max-height:calc(100dvh - 112px);overflow:auto}
  .jn-reading .jn-sheet p{font-size:13px}
  .jn-studio{flex:0 0 123px;min-height:123px}
  .jn-titles{grid-template-columns:repeat(3,1fr);grid-template-rows:none}
  .jn-title{display:flex;gap:6px}
  .jn-title h3{font-size:13px}
  .jn-title p{font-size:11.5px}
  .jn-title .jn-btn{align-self:start}
  .jn-goals p{font-size:12px}
}
@media(prefers-reduced-motion:reduce){.jn-root button,.jn-shot img{transition:none}}
.jn-line h2 .jn-today{color:inherit;font-size:inherit}
.jn-line h2 .jn-now{display:none;color:inherit}
@media(max-width:584px){
  .jn-line h2 .jn-today{display:none}
  .jn-line h2 .jn-now{display:inline;font-size:14px;letter-spacing:0}
}
`;
