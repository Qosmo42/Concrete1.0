export const MEETUP_STYLE = `
#lz-friends-overlay .mt-pane[hidden],#lz-friends-overlay .mt-btn[hidden]{display:none}
#lz-friends-overlay .mt-pane{
  --mt-gap:18px;--mt-pad:20px;
  flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,.96fr) minmax(0,1.04fr);
  gap:var(--mt-gap);padding:var(--mt-pad);overflow:auto;overscroll-behavior:contain;
  font-family:var(--font-ui,sans-serif);color:#14181f;
}
#lz-friends-overlay .mt-pane *{box-sizing:border-box}
.mt-pane :where(h2,h3,p,ul,li){margin:0;padding:0}
.mt-pane .jn-ico{height:1.25em;width:1.25em;flex:none;vertical-align:middle}
.mt-pane h2,.mt-pane h3{font-weight:900;text-wrap:balance;line-height:1.3;letter-spacing:-.02em}
.mt-pane h2{font-size:clamp(18px,2.6vh,24px)}
.mt-pane h3{font-size:18px;overflow-wrap:anywhere}
.mt-pane p{font-size:14px;font-weight:650;line-height:1.62;color:#4b5969}
.mt-pane button,.mt-pane select,.fr-head .mt-btn{font-family:inherit}
.mt-btn,.mt-places select{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  font-size:14px;font-weight:900;line-height:1.2;background:#fff;color:#14181f;
  padding:10px 14px;box-shadow:2px 2px 0 #14181f;border-radius:11px;
  border:2px solid #14181f;white-space:nowrap;cursor:pointer;
  touch-action:manipulation;-webkit-tap-highlight-color:transparent;
}
.mt-btn:disabled{cursor:default;opacity:.62;box-shadow:none}
.mt-btn.mt-start,.fr-head .mt-btn[aria-pressed=true]{background:#ccf73a}
.fr-head .mt-btn[data-pending=true]::before{
  content:"";height:8px;width:8px;border-radius:50%;border:1.5px solid #14181f;background:#ff6d4a;
}
.mt-btn:active:not(:disabled){transform:translate(1px,1px);box-shadow:none}
.mt-btn:focus-visible,.mt-places select:focus-visible{outline:3px solid #099d78;outline-offset:2px}
.mt-wrap,.mt-panel,.mt-post{display:flex;flex-direction:column;min-height:0;min-width:0;gap:var(--mt-gap)}
.mt-places{display:flex;align-items:center;gap:11px;font-size:14px;font-weight:900}
.mt-places span{flex:none}
.mt-places select{flex:1;min-width:0;max-width:100%;text-overflow:ellipsis}
.mt-pic,.mt-panel{
  flex:1;position:relative;background:#fff;min-width:0;
  border:2px solid #14181f;border-radius:17px;box-shadow:3px 3px 0 #14181f;overflow:hidden;
}
.mt-pic{background:#516073;display:flex;align-items:flex-end;min-height:132px;isolation:isolate}
.mt-pic::after,.mt-pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1}
.mt-pic::after{content:"";background:linear-gradient(to bottom,transparent 38%,rgba(14,18,31,.88) 98%)}
.mt-pic div{padding:var(--mt-pad);color:white}
.mt-pic span,.mt-chip{
  font-size:13px;font-weight:900;display:inline-flex;gap:6px;align-items:center;line-height:1;
  white-space:nowrap;border-radius:8px;background:#ccf73a;color:#14181f;padding:6px 9px;
}
.mt-pic h2{font-size:clamp(20px,3.7vh,36px);margin-top:7px}
.mt-panel{padding:var(--mt-pad);gap:12px}
.mt-panel h2{display:flex;align-items:center;justify-content:space-between;gap:6px}
.mt-chip{background:#eef2f7;font-variant-numeric:tabular-nums}
.mt-detail{justify-content:center;gap:20px}
.mt-detail h2{margin-bottom:6px;padding-bottom:14px;border-bottom:1.5px dashed #a3aeba}
.mt-detail .mt-chip{background:#ccf73a;font-size:15px}
.mt-panel.mt-detail{overflow:auto}
.mt-actions{display:flex;gap:10px;flex-wrap:wrap}
.mt-actions .mt-btn:last-child:not(.mt-start){box-shadow:none}
.mt-pane .mt-warning{font-size:13px;font-weight:800;background:#fff0d8;color:#773809;border-radius:10px;padding:7px 10px}
.mt-friends{overflow:auto;min-height:0;padding:0 5px 6px 0;list-style:none;overscroll-behavior:contain}
.mt-friends li{display:flex;align-items:center;gap:10px;padding:11px 0;border-top:1px solid #c3cdd7}
.mt-name{flex:1;min-width:0;display:grid;gap:4px}
.mt-name b,.mt-name small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mt-friends b{font-size:15px;font-weight:850}
.mt-name small{font-size:12px;color:#586477;font-weight:750}
.mt-steps{display:none}
@media(min-width:730px) and (min-height:610px){
  .mt-steps{
    margin-top:auto;display:grid;gap:11px;padding:18px;border-radius:14px;
    background:linear-gradient(118deg,#f4fbd9,#dff9f1);border:1.5px solid #b4d3c1;
  }
  .mt-steps h3{font-size:16px;margin-bottom:1px}
  .mt-steps p{display:flex;align-items:center;gap:10px;color:#213b39;font-size:13px;line-height:1.42}
}
.mt-face{
  display:grid;width:38px;height:38px;border-radius:50%;place-items:center;background:#b0f6da;color:#14181f;
  border:2px solid #14181f;font-size:17px;font-weight:900;flex:none;
}
.mt-friends li:nth-child(3n) .mt-face{background:#ccf73a}
.mt-friends li:nth-child(3n+2) .mt-face{background:#ffe49b}
.mt-empty{display:grid;justify-items:center;text-align:center;gap:12px;margin-block:auto;max-width:340px;align-self:center}
@media(max-width:780px),(max-height:565px){
  #lz-friends-overlay .mt-pane{--mt-pad:12px;--mt-gap:10px}
  .mt-panel{gap:8px}
  .mt-panel,.mt-pic{border-radius:13px}
  .mt-pane p,.mt-places{font-size:13px}
  .mt-friends b,.mt-pane h3{font-size:15px}
  .mt-btn,.mt-places select{padding:8px 10px;font-size:13px;gap:4px}
  .mt-actions{gap:8px}
  .mt-detail h2{margin-bottom:0;padding-bottom:9px}
}
@media(max-width:619px) and (orientation:portrait){
  #lz-friends-overlay .mt-pane{display:flex;flex-direction:column}
  .mt-post{flex:none}
  .mt-pic{flex:auto;height:clamp(132px,24vh,239px)}
  .mt-wrap{flex:auto;min-height:246px}
  .mt-panel{flex:1;min-height:216px}
  .mt-empty{gap:7px}
  .mt-detail,.mt-actions{justify-content:flex-start}
}
@media(max-width:500px){
  .fr-head .mt-btn{padding:7px 8px;font-size:12px}
  .fr-head .fr-head-controls{gap:7px}
  .fr-head .fr-head-ico{display:none}
  .fr-head .fr-title{font-size:14px}
}
@media(max-height:440px) and (orientation:landscape){
  #lz-friends-overlay .mt-pane{--mt-pad:9px;--mt-gap:9px;grid-template-rows:minmax(178px,1fr)}
  .mt-pane h2{font-size:16px}
  .mt-pic h2{font-size:20px}
  .mt-pane p,.mt-places{font-size:12px;line-height:1.41}
  .mt-wrap,.mt-post{gap:6px}
  .mt-pic{min-height:87px}
  .mt-panel{min-height:167px;overflow:auto}
  .mt-panel.mt-detail{justify-content:safe center}
  .mt-btn,.mt-places select{font-size:12px;padding:6px 8px;min-height:32px}
  .mt-detail .mt-chip,.mt-chip,.mt-pic span{font-size:12px;padding:4px 6px}
  .mt-friends li{padding:7px 0}
  .mt-empty{gap:6px}
  .mt-empty .mt-face,.mt-places span{display:none}
}
`;
