/**
 * 网上柳州（LIUZHOU ONLINE）· 4 阶段持久化「柳州生活指南」卡片（Day1JournalCard）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css：
 * - 固定锚定于左上小地图正下方（left: 22px; top: 146px; width: 244px; z-index: var(--lz-z-topbar, 25)），绝不压盖小地图或顶栏
 * - 4 阶段渐进成长清单（阶段 1/4 初来乍到 → 阶段 2/4 钱滚钱起步 → 阶段 3/4 柳州主理人 → 阶段 4/4 龙城大亨自由目标循环）
 * - 动态渲染 `done/total` 进度（彻底修复旧版静态 `0/4` 错数问题），可折叠、可一键关闭 ×
 * - 点击任意未完成项即自动开启 3D 空间光环与路网指引；阶段 4 提供身价进度、梦想座驾与一键前往此刻全城热点
 * - 全文件 0 系统 Emoji，所有图标为显式宽高 20×20 线性 SVG，动态数字开启 tabular-nums
 */

const ICON = Object.freeze({
  compass: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><polygon points="12.9,7.1 11.1,11.1 7.1,12.9 8.9,8.9" fill="currentColor" stroke="none"/></svg>`,
  chevronUp: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.2L10 7.8l4.5 4.4"/></svg>`,
  chevronDown: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 7.8L10 12.2l4.5-4.4"/></svg>`,
  close: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  check: `<svg viewBox="0 0 20 20" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.4l3.8 3.8 7.8-8"/></svg>`,
  spark: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.6l1.7 4.7 4.7 1.7-4.7 1.7-1.7 4.7-1.7-4.7-4.7-1.7 4.7-1.7L10 2.6z"/></svg>`,
  nav: `<svg viewBox="0 0 20 20" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 9.4L16.4 3.6l-5.8 13.2-1.8-5.6-5.6-1.8z"/></svg>`,
  speaker: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 8.2h2.8l7.2-3.6v10.8l-7.2-3.6H3.4a1 1 0 0 1-1-1V9.2a1 1 0 0 1 1-1z"/><path d="M15.8 7.5a3.5 3.5 0 0 1 0 5"/></svg>`,
  crown: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14.5L4.5 6.8l3.7 3.2L10 5.5l1.8 4.5 3.7-3.2 1.5 7.7H3z"/></svg>`,
  car: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 11.4l1.4-4.2A1.6 1.6 0 0 1 6.1 6h7.8a1.6 1.6 0 0 1 1.5 1.2l1.4 4.2"/><rect x="2.4" y="11" width="15.2" height="4.2" rx="1.2"/><circle cx="5.8" cy="15.5" r="1.3"/><circle cx="14.2" cy="15.5" r="1.3"/></svg>`,
  flame: `<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.4 2.8c.4 2.7-1.7 3.9-2.2 5.7-.4 1.3.2 2.4 1.2 2.8-.2-1.1.5-2.1 1.6-2.6 1.9 1.2 3.2 3 3.2 5a4.5 4.5 0 1 1-9 0c0-2.8 2.1-5.6 5.2-10.9z"/></svg>`,
});

const STYLE_ID = 'lz-day1-journal-style';

