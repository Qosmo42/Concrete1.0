import { observeActions } from './ActionStack.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 实时多人联机社交 HUD（MultiplayerHUD）
 *
 * 视觉严格遵循 src/ui/ui-tokens.css（现代二次元轻潮 × 硬轮廓漫画感）：
 * - 右上角紧凑状态胶囊：绿/琥珀/红状态点 + `联机中 · X 人在线 · XXms`，点击展开/收起聊天与动态抽屉
 * - 左下角可折叠聊天与互动动态抽屉：支持 `附近 / 全城` 频道切换、按 Enter 快捷聚焦发消息、未展开时自动弹出轻提示行
 * - 近距玩家交互栏（距离 <= 8.5m 自动浮现）：显示对方昵称/居民徽章/距离 + 申请上车/搭车 [Y] / 请嗦粉 / 点赞 / 加好友 / 举报
 * - 聊天输入聚焦时自动锁定角色移动与快捷键，Esc 或发送后立刻释放
 */

const MP_HUD_CSS = `
#lz-mp-hud{
  position:fixed;inset:0;pointer-events:none;z-index:26;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
}
#lz-mp-hud[hidden]{display:none!important}

/* ===== 右上角联机与好友胶囊组（不与 #lz-hud 顶栏重叠） ===== */
.lz-mp-top-right{
  position:fixed;right:22px;top:68px;z-index:26;
  display:flex;flex-direction:column;align-items:flex-end;gap:8px;
  pointer-events:none;
}
.lz-mp-tr-row{
  display:inline-flex;align-items:center;gap:9px;
  pointer-events:none;
}
.lz-mp-sponsor-btn{
  all:unset;box-sizing:border-box;cursor:pointer;pointer-events:auto;
  position:relative;
  display:inline-flex;align-items:center;gap:6px;
  height:30px;padding:0 13px 0 11px;border-radius:999px;
  background:linear-gradient(135deg,#fffaf0 0%,#ffedd5 100%);
  color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  font:900 11.8px/1 var(--font-ui);white-space:nowrap;
  transition:transform .14s cubic-bezier(.2,.8,.2,1),background .14s ease,box-shadow .14s ease;
}
.lz-mp-sponsor-btn svg{width:14px;height:14px;flex:none;color:#e11d48}
.lz-mp-sponsor-btn kbd{
  position:absolute;right:-4px;bottom:-5px;
  min-width:16px;height:15px;padding:0 4px;border-radius:4px;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);border:1.5px solid var(--lz-white,#ffffff);
  font:800 9px/1 var(--font-ui);
}
.lz-mp-sponsor-btn:hover{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  transform:translateY(-1px);
  box-shadow:3px 4px 0 #14181f;
}
.lz-mp-sponsor-btn:hover kbd{background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a)}
.lz-mp-sponsor-btn:active{transform:translate(1px,1px);box-shadow:2px 2px 0 #14181f}
.lz-mp-sponsor-btn[hidden]{display:none!important}
.lz-mp-pill{
  all:unset;box-sizing:border-box;cursor:pointer;pointer-events:auto;
  display:inline-flex;align-items:center;gap:7px;
  height:32px;padding:0 12px;border-radius:999px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  font:800 12px/1 var(--font-ui);font-variant-numeric:tabular-nums;
  transition:transform .14s cubic-bezier(.2,.8,.2,1),background .14s ease,box-shadow .14s ease;
}
.lz-mp-friends-btn{
  all:unset;box-sizing:border-box;cursor:pointer;pointer-events:auto;
  position:relative;
  display:inline-flex;align-items:center;gap:5px;
  height:32px;padding:0 12px;border-radius:999px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
  font:800 12px/1 var(--font-ui);font-variant-numeric:tabular-nums;
  transition:transform .14s cubic-bezier(.2,.8,.2,1),background .14s ease,box-shadow .14s ease;
}
.lz-mp-friends-btn svg{width:15px;height:15px;flex:none}
.lz-mp-friends-btn kbd{
  position:absolute;right:-4px;bottom:-5px;
  min-width:16px;height:15px;padding:0 4px;border-radius:4px;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);border:1.5px solid var(--lz-white,#ffffff);
  font:800 9px/1 var(--font-ui);
}
.lz-mp-friends-btn:hover{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  transform:translateY(-1px);
  box-shadow:3px 4px 0 #14181f;
}
.lz-mp-friends-btn:hover kbd{background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a)}
.lz-mp-friends-btn .lz-mp-unread{position:absolute;right:-5px;top:-6px;box-shadow:1.5px 1.5px 0 rgba(20,24,31,.25)}
.lz-mp-friends-btn:active{transform:translate(1px,1px);box-shadow:2px 2px 0 #14181f}
.lz-mp-friends-btn[hidden]{display:none!important}
.lz-mp-pill:hover{
  background:var(--lz-lime,#ccf73a);
  transform:translateY(-1px);
  box-shadow:3px 4px 0 #14181f;
}
.lz-mp-pill.open{
  background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);
  box-shadow:3px 3px 0 var(--lz-lime,#ccf73a);
}
.lz-mp-dot{
  width:8px;height:8px;border-radius:50%;flex:none;
  border:1.5px solid #14181f;background:var(--lz-gold,#f59e0b);
}
.lz-mp-pill.open .lz-mp-dot{border-color:#ffffff}
.lz-mp-dot.online{background:var(--lz-jade,#00b894)}
.lz-mp-dot.connecting{background:var(--lz-gold,#f59e0b);animation:lzMpPulse 1.1s ease-in-out infinite}
.lz-mp-dot.offline{background:var(--lz-coral,#ff4d5a)}
@keyframes lzMpPulse{0%,100%{opacity:1}50%{opacity:.35}}
.lz-mp-unread{
  min-width:16px;height:16px;padding:0 5px;border-radius:999px;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lz-coral,#ff4d5a);color:#ffffff;
  font:900 10px/1 var(--font-ui);border:1.5px solid #14181f;
}
.lz-mp-unread[hidden]{display:none!important}

/* ===== 左下角聊天与活动抽屉 ===== */
.lz-mp-chat-wrap{
  position:fixed;left:22px;bottom:84px;z-index:26;
  width:min(340px,calc(100vw - 44px));
  display:flex;flex-direction:column;gap:8px;
  pointer-events:none;
}
.lz-mp-peek{
  display:flex;flex-direction:column;gap:5px;
  pointer-events:none;
}
.lz-mp-peek-line{
  align-self:flex-start;max-width:100%;
  padding:5px 10px;border-radius:10px;
  background:rgba(255,255,255,.94);color:var(--lz-ink,#14181f);
  border:1.8px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.15);
  font-size:12px;font-weight:700;line-height:1.35;
  word-break:break-word;
  animation:lzMpFadeIn .18s ease;
}
.lz-mp-peek-line.event{background:var(--lz-lime-soft,#f7fee0)}
@keyframes lzMpFadeIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}

.lz-mp-drawer{
  pointer-events:auto;
  background:var(--lz-bg,#f4f6f9);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);border-radius:14px;
  box-shadow:5px 5px 0 rgba(20,24,31,.18);
  overflow:hidden;display:flex;flex-direction:column;
}
.lz-mp-drawer[hidden]{display:none!important}
.lz-mp-drawer-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 11px;background:var(--lz-ink,#14181f);color:var(--lz-white,#ffffff);
}
.lz-mp-drawer-title{
  display:inline-flex;align-items:center;gap:6px;
  font-size:12px;font-weight:900;letter-spacing:.03em;
}
.lz-mp-drawer-tag{
  padding:2px 6px;border-radius:5px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  font:900 10px/1.1 var(--font-ui);
}
.lz-mp-drawer-actions{display:inline-flex;align-items:center;gap:6px}
.lz-mp-scope-btn{
  all:unset;cursor:pointer;
  padding:3px 8px;border-radius:6px;
  background:rgba(255,255,255,.12);color:#ffffff;
  border:1.5px solid rgba(255,255,255,.28);
  font:800 11px/1.2 var(--font-ui);
  transition:background .12s,color .12s;
}
.lz-mp-scope-btn.active{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);border-color:var(--lz-lime,#ccf73a);
}
.lz-mp-scope-btn.flag-off,
.lz-mp-scope-btn:disabled{
  opacity:.42;cursor:not-allowed;text-decoration:line-through;
}
.lz-mp-min-btn{
  all:unset;cursor:pointer;width:22px;height:22px;border-radius:6px;
  display:grid;place-items:center;
  background:rgba(255,255,255,.14);color:#ffffff;font:900 13px/1 var(--font-ui);
}
.lz-mp-min-btn:hover{background:var(--lz-coral,#ff4d5a)}

.lz-mp-feed{
  height:164px;overflow-y:auto;padding:9px 10px;
  display:flex;flex-direction:column;gap:6px;
  background:var(--lz-white,#ffffff);
  user-select:text;
}
.lz-mp-feed-empty{
  margin:auto;text-align:center;color:var(--lz-muted,#677384);
  font-size:11.5px;font-weight:700;line-height:1.5;
}
.lz-mp-msg{
  font-size:12px;line-height:1.4;color:var(--lz-ink,#14181f);
  word-break:break-word;padding:4px 7px;border-radius:8px;
  background:var(--lz-surface-soft,#eef2f7);
}
.lz-mp-msg.self{background:var(--lz-lime-soft,#f7fee0);border:1px solid rgba(20,24,31,.16)}
.lz-mp-msg.interact{
  background:var(--lz-gold-bg,#fff8e6);
  border:1.5px solid var(--lz-gold,#f59e0b);
  font-weight:800;
}
.lz-mp-msg.system{
  background:transparent;color:var(--lz-sub,#5b6675);
  font-size:11px;font-weight:700;padding:2px 4px;
}
.lz-mp-msg-scope{
  display:inline-block;margin-right:5px;padding:1px 5px;border-radius:4px;
  font-size:10px;font-weight:900;vertical-align:1px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
}
.lz-mp-msg-scope.world{background:var(--lz-jade,#00b894);color:#ffffff}
.lz-mp-msg-nick{font-weight:900;margin-right:4px}
.lz-mp-msg-res{
  display:inline-block;margin-right:4px;padding:0 4px;border-radius:4px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1px solid #14181f;font-size:9.5px;font-weight:900;vertical-align:1px;
}
.lz-mp-msg-guest{
  display:inline-block;margin-right:4px;padding:0 4px;border-radius:4px;
  background:#e2e8f0;color:#475569;
  border:1px solid #94a3b8;font-size:9.5px;font-weight:800;vertical-align:1px;
}
.lz-mp-report-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;gap:2px;
  margin-left:6px;padding:1px 5px;border-radius:5px;
  background:var(--lz-white,#ffffff);color:var(--lz-sub,#5b6675);
  border:1px solid var(--lz-border-soft,#cbd5e1);
  font:800 10px/1.2 var(--font-ui);vertical-align:1px;
  opacity:.72;transition:opacity .12s,background .12s,color .12s,border-color .12s;
}
.lz-mp-report-btn svg{width:11px;height:11px;flex:none}
.lz-mp-msg:hover .lz-mp-report-btn,.lz-mp-report-btn:hover{
  opacity:1;background:#fff1f2;color:#be123c;border-color:#ff4d5a;
}

.lz-mp-mute-bar{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:6px 10px;
  background:#fff1f2;color:#be123c;
  border-top:1.5px solid #ff4d5a;
  font:800 11.5px/1.2 var(--font-ui);font-variant-numeric:tabular-nums;
}
.lz-mp-mute-bar[hidden]{display:none!important}
.lz-mp-mute-pill{
  display:inline-flex;align-items:center;gap:5px;
}
.lz-mp-mute-pill svg{width:13px;height:13px;flex:none}
.lz-mp-input:disabled{
  background:var(--lz-surface-soft,#eef2f7);color:var(--lz-muted,#677384);cursor:not-allowed;
}
.lz-mp-send:disabled{
  opacity:.46;cursor:not-allowed;box-shadow:none;
}

.lz-mp-form{
  display:flex;align-items:center;gap:6px;padding:8px;
  background:var(--lz-bg,#f4f6f9);
  border-top:2px solid var(--lz-ink,#14181f);
}
.lz-mp-input{
  flex:1;min-width:0;height:32px;padding:0 10px;
  border-radius:8px;border:1.8px solid var(--lz-ink,#14181f);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  font:700 12.5px/1 var(--font-ui);outline:none;
}
.lz-mp-input:focus{
  box-shadow:0 0 0 2px var(--lz-lime,#ccf73a);
}
.lz-mp-send{
  all:unset;box-sizing:border-box;cursor:pointer;flex:none;
  height:32px;padding:0 12px;border-radius:8px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.8px solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 #14181f;
  font:900 12px/1 var(--font-ui);
}
.lz-mp-send:hover{background:var(--lz-lime-hi,#dbff5c)}
.lz-mp-send:active{transform:translate(1px,1px);box-shadow:1px 1px 0 #14181f}
@media (max-height:500px){
  .lz-mp-drawer-head{padding:5px 8px}
  .lz-mp-feed{height:min(116px, 30dvh);padding:6px 8px;gap:4px}
  .lz-mp-form{padding:5px 7px;gap:5px}
  .lz-mp-input,.lz-mp-send{height:28px;font-size:12px}
}

/* ===== 底部近距玩家交互条（7m 内自动出现，动态避让 #interact-tip 与 .lz-mp-ride-bar 绝不重叠！） ===== */
.lz-mp-nearby{
  pointer-events:auto;
  position:fixed;left:50%;bottom:68px;transform:translateX(-50%);z-index:33;
  display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;
  padding:7px 11px;border-radius:14px;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 rgba(20,24,31,.2);
  max-width:calc(100vw - 32px);
  transition:bottom .18s cubic-bezier(.2,.8,.2,1);
}
body[data-hud-tip="1"] .lz-mp-nearby,
body[data-mp-ridebar="1"] .lz-mp-nearby{bottom:116px}
body[data-hud-tip="1"][data-mp-ridebar="1"] .lz-mp-nearby{bottom:164px}
.lz-mp-nearby[hidden]{display:none!important}
.lz-mp-nearby-who{
  display:inline-flex;align-items:center;gap:6px;
  padding-right:6px;border-right:1.5px solid var(--lz-border-soft,#cbd5e1);
  font-size:12.5px;font-weight:900;white-space:nowrap;
}
.lz-mp-nearby-dist{
  font-size:11px;font-weight:800;color:var(--lz-sub,#5b6675);
  font-variant-numeric:tabular-nums;
}
.lz-mp-nearby-more{display:contents}
.lz-mp-nearby-toggle,.lz-mp-nearby-dismiss{display:none}
.lz-mp-act-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;gap:5px;
  height:28px;padding:0 10px;border-radius:8px;
  background:var(--lz-surface-soft,#eef2f7);color:var(--lz-ink,#14181f);
  border:1.8px solid var(--lz-ink,#14181f);
  font:800 12px/1 var(--font-ui);white-space:nowrap;
  transition:background .12s,transform .12s,box-shadow .12s;
}
.lz-mp-act-btn svg{width:14px;height:14px;flex:none}
.lz-mp-ride-lbl{display:inline-flex;align-items:center;gap:5px}
.lz-mp-ride-lbl svg,.lz-mp-ride-bar-btn svg{width:14px;height:14px;flex:none}
.lz-mp-act-btn:hover{
  background:var(--lz-lime,#ccf73a);
  transform:translateY(-1px);
  box-shadow:2px 2px 0 #14181f;
}
.lz-mp-act-btn.primary{
  background:var(--lz-lime,#ccf73a);
  box-shadow:2px 2px 0 #14181f;
}
.lz-mp-act-btn.ride{
  background:#00d2a0;color:#14181f;
  box-shadow:2px 2px 0 #14181f;
}
.lz-mp-act-btn.ride:hover{
  background:#2ce8ba;
}
.lz-mp-act-btn.report{
  background:#fff1f2;color:#be123c;border-color:#ff4d5a;
}
.lz-mp-act-btn.report svg{width:13px;height:13px;flex:none}
.lz-mp-act-btn.report:hover{
  background:#ff4d5a;color:#ffffff;border-color:#14181f;
}
.lz-mp-act-btn.friend{
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 rgba(20,24,31,.14);
}
.lz-mp-act-btn.friend svg{width:14px;height:14px;flex:none}
.lz-mp-act-btn.friend:hover:not(:disabled){
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 #14181f;
}
.lz-mp-act-btn.friend.is-friend{
  background:var(--lz-jade-bg,#e6faf4);color:var(--lz-jade-ink,#0c6b58);
  border-color:var(--lz-jade,#00b894);cursor:default;box-shadow:none;
}
.lz-mp-act-btn.friend.is-pending{
  background:var(--lz-surface-soft,#eef2f7);color:var(--lz-sub,#5b6675);
  border-color:var(--lz-border-soft,#cbd5e1);cursor:default;box-shadow:none;
}
.lz-mp-act-btn.friend.is-accept{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 #14181f;
}
.lz-mp-act-btn[hidden]{display:none!important}
.lz-mp-act-kbd{
  display:inline-grid;place-items:center;
  min-width:17px;height:16px;padding:0 4px;border-radius:4px;
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10px/1 var(--font-ui);
}
.lz-mp-act-kbd[hidden]{display:none!important}

/* ===== 车主收到的上车申请弹窗（顶部悬浮，不阻塞开车） ===== */
.lz-mp-ride-req{
  pointer-events:auto;
  position:fixed;top:76px;left:50%;transform:translateX(-50%);z-index:44;
  width:min(380px,calc(100vw - 28px));
  padding:12px 14px 10px;border-radius:16px;
  background:#ffffff;color:#14181f;
  border:2.5px solid #14181f;
  box-shadow:5px 5px 0 #ccf73a, 0 12px 30px rgba(20,24,31,.22);
  display:flex;flex-direction:column;gap:9px;
}
.lz-mp-ride-req[hidden]{display:none!important}
.lz-mp-ride-req-hd{
  display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:900;line-height:1.35;
}
.lz-mp-ride-req-tag{
  flex:none;padding:2px 7px;border-radius:6px;
  background:#14181f;color:#ccf73a;font-size:11px;font-weight:900;
}
.lz-mp-ride-req-actions{
  display:flex;align-items:center;gap:8px;
}
.lz-mp-ride-req-btn{
  all:unset;box-sizing:border-box;cursor:pointer;flex:1;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  height:34px;padding:0 12px;border-radius:10px;
  border:2px solid #14181f;font:900 12.5px/1 var(--font-ui);
  transition:transform .12s,background .12s,box-shadow .12s;
}
.lz-mp-ride-req-btn.accept{
  background:#ccf73a;color:#14181f;box-shadow:2.5px 2.5px 0 #14181f;
}
.lz-mp-ride-req-btn.accept:hover{background:#dbff5c;transform:translateY(-1px)}
.lz-mp-ride-req-btn.decline{
  background:#eef2f7;color:#334155;
}
.lz-mp-ride-req-btn.decline:hover{background:#e2e8f0}
.lz-mp-ride-req-bar{
  height:4px;border-radius:99px;background:#e2e8f0;overflow:hidden;
}
.lz-mp-ride-req-fill{
  height:100%;width:100%;background:#00b894;transform-origin:left center;
}

/* ===== 乘客乘车条 / 车主乘客列表条（动态避让 #interact-tip 绝不重叠！） ===== */
.lz-mp-ride-bar{
  pointer-events:auto;
  position:fixed;left:50%;bottom:68px;transform:translateX(-50%);z-index:34;
  display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;
  padding:7px 12px;border-radius:14px;
  background:#14181f;color:#ffffff;
  border:2px solid #ccf73a;
  box-shadow:4px 4px 0 rgba(20,24,31,.28);
  font-size:12.5px;font-weight:800;max-width:calc(100vw - 28px);
  transition:bottom .18s cubic-bezier(.2,.8,.2,1);
}
body[data-hud-tip="1"] .lz-mp-ride-bar{bottom:116px}
.lz-mp-ride-bar[hidden]{display:none!important}
.lz-mp-ride-bar-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;gap:5px;
  height:26px;padding:0 9px;border-radius:8px;
  background:#ccf73a;color:#14181f;border:1.5px solid #14181f;
  font:900 11.5px/1 var(--font-ui);
}
.lz-mp-ride-bar-btn.secondary{
  background:#2d3646;color:#f8fafc;border-color:#475569;
}
.lz-mp-ride-bar-btn:hover{filter:brightness(1.08)}
`;

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInteractText(ev) {
  const from = ev.isFromSelf ? '你' : (ev.fromNick || '柳州市民');
  const to = ev.isTargetSelf ? '你' : (ev.targetNick || '附近市民');
  switch (ev.kind) {
    case 'noodle':
    case 'luosifen':
      return `${from} 请 ${to} 嗦了一碗螺蛳粉`;
    case 'like':
    case 'heart':
      return `${from} 给 ${to} 点了个赞`;
    case 'honk':
    case 'horn':
      return `${from} 向 ${to} 鸣笛打招呼`;
    case 'wave':
    case 'greet':
    default:
      return `${from} 向 ${to} 挥手打招呼`;
  }
}

