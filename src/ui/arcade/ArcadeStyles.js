export const arcadeStyles = `
.lz-arcade[hidden], .lz-arcade [hidden] { display:none!important; }
.lz-arcade {
  --ac:#ffa74c; --fg:var(--lz-ink,#14181f); --light:#fff;
  position:fixed; inset:0; z-index:var(--lz-z-modal,56); background:rgba(12,25,34,.47);
  color:var(--fg); display:grid; place-items:center; pointer-events:auto;
  font:700 14px/1.4 var(--font-ui,sans-serif); user-select:none; touch-action:manipulation;
}
.lz-arcade:is([data-kind=rings],[data-kind=darkchess]) { --ac:#69e4c1; }
.lz-arcade * { box-sizing:border-box; }
.lz-arcade button {
  background:white; color:var(--fg); cursor:pointer; border:2px solid var(--fg);
  border-radius:var(--lz-r-md,12px); box-shadow:0 3px var(--fg); font:900 14px/1.2 var(--font-ui,sans-serif);
  min-height:40px; padding:6px 14px; margin:0; touch-action:manipulation;
}
.lz-arcade button.primary { background:var(--lz-lime,#ccf73a); }
.lz-arcade button:disabled { cursor:default; opacity:.52; }
.lz-arcade button:not(:disabled):active { transform:translateY(2px); box-shadow:0 1px var(--fg); }
.lz-arcade button:focus-visible { outline:3px solid #327ae8; outline-offset:2px; }
.lz-arc-card {
  width:min(464px,95vw); background:#fffcf7; border:2.5px solid var(--fg); border-radius:var(--lz-r-xl,20px);
  box-shadow:0 5px var(--fg); max-height:calc(100dvh - 24px); overflow:auto; overscroll-behavior:contain;
}
.lz-arc-head,.lz-arc-actions,.lz-arc-banner { display:flex; align-items:center; gap:10px; padding:14px 18px; }
.lz-arc-head b { font-weight:950; }
.lz-arc-head span { margin-right:auto; font-size:13px; color:#47525d; }
.lz-arc-head button { width:36px; min-height:34px; padding:0; border-radius:50%; font-size:22px; }
.lz-arc-banner {
  position:relative; background:var(--ac); border-block:2px solid var(--fg); gap:8px;
  background-image:radial-gradient(#1428341c 1px,transparent 1.4px);background-size:7px 7px;
}
.lz-arc-banner h2 { font-size:clamp(25px,4vw,34px); margin:4px 0 0; letter-spacing:.035em; font-weight:1000; }
.lz-arc-banner small { font-size:12px; font-weight:850; }
.lz-arc-banner>b { margin-left:auto; color:#fff; background:var(--fg); padding:6px 13px; font-size:18px; border-radius:9px; transform:rotate(-4deg); }
.lz-arc-help { padding:14px 20px 9px; font-size:14px; line-height:1.58; font-weight:650; }
.lz-arc-help p { margin:0 0 8px; }
.lz-arc-note { margin:0 18px; padding-top:9px; text-align:center; border-top:1px dashed #abb7bc; font-size:12px; color:#46545e; }
.lz-arc-actions { padding-bottom:19px; }
.lz-arc-actions>button { flex:1; }
.lz-arc-actions>.primary { flex:1.6; }
@media(max-height:480px) {
  .lz-arc-card { width:min(540px,95vw); }
  .lz-arc-head,.lz-arc-banner,.lz-arc-actions { padding:8px 14px; }
  .lz-arc-banner h2 { font-size:24px; }
  .lz-arc-help { padding:9px 17px 2px; font-size:13px; }
  .lz-arc-actions { padding-bottom:13px; }
  .lz-arc-note { padding-top:5px; }
}

/* 棋盘采用整格点击范围，木纹与交叉线跟随棋子中心等比缩放。 */
.lz-arcade:has(.lz-tbl) { background:rgba(8,24,33,.87); }
.lz-tbl {
  --edge:min(680px,calc(100dvh - 109px),calc(100vw - 340px));
  --board:var(--edge); --ratio:1;
  display:grid; grid-template-columns:var(--board) 246px; align-items:center;
  gap:24px; padding:16px 20px 20px; position:relative; max-height:calc(100dvh - 12px);
  border:2.5px solid var(--fg); border-radius:var(--lz-r-xl,20px);
  background:#fffcf7; box-shadow:0 5px var(--fg); overflow:auto; overscroll-behavior:contain;
}
.lz-tbl.dark { --ratio:2; --board:min(800px,calc(200dvh - 218px),calc(100vw - 340px)); }
.lz-tbl-main { min-width:0; }
.lz-tbl-h,.lz-tbl-turn,.lz-tbl-players,.lz-tbl-nav { display:flex; align-items:center; gap:10px; }
.lz-tbl-h { padding-bottom:12px; }
.lz-tbl-h b { font-size:17px; font-weight:950; }
.lz-tbl-h span { padding:3px 8px; background:var(--ac); border-radius:6px; font-size:12px; }
.lz-tbl-h button { margin-left:auto; min-height:34px; }
.lz-tbl-surface {
  border:2px solid var(--fg); border-radius:11px; box-shadow:0 4px #6c4227;
  background:repeating-linear-gradient(174deg,#743b1510 0px,transparent 2px 13px),
    linear-gradient(125deg,#fcd79b,#f6bd72 53%,#ffd9a1);
  padding:1.65%; aspect-ratio:var(--ratio); position:relative; display:grid;
}
.lz-tbl .lz-tbl-grid { position:relative; display:grid; grid-template:repeat(15,1fr)/repeat(15,1fr); container-type:inline-size; }
.lz-tbl.five .lz-tbl-grid::before {
  content:''; position:absolute; inset:calc(50% / 15); pointer-events:none;
  background:linear-gradient(90deg,#794820 1px,transparent 1px),linear-gradient(#794820 1px,transparent 1px);
  background-size:calc(100% / 14) calc(100% / 14); box-shadow:1px 1px #794820;
}
.lz-tbl .lz-tbl-grid>button,.lz-tbl .lz-tbl-grid>button:not(:disabled):active {
  position:relative; background:none; display:grid; place-items:center; padding:0; margin:0;
  min-width:0; min-height:0; border:0; border-radius:12%; box-shadow:none; transform:none; opacity:1;
}
.lz-tbl-grid span { position:absolute; inset:6%; border-radius:50%; pointer-events:none; display:grid; place-items:center; }
.lz-tbl .black span,.lz-tbl .white span {
  background:radial-gradient(ellipse at 36% 25%,#607080,#151924 64%,#070914);
  box-shadow:0 2px 2px #68351977,inset 0 -2px #16121d44;
}
.lz-tbl .white span { background:radial-gradient(ellipse at 36% 25%,#fff 16%,#f4f0df 66%,#bcb8a8); }
.lz-tbl .five,.lz-tbl .lz-tbl-grid { touch-action:manipulation; }
.lz-tbl.five .star:not(.black,.white):before { content:''; position:absolute; inset:40%; background:#613918; border-radius:50%; }
.lz-tbl.five .last:after { content:''; position:absolute; inset:39%; border-radius:50%; background:#ff5941; box-shadow:0 0 0 1px #7d200d; }
.lz-tbl.five .line span { outline:2px solid #dbfe42; outline-offset:-2px; }
.lz-tbl.five .pick span { background:#1a2438ab; box-shadow:inset 0 0 0 2px #d6ff44,0 0 0 1px #1a2438; }
.lz-tbl.five[data-side=white] .pick span { background:#fafbecd9; box-shadow:inset 0 0 0 2px #019e9c,0 0 0 1px #1a2438; }
.lz-tbl.dark .lz-tbl-grid { grid-template:repeat(4,1fr)/repeat(8,1fr); }
.lz-tbl.dark .lz-tbl-grid button { border-radius:0; box-shadow:0 0 0 1px #8454269c; }
.lz-tbl.dark .lz-tbl-grid span {
  inset:8%; font-size:clamp(14px,5.8cqw,46px); font-family:serif; font-weight:900;
}
.lz-tbl.dark :is(.black,.red,.down) span {
  background:linear-gradient(150deg,#fff2ce,#ffcf85); border:1.5px solid currentColor;
  box-shadow:0 2px #6b390a,inset 0 0 0 .45cqw #ffdb99,inset 0 0 0 .62cqw currentColor;
}
.lz-tbl.dark .red span { color:#c0220f; }
.lz-tbl.dark .down span {
  background:radial-gradient(ellipse at 40% 20%,#286c70,#123342);color:#94f0d8;
  border-color:#183443; font-size:clamp(13px,4.4cqw,38px);
  box-shadow:0 2px #6b390a,inset 0 0 0 .47cqw #163844,inset 0 0 0 .6cqw #ffc56c;
}
.lz-tbl.dark .last { background:#ff9960; }
.lz-tbl.dark .lz-tbl-grid .legal { background:#c1ea72a6; box-shadow:inset 0 0 0 2px #367249; }
.lz-tbl.dark .lz-tbl-grid :is(.pick,.origin) { background:#edff6a; box-shadow:inset 0 0 0 3px #142a36; }
.lz-tbl.dark .origin span { transform:translateY(-4%); }
.lz-tbl-grid button.last span { animation:lz-stone .18s ease-out; }
@keyframes lz-stone { from { transform:scale(1.16); } to { transform:scale(1); } }
@media (hover:hover) {
  .lz-tbl-grid button:enabled:hover { background:#fffa; }
}
.lz-tbl aside { display:grid; gap:14px; align-content:center; min-width:0; }
.lz-tbl-players>div {
  flex:1; min-width:0; background:#efede5; padding:8px; text-align:center;
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap; border-radius:9px; font-size:13px;
}
.lz-tbl-players>div.playing { color:white; background:var(--fg); box-shadow:0 3px var(--ac); }
.lz-tbl-turn { justify-content:space-between; font-size:22px; font-weight:950; }
.lz-tbl-turn b { font-size:16px; font-variant-numeric:tabular-nums; }
.lz-tbl-turn b[data-urgent="true"] { color:#b3250c; }
.lz-tbl-info { font-size:15px; }
.lz-tbl-detail { font-size:13px; color:#51616a; border-top:1px dashed #b3bdba; padding-top:10px; overflow-wrap:anywhere; }
.lz-tbl-nav>button { flex:1; white-space:nowrap; }
.lz-tbl-nav>button.primary { flex:1.6; }
.lz-tbl [data-t=overlay] { position:absolute; inset:0; background:#031221ad; display:grid; place-items:center; padding:16px; }
.lz-tbl [data-t=overlay]>div {
  max-width:100%; width:312px; padding:20px; text-align:center; background:white;
  border:2px solid var(--fg); border-radius:16px; box-shadow:0 4px var(--fg);
}
.lz-tbl [data-t=overlay] b { font-size:20px; }
.lz-tbl [data-t=overlay] button { min-width:92px; margin:4px; }
@media(max-height:530px) and (orientation:landscape) {
  .lz-tbl { --edge:min(100dvh - 76px,100vw - 274px); grid-template-columns:var(--board) 208px; gap:13px; padding:6px 10px 11px; }
  .lz-tbl.dark { --board:min(200dvh - 152px,100vw - 274px); }
  .lz-tbl-h { padding-bottom:7px; gap:4px; }
  .lz-tbl-h b { font-size:14px; }
  .lz-tbl-h button { padding:4px 9px; min-height:30px; }
  .lz-tbl aside { gap:8px; }
  .lz-tbl-turn { font-size:18px; }
  .lz-tbl-detail { padding-top:6px; }
  .lz-tbl-info,.lz-tbl-detail { font-size:13px; }
}
@media(max-width:820px) and (orientation:portrait),(max-width:650px) and (min-height:531px) {
  .lz-tbl,.lz-tbl.dark {
    --edge:min(100vw - 40px,100dvh - 265px); --board:var(--edge);
    width:min(96vw,720px); grid-template-columns:minmax(0,1fr); gap:15px; padding:9px 11px 14px;
  }
  .lz-tbl.dark { --board:min(100vw - 40px,200dvh - 530px); }
  .lz-tbl-surface { width:clamp(260px,var(--board),100%); margin:auto; }
  .lz-tbl aside { gap:8px; }
  .lz-tbl-players>div { padding:6px; }
  .lz-tbl-turn { font-size:18px; }
  .lz-tbl-info { font-size:14px; }
  .lz-tbl-detail { padding-top:7px; }
  .lz-tbl-h { padding-bottom:9px; gap:6px; }
  .lz-tbl-h b { font-size:15px; }
}
`;