const CSS = `
#lz-day1-card{
  position:fixed;
  left:22px;
  top:146px;
  width:246px;
  max-width:min(246px, calc(100vw - 44px));
  z-index:var(--lz-z-topbar, 25);
  font-family:var(--font-ui, "DM Sans", -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif);
  color:var(--lz-ink, #14181f);
  user-select:none;
  pointer-events:auto;
  transition:opacity .2s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1)), transform .2s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}
#lz-day1-card[hidden]{display:none!important}

.d1-panel{
  background:var(--lz-white, #ffffff);
  border:2px solid var(--lz-ink, #14181f);
  border-radius:var(--lz-r-md, 12px);
  box-shadow:4px 4px 0 rgba(20, 24, 31, 0.22);
  overflow:hidden;
}

.d1-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:4px;
  padding:6px 8px;
  background:var(--lz-surface-soft, #eef2f7);
  border-bottom:1.5px solid var(--lz-ink, #14181f);
}

.d1-head-left{
  display:flex;
  align-items:center;
  gap:5px;
  min-width:0;
}

.d1-step-badge{
  display:inline-flex;
  align-items:center;
  gap:3px;
  padding:2.5px 6px;
  border-radius:var(--lz-r-xs, 6px);
  background:var(--lz-lime, #ccf73a);
  color:var(--lz-ink, #14181f);
  border:1.5px solid var(--lz-ink, #14181f);
  font:900 10.5px/1.05 var(--font-ui);
  letter-spacing:.01em;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  max-width:152px;
}
.d1-step-badge svg{width:11px;height:11px;flex:none;display:block}
.d1-step-badge span{overflow:hidden;text-overflow:ellipsis}

.d1-count-pill{
  font:900 11px/1.1 var(--font-display, var(--font-ui));
  color:var(--lz-sub, #5b6675);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  flex:none;
}

.d1-head-actions{
  display:flex;
  align-items:center;
  gap:3px;
  flex:none;
}

.d1-icon-btn{
  all:unset;
  box-sizing:border-box;
  width:20px;
  height:20px;
  border-radius:5px;
  display:grid;
  place-items:center;
  cursor:pointer;
  background:var(--lz-white, #ffffff);
  color:var(--lz-ink, #14181f);
  border:1.5px solid var(--lz-ink, #14181f);
  transition:background .12s ease, transform .12s ease;
}
.d1-icon-btn:hover{
  background:var(--lz-lime, #ccf73a);
  transform:translateY(-1px);
}
.d1-icon-btn.d1-dismiss:hover{
  background:var(--lz-coral, #ff4d5a);
  color:var(--lz-white, #ffffff);
}
.d1-icon-btn svg{width:11px;height:11px;display:block}

.d1-subbar{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  padding:4px 8px 0;
  font:700 10.5px/1.2 var(--font-ui);
  color:var(--lz-sub, #5b6675);
}
.d1-subbar[hidden],.d1-income[hidden]{display:none!important}
.d1-income{
  appearance:none;
  background:var(--lz-ink, #14181f);
  color:var(--lz-lime, #ccf73a);
  font:800 11px/1.15 var(--font-ui);
  padding:6px 8px;
  border:0;
  border-radius:6px;
  flex:none;
  cursor:pointer;
}
.d1-income:hover{background:#28504b}
.d1-subbar:has(.d1-income:not([hidden])) .d1-subbar-goal{
  font-size:11.5px;
  color:var(--lz-ink, #14181f);
}
.d1-subbar-goal{
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.d1-subbar-kicker{
  font:800 10px/1 var(--font-ui);
  color:var(--lz-muted, #677384);
  flex:none;
}

.d1-list{
  display:flex;
  flex-direction:column;
  gap:4px;
  padding:6px 7px 7px;
}
.d1-list[hidden]{display:none!important}

.d1-item{
  all:unset;
  box-sizing:border-box;
  width:100%;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  padding:5px 6px;
  border-radius:8px;
  border:1.5px solid transparent;
  background:var(--lz-bg, #f4f6f9);
  color:var(--lz-ink, #14181f);
  cursor:pointer;
  transition:background .12s ease, border-color .12s ease, transform .12s ease;
}
.d1-item:hover:not(.done){
  background:var(--lz-lime-soft, #f7fee0);
  border-color:var(--lz-ink, #14181f);
  transform:translateX(1px);
}
.d1-item.guiding:not(.done){
  background:var(--lz-lime-soft, #f7fee0);
  border-color:var(--lz-ink, #14181f);
  box-shadow:2px 2px 0 var(--lz-ink, #14181f);
}
.d1-item.done{
  background:var(--lz-jade-bg, #e6faf4);
  border-color:rgba(0, 184, 148, 0.35);
  cursor:default;
}

.d1-item-left{
  display:flex;
  align-items:center;
  gap:6px;
  min-width:0;
}

.d1-box{
  width:15px;
  height:15px;
  border-radius:4px;
  border:1.5px solid var(--lz-ink, #14181f);
  background:var(--lz-white, #ffffff);
  display:grid;
  place-items:center;
  flex:none;
}
.d1-item.done .d1-box{
  background:var(--lz-jade, #00b894);
  border-color:var(--lz-jade, #00b894);
  color:var(--lz-white, #ffffff);
}
.d1-box svg{width:10px;height:10px;display:block}

.d1-item-label{
  font:800 11.5px/1.2 var(--font-ui);
  color:var(--lz-ink, #14181f);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.d1-item.done .d1-item-label{
  color:var(--lz-jade-ink, #0c6b58);
  text-decoration:line-through;
  opacity:.88;
}

.d1-item-right{
  display:inline-flex;
  align-items:center;
  gap:3px;
  flex:none;
}

.d1-reward{
  display:inline-flex;
  align-items:center;
  gap:2px;
  padding:1.5px 5px;
  border-radius:5px;
  background:var(--lz-gold-bg, #fff8e6);
  border:1px solid var(--lz-gold, #f59e0b);
  color:var(--lz-ink, #14181f);
  font:800 10px/1.15 var(--font-ui);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
}
.d1-item.guiding .d1-reward{
  background:var(--lz-lime, #ccf73a);
  border-color:var(--lz-ink, #14181f);
  color:var(--lz-ink, #14181f);
}
.d1-item.done .d1-reward{
  background:var(--lz-white, #ffffff);
  border-color:var(--lz-jade, #00b894);
  color:var(--lz-jade-ink, #0c6b58);
}

/* 阶段 4 · 龙城大亨自由目标循环面板 */
.d1-tycoon{
  display:flex;
  flex-direction:column;
  gap:6px;
  padding:6px 7px 7px;
}
.d1-tycoon[hidden]{display:none!important}

.d1-ty-box{
  padding:6px 8px;
  border-radius:8px;
  background:var(--lz-bg, #f4f6f9);
  border:1.5px solid var(--lz-border-soft, #cbd5e1);
  display:flex;
  flex-direction:column;
  gap:4px;
}
.d1-ty-box.is-clickable{
  cursor:pointer;
  transition:border-color .12s ease, background .12s ease;
}
.d1-ty-box.is-clickable:hover{
  border-color:var(--lz-ink, #14181f);
  background:var(--lz-lime-soft, #f7fee0);
}
.d1-ty-row{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
}
.d1-ty-label{
  display:inline-flex;
  align-items:center;
  gap:4px;
  font:800 11px/1.15 var(--font-ui);
  color:var(--lz-ink, #14181f);
  min-width:0;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.d1-ty-label svg{flex:none}
.d1-ty-val{
  font:900 11.5px/1.1 var(--font-display, var(--font-ui));
  color:var(--lz-ink, #14181f);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  flex:none;
}
.d1-ty-sub{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  font:700 10px/1.15 var(--font-ui);
  color:var(--lz-sub, #5b6675);
  font-variant-numeric:tabular-nums;
}
.d1-ty-bar{
  height:5px;
  border-radius:999px;
  background:var(--lz-white, #ffffff);
  border:1px solid var(--lz-ink, #14181f);
  overflow:hidden;
}
.d1-ty-fill{
  height:100%;
  background:var(--lz-lime, #ccf73a);
  transition:width .25s ease;
}
.d1-ty-fill.is-jade{
  background:var(--lz-jade, #00b894);
}
.d1-hotspot-btn{
  all:unset;
  box-sizing:border-box;
  width:100%;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  padding:6px 8px;
  border-radius:8px;
  border:1.5px solid var(--lz-ink, #14181f);
  background:var(--lz-lime, #ccf73a);
  color:var(--lz-ink, #14181f);
  box-shadow:2px 2px 0 var(--lz-ink, #14181f);
  cursor:pointer;
  transition:transform .12s ease, background .12s ease;
}
.d1-hotspot-btn:hover{
  background:var(--lz-lime-hi, #dbff5c);
  transform:translateY(-1px);
}
.d1-hotspot-btn.guiding{
  background:var(--lz-ink, #14181f);
  color:var(--lz-lime, #ccf73a);
}
.d1-hotspot-main{
  display:flex;
  flex-direction:column;
  gap:1px;
  min-width:0;
}
.d1-hotspot-top{
  display:inline-flex;
  align-items:center;
  gap:4px;
  font:900 11px/1.15 var(--font-ui);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.d1-hotspot-top svg{flex:none}
.d1-hotspot-meta{
  font:700 10px/1.15 var(--font-ui);
  opacity:.86;
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.d1-hotspot-go{
  display:inline-flex;
  align-items:center;
  gap:2px;
  padding:2.5px 6px;
  border-radius:5px;
  background:var(--lz-ink, #14181f);
  color:var(--lz-lime, #ccf73a);
  font:900 10px/1 var(--font-ui);
  white-space:nowrap;
  flex:none;
}
.d1-hotspot-btn.guiding .d1-hotspot-go{
  background:var(--lz-lime, #ccf73a);
  color:var(--lz-ink, #14181f);
}

.d1-ty-bounties{
  display:flex;
  flex-direction:column;
  gap:3px;
  padding:5px 6px 6px;
  border-radius:8px;
  background:var(--lz-bg, #f4f6f9);
  border:1.5px solid var(--lz-border-soft, #cbd5e1);
}
.d1-ty-bhead{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  padding:0 2px 2px;
  font:800 10.5px/1.15 var(--font-ui);
  color:var(--lz-sub, #5b6675);
}
.d1-ty-bhead-l{
  display:inline-flex;
  align-items:center;
  gap:4px;
  color:var(--lz-ink, #14181f);
  font-weight:900;
}
.d1-ty-bhead-l svg{width:11px;height:11px;flex:none}
.d1-ty-bcount{
  font:900 10px/1 var(--font-display, var(--font-ui));
  color:var(--lz-sub, #5b6675);
  font-variant-numeric:tabular-nums;
}
.d1-bounty-btn{
  all:unset;
  box-sizing:border-box;
  width:100%;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:5px;
  padding:4px 5px;
  border-radius:6px;
  border:1.5px solid transparent;
  background:var(--lz-white, #ffffff);
  color:var(--lz-ink, #14181f);
  cursor:pointer;
  transition:background .12s ease, border-color .12s ease, transform .12s ease;
}
.d1-bounty-btn:hover:not(.done){
  background:var(--lz-lime-soft, #f7fee0);
  border-color:var(--lz-ink, #14181f);
  transform:translateX(1px);
}
.d1-bounty-btn.guiding:not(.done){
  background:var(--lz-lime-soft, #f7fee0);
  border-color:var(--lz-ink, #14181f);
  box-shadow:1.5px 1.5px 0 var(--lz-ink, #14181f);
}
.d1-bounty-btn.done{
  background:var(--lz-jade-bg, #e6faf4);
  border-color:rgba(0, 184, 148, 0.35);
  cursor:default;
}
.d1-bounty-btn .d1-item-label{
  font:800 10.5px/1.2 var(--font-ui);
}
.d1-bounty-btn.done .d1-box{
  background:var(--lz-jade, #00b894);
  border-color:var(--lz-jade, #00b894);
  color:var(--lz-white, #ffffff);
}
.d1-bounty-btn.done .d1-item-label{
  color:var(--lz-jade-ink, #0c6b58);
  text-decoration:line-through;
  opacity:.88;
}
.d1-bounty-btn.guiding .d1-reward{
  background:var(--lz-lime, #ccf73a);
  border-color:var(--lz-ink, #14181f);
}
.d1-bounty-btn.done .d1-reward{
  background:var(--lz-white, #ffffff);
  border-color:var(--lz-jade, #00b894);
  color:var(--lz-jade-ink, #0c6b58);
}

.d1-prog-bar{
  height:3.5px;
  background:var(--lz-surface-soft, #eef2f7);
  border-top:1.5px solid var(--lz-ink, #14181f);
  overflow:hidden;
}
.d1-prog-fill{
  height:100%;
  background:var(--lz-lime, #ccf73a);
  border-right:1.5px solid var(--lz-ink, #14181f);
  transition:width .28s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}

/* 折叠迷你胶囊态 */
.d1-mini{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  padding:5px 8px;
  background:var(--lz-white, #ffffff);
  border:2px solid var(--lz-ink, #14181f);
  border-radius:10px;
  box-shadow:4px 4px 0 rgba(20, 24, 31, 0.22);
  cursor:pointer;
}
.d1-mini[hidden]{display:none!important}
.d1-mini-left{
  display:flex;
  align-items:center;
  gap:5px;
  min-width:0;
}
.d1-mini-title{
  font:800 11.5px/1.15 var(--font-ui);
  color:var(--lz-ink, #14181f);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
}

/* 顶部打卡庆祝飘带（Neo-Pop） */
#lz-day1-ribbon{
  position:fixed;
  left:50%;
  top:66px;
  transform:translateX(-50%) translateY(-8px) scale(0.96);
  opacity:0;
  pointer-events:none;
  z-index:var(--lz-z-toast, 34);
  display:flex;
  align-items:center;
  gap:9px;
  max-width:min(480px, calc(100vw - 44px));
  padding:8px 14px;
  border-radius:var(--lz-r-md, 12px);
  background:var(--lz-lime, #ccf73a);
  color:var(--lz-ink, #14181f);
  border:2.5px solid var(--lz-ink, #14181f);
  box-shadow:5px 5px 0 var(--lz-ink, #14181f);
  font-family:var(--font-ui, -apple-system, "PingFang SC", sans-serif);
  transition:opacity .22s var(--lz-ease, ease), transform .24s var(--lz-ease, ease);
}
#lz-day1-ribbon[hidden],body.lz-game-focus #lz-day1-ribbon{display:none!important}
#lz-day1-ribbon.show{
  opacity:1;
  transform:translateX(-50%) translateY(0) scale(1);
}
.d1-rib-ico{
  width:26px;
  height:26px;
  border-radius:7px;
  display:grid;
  place-items:center;
  background:var(--lz-ink, #14181f);
  color:var(--lz-lime, #ccf73a);
  flex:none;
}
.d1-rib-ico svg{width:15px;height:15px;display:block}
.d1-rib-text{
  display:flex;
  flex-direction:column;
  gap:1px;
  min-width:0;
}
.d1-rib-kicker{
  font:900 10px/1.1 var(--font-display, var(--font-ui));
  letter-spacing:.07em;
  color:var(--lz-ink, #14181f);
  opacity:.82;
}
.d1-rib-title{
  font:900 13.5px/1.2 var(--font-ui);
  color:var(--lz-ink, #14181f);
}
.d1-rib-extra{
  font:700 11px/1.25 var(--font-ui);
  color:var(--lz-ink, #14181f);
  opacity:.88;
}
.d1-rib-reward{
  margin-left:auto;
  padding:4px 9px;
  border-radius:7px;
  background:var(--lz-ink, #14181f);
  color:var(--lz-lime, #ccf73a);
  font:900 13.5px/1 var(--font-display, var(--font-ui));
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  flex:none;
}

/* 底部轻字幕条（交付小哥阿龙 / 窗景 / 游玩提示） */
#lz-day1-subtitle{
  position:fixed;
  left:50%;
  bottom:124px;
  transform:translateX(-50%) translateY(8px);
  opacity:0;
  pointer-events:none;
  z-index:var(--lz-z-commentary, 35);
  box-sizing:border-box;
  display:inline-flex;
  align-items:center;
  flex-wrap:wrap;
  gap:6px 8px;
  width:max-content;
  max-width:min(560px, calc(100vw - 24px));
  padding:8px 14px;
  border-radius:16px;
  background:var(--lz-white, #ffffff);
  color:var(--lz-ink, #14181f);
  border:2px solid var(--lz-ink, #14181f);
  box-shadow:4px 4px 0 var(--lz-ink, #14181f);
  font:800 12.5px/1.4 var(--font-ui, -apple-system, "PingFang SC", sans-serif);
  transition:opacity .24s ease, transform .24s ease;
}
#lz-day1-subtitle[hidden]{display:none!important}
#lz-day1-subtitle.show{
  opacity:1;
  transform:translateX(-50%) translateY(0);
}
.d1-sub-tag{
  display:inline-flex;
  align-items:center;
  gap:4px;
  padding:3px 8px;
  border-radius:999px;
  background:var(--lz-lime, #ccf73a);
  color:var(--lz-ink, #14181f);
  border:1.5px solid var(--lz-ink, #14181f);
  font:900 11px/1 var(--font-ui);
  white-space:nowrap;
  flex:none;
}
.d1-sub-tag svg{width:11px;height:11px;flex:none;display:block}
.d1-sub-text{
  display:block;
  flex:1 1 160px;
  min-width:0;
  word-break:break-word;
  line-height:1.45;
}
.d1-kbd{
  display:inline-grid;
  place-items:center;
  min-width:17px;
  height:16px;
  padding:0 4px;
  border-radius:4px;
  background:var(--lz-ink, #14181f);
  color:var(--lz-lime, #ccf73a);
  font:900 10px/1 var(--font-ui);
  letter-spacing:.02em;
  vertical-align:middle;
}
body.lz-touch-active #lz-day1-subtitle{
  bottom:max(128px, calc(120px + env(safe-area-inset-bottom, 0px)));
  max-width:min(420px, calc(100vw - 24px));
  padding:7px 12px;
  font-size:12px;
}
@media (orientation:landscape) and (min-width:561px) and (max-height:520px) {
  body.lz-touch-active #lz-day1-subtitle{
    bottom:max(14px, calc(8px + env(safe-area-inset-bottom, 0px)));
    max-width:min(400px, calc(100vw - 444px));
    padding:6px 10px;
    border-radius:12px;
  }
  body.lz-touch-active.lz-touch-in-vehicle #lz-day1-subtitle{
    bottom:calc(132px + env(safe-area-inset-bottom, 0px));
  }
}
@media (max-width:560px){
  #lz-day1-subtitle{
    width:calc(100vw - 24px);
    max-width:360px;
    flex-direction:column;
    align-items:flex-start;
    gap:5px;
    padding:9px 12px;
    border-radius:14px;
  }
  .d1-sub-text{
    flex:0 0 auto;
    width:100%;
    font-size:12px;
  }
  body.lz-touch-active #lz-day1-subtitle{
    bottom:max(254px, calc(246px + env(safe-area-inset-bottom, 0px)));
  }
}
`;

