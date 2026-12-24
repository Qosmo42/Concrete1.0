import { ACTION_STACK } from './ActionStack.js';
import { COUPON_WALLET_CSS } from './CouponWallet.js';

export const GAME_HUD_CSS = `
/* 保留结算、教程、断线与退出等独立弹窗，玩家专注时收起城市悬浮按钮。 */
body.lz-game-focus #lz-hud > .hud-item,
body.lz-game-focus #lz-mp-hud .lz-mp-top-right,
body.lz-game-focus #lz-mp-hud .lz-mp-nearby,
body.lz-game-focus #lz-mp-hud .lz-mp-ride-req {
  display: none !important;
}

/* =========================================================
   网上柳州 · 现代二次元无框极简 × 绝区零/原神轻潮 UI 体系
   Tokens:
     云白/纯白 #f4f6f9 / #ffffff · 主炭黑 #14181f · 次级灰 #5b6675
     荧光青柠 #ccf73a (配 #14181f 黑字) · 柳江青 #00b894 / #00c497
     珊瑚红 #ff4d5a · 暖金 #f59e0b
   ========================================================= */
#lz-hud{
  position:fixed;inset:0;pointer-events:none;z-index:20;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:#14181f;user-select:none;
  --neo-bg:#f4f6f9;
  --neo-white:#ffffff;
  --neo-ink:#14181f;
  --neo-sub:#5b6675;
  --neo-lime:#ccf73a;
  --neo-teal:#00b894;
  --neo-coral:#ff4d5a;
  --neo-gold:#f59e0b;
}
#lz-hud[hidden],#lz-hud.hidden,#lz-hud.hud-off,#lz-hud[data-hidden="1"]{display:none!important}
#lz-hud .hud-item{
  transition:opacity .26s cubic-bezier(.2,.8,.2,1),transform .26s cubic-bezier(.2,.8,.2,1);
}
#lz-hud.hud-collapsed .hud-item{opacity:0!important;pointer-events:none!important}
#lz-hud.hud-collapsed #hud-toggle{opacity:.38}
#lz-hud.hud-collapsed #hud-toggle:hover{opacity:.96}

/* ===== 柳州生活指南收起后的极简一键复开微胶囊 ===== */
#lz-guide-reopen-pill{
  all:unset;box-sizing:border-box;
  position:absolute;left:22px;top:146px;z-index:25;
  pointer-events:auto;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;
  padding:6px 11px;border-radius:999px;
  background:#ffffff;color:#14181f;
  border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.22);
  font:800 11.5px/1 var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  transition:background .14s ease,transform .14s ease,box-shadow .14s ease;
}
#lz-guide-reopen-pill[hidden]{display:none!important}
#lz-guide-reopen-pill:hover{
  background:#ccf73a;transform:translateY(-1px);
  box-shadow:4px 4px 0 #14181f;
}
#lz-guide-reopen-pill svg{width:13px;height:13px;flex:none;display:block}

/* ===== 左上角：无框 108px 圆形小地图 + 悬浮无框地标排版（严格对照样稿 1） ===== */
.neo-tl{
  position:absolute;left:22px;top:20px;
  display:flex;align-items:center;gap:14px;
  pointer-events:none;
}
.mm-dial-wrap{
  position:relative;width:108px;height:108px;flex:none;
  pointer-events:auto;
}
.mm-dial{
  position:absolute;inset:0;border-radius:50%;overflow:hidden;
  border:3px solid #ffffff;
  box-shadow:0 8px 24px rgba(20,24,31,.24),0 0 0 1px rgba(20,24,31,.16);
  background:#dff0f8;
}
.mm-dial canvas{width:100%;height:100%;display:block}
.mm-north{
  position:absolute;left:50%;top:50%;
  width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;
  display:grid;place-items:center;
  background:#14181f;color:#ccf73a;border:1.5px solid #ffffff;
  font:900 10px/1 var(--font-display);
  box-shadow:0 2px 6px rgba(20,24,31,.35);
  pointer-events:none;z-index:3;
}
.mm-map-key{
  all:unset;cursor:pointer;position:absolute;right:-3px;bottom:-2px;z-index:4;
  width:24px;height:24px;border-radius:7px;
  display:grid;place-items:center;
  background:#14181f;color:#ffffff;border:2px solid #ffffff;
  font:900 11px/1 var(--font-ui);
  box-shadow:0 3px 10px rgba(20,24,31,.3);
  transition:background .14s,color .14s,transform .12s;
}
.mm-map-key:hover{background:#ccf73a;color:#14181f;transform:scale(1.06)}

.neo-loc{
  display:flex;flex-direction:column;gap:4px;
  pointer-events:none;
}
.neo-loc-main{
  display:flex;align-items:baseline;gap:6px;
}
.neo-slash{
  font:italic 900 22px/1 var(--font-display);
  color:#ccf73a;
  text-shadow:0 2px 8px rgba(20,24,31,.6);
}
.neo-loc-name{
  font-size:21px;font-weight:900;letter-spacing:.03em;color:#ffffff;line-height:1.1;
  max-width:min(30vw,320px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  text-shadow:0 2px 12px rgba(20,24,31,.65),0 1px 2px rgba(20,24,31,.55);
}
.neo-loc-sub{
  display:flex;align-items:center;gap:6px;padding-left:2px;
  font-size:12px;font-weight:700;color:rgba(255,255,255,.94);
  text-shadow:0 1px 8px rgba(20,24,31,.68);
  font-variant-numeric:tabular-nums;
}
.neo-loc-dot{
  width:7px;height:7px;border-radius:50%;background:#00c497;flex:none;
  box-shadow:0 0 0 2px rgba(255,255,255,.8);
}
.neo-loc-dot.busy{background:#ff4d5a}

.lz-wp{
  margin-top:4px;pointer-events:auto;
  display:inline-flex;align-items:center;gap:7px;align-self:flex-start;
  padding:4px 10px;border-radius:99px;
  background:#ffffff;border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  font-size:11px;font-weight:800;color:#14181f;
}
.lz-wp[hidden]{display:none!important}
.lz-wp-dot{width:7px;height:7px;border-radius:50%;background:#00b894;flex:none}
.lz-wp-text{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-wp-clear{
  all:unset;cursor:pointer;width:16px;height:16px;border-radius:50%;
  display:grid;place-items:center;color:#5b6675;
}
.lz-wp-clear:hover{background:#ff4d5a;color:#fff}
.lz-wp-clear svg{width:11px;height:11px}

/* ===== 顶部此刻全城热点胶囊 (#lz-hotspot-pill，绝不与左上小地图/右上功能栏/Toast 重叠) ===== */
#lz-hotspot-pill{
  all:unset;box-sizing:border-box;cursor:pointer;pointer-events:auto;
  position:absolute;top:20px;left:clamp(336px,44%,calc(100vw - 600px));transform:translateX(-50%);
  z-index:24;height:36px;max-width:min(368px,calc(100vw - 44px));
  padding:0 10px 0 4px;border-radius:999px;
  display:inline-flex;align-items:center;gap:6px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
  font-family:var(--font-ui);white-space:nowrap;
  transition:transform .14s var(--lz-ease,cubic-bezier(.2,.8,.2,1)),background .14s ease,box-shadow .14s ease;
}
#lz-hotspot-pill[hidden]{display:none!important}
#lz-hotspot-pill[data-small="1"]{gap:5px;padding:0 6px;height:32px;width:max-content}
#lz-hotspot-pill[data-small="1"] .hs-live-tag{padding:3px;height:14px;background:none}
#lz-hotspot-pill[data-small="1"] .hs-live-tag span:last-child,
#lz-hotspot-pill[data-small="1"] .hs-go,#lz-hotspot-pill[data-small="1"] .hs-time{display:none}
#lz-hotspot-pill[data-small="1"] .hs-bonus{font-size:10px;padding-inline:4px}
#lz-hotspot-pill[data-short="1"] .hs-live-tag span:last-child{display:inline;color:#14181f}
#lz-hotspot-pill[data-short="1"] .hs-bonus{display:none}
@media(max-width:810px){
  body:not(.lz-touch-active) .neo-loc{max-width:clamp(106px,100vw - 528px,236px)}
  body:not(.lz-touch-active) .neo-loc-sub{gap:4px}
  body:not(.lz-touch-active) .lz-wp{box-sizing:border-box;max-width:100%;padding-inline:5px;gap:3px}
  body:not(.lz-touch-active) .lz-wp-clear{flex:none}
}
#lz-hotspot-pill:hover{
  background:var(--lz-lime-soft,#f7fee0);
  transform:translateX(-50%) translateY(-1px);
  box-shadow:4px 4px 0 var(--lz-ink,#14181f);
}
#lz-hotspot-pill:active{transform:translateX(-50%) translate(1px,1px)}
@media (max-width:1120px){
  #lz-hotspot-pill{left:50%;top:66px;max-width:min(330px,calc(100vw - 44px))}
}
.hs-live-tag{
  display:inline-flex;align-items:center;gap:4px;flex:none;
  height:26px;padding:0 8px;border-radius:999px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10.5px/1 var(--font-ui);letter-spacing:.04em;
}
.hs-live-dot{
  width:6px;height:6px;border-radius:50%;background:var(--lz-coral,#ff4d5a);flex:none;
  box-shadow:0 0 0 2px rgba(255,77,90,.3);
}
.hs-area{
  font:900 12px/1 var(--font-ui);color:var(--lz-ink,#14181f);
  overflow:hidden;text-overflow:ellipsis;max-width:96px;
}
.hs-bonus{
  display:inline-flex;align-items:center;flex:none;
  padding:3px 7px;border-radius:6px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
  font:900 10.5px/1 var(--font-ui);font-variant-numeric:tabular-nums;
}
.hs-time{
  flex:none;font:900 11.5px/1 var(--font-display);color:var(--lz-sub,#5b6675);
  font-variant-numeric:tabular-nums;letter-spacing:.02em;
}
.hs-go{
  display:grid;place-items:center;width:16px;height:16px;flex:none;color:var(--lz-ink,#14181f);
}
.hs-go svg{width:13px;height:13px;display:block}

/* ===== 右上角：斜切炭黑柳币条 + 5 颗中文标签快捷图标 + 摆摊/增益/追踪栈 ===== */
.neo-tr{
  position:absolute;right:22px;top:20px;
  display:flex;flex-direction:column;align-items:flex-end;gap:10px;
  pointer-events:none;
}
.neo-tr-row{
  display:flex;align-items:center;flex-wrap:nowrap;gap:6px;
  pointer-events:auto;
}
@media (max-width:1360px){
  .neo-tr-row{gap:5px}
  .neo-ico-btn{padding:0 7.5px}
}
.neo-tr-below{
  margin-top:38px;
  display:flex;flex-direction:column;align-items:flex-end;gap:8px;
  pointer-events:none;
}
body.lz-has-sponsor-pill .neo-tr-below{
  margin-top:76px;
}
.neo-coin-chip{
  display:inline-flex;align-items:center;gap:6px;
  height:38px;padding:0 11px 0 9px;border-radius:10px;
  background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);
  border-left:4px solid var(--lz-lime,#ccf73a);
  box-shadow:0 6px 18px rgba(20,24,31,.24);
  transform:skewX(-7deg);
}
.neo-coin-chip > *{transform:skewX(7deg)}
.neo-coin-ico{
  width:20px;height:20px;border-radius:50%;flex:none;
  display:grid;place-items:center;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);font:900 12px/1 var(--font-display);
}
.neo-coin-val{
  font:900 16px/1 var(--font-display);color:var(--lz-white,#ffffff);
  font-variant-numeric:tabular-nums;letter-spacing:.02em;
}
.neo-coin-lv{
  padding:2.5px 6px;border-radius:6px;
  background:rgba(204,247,58,.18);border:1px solid rgba(204,247,58,.45);
  color:var(--lz-lime,#ccf73a);font:800 10.5px/1 var(--font-display);letter-spacing:.05em;
}
.neo-coin-tier{
  padding:2.5px 6px;border-radius:6px;
  background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.24);
  color:var(--lz-white,#ffffff);font:800 10px/1 var(--font-ui);white-space:nowrap;
}
@media (max-width:1380px){
  .neo-coin-tier{display:none}
}

.neo-ico-btn{
  all:unset;box-sizing:border-box;cursor:pointer;position:relative;
  height:38px;padding:0 9px;border-radius:11px;
  display:inline-flex;align-items:center;justify-content:center;gap:4px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
  white-space:nowrap;
  transition:transform .13s var(--lz-ease,cubic-bezier(.2,.8,.2,1)),background .13s,color .13s,box-shadow .13s;
}
.neo-ico-btn svg{width:15px;height:15px;flex:none}
.neo-fs-btn [data-fs-ico]{display:inline-flex;align-items:center;justify-content:center;flex:none}
.neo-fs-btn.is-fs{background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);box-shadow:3px 3px 0 var(--lz-ink,#14181f)}
.neo-fs-btn.is-fs:hover{background:#d7ff54;color:var(--lz-ink,#14181f);transform:translateY(-2px);box-shadow:3px 4px 0 var(--lz-ink,#14181f)}
.neo-ico-lbl{font:900 11.5px/1 var(--font-ui);letter-spacing:.02em}
.neo-ico-btn:hover{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  transform:translateY(-2px);box-shadow:3px 4px 0 var(--lz-ink,#14181f);
}
[data-author-env-ctrl][hidden]{display:none!important}
.neo-ico-btn.accent{background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);border-color:var(--lz-ink,#14181f)}
.neo-ico-btn.accent:hover{background:#202733}
.neo-ico-btn kbd{
  position:absolute;right:-4px;bottom:-5px;
  min-width:16px;height:15px;padding:0 4px;border-radius:4px;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);border:1.5px solid var(--lz-white,#ffffff);
  font:800 9px/1 var(--font-ui);
}
.neo-ico-btn:hover kbd{background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a)}
.neo-ico-btn.accent kbd{background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);border-color:var(--lz-ink,#14181f)}
.neo-mail-badge{
  position:absolute;right:-5px;top:-6px;
  min-width:17px;height:17px;padding:0 4px;border-radius:999px;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lz-coral,#ff4d5a);color:#ffffff;
  border:1.5px solid var(--lz-ink,#14181f);
  font:900 9.5px/1 var(--font-ui);font-variant-numeric:tabular-nums;
  box-shadow:1.5px 1.5px 0 rgba(20,24,31,.25);
}
.neo-mail-badge[hidden]{display:none!important}

/* ===== 右上角「摆摊营业中」实时创收状态徽标 (#lz-stall-badge) ===== */
#lz-stall-badge{
  pointer-events:auto;
  display:flex;flex-direction:column;align-items:flex-end;gap:5px;
  padding:7px 11px;border-radius:13px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 var(--lz-lime,#ccf73a);
  font:800 11.5px/1 var(--font-ui);white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
#lz-stall-badge[hidden]{display:none!important}
.stb-row{display:inline-flex;align-items:center;gap:6px}
.stb-dot{
  width:7px;height:7px;border-radius:50%;flex:none;
  background:var(--lz-jade,#00b894);border:1.5px solid var(--lz-ink,#14181f);
  box-shadow:0 0 0 2px rgba(0,184,148,.24);
}
.stb-dot.soldout{background:var(--lz-coral,#ff4d5a);box-shadow:0 0 0 2px rgba(255,77,90,.28)}
.stb-ico{display:grid;place-items:center;width:15px;height:15px;flex:none;color:var(--lz-ink,#14181f)}
.stb-ico svg{width:14px;height:14px;display:block}
.stb-name{font-weight:900;color:var(--lz-ink,#14181f);max-width:110px;overflow:hidden;text-overflow:ellipsis}
.stb-lv{
  padding:2.5px 6px;border-radius:5px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10px/1 var(--font-display);letter-spacing:.03em;
}
.stb-tag{
  padding:2.5px 6px;border-radius:5px;
  background:var(--lz-jade-bg,#e6faf4);color:var(--lz-jade-ink,#0c6b58);
  border:1.5px solid var(--lz-jade,#00b894);font:900 10px/1 var(--font-ui);
}
.stb-tag.soldout{
  background:#fff1f2;color:#be123c;border-color:var(--lz-coral,#ff4d5a);
}
.stb-tag.boom{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);border-color:var(--lz-ink,#14181f);
}
.stb-mult{
  padding:2.5px 6px;border-radius:5px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);font:900 10.5px/1 var(--font-display);
}
.stb-mult.hot{
  background:var(--lz-coral,#ff4d5a);color:var(--lz-white,#ffffff);border-color:var(--lz-ink,#14181f);
}
.stb-rate{
  font:900 13px/1 var(--font-display);color:var(--lz-jade-ink,#0c6b58);letter-spacing:.02em;
}
.stb-sub{
  display:flex;align-items:center;gap:6px;width:100%;justify-content:flex-end;
}
.stb-stock{
  font:800 10.5px/1 var(--font-ui);color:var(--lz-sub,#5b6675);font-variant-numeric:tabular-nums;
}
.stb-stock.empty{color:var(--lz-coral,#ff4d5a);font-weight:900}
.stb-btn{
  all:unset;cursor:pointer;
  padding:3.5px 8px;border-radius:6px;
  background:var(--lz-surface-soft,#eef2f7);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
  font:900 10.5px/1 var(--font-ui);
  transition:background .12s,transform .12s;
}
.stb-btn:hover{background:var(--lz-lime,#ccf73a);transform:translateY(-1px)}
.stb-btn.restock{background:var(--lz-coral,#ff4d5a);color:#ffffff}
.stb-btn.restock:hover{background:#ff6b76;color:#ffffff}
.stb-btn.hot{background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f)}
.stb-btn[hidden]{display:none!important}
.lz-antigrav-hint{
  position:fixed;left:50%;bottom:114px;transform:translateX(-50%);z-index:35;
  display:inline-flex;align-items:center;gap:8px;padding:7px 16px;border-radius:99px;
  background:linear-gradient(135deg,rgba(12,21,54,.92),rgba(24,22,68,.92));
  color:#e8fbff;border:1.8px solid rgba(114,240,255,.85);
  box-shadow:0 0 18px rgba(82,236,255,.28),0 6px 20px rgba(8,14,38,.45);
  font-size:12px;font-weight:800;letter-spacing:.03em;white-space:nowrap;
  pointer-events:none;
  transition:bottom .18s cubic-bezier(.2,.8,.2,1);
}
body[data-mp-nearby="1"] .lz-antigrav-hint,
body[data-mp-ridebar="1"] .lz-antigrav-hint{bottom:164px}
body[data-hud-tip="1"][data-mp-nearby="1"] .lz-antigrav-hint,
body[data-hud-tip="1"][data-mp-ridebar="1"] .lz-antigrav-hint,
body[data-mp-nearby="1"][data-mp-ridebar="1"] .lz-antigrav-hint{bottom:212px}
.lz-antigrav-hint[hidden]{display:none!important}
.lz-antigrav-dot{
  width:7px;height:7px;border-radius:50%;background:#6ef6ff;flex:none;
  box-shadow:0 0 8px rgba(110,246,255,.95);
}

#hud-toggle{
  all:unset;cursor:pointer;pointer-events:auto;
  position:fixed;right:22px;top:20px;z-index:25;
  display:none;
}
#lz-hud.hud-collapsed #hud-toggle{
  display:inline-flex;align-items:center;gap:6px;
  padding:7px 12px;border-radius:10px;
  background:#14181f;color:#ccf73a;border:2px solid #ccf73a;
  font-size:11.5px;font-weight:800;
}
#hud-toggle svg{width:15px;height:15px}

/* ===== 右上角极简激活增益微胶囊（紧邻柳币条下方、任务条上方） ===== */
.neo-buff-row{
  display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;
  pointer-events:none;
}
.neo-buff-row[hidden]{display:none!important}
.neo-buff-pill{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px 10px;border-radius:99px;
  font-size:11px;font-weight:900;letter-spacing:.03em;font-variant-numeric:tabular-nums;
  border:1.8px solid #14181f;box-shadow:2px 2px 0 rgba(20,24,31,.16);
}
.neo-buff-pill.boost{background:#00b894;color:#ffffff}
.neo-buff-pill.shield{background:#ffd24c;color:#14181f}
.neo-buff-pill.sparkler{background:#ff6b8b;color:#ffffff}
.neo-buff-dot{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.9}

/* ===== 右上角任务追踪条（黑顶 #14181f + 纯白身 #ffffff，严格对照样稿 2） ===== */
#lz-mission-card{
  width:288px;border-radius:13px;overflow:hidden;
  background:#ffffff;border:2px solid #14181f;
  box-shadow:5px 5px 0 rgba(20,24,31,.16),0 10px 26px rgba(20,24,31,.16);
  pointer-events:auto;
  display:flex;flex-direction:column;
}
#lz-mission-card[hidden]{display:none!important}
.mc-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 11px;background:#14181f;color:#ffffff;
}
.mc-head-l{display:flex;align-items:center;gap:6px;min-width:0}
.mc-diamond{width:7px;height:7px;background:#ccf73a;transform:rotate(45deg);flex:none}
.mc-phase{
  font-size:12px;font-weight:800;color:#ffffff;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.mc-phase.surge{color:#ccf73a}
.mc-head-r{display:flex;align-items:center;gap:6px;flex:none;font-size:11px;font-weight:700;color:rgba(255,255,255,.82);font-variant-numeric:tabular-nums}
.mc-cancel{
  all:unset;cursor:pointer;width:18px;height:18px;border-radius:5px;
  display:grid;place-items:center;font-size:11px;font-weight:900;
  background:rgba(255,255,255,.14);color:#ffffff;transition:background .14s;
}
.mc-cancel:hover{background:#ff4d5a}

.mc-body{padding:10px 12px 11px;display:flex;flex-direction:column;gap:8px;color:#14181f}
.mc-dest{font-size:15px;font-weight:900;color:#14181f;line-height:1.25}
.mc-subrow{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;font-weight:700;color:#5b6675}
.mc-trait{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-trait[hidden]{display:none}
.mc-meter-rating{color:#f59e0b;font-weight:900;flex:none}
.mc-meter-rating[hidden]{display:none}

.mc-meter{
  display:grid;grid-template-columns:1fr auto;gap:4px 8px;align-items:center;
  padding:9px 11px;border-radius:9px;
  background:#14181f;color:#ffffff;font-variant-numeric:tabular-nums;
}
.mc-meter[hidden]{display:none}
.mc-meter-fare{
  font:900 22px/1 var(--font-display);color:#ccf73a;letter-spacing:.02em;
}
.mc-meter-km{
  grid-column:1 / 2;font-size:11px;font-weight:700;color:rgba(255,255,255,.72);
}
.mc-fine-tag{
  grid-column:2 / 3;grid-row:1 / 3;
  padding:4px 8px;border-radius:6px;font-size:11px;font-weight:900;
  background:rgba(255,77,90,.2);border:1px solid #ff4d5a;color:#ff8a93;
  white-space:nowrap;
}
.mc-fine-tag[hidden]{display:none}

.mc-metric{display:flex;flex-direction:column;gap:5px}
.mc-metric[hidden]{display:none}
.mc-metric-hd{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:800;color:#14181f;font-variant-numeric:tabular-nums}
.mc-bar{height:7px;border-radius:99px;background:#e5eaef;overflow:hidden}
.mc-bar-fill{height:100%;width:100%;border-radius:99px;background:linear-gradient(90deg,#00b894,#ccf73a);transition:width .18s linear}
.mc-bar-fill.warn{background:linear-gradient(90deg,#f59e0b,#ff4d5a)}

.mc-temp-row{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:11.5px;font-weight:800;color:#5b6675;font-variant-numeric:tabular-nums;
}
.mc-temp-row[hidden]{display:none}
.mc-temp-val{color:#00b894;font-weight:900}
.mc-temp-val.cool{color:#ff4d5a}

/* ===== 中右侧统一垂直防重叠交互胶囊栈 (#lz-prompt-stack: 独立 [Q] 摆摊上餐 + 主 [F] + 副 [J] 萌宠，零重叠！) ===== */
#lz-prompt-stack{
  position:fixed;left:56%;top:54%;z-index:32;
  display:flex;flex-direction:column;align-items:flex-start;gap:10px;
  pointer-events:none;
  max-width:min(360px,calc(44vw - 20px));
}
body:not(.lz-touch-active) #lz-prompt-stack.apartment-entry{
  left:auto;right:max(16px,env(safe-area-inset-right,0px));align-items:flex-end;
}
/* 独立 [Q] 键摆摊现做上餐胶囊（与 [F] 钓鱼/上车/NPC 100% 物理隔离，青柠键帽一眼辨识！） */
#lz-stall-prompt{
  all:unset;cursor:pointer;pointer-events:auto;
  display:inline-flex;align-items:center;gap:9px;
  padding:7px 15px 7px 9px;border-radius:10px;
  background:#fcffe8;color:#14181f;
  border:2px solid #14181f;border-left:5px solid #ccf73a;
  box-shadow:5px 5px 0 rgba(20,24,31,.22);
  font-family:var(--font-ui);font-size:13px;font-weight:800;
  white-space:nowrap;transform:skewX(-5deg);
  transition:transform .14s ease,box-shadow .14s ease;
}
#lz-stall-prompt > *{transform:skewX(5deg)}
#lz-stall-prompt:hover{transform:skewX(-5deg) translateY(-2px);box-shadow:6px 6px 0 #14181f}
#lz-stall-prompt kbd{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:24px;height:24px;padding:0 6px;border-radius:6px;
  background:#ccf73a;color:#14181f;border:1.5px solid #14181f;
  font:900 12px/1 var(--font-display);
}
#lz-stall-prompt[hidden]{display:none!important}
#lz-stall-prompt.waiting{
  background:#f4f6f9;border-left-color:#f59e0b;color:#5b6675;
}
#lz-stall-prompt.waiting kbd{
  background:#5b6675;color:#ffffff;border-color:#5b6675;
}
#lz-interact-prompt{
  all:unset;cursor:pointer;pointer-events:auto;
  display:inline-flex;align-items:center;gap:9px;
  padding:7px 15px 7px 9px;border-radius:10px;
  background:#ffffff;color:#14181f;
  border:2px solid #14181f;border-left:5px solid #00c497;
  box-shadow:5px 5px 0 rgba(20,24,31,.18);
  font-family:var(--font-ui);font-size:13px;font-weight:800;
  white-space:nowrap;transform:skewX(-5deg);
  transition:transform .14s ease,box-shadow .14s ease;
}
#lz-interact-prompt > *{transform:skewX(5deg)}
#lz-interact-prompt:hover{transform:skewX(-5deg) translateY(-2px);box-shadow:6px 6px 0 #ccf73a}
#lz-interact-prompt kbd{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:24px;height:24px;padding:0 6px;border-radius:6px;
  background:#14181f;color:#ccf73a;font:900 12px/1 var(--font-display);
}
body.lz-touch-active #lz-interact-prompt.touch-button-only,
#lz-interact-prompt[hidden]{display:none!important}
#lz-interact-prompt.waiting{
  background:#f4f6f9;border-left-color:#f59e0b;color:#14181f;
}
#lz-interact-prompt.waiting kbd{
  background:#5b6675;color:#ffffff;
}
/* 独立 [J] 键伴行萌宠互动胶囊（自动排在 [F] 下方 10px，绝不与 [F] 叠加遮挡！） */
#lz-pet-prompt{
  all:unset;cursor:pointer;pointer-events:auto;
  display:inline-flex;align-items:center;gap:8px;
  padding:6px 13px 6px 8px;border-radius:10px;
  background:rgba(255,252,242,.97);color:#14181f;
  border:2px solid #14181f;border-left:5px solid #f59e0b;
  box-shadow:4px 4px 0 rgba(20,24,31,.16);
  font-family:var(--font-ui);font-size:12.5px;font-weight:800;
  white-space:nowrap;transform:skewX(-5deg);
  transition:transform .14s ease,box-shadow .14s ease;
}
#lz-pet-prompt > *{transform:skewX(5deg)}
#lz-pet-prompt:hover{transform:skewX(-5deg) translateY(-2px);box-shadow:5px 5px 0 #fde047}
#lz-pet-prompt kbd{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:22px;height:22px;padding:0 6px;border-radius:6px;
  background:#14181f;color:#fde047;font:900 11.5px/1 var(--font-display);
}
#lz-pet-prompt[hidden]{display:none!important}

/* ===== 右下角：无框动态竞速仪表 (#speedometer，仅驾驶/骑行显示，严格对照样稿 2) ===== */
#speedometer{
  position:absolute;right:24px;bottom:22px;
  display:flex;flex-direction:column;align-items:flex-end;gap:6px;
  pointer-events:auto;
  opacity:0;transform:translateY(14px);
  transition:opacity .24s ease,transform .26s cubic-bezier(.2,.8,.2,1);
}
#speedometer.show{opacity:1;transform:none}
#speedometer:not(.show){pointer-events:none}

.spd-top{display:flex;align-items:center;gap:8px}
.spd-status-pill{
  padding:3px 9px;border-radius:6px;font-size:11px;font-weight:900;
  background:#00b894;color:#ffffff;border:1.5px solid #14181f;
  box-shadow:2px 2px 0 rgba(20,24,31,.2);
}
.spd-status-pill.occupied{background:#ff4d5a;color:#ffffff}
.spd-status-pill.ride{background:#ccf73a;color:#14181f}
.spd-brand{
  font-size:12px;font-weight:800;color:#ffffff;letter-spacing:.03em;
  text-shadow:0 2px 8px rgba(20,24,31,.72);
}
.spd-main{display:flex;align-items:baseline;gap:6px;line-height:.88}
#speed-value{
  font:italic 900 60px/.88 var(--font-display);color:#ffffff;
  font-variant-numeric:tabular-nums;
  text-shadow:0 4px 16px rgba(20,24,31,.58),2px 2px 0 rgba(20,24,31,.38);
}
#speedometer.boost #speed-value{color:#ccf73a}
.spd-unit{
  font:italic 900 14px/1 var(--font-display);color:#ccf73a;letter-spacing:.08em;
  text-shadow:0 2px 8px rgba(20,24,31,.65);
}
.spd-bar-track{
  width:210px;height:6px;border-radius:99px;overflow:hidden;
  background:rgba(20,24,31,.5);border:1px solid rgba(255,255,255,.42);
  transform:skewX(-12deg);
}
.spd-bar-fill{
  height:100%;width:0%;border-radius:99px;
  background:linear-gradient(90deg,#00c497 0%,#ccf73a 55%,#f59e0b 82%,#ff4d5a 100%);
  transition:width .08s linear;
}
.spd-nos-row{
  display:flex;align-items:center;gap:6px;width:210px;
}
.spd-nos-lbl{
  font:italic 900 10px/1 var(--font-display);letter-spacing:.08em;
  color:#38bdf8;text-shadow:0 1px 6px rgba(14,165,233,.65);flex:none;
}
.spd-nos-track{
  flex:1;height:5px;border-radius:99px;overflow:hidden;
  background:rgba(20,24,31,.55);border:1px solid rgba(56,189,248,.48);
  transform:skewX(-12deg);
}
.spd-nos-fill{
  height:100%;width:100%;border-radius:99px;
  background:linear-gradient(90deg,#0ea5e9 0%,#38bdf8 55%,#ccf73a 100%);
  transition:width .08s linear;
}
#speedometer.nos-active .spd-nos-lbl{color:#ccf73a}
#speedometer.nos-active .spd-nos-fill{
  background:linear-gradient(90deg,#38bdf8 0%,#ccf73a 50%,#ffffff 100%);
  box-shadow:0 0 10px rgba(204,247,58,.75);
}
.spd-nos-val{
  font:800 10.5px/1 var(--font-ui);color:#e2e8f0;
  font-variant-numeric:tabular-nums;min-width:28px;text-align:right;
  text-shadow:0 1px 4px rgba(20,24,31,.7);
}
.spd-chip.drift-cta{
  background:#ccf73a;color:#14181f;border-color:#14181f;font-weight:900;
}
.spd-chip.drift-cta:hover{background:#dbff5c}
.spd-chips{display:flex;align-items:center;gap:6px;margin-top:2px}
.spd-chip{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:4.5px 9px;border-radius:7px;
  background:#ffffff;color:#14181f;border:1.5px solid #14181f;
  font-size:11px;font-weight:800;box-shadow:2px 2px 0 rgba(20,24,31,.16);
  transition:background .13s,color .13s,transform .12s;
}
.spd-chip:hover{transform:translateY(-1px)}
.spd-chip.on{background:#ccf73a;color:#14181f}
.spd-chip.hazard.on{background:#ff4d5a;color:#ffffff}
.spd-chip svg{width:12px;height:12px;display:none}

/* ===== 底部居中单行极简键位胶囊 (#hud-keys，严格对照样稿 1 & 2) ===== */
#hud-keys{
  position:absolute;left:50%;bottom:20px;transform:translateX(-50%);
  display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;
  max-width:calc(100vw - 24px);box-sizing:border-box;
  padding:6px 14px;border-radius:99px;
  background:rgba(20,24,31,.88);
  border:1px solid rgba(255,255,255,.16);
  pointer-events:auto;
}
#hud-keys[hidden]{display:none!important}
.ctrl-item{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;
  font-size:11.5px;font-weight:700;color:rgba(255,255,255,.94);white-space:nowrap;
  transition:color .14s;
}
.ctrl-item:hover{color:#ccf73a}
.ctrl-item.on kbd{background:#ccf73a;color:#14181f}
.ctrl-item.hazard-on kbd{background:#ff4d5a;color:#ffffff}
.ctrl-item kbd{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:20px;height:20px;padding:0 6px;border-radius:5px;
  background:#ffffff;color:#14181f;font:900 10.5px/1 var(--font-ui);
}
.ctrl-sep{display:none}

/* ===== 底部动态交互提示胶囊 (#interact-tip，悬浮于 #hud-keys 上方，支持触控/鼠标直接点击) ===== */
#interact-tip{
  position:fixed;left:50%;bottom:66px;transform:translateX(-50%) translateY(8px);z-index:34;
  display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:12px;
  background:rgba(255,255,255,.96);color:#14181f;border:2px solid #14181f;
  box-shadow:4px 4px 0 rgba(20,24,31,.22);font-size:12.5px;font-weight:800;
  pointer-events:none;opacity:0;white-space:nowrap;
  transition:opacity .16s ease,transform .18s cubic-bezier(.2,.8,.2,1);
}
#interact-tip.show{opacity:1;transform:translateX(-50%) translateY(0);pointer-events:auto}
#interact-tip.hidden{display:none!important;pointer-events:none!important}
.it-item{display:inline-flex;align-items:center;gap:6px}
button.it-item.it-btn{
  all:unset;box-sizing:border-box;cursor:pointer;touch-action:manipulation;
  display:inline-flex;align-items:center;gap:6px;
  padding:3px 9px;border-radius:8px;
  background:#f4f6f9;color:#14181f;border:1.5px solid rgba(20,24,31,.24);
  font:800 12px/1.15 var(--font-ui);white-space:nowrap;
  transition:background .12s ease,transform .1s ease,border-color .12s ease,box-shadow .12s ease;
}
button.it-item.it-btn:hover,
button.it-item.it-btn:active{
  background:#ccf73a;color:#14181f;border-color:#14181f;box-shadow:2px 2px 0 #14181f;
}
button.it-item.it-btn:active{transform:translate(1px,1px)}
.it-key{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:22px;height:22px;padding:0 7px;border-radius:6px;
  background:#14181f;color:#ffffff;font:900 11px/1 var(--font-ui);letter-spacing:.02em;
}
.it-item.accent,
button.it-item.it-btn.accent{
  padding:3px 10px 3px 6px;border-radius:8px;
  background:#ccf73a;color:#14181f;border:1.5px solid #14181f;
  box-shadow:2px 2px 0 rgba(20,24,31,.18);
}
.it-item.accent .it-key{background:#14181f;color:#ccf73a;height:20px}
.it-sep{width:1.5px;height:14px;background:rgba(20,24,31,.22);border-radius:99px}

/* ===== 顶部 Toast ===== */
.lz-toasts{
  position:absolute;top:72px;left:50%;transform:translateX(-50%);
  display:flex;flex-direction:column;align-items:center;gap:7px;z-index:40;
  transition:top .2s cubic-bezier(.2,.8,.2,1);
}
#lz-hud[data-top-pill-row2="1"] .lz-toasts{top:var(--hotspot-bottom,112px)}
.lz-toast{
  padding:8px 18px;border-radius:99px;font-size:12.5px;font-weight:800;
  max-width:min(92vw,760px);text-align:center;line-height:1.4;
  background:#14181f;color:#ffffff;border:2px solid #ccf73a;
  box-shadow:4px 4px 0 rgba(20,24,31,.2);
  animation:lzToastIn .2s cubic-bezier(.2,.8,.2,1);
}
.lz-toast.out{opacity:0;transform:translateY(-6px);transition:opacity .28s,transform .28s}
@keyframes lzToastIn{from{opacity:0;transform:translateY(-8px) scale(.96)}to{opacity:1;transform:none}}

/* ===== 第一人称准星 ===== */
.lz-cross{
  position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;
  border-radius:50%;background:#ffffff;border:1.5px solid #14181f;opacity:.85;
}
.lz-cross[hidden]{display:none}

/* ===== 拍照模式取景框与底栏 (.lz-photo-frame / .lz-photobar) ===== */
.lz-photo-frame{
  position:fixed;inset:14px;z-index:41;pointer-events:none;
}
.lz-photo-frame[hidden]{display:none!important}
.lz-photo-frame i{
  position:absolute;width:24px;height:24px;border-color:rgba(255,255,255,.92);border-style:solid;
  filter:drop-shadow(0 2px 4px rgba(20,24,31,.55));
}
.lz-photo-frame i.tl{left:0;top:0;border-width:3px 0 0 3px;border-radius:4px 0 0 0}
.lz-photo-frame i.tr{right:0;top:0;border-width:3px 3px 0 0;border-radius:0 4px 0 0}
.lz-photo-frame i.bl{left:0;bottom:0;border-width:0 0 3px 3px;border-radius:0 0 0 4px}
.lz-photo-frame i.br{right:0;bottom:0;border-width:0 3px 3px 0;border-radius:0 0 4px 0}
.lz-photobar{
  position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);
  z-index:43;pointer-events:auto;
  display:inline-flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;
  max-width:calc(100vw - 24px);box-sizing:border-box;
  padding:8px 14px;border-radius:99px;
  background:#ffffff;border:2.5px solid #14181f;
  box-shadow:5px 5px 0 rgba(20,24,31,.22);
  color:#14181f;font:800 12px/1.2 var(--font-ui);user-select:none;
}
.lz-photobar[hidden]{display:none!important}
.lz-photobar .pb-tag{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px 9px;border-radius:99px;background:#14181f;color:#ccf73a;
  font:900 11px/1 var(--font-ui);white-space:nowrap;
}
.lz-photobar .pb-tag svg{width:14px;height:14px;display:block}
.lz-photobar .pb-hint{color:#475569;font-size:11.5px;white-space:nowrap}
.lz-photobar .pb-hint kbd{
  display:inline-flex;align-items:center;justify-content:center;
  padding:1px 5px;border-radius:4px;background:#eef2f7;border:1px solid #94a3b8;
  color:#14181f;font:900 10.5px/1.2 var(--font-ui);
}
.lz-photobar .pb-btn{
  all:unset;box-sizing:border-box;cursor:pointer;touch-action:manipulation;
  display:inline-flex;align-items:center;justify-content:center;gap:4px;
  height:32px;padding:0 11px;border-radius:99px;
  background:#f4f6f9;color:#14181f;border:2px solid #14181f;
  font:900 11.5px/1 var(--font-ui);white-space:nowrap;
  box-shadow:2px 2px 0 rgba(20,24,31,.16);transition:background .12s,transform .1s;
}
.lz-photobar .pb-btn:hover,.lz-photobar .pb-btn:active{background:#ccf73a;color:#14181f}
.lz-photobar .pb-btn.exit{background:#14181f;color:#ffffff}
.lz-photobar .pb-btn.exit:hover,.lz-photobar .pb-btn.exit:active{background:#ff4d5a;color:#ffffff;border-color:#14181f}
.lz-shutter{
  all:unset;box-sizing:border-box;cursor:pointer;touch-action:manipulation;flex:none;
  width:42px;height:42px;border-radius:50%;position:relative;
  background:#ccf73a;border:2.5px solid #14181f;
  box-shadow:3px 3px 0 #14181f;
  display:grid;place-items:center;transition:transform .1s ease,background .12s ease;
}
.lz-shutter::after{
  content:'';width:26px;height:26px;border-radius:50%;
  border:2px solid #14181f;background:#ffffff;
}
.lz-shutter:hover{background:#dbff5c;transform:scale(1.05)}
.lz-shutter:active{transform:scale(.94)}
body.lz-touch-active .lz-photobar .pb-hint,
body.lz-touch-active .pp-kbd-hint{display:none!important}
@media (max-width:768px){
  .lz-photobar{border-radius:18px;padding:7px 10px;gap:6px}
  .lz-photobar .pb-hint{display:none}
  .lz-photobar .pb-tag{display:none}
}

/* ===== 拍照预览与高清原图保存弹窗 (#lz-photo-preview，Anime Neo-Pop) ===== */
#lz-photo-preview{
  position:fixed;inset:0;z-index:var(--lz-z-modal,56);display:grid;place-items:center;padding:12px;
  font-family:var(--font-ui);color:#14181f;user-select:none;
  animation:lzToastIn .18s cubic-bezier(.2,.8,.2,1);
}
#lz-photo-preview[hidden]{display:none!important}
.pp-backdrop{
  position:absolute;inset:0;background:rgba(20,24,31,.52);
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
}
.pp-shell{
  position:relative;z-index:1;width:min(680px,94vw);max-height:calc(100dvh - 20px);overflow-y:auto;box-sizing:border-box;
  display:flex;flex-direction:column;gap:12px;padding:16px 18px;border-radius:20px;
  background:#f4f6f9;border:2.5px solid #14181f;
  box-shadow:8px 8px 0 rgba(20,24,31,.26),inset 0 4px 0 #ccf73a;
}
@media (max-height:520px){
  .pp-shell{padding:10px 14px;gap:8px;border-radius:14px}
  .pp-stage{aspect-ratio:auto;max-height:48dvh}
  .pp-stage img{object-fit:contain;max-height:48dvh}
  .pp-btn-lime{padding:8px 14px;font-size:12.5px}
}
.pp-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.pp-kicker{
  display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:6px;
  background:#14181f;color:#ccf73a;font:900 11px/1 var(--font-display);letter-spacing:.12em;
}
.pp-close{
  all:unset;cursor:pointer;padding:6px 12px;border-radius:9px;
  background:#ffffff;color:#14181f;border:2px solid #14181f;font-size:12px;font-weight:900;
}
.pp-close:hover{background:#e6eaf0}
.pp-stage{
  position:relative;width:100%;aspect-ratio:16/9;border-radius:14px;overflow:hidden;
  border:2.5px solid #14181f;background:#14181f;box-shadow:4px 4px 0 rgba(20,24,31,.16);
}
.pp-stage img{width:100%;height:100%;object-fit:cover;display:block}
.pp-meta{
  position:absolute;left:12px;bottom:10px;padding:4px 10px;border-radius:8px;
  background:rgba(20,24,31,.82);color:#f4f6f9;font-size:11px;font-weight:800;
  border:1.5px solid rgba(255,255,255,.2);
}
.pp-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}
.pp-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;
  padding:10px 16px;border-radius:12px;font-size:13px;font-weight:900;
  background:#ffffff;color:#14181f;border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.14);transition:transform .12s,background .12s;
  white-space:nowrap;
}
.pp-btn:hover{background:#e6eaf0;transform:translateY(-1px)}
.pp-btn svg{width:15px;height:15px;flex:none;display:block}
.pp-btn-lime{
  flex:1 1 200px;background:#ccf73a;color:#14181f;border:2.5px solid #14181f;
  box-shadow:4px 4px 0 #14181f;font-size:14px;padding:11px 20px;
}
.pp-btn-lime:hover{background:#dbff5c;transform:translateY(-1px)}

/* ===== 冲关影院纯净模式：隐藏城市杂项 HUD，把 85%+ 屏幕还给 3D 水上奇观！ ===== */
body.lz-rush-cinema #lz-hud,
body.lz-rush-cinema #lz-mp-hud,
body.lz-rush-cinema #lz-day1-card,
body.lz-rush-cinema #lz-day1-ribbon,
body.lz-rush-cinema #lz-stall-prompt,
body.lz-rush-cinema #lz-stall-order-card,
body.lz-scenic-cinema #lz-hud,
body.lz-scenic-cinema #lz-mp-hud,
body.lz-scenic-cinema #lz-day1-card,
body.lz-scenic-cinema #lz-day1-ribbon,
body.lz-scenic-cinema #lz-prompt-stack,
body.lz-scenic-cinema #lz-stall-prompt,
body.lz-scenic-cinema #lz-stall-order-card,
body.lz-scenic-cinema #lz-interact-prompt,
body.lz-scenic-cinema #lz-pet-prompt,
body.lz-scenic-cinema #interact-tip{
  opacity:0!important;pointer-events:none!important;transition:opacity .24s ease;
}

/* ===== 顶中极简广播级实时赛事 HUD 条 (#lz-rush-hud，高对比纯净影院风 v5，零 backdrop-filter 合成开销) ===== */
#lz-rush-hud{
  position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top, 0px));transform:translateX(-50%);z-index:36;
  display:flex;flex-direction:column;gap:5px;
  padding:7px 12px 8px;border-radius:14px;
  background:rgba(15,23,42,.92);color:#f8fafc;
  border:2px solid rgba(204,247,58,.75);
  box-shadow:0 8px 24px rgba(2,6,23,.42);
  font-family:var(--font-ui);user-select:none;pointer-events:auto;
  width:min(580px,calc(100vw - 16px));max-width:calc(100vw - 16px);box-sizing:border-box;
}
#lz-rush-hud[hidden]{display:none!important}
.rh-top-row{
  display:flex;align-items:center;justify-content:space-between;gap:6px 8px;flex-wrap:wrap;
}
.rh-live-group{display:flex;align-items:center;gap:8px;min-width:0}
.rh-live-bug{
  display:inline-flex;align-items:center;gap:5px;flex:none;
  padding:4px 8px;border-radius:7px;
  background:#ef4444;color:#ffffff;border:1.5px solid rgba(255,255,255,.35);
  font:900 10.5px/1 var(--font-display);letter-spacing:.06em;white-space:nowrap;
}
.rh-live-dot{
  width:7px;height:7px;border-radius:50%;background:#ffffff;flex:none;
  box-shadow:0 0 0 0 rgba(255,255,255,.85);
  animation:lzLivePulse 1.15s infinite;
}
@keyframes lzLivePulse{
  0%{transform:scale(.95);box-shadow:0 0 0 0 rgba(255,255,255,.8)}
  70%{transform:scale(1.15);box-shadow:0 0 0 6px rgba(255,255,255,0)}
  100%{transform:scale(.95);box-shadow:0 0 0 0 rgba(255,255,255,0)}
}
.rh-time-box{display:flex;align-items:baseline;gap:6px;flex:none}
.rh-kicker{
  font:900 9px/1 var(--font-display);letter-spacing:.11em;color:#ccf73a;
}
.rh-time{
  font:italic 900 22px/1 var(--font-display);color:#ffffff;
  font-variant-numeric:tabular-nums;letter-spacing:-.02em;min-width:84px;
}
.rh-rank-pill{
  padding:3.5px 8px;border-radius:7px;font-size:11px;font-weight:900;white-space:nowrap;
  background:#fde047;color:#111827;border:1.5px solid #111827;font-variant-numeric:tabular-nums;
}
.rh-combo-pill{
  padding:3.5px 8px;border-radius:7px;font-size:11px;font-weight:900;white-space:nowrap;
  background:#ccf73a;color:#111827;border:1.5px solid #111827;
  box-shadow:0 0 12px rgba(204,247,58,.65);
}
.rh-combo-pill[hidden]{display:none!important}
.rh-stage-chip{
  display:inline-flex;align-items:center;gap:4px;min-width:0;
  padding:3px 7px;border-radius:7px;background:rgba(255,255,255,.12);
  font-size:11px;font-weight:800;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.rh-right{display:flex;align-items:center;gap:5px;flex-wrap:nowrap;flex:none}
.rh-delta-badge{
  padding:3.5px 7px;border-radius:7px;font-size:10.5px;font-weight:900;
  white-space:nowrap;font-variant-numeric:tabular-nums;
  background:rgba(56,189,248,.22);color:#7dd3fc;border:1px solid rgba(56,189,248,.5);
}
.rh-delta-badge.ahead{background:#ccf73a;color:#111827;border-color:#111827}
.rh-delta-badge.behind{background:rgba(244,63,94,.25);color:#fda4af;border-color:#fb7185}
.rh-delta-badge[hidden]{display:none!important}
.rh-falls{
  padding:3.5px 7px;border-radius:7px;font-size:10.5px;font-weight:800;
  background:rgba(255,255,255,.12);color:#f1f5f9;white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
.rh-medal-pill{
  padding:3.5px 7.5px;border-radius:7px;font-size:10.5px;font-weight:900;
  background:#ccf73a;color:#111827;white-space:nowrap;
}
.rh-medal-pill.silver{background:#e2e8f0;color:#111827}
.rh-medal-pill.bronze{background:#fed7aa;color:#7c2d12}
.rh-abort{
  all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;
  flex-shrink:0;min-height:36px;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:900;
  background:rgba(239,68,68,.26);color:#ffffff;border:1.5px solid rgba(248,113,113,.85);white-space:nowrap;
  transition:background .13s,color .13s,border-color .13s;
}
.rh-abort kbd{
  padding:2px 5px;border-radius:4px;background:#ccf73a;color:#111827;
  font:900 9.5px/1 var(--font-ui);
}
.rh-abort:hover,.rh-abort:active{background:#ef4444;border-color:#ffffff;color:#ffffff}

/* 5大奇观进度轨 + 全员实时点位（玩家 / 好友 / AI 领跑 / PB 幽灵） */
.rh-prog-wrap{display:flex;flex-direction:column;gap:4px}
.rh-track-bar{
  position:relative;height:8px;border-radius:99px;
  background:rgba(255,255,255,.18);overflow:visible;
}
.rh-track-fill{
  position:absolute;left:0;top:0;bottom:0;width:0%;border-radius:99px;
  background:linear-gradient(90deg,#38bdf8 0%,#ccf73a 100%);
  transition:width .1s linear;
}
.rh-track-dot{
  position:absolute;top:50%;transform:translate(-50%,-50%);
  border-radius:50%;pointer-events:none;transition:left .1s linear;
}
.rh-track-dot.ghost{
  width:10px;height:10px;z-index:2;
  background:#ccf73a;border:2px solid #0f172a;
  box-shadow:0 0 8px 2px rgba(204,247,58,.9);
}
.rh-track-dot.rival{
  width:11px;height:11px;z-index:3;
  background:#ff5fa2;border:2px solid #ffffff;
}
.rh-track-dot.player{
  width:14px;height:14px;z-index:5;
  background:#38bdf8;border:2.5px solid #ffffff;
  box-shadow:0 0 0 2px #0f172a,0 0 10px rgba(56,189,248,.85);
}
.rh-track-dot[hidden]{display:none!important}
.rh-segs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
.rh-seg{
  display:flex;align-items:center;justify-content:center;gap:3px;min-width:0;
  padding:2px 4px;border-radius:6px;
  background:rgba(255,255,255,.08);
  font-size:10px;font-weight:800;color:#cbd5e1;white-space:nowrap;overflow:hidden;
  transition:background .16s,color .16s,transform .16s;
}
.rh-seg-ico{font-size:11px;line-height:1;flex:none}
.rh-seg-lbl{overflow:hidden;text-overflow:ellipsis}
.rh-seg.done{background:rgba(16,185,129,.28);color:#6ee7b7}
.rh-seg.cur{background:#ccf73a;color:#0f172a;font-weight:900;transform:translateY(-1px)}
.rh-legend{display:none}

/* 淘汰导播观战整活工具条 (#lz-rush-spectate-bar) */
#lz-rush-spectate-bar{
  position:fixed;left:50%;bottom:74px;transform:translateX(-50%);z-index:42;
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;
  padding:8px 14px;border-radius:14px;
  background:rgba(15,23,42,.88);color:#f8fafc;
  backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  border:2px solid #ccf73a;box-shadow:0 8px 26px rgba(2,6,23,.45);
  font-family:var(--font-ui);user-select:none;pointer-events:auto;
}
#lz-rush-spectate-bar[hidden]{display:none!important}
.rsp-target{font-size:12px;font-weight:900;color:#fde047;margin-right:4px}
.rsp-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:6px 10px;border-radius:8px;font-size:11.5px;font-weight:900;
  background:rgba(255,255,255,.12);color:#ffffff;border:1px solid rgba(255,255,255,.25);
  transition:transform .1s,background .12s;
}
.rsp-btn:hover{background:#ccf73a;color:#0f172a;transform:translateY(-1px)}
.rsp-btn kbd{padding:1px 5px;border-radius:4px;background:#ccf73a;color:#0f172a;font:900 10px/1 var(--font-ui)}
.rsp-btn.exit{background:#ef4444;border-color:#ef4444}
.rsp-btn.exit:hover{background:#dc2626;color:#ffffff}

/* 起点集结圈提示浮条 (#lz-rush-rally-pill) */
#lz-rush-rally-pill{
  position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:38;
  display:flex;align-items:center;gap:10px;padding:9px 16px;border-radius:99px;
  background:rgba(15,23,42,.90);color:#ffffff;border:2px solid #ccf73a;
  box-shadow:0 8px 24px rgba(2,6,23,.4);font-family:var(--font-ui);font-size:13px;font-weight:900;
  pointer-events:auto;user-select:none;
}
#lz-rush-rally-pill[hidden]{display:none!important}
#lz-rush-rally-pill button{
  all:unset;cursor:pointer;padding:6px 14px;border-radius:99px;
  background:#ccf73a;color:#0f172a;font-weight:900;font-size:12px;
}
#lz-rush-rally-pill button:hover{background:#fde047}

@media (max-width:760px){
  #lz-rush-hud{padding:6px 10px 7px}
  .rh-top-row{flex-wrap:wrap;gap:6px}
  .rh-live-group{gap:6px;flex:1 1 auto;min-width:0}
  .rh-time{font-size:18px;min-width:68px}
  .rh-seg-lbl,
  .rh-stage-chip,
  .rh-abort kbd,
  .rh-falls,
  .rh-medal-pill{display:none!important}
  .rh-right{margin-left:auto;flex-shrink:0}
  .rh-abort{
    min-height:36px;padding:6px 12px;font-size:12px;flex-shrink:0;
    background:#ef4444;border-color:#ffffff;color:#ffffff;
  }
}

/* ===== 马鞍山云端风景交互条 (#lz-scenic-bar) & 19:30 亮灯仪式浮层 (#lz-scenic-ceremony，100% 统一《网上柳州》Neo-Brutalist 漫画 UI) ===== */
#lz-scenic-bar{
  position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:42;
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;
  padding:7px 12px;border-radius:12px;
  background:#ffffff;color:#14181f;
  border:2px solid #14181f;
  box-shadow:3px 3px 0 #14181f;
  font-family:var(--font-ui);font-size:12px;font-weight:800;
  user-select:none;pointer-events:auto;max-width:min(94vw,860px);
  transition:bottom .22s ease,opacity .22s ease;
}
body.lz-scenic-cinema #lz-scenic-bar,
body.lz-scenic-active #lz-scenic-bar{bottom:22px}
#lz-scenic-bar[hidden]{display:none!important}
.sc-badge{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px 10px;border-radius:7px;font-size:11.5px;font-weight:900;letter-spacing:.03em;
  background:#ccf73a;color:#14181f;border:2px solid #14181f;
  white-space:nowrap;
}
.sc-badge.tea{
  background:#00b894;color:#ffffff;border:2px solid #14181f;
}
.sc-badge.ink{
  background:#14181f;color:#ccf73a;border:2px solid #14181f;
}
.sc-title{
  font-size:12.5px;font-weight:900;color:#14181f;white-space:nowrap;
}
.sc-prog-wrap{
  display:flex;align-items:center;gap:7px;min-width:116px;
}
.sc-prog-bar{
  width:84px;height:8px;border-radius:99px;
  background:#e5eaef;border:1.5px solid #14181f;overflow:hidden;
}
.sc-prog-fill{
  height:100%;width:0%;border-radius:99px;
  background:linear-gradient(90deg,#00b894,#ccf73a);transition:width .12s linear;
}
.sc-pct{
  font:900 12px/1 var(--font-display);color:#14181f;font-variant-numeric:tabular-nums;
}
.sc-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.sc-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:4.5px 10px;border-radius:8px;font-size:11.5px;font-weight:900;
  background:#f4f6f9;color:#14181f;border:2px solid #14181f;
  box-shadow:2px 2px 0 #14181f;
  transition:background .13s,color .13s,transform .12s,box-shadow .12s;white-space:nowrap;
}
.sc-btn:hover{background:#ccf73a;color:#14181f;transform:translateY(-1px);box-shadow:3px 3px 0 #14181f}
.sc-btn.accent{
  background:#14181f;color:#ffffff;border:2px solid #14181f;
  box-shadow:2px 2px 0 #ccf73a;
}
.sc-btn.accent:hover{background:#232a36;color:#ccf73a;transform:translateY(-1px);box-shadow:3px 3px 0 #ccf73a}
.sc-btn.lime{
  background:#ccf73a;color:#14181f;border:2px solid #14181f;
  box-shadow:2px 2px 0 #14181f;
}
.sc-btn.lime:hover{background:#dbff5c;transform:translateY(-1px);box-shadow:3px 3px 0 #14181f}
.sc-btn kbd{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:18px;height:18px;padding:0 5px;border-radius:4px;
  font:900 10px/1 var(--font-display);
  background:#14181f;color:#ccf73a;
}
.sc-btn.accent kbd{
  background:#ccf73a;color:#14181f;
}
@media (max-width:600px){
  #lz-scenic-bar{padding:6px 9px;gap:6px;max-width:calc(100vw - 16px);bottom:max(10px,env(safe-area-inset-bottom,0px))}
  .sc-title{font-size:11.5px;max-width:145px;overflow:hidden;text-overflow:ellipsis}
  .sc-btn{padding:6px 9px;font-size:11px;min-height:30px}
}
@media (max-height:500px){
  #lz-scenic-bar{padding:5px 10px;gap:6px;bottom:max(8px,env(safe-area-inset-bottom,0px))}
  .sc-btn{padding:5px 9px;font-size:11px}
}

#lz-scenic-ceremony{
  position:fixed;left:50%;top:22px;transform:translateX(-50%);z-index:46;
  display:flex;flex-direction:column;align-items:center;gap:7px;
  padding:11px 20px 13px;border-radius:14px;
  background:#ffffff;color:#14181f;
  border:2.5px solid #14181f;
  box-shadow:4px 4px 0 #14181f;
  font-family:var(--font-ui);text-align:center;
  pointer-events:none;user-select:none;max-width:min(90vw,540px);
  animation:lzToastIn .24s cubic-bezier(.2,.8,.2,1);
}
#lz-scenic-ceremony[hidden]{display:none!important}
.sc-cer-kicker{
  display:inline-flex;align-items:center;gap:6px;
  padding:3px 10px;border-radius:6px;
  background:#14181f;color:#ccf73a;
  font:900 10.5px/1.1 var(--font-display);letter-spacing:.12em;
}
.sc-cer-num{
  font:italic 900 clamp(46px,6.5vw,72px)/1 var(--font-display);
  color:#ccf73a;-webkit-text-stroke:2.5px #14181f;
  text-shadow:4px 4px 0 #14181f;
}
.sc-cer-caption{
  font-size:13.5px;font-weight:900;letter-spacing:.03em;color:#14181f;
}
.sc-cer-waves{
  display:flex;align-items:center;gap:8px;width:100%;min-width:270px;margin-top:2px;
}
.sc-cer-seg{
  flex:1;display:flex;flex-direction:column;gap:4px;font-size:10.5px;font-weight:800;color:#5b6675;
}
.sc-cer-seg.active{color:#14181f;font-weight:900}
.sc-cer-seg-bar{
  height:7px;border-radius:99px;background:#e5eaef;border:1.5px solid #14181f;overflow:hidden;
}
.sc-cer-seg-fill{
  height:100%;width:0%;border-radius:99px;
  background:linear-gradient(90deg,#00b894,#ccf73a);transition:width .1s linear;
}

#lz-scenic-scope{
  position:fixed;inset:0;z-index:35;pointer-events:none;user-select:none;
  background:radial-gradient(circle at 50% 50%,transparent 38%,rgba(20,24,31,.42) 58%,rgba(20,24,31,.88) 78%);
}
#lz-scenic-scope[hidden]{display:none!important}
#lz-scenic-scope::before,
#lz-scenic-scope::after{
  content:'';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  pointer-events:none;
}
#lz-scenic-scope::before{
  width:min(64vh,64vw);height:min(64vh,64vw);border-radius:50%;
  border:2.5px solid #14181f;
  box-shadow:0 0 0 2px #ccf73a,inset 0 0 0 2px rgba(204,247,58,.45);
}
#lz-scenic-scope::after{
  width:28px;height:28px;border-radius:50%;
  border:2px solid #ccf73a;
  box-shadow:0 0 0 1.5px #14181f;
}

/* ===== 屏幕中央大号漫画风倒计时浮层 (#lz-rush-countdown) ===== */
#lz-rush-countdown{
  position:fixed;inset:0;z-index:44;display:grid;place-items:center;
  pointer-events:none;user-select:none;
}
#lz-rush-countdown[hidden]{display:none!important}
.rh-cd-inner{display:flex;flex-direction:column;align-items:center;gap:10px}
.rh-cd-num{
  font:italic 900 clamp(78px,12vw,126px)/1 var(--font-display);
  color:#ccf73a;-webkit-text-stroke:4px #14181f;
  text-shadow:8px 8px 0 #14181f;letter-spacing:.02em;
  animation:lzCdPop .42s cubic-bezier(.16,1.25,.35,1);
}
.rh-cd-num.go{color:#ffffff;-webkit-text-stroke:4px #14181f;text-shadow:8px 8px 0 #00b894}
.rh-cd-sub{
  padding:5px 14px;border-radius:99px;font-size:12.5px;font-weight:900;letter-spacing:.12em;
  background:#14181f;color:#ccf73a;border:2px solid #ccf73a;
  box-shadow:4px 4px 0 rgba(20,24,31,.25);
}
@keyframes lzCdPop{
  0%{opacity:0;transform:scale(1.55) rotate(-6deg)}
  60%{opacity:1;transform:scale(.94) rotate(2deg)}
  100%{opacity:1;transform:scale(1) rotate(0)}
}

/* ===== 柳江冲冲冲完赛结算弹窗 / 电视定格海报 (#lz-rush-result) ===== */
#lz-rush-result{
  position:fixed;inset:0;z-index:56;display:grid;place-items:center;padding:18px;
  font-family:var(--font-ui);color:#14181f;user-select:none;
  animation:lzToastIn .22s cubic-bezier(.2,.8,.2,1);
}
#lz-rush-result[hidden]{display:none!important}
.rr-backdrop{position:absolute;inset:0;background:rgba(20,24,31,.58);backdrop-filter:blur(6px)}
.rr-card{
  position:relative;z-index:1;width:min(560px,94vw);max-height:calc(100dvh - 16px);overflow-y:auto;box-sizing:border-box;
  padding:20px 22px 18px;border-radius:18px;
  background:#f4f6f9;border:2.5px solid #14181f;
  box-shadow:8px 8px 0 rgba(20,24,31,.26);
  display:flex;flex-direction:column;gap:12px;
}
.rr-card.poster{
  width:min(580px,94vw);max-height:calc(100dvh - 16px);overflow:hidden;
  padding:14px 18px 13px;gap:9px;
  box-shadow:8px 8px 0 rgba(20,24,31,.28),inset 0 4px 0 #ccf73a;
}
.rr-card.poster.elim{
  box-shadow:8px 8px 0 rgba(20,24,31,.28),inset 0 4px 0 #ff4d5a;
}
.rr-scroll-body{
  flex:1 1 auto;min-height:0;overflow-y:auto;
  display:flex;flex-direction:column;gap:8px;padding-right:2px;
}
.rr-card.poster .rr-head{padding-bottom:8px}
.rr-card.poster .rr-title{margin-top:4px;font-size:21px}
.rr-card.poster .rr-slogan-quote{margin-top:4px;padding:2px 8px;font-size:11.5px}
.rr-card.poster .rr-stat{padding:7px 8px}
.rr-card.poster .rr-stat b{margin-top:2px;font-size:17.5px}
.rr-card.poster .rr-award-card{padding:7px 10px}
.rr-card.poster .rr-award-ico{width:30px;height:30px;font-size:16px}
.rr-card.poster .rr-award-name{font-size:12.5px}
.rr-card.poster .rr-award-desc{font-size:10.5px}
.rr-card.poster .rr-splits-box{padding:8px 10px;gap:5px}
.rr-card.poster .rr-split-cell{padding:4px 3px;gap:1px}
.rr-card.poster .rr-lb-box{padding:8px 11px;gap:4px}
.rr-card.poster .rr-lb-row{padding:4px 8px;font-size:11.5px}
.rr-card.poster .rr-flag-row,.rr-card.poster .rr-rival-row{padding:6px 10px;font-size:11.5px}
.rr-card.poster .rr-btns.cols-3{
  flex:none;padding-top:8px;border-top:2px dashed rgba(20,24,31,.14);
}
.rr-tv-strip{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:5px 10px;border-radius:8px;
  background:#14181f;color:#ffffff;font:900 10.5px/1 var(--font-display);letter-spacing:.1em;
}
.rr-tv-rec{display:inline-flex;align-items:center;gap:5px;color:#ccf73a}
.rr-tv-rec i{width:7px;height:7px;border-radius:50%;background:#ff4d5a;display:inline-block}
.rr-head{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding-bottom:10px;border-bottom:2px dashed rgba(20,24,31,.18);
}
.rr-kicker{
  display:inline-block;padding:3px 8px;border-radius:5px;
  background:#14181f;color:#ccf73a;font:800 10px/1 var(--font-display);letter-spacing:.14em;
}
.rr-title{margin-top:6px;font:italic 900 24px/1.08 var(--font-display);color:#14181f}
.rr-slogan-quote{
  margin-top:5px;display:inline-block;padding:3px 9px;border-radius:7px;
  background:#ffffff;border:1.5px solid #14181f;
  font-size:12px;font-weight:900;color:#14181f;
}
.rr-slogan-quote[hidden]{display:none}
.rr-badges{display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex:none}
.rr-medal-badge{
  padding:6px 12px;border-radius:10px;font-size:13px;font-weight:900;
  background:#f59e0b;color:#14181f;border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.18);
}
.rr-medal-badge.silver{background:#e2e8f0;color:#14181f}
.rr-medal-badge.bronze{background:#fdba74;color:#14181f}
.rr-title-pill{
  padding:3px 8px;border-radius:6px;font-size:10.5px;font-weight:900;
  background:#14181f;color:#ccf73a;border:1.5px solid #14181f;
}
.rr-title-pill[hidden]{display:none}
.rr-new-best{
  padding:3px 8px;border-radius:6px;font:900 10.5px/1 var(--font-display);letter-spacing:.08em;
  background:#ccf73a;color:#14181f;border:1.5px solid #14181f;
}
.rr-new-best[hidden]{display:none}
.rr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
.rr-stat{
  padding:10px 9px;border-radius:12px;background:#ffffff;border:2px solid #14181f;
  text-align:center;box-shadow:3px 3px 0 rgba(20,24,31,.1);
}
.rr-stat small{display:block;font-size:10.5px;font-weight:800;color:#5b6675}
.rr-stat b{
  display:block;margin-top:4px;font:italic 900 19px/1.1 var(--font-display);
  color:#14181f;font-variant-numeric:tabular-nums;
}
.rr-stat em{display:block;margin-top:3px;font-style:normal;font-size:10px;font-weight:800;color:#e11d48}
.rr-stat.reward b{color:#00b894}
.rr-stat.reward em{color:#b45309}
.rr-awards-box{display:flex;flex-direction:column;gap:7px}
.rr-awards-box[hidden]{display:none}
.rr-award-card{
  display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;
  background:#ccf73a;color:#14181f;border:2px solid #14181f;
  box-shadow:4px 4px 0 #ff4d5a;
}
.rr-award-card.bell{background:#fef3c7;box-shadow:4px 4px 0 #f59e0b}
.rr-award-card.wuling{background:#e0f2fe;box-shadow:4px 4px 0 #2563eb}
.rr-award-ico{
  width:34px;height:34px;border-radius:9px;display:grid;place-items:center;flex:none;
  background:#14181f;color:#ccf73a;font-size:18px;
}
.rr-award-body{display:flex;flex-direction:column;gap:2px;min-width:0}
.rr-award-kicker{font:900 9.5px/1 var(--font-display);letter-spacing:.1em;color:#e11d48}
.rr-award-card.bell .rr-award-kicker{color:#b45309}
.rr-award-card.wuling .rr-award-kicker{color:#1d4ed8}
.rr-award-name{font-size:13.5px;font-weight:900;color:#14181f;line-height:1.25}
.rr-award-desc{font-size:11px;font-weight:700;color:#334155}
.rr-splits-box{
  padding:10px 12px;border-radius:12px;background:#ffffff;border:2px solid #14181f;
  display:flex;flex-direction:column;gap:7px;
}
.rr-splits-box[hidden]{display:none}
.rr-splits-grid{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(62px,1fr));gap:5px;
}
.rr-split-cell{
  display:flex;flex-direction:column;align-items:center;gap:2px;
  padding:6px 4px;border-radius:8px;background:#f4f6f9;border:1.5px solid rgba(20,24,31,.2);
  text-align:center;
}
.rr-split-cell.done{background:#ecfdf5;border-color:#00b894}
.rr-split-cell.stop{background:#fff1f2;border-color:#ff4d5a}
.rr-split-ico{font-size:13px;line-height:1}
.rr-split-name{font-size:9.5px;font-weight:900;color:#14181f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.rr-split-sec{font:italic 900 11px/1.1 var(--font-display);color:#14181f;font-variant-numeric:tabular-nums}
.rr-split-delta{font-size:9px;font-weight:900;font-variant-numeric:tabular-nums}
.rr-split-delta.fast{color:#059669}
.rr-split-delta.slow{color:#e11d48}
.rr-lb-box{
  padding:11px 13px;border-radius:13px;background:#ffffff;border:2px solid #14181f;
  display:flex;flex-direction:column;gap:6px;
}
.rr-lb-host{display:block}
.rr-lb-host[hidden]{display:none}
.rr-lb-hd{
  display:flex;align-items:center;justify-content:space-between;
  font-size:11.5px;font-weight:900;color:#5b6675;letter-spacing:.06em;
}
.rr-lb-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:5.5px 9px;border-radius:8px;background:#f4f6f9;
  font-size:12px;font-weight:800;color:#14181f;
}
.rr-lb-row.me{
  background:#ccf73a;color:#14181f;border:1.8px solid #14181f;
  box-shadow:2px 2px 0 rgba(20,24,31,.15);
}
.rr-lb-l{display:flex;align-items:center;gap:8px}
.rr-lb-rank{
  width:20px;height:20px;border-radius:6px;display:grid;place-items:center;
  background:#14181f;color:#ffffff;font:900 10.5px/1 var(--font-display);
}
.rr-lb-row.me .rr-lb-rank{background:#14181f;color:#ccf73a}
.rr-lb-time{font:italic 900 13px/1 var(--font-display);font-variant-numeric:tabular-nums}
.rr-btns{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.rr-btns.cols-3{grid-template-columns:1.1fr 1.15fr .85fr}
@media (max-width:520px){.rr-btns.cols-3{grid-template-columns:1fr}}
.rr-btn{
  all:unset;cursor:pointer;text-align:center;padding:10px 12px;border-radius:11px;
  font-size:13px;font-weight:900;background:#ffffff;color:#14181f;
  border:2px solid #14181f;box-shadow:3px 3px 0 rgba(20,24,31,.14);
  transition:transform .12s,background .12s;
}
.rr-btn:hover{transform:translateY(-1px);background:#e6eaf0}
.rr-btn.primary{background:#ccf73a;color:#14181f;box-shadow:4px 4px 0 rgba(20,24,31,.2)}
.rr-btn.primary:hover{background:#dbff5c}
.rr-btn.apt{background:#14181f;color:#ccf73a;box-shadow:3px 3px 0 rgba(20,24,31,.22)}
.rr-btn.apt:hover{background:#232a36}
.rr-btn.apt.highlight{background:#f59e0b;color:#14181f;box-shadow:4px 4px 0 #14181f}
.rr-btn.apt.highlight:hover{background:#fbbf24}
.rr-medal-badge.elim{background:#ff4d5a;color:#ffffff}
.rr-fridge-banner{
  padding:11px 14px;border-radius:13px;
  background:#ccf73a;color:#14181f;border:2.5px solid #14181f;
  box-shadow:4px 4px 0 #ff4d5a;
  display:flex;flex-direction:column;gap:4px;
}
.rr-fridge-banner[hidden]{display:none}
.rr-fridge-kicker{
  display:inline-flex;align-items:center;align-self:flex-start;
  padding:2.5px 8px;border-radius:5px;
  background:#ff4d5a;color:#ffffff;font:900 10px/1 var(--font-display);letter-spacing:.1em;
}
.rr-fridge-title{font-size:13.5px;font-weight:900;color:#14181f;line-height:1.35}
.rr-meta-strip{
  display:flex;flex-direction:column;gap:6px;
}
.rr-flag-row,.rr-rival-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:7.5px 11px;border-radius:10px;background:#ffffff;border:1.8px solid #14181f;
  font-size:12px;font-weight:800;color:#14181f;
}
.rr-flag-row small,.rr-rival-row small{color:#5b6675;font-weight:800;flex:none}
.rr-rival-win{
  padding:2px 8px;border-radius:6px;font-size:11px;font-weight:900;
  background:#ccf73a;color:#14181f;border:1.5px solid #14181f;white-space:nowrap;
}
.rr-rival-lose{
  padding:2px 8px;border-radius:6px;font-size:11px;font-weight:900;
  background:#ff4d5a;color:#ffffff;border:1.5px solid #14181f;white-space:nowrap;
}
.rr-ghost-pill{
  padding:2px 8px;border-radius:6px;font-size:11px;font-weight:900;
  background:#ecfccb;color:#365314;border:1.5px solid #65a30d;white-space:nowrap;
}
.rr-ghost-pill.slower{background:#f1f5f9;color:#475569;border-color:#94a3b8}

/* ===== 顶中冲关赛道/模式徽章 ===== */
.rh-tags{display:flex;align-items:center;gap:4px}
.rh-lane-badge,.rh-mode-badge{
  padding:2px 6px;border-radius:5px;font-size:9.5px;font-weight:900;
  border:1.5px solid #14181f;white-space:nowrap;
}
.rh-lane-badge.male{background:#2563eb;color:#ffffff}
.rh-lane-badge.female{background:#ec4899;color:#ffffff}
.rh-mode-badge.tv{background:#ff4d5a;color:#ffffff}
.rh-mode-badge.practice{background:#00b894;color:#ffffff}

/* ===== 赛前电视综艺报名弹窗 (#lz-rush-setup，Neo-Anime Minimal v2) ===== */
#lz-rush-setup{
  position:fixed;inset:0;z-index:56;display:grid;place-items:center;padding:18px;
  font-family:var(--font-ui);color:#14181f;user-select:none;
  animation:lzToastIn .22s cubic-bezier(.2,.8,.2,1);
}
#lz-rush-setup[hidden]{display:none!important}
.rs-shell{
  position:relative;z-index:1;width:min(540px,92vw);max-height:calc(100dvh - 16px);overflow-y:auto;box-sizing:border-box;
  padding:18px 20px 18px;border-radius:18px;
  background:#f4f6f9;border:2.5px solid #14181f;
  box-shadow:8px 8px 0 rgba(20,24,31,.24),inset 0 4px 0 #ccf73a;
  display:flex;flex-direction:column;gap:12px;
}
@media (max-height:560px) and (orientation:landscape){
  #lz-rush-setup,#lz-rush-result{padding:8px}
  .rs-shell,.rr-card,.rr-card.poster{padding:10px 14px;gap:7px;border-radius:14px}
  .rs-title,.rr-title{font-size:18px;margin-top:3px}
  .rs-head,.rr-head{padding-bottom:6px}
}
.rs-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:10px;
  padding-bottom:10px;border-bottom:2px solid rgba(20,24,31,.1);
}
.rs-head-actions{display:flex;align-items:center;gap:8px;flex:none}
.rs-help-btn{
  all:unset;cursor:pointer;width:30px;height:30px;border-radius:9px;
  display:inline-flex;align-items:center;justify-content:center;
  background:#ffffff;color:#14181f;border:2px solid #14181f;
  font:900 14px/1 var(--font-display);box-shadow:2px 2px 0 #14181f;
  transition:transform .12s,background .12s;
}
.rs-help-btn:hover{background:#ccf73a;transform:translateY(-1px)}
.rs-adv{
  border-radius:12px;background:#ffffff;border:2px solid #14181f;
  padding:8px 12px;
}
.rs-adv summary{
  cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;
  font-size:12px;font-weight:900;color:#14181f;user-select:none;
}
.rs-adv summary::-webkit-details-marker{display:none}
.rs-adv summary::after{content:"+";font-size:15px;font-weight:900;color:#5b6675}
.rs-adv[open] summary::after{content:"-"}
.rs-adv-body{display:flex;flex-direction:column;gap:10px;margin-top:10px;padding-top:10px;border-top:1.5px solid rgba(20,24,31,.1)}
.rs-kicker{
  display:inline-block;padding:3px 9px;border-radius:5px;
  background:#14181f;color:#ccf73a;font:900 10px/1 var(--font-display);letter-spacing:.14em;
}
.rs-title{margin-top:6px;font:italic 900 25px/1.05 var(--font-display);color:#14181f}
.rs-sub{margin-top:4px;font-size:12px;font-weight:700;color:#5b6675}
.rs-sec-lbl{
  font-size:11.5px;font-weight:900;letter-spacing:.06em;color:#14181f;
  margin-bottom:7px;display:flex;align-items:center;justify-content:space-between;gap:8px;
}
.rs-sec-lbl span{color:#5b6675;font-weight:700;font-size:11px}
.rs-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media (max-width:540px){.rs-grid-2{grid-template-columns:1fr}}
.rs-choice{
  all:unset;cursor:pointer;display:flex;flex-direction:column;gap:6px;
  padding:11px 13px;border-radius:13px;background:#ffffff;
  border:2px solid #14181f;box-shadow:3px 3px 0 rgba(20,24,31,.12);
  transition:transform .13s,box-shadow .13s,background .13s;
}
.rs-choice:hover{transform:translateY(-1px);box-shadow:4px 4px 0 rgba(20,24,31,.2)}
.rs-choice-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.rs-choice-top b{font-size:14px;font-weight:900;color:#14181f}
.rs-choice-tag{
  padding:2.5px 7px;border-radius:6px;font-size:10px;font-weight:900;
  border:1.5px solid #14181f;white-space:nowrap;
}
.rs-choice-tag.male{background:#2563eb;color:#ffffff}
.rs-choice-tag.female{background:#ec4899;color:#ffffff}
.rs-choice-tag.tv{background:#ff4d5a;color:#ffffff}
.rs-choice-tag.practice{background:#00b894;color:#ffffff}
.rs-choice-specs{display:flex;flex-wrap:wrap;gap:4px}
.rs-spec-chip{
  padding:2px 6px;border-radius:5px;font-size:10px;font-weight:900;
  background:#f4f6f9;color:#14181f;border:1.2px solid rgba(20,24,31,.25);
}
.rs-spec-chip.gold{background:#fef3c7;color:#92400e;border-color:#f59e0b}
.rs-choice.active .rs-spec-chip{background:rgba(255,255,255,.88);border-color:#14181f}
.rs-choice small{font-size:11.5px;font-weight:600;color:#5b6675;line-height:1.42}
.rs-choice.active{
  background:#ccf73a;border-color:#14181f;
  box-shadow:4px 4px 0 #14181f;transform:translateY(-1px);
}
.rs-choice.active small{color:#14181f}
.rs-ghost-row{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:10px 13px;border-radius:12px;background:#ffffff;border:2px solid #14181f;
}
.rs-ghost-info{display:flex;flex-direction:column;gap:2px}
.rs-ghost-info b{font-size:12.5px;font-weight:900;color:#14181f}
.rs-ghost-info small{font-size:11px;font-weight:600;color:#5b6675}
.rs-toggle-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px;flex:none;
  padding:6px 11px;border-radius:99px;font-size:11.5px;font-weight:900;
  background:#e6eaf0;color:#5b6675;border:2px solid #14181f;
  transition:background .15s,color .15s,box-shadow .15s;
}
.rs-toggle-btn i{
  width:10px;height:10px;border-radius:50%;background:#94a3b8;border:1.5px solid #14181f;
  transition:background .15s,box-shadow .15s;
}
.rs-toggle-btn.on{background:#14181f;color:#ccf73a;box-shadow:2px 2px 0 #ccf73a}
.rs-toggle-btn.on i{background:#ccf73a;box-shadow:0 0 8px #ccf73a}
.rs-slogans{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:8px}
.rs-slogan-chip{
  all:unset;cursor:pointer;padding:6px 10px;border-radius:9px;
  font-size:11.5px;font-weight:800;background:#ffffff;color:#14181f;
  border:1.8px solid #14181f;transition:background .12s,transform .12s;
}
.rs-slogan-chip:hover{background:#e6eaf0;transform:translateY(-1px)}
.rs-slogan-chip.active{background:#14181f;color:#ccf73a;box-shadow:2px 2px 0 #ccf73a}
.rs-input{
  width:100%;box-sizing:border-box;padding:9px 12px;border-radius:10px;
  background:#ffffff;color:#14181f;border:2px solid #14181f;
  font:700 13px/1.2 var(--font-ui);outline:none;
}
.rs-input:focus{border-color:#00b894;box-shadow:3px 3px 0 #ccf73a}
.rs-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:2px}
.rs-cancel{
  all:unset;cursor:pointer;padding:10px 16px;border-radius:11px;
  font-size:13px;font-weight:800;background:#ffffff;color:#14181f;
  border:2px solid #14181f;
}
.rs-cancel:hover{background:#e6eaf0}
.rs-go{
  all:unset;cursor:pointer;flex:1;text-align:center;padding:12px 22px;border-radius:12px;
  font-size:15px;font-weight:900;letter-spacing:.04em;
  background:#ccf73a;color:#14181f;border:2.5px solid #14181f;
  box-shadow:4px 4px 0 #14181f;transition:transform .12s,background .12s;
}
.rs-go:hover{background:#dbff5c;transform:translateY(-1px)}

/* ===== 双主持人直播解说条 (#lz-rush-commentary，底部电视字幕带) ===== */
#lz-rush-commentary{
  position:fixed;left:50%;bottom:106px;transform:translateX(-50%) translateY(10px);z-index:35;
  display:flex;align-items:center;gap:10px;max-width:min(620px,90vw);
  padding:8px 16px 8px 10px;border-radius:13px;
  background:rgba(255,255,255,.97);color:#14181f;
  border:2.5px solid #14181f;box-shadow:4px 4px 0 #ccf73a;
  font-family:var(--font-ui);pointer-events:none;user-select:none;
  opacity:0;transition:opacity .2s ease,transform .22s cubic-bezier(.2,.8,.2,1);
}
#lz-rush-commentary.show{opacity:1;transform:translateX(-50%) translateY(0)}
#lz-rush-commentary[hidden]{display:none!important}
#lz-rush-commentary.host-afei{box-shadow:4px 4px 0 #2563eb}
#lz-rush-commentary.host-luojie{box-shadow:4px 4px 0 #ec4899}
.rcm-speaker{
  flex:none;display:inline-flex;align-items:center;gap:5px;
  padding:4px 10px;border-radius:7px;transform:skewX(-8deg);
  background:#14181f;color:#ccf73a;font-size:11.5px;font-weight:900;letter-spacing:.04em;
}
.rcm-speaker.host-afei{background:#2563eb;color:#ffffff}
.rcm-speaker.host-luojie{background:#ec4899;color:#ffffff}
.rcm-speaker span{display:inline-block;transform:skewX(8deg)}
.rcm-role{
  font-size:9px;font-weight:900;padding:1px 4px;border-radius:4px;
  background:rgba(255,255,255,.22);color:#ffffff;letter-spacing:.06em;
}
.rcm-text{font-size:13px;font-weight:800;color:#14181f;line-height:1.35}

/* ===== 单键情境动作胶囊 (#lz-rush-context-hint) ===== */
#lz-rush-context-hint{
  position:fixed;left:50%;bottom:164px;transform:translateX(-50%) translateY(8px);z-index:37;
  display:inline-flex;align-items:center;gap:8px;
  padding:7px 14px 7px 9px;border-radius:99px;
  background:#14181f;color:#ffffff;
  border:2.5px solid #ccf73a;box-shadow:4px 4px 0 rgba(20,24,31,.32);
  font-family:var(--font-ui);user-select:none;pointer-events:auto;cursor:pointer;
  opacity:0;transition:opacity .16s ease,transform .18s cubic-bezier(.2,.8,.2,1);
}
#lz-rush-context-hint.show{opacity:1;transform:translateX(-50%) translateY(0)}
#lz-rush-context-hint[hidden]{display:none!important}
.rch-key{
  display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:24px;
  padding:0 7px;border-radius:7px;
  background:#ccf73a;color:#14181f;border:1.5px solid #14181f;
  font:900 12px/1 var(--font-display);letter-spacing:.04em;
  box-shadow:0 2px 0 #7ca300;
}
.rch-label{font-size:13px;font-weight:900;letter-spacing:.03em;color:#ffffff;white-space:nowrap}

/* ===== 综艺漫画浮字 (#lz-rush-callout) ===== */
#lz-rush-callout{
  position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:42;
  pointer-events:none;user-select:none;text-align:center;
}
#lz-rush-callout[hidden]{display:none!important}
.rco-text{
  display:inline-block;padding:6px 18px;border-radius:12px;
  font:italic 900 clamp(26px,4.2vw,42px)/1.08 var(--font-display);
  letter-spacing:.03em;color:#ccf73a;
  -webkit-text-stroke:2.5px #14181f;
  text-shadow:5px 5px 0 #14181f;
  transform:skewX(-8deg);
  animation:lzCalloutPop 1.65s cubic-bezier(.16,1.25,.35,1) forwards;
}
.rco-text.accent-gold{color:#fde047}
.rco-text.accent-cyan{color:#38bdf8}
.rco-text.accent-pink{color:#f472b6}
.rco-text.accent-red{color:#ff4d5a}
@keyframes lzCalloutPop{
  0%{opacity:0;transform:skewX(-8deg) scale(.45) translateY(22px)}
  16%{opacity:1;transform:skewX(-8deg) scale(1.12) translateY(-4px)}
  28%{opacity:1;transform:skewX(-8deg) scale(1) translateY(0)}
  78%{opacity:1;transform:skewX(-8deg) scale(1) translateY(-6px)}
  100%{opacity:0;transform:skewX(-8deg) scale(.92) translateY(-22px)}
}

/* ===== 彩色滚动观众弹幕层 (#lz-rush-danmaku，位于顶部直播条下方安全区) ===== */
#lz-rush-danmaku{
  position:fixed;left:0;right:0;top:max(136px,18.5%);height:19%;z-index:33;
  pointer-events:none;overflow:hidden;user-select:none;
}
#lz-rush-danmaku[hidden]{display:none!important}
.rdm-item{
  position:absolute;left:100%;white-space:nowrap;
  padding:4px 11px;border-radius:99px;
  background:rgba(255,255,255,.92);border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.22);
  font:900 13px/1.15 var(--font-ui);color:#14181f;
  will-change:transform;
  animation:lzDanmakuSlide var(--dm-dur,8.5s) linear forwards;
}
@keyframes lzDanmakuSlide{
  from{transform:translateX(0)}
  to{transform:translateX(calc(-100vw - 100% - 80px))}
}

/* ===== 挑战结算小票弹窗 (#lz-receipt-modal) ===== */
#lz-receipt-modal{
  position:fixed;inset:0;z-index:57;display:grid;place-items:center;padding:20px;
  font-family:var(--font-ui);color:#14181f;user-select:none;
  animation:lzToastIn .22s cubic-bezier(.2,.8,.2,1);
}
#lz-receipt-modal[hidden]{display:none!important}
.rc-backdrop{position:absolute;inset:0;background:rgba(20,24,31,.48);backdrop-filter:blur(6px)}
.rc-card{
  position:relative;z-index:1;width:min(420px,92vw);
  padding:22px 22px 18px;border-radius:16px;
  background:#ffffff;border:2.5px solid #14181f;
  box-shadow:7px 7px 0 rgba(20,24,31,.18);
  display:flex;flex-direction:column;gap:12px;
}
.rc-head{text-align:left;padding-bottom:10px;border-bottom:1.5px dashed rgba(20,24,31,.18)}
.rc-kicker{font:800 10.5px/1 var(--font-display);letter-spacing:.16em;color:#5b6675}
.rc-title{margin-top:4px;font-size:20px;font-weight:900;color:#14181f}
.rc-route{margin-top:3px;font-size:12px;font-weight:600;color:#5b6675}
.rc-rating{
  display:inline-block;margin-top:7px;padding:3px 9px;border-radius:99px;
  background:#fff6e0;border:1.5px solid #f59e0b;
  font-size:12px;font-weight:900;color:#b45309;
}
.rc-items{display:flex;flex-direction:column;gap:8px;padding:4px 0}
.rc-row{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#5b6675;font-variant-numeric:tabular-nums}
.rc-row b{font-weight:800;color:#14181f}
.rc-row.neg{color:#ff4d5a}
.rc-row.neg b{color:#ff4d5a}
.rc-total{
  display:flex;align-items:baseline;justify-content:space-between;
  padding-top:11px;border-top:2px solid #14181f;
}
.rc-total span{font-size:14px;font-weight:900;color:#14181f}
.rc-total b{font:italic 900 28px/1 var(--font-display);color:#00b894;font-variant-numeric:tabular-nums}
.rc-meta{display:flex;justify-content:space-between;font-size:11.5px;font-weight:700;color:#677384}
.rc-btns{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.rc-btn{
  all:unset;cursor:pointer;text-align:center;padding:10px 12px;border-radius:10px;
  font-size:13px;font-weight:800;background:#eef2f6;border:2px solid transparent;color:#14181f;
  transition:all .13s;
}
.rc-btn:hover{border-color:#14181f}
.rc-btn.primary{background:#ccf73a;color:#14181f;border:2px solid #14181f;font-weight:900;box-shadow:3px 3px 0 rgba(20,24,31,.14)}
.rc-btn.primary:hover{background:#d9ff54}

/* ===== Esc 暂停设置菜单 (#game-menu，云白轻潮体系) ===== */
#game-menu.lz-overlay{
  position:fixed;inset:0;z-index:50;
  display:grid;grid-template-rows:auto minmax(0,1fr) auto;
  padding:clamp(18px,3vh,34px) clamp(20px,4vw,56px);gap:16px;
  background:rgba(244,246,249,.94);
  backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
  color:#14181f;font-family:var(--font-ui);user-select:none;
}
#game-menu[hidden]{display:none!important}
.gm-top-wrap{display:flex;flex-direction:column;gap:10px}
.gm-rush-exit-banner{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding:12px 16px;border-radius:14px;
  background:#fff1f2;border:2.5px solid #ef4444;
  box-shadow:4px 4px 0 rgba(239,68,68,.24);
}
.gm-rush-exit-banner[hidden]{display:none!important}
.gm-rush-exit-info{display:flex;flex-direction:column;gap:3px;min-width:0}
.gm-rush-exit-tag{
  display:inline-flex;align-items:center;align-self:flex-start;
  padding:2.5px 8px;border-radius:6px;
  background:#ef4444;color:#ffffff;font:900 10.5px/1.1 var(--font-display);letter-spacing:.08em;
}
.gm-rush-exit-info b{font-size:15px;font-weight:900;color:#14181f}
.gm-rush-exit-info small{font-size:12px;font-weight:700;color:#475569}
.gm-rush-exit-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex-shrink:0}
.gm-rush-exit-btn{
  all:unset;box-sizing:border-box;cursor:pointer;flex-shrink:0;
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  min-height:44px;padding:10px 20px;border-radius:11px;
  background:#ef4444;color:#ffffff;border:2.5px solid #14181f;
  box-shadow:4px 4px 0 #14181f;font-size:14.5px;font-weight:900;letter-spacing:.02em;
  transition:transform .12s ease,background .12s ease,box-shadow .12s ease;
}
.gm-rush-exit-btn:hover{background:#dc2626;transform:translate(-1px,-1px);box-shadow:5px 5px 0 #14181f}
.gm-rush-exit-btn:active{transform:translate(1px,1px);box-shadow:2px 2px 0 #14181f}
.gm-rush-exit-btn.shore{background:#10b981;color:#ffffff}
.gm-rush-exit-btn.shore:hover{background:#059669}

.gm-header{
  display:flex;align-items:flex-end;justify-content:space-between;gap:16px;
  padding-bottom:12px;border-bottom:2px solid #14181f;
}
.gm-kicker{
  display:inline-block;padding:3px 9px;border-radius:5px;
  background:#14181f;color:#ccf73a;font:800 10.5px/1 var(--font-display);letter-spacing:.16em;
}
.gm-title{margin-top:6px;font:italic 900 32px/1 var(--font-display);color:#14181f}
.gm-close{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;
  padding:8px 15px;border-radius:10px;background:#ffffff;border:2px solid #14181f;
  font-size:13px;font-weight:800;color:#14181f;box-shadow:3px 3px 0 rgba(20,24,31,.14);
}
.gm-close:hover{background:#14181f;color:#ccf73a}
.gm-close kbd{padding:2px 6px;border-radius:5px;background:#eef2f6;color:#14181f;font:900 11px/1 var(--font-ui)}

.gm-body{display:grid;grid-template-columns:180px minmax(0,1fr) 270px;gap:18px;min-height:0}
.gm-tabs{display:flex;flex-direction:column;gap:8px}
.gm-tab{
  all:unset;cursor:pointer;display:flex;align-items:center;gap:10px;
  padding:11px 14px;border-radius:11px;font-size:13.5px;font-weight:800;
  background:#ffffff;border:2px solid rgba(20,24,31,.14);color:#5b6675;
  transition:all .14s;
}
.gm-tab span{font:900 12px/1 var(--font-display);opacity:.65}
.gm-tab:hover{border-color:#14181f;color:#14181f}
.gm-tab.active{background:#14181f;color:#ccf73a;border-color:#14181f;box-shadow:4px 4px 0 #ccf73a}

.gm-panel,.gm-aside{
  background:#ffffff;border:2px solid #14181f;border-radius:16px;
  padding:18px 20px;overflow-y:auto;box-shadow:5px 5px 0 rgba(20,24,31,.1);
  display:flex;flex-direction:column;gap:12px;
}
.gm-pane[hidden]{display:none}
.gm-sec-title{
  font:900 11.5px/1 var(--font-display);letter-spacing:.14em;color:#00b894;
  text-transform:uppercase;margin-bottom:4px;
}
.gm-act-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media (max-width:560px){.gm-act-grid{grid-template-columns:1fr}}
.gm-act-btn[hidden],.wmap-tab[hidden]{display:none!important}
.gm-act-btn{
  all:unset;cursor:pointer;padding:13px 14px;border-radius:11px;
  background:#f4f6f9;border:2px solid rgba(20,24,31,.14);
  display:flex;flex-direction:column;gap:4px;transition:all .14s;
}
.gm-act-btn:hover{background:#ffffff;border-color:#14181f;box-shadow:3px 3px 0 #ccf73a;transform:translateY(-1px)}
.gm-act-btn b{font-size:14px;font-weight:900;color:#14181f;display:inline-flex;align-items:center;gap:6px}
.gm-act-btn b svg{width:18px;height:18px;flex:none;display:block}
.gm-act-btn small{font-size:11.5px;font-weight:600;color:#5b6675}
.gm-mail-pill{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:18px;height:18px;padding:0 5px;border-radius:999px;
  background:var(--lz-coral,#ff4d5a);color:#ffffff;
  border:1.5px solid #14181f;font:900 10px/1 var(--font-ui);font-variant-numeric:tabular-nums;
}
.gm-mail-pill[hidden]{display:none!important}

/* ===== Esc 菜单内「龙城市民身价资产」卡片 (Neo-Pop) ===== */
.gm-asset-card{
  margin-bottom:14px;border-radius:14px;overflow:hidden;
  background:var(--lz-white,#ffffff);border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 var(--lz-ink,#14181f);
}
.gm-asset-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:9px 14px;background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.gm-asset-kicker{
  display:inline-flex;align-items:center;gap:6px;
  font:900 12.5px/1 var(--font-ui);letter-spacing:.03em;color:var(--lz-white,#ffffff);
}
.gm-asset-kicker svg{width:15px;height:15px;color:var(--lz-lime,#ccf73a);flex:none}
.gm-asset-badges{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.gm-asset-lv{
  padding:3px 9px;border-radius:7px;
  background:rgba(0,184,148,.22);border:1.5px solid var(--lz-jade,#00b894);
  color:#8ffce0;font:900 11px/1 var(--font-ui);font-variant-numeric:tabular-nums;
}
.gm-asset-tier{
  padding:3.5px 10px;border-radius:999px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);font:900 11.5px/1 var(--font-ui);
}
.gm-asset-body{
  padding:12px 14px;display:flex;flex-direction:column;gap:10px;
  background:radial-gradient(ellipse 65% 45% at 88% 0%,rgba(204,247,58,.18),transparent 65%),var(--lz-white,#ffffff);
}
.gm-asset-main{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
}
.gm-asset-total-box small{
  display:block;font:700 11px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675);margin-bottom:3px;
}
.gm-asset-total{
  display:block;font:italic 900 30px/.95 var(--font-display);color:var(--lz-ink,#14181f);
  font-variant-numeric:tabular-nums;letter-spacing:.01em;
}
.gm-asset-parts{
  display:grid;grid-template-columns:repeat(3,minmax(88px,1fr));gap:7px;flex:1;max-width:410px;
}
.gm-asset-part{
  padding:7px 10px;border-radius:10px;
  background:var(--lz-bg,#f4f6f9);border:1.5px solid var(--lz-ink,#14181f);
}
.gm-asset-part span{display:block;font:700 10.5px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675);margin-bottom:2px}
.gm-asset-part b{display:block;font:900 14px/1.1 var(--font-display);color:var(--lz-ink,#14181f);font-variant-numeric:tabular-nums}
.gm-asset-prog{
  padding:8px 11px;border-radius:10px;
  background:var(--lz-surface-soft,#eef2f7);border:1.5px solid var(--lz-border-soft,#cbd5e1);
}
.gm-asset-prog-row{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font:800 11.5px/1.2 var(--font-ui);color:var(--lz-ink,#14181f);
  font-variant-numeric:tabular-nums;
}
.gm-asset-track{
  height:9px;margin-top:6px;border-radius:999px;overflow:hidden;
  background:var(--lz-white,#ffffff);border:1.5px solid var(--lz-ink,#14181f);
}
.gm-asset-fill{
  height:100%;background:var(--lz-lime,#ccf73a);border-right:1.5px solid var(--lz-ink,#14181f);
  transition:width .2s ease;
}

.gm-account-card{
  margin-top:8px;padding:14px 16px;border-radius:12px;
  background:#f4f6f9;border:2px solid #14181f;
  display:flex;flex-direction:column;gap:10px;
}
.gm-account-card[hidden]{display:none}
.gm-acc-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.gm-acc-user{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;font-weight:900;color:#14181f}
.gm-acc-user span{color:#00b894}
.gm-author-badge{
  display:inline-flex;align-items:center;padding:2px 8px;border-radius:99px;
  font-size:10.5px;font-weight:900;background:#ccf73a;border:1.5px solid #14181f;color:#14181f;
}
.gm-author-badge[hidden]{display:none}
.gm-acc-id{
  font-family:"SF Mono",ui-monospace,monospace;font-size:11.5px;font-weight:800;
  padding:3px 9px;border-radius:99px;background:#14181f;color:#ccf73a;
}
.gm-invite-bar{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:8px 11px;border-radius:9px;background:#ffffff;border:1.5px dashed #14181f;
}
.gm-invite-bar[hidden]{display:none}
.gm-invite-txt{font-size:12px;font-weight:700;color:#14181f}
.gm-invite-txt b{font-family:"SF Mono",ui-monospace,monospace;font-size:13px;color:#00b894;margin:0 4px}
.gm-invite-txt small{color:#5b6675;font-size:11px}
.gm-copy-btn{
  all:unset;cursor:pointer;padding:5px 11px;border-radius:7px;
  background:#14181f;color:#ccf73a;font-size:11.5px;font-weight:900;
}
.gm-copy-btn:hover{background:#ccf73a;color:#14181f}
.gm-rename-bar{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:8px 11px;border-radius:9px;background:#f7fee0;border:1.8px solid #14181f;
}
.gm-rename-bar[hidden]{display:none}
.gm-rename-txt{font-size:12px;font-weight:800;color:#14181f}
.gm-rename-txt small{display:block;color:#475569;font-size:11px;font-weight:600;margin-top:2px}
.gm-rename-btn{
  all:unset;cursor:pointer;padding:6px 12px;border-radius:7px;
  background:#ccf73a;color:#14181f;border:1.8px solid #14181f;
  font-size:11.5px;font-weight:900;box-shadow:2px 2px 0 #14181f;
}
.gm-rename-btn:hover{background:#d9ff59}
.gm-secq-bar{
  display:flex;flex-direction:column;gap:8px;
  padding:8px 11px;border-radius:9px;background:#f8fafc;border:1.5px solid #cbd5e1;
}
.gm-secq-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
}
.gm-secq-txt{font-size:12px;font-weight:700;color:#14181f;min-width:0;flex:1 1 160px}
.gm-secq-txt b{color:#00a383}
.gm-secq-txt b.unset{color:#d97706}
.gm-secq-txt small{display:block;color:#5b6675;font-size:11px;font-weight:600;margin-top:2px;word-break:break-word}
.gm-secq-btn{
  all:unset;box-sizing:border-box;cursor:pointer;padding:5px 11px;border-radius:7px;
  background:#ffffff;color:#14181f;border:1.5px solid #14181f;
  font-size:11.5px;font-weight:900;white-space:nowrap;flex-shrink:0;text-align:center;
}
.gm-secq-btn:hover{background:#ccf73a}
.gm-secq-form{
  display:flex;flex-direction:column;gap:7px;padding-top:6px;border-top:1px dashed #cbd5e1;
}
.gm-secq-form[hidden]{display:none}
.gm-secq-inp,.gm-secq-sel{
  width:100%;max-width:100%;box-sizing:border-box;padding:7px 9px;border-radius:7px;
  border:1.5px solid #94a3b8;background:#ffffff;color:#14181f;
  font-size:12px;font-weight:600;font-family:inherit;
}
.gm-secq-inp:focus,.gm-secq-sel:focus{outline:none;border-color:#14181f}
.gm-secq-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gm-secq-err{font-size:11.5px;font-weight:800;color:#be123c}
.gm-secq-err[hidden]{display:none}
.gm-logout-btn{
  all:unset;cursor:pointer;align-self:flex-start;
  padding:6px 12px;border-radius:8px;font-size:12px;font-weight:800;
  color:#ff4d5a;background:#fff0f1;border:1.5px solid #ff4d5a;
}
.gm-logout-btn:hover{background:#ff4d5a;color:#ffffff}

.gm-setting-row{
  display:flex;align-items:center;justify-content:space-between;gap:14px;
  padding:11px 14px;border-radius:10px;background:#f4f6f9;border:1.5px solid rgba(20,24,31,.12);
  font-size:13px;font-weight:800;color:#14181f;
}
.gm-seg-row{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.gm-seg-row button{
  all:unset;cursor:pointer;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:800;
  background:#ffffff;border:1.5px solid rgba(20,24,31,.2);color:#5b6675;white-space:nowrap;text-align:center;
}
.gm-seg-row button.active{background:#14181f;color:#ccf73a;border-color:#14181f}
.gm-weather-row{display:grid;grid-template-columns:repeat(3,minmax(72px,auto));gap:6px;max-width:100%}
.gm-weather-row button{padding:6px 10px}
.gm-fov-ctrl{display:flex;align-items:center;gap:10px;min-width:190px}
.gm-fov-ctrl input{flex:1;accent-color:#14181f;cursor:pointer}
.gm-fov-ctrl b{min-width:38px;text-align:right;font-variant-numeric:tabular-nums;color:#00b894}

.gm-keys-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.gm-key-row{
  display:flex;align-items:center;gap:10px;padding:8px 11px;border-radius:9px;
  background:#f4f6f9;border:1.5px solid rgba(20,24,31,.1);font-size:12px;font-weight:700;color:#14181f;
}
.gm-key-row kbd{
  flex:none;min-width:36px;padding:3px 7px;border-radius:6px;text-align:center;
  background:#14181f;color:#ccf73a;font:900 10.5px/1 var(--font-ui);
}

.gm-stat-card{
  padding:11px 13px;border-radius:11px;background:#f4f6f9;border:1.5px solid rgba(20,24,31,.12);
}
.gm-stat-card small{display:block;font:800 10px/1 var(--font-display);letter-spacing:.12em;color:#5b6675}
.gm-stat-card b{display:block;margin-top:5px;font-size:14px;font-weight:900;color:#14181f;font-variant-numeric:tabular-nums}
.gm-stat-card b em{font-style:normal;color:#00b894}

.gm-footer{display:flex;align-items:center;justify-content:flex-end;gap:10px}
.gm-resume{
  all:unset;cursor:pointer;padding:11px 24px;border-radius:11px;
  background:#ccf73a;color:#14181f;border:2px solid #14181f;
  font-size:14px;font-weight:900;box-shadow:4px 4px 0 rgba(20,24,31,.16);
}
.gm-resume:hover{background:#d9ff54}
.gm-exit{
  all:unset;cursor:pointer;padding:11px 20px;border-radius:11px;
  background:#ffffff;color:#ff4d5a;border:2px solid #ff4d5a;font-size:13.5px;font-weight:800;
}
.gm-exit:hover{background:#ff4d5a;color:#ffffff}
body.lz-touch-active .gm-close kbd{display:none}
@media (pointer:coarse){
  .gm-close kbd{display:none}
}
@media (max-width:768px) and (orientation:portrait){
  #game-menu.lz-overlay{
    padding:calc(12px + env(safe-area-inset-top,0px)) 12px calc(12px + env(safe-area-inset-bottom,0px));
    gap:10px;box-sizing:border-box;overflow:hidden;
  }
  .gm-header{align-items:center;gap:10px;padding-bottom:9px;flex-wrap:nowrap}
  .gm-header > div{min-width:0;flex:1}
  .gm-kicker{font-size:9.5px;padding:2.5px 7px}
  .gm-title{
    margin-top:4px;font-size:clamp(20px,5.4vw,25px);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  }
  .gm-close{white-space:nowrap;flex-shrink:0;padding:8px 12px;font-size:12.5px}
  .gm-close kbd{display:none}
  .gm-body{
    grid-template-columns:minmax(0,1fr);
    grid-template-rows:auto minmax(0,1fr) auto;
    gap:10px;min-height:0;overflow:hidden;
  }
  .gm-tabs{
    flex-direction:row;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px;
  }
  .gm-tabs::-webkit-scrollbar{display:none}
  .gm-tab{
    flex:1 0 auto;justify-content:center;padding:9px 10px;font-size:12.5px;
    gap:5px;white-space:nowrap;
  }
  .gm-panel{
    padding:12px 13px;border-radius:13px;min-height:0;overflow-y:auto;
    -webkit-overflow-scrolling:touch;
  }
  .gm-aside{
    padding:8px 10px;border-radius:12px;overflow:visible;flex:none;
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;
    box-shadow:3px 3px 0 rgba(20,24,31,.08);
  }
  .gm-aside .gm-sec-title{grid-column:1 / -1;margin-bottom:0;font-size:10px}
  .gm-aside > .gm-stat-card:last-child{display:none}
  .gm-stat-card{padding:6px 8px;border-radius:9px;min-width:0}
  .gm-stat-card small{font-size:9px}
  .gm-stat-card b{margin-top:2px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .gm-setting-row{flex-direction:column;align-items:stretch;gap:7px;padding:10px 11px;font-size:12.5px}
  .gm-seg-row{justify-content:flex-start}
  .gm-fov-ctrl{min-width:0;width:100%}
  .gm-keys-grid{grid-template-columns:minmax(0,1fr)}
  .gm-asset-main{flex-direction:column;align-items:stretch;gap:8px}
  .gm-asset-parts{flex:none;width:100%;grid-template-columns:repeat(2,minmax(0,1fr));max-width:none}
  .gm-asset-total{font-size:24px}
  .gm-secq-bar{padding:9px 10px}
  .gm-secq-head{gap:8px}
  .gm-secq-btn{min-height:34px;padding:6px 12px}
  .gm-secq-inp,.gm-secq-sel{min-height:36px;font-size:13px;padding:7px 10px}
  .gm-secq-actions .gm-rename-btn,.gm-secq-actions .gm-secq-btn{flex:1;min-height:36px;text-align:center}
  .gm-footer{justify-content:stretch;gap:8px}
  .gm-resume,.gm-exit{flex:1;text-align:center;padding:10px 12px;font-size:13px;white-space:nowrap}
}
@media (max-height:560px) and (orientation:landscape){
  #game-menu.lz-overlay{
    padding:max(8px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
    gap:7px;box-sizing:border-box;overflow:hidden;
  }
  .gm-top-wrap{gap:6px}
  .gm-header{align-items:center;gap:10px;padding-bottom:6px;flex-wrap:nowrap}
  .gm-kicker{display:none}
  .gm-title{margin-top:0;font-size:20px;white-space:nowrap}
  .gm-close{white-space:nowrap;flex-shrink:0;padding:6px 12px;font-size:12px}
  .gm-close kbd{display:none}
  .gm-rush-exit-banner{padding:7px 10px;gap:8px}
  .gm-rush-exit-info b{font-size:13px}
  .gm-rush-exit-info small{font-size:10.5px}
  .gm-rush-exit-btn{min-height:34px;padding:6px 12px;font-size:12px}
  .gm-body{
    grid-template-columns:188px minmax(0,1fr);
    grid-template-rows:auto minmax(0,1fr);
    gap:7px 12px;min-height:0;overflow:hidden;
  }
  .gm-tabs{grid-column:1;grid-row:1;flex-direction:column;gap:5px}
  .gm-tab{padding:7px 11px;font-size:12px;gap:7px;border-radius:9px;white-space:nowrap}
  .gm-aside{
    grid-column:1;grid-row:2;padding:8px 10px;border-radius:12px;gap:5px;
    min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;
    box-shadow:3px 3px 0 rgba(20,24,31,.08);
  }
  .gm-aside .gm-sec-title{font-size:9.5px;margin-bottom:1px}
  .gm-stat-card{padding:6px 8px;border-radius:8px}
  .gm-stat-card small{font-size:8.5px}
  .gm-stat-card b{margin-top:2px;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .gm-panel{
    grid-column:2;grid-row:1 / span 2;padding:10px 14px;border-radius:13px;
    min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;gap:8px;
    box-shadow:3px 3px 0 rgba(20,24,31,.08);
  }
  .gm-setting-row{padding:8px 11px;gap:10px;font-size:12px}
  .gm-seg-row button{padding:5px 10px;font-size:11.5px}
  .gm-fov-ctrl{min-width:150px}
  .gm-asset-card{margin-bottom:8px}
  .gm-asset-total{font-size:24px}
  .gm-secq-bar{padding:7px 9px;gap:6px}
  .gm-secq-form{gap:5px;padding-top:5px}
  .gm-secq-inp,.gm-secq-sel{padding:6px 8px;font-size:12px}
  .gm-secq-btn,.gm-secq-actions .gm-rename-btn{min-height:30px;padding:5px 10px}
  .gm-footer{gap:8px;padding-top:0}
  .gm-resume,.gm-exit{padding:7px 16px;font-size:12.5px;border-radius:9px;white-space:nowrap}
}
@media (max-height:360px) and (orientation:landscape){
  #game-menu.lz-overlay{padding:5px 10px;gap:5px}
  .gm-header{padding-bottom:4px}
  .gm-title{font-size:17px}
  .gm-tab{padding:5px 9px;font-size:11px}
  .gm-secq-bar{padding:6px 8px;gap:5px}
  .gm-secq-txt{font-size:11px}
  .gm-secq-txt small{font-size:10px}
  .gm-secq-inp,.gm-secq-sel{padding:5px 8px;font-size:11.5px}
  .gm-resume,.gm-exit{padding:5px 12px;font-size:11.5px}
}

/* ===== M 全城绘本导览大地图 (.wmap，Scheme A 高净潮流 Apple Maps × 开放世界图册) ===== */
.wmap.lz-overlay{
  position:fixed;inset:0;z-index:49;display:grid;grid-template-columns:332px minmax(0,1fr);
  background:#e6edf2;color:#14181f;font-family:var(--font-ui);user-select:none;
}
.wmap[hidden]{display:none!important}
.wmap-sweep{display:none}
.wmap-side{
  display:flex;flex-direction:column;gap:9px;padding:14px 13px 12px;
  background:#f6f8fb;border-right:2.5px solid #14181f;min-height:0;
  box-shadow:4px 0 20px rgba(20,24,31,.08);z-index:2;
}
.wmap-head{display:flex;flex-direction:column;gap:3px}
.wmap-head-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.wmap-kicker{
  display:inline-flex;align-items:center;padding:3px 8px;border-radius:5px;
  background:#14181f;color:#ccf73a;font:800 9.5px/1 var(--font-display);letter-spacing:.14em;
}
.wmap-online-pill{
  display:inline-flex;align-items:center;gap:5px;padding:2.5px 8px;border-radius:99px;
  background:#ffffff;border:1.5px solid rgba(20,24,31,.18);
  font-size:10.5px;font-weight:800;color:#475569;font-variant-numeric:tabular-nums;
}
.wmap-online-pill i{
  width:7px;height:7px;border-radius:50%;background:#94a3b8;display:inline-block;
}
.wmap-online-pill.live{background:#ecfdf5;border-color:#14181f;color:#047857}
.wmap-online-pill.live i{background:#00b894;box-shadow:0 0 0 2px rgba(0,184,148,.25)}
.wmap-title{margin-top:2px;font:italic 900 21px/1.08 var(--font-display);color:#14181f;letter-spacing:-.01em}
.wmap-cur{
  display:flex;align-items:center;gap:6px;margin-top:1px;
  font-size:11.5px;font-weight:700;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.wmap-cur::before{
  content:'';width:7px;height:7px;border-radius:50%;flex:none;
  background:#ccf73a;border:1.5px solid #14181f;
}
.wmap-legend{
  display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;
  padding:6px 9px;border-radius:9px;background:#ffffff;
  border:1.5px solid rgba(20,24,31,.14);
  font-size:10.5px;font-weight:800;color:#475569;
}
.wmap-leg-item{display:inline-flex;align-items:center;gap:4.5px;white-space:nowrap}
.wmap-leg-dot{width:8px;height:8px;border-radius:50%;border:1.5px solid #14181f;flex:none}
.wmap-leg-dot.group{display:inline-grid;place-items:center;box-sizing:border-box;width:15px;height:15px;
  font:900 10px/1 var(--font-ui);background:#14181f;color:#ccf73a}
.wmap-results{display:flex;align-items:center;gap:10px;font-size:11px;font-weight:800;color:#475569}
.wmap-results::after{content:"";height:1px;flex:1;background:#cdd4dd}
.wmap-item-badge.bridge{background:#e1f3ff;color:#135474;border-color:#659ac3}
.wmap-leg-dot.play{background:#00b894}
.wmap-leg-dot.monorail{background:#24e8d8}
.wmap-leg-dot.school{background:#f59e0b}
.wmap-leg-dot.wp{background:#ff4d5a}
.wmap-tabs{
  display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;
}
.wmap-tab{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:3px;
  padding:6px 2px;border-radius:8px;
  font-size:11px;font-weight:900;background:#ffffff;color:#475569;
  border:1.5px solid rgba(20,24,31,.2);transition:all .12s;white-space:nowrap;
}
.wmap-tabs:has(.wmap-tab[data-wmap-cat="o2o"]:not([hidden])){
  grid-template-columns:repeat(6,minmax(0,1fr)) minmax(54px,1.5fr);
}
.wmap-tabs:has(.wmap-tab[data-wmap-cat="o2o"]:not([hidden])) .wmap-tab{
  font-size:10px;padding-inline:1px
}
.wmap-tab:focus-visible,.wmap-ctrls button:focus-visible,.wmap-mini-btn:focus-visible{outline:3px solid #00b894}
.wmap-tab:hover{border-color:#14181f;color:#14181f}
.wmap-tab.active{background:#14181f;color:#ccf73a;border-color:#14181f;box-shadow:2px 2px 0 #ccf73a}
.wmap-tab-cnt{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:15px;height:15px;padding:0 4px;border-radius:99px;
  font-style:normal;font-size:9.5px;font-weight:900;line-height:1;
  background:#e2e8f0;color:#475569;font-variant-numeric:tabular-nums;
}
.wmap-tab-cnt.has-online{background:#0ea5e9;color:#ffffff}
.wmap-tab.active .wmap-tab-cnt{background:#ccf73a;color:#14181f}
.wmap-item-badge{
  display:inline-flex;align-items:center;justify-content:center;flex:none;
  padding:1.5px 5.5px;border-radius:5px;
  font-size:9.5px;font-weight:900;letter-spacing:.02em;line-height:1.2;
  border:1px solid rgba(20,24,31,.2);background:#eef5ff;color:#1d4ed8;
}
.wmap-item-badge.home{background:#ff4d5a;color:#ffffff;border-color:#14181f}
.wmap-item-badge.owned{background:#e6faf4;color:#0c6b58;border-color:#00b894}
.wmap-item-badge.property{background:#fff8e6;color:#92400e;border-color:#d97706}
.wmap-item-badge.landmark{background:#eff6ff;color:#1d4ed8;border-color:#93c5fd}
.wmap-item-badge.scenic{background:#ecfdf5;color:#15803d;border-color:#86efac}
.wmap-item-badge.crafted{background:#ccf73a;color:#14181f;border-color:#14181f}
.wmap-item-badge.play{background:#d1fae5;color:#065f46;border-color:#10b981}
.wmap-item-badge.monorail{background:#e6fbf8;color:#0f766e;border-color:#2dd4bf}
.wmap-item-badge.school{background:#fef3c7;color:#b45309;border-color:#fbbf24}
.wmap-item-badge.univ{background:#d1fae5;color:#047857;border-color:#34d399}
.wmap-item-badge.player{background:#e0f2fe;color:#0369a1;border-color:#38bdf8}
.wmap-item-badge.vehicle{background:#14181f;color:#ccf73a;border-color:#14181f}
.wmap-item-badge.o2o{background:#fff8e6;color:#b45309;border-color:#14181f}
.wmap-item-badge.visited{
  background:#00b894;color:#ffffff;border-color:#14181f;padding:1px 4.5px;font-size:9px;
}

/* ===== 顶部正中：官方全城跑马灯广播 (#lz-ops-marquee，优先级高于校园 PA) ===== */
#lz-ops-marquee{
  position:fixed;top:66px;left:50%;transform:translateX(-50%);
  z-index:var(--lz-z-commentary,35);
  display:inline-flex;align-items:stretch;overflow:hidden;
  max-width:min(740px,90vw);min-width:min(320px,84vw);
  border-radius:12px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 var(--lz-ink,#14181f);
  pointer-events:none;
  opacity:1;transition:opacity .32s ease,transform .32s cubic-bezier(.2,.8,.2,1);
}
#lz-ops-marquee[hidden]{display:none!important}
#lz-ops-marquee.fading{opacity:0;transform:translateX(-50%) translateY(-10px)}
.om-left{
  display:inline-flex;align-items:center;gap:6px;padding:7px 12px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 11.5px/1 var(--font-ui);letter-spacing:.04em;
  white-space:nowrap;flex:none;
}
.om-left svg{width:15px;height:15px;color:var(--lz-lime,#ccf73a);flex:none}
.om-dot{
  width:7px;height:7px;border-radius:50%;background:var(--lz-coral,#ff4d5a);
  box-shadow:0 0 0 2px rgba(255,77,90,.35);flex:none;
}
.om-track{
  flex:1;min-width:0;overflow:hidden;
  display:flex;align-items:center;padding:7px 14px;
}
.om-inner{
  display:inline-flex;align-items:center;gap:8px;white-space:nowrap;
  will-change:transform;
}
.om-inner.scrolling{
  animation:lzOpsMarqueeScroll var(--om-scroll-dur,12s) linear infinite;
}
@keyframes lzOpsMarqueeScroll{
  0%{transform:translateX(0)}
  10%{transform:translateX(0)}
  90%{transform:translateX(var(--om-scroll-dist,0px))}
  100%{transform:translateX(var(--om-scroll-dist,0px))}
}
.om-title{
  padding:2px 7px;border-radius:5px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
  font:900 11px/1.1 var(--font-ui);flex:none;
}
.om-title[hidden]{display:none!important}
.om-content{
  font:800 13px/1.25 var(--font-ui);color:var(--lz-ink,#14181f);
}

/* ===== 顶部正中：全校广播横幅 (#lz-pa-banner，双拼轻潮胶囊，置于室内徽章/云轨条下方零重叠) ===== */
#lz-pa-banner{
  position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:38;
  display:inline-flex;align-items:stretch;overflow:hidden;
  max-width:min(680px,88vw);border-radius:12px;
  background:#ffffff;color:#14181f;border:2px solid #14181f;
  box-shadow:4px 4px 0 rgba(20,24,31,.22);
  pointer-events:none;
  opacity:1;transition:opacity .32s ease,transform .32s cubic-bezier(.2,.8,.2,1);
}
#lz-pa-banner[hidden]{display:none!important}
#lz-pa-banner.fading{opacity:0;transform:translateX(-50%) translateY(-8px)}
.pa-left{
  display:inline-flex;align-items:center;gap:7px;padding:7px 12px;
  background:#14181f;color:#ccf73a;font-size:11.5px;font-weight:900;letter-spacing:.04em;
  white-space:nowrap;flex:none;
}
.pa-left svg{width:15px;height:15px;color:#ccf73a;flex:none}
.pa-dot{
  width:7px;height:7px;border-radius:50%;background:#ff4d5a;
  box-shadow:0 0 0 2px rgba(255,77,90,.35);flex:none;
}
.pa-right{
  display:flex;align-items:center;gap:9px;padding:7px 14px;min-width:0;
}
.pa-school{
  font-size:11.5px;font-weight:900;color:#00b894;white-space:nowrap;flex:none;
}
.pa-sep{width:1.5px;height:13px;background:rgba(20,24,31,.2);flex:none}
.pa-msg{
  font-size:13px;font-weight:800;color:#14181f;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}

/* ===== 校园互动弹窗 (#lz-school-modal：黑板自由写字涂鸦 / 校园广播喊话) ===== */
#lz-school-modal{
  position:fixed;inset:0;z-index:62;
  display:grid;place-items:center;padding:10px;
  background:rgba(20,24,31,.52);
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  font-family:var(--font-ui);color:#14181f;user-select:none;
}
#lz-school-modal[hidden]{display:none!important}
.sm-card{
  width:min(540px,94vw);max-height:calc(100dvh - 16px);border-radius:16px;overflow:hidden;
  background:#ffffff;border:2.5px solid #14181f;
  box-shadow:6px 6px 0 rgba(20,24,31,.24);
  display:flex;flex-direction:column;box-sizing:border-box;
}
.sm-head{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;
  padding:13px 16px;background:#14181f;color:#ffffff;
}
.sm-head-l{display:flex;align-items:center;gap:10px;min-width:0}
.sm-badge{
  display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:6px;
  background:#ccf73a;color:#14181f;font-size:11px;font-weight:900;letter-spacing:.05em;flex:none;
}
.sm-badge svg{width:13px;height:13px}
.sm-title{
  font-size:15px;font-weight:900;color:#ffffff;letter-spacing:.02em;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sm-close{
  all:unset;cursor:pointer;width:30px;height:30px;border-radius:8px;
  display:grid;place-items:center;background:rgba(255,255,255,.12);color:#ffffff;
  transition:all .12s;flex:none;
}
.sm-close:hover{background:#ccf73a;color:#14181f}
.sm-close svg{width:16px;height:16px}
.sm-body{padding:16px;display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}
.sm-board-preview{
  position:relative;min-height:92px;padding:14px 16px 18px;border-radius:11px;
  background:#1c3d2d;border:2.5px solid #6b4c30;
  box-shadow:inset 0 0 22px rgba(0,0,0,.32);
  display:flex;align-items:center;justify-content:center;text-align:center;
  font-size:16px;font-weight:800;line-height:1.45;letter-spacing:.03em;
  white-space:pre-wrap;word-break:break-word;
}
.sm-board-preview[hidden]{display:none}
.sm-board-preview::after{
  content:'';position:absolute;left:14px;right:14px;bottom:6px;height:3px;
  border-radius:99px;background:rgba(255,255,255,.18);
}
.sm-pa-strip{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:9px 12px;border-radius:10px;background:#f4f6f9;border:1.5px solid #14181f;
  font-size:12px;font-weight:800;color:#14181f;
}
.sm-pa-strip[hidden]{display:none}
.sm-pa-onair{
  display:inline-flex;align-items:center;gap:6px;padding:2.5px 8px;border-radius:99px;
  background:#ff4d5a;color:#ffffff;font-size:10.5px;font-weight:900;letter-spacing:.08em;
}
.sm-textarea{
  width:100%;box-sizing:border-box;min-height:74px;padding:10px 12px;border-radius:10px;
  border:2px solid #14181f;background:#f4f6f9;color:#14181f;resize:none;
  font:700 13.5px/1.45 var(--font-ui);outline:none;user-select:text;
}
.sm-textarea:focus{background:#ffffff;box-shadow:3px 3px 0 #ccf73a}
.sm-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.sm-row[hidden]{display:none}
.sm-lbl{font-size:11.5px;font-weight:900;color:#5b6675;letter-spacing:.04em}
.sm-swatches{display:flex;align-items:center;gap:7px}
.sm-swatch{
  all:unset;cursor:pointer;width:24px;height:24px;border-radius:50%;
  border:2px solid #14181f;box-shadow:0 1px 4px rgba(20,24,31,.2);
  transition:transform .12s;
}
.sm-swatch:hover{transform:scale(1.1)}
.sm-swatch.active{box-shadow:0 0 0 2.5px #ffffff,0 0 0 4.5px #14181f;transform:scale(1.12)}
.sm-presets{display:flex;flex-wrap:wrap;gap:6px}
.sm-preset{
  all:unset;cursor:pointer;padding:5.5px 10px;border-radius:8px;
  background:#f4f6f9;border:1.5px solid rgba(20,24,31,.2);color:#14181f;
  font-size:11.5px;font-weight:800;transition:all .12s;max-width:100%;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sm-preset:hover{background:#ffffff;border-color:#14181f;box-shadow:2px 2px 0 #ccf73a}
.sm-foot{
  display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:none;flex-wrap:wrap;
  padding:12px 16px;background:#f4f6f9;border-top:2px solid #14181f;
}
@media (max-height:520px){
  .sm-head{padding:8px 12px}
  .sm-body{padding:10px 12px;gap:8px}
  .sm-board-preview{min-height:56px;padding:8px 12px 12px;font-size:14px}
  .sm-textarea{min-height:54px;padding:7px 10px;font-size:12.5px}
  .sm-foot{padding:8px 12px}
  .sm-btn{padding:7px 12px;font-size:12px}
}
.sm-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;
  padding:9px 15px;border-radius:10px;font-size:12.5px;font-weight:900;
  background:#ffffff;color:#14181f;border:2px solid #14181f;transition:all .12s;
}
.sm-btn svg{width:14px;height:14px}
.sm-btn:hover{background:#14181f;color:#ccf73a}
.sm-btn.primary{
  background:#ccf73a;color:#14181f;border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
}
.sm-btn.primary:hover{background:#d9ff54}
.sm-btn.accent{
  background:#00b894;color:#ffffff;border:2px solid #14181f;
}
.sm-btn.accent:hover{background:#00a383;color:#ffffff}
.sm-btn[hidden]{display:none}

/* 龙城云轨报站与乘车操作 */
#lz-monorail-bar{
  position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:34;
  width:min(720px,calc(100vw - 592px));container:railbar / inline-size;
  display:flex;flex-direction:column;align-items:center;gap:7px;
  pointer-events:none;
}
#lz-monorail-bar[hidden]{display:none!important}
.mr-capsule{
  display:inline-flex;align-items:stretch;overflow:hidden;pointer-events:auto;
  border-radius:12px;max-width:100%;box-sizing:border-box;
  background:#ffffff;color:#14181f;
  border:2px solid #14181f;
  box-shadow:4px 4px 0 rgba(20,24,31,.18);
  white-space:nowrap;
}
.mr-act-btn{
  all:unset;box-sizing:border-box;cursor:pointer;touch-action:manipulation;
  display:inline-flex;align-items:center;justify-content:center;
  padding:3.5px 8px;border-radius:7px;
  background:#f4f6f9;color:#14181f;border:1.5px solid #14181f;
  font:900 10.5px/1 var(--font-ui);white-space:nowrap;flex:none;
  transition:background .12s ease,color .12s ease;
}
.mr-act-btn:hover,.mr-act-btn.on{background:#ccf73a;color:#14181f}
.mr-act-btn[hidden]{display:none!important}
.mr-left{
  display:inline-flex;align-items:center;gap:7px;
  padding:7px 12px 7px 11px;
  background:#14181f;color:#ffffff;
  font-size:11.5px;font-weight:900;letter-spacing:.05em;
}
.mr-diamond{
  width:7px;height:7px;background:#ccf73a;transform:rotate(45deg);flex:none;
}
.mr-left svg{width:15px;height:15px;color:#ccf73a;flex:none}
.mr-right{
  display:inline-flex;min-width:0;align-items:center;gap:10px;
  padding:6px 12px 6px 13px;
  background:#ffffff;color:#14181f;
}
.mr-station{
  font-size:13.5px;font-weight:900;color:#14181f;letter-spacing:.02em;line-height:1.1;
}
.mr-sep{width:1.5px;height:13px;background:rgba(20,24,31,.2);border-radius:99px;flex:none}
.mr-eta{
  font-size:12px;font-weight:800;color:#00b894;
  font-variant-numeric:tabular-nums;letter-spacing:.01em;
}
.mr-pill{
  padding:3px 8px;border-radius:7px;
  font-size:10.5px;font-weight:900;letter-spacing:.04em;
  background:#14181f;color:#ccf73a;border:1.5px solid #14181f;
  white-space:nowrap;
}
.mr-pill.docked{background:#ccf73a;color:#14181f;border-color:#14181f}
.mr-scenic{
  display:inline-flex;align-items:center;gap:6px;
  max-width:100%;box-sizing:border-box;line-height:1.35;white-space:normal;
  padding:4.5px 12px;border-radius:9px;
  background:rgba(255,255,255,.94);color:#14181f;
  border:2px solid #14181f;border-left:4px solid #00b894;
  box-shadow:3px 3px 0 rgba(20,24,31,.15);
  font-size:11.5px;font-weight:800;letter-spacing:.02em;
  opacity:1;transform:translateY(0);
  transition:opacity .32s ease,transform .32s cubic-bezier(.2,.8,.2,1);
}
.mr-scenic.fading{opacity:0;transform:translateY(-4px)}
.mr-scenic[hidden]{display:none!important}
/* 报站条独占工具条下方的空档，余额、车库、小地图和在线按钮始终可用。 */
#lz-hud.monorail-active .lz-toasts{top:121px}
#lz-hud.monorail-active.monorail-scenic-on .lz-toasts{top:168px}
@media (max-width:948px){
  #lz-monorail-bar{left:calc(50% + 58px);top:108px;width:max(260px,calc(100vw - 444px))}
  body:not(.lz-touch-active) #lz-hud.monorail-active .lz-toasts{top:166px;left:calc(50% + 58px);max-width:calc(100vw - 444px)}
  body:not(.lz-touch-active) #lz-hud.monorail-active.monorail-scenic-on .lz-toasts{top:211px}
  body:not(.lz-touch-active) #lz-hud.monorail-active .lz-toast{padding:6px 10px;font-size:11px}
  #lz-hud.monorail-active .lz-toast:not(:last-child){display:none}
  body:not(.lz-touch-active):has(#lz-hud.monorail-active) #lz-day1-ribbon{left:calc(50% + 58px)}
}
@container railbar (max-width:649px){
  .mr-left{padding:5px 9px}
  .mr-left span{display:none}
  .mr-right{gap:7px;padding:5px 9px}
  .mr-station{font-size:13px}
}
@container railbar (max-width:505px){
  .mr-left,.mr-pill,.mr-sep{display:none}
  .mr-capsule{border-left:5px solid #00b894;border-radius:10px}
  .mr-right{gap:7px;padding:4px 8px;flex-wrap:wrap;justify-content:center}
  .mr-eta{font-size:11px;color:#007c68}
  .mr-station{font-size:12px}
  .mr-scenic{padding:4px 7px;font-size:11px}
}
@container railbar (max-width:377px){
  .mr-right{gap:4px;padding:2px 6px}
  .mr-station{font-size:11px;letter-spacing:0}
  .mr-eta,.mr-act-btn{font-size:10.5px}
  .mr-act-btn{padding:3px 5px}
  .mr-scenic{font-size:10.5px}
}
/* 横屏触控的第二行右侧是地图、视角、车库和退出，报站信息留在这些按钮左侧。 */
body.lz-touch-active #lz-monorail-bar{
  --rail-top:calc(env(safe-area-inset-top,0px) + var(--lz-tc-top-extra,0px));
  top:calc(48px + var(--rail-top));left:calc(50% - 16px);
  width:min(660px,calc(100vw - 548px - 2 * max(env(safe-area-inset-left,0px),env(safe-area-inset-right,0px))));
  gap:4px;
}
body.lz-touch-active .mr-right{padding-block:2px}
body.lz-touch-active .mr-act-btn{min-height:24px}
/* 首乘会同时出现任务奖励和一条切换视角说明。让出报站区，别把两条消息叠在一起。 */
body:has(#lz-hud.monorail-active) #lz-day1-ribbon{
  top:auto!important;bottom:74px;
}
body.lz-touch-active:has(#lz-hud.monorail-active) #lz-day1-ribbon{
  left:calc(50% - 40px);bottom:calc(10px + env(safe-area-inset-bottom,0px));
  box-sizing:border-box;max-width:min(340px,calc(100vw - 360px));
  padding:5px 9px;gap:6px;
}
/* 触屏报站期间保留最新一条短提示，给中央上车、下车及电梯提示留位。 */
body.lz-touch-active #lz-hud.monorail-active .lz-toast:not(:last-child){display:none}
body.lz-touch-active #lz-hud.monorail-active #lz-monorail-bar ~ .lz-toasts{
  top:auto!important;bottom:calc(var(--rail-toast-offset,10px) + env(safe-area-inset-bottom,0px));
  left:calc(50% - 40px);width:min(340px,calc(100vw - 360px));
}
body.lz-touch-active:has(#lz-day1-ribbon:not([hidden])) #lz-hud.monorail-active .lz-toasts{
  --rail-toast-offset:66px;
}
@media (min-width:561px) and (max-width:840px){
  body.lz-touch-active #lz-monorail-bar{
    top:calc(124px + var(--rail-top));left:50%;
    width:min(412px,calc(100vw - 40px));
  }
  body.lz-touch-active:has(#lz-hud.monorail-active) #lz-day1-ribbon .d1-rib-ico{display:none}
  body.lz-touch-active:has(#lz-hud.monorail-active) .d1-rib-title{font-size:12px}
}
@media (min-width:561px) and (max-width:840px) and (max-height:390px){
  /* 矮屏留出乘车和电梯的操作提示，省略沿途短暂出现的景点介绍。 */
  body.lz-touch-active .mr-scenic{display:none}
}
@media (max-width:560px){
  body.lz-touch-active #lz-monorail-bar{
    top:calc(194px + var(--rail-top));left:50%;width:min(412px,calc(100vw - 24px));
  }
  body.lz-touch-active:has(#lz-hud.monorail-active) #lz-day1-ribbon{
    top:calc(260px + env(safe-area-inset-top,0px) + var(--lz-tc-top-extra,0px))!important;
    bottom:auto;left:50%;max-width:calc(100vw - 16px);width:max-content;
  }
  body.lz-touch-active:has(#lz-day1-ribbon:not([hidden])) .mr-scenic{display:none}
  body.lz-touch-active #lz-hud.monorail-active #lz-monorail-bar ~ .lz-toasts{
    top:calc(320px + env(safe-area-inset-top,0px) + var(--lz-tc-top-extra,0px))!important;
    bottom:auto;left:50%;width:min(340px,calc(100vw - 24px));
  }
}
@media (max-width:560px) and (max-height:620px){
  body.lz-touch-active .mr-scenic{display:none}
  body.lz-touch-active #lz-hud.monorail-active #lz-monorail-bar ~ .lz-toasts{
    top:auto!important;bottom:calc(138px + env(safe-area-inset-bottom,0px));
  }
  body.lz-touch-active:has(#lz-hud.monorail-active) #lz-day1-ribbon{padding-block:3px}
  body.lz-touch-active:has(#lz-hud.monorail-active) #lz-day1-ribbon :is(.d1-rib-ico,.d1-rib-kicker){display:none}
}

.wmap-search{
  display:flex;align-items:center;gap:7px;padding:7px 10px;border-radius:9px;
  background:#ffffff;border:2px solid #14181f;box-shadow:2px 2px 0 rgba(20,24,31,.08);
}
.wmap-search svg{width:14px;height:14px;color:#5b6675;flex:none}
.wmap-search input{all:unset;flex:1;min-width:0;font-size:12px;font-weight:700;color:#14181f}
.wmap-search input::placeholder{color:#94a3b8;font-weight:600}
.wmap-search-clr{
  all:unset;cursor:pointer;width:18px;height:18px;border-radius:5px;flex:none;
  display:inline-flex;align-items:center;justify-content:center;
  background:#eef2f6;color:#475569;transition:all .1s;
}
.wmap-search-clr[hidden]{display:none!important}
.wmap-search-clr svg{width:11px;height:11px}
.wmap-search-clr:hover{background:#14181f;color:#ccf73a}
.wmap-list{
  flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-right:3px;
  scrollbar-width:thin;scrollbar-color:rgba(20,24,31,.22) transparent;
}
.wmap-list::-webkit-scrollbar{width:5px}
.wmap-list::-webkit-scrollbar-thumb{background:rgba(20,24,31,.2);border-radius:99px}
.wmap-item{
  padding:7px 9px;border-radius:9px;background:#ffffff;
  border:1.5px solid rgba(20,24,31,.14);
  display:flex;align-items:center;justify-content:space-between;gap:7px;
  cursor:pointer;transition:all .11s ease;min-height:46px;box-sizing:border-box;
}
.wmap-item:hover{border-color:#14181f;box-shadow:2.5px 2.5px 0 #ccf73a;transform:translate(-1px,-1px)}
.wmap-item.selected{background:#fbffe8;border-color:#14181f;box-shadow:3px 3px 0 #14181f}
.wmap-item-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:2.5px}
.wmap-item-head{display:flex;align-items:center;gap:4.5px;min-width:0}
.wmap-item-name{
  font-size:12.5px;font-weight:900;color:#14181f;line-height:1.2;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;
}
.wmap-item-meta{
  display:flex;align-items:center;gap:5px;min-width:0;
  font-size:10.5px;font-weight:700;color:#64748b;line-height:1.2;
}
.wmap-item-dist{
  color:#009e7f;font-weight:900;font-variant-numeric:tabular-nums;flex:none;
}
.wmap-item-sep{color:#cbd5e1;flex:none}
.wmap-item-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.wmap-item-acts{display:flex;align-items:center;gap:4px;flex:none}
.wmap-mini-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  padding:4.5px 7.5px;border-radius:6.5px;
  font-size:10.5px;font-weight:900;line-height:1.1;white-space:nowrap;
  background:#f1f5f9;color:#14181f;border:1.5px solid rgba(20,24,31,.2);
  transition:all .11s;
}
.wmap-mini-btn:hover{border-color:#14181f;background:#00b894;color:#ffffff}
.wmap-mini-btn.tp{background:#14181f;color:#ccf73a;border-color:#14181f}
.wmap-mini-btn.tp:hover{background:#ccf73a;color:#14181f}
.wmap-mini-btn.loc{background:#e0f2fe;color:#0369a1;border-color:#7dd3fc}
.wmap-mini-btn.loc:hover{background:#0ea5e9;color:#ffffff;border-color:#14181f}
.wmap-empty{
  padding:22px 14px;border-radius:11px;text-align:center;
  background:#ffffff;border:1.5px dashed rgba(20,24,31,.22);
  color:#64748b;font-size:12px;font-weight:700;line-height:1.55;
}
.wmap-empty b{display:block;font-size:13px;font-weight:900;color:#14181f;margin-bottom:4px}

.wmap-stage{position:relative;min-width:0;min-height:0;overflow:hidden;background:#e6edf2}
.wmap-stage canvas{width:100%;height:100%;display:block;cursor:grab;touch-action:none}
.wmap-stage canvas.is-hover{cursor:pointer}
.wmap-stage canvas:active{cursor:grabbing}
.wmap-side-toggle{
  all:unset;box-sizing:border-box;cursor:pointer;display:none;
  position:absolute;top:14px;left:14px;z-index:7;
  align-items:center;gap:6px;padding:8px 12px;border-radius:11px;
  background:rgba(255,255,255,.96);color:#14181f;
  border:2px solid #14181f;box-shadow:3px 3px 0 rgba(20,24,31,.2);
  font-size:12px;font-weight:900;
}
.wmap-side-toggle:active{transform:translate(1px,1px)}

.wmap-close{
  all:unset;box-sizing:border-box;cursor:pointer;
  position:absolute;top:14px;right:16px;z-index:7;
  display:inline-flex;align-items:center;gap:7px;
  padding:8px 13px;border-radius:11px;
  background:rgba(255,255,255,.96);color:#14181f;
  border:2px solid #14181f;box-shadow:3px 3px 0 rgba(20,24,31,.2);
  font-size:12px;font-weight:900;letter-spacing:.02em;
  transition:all .12s ease;
}
.wmap-close kbd{
  display:inline-flex;align-items:center;justify-content:center;
  padding:2px 6px;border-radius:5px;
  background:#14181f;color:#ccf73a;
  font:800 10px/1 var(--font-display);letter-spacing:.04em;
}
.wmap-close:hover{
  background:#14181f;color:#ccf73a;
  transform:translate(-1px,-1px);box-shadow:4px 4px 0 #ccf73a;
}
.wmap-close:hover kbd{background:#ccf73a;color:#14181f}

.wmap-ctrls{
  position:absolute;right:16px;bottom:16px;z-index:7;
  display:flex;flex-direction:column;gap:7px;
}
.wmap-ctrls button{
  all:unset;box-sizing:border-box;cursor:pointer;
  width:40px;height:40px;border-radius:11px;
  display:inline-flex;align-items:center;justify-content:center;
  background:rgba(255,255,255,.96);color:#14181f;
  border:2px solid #14181f;box-shadow:3px 3px 0 rgba(20,24,31,.2);
  transition:transform .12s,box-shadow .12s,background-color .12s,color .12s;
}
.wmap-ctrls button[data-map-act="city"]{font:900 12px/1 var(--font-ui)}
.wmap-ctrls button[aria-pressed="true"]{background:#ccf73a;color:#14181f}
.wmap-ctrls button svg{width:17px;height:17px;display:block}
.wmap-ctrls button:hover{
  background:#14181f;color:#ccf73a;
  transform:translate(-1px,-1px);box-shadow:4px 4px 0 #ccf73a;
}
.wmap-ctrls button:active{transform:translate(1px,1px);box-shadow:1px 1px 0 rgba(20,24,31,.22)}
.wmap-ctrls button[data-map-act="clearwp"].has-wp{
  background:#ff4d5a;color:#ffffff;border-color:#14181f;
}
.wmap-ctrls button[data-map-act="clearwp"].has-wp:hover{
  background:#14181f;color:#ff4d5a;box-shadow:4px 4px 0 #ff4d5a;
}
.wmap-ctrls button[data-map-act="clearwp"].is-idle{
  color:#64748b;background:rgba(255,255,255,.88);
}
.wmap-ctrls button[data-map-act="clearwp"].is-idle:hover{
  background:#14181f;color:#ccf73a;
}

.wmap-tip{
  position:absolute;left:16px;bottom:14px;z-index:6;
  padding:6px 12px;border-radius:99px;
  background:rgba(255,255,255,.94);border:2px solid #14181f;color:#14181f;
  font-size:11px;font-weight:800;letter-spacing:.01em;
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  pointer-events:none;white-space:nowrap;
}
.wmap-tip kbd{
  display:inline-block;padding:1px 5px;border-radius:4px;margin:0 2px;
  background:#14181f;color:#ccf73a;font:800 10px/1.2 var(--font-display);
}

.wmap-hover-tip{
  position:absolute;left:0;top:0;z-index:8;pointer-events:none;
  display:inline-flex;align-items:center;gap:6px;
  padding:5px 10px;border-radius:9px;max-width:290px;
  background:rgba(255,255,255,.97);color:#14181f;
  border:2px solid #14181f;box-shadow:3px 3px 0 rgba(20,24,31,.18);
  font-size:11.5px;font-weight:900;white-space:nowrap;
  will-change:transform;
}
.wmap-hover-tip[hidden]{display:none!important}
.wmap-hover-name{overflow:hidden;text-overflow:ellipsis;color:#14181f}
.wmap-hover-dist{
  color:#009e7f;font-size:10.5px;font-weight:900;font-variant-numeric:tabular-nums;flex:none;
}

.wmap-popover{
  position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:9;
  width:min(392px, calc(100% - 144px));
  padding:12px 14px;border-radius:14px;
  background:rgba(255,255,255,.98);color:#14181f;
  border:2.5px solid #14181f;box-shadow:5px 5px 0 rgba(20,24,31,.22);
  display:flex;flex-direction:column;gap:9px;
  animation:wmapPopIn .16s cubic-bezier(.2,.9,.25,1);
}
@keyframes wmapPopIn{
  from{opacity:0;transform:translateX(-50%) translateY(8px) scale(.97)}
  to{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}
}
.wmap-popover[hidden]{display:none!important}
.wmap-pop-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.wmap-pop-head{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.wmap-pop-tags{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.wmap-pop-dist{
  display:inline-flex;align-items:center;padding:2px 7px;border-radius:99px;
  background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;
  font-size:10.5px;font-weight:900;font-variant-numeric:tabular-nums;
}
.wmap-pop-title{
  font-size:15.5px;font-weight:900;color:#14181f;line-height:1.25;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.wmap-pop-sub{
  font-size:11.5px;font-weight:700;color:#475569;line-height:1.35;
}
.wmap-pop-close{
  all:unset;cursor:pointer;width:26px;height:26px;border-radius:8px;flex:none;
  display:inline-flex;align-items:center;justify-content:center;
  background:#f1f5f9;color:#14181f;border:1.5px solid rgba(20,24,31,.2);
  transition:all .11s;
}
.wmap-pop-close svg{width:13px;height:13px}
.wmap-pop-close:hover{background:#14181f;color:#ccf73a;border-color:#14181f}
.wmap-pop-acts{display:flex;gap:8px}
.wmap-pop-btn{
  all:unset;box-sizing:border-box;cursor:pointer;flex:1;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:8px 12px;border-radius:9px;
  font-size:12px;font-weight:900;letter-spacing:.02em;
  border:2px solid #14181f;transition:all .12s;
}
.wmap-pop-btn svg{width:14px;height:14px;flex:none}
.wmap-pop-btn.nav{
  background:#ffffff;color:#14181f;box-shadow:2.5px 2.5px 0 rgba(20,24,31,.15);
}
.wmap-pop-btn.nav:hover{
  background:#00b894;color:#ffffff;transform:translate(-1px,-1px);box-shadow:3.5px 3.5px 0 #14181f;
}
.wmap-pop-btn.primary{
  background:#14181f;color:#ccf73a;box-shadow:2.5px 2.5px 0 #ccf73a;
}
.wmap-pop-btn.primary:hover{
  background:#ccf73a;color:#14181f;transform:translate(-1px,-1px);box-shadow:3.5px 3.5px 0 #14181f;
}
.wmap-pop-btn.focus{
  background:#e0f2fe;color:#0369a1;box-shadow:2.5px 2.5px 0 rgba(14,165,233,.22);
}
.wmap-pop-btn.focus:hover{
  background:#0ea5e9;color:#ffffff;transform:translate(-1px,-1px);box-shadow:3.5px 3.5px 0 #14181f;
}
@media (max-width: 1180px){
  .wmap-popover{bottom:58px}
}
body.lz-touch-active .wmap-close kbd{display:none}
@media (pointer:coarse){
  .wmap-close kbd{display:none}
}
@media (max-width:768px) and (orientation:portrait){
  .wmap.lz-overlay{
    grid-template-columns:minmax(0,1fr);
    grid-template-rows:minmax(0,1fr) minmax(0,42%);
    width:100%;max-width:100%;height:100%;overflow:hidden;
  }
  .wmap-stage{
    grid-row:1;width:100%;max-width:100%;height:100%;
    min-width:0;min-height:0;overflow:hidden;
  }
  .wmap-side{
    grid-row:2;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden;
    max-height:100%;padding:9px 10px calc(10px + env(safe-area-inset-bottom,0px));gap:7px;
    border-right:none;border-top:2.5px solid #14181f;
    box-shadow:0 -4px 18px rgba(20,24,31,.12);
  }
  .wmap.lz-overlay.is-side-collapsed{grid-template-rows:minmax(0,1fr)}
  .wmap.lz-overlay.is-side-collapsed .wmap-side{display:none!important}
  .wmap-legend{display:none}
  .wmap-title{font-size:17px}
  .wmap-tabs{grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;width:100%;min-width:0}
  .wmap-tab{padding:5px 4px;font-size:11px;min-width:0;overflow:hidden;text-overflow:ellipsis}
  .wmap-search{padding:6px 8px;min-width:0}
  .wmap-list{min-width:0;overflow-x:hidden;padding-right:0}
  .wmap-item{padding:6px 8px;gap:6px;min-width:0;max-width:100%;min-height:44px}
  .wmap-item-info{flex:1 1 0;min-width:0;overflow:hidden}
  .wmap-item-name{font-size:12px}
  .wmap-item-acts{flex:none;gap:4px;flex-shrink:0}
  .wmap-mini-btn{padding:4.5px 7px;font-size:10.5px;flex-shrink:0}
  .wmap-tip{display:none}
  .wmap-close{
    top:max(12px,env(safe-area-inset-top,0px));right:12px;left:auto;z-index:12;
    padding:7px 11px;font-size:12px;white-space:nowrap;
  }
  .wmap-close kbd{display:none}
  .wmap-side-toggle{
    display:inline-flex;left:16px;top:66px;z-index:12;
    padding:6px 11px;font-size:11.5px;
  }
  .wmap-ctrls{right:12px;bottom:12px;gap:6px;z-index:12}
  .wmap-ctrls button{width:36px;height:36px;border-radius:10px}
  .wmap-popover{left:calc(50% - 22px);box-sizing:border-box;width:calc(100% - 78px);max-width:378px;bottom:12px;z-index:14}
}
@media (max-height:560px) and (orientation:landscape){
  .wmap.lz-overlay{
    grid-template-columns:274px minmax(0,1fr);
    width:100%;max-width:100%;height:100%;overflow:hidden;
  }
  .wmap-side{
    padding:8px 9px;gap:6px;min-width:0;overflow:hidden;
  }
  .wmap-legend{display:none}
  .wmap-title{font-size:16px}
  .wmap-tabs{grid-template-columns:repeat(6,minmax(0,1fr));gap:3px}
  .wmap-results{font-size:10px}
  .wmap-head-top{display:none}
  .wmap-tab{padding:4px 2px;font-size:10.5px}
  .wmap-search{padding:5px 8px}
  .wmap-item{padding:5px 7px;min-height:40px;min-width:0;max-width:100%}
  .wmap-close{top:10px;right:12px;padding:6px 11px;font-size:11.5px;white-space:nowrap;z-index:12}
  .wmap-close kbd{display:none}
  .wmap-ctrls{right:12px;bottom:10px;gap:5px;z-index:12}
  .wmap-ctrls button{width:34px;height:34px;border-radius:9px}
  .wmap-tip{left:12px;bottom:10px;padding:4px 10px;font-size:10px}
  .wmap-popover{width:min(340px,calc(100% - 104px));bottom:10px;padding:9px 11px;gap:6px}
}

/* 小横屏支持全宽看地图。列表开着选中地点时，详情与缩放按钮分列。 */
@media (max-width:740px) and (orientation:landscape){
  .wmap.lz-overlay{grid-template-columns:min(47vw,264px) minmax(0,1fr)}
  .wmap.lz-overlay.is-side-collapsed{grid-template-columns:minmax(0,1fr)}
  .wmap.lz-overlay.is-side-collapsed .wmap-side{display:none!important}
  .wmap-side-toggle{display:inline-flex;top:auto;left:12px;bottom:10px;z-index:12;padding:7px 10px;font-size:11.5px}
  .wmap-tip,.wmap-stage:has(.wmap-popover:not([hidden])) .wmap-side-toggle{display:none}
  .wmap-popover{left:calc(50% - 22px);width:min(336px,calc(100% - 78px));box-sizing:border-box}
  .wmap-pop-btn{padding:7px 2px;font-size:11px}
  .wmap-pop-btn svg{display:none}
  .wmap-pop-tags{gap:3px}
  .wmap-pop-title{font-size:14px}
  .wmap-pop-sub{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
}
.wmap-stage:has(.wmap-popover:not([hidden])) .wmap-tip{display:none}

/* ===== 窄屏 / 浏览器缩放（125%~150%）HUD 四角防裁切与防碰撞适配 ===== */
.neo-tl, .neo-tr { max-width: calc(100vw - 24px); box-sizing: border-box; }
#interact-tip { max-width: calc(100vw - 24px); flex-wrap: wrap; justify-content: center; white-space: normal; box-sizing: border-box; }
@media (max-width: 1100px), (max-height: 640px) {
  .neo-tl { left: 14px; top: 14px; gap: 10px; }
  .mm-dial-wrap { width: 88px; height: 88px; }
  .neo-loc-name { font-size: 18px; }
  .neo-loc-sub { font-size: 11px; }
  #lz-guide-reopen-pill { left: 14px; top: 112px; }
  .neo-tr { right: 14px; top: 14px; gap: 8px; }
  .neo-tr-row { gap: 5px; flex-wrap: wrap; justify-content: flex-end; }
  .neo-coin-chip { height: 34px; padding: 0 9px 0 7px; }
  .neo-coin-val { font-size: 14.5px; }
  .neo-ico-btn { height: 34px; padding: 0 7px; }
  .neo-ico-lbl { font-size: 11px; }
  #hud-keys { bottom: 12px; gap: 7px; padding: 5px 11px; }
  .ctrl-item { font-size: 11px; gap: 4px; }
  #speedometer { right: 14px; bottom: 14px; }
  #speed-value { font-size: 46px; }
  .spd-bar-track { width: 170px; }
}
@media (max-width: 900px) {
  .mm-dial-wrap { width: 76px; height: 76px; }
  .neo-ico-lbl { display: none; }
}

${COUPON_WALLET_CSS}
${ACTION_STACK}
`;