const REPORT_FLAG_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 3.4v13.2"/><path d="M4.5 4.2h10.2l-1.9 3.6 1.9 3.6H4.5"/></svg>`;
const MUTE_BAN_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M5.2 5.2l9.6 9.6"/></svg>`;
const FRIENDS_USERS_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.4" cy="7.2" r="2.6"/><path d="M2.8 15.8c.5-2.6 2.3-4.1 4.6-4.1s4.1 1.5 4.6 4.1"/><circle cx="13.8" cy="7.8" r="2.1"/><path d="M12.5 11.8c1.9.1 3.7 1.3 4.3 3.7"/></svg>`;
const ADD_FRIEND_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="7" r="2.7"/><path d="M3 16c.6-2.7 2.4-4.2 5-4.2 2 0 3.5.9 4.4 2.5"/><path d="M15.2 6.8v5.2M12.6 9.4h5.2"/></svg>`;
const FRIEND_CHECK_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.4l3.8 3.8 7.8-8.2"/></svg>`;
const NOODLE_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 10.2h13.6a6.8 6.8 0 0 1-13.6 0z"/><path d="M7.2 16.8h5.6"/><path d="M7.4 7.6c0-1.2.8-1.8.8-3M10.4 7.6c0-1.2.8-1.8.8-3M13.2 7.6l3-3.6"/></svg>`;
const HEART_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M10 16.5s-6.2-3.9-6.2-8.2A3.6 3.6 0 0 1 10 5.9a3.6 3.6 0 0 1 6.2 2.4c0 4.3-6.2 8.2-6.2 8.2z"/></svg>`;
const CAR_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 11.4l1.4-4.2A1.6 1.6 0 0 1 6.1 6h7.8a1.6 1.6 0 0 1 1.5 1.2l1.4 4.2"/><rect x="2.4" y="11" width="15.2" height="4" rx="1.4"/><circle cx="5.8" cy="15.6" r="1.3"/><circle cx="14.2" cy="15.6" r="1.3"/></svg>`;
const BIKE_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.2" cy="14.2" r="2.6"/><circle cx="14.8" cy="14.2" r="2.6"/><path d="M5.2 14.2L8.4 8.4h3.6l2.8 5.8M11.6 5.6h2.6"/></svg>`;
const SPARK_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.6l1.7 5.2L17 9.5l-5.3 1.7L10 16.6l-1.7-5.4L3 9.5l5.3-1.7L10 2.6z"/></svg>`;

function formatMuteCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function createMultiplayerHUD({
  onSendChat = null,
  onSendInteract = null,
  onRequestRide = null,
  onRespondRide = null,
  onLeaveRide = null,
  onKickPassenger = null,
  onToggleRideView = null,
  onCheerRide = null,
  onReportPlayer = null,
  onOpenFriends = null,
  onOpenSponsor = null,
  onAddNearbyFriend = null,
  getFriendRelation = null,
  onInputFocusChange = null,
  canAcceptHotkeys = null,
  sound = null,
} = {}) {
  let styleEl = document.getElementById('lz-mp-hud-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'lz-mp-hud-style';
    styleEl.textContent = MP_HUD_CSS;
    document.head.appendChild(styleEl);
  }

  const root = document.createElement('div');
  root.id = 'lz-mp-hud';
  root.hidden = true;
  root.innerHTML = `
    <div class="lz-mp-top-right">
      <div class="lz-mp-tr-row">
        <button type="button" class="lz-mp-friends-btn" data-mp-friends-btn title="我的柳州好友与私聊 (I)">
          ${FRIENDS_USERS_SVG}
          <span>好友</span>
          <span class="lz-mp-unread" data-mp-friends-unread hidden>0</span>
          <kbd>I</kbd>
        </button>
        <button type="button" class="lz-mp-pill" data-mp-pill title="点击打开/收起联机聊天室（按 Enter 快速发言）">
          <span class="lz-mp-dot connecting" data-mp-dot></span>
          <span data-mp-status-text>连接中…</span>
          <span class="lz-mp-unread" data-mp-unread hidden>0</span>
        </button>
      </div>
      <button type="button" class="lz-mp-sponsor-btn" data-mp-sponsor-btn title="为爱发电 · 完全自愿请作者嗦碗粉 (Z)">
        ${HEART_SVG}
        <span data-mp-sponsor-label>请作者嗦碗粉</span>
        <kbd>Z</kbd>
      </button>
    </div>

    <div class="lz-mp-chat-wrap">
      <div class="lz-mp-peek" data-mp-peek></div>
      <section class="lz-mp-drawer" data-mp-drawer hidden aria-label="联机聊天">
        <header class="lz-mp-drawer-head">
          <div class="lz-mp-drawer-title">
            <span class="lz-mp-drawer-tag">LIVE</span>
            <span>柳州联机频道</span>
          </div>
          <div class="lz-mp-drawer-actions">
            <button type="button" class="lz-mp-scope-btn active" data-mp-scope="nearby">附近</button>
            <button type="button" class="lz-mp-scope-btn" data-mp-scope="world">全城</button>
            <button type="button" class="lz-mp-min-btn" data-mp-close title="收起聊天框">×</button>
          </div>
        </header>
        <div class="lz-mp-feed" data-mp-feed>
          <div class="lz-mp-feed-empty" data-mp-empty>与柳州市民聊天 · 在下方输入消息</div>
        </div>
        <div class="lz-mp-mute-bar" data-mp-mute-bar hidden>
          <span class="lz-mp-mute-pill">${MUTE_BAN_SVG}<span data-mp-mute-text>禁言中 剩余 00:00</span></span>
          <span>暂无法发送消息</span>
        </div>
        <form class="lz-mp-form" data-mp-form>
          <input type="text" class="lz-mp-input" data-mp-input maxlength="120" autocomplete="off" placeholder="在附近说点什么…" />
          <button type="submit" class="lz-mp-send" data-mp-send>发送</button>
        </form>
      </section>
    </div>

    <div class="lz-mp-nearby" data-mp-nearby data-touch-expanded="0" hidden>
      <div class="lz-mp-nearby-who" data-mp-nearby-who>
        <span data-mp-nearby-badge class="lz-mp-msg-res" hidden>居民</span>
        <span data-mp-nearby-name class="lz-mp-nearby-name">市民</span>
        <span data-mp-nearby-dist class="lz-mp-nearby-dist">3.0m</span>
      </div>
      <button type="button" class="lz-mp-act-btn ride" data-mp-ride-req hidden title="按 Y 向车主申请搭车 / 上车"><span data-mp-ride-label>${CAR_SVG} 申请上车</span> <span class="lz-mp-act-kbd" data-mp-ride-kbd>Y</span></button>
      <button type="button" class="lz-mp-nearby-toggle" data-mp-nearby-toggle aria-expanded="false" title="展开或收起附近玩家互动">互动 ▾</button>
      <button type="button" class="lz-mp-nearby-dismiss" data-mp-nearby-dismiss aria-label="暂时隐藏" title="暂时隐藏该玩家提示">✕</button>
      <div class="lz-mp-nearby-more" data-mp-nearby-more>
        <button type="button" class="lz-mp-act-btn" data-mp-interact="noodle">${NOODLE_SVG} 请嗦粉</button>
        <button type="button" class="lz-mp-act-btn" data-mp-interact="like">${HEART_SVG} 点赞</button>
        <button type="button" class="lz-mp-act-btn friend" data-mp-add-friend hidden title="加为柳州好友">${ADD_FRIEND_SVG}<span data-mp-add-friend-label>加好友</span></button>
        <button type="button" class="lz-mp-act-btn report" data-mp-report-nearby title="举报该玩家">${REPORT_FLAG_SVG}<span>举报</span></button>
      </div>
    </div>

    <div class="lz-mp-ride-req" data-mp-ride-popup hidden role="status" aria-live="polite" aria-label="上车申请">
      <div class="lz-mp-ride-req-hd">
        <span class="lz-mp-ride-req-tag">乘车申请</span>
        <span data-mp-ride-req-text>有玩家申请上车</span>
      </div>
      <div class="lz-mp-ride-req-actions">
        <button type="button" class="lz-mp-ride-req-btn accept" data-mp-ride-accept>✓ 同意上车 <span class="lz-mp-act-kbd">Y</span></button>
        <button type="button" class="lz-mp-ride-req-btn decline" data-mp-ride-decline>✕ 拒绝 <span class="lz-mp-act-kbd">N</span></button>
      </div>
      <div class="lz-mp-ride-req-bar"><div class="lz-mp-ride-req-fill" data-mp-ride-fill></div></div>
    </div>


    <div class="lz-mp-ride-bar" data-mp-ride-bar hidden></div>
  `;
  document.body.appendChild(root);

  const pillEl = root.querySelector('[data-mp-pill]');
  const friendsBtnEl = root.querySelector('[data-mp-friends-btn]');
  const friendsUnreadEl = root.querySelector('[data-mp-friends-unread]');
  const sponsorBtnEl = root.querySelector('[data-mp-sponsor-btn]');
  const sponsorLabelEl = root.querySelector('[data-mp-sponsor-label]');
  if (typeof document !== 'undefined' && document.body && sponsorBtnEl) {
    document.body.classList.toggle('lz-has-sponsor-pill', !sponsorBtnEl.hidden);
  }
  const dotEl = root.querySelector('[data-mp-dot]');
  const statusTextEl = root.querySelector('[data-mp-status-text]');
  const unreadEl = root.querySelector('[data-mp-unread]');
  const peekEl = root.querySelector('[data-mp-peek]');
  const drawerEl = root.querySelector('[data-mp-drawer]');
  const feedEl = root.querySelector('[data-mp-feed]');
  const formEl = root.querySelector('[data-mp-form]');
  const inputEl = root.querySelector('[data-mp-input]');
  const sendBtnEl = root.querySelector('[data-mp-send]');
  const muteBarEl = root.querySelector('[data-mp-mute-bar]');
  const muteTextEl = root.querySelector('[data-mp-mute-text]');
  const nearbyEl = root.querySelector('[data-mp-nearby]');
  const nearbyWhoEl = root.querySelector('[data-mp-nearby-who]');
  const nearbyToggleBtnEl = root.querySelector('[data-mp-nearby-toggle]');
  const nearbyDismissBtnEl = root.querySelector('[data-mp-nearby-dismiss]');
  const nearbyBadgeEl = root.querySelector('[data-mp-nearby-badge]');
  const nearbyNameEl = root.querySelector('[data-mp-nearby-name]');
  const nearbyDistEl = root.querySelector('[data-mp-nearby-dist]');
  const rideReqBtnEl = root.querySelector('[data-mp-ride-req]');
  const rideReqLabelEl = root.querySelector('[data-mp-ride-label]');
  const rideReqKbdEl = root.querySelector('[data-mp-ride-kbd]');
  const addFriendBtnEl = root.querySelector('[data-mp-add-friend]');
  const ridePopupEl = root.querySelector('[data-mp-ride-popup]');
  const ridePopupTextEl = root.querySelector('[data-mp-ride-req-text]');
  const ridePopupFillEl = root.querySelector('[data-mp-ride-fill]');
  const rideAcceptBtnEl = root.querySelector('[data-mp-ride-accept]');
  const rideDeclineBtnEl = root.querySelector('[data-mp-ride-decline]');
  const rideBarEl = root.querySelector('[data-mp-ride-bar]');
  const releaseRideRow=observeActions({ride:rideBarEl,nearby:nearbyEl});

  let visible = false;
  let drawerOpen = false;
  let chatInputFocused = false;
  let scope = 'nearby';
  let unreadCount = 0;
  let nearbyPeer = null;
  let touchNearbyExpanded = false;
  let dismissedNearbyPeerId = '';
  let lastInteractSentAt = 0;
  let lastRideReqSentAt = 0;
  const rideReqQueue = []; // [{ reqId, fromId, fromNick, vehId, vehName, expiresAt, durationMs }]
  let rideReqTimer = 0;
  let activePassengerRide = null;
  let hostPassengers = [];
  const feedItems = [];
  let reportPlayerHandler = typeof onReportPlayer === 'function' ? onReportPlayer : null;
  let mutedUntilMs = 0;
  let muteTimer = 0;
  let chatFlags = { world: true, nearby: true };
  let isGuestMode = false;

  // rAF DOM 批处理状态（百人广场聊天气泡爆发时每帧至多一次合并挂载 + 一次 scrollHeight 读取，零逐条强制回流）
  const pendingFeedNodes = [];
  const pendingPeekItems = [];
  let pendingUnreadDelta = 0;
  let feedEmptyRemoved = false;
  let flushRafId = 0;

  // 状态栏与近距交互条脏检查缓存（60fps 轮询零冗余 DOM 写入）
  let lastStatusSig = '';
  let lastNearbyHidden = true;
  let lastNearbyId = '';
  let lastNearbyNick = '';
  let lastNearbyRes = false;
  let lastNearbyDistStr = '';
  let lastNearbyRideKey = '';
  let lastRideKbdSuppressed = false;
  let lastNearbyFriendKey = '';
  let lastFriendsUnreadCount = -1;

  function setFriendsUnreadCount(count) {
    const n = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0;
    if (n === lastFriendsUnreadCount) return;
    lastFriendsUnreadCount = n;
    if (!friendsUnreadEl) return;
    if (n > 0) {
      friendsUnreadEl.hidden = false;
      friendsUnreadEl.textContent = n > 99 ? '99+' : String(n);
    } else {
      friendsUnreadEl.hidden = true;
    }
  }

  function syncNearbyFriendBtn({ force = false } = {}) {
    if (!addFriendBtnEl) return;
    if (!nearbyPeer) {
      if (lastNearbyFriendKey !== 'hidden' || force) {
        lastNearbyFriendKey = 'hidden';
        addFriendBtnEl.hidden = true;
      }
      return;
    }
    const hasRegisteredIdentity = Boolean(
      (typeof nearbyPeer.userId === 'string' && nearbyPeer.userId.trim()) ||
      (typeof nearbyPeer.residentNo === 'string' && nearbyPeer.residentNo.trim())
    );
    const rel =
      hasRegisteredIdentity && typeof getFriendRelation === 'function'
        ? String(getFriendRelation(nearbyPeer) || 'none')
        : hasRegisteredIdentity
          ? 'none'
          : 'guest';
    if (!hasRegisteredIdentity || rel === 'self') {
      if (lastNearbyFriendKey !== 'hidden' || force) {
        lastNearbyFriendKey = 'hidden';
        addFriendBtnEl.hidden = true;
      }
      return;
    }
    const key = `${nearbyPeer.userId || ''}|${nearbyPeer.residentNo || ''}|${rel}`;
    if (!force && key === lastNearbyFriendKey) return;
    lastNearbyFriendKey = key;

    addFriendBtnEl.hidden = false;
    addFriendBtnEl.classList.remove('is-friend', 'is-pending', 'is-accept');
    if (rel === 'friend') {
      addFriendBtnEl.classList.add('is-friend');
      addFriendBtnEl.disabled = true;
      addFriendBtnEl.title = '你们已是柳州好友';
      addFriendBtnEl.innerHTML = `${FRIEND_CHECK_SVG}<span data-mp-add-friend-label>已是好友</span>`;
    } else if (rel === 'pending_out') {
      addFriendBtnEl.classList.add('is-pending');
      addFriendBtnEl.disabled = true;
      addFriendBtnEl.title = '已发送好友申请，等待对方确认';
      addFriendBtnEl.innerHTML = `${ADD_FRIEND_SVG}<span data-mp-add-friend-label>已申请</span>`;
    } else if (rel === 'pending_in') {
      addFriendBtnEl.classList.add('is-accept');
      addFriendBtnEl.disabled = false;
      addFriendBtnEl.title = '对方已向你发送好友申请，点击立即同意';
      addFriendBtnEl.innerHTML = `${FRIEND_CHECK_SVG}<span data-mp-add-friend-label>同意好友</span>`;
    } else {
      addFriendBtnEl.disabled = false;
      addFriendBtnEl.title = '向该市民发送好友申请';
      addFriendBtnEl.innerHTML = `${ADD_FRIEND_SVG}<span data-mp-add-friend-label>加好友</span>`;
    }
  }

  function refreshNearbyFriendState() {
    syncNearbyFriendBtn({ force: true });
  }

  function setChatInputFocused(focused) {
    const next = Boolean(focused);
    if (chatInputFocused === next) return;
    chatInputFocused = next;
    onInputFocusChange?.(next);
  }

  function releaseChatInputFocus() {
    const wasFocused = chatInputFocused || document.activeElement === inputEl;
    if (document.activeElement === inputEl) {
      try {
        inputEl.blur();
      } catch {
        /* ignore */
      }
    }
    if (wasFocused) {
      setChatInputFocused(false);
    }
  }

  function syncBodyMpDockFlags() {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.dataset.mpNearby = visible && nearbyEl && !nearbyEl.hidden ? '1' : '0';
    document.body.dataset.mpRidebar = visible && rideBarEl && !rideBarEl.hidden ? '1' : '0';
  }

  function setVisible(on) {
    const next = Boolean(on);
    if (visible === next) return;
    if (!next) {
      releaseChatInputFocus();
    }
    visible = next;
    root.hidden = !visible;
    syncBodyMpDockFlags();
  }

  function updateUnreadBadge() {
    if (unreadCount > 0 && !drawerOpen) {
      unreadEl.hidden = false;
      unreadEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    } else {
      unreadEl.hidden = true;
    }
  }

  function flushPendingDom() {
    flushRafId = 0;
    let didAppendFeed = false;

    if (pendingFeedNodes.length > 0) {
      if (!feedEmptyRemoved) {
        const empty = feedEl.querySelector('.lz-mp-feed-empty');
        if (empty) empty.remove();
        feedEmptyRemoved = true;
      }
      // 单帧超过 60 条突发消息时仅保留最新 60 条，避免无意义创建后立刻被裁掉的节点
      const startIdx = pendingFeedNodes.length > 60 ? pendingFeedNodes.length - 60 : 0;
      const frag = document.createDocumentFragment();
      for (let i = startIdx; i < pendingFeedNodes.length; i++) {
        frag.appendChild(pendingFeedNodes[i]);
      }
      pendingFeedNodes.length = 0;
      feedEl.appendChild(frag);
      while (feedEl.children.length > 60) {
        feedEl.firstElementChild.remove();
      }
      didAppendFeed = true;
    }

    if (pendingUnreadDelta > 0) {
      if (!drawerOpen) {
        unreadCount += pendingUnreadDelta;
        updateUnreadBadge();
      }
      pendingUnreadDelta = 0;
    }

    if (pendingPeekItems.length > 0) {
      if (!drawerOpen && visible) {
        const startIdx = pendingPeekItems.length > 3 ? pendingPeekItems.length - 3 : 0;
        const frag = document.createDocumentFragment();
        const addedLines = [];
        for (let i = startIdx; i < pendingPeekItems.length; i++) {
          const item = pendingPeekItems[i];
          const line = document.createElement('div');
          line.className = `lz-mp-peek-line${item.isEvent ? ' event' : ''}`;
          line.innerHTML = item.html;
          frag.appendChild(line);
          addedLines.push(line);
        }
        peekEl.appendChild(frag);
        while (peekEl.children.length > 3) {
          peekEl.firstElementChild.remove();
        }
        for (let i = 0; i < addedLines.length; i++) {
          const line = addedLines[i];
          setTimeout(() => {
            if (line.parentNode) line.remove();
          }, 5200);
        }
      }
      pendingPeekItems.length = 0;
    }

    // 每帧至多触碰一次 scrollHeight（且仅在抽屉展开可见时执行），彻底消灭每条消息一次的同步布局回流
    if (didAppendFeed && drawerOpen) {
      feedEl.scrollTop = feedEl.scrollHeight;
    }
  }

  function scheduleDomFlush() {
    if (flushRafId) return;
    if (typeof requestAnimationFrame === 'function') {
      flushRafId = requestAnimationFrame(flushPendingDom);
    } else {
      flushPendingDom();
    }
  }

  function setDrawerOpen(open) {
    drawerOpen = Boolean(open);
    if (!drawerOpen) {
      releaseChatInputFocus();
    }
    drawerEl.hidden = !drawerOpen;
    pillEl.classList.toggle('open', drawerOpen);
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.mpChatOpen = drawerOpen ? '1' : '0';
    }
    if (drawerOpen) {
      unreadCount = 0;
      pendingUnreadDelta = 0;
      updateUnreadBadge();
      peekEl.innerHTML = '';
      pendingPeekItems.length = 0;
      if (flushRafId) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(flushRafId);
        flushPendingDom();
      }
      feedEl.scrollTop = feedEl.scrollHeight;
    }
  }

  function toggleDrawer() {
    sound?.playUiClick?.();
    setDrawerOpen(!drawerOpen);
  }

  function openChatInput() {
    if (!visible) return;
    setDrawerOpen(true);
    setTimeout(() => {
      if (!visible || !drawerOpen || !inputEl || inputEl.disabled) return;
      inputEl.focus();
    }, 0);
  }

  function isCurrentlyMuted() {
    return mutedUntilMs > Date.now();
  }

  function isScopeEnabled(sc = scope) {
    return sc === 'world' ? chatFlags.world !== false : chatFlags.nearby !== false;
  }

  function syncChatInputState() {
    const now = Date.now();
    const mutedRem = mutedUntilMs - now;
    const muted = mutedRem > 0;
    const scopeAllowed = isScopeEnabled(scope);

    root.querySelectorAll('[data-mp-scope]').forEach((btn) => {
      const btnScope = btn.dataset.mpScope === 'world' ? 'world' : 'nearby';
      const enabled = isScopeEnabled(btnScope);
      btn.disabled = !enabled;
      btn.classList.toggle('flag-off', !enabled);
      btn.title = enabled ? '' : '该频道临时维护中';
    });

    if (muteBarEl && muteTextEl) {
      if (muted) {
        muteBarEl.hidden = false;
        muteTextEl.textContent = `禁言中 剩余 ${formatMuteCountdown(mutedRem)}`;
      } else {
        muteBarEl.hidden = true;
      }
    }

    const guestWorldLocked = isGuestMode && scope === 'world';
    const locked = muted || !scopeAllowed || guestWorldLocked;
    if (inputEl) {
      if (locked) {
        releaseChatInputFocus();
      }
      inputEl.disabled = locked;
      if (muted) {
        inputEl.placeholder = `禁言中 剩余 ${formatMuteCountdown(mutedRem)}`;
      } else if (!scopeAllowed) {
        inputEl.placeholder = '该频道临时维护中';
      } else if (guestWorldLocked) {
        inputEl.placeholder = '请先登录居民账号后再在全城频道发言';
      } else {
        const isTouchMode = Boolean(typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active'));
        if (isTouchMode) {
          inputEl.placeholder = scope === 'world' ? '向全城喊话…' : '在附近说点什么…';
        } else {
          inputEl.placeholder = scope === 'world' ? '向全城喊话… (Enter 发送)' : '在附近说点什么… (Enter 发送)';
        }
      }
    }
    if (sendBtnEl) {
      sendBtnEl.disabled = locked;
    }
  }

  function setGuestMode(guest) {
    const next = Boolean(guest);
    if (next === isGuestMode) return;
    isGuestMode = next;
    syncChatInputState();
  }

  function clearMuteTimer() {
    if (muteTimer) {
      clearInterval(muteTimer);
      muteTimer = 0;
    }
  }

  function setMutedUntil(tsMs) {
    clearMuteTimer();
    const n = Number(tsMs);
    mutedUntilMs = Number.isFinite(n) && n > Date.now() ? Math.floor(n) : 0;
    syncChatInputState();
    if (mutedUntilMs > Date.now()) {
      muteTimer = setInterval(() => {
        if (mutedUntilMs <= Date.now()) {
          mutedUntilMs = 0;
          clearMuteTimer();
        }
        syncChatInputState();
      }, 1000);
    }
  }

  function setChatFlags({ world = true, nearby = true } = {}) {
    chatFlags = {
      world: world !== false,
      nearby: nearby !== false,
    };
    syncChatInputState();
  }

  function setOnReportPlayer(fn) {
    reportPlayerHandler = typeof fn === 'function' ? fn : null;
  }

  function setScope(nextScope) {
    const candidate = nextScope === 'world' ? 'world' : 'nearby';
    scope = candidate;
    root.querySelectorAll('[data-mp-scope]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mpScope === scope);
    });
    syncChatInputState();
  }

  function setStatus(status = {}) {
    const st = status.state || (status.connected ? 'connected' : 'disconnected');
    const count = Math.max(1, Number(status.onlineCount) || 1);
    const rtt = Number(status.rttMs) || 0;
    const sig = `${st}|${count}|${rtt}`;
    if (sig === lastStatusSig) return;
    lastStatusSig = sig;

    dotEl.classList.remove('online', 'connecting', 'offline');
    if (st === 'connected') {
      dotEl.classList.add('online');
      statusTextEl.textContent = rtt > 0 ? `联机中 · ${count} 人在线 · ${rtt}ms` : `联机中 · ${count} 人在线`;
    } else if (st === 'connecting') {
      dotEl.classList.add('connecting');
      statusTextEl.textContent = '联机重连中…';
    } else {
      dotEl.classList.add('offline');
      statusTextEl.textContent = '联机离线';
    }
  }

  function queuePeekLine(html, isEvent = false) {
    if (drawerOpen || !visible) return;
    pendingPeekItems.push({ html, isEvent });
    if (pendingPeekItems.length > 6) {
      pendingPeekItems.splice(0, pendingPeekItems.length - 3);
    }
    scheduleDomFlush();
  }

  function queueFeedNode(node, record) {
    feedItems.push(record);
    if (feedItems.length > 60) feedItems.shift();
    pendingFeedNodes.push(node);
    if (pendingFeedNodes.length > 120) {
      pendingFeedNodes.splice(0, pendingFeedNodes.length - 60);
    }
    if (!drawerOpen) {
      pendingUnreadDelta += 1;
    }
    scheduleDomFlush();
  }

  function pushChat(msg) {
    if (!msg || !msg.text) return;
    const div = document.createElement('div');
    div.className = `lz-mp-msg${msg.isSelf ? ' self' : ''}`;
    const scopeLabel = msg.scope === 'world' ? '全城' : '附近';
    const scopeCls = msg.scope === 'world' ? ' world' : '';
    const resTag = msg.residentNo
      ? '<span class="lz-mp-msg-res">居民</span>'
      : '<span class="lz-mp-msg-guest">游客</span>';
    const safeNick = escapeHtml(msg.nick || '柳州市民');
    const safeText = escapeHtml(msg.text);
    const reportBtnHtml = !msg.isSelf
      ? `<button type="button" class="lz-mp-report-btn" data-mp-report-chat title="举报该发言">${REPORT_FLAG_SVG}<span>举报</span></button>`
      : '';
    if (!msg.isSelf) {
      div.dataset.targetUserId = String(msg.userId || msg.id || '');
      div.dataset.targetNick = String(msg.nick || '柳州市民');
      div.dataset.snippet = String(msg.text || '').slice(0, 200);
    }
    div.innerHTML = `<span class="lz-mp-msg-scope${scopeCls}">${scopeLabel}</span>${resTag}<span class="lz-mp-msg-nick">${safeNick}:</span><span>${safeText}</span>${reportBtnHtml}`;
    queueFeedNode(div, { type: 'chat', ...msg });
    queuePeekLine(`<span class="lz-mp-msg-scope${scopeCls}">${scopeLabel}</span><span class="lz-mp-msg-nick">${safeNick}:</span>${safeText}`, false);
  }

  function pushInteract() {
    // 柳州联机频道仅显示玩家打字聊天；打招呼 / 请嗦粉 / 点赞 / 鸣笛不刷入聊天框与左下角预览行
  }

  function pushSystem(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const div = document.createElement('div');
    div.className = 'lz-mp-msg system';
    div.textContent = clean;
    queueFeedNode(div, { type: 'system', text: clean, ts: Date.now() });
  }

  function isTouchHudActive() {
    return typeof document !== 'undefined' && Boolean(document.body?.classList?.contains('lz-touch-active'));
  }

  function setTouchNearbyExpanded(open) {
    const next = Boolean(open);
    touchNearbyExpanded = next;
    if (nearbyEl) {
      nearbyEl.dataset.touchExpanded = next ? '1' : '0';
    }
    if (nearbyToggleBtnEl) {
      nearbyToggleBtnEl.textContent = next ? '收起 ▴' : '互动 ▾';
      nearbyToggleBtnEl.setAttribute('aria-expanded', next ? 'true' : 'false');
    }
  }

  function setNearbyPeer(peer) {
    nearbyPeer = peer || null;
    if (!nearbyPeer) {
      dismissedNearbyPeerId = '';
      if (touchNearbyExpanded) setTouchNearbyExpanded(false);
      if (!lastNearbyHidden) {
        nearbyEl.hidden = true;
        lastNearbyHidden = true;
        lastNearbyId = '';
        lastNearbyNick = '';
        lastNearbyRes = false;
        lastNearbyDistStr = '';
        lastNearbyRideKey = '';
        syncNearbyFriendBtn();
        syncBodyMpDockFlags();
      }
      return;
    }
    const nextId = String(nearbyPeer.id || '');
    const nextNick = nearbyPeer.nick || '柳州市民';
    const nextRes = Boolean(nearbyPeer.residentNo);
    const nextDistStr = `${Math.max(0.5, Number(nearbyPeer.dist) || 0).toFixed(1)}m`;

    // 触屏端若玩家主动点 ✕ 暂时收起该路人提示，则在离开范围或切换其他路人前保持静默不打扰视野
    if (isTouchHudActive() && dismissedNearbyPeerId && dismissedNearbyPeerId === nextId) {
      if (!lastNearbyHidden) {
        nearbyEl.hidden = true;
        lastNearbyHidden = true;
        syncBodyMpDockFlags();
      }
      return;
    }
    if (nextId !== lastNearbyId) {
      if (dismissedNearbyPeerId && dismissedNearbyPeerId !== nextId) {
        dismissedNearbyPeerId = '';
      }
      if (touchNearbyExpanded) setTouchNearbyExpanded(false);
    }

    if (lastNearbyHidden) {
      nearbyEl.hidden = false;
      lastNearbyHidden = false;
      syncBodyMpDockFlags();
    }
    if (nextId !== lastNearbyId || nextNick !== lastNearbyNick) {
      nearbyNameEl.textContent = nextNick;
      lastNearbyId = nextId;
      lastNearbyNick = nextNick;
    }
    if (nextRes !== lastNearbyRes) {
      nearbyBadgeEl.hidden = !nextRes;
      lastNearbyRes = nextRes;
    }
    if (nextDistStr !== lastNearbyDistStr) {
      nearbyDistEl.textContent = nextDistStr;
      lastNearbyDistStr = nextDistStr;
    }
    const canRide = Boolean(!activePassengerRide && nearbyPeer.boardableVehId);
    const rideKey = canRide ? `${nearbyPeer.boardableVehId}|${nearbyPeer.boardableIsTwoWheeler ? 1 : 0}` : '';
    if (rideKey !== lastNearbyRideKey) {
      lastNearbyRideKey = rideKey;
      if (rideReqBtnEl) {
        rideReqBtnEl.hidden = !canRide;
        if (canRide && rideReqLabelEl) {
          rideReqLabelEl.innerHTML = nearbyPeer.boardableIsTwoWheeler ? `${BIKE_SVG} 申请搭车` : `${CAR_SVG} 申请上车`;
        }
      }
    }
    syncNearbyFriendBtn();
  }

  function renderRideBar() {
    if (!rideBarEl) return;
    if (activePassengerRide) {
      rideBarEl.hidden = false;
      rideBarEl.innerHTML = `
        <span class="lz-mp-ride-lbl">${CAR_SVG} 正在乘坐 <b>${escapeHtml(activePassengerRide.hostNick)}</b> 的${escapeHtml(activePassengerRide.vehName)}</span>
        <button type="button" class="lz-mp-ride-bar-btn" data-mp-ride-cheer>${SPARK_SVG} Space 欢呼</button>
        <button type="button" class="lz-mp-ride-bar-btn" data-mp-ride-leave>E 下车</button>
        <button type="button" class="lz-mp-ride-bar-btn secondary" data-mp-ride-view>V 切换视角</button>
      `;
      syncBodyMpDockFlags();
      return;
    }
    if (hostPassengers.length > 0) {
      rideBarEl.hidden = false;
      const names = hostPassengers.map((p) => escapeHtml(p.passengerNick)).join('、');
      rideBarEl.innerHTML = `
        <span class="lz-mp-ride-lbl">${FRIENDS_USERS_SVG} 车上乘客：<b>${names}</b></span>
        <button type="button" class="lz-mp-ride-bar-btn secondary" data-mp-ride-kick-all>请下车</button>
      `;
      syncBodyMpDockFlags();
      return;
    }
    rideBarEl.hidden = true;
    rideBarEl.innerHTML = '';
    syncBodyMpDockFlags();
  }

  function setActivePassengerRide(info) {
    activePassengerRide = info ? { ...info } : null;
    if (activePassengerRide && rideReqBtnEl) {
      rideReqBtnEl.hidden = true;
      lastNearbyRideKey = '';
    }
    renderRideBar();
  }

  function setHostPassengers(list) {
    hostPassengers = Array.isArray(list) ? list.map((p) => ({ ...p })) : [];
    renderRideBar();
  }

  function clearRidePopupTimer() {
    if (rideReqTimer) {
      clearTimeout(rideReqTimer);
      rideReqTimer = 0;
    }
  }

  function showNextRideRequest() {
    clearRidePopupTimer();
    const now = Date.now();
    while (rideReqQueue.length > 0 && rideReqQueue[0].expiresAt <= now) {
      rideReqQueue.shift();
    }
    if (rideReqQueue.length === 0) {
      if (ridePopupEl) ridePopupEl.hidden = true;
      syncRideKbdHint();
      return;
    }
    const cur = rideReqQueue[0];
    if (ridePopupTextEl) {
      ridePopupTextEl.textContent = `${cur.fromNick} 申请坐上你的${cur.vehName}`;
    }
    if (ridePopupFillEl) {
      const rem = Math.max(200, cur.expiresAt - now);
      ridePopupFillEl.style.transition = 'none';
      ridePopupFillEl.style.transform = `scaleX(${Math.min(1, rem / Math.max(1000, cur.durationMs))})`;
      void ridePopupFillEl.offsetWidth;
      ridePopupFillEl.style.transition = `transform ${rem}ms linear`;
      ridePopupFillEl.style.transform = 'scaleX(0)';
    }
    if (ridePopupEl) ridePopupEl.hidden = false;
    syncRideKbdHint();
    rideReqTimer = setTimeout(() => {
      rideReqTimer = 0;
      if (rideReqQueue.length > 0 && rideReqQueue[0].reqId === cur.reqId) {
        rideReqQueue.shift();
      }
      showNextRideRequest();
    }, Math.max(150, cur.expiresAt - now));
  }

  function pushRideRequest({ reqId, fromId, fromNick, vehId, vehName, expiresInMs = 15000 }) {
    if (!reqId) return;
    const dur = Math.max(3000, Number(expiresInMs) || 15000);
    for (let i = rideReqQueue.length - 1; i >= 0; i--) {
      if (rideReqQueue[i].fromId === fromId || rideReqQueue[i].reqId === reqId) {
        rideReqQueue.splice(i, 1);
      }
    }
    rideReqQueue.push({
      reqId: String(reqId),
      fromId: String(fromId || ''),
      fromNick: String(fromNick || '柳州市民'),
      vehId: String(vehId || ''),
      vehName: String(vehName || vehId || '车辆'),
      durationMs: dur,
      expiresAt: Date.now() + dur,
    });
    sound?.playNinebotUnlock?.();
    showNextRideRequest();
  }

  function respondCurrentRideRequest(accept) {
    if (rideReqQueue.length === 0) return false;
    const cur = rideReqQueue.shift();
    sound?.playUiClick?.();
    onRespondRide?.(cur.reqId, Boolean(accept), cur);
    showNextRideRequest();
    return true;
  }

  function hasNearbyRideTarget() {
    return Boolean(!activePassengerRide && nearbyPeer && nearbyPeer.boardableVehId && onRequestRide);
  }

  function syncRideKbdHint() {
    if (!rideReqKbdEl) return;
    const hasTopPopup = rideReqQueue.length > 0;
    rideReqKbdEl.hidden = Boolean(lastRideKbdSuppressed || hasTopPopup);
  }

  function setRideKeyHintSuppressed(suppressed) {
    const next = Boolean(suppressed);
    if (next === lastRideKbdSuppressed) return;
    lastRideKbdSuppressed = next;
    syncRideKbdHint();
  }

  function triggerRideRequest() {
    if (activePassengerRide || !nearbyPeer || !nearbyPeer.boardableVehId || !onRequestRide) return false;
    const now = Date.now();
    if (now - lastRideReqSentAt < 1200) return false;
    lastRideReqSentAt = now;
    sound?.playUiClick?.();
    onRequestRide(nearbyPeer.id, nearbyPeer.boardableVehId, nearbyPeer);
    return true;
  }

  function triggerInteract(kind) {
    if (!nearbyPeer || !onSendInteract) return false;
    const now = Date.now();
    if (now - lastInteractSentAt < 650) return false;
    lastInteractSentAt = now;
    sound?.playUiClick?.();
    onSendInteract(nearbyPeer.id, kind, nearbyPeer);
    return true;
  }

  pillEl.addEventListener('click', () => toggleDrawer());
  friendsBtnEl?.addEventListener('click', () => {
    sound?.playUiClick?.();
    onOpenFriends?.();
  });
  sponsorBtnEl?.addEventListener('click', () => {
    sound?.playUiClick?.();
    onOpenSponsor?.();
  });

  function setSponsorConfig(cfg) {
    if (!sponsorBtnEl) return;
    const on = cfg ? cfg.enabled !== false : true;
    sponsorBtnEl.hidden = !on;
    if (sponsorLabelEl && typeof cfg?.ctaLabel === 'string' && cfg.ctaLabel.trim()) {
      sponsorLabelEl.textContent = cfg.ctaLabel.trim();
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('lz-has-sponsor-pill', on);
    }
  }
  addFriendBtnEl?.addEventListener('click', () => {
    if (!nearbyPeer || addFriendBtnEl.disabled) return;
    sound?.playUiClick?.();
    onAddNearbyFriend?.({ ...nearbyPeer });
    if (isTouchHudActive()) setTouchNearbyExpanded(false);
  });
  nearbyToggleBtnEl?.addEventListener('click', (e) => {
    e.stopPropagation();
    sound?.playUiClick?.();
    setTouchNearbyExpanded(!touchNearbyExpanded);
  });
  nearbyWhoEl?.addEventListener('click', () => {
    if (!isTouchHudActive()) return;
    sound?.playUiClick?.();
    setTouchNearbyExpanded(!touchNearbyExpanded);
  });
  nearbyDismissBtnEl?.addEventListener('click', (e) => {
    e.stopPropagation();
    sound?.playUiClick?.();
    dismissedNearbyPeerId = String(nearbyPeer?.id || '');
    setTouchNearbyExpanded(false);
    if (nearbyEl) {
      nearbyEl.hidden = true;
      lastNearbyHidden = true;
      syncBodyMpDockFlags();
    }
  });
  root.querySelector('[data-mp-close]')?.addEventListener('click', () => {
    sound?.playUiClick?.();
    setDrawerOpen(false);
  });
  root.querySelectorAll('[data-mp-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      sound?.playUiClick?.();
      setScope(btn.dataset.mpScope);
    });
  });

  feedEl.addEventListener('click', (e) => {
    const repBtn = e.target.closest('[data-mp-report-chat]');
    if (!repBtn) return;
    const row = repBtn.closest('.lz-mp-msg');
    if (!row) return;
    sound?.playUiClick?.();
    reportPlayerHandler?.({
      targetUserId: row.dataset.targetUserId || '',
      targetNick: row.dataset.targetNick || '柳州市民',
      category: 'chat',
      snippet: row.dataset.snippet || '',
    });
  });

  root.querySelector('[data-mp-report-nearby]')?.addEventListener('click', () => {
    if (!nearbyPeer) return;
    sound?.playUiClick?.();
    reportPlayerHandler?.({
      targetUserId: String(nearbyPeer.userId || nearbyPeer.id || ''),
      targetNick: String(nearbyPeer.nick || '柳州市民'),
      category: 'player',
      snippet: `近距玩家（距你 ${Math.max(0.5, Number(nearbyPeer.dist) || 0).toFixed(1)}m）`,
    });
    if (isTouchHudActive()) setTouchNearbyExpanded(false);
  });

  root.querySelectorAll('[data-mp-interact]').forEach((btn) => {
    btn.addEventListener('click', () => {
      triggerInteract(btn.dataset.mpInteract);
      if (isTouchHudActive()) setTouchNearbyExpanded(false);
    });
  });

  rideReqBtnEl?.addEventListener('click', () => {
    triggerRideRequest();
    if (isTouchHudActive()) setTouchNearbyExpanded(false);
  });
  rideAcceptBtnEl?.addEventListener('click', () => {
    respondCurrentRideRequest(true);
  });
  rideDeclineBtnEl?.addEventListener('click', () => {
    respondCurrentRideRequest(false);
  });
  rideBarEl?.addEventListener('click', (e) => {
    if (e.target.closest('[data-mp-ride-cheer]')) {
      onCheerRide?.();
    } else if (e.target.closest('[data-mp-ride-leave]')) {
      onLeaveRide?.();
    } else if (e.target.closest('[data-mp-ride-view]')) {
      onToggleRideView?.();
    } else if (e.target.closest('[data-mp-ride-kick-all]')) {
      sound?.playUiClick?.();
      onKickPassenger?.(null);
    }
  });

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isCurrentlyMuted() || !isScopeEnabled(scope)) {
      syncChatInputState();
      return;
    }
    const text = inputEl.value.trim();
    if (text && onSendChat) {
      onSendChat(text, scope);
      inputEl.value = '';
    }
    releaseChatInputFocus();
  });

  inputEl.addEventListener('focus', () => {
    setChatInputFocused(true);
  });
  inputEl.addEventListener('blur', () => {
    setChatInputFocused(false);
  });
  inputEl.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      releaseChatInputFocus();
      return;
    }
    e.stopPropagation();
  });

  const onWindowKeyDown = (e) => {
    // 拍照留影等场景优先消费 Enter。聊天不能再抢焦点，也不能截走接下来的 Esc 和移动键。
    if (e.defaultPrevented || e.isComposing || !visible || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const activeEl = document.activeElement;
    const inTextInput = Boolean(activeEl && /input|textarea|select/i.test(activeEl.tagName));
    if (inTextInput) return;
    if (typeof canAcceptHotkeys === 'function' && !canAcceptHotkeys()) return;

    if (e.code === 'Enter') {
      e.preventDefault();
      openChatInput();
    } else if (e.code === 'KeyY' && rideReqQueue.length > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
      respondCurrentRideRequest(true);
    } else if (e.code === 'KeyN' && rideReqQueue.length > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
      respondCurrentRideRequest(false);
    }
  };
  window.addEventListener('keydown', onWindowKeyDown);

  function dispose() {
    releaseChatInputFocus();
    releaseRideRow();
    clearRidePopupTimer();
    clearMuteTimer();
    if (flushRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(flushRafId);
      flushRafId = 0;
    }
    pendingFeedNodes.length = 0;
    pendingPeekItems.length = 0;
    window.removeEventListener('keydown', onWindowKeyDown);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('lz-has-sponsor-pill');
      delete document.body.dataset.mpNearby;
      delete document.body.dataset.mpRidebar;
    }
    if (root.parentNode) root.remove();
  }

  return {
    root,
    setVisible,
    setStatus,
    setDrawerOpen,
    toggleDrawer,
    openChatInput,
    setScope,
    setMutedUntil,
    setChatFlags,
    setGuestMode,
    setOnReportPlayer,
    pushChat,
    pushInteract,
    pushSystem,
    setNearbyPeer,
    setFriendsUnreadCount,
    setSponsorConfig,
    refreshNearbyFriendState,
    triggerInteract,
    triggerRideRequest,
    hasNearbyRideTarget,
    setRideKeyHintSuppressed,
    pushRideRequest,
    respondCurrentRideRequest,
    hasPendingRideRequest: () => rideReqQueue.length > 0,
    setActivePassengerRide,
    setHostPassengers,
    isDrawerOpen: () => drawerOpen,
    isChatFocused: () => chatInputFocused || document.activeElement === inputEl,
    getNearbyPeer: () => (nearbyPeer ? { ...nearbyPeer } : null),
    getFeed: () => [...feedItems],
    dispose,
  };
}