function ensureStyles() {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(STYLE_ID);
  if (existing) {
    existing.textContent = CSS;
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isTouchDay1Client() {
  if (typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active')) {
    return true;
  }
  if (typeof window !== 'undefined') {
    try {
      if (/[?&]touch=1\b/.test(window.location?.search || '')) return true;
      if (window.matchMedia?.('(pointer: coarse)')?.matches && (navigator?.maxTouchPoints || 0) > 0) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

function formatCueHtml(raw) {
  let safe = escapeHtml(raw);
  if (isTouchDay1Client()) {
    safe = safe
      .replace(/按下?\s*\[[A-Za-z0-9]+\]\s*/g, '点击')
      .replace(/\[[A-Za-z0-9]+\]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return safe;
  }
  return safe.replace(/\[([A-Za-z0-9]+)\]/g, '<kbd class="d1-kbd">$1</kbd>');
}

function formatCurrency(val) {
  const n = Math.max(0, Math.round(Number(val) || 0));
  return `¥${n.toLocaleString('en-US')}`;
}

export function createDay1JournalCard({
  onSelectItem = null,
  onSelectIncomeRoute = null,
  onNavigate = null,
  onSelectHotspot = null,
  onSelectDreamCar = null,
  onSelectBounty = null,
  onDismiss = null,
  onToggleCollapse = null,
  defaultVisible = true,
} = {}) {
  const hasDom = typeof document !== 'undefined' && Boolean(document.body);
  if (hasDom) ensureStyles();

  let visible = Boolean(defaultVisible);
  let autoHidden = false;
  const shortWindow = hasDom ? window.matchMedia?.('(max-height: 472px)') : null;
  const startsSmall = () => shortWindow?.matches || isTouchDay1Client();
  let collapsed = startsSmall();
  let explicitCollapseSet = false;
  let disposed = false;
  let ribbonTimer = null;
  const pendingRibbons = [];
  let subtitleTimer = null;
  let lastRenderSig = '';
  let currentItems = [];
  let currentDreamCar = null;

  let rootEl = null;
  let panelEl = null;
  let miniEl = null;
  let badgeTextEl = null;
  let miniBadgeTextEl = null;
  let countEl = null;
  let subbarEl = null;
  let subbarGoalEl = null;
  let incomeBtn = null;
  let kickerEl = null;
  let listEl = null;
  let tycoonEl = null;
  let progFillEl = null;
  let miniCountEl = null;

  let ribbonEl = null;
  let ribKickerEl = null;
  let ribTitleEl = null;
  let ribExtraEl = null;
  let ribRewardEl = null;

  let subtitleEl = null;
  let subtitleTagTextEl = null;
  let subtitleTextEl = null;

  function syncRootVisibility() {
    if (!rootEl) return;
    if (!explicitCollapseSet && !collapsed && startsSmall()) {
      collapsed = true;
      syncCollapsedUI();
    }
    rootEl.hidden = !visible || autoHidden;
  }

  function resizeGuide() {
    if (explicitCollapseSet) return;
    collapsed = startsSmall();
    syncCollapsedUI();
  }

  function syncCollapsedUI() {
    if (!panelEl || !miniEl) return;
    panelEl.hidden = collapsed;
    miniEl.hidden = !collapsed;
  }

  if (hasDom) {
    rootEl = document.createElement('aside');
    rootEl.id = 'lz-day1-card';
    shortWindow?.addEventListener?.('change', resizeGuide);
    rootEl.setAttribute('aria-label', '柳州生活指南');
    rootEl.innerHTML = `
      <div class="d1-panel">
        <div class="d1-head">
          <div class="d1-head-left">
            <span class="d1-step-badge">${ICON.compass}<span class="d1-badge-text">阶段 1/4 · 初来乍到</span></span>
            <span class="d1-count-pill"></span>
          </div>
          <div class="d1-head-actions">
            <button type="button" class="d1-icon-btn d1-collapse" title="收起">${ICON.chevronUp}</button>
            <button type="button" class="d1-icon-btn d1-dismiss" title="暂时收起（可在 Esc 菜单重新打开）">${ICON.close}</button>
          </div>
        </div>
        <div class="d1-subbar" hidden>
          <span class="d1-subbar-goal"></span>
          <span class="d1-subbar-kicker">柳州生活指南</span>
          <button type="button" class="d1-income" data-income-route hidden></button>
        </div>
        <div class="d1-list"></div>
        <div class="d1-tycoon" hidden></div>
        <div class="d1-prog-bar"><div class="d1-prog-fill" style="width:0%"></div></div>
      </div>
      <div class="d1-mini" hidden title="展开柳州生活指南">
        <div class="d1-mini-left">
          <span class="d1-step-badge">${ICON.compass}<span class="d1-mini-badge-text">阶段 1/4 · 初来乍到</span></span>
          <span class="d1-mini-title"></span>
        </div>
        <button type="button" class="d1-icon-btn d1-expand" title="展开">${ICON.chevronDown}</button>
      </div>
    `;
    document.body.appendChild(rootEl);

    panelEl = rootEl.querySelector('.d1-panel');
    miniEl = rootEl.querySelector('.d1-mini');
    badgeTextEl = rootEl.querySelector('.d1-badge-text');
    miniBadgeTextEl = rootEl.querySelector('.d1-mini-badge-text');
    countEl = rootEl.querySelector('.d1-count-pill');
    subbarEl = rootEl.querySelector('.d1-subbar');
    subbarGoalEl = rootEl.querySelector('.d1-subbar-goal');
    kickerEl = rootEl.querySelector('.d1-subbar-kicker');
    incomeBtn = rootEl.querySelector('[data-income-route]');
    incomeBtn.addEventListener('click', () => onSelectIncomeRoute?.());
    listEl = rootEl.querySelector('.d1-list');
    tycoonEl = rootEl.querySelector('.d1-tycoon');
    progFillEl = rootEl.querySelector('.d1-prog-fill');
    miniCountEl = rootEl.querySelector('.d1-mini-title');

    rootEl.querySelector('.d1-collapse')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setCollapsed(true);
      onToggleCollapse?.(true);
    });
    rootEl.querySelector('.d1-expand')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setCollapsed(false);
      onToggleCollapse?.(false);
    });
    miniEl?.addEventListener('click', () => {
      setCollapsed(false);
      onToggleCollapse?.(false);
    });
    rootEl.querySelector('.d1-dismiss')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.();
    });
    listEl?.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('.d1-item');
      if (!btn) return;
      const key = btn.getAttribute('data-key');
      const item = currentItems.find((it) => it && it.key === key);
      if (!item || item.done) return;
      if (typeof onSelectItem === 'function') {
        onSelectItem(item);
      } else {
        onNavigate?.(item);
      }
    });
    tycoonEl?.addEventListener('click', (e) => {
      const bountyBtn = e.target?.closest?.('[data-ty-bounty]');
      if (bountyBtn && !bountyBtn.classList.contains('done')) {
        const bid = bountyBtn.getAttribute('data-ty-bounty');
        if (bid) onSelectBounty?.(bid);
        return;
      }
      if (e.target?.closest?.('[data-ty-hotspot]')) {
        onSelectHotspot?.();
        return;
      }
      if (e.target?.closest?.('[data-ty-dreamcar]')) {
        onSelectDreamCar?.(currentDreamCar);
      }
    });

    ribbonEl = document.createElement('div');
    ribbonEl.id = 'lz-day1-ribbon';
    ribbonEl.hidden = true;
    ribbonEl.innerHTML = `
      <div class="d1-rib-ico">${ICON.spark}</div>
      <div class="d1-rib-text">
        <div class="d1-rib-kicker">柳州生活指南</div>
        <div class="d1-rib-title"></div>
        <div class="d1-rib-extra" hidden></div>
      </div>
      <div class="d1-rib-reward">+¥150</div>
    `;
    document.body.appendChild(ribbonEl);
    ribKickerEl = ribbonEl.querySelector('.d1-rib-kicker');
    ribTitleEl = ribbonEl.querySelector('.d1-rib-title');
    ribExtraEl = ribbonEl.querySelector('.d1-rib-extra');
    ribRewardEl = ribbonEl.querySelector('.d1-rib-reward');

    subtitleEl = document.createElement('div');
    subtitleEl.id = 'lz-day1-subtitle';
    subtitleEl.hidden = true;
    subtitleEl.innerHTML = `
      <span class="d1-sub-tag">${ICON.speaker}<span class="d1-sub-tag-text">柳州提示</span></span>
      <span class="d1-sub-text"></span>
    `;
    document.body.appendChild(subtitleEl);
    subtitleTagTextEl = subtitleEl.querySelector('.d1-sub-tag-text');
    subtitleTextEl = subtitleEl.querySelector('.d1-sub-text');

    syncRootVisibility();
    syncCollapsedUI();
  }

  function render(vm) {
    if (disposed || !hasDom || !rootEl || !vm) return;

    const stageIndex = Math.max(1, Math.min(4, Math.floor(Number(vm.stageIndex) || 1)));
    const totalStages = Math.max(1, Math.floor(Number(vm.totalStages) || 4));
    const stageTitle = String(vm.stageTitle || '初来乍到');
    const stageSub = String(vm.stageSubtitle || '');
    const badgeLabel = `阶段 ${stageIndex}/${totalStages} · ${stageTitle}`;
    const isTycoon = vm.mode === 'tycoon' || stageIndex >= 4;
    const activeGuideKey = String(vm.activeGuideKey || '');

    if (isTycoon) {
      const nw = vm.netWorth || {};
      const dc = vm.dreamCar || null;
      const hs = vm.hotspot || null;
      const totalVehicles = Math.max(1, Math.round(Number(vm.totalVehicles) || 19));
      const dailyBounties = vm.dailyBounties || null;
      const bountyList = Array.isArray(dailyBounties?.items) ? dailyBounties.items : [];
      const bountyDoneCount = bountyList.filter((b) => b && (b.completed || b.done)).length;
      const isGuidingHotspot = activeGuideKey === 'tycoon_hotspot';
      const bountySig = bountyList
        .map((b) => `${b.id}:${b.progress || 0}/${b.target || 1}:${b.completed ? 1 : 0}:${activeGuideKey === b.id ? 1 : 0}`)
        .join(',');
      const sig = [
        'tycoon',
        badgeLabel,
        nw.tierTitle || '',
        Math.round(Number(nw.totalNetWorth) || 0),
        Math.round(Number(nw.nextTierPct) || 0),
        Number(nw.level) || 1,
        dc ? `${dc.id}:${Math.round(Number(dc.coins) || 0)}/${dc.price}` : `all:${totalVehicles}`,
        hs ? `${hs.id}:${hs.countdownText}:${isGuidingHotspot ? 1 : 0}` : 'nohs',
        bountySig,
      ].join('|');
      if (sig === lastRenderSig) return;
      lastRenderSig = sig;
      currentItems = [];
      currentDreamCar = dc;

      if (badgeTextEl) badgeTextEl.textContent = badgeLabel;
      if (miniBadgeTextEl) miniBadgeTextEl.textContent = badgeLabel;
      const lvLabel = `Lv.${Math.max(1, Math.floor(Number(nw.level) || 1))}`;
      if (countEl) countEl.textContent = bountyList.length > 0 ? `悬赏 ${bountyDoneCount}/${bountyList.length}` : lvLabel;
      if (miniCountEl) miniCountEl.textContent = bountyList.length > 0 ? `悬赏 ${bountyDoneCount}/${bountyList.length}` : (nw.tierTitle || lvLabel);
      if (subbarEl) subbarEl.hidden = !stageSub;
      if (incomeBtn) incomeBtn.hidden = true;
      if (kickerEl) kickerEl.hidden = false;
      if (subbarGoalEl) subbarGoalEl.textContent = stageSub;
      if (listEl) listEl.hidden = true;
      if (tycoonEl) {
        tycoonEl.hidden = false;
        const pct = Math.max(0, Math.min(100, Math.round(Number(nw.nextTierPct) || 0)));
        const bonusPct = Math.max(0, Math.round(((Number(nw.earningsMult) || 1) - 1) * 100));
        const nextTierLine = nw.nextTierName
          ? `距「${nw.nextTierName}」目标 ${formatCurrency(nw.nextTierTarget)}`
          : '已达龙城巅峰身价阶层';
        const bountiesHtml =
          bountyList.length > 0
            ? `
              <div class="d1-ty-bounties" data-ty-bounties>
                <div class="d1-ty-bhead">
                  <span class="d1-ty-bhead-l">${ICON.spark}<span>今日龙城悬赏</span></span>
                  <span class="d1-ty-bcount">${bountyDoneCount}/${bountyList.length}</span>
                </div>
                ${bountyList
                  .map((b) => {
                    const isDone = Boolean(b.completed || b.done);
                    const isGuiding = !isDone && activeGuideKey === b.id;
                    const prog = Math.max(0, Math.min(Number(b.target) || 1, Number(b.progress) || 0));
                    const tgt = Math.max(1, Number(b.target) || 1);
                    const rightTxt = isDone
                      ? '已完成'
                      : isGuiding
                        ? `${ICON.nav}指引中`
                        : `+¥${Math.max(0, Math.round(Number(b.rewardCoins) || 0))}`;
                    const tip = isDone
                      ? `${b.title} · 已领奖`
                      : `${b.desc || b.title}（点击一键导航）`;
                    return `
                      <button type="button" class="d1-bounty-btn${isDone ? ' done' : ''}${isGuiding ? ' guiding' : ''}" data-ty-bounty="${escapeHtml(b.id)}" title="${escapeHtml(tip)}">
                        <span class="d1-item-left">
                          <span class="d1-box">${isDone ? ICON.check : ''}</span>
                          <span class="d1-item-label">${escapeHtml(b.title)} (${prog}/${tgt})</span>
                        </span>
                        <span class="d1-item-right">
                          <span class="d1-reward">${rightTxt}</span>
                        </span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            `
            : '';
        const dreamHtml = dc
          ? `
            <div class="d1-ty-box is-clickable" data-ty-dreamcar="1" title="点击直接打开车库查看">
              <div class="d1-ty-row">
                <span class="d1-ty-label">${ICON.car}<span>下台座驾 · ${escapeHtml(dc.shortName || dc.name)}</span></span>
                <span class="d1-ty-val">${formatCurrency(dc.price)}</span>
              </div>
              <div class="d1-ty-bar"><div class="d1-ty-fill is-jade" style="width:${Math.max(0, Math.min(100, Math.round(dc.pct || 0)))}%"></div></div>
              <div class="d1-ty-sub">
                <span>现金 ${formatCurrency(dc.coins)}</span>
                <span>${dc.canAfford ? '点击立即提车' : `还差 ${formatCurrency(Math.max(0, dc.price - dc.coins))}`}</span>
              </div>
            </div>
          `
          : `
            <div class="d1-ty-box">
              <div class="d1-ty-row">
                <span class="d1-ty-label">${ICON.car}<span>柳州车库全收集</span></span>
                <span class="d1-ty-val">${totalVehicles}/${totalVehicles}</span>
              </div>
            </div>
          `;
        const hotspotHtml = hs
          ? `
            <button type="button" class="d1-hotspot-btn${isGuidingHotspot ? ' guiding' : ''}" data-ty-hotspot="1" title="点击开启此刻全城热点导航">
              <span class="d1-hotspot-main">
                <span class="d1-hotspot-top">${ICON.flame}<span>此刻热点 · ${escapeHtml(hs.area)}</span></span>
                <span class="d1-hotspot-meta">${escapeHtml(hs.bonusLabel || hs.badge || '')} · ${escapeHtml(hs.countdownText || '')}</span>
              </span>
              <span class="d1-hotspot-go">${ICON.nav}<span>${isGuidingHotspot ? '指引中' : '去现场'}</span></span>
            </button>
          `
          : '';

        tycoonEl.innerHTML = `
          <div class="d1-ty-box">
            <div class="d1-ty-row">
              <span class="d1-ty-label">${ICON.crown}<span>${escapeHtml(nw.tierTitle || '柳州新市民')}</span></span>
              <span class="d1-ty-val">${formatCurrency(nw.totalNetWorth)}</span>
            </div>
            <div class="d1-ty-bar"><div class="d1-ty-fill" style="width:${pct}%"></div></div>
            <div class="d1-ty-sub">
              <span>${escapeHtml(nextTierLine)}</span>
              <span>收益 +${bonusPct}%</span>
            </div>
          </div>
          ${bountiesHtml}
          ${dreamHtml}
          ${hotspotHtml}
        `;
      }
      if (progFillEl) {
        const pct = Math.max(0, Math.min(100, Math.round(Number(nw.nextTierPct) || 100)));
        progFillEl.style.width = `${pct}%`;
      }
      return;
    }

    const items = Array.isArray(vm.items) ? vm.items : [];
    const total = items.length;
    const doneCount = items.filter((it) => it && it.done).length;
    const goal = vm.incomeGoal;
    const gap = goal ? Math.max(0, goal.price - goal.coins) : null;
    const sig = `${badgeLabel}|${stageSub}|${gap}|${doneCount}/${total}|${activeGuideKey}|${items
      .map((it) => `${it.key}:${it.done ? 1 : 0}:${it.title}:${it.rewardCoins}`)
      .join(',')}`;

    if (sig === lastRenderSig) return;
    lastRenderSig = sig;
    currentItems = items;
    currentDreamCar = null;

    if (badgeTextEl) badgeTextEl.textContent = badgeLabel;
    if (miniBadgeTextEl) miniBadgeTextEl.textContent = badgeLabel;
    const countText = total > 0 ? `${doneCount}/${total}` : '';
    if (countEl) countEl.textContent = countText;
    if (miniCountEl) miniCountEl.textContent = stageIndex === 1 && !items[0]?.done
      ? `首骑 +¥${items[0]?.rewardCoins || 0}`
      : gap === null ? countText : gap ? `差 ¥${gap}` : '可购车';
    if (subbarEl) subbarEl.hidden = !stageSub && !goal;
    if (kickerEl) kickerEl.hidden = Boolean(goal);
    if (subbarGoalEl) subbarGoalEl.textContent = !goal ? stageSub
      : gap ? `夜宵车还差 ${formatCurrency(gap)}` : '已攒够夜宵车款';
    if (incomeBtn) {
      incomeBtn.hidden = !goal;
      incomeBtn.textContent = gap === 0 ? '去车库看车' : activeGuideKey === 'earnAtPier' ? '取消导航' : '去钓场挑战';
      incomeBtn.title = !goal ? '' : `夜宵车 ${formatCurrency(goal.price)} · 余额 ${formatCurrency(goal.coins)}`;
    }
    if (tycoonEl) tycoonEl.hidden = true;
    if (listEl) listEl.hidden = false;

    if (progFillEl) {
      const pct = total > 0 ? Math.max(0, Math.min(100, (doneCount / total) * 100)) : 0;
      progFillEl.style.width = `${pct.toFixed(1)}%`;
    }
    if (listEl) {
      listEl.innerHTML = items
        .map((it) => {
          const isDone = Boolean(it.done);
          const isGuiding = !isDone && activeGuideKey === it.key;
          const rightBadge = isDone
            ? '已完成'
            : isGuiding
              ? `${ICON.nav}指引中`
              : `+¥${Math.max(0, Math.round(Number(it.rewardCoins) || 0))}`;
          return `
            <button type="button" class="d1-item${isDone ? ' done' : ''}${isGuiding ? ' guiding' : ''}" data-key="${escapeHtml(it.key)}" title="${escapeHtml(isDone ? '已完成' : it.hint || '点击指引前往')}">
              <span class="d1-item-left">
                <span class="d1-box">${isDone ? ICON.check : ''}</span>
                <span class="d1-item-label">${escapeHtml(it.title)}</span>
              </span>
              <span class="d1-item-right">
                <span class="d1-reward">${rightBadge}</span>
              </span>
            </button>
          `;
        })
        .join('');
    }
  }

  function showStepComplete({
    kicker = '柳州生活指南 · 目标达成',
    title = '',
    rewardCoins = 0,
    extraNote = '',
    isGraduation = false,
  } = {}) {
    if (disposed || !hasDom || !ribbonEl) return;
    // 不覆盖瞄准、举鱼和结算特写。奖励照常入账，只将界面通知延至退场。
    if (document.body.classList.contains('lz-game-focus')) {
      pendingRibbons.push({ kicker, title, rewardCoins, extraNote, isGraduation });
      return;
    }
    if (ribbonTimer) {
      clearTimeout(ribbonTimer);
      ribbonTimer = null;
    }
    if (ribKickerEl) {
      ribKickerEl.textContent = isGraduation ? '柳州生活指南 · 阶段晋升' : kicker;
    }
    if (ribTitleEl) ribTitleEl.textContent = title || '阶段目标达成';
    if (ribExtraEl) {
      if (extraNote) {
        ribExtraEl.hidden = false;
        ribExtraEl.textContent = extraNote;
      } else {
        ribExtraEl.hidden = true;
        ribExtraEl.textContent = '';
      }
    }
    if (ribRewardEl) {
      const amt = Math.max(0, Math.round(Number(rewardCoins) || 0));
      ribRewardEl.hidden = amt <= 0;
      ribRewardEl.textContent = `+¥${amt}`;
    }

    ribbonEl.hidden = false;
    ribbonEl.classList.remove('show');
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (!disposed && ribbonEl && !ribbonEl.hidden) ribbonEl.classList.add('show');
      });
    } else {
      ribbonEl.classList.add('show');
    }

    const duration = isGraduation ? 4600 : 3000;
    ribbonTimer = setTimeout(() => {
      ribbonTimer = null;
      if (!ribbonEl) return;
      ribbonEl.classList.remove('show');
      setTimeout(() => {
        if (!ribbonTimer && ribbonEl) ribbonEl.hidden = true;
      }, 240);
    }, duration);
  }

  function hideSubtitle(tag) {
    if (!subtitleEl || (tag && subtitleTagTextEl?.textContent !== tag)) return;
    if (subtitleTimer) clearTimeout(subtitleTimer);
    subtitleTimer = null;
    subtitleEl.hidden = true;
    subtitleEl.classList.remove('show');
  }

  function showSubtitle(text, ms = 4800, tag = '柳州提示') {
    if (disposed || !hasDom || !subtitleEl || !text) return;
    if (subtitleTimer) {
      clearTimeout(subtitleTimer);
      subtitleTimer = null;
    }
    if (subtitleTagTextEl) subtitleTagTextEl.textContent = String(tag || '柳州提示');
    if (subtitleTextEl) subtitleTextEl.innerHTML = formatCueHtml(String(text));
    subtitleEl.hidden = false;
    subtitleEl.classList.remove('show');
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (!disposed && subtitleEl && !subtitleEl.hidden) subtitleEl.classList.add('show');
      });
    } else {
      subtitleEl.classList.add('show');
    }

    subtitleTimer = setTimeout(() => {
      subtitleTimer = null;
      if (!subtitleEl) return;
      subtitleEl.classList.remove('show');
      setTimeout(() => {
        if (!subtitleTimer && subtitleEl) subtitleEl.hidden = true;
      }, 240);
    }, Math.max(1400, Number(ms) || 4800));
  }

  function setVisible(v) {
    visible = Boolean(v);
    syncRootVisibility();
  }

  function setAutoHidden(h) {
    const next = Boolean(h);
    if (!next && pendingRibbons.length && !ribbonTimer && !document.body.classList.contains('lz-game-focus')) {
      showStepComplete(pendingRibbons.shift());
    }
    if (autoHidden === next) return;
    autoHidden = next;
    syncRootVisibility();
  }

  function setCollapsed(c) {
    explicitCollapseSet = true;
    collapsed = Boolean(c);
    syncCollapsedUI();
  }

  function resetSession() {
    pendingRibbons.length = 0;
    if (ribbonTimer) clearTimeout(ribbonTimer);
    if (subtitleTimer) clearTimeout(subtitleTimer);
    ribbonTimer = subtitleTimer = null;
    for (const el of [ribbonEl, subtitleEl]) {
      if (!el) continue;
      el.hidden = true;
      el.classList.remove('show');
    }
    for (const el of [ribKickerEl, ribTitleEl, ribExtraEl, ribRewardEl, subtitleTextEl, subtitleTagTextEl]) {
      if (el) el.textContent = '';
    }
    lastRenderSig = '';
    currentItems = [];
    currentDreamCar = null;
    if (incomeBtn) {
      incomeBtn.hidden = true;
      incomeBtn.title = '';
      incomeBtn.textContent = '';
    }
    if (subbarGoalEl) subbarGoalEl.textContent = '';
    if (miniCountEl) miniCountEl.textContent = '';
    if (listEl) listEl.replaceChildren();
    if (tycoonEl) tycoonEl.replaceChildren();
    explicitCollapseSet = false;
    collapsed = startsSmall();
    syncCollapsedUI();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    pendingRibbons.length = 0;
    if (ribbonTimer) clearTimeout(ribbonTimer);
    if (subtitleTimer) clearTimeout(subtitleTimer);
    ribbonTimer = null;
    subtitleTimer = null;
    shortWindow?.removeEventListener?.('change', resizeGuide);
    rootEl?.remove?.();
    ribbonEl?.remove?.();
    subtitleEl?.remove?.();
  }

  return {
    render,
    showStepComplete,
    showSubtitle,
    hideSubtitle,
    setVisible,
    setAutoHidden,
    setCollapsed,
    resetSession,
    isCollapsed: () => collapsed,
    dispose,
  };
}
