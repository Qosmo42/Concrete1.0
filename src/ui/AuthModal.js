/**
 * 网上柳州 · 居民登录与内测邀请码注册弹窗（AuthModal）
 * - 现代二次元轻潮 × 硬轮廓漫画感统一视觉规范（docs/UI_DESIGN_SPEC.md，0 系统 Emoji）
 * - 支持双 Tab 切换：「居民登录」/「邀请码注册」（免手机验证，支持内测群码或好友裂变码）
 * - 支持注册时设置密保问题 & 登录页「忘记密码？通过密保找回」自助重置密码
 * - open({ tab, reason }) 返回 Promise<{ user, profile } | null>
 */

const ICON = {
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  user: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="6.8" r="3.2"/><path d="M4.2 16.2c.9-2.8 3.2-4.2 5.8-4.2s4.9 1.4 5.8 4.2"/></svg>`,
  lock: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="9" width="11" height="8" rx="2"/><path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.6 0V9"/></svg>`,
  ticket: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 7.2a1.5 1.5 0 0 1 1.5-1.5h10.6a1.5 1.5 0 0 1 1.5 1.5v1.5a1.5 1.5 0 0 0 0 2.6v1.5a1.5 1.5 0 0 1-1.5 1.5H4.7a1.5 1.5 0 0 1-1.5-1.5v-1.5a1.5 1.5 0 0 0 0-2.6V7.2z"/><path d="M9 6.2v7.6" stroke-dasharray="2 2"/></svg>`,
  arrow: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10h11M11 5.5L15.5 10 11 14.5"/></svg>`,
};

const CSS = `
#lz-auth-modal{
  position:fixed;inset:0;z-index:60;
  display:grid;place-items:center;
  padding:20px;box-sizing:border-box;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:#14181f;user-select:none;
  animation:amFade .2s cubic-bezier(.2,.8,.2,1);
}
#lz-auth-modal[hidden]{display:none!important}
@keyframes amFade{from{opacity:0}to{opacity:1}}

.am-backdrop{
  position:absolute;inset:0;
  background:rgba(20,24,31,.42);
  backdrop-filter:blur(6px);
  -webkit-backdrop-filter:blur(6px);
}

.am-card{
  position:relative;z-index:1;
  width:min(452px,92vw);max-height:92vh;overflow-y:auto;
  padding:26px 26px 22px;border-radius:18px;box-sizing:border-box;
  background:linear-gradient(155deg,#f8fce8 0%,#f4f6f9 38%,#ffffff 100%);
  border:2.5px solid #14181f;
  box-shadow:8px 8px 0 rgba(20,24,31,.18);
  animation:amPop .24s cubic-bezier(.2,.8,.2,1);
}
.am-card::-webkit-scrollbar{width:5px}
.am-card::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:3px}
@keyframes amPop{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}

.am-close{
  all:unset;cursor:pointer;position:absolute;right:18px;top:18px;
  width:34px;height:34px;border-radius:10px;
  display:grid;place-items:center;color:#14181f;
  background:#ffffff;border:2px solid #14181f;
  transition:background .15s,color .15s,transform .18s;
}
.am-close svg{width:16px;height:16px}
.am-close:hover{background:#14181f;color:#ccf73a;transform:rotate(90deg)}

.am-head{padding-right:42px}
.am-eyebrow{
  display:inline-block;padding:3px 10px;border-radius:4px;
  background:#14181f;color:#ccf73a;
  font-family:var(--font-display);font-size:10.5px;font-weight:800;
  letter-spacing:.18em;
}
.am-title{
  margin-top:8px;
  font:italic 900 30px/1.05 var(--font-display);
  letter-spacing:.02em;color:#14181f;
  transform:skew(-5deg);transform-origin:left bottom;
}
.am-sub{
  margin-top:8px;font-size:12.5px;line-height:1.55;font-weight:500;
  color:#5b6675;
}
.am-reason{
  margin-top:12px;padding:9px 12px;border-radius:10px;
  background:#e6faf4;border:1.5px solid #00b894;
  font-size:12px;font-weight:700;color:#0c6b58;line-height:1.45;
}
.am-reason[hidden]{display:none}

.am-tabs{
  margin-top:18px;padding:4px;border-radius:11px;
  background:#e8edf3;border:1.5px solid #d5dde7;
  display:grid;grid-template-columns:1fr 1fr;gap:5px;
}
.am-tab{
  all:unset;cursor:pointer;text-align:center;
  padding:9px 10px;border-radius:8px;
  font-size:13.5px;font-weight:800;letter-spacing:.05em;
  color:#5b6675;
  transition:background .16s,color .16s,box-shadow .16s;
}
.am-tab:hover{color:#14181f;background:rgba(255,255,255,.7)}
.am-tab.active{
  background:#14181f;color:#ccf73a;
  box-shadow:0 3px 0 #ccf73a;
}

.am-form{
  margin-top:16px;display:flex;flex-direction:column;gap:12px;
}
.am-pane{display:flex;flex-direction:column;gap:12px}
.am-pane[hidden]{display:none!important}

.am-field{display:flex;flex-direction:column;gap:6px}
.am-label{
  display:flex;align-items:center;justify-content:space-between;
  font-size:12.5px;font-weight:800;letter-spacing:.04em;color:#14181f;
}
.am-label small{font-size:10.5px;font-weight:700;color:#677384}

.am-input-wrap{
  display:flex;align-items:center;gap:9px;
  padding:0 12px;height:44px;border-radius:10px;box-sizing:border-box;
  background:#ffffff;border:2px solid #cfd8e3;
  transition:border-color .15s,box-shadow .15s;
}
.am-input-wrap:focus-within{
  border-color:#14181f;
  box-shadow:0 0 0 3px rgba(0,184,148,.22);
}
.am-input-wrap svg{width:16px;height:16px;color:#5b6675;flex:none;transition:color .15s}
.am-input-wrap:focus-within svg{color:#00b894}
.am-input-wrap input,
.am-input-wrap select{
  all:unset;flex:1;min-width:0;height:100%;
  font-size:13.5px;font-weight:600;color:#14181f;user-select:text;
}
.am-input-wrap select{cursor:pointer;overflow:hidden;text-overflow:ellipsis}
.am-input-wrap input::placeholder{color:#94a3b8;font-weight:500}
.am-forgot-row{
  display:flex;justify-content:flex-end;margin-top:-4px;
}
.am-ok-banner{
  padding:9px 12px;border-radius:10px;
  background:#ecfdf5;border:2px solid #00b894;
  color:#065f46;font-size:12px;font-weight:800;line-height:1.45;
}
.am-ok-banner[hidden]{display:none}
.am-sec-box{
  padding:10px 12px;border-radius:10px;box-sizing:border-box;
  background:#f8fafc;border:1.5px dashed #94a3b8;
  display:flex;flex-direction:column;gap:8px;
}
.am-sec-box .am-input-wrap{height:40px}
.am-sec-box-title{
  font-size:11.5px;font-weight:800;color:#475569;
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 6px;
}
.am-rec-q-card{
  padding:10px 12px;border-radius:10px;
  background:#f7fee0;border:2px solid #14181f;
  font-size:12.5px;font-weight:800;color:#14181f;line-height:1.5;
}
.am-rec-q-card small{display:block;font-size:11px;font-weight:700;color:#475569;margin-bottom:2px}
.am-rec-tip{
  padding:10px 12px;border-radius:10px;
  background:#fff8e6;border:2px solid #f59e0b;
  font-size:12px;font-weight:700;color:#78350f;line-height:1.5;
}
.am-rec-step2{display:flex;flex-direction:column;gap:10px}
.am-rec-tip[hidden],.am-rec-step2[hidden],.am-rec-q-card[hidden],.am-input-wrap[hidden]{display:none!important}
.am-card{max-height:92dvh;overflow-y:auto}

.am-err{
  padding:9px 12px;border-radius:10px;
  background:#fff1f2;border:2px solid #ff4d5a;
  color:#be123c;font-size:12px;font-weight:800;line-height:1.45;
}
.am-err[hidden]{display:none}
.am-err.am-err-maint{
  background:#fff8e6;border:2px solid #14181f;
  box-shadow:3px 3px 0 #f59e0b;color:#14181f;
}
.am-err.am-err-ban{
  background:#fff1f2;border:2px solid #14181f;
  box-shadow:3px 3px 0 #ff4d5a;color:#14181f;
}
.am-err-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin-bottom:5px;
}
.am-err-tag{
  display:inline-flex;align-items:center;padding:2px 8px;border-radius:5px;
  background:#ff4d5a;color:#ffffff;border:1.5px solid #14181f;
  font-size:10.5px;font-weight:900;letter-spacing:.04em;
}
.am-err-maint .am-err-tag{background:#14181f;color:#ccf73a}
.am-err-time{
  font-size:11px;font-weight:800;color:#5b6675;font-variant-numeric:tabular-nums;
}
.am-err-title{font-size:13px;font-weight:900;color:#14181f;margin-bottom:3px}
.am-err-body{font-size:12px;font-weight:700;color:#334155;line-height:1.5;white-space:pre-line}
.am-err-sub{margin-top:5px;font-size:11px;font-weight:700;color:#5b6675}

.am-reg-notice{
  padding:9px 12px;border-radius:10px;
  background:#fff8e6;border:2px solid #14181f;
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
  color:#14181f;font-size:12px;font-weight:800;line-height:1.5;
}
.am-reg-notice.closed{
  background:#fff1f2;border-color:#ff4d5a;color:#9f1239;
}
.am-reg-notice[hidden]{display:none!important}

.am-submit{
  all:unset;cursor:pointer;margin-top:4px;
  display:flex;align-items:center;justify-content:center;gap:8px;
  height:46px;border-radius:11px;
  background:#ccf73a;color:#14181f;
  border:2.5px solid #14181f;
  font-size:14.5px;font-weight:900;letter-spacing:.06em;
  box-shadow:4px 4px 0 #14181f;
  transition:background .15s,transform .14s,box-shadow .14s,opacity .15s;
}
.am-submit svg{width:16px;height:16px}
.am-submit:hover:not(:disabled){background:#d8ff52;transform:translate(-1px,-1px);box-shadow:5px 5px 0 #14181f}
.am-submit:disabled{cursor:wait;opacity:.62;transform:none}

.am-foot{
  margin-top:6px;text-align:center;font-size:12.5px;font-weight:600;color:#5b6675;
}
.am-link{
  all:unset;cursor:pointer;color:#00a383;font-weight:800;
  border-bottom:1.5px solid rgba(0,184,148,.45);padding-bottom:1px;
  transition:color .14s,border-color .14s;
}
.am-link:hover{color:#14181f;border-color:#14181f}

@media (max-width:768px) and (min-height:561px), (max-width:768px) and (orientation:portrait){
  #lz-auth-modal{
    padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
    box-sizing:border-box;
  }
  .am-card{
    width:min(452px,100%);max-height:100%;
    overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:20px 18px 18px;box-sizing:border-box;border-radius:16px;
  }
  .am-close{right:12px;top:12px;width:38px;height:38px}
  .am-title{font-size:26px}
  .am-sec-box{padding:9px 10px;gap:7px}
}
@media (max-width:768px) and (max-height:560px) and (orientation:portrait){
  #lz-auth-modal{padding:8px 10px}
  .am-card{padding:14px 14px 12px;border-radius:14px}
  .am-close{right:10px;top:10px;width:34px;height:34px}
  .am-title{font-size:21px}
  .am-sub{display:none}
  .am-tabs{margin-top:8px;padding:3px}
  .am-tab{padding:6px 8px;font-size:12.5px}
  .am-form{margin-top:8px;gap:8px}
  .am-pane{gap:8px}
  .am-input-wrap,.am-sec-box .am-input-wrap{height:38px}
  .am-sec-box{padding:8px 10px;gap:6px}
  .am-rec-q-card,.am-rec-tip,.am-ok-banner{padding:8px 10px;font-size:11.5px}
  .am-rec-step2{gap:8px}
  .am-submit{height:40px;margin-top:2px;font-size:13.5px}
  .am-foot{margin-top:4px;font-size:11.5px}
}
@media (max-height:560px) and (orientation:landscape){
  #lz-auth-modal{
    padding:max(8px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
    box-sizing:border-box;
  }
  .am-card{
    width:min(560px,100%);max-height:100%;
    overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:12px 18px 12px;border-radius:14px;box-sizing:border-box;
  }
  .am-close{right:12px;top:10px;width:34px;height:34px}
  .am-head{padding-right:42px;display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px}
  .am-eyebrow{font-size:9.5px;padding:2px 7px}
  .am-title{margin-top:2px;font-size:20px}
  .am-sub{display:none}
  .am-reason{width:100%;margin-top:4px;padding:6px 10px;font-size:11px}
  .am-tabs{margin-top:8px;padding:3px}
  .am-tab{padding:6px 8px;font-size:12.5px}
  .am-form{margin-top:8px;gap:8px}
  .am-pane{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}
  .am-reg-notice,.am-forgot-row,.am-sec-box,.am-rec-tip,.am-rec-q-card{grid-column:1 / -1}
  [data-am-pane="recovery"] > .am-field{grid-column:1 / -1}
  .am-rec-step2{grid-column:1 / -1;display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}
  .am-rec-step2 .am-field:first-child{grid-column:1 / -1}
  .am-reg-notice{padding:6px 10px;font-size:11px}
  .am-sec-box{padding:7px 10px;gap:6px}
  .am-sec-box-title{font-size:11px}
  .am-rec-q-card,.am-rec-tip,.am-ok-banner{padding:7px 10px;font-size:11.5px;line-height:1.4}
  .am-field{gap:3px}
  .am-label{font-size:11.5px}
  .am-label small{font-size:10px}
  .am-input-wrap,.am-sec-box .am-input-wrap{height:36px;padding:0 10px;gap:7px}
  .am-input-wrap input,.am-input-wrap select{font-size:12.5px}
  .am-err{padding:6px 10px;font-size:11.5px}
  .am-submit{height:40px;margin-top:2px;font-size:13.5px}
  .am-foot{margin-top:2px;font-size:11.5px}
}
@media (max-height:350px) and (orientation:landscape){
  #lz-auth-modal{padding:6px 10px}
  .am-card{padding:8px 14px}
  .am-title{font-size:17px}
  .am-tabs{margin-top:6px}
  .am-tab{padding:4px 8px;font-size:11.5px}
  .am-form{margin-top:6px;gap:6px}
  .am-pane,.am-rec-step2{gap:6px 10px}
  .am-sec-box{padding:6px 8px;gap:5px}
  .am-input-wrap,.am-sec-box .am-input-wrap{height:32px}
  .am-input-wrap input,.am-input-wrap select{font-size:12px}
  .am-submit{height:36px;font-size:13px}
}
`;

export function createAuthModal({ authClient, sound = null } = {}) {
  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);

  let styleEl = document.getElementById('lz-auth-modal-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'lz-auth-modal-style';
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
  }

  const root = document.createElement('div');
  root.id = 'lz-auth-modal';
  root.hidden = true;
  root.innerHTML = `
    <div class="am-backdrop" data-am-close></div>
    <div class="am-card" role="dialog" aria-modal="true" aria-labelledby="am-title-el">
      <button type="button" class="am-close" data-am-close title="关闭并返回主界面 (Esc)">${ICON.close}</button>
      <div class="am-head">
        <div class="am-eyebrow">LIUZHOU ONLINE · 居民户政登录</div>
        <div class="am-title" id="am-title-el">进入网上柳州</div>
        <div class="am-sub">登录后领取唯一编号《网上柳州居民身份证》并云端保存档案</div>
        <div class="am-reason" data-am-reason hidden></div>
      </div>

      <div class="am-tabs" role="tablist">
        <button type="button" class="am-tab active" data-am-tab="login">居民登录</button>
        <button type="button" class="am-tab" data-am-tab="register">邀请码注册</button>
      </div>

      <form class="am-form" data-am-form novalidate>
        <div class="am-pane" data-am-pane="login">
          <div class="am-field">
            <label class="am-label" for="am-login-user"><span>居民账号</span><small>USERNAME</small></label>
            <div class="am-input-wrap">
              ${ICON.user}
              <input id="am-login-user" type="text" maxlength="20" autocomplete="username" placeholder="请输入居民账号名" data-am-login-user />
            </div>
          </div>
          <div class="am-field">
            <label class="am-label" for="am-login-pass"><span>登录密码</span><small>PASSWORD</small></label>
            <div class="am-input-wrap">
              ${ICON.lock}
              <input id="am-login-pass" type="password" maxlength="64" autocomplete="current-password" placeholder="请输入登录密码" data-am-login-pass />
            </div>
          </div>
          <div class="am-forgot-row">
            <button type="button" class="am-link" data-am-switch="recovery">忘记密码？通过密保找回 →</button>
          </div>
        </div>

        <div class="am-pane" data-am-pane="register" hidden>
          <div class="am-reg-notice" data-am-reg-notice hidden></div>
          <div class="am-field">
            <label class="am-label" for="am-reg-user"><span>居民账号</span><small>3–20 位 · 支持中文/字母/数字</small></label>
            <div class="am-input-wrap">
              ${ICON.user}
              <input id="am-reg-user" type="text" maxlength="20" autocomplete="username" placeholder="设置你的专属登录账号名" data-am-reg-user />
            </div>
          </div>
          <div class="am-field">
            <label class="am-label" for="am-reg-pass"><span>设置密码</span><small>至少 6 位</small></label>
            <div class="am-input-wrap">
              ${ICON.lock}
              <input id="am-reg-pass" type="password" maxlength="64" autocomplete="new-password" placeholder="请设置至少 6 位登录密码" data-am-reg-pass />
            </div>
          </div>
          <div class="am-field">
            <label class="am-label" for="am-reg-pass2"><span>确认密码</span><small>CONFIRM</small></label>
            <div class="am-input-wrap">
              ${ICON.lock}
              <input id="am-reg-pass2" type="password" maxlength="64" autocomplete="new-password" placeholder="请再次输入密码" data-am-reg-pass2 />
            </div>
          </div>
          <div class="am-field">
            <label class="am-label" for="am-reg-invite"><span data-am-invite-label>内测邀请码</span><small data-am-invite-hint>INVITE CODE</small></label>
            <div class="am-input-wrap">
              ${ICON.ticket}
              <input id="am-reg-invite" type="text" maxlength="32" autocomplete="off" placeholder="请输入内测群邀请码或好友专属码（免手机验证）" data-am-reg-invite />
            </div>
          </div>
          <div class="am-sec-box">
            <div class="am-sec-box-title">
              <span>密保问题（忘记密码时自助找回）</span>
              <span>推荐设置 · 选填</span>
            </div>
            <div class="am-input-wrap">
              <select data-am-reg-secq-sel aria-label="选择密保问题">
                <option value="">暂不设置（可在游戏内随时补设）</option>
                <option value="你最喜欢的柳州螺蛳粉店或美食？">你最喜欢的柳州螺蛳粉店或美食？</option>
                <option value="你的母校或小学名字？">你的母校或小学名字？</option>
                <option value="你最喜欢的车或宠物名字？">你最喜欢的车或宠物名字？</option>
                <option value="你出生或最难忘的街道/城市？">你出生或最难忘的街道/城市？</option>
                <option value="__custom__">自定义密保问题…</option>
              </select>
            </div>
            <div class="am-input-wrap" data-am-reg-secq-custom-wrap hidden>
              <input type="text" maxlength="60" placeholder="请输入你的自定义密保问题（2–60字）" data-am-reg-secq-custom />
            </div>
            <div class="am-input-wrap" data-am-reg-seca-wrap hidden>
              <input type="text" maxlength="64" autocomplete="off" placeholder="请输入密保答案（不区分大小写）" data-am-reg-seca />
            </div>
          </div>
        </div>

        <div class="am-pane" data-am-pane="recovery" hidden>
          <div class="am-field">
            <label class="am-label" for="am-rec-user"><span>需找回密码的居民账号</span><small>RECOVERY</small></label>
            <div class="am-input-wrap">
              ${ICON.user}
              <input id="am-rec-user" type="text" maxlength="20" autocomplete="username" placeholder="请输入你的登录账号名" data-am-rec-user />
            </div>
          </div>
          <div class="am-rec-tip" data-am-rec-tip hidden></div>
          <div class="am-rec-q-card" data-am-rec-q-card hidden>
            <small>请回答该账号设置的密保问题：</small>
            <div data-am-rec-q-text></div>
          </div>
          <div class="am-rec-step2" data-am-rec-step2 hidden>
            <div class="am-field">
              <label class="am-label" for="am-rec-ans"><span>密保答案</span><small>ANSWER</small></label>
              <div class="am-input-wrap">
                ${ICON.ticket}
                <input id="am-rec-ans" type="text" maxlength="64" autocomplete="off" placeholder="请输入你设置的密保答案" data-am-rec-ans />
              </div>
            </div>
            <div class="am-field">
              <label class="am-label" for="am-rec-pass"><span>设置新密码</span><small>至少 6 位</small></label>
              <div class="am-input-wrap">
                ${ICON.lock}
                <input id="am-rec-pass" type="password" maxlength="64" autocomplete="new-password" placeholder="请输入新的登录密码" data-am-rec-pass />
              </div>
            </div>
            <div class="am-field">
              <label class="am-label" for="am-rec-pass2"><span>确认新密码</span><small>CONFIRM</small></label>
              <div class="am-input-wrap">
                ${ICON.lock}
                <input id="am-rec-pass2" type="password" maxlength="64" autocomplete="new-password" placeholder="请再次输入新密码" data-am-rec-pass2 />
              </div>
            </div>
          </div>
        </div>

        <div class="am-ok-banner" data-am-ok hidden></div>
        <div class="am-err" data-am-err hidden></div>

        <button type="submit" class="am-submit" data-am-submit>
          <span data-am-submit-lbl>登录进入柳州</span>${ICON.arrow}
        </button>

        <div class="am-foot" data-am-foot-login>
          还没有居民账号？<button type="button" class="am-link" data-am-switch="register">凭内测邀请码注册 →</button>
        </div>
        <div class="am-foot" data-am-foot-reg hidden>
          已有居民账号？<button type="button" class="am-link" data-am-switch="login">返回居民登录 →</button>
        </div>
        <div class="am-foot" data-am-foot-rec hidden>
          想起密码了？<button type="button" class="am-link" data-am-switch="login">返回居民登录 →</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const reasonEl = $('[data-am-reason]');
  const formEl = $('[data-am-form]');
  const okEl = $('[data-am-ok]');
  const errEl = $('[data-am-err]');
  const submitBtn = $('[data-am-submit]');
  const submitLbl = $('[data-am-submit-lbl]');
  const footLogin = $('[data-am-foot-login]');
  const footReg = $('[data-am-foot-reg]');
  const footRec = $('[data-am-foot-rec]');

  const loginUserInp = $('[data-am-login-user]');
  const loginPassInp = $('[data-am-login-pass]');
  const regUserInp = $('[data-am-reg-user]');
  const regPassInp = $('[data-am-reg-pass]');
  const regPass2Inp = $('[data-am-reg-pass2]');
  const regInviteInp = $('[data-am-reg-invite]');
  const regSecSel = $('[data-am-reg-secq-sel]');
  const regSecCustomWrap = $('[data-am-reg-secq-custom-wrap]');
  const regSecCustomInp = $('[data-am-reg-secq-custom]');
  const regSecAnsWrap = $('[data-am-reg-seca-wrap]');
  const regSecAnsInp = $('[data-am-reg-seca]');
  const recUserInp = $('[data-am-rec-user]');
  const recTipEl = $('[data-am-rec-tip]');
  const recQCard = $('[data-am-rec-q-card]');
  const recQText = $('[data-am-rec-q-text]');
  const recStep2 = $('[data-am-rec-step2]');
  const recAnsInp = $('[data-am-rec-ans]');
  const recPassInp = $('[data-am-rec-pass]');
  const recPass2Inp = $('[data-am-rec-pass2]');
  const regNoticeEl = $('[data-am-reg-notice]');
  const inviteLabelEl = $('[data-am-invite-label]');
  const inviteHintEl = $('[data-am-invite-hint]');
  const regTabBtn = $('[data-am-tab="register"]');
  const footSwitchRegBtn = $('[data-am-switch="register"]');

  let opened = false;
  let disposed = false;
  let activeTab = 'login';
  let busy = false;
  let pendingResolve = null;
  let regConfig = { mode: 'invite', closed: false, notice: '' };
  let recoveryState = { username: '', question: '', ready: false };

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBanUntil(tsMs) {
    const n = Number(tsMs);
    if (!Number.isFinite(n) || n <= 0 || n >= 4102444800000 || n - Date.now() > 30 * 365 * 86400 * 1000) {
      return '永久封禁';
    }
    try {
      const d = new Date(n);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${y}-${m}-${day} ${hh}:${mm}`;
    } catch {
      return '永久封禁';
    }
  }

  function setSuccess(msg) {
    if (!okEl) return;
    if (!msg) {
      okEl.hidden = true;
      okEl.textContent = '';
    } else {
      okEl.textContent = String(msg);
      okEl.hidden = false;
    }
  }

  function resetRecoveryUI(keepUsername = false) {
    recoveryState = { username: '', question: '', ready: false };
    if (!keepUsername && recUserInp) recUserInp.value = '';
    if (recAnsInp) recAnsInp.value = '';
    if (recPassInp) recPassInp.value = '';
    if (recPass2Inp) recPass2Inp.value = '';
    if (recTipEl) { recTipEl.hidden = true; recTipEl.textContent = ''; }
    if (recQCard) recQCard.hidden = true;
    if (recQText) recQText.textContent = '';
    if (recStep2) recStep2.hidden = true;
  }

  function syncRegSecurityInputs() {
    const val = regSecSel?.value || '';
    if (regSecCustomWrap) regSecCustomWrap.hidden = val !== '__custom__';
    if (regSecAnsWrap) regSecAnsWrap.hidden = !val;
  }
  regSecSel?.addEventListener('change', syncRegSecurityInputs);
  recUserInp?.addEventListener('input', () => {
    if (recoveryState.ready && recUserInp.value.trim().toLowerCase() !== recoveryState.username.toLowerCase()) {
      resetRecoveryUI(true);
      syncSubmitState();
    }
  });

  function setError(msg) {
    errEl.classList.remove('am-err-maint', 'am-err-ban');
    if (!msg) {
      errEl.hidden = true;
      errEl.textContent = '';
    } else {
      errEl.textContent = String(msg);
      errEl.hidden = false;
    }
  }

  function showStructuredError(res, fallbackMsg = '') {
    errEl.classList.remove('am-err-maint', 'am-err-ban');
    if (!res || typeof res !== 'object') {
      setError(fallbackMsg);
      return;
    }
    if (res.status === 503 || res.code === 'maintenance') {
      const title = escapeHtml(res.title || '系统停服维护中');
      const message = escapeHtml(res.message || res.error || '正在进行版本更新与优化，请稍后再试。');
      const eta = String(res.etaText || '').trim();
      errEl.classList.add('am-err-maint');
      errEl.innerHTML = `
        <div class="am-err-head">
          <span class="am-err-tag">系统维护中</span>
          ${eta ? `<span class="am-err-time">预计恢复：${escapeHtml(eta)}</span>` : ''}
        </div>
        <div class="am-err-title">${title}</div>
        <div class="am-err-body">${message}</div>
        <div class="am-err-sub">白名单与管理员账号仍可直接登录验收</div>
      `;
      errEl.hidden = false;
      return;
    }
    if (res.status === 403 && (res.code === 'banned' || res.bannedUntil !== undefined)) {
      const reason = escapeHtml(res.reason || res.error || '违反社区规范，账号已被限制登录');
      const unbanText = formatBanUntil(res.bannedUntil);
      errEl.classList.add('am-err-ban');
      errEl.innerHTML = `
        <div class="am-err-head">
          <span class="am-err-tag">账号已封禁</span>
          <span class="am-err-time">${unbanText === '永久封禁' ? '永久封禁' : `解封时间：${escapeHtml(unbanText)}`}</span>
        </div>
        <div class="am-err-body">封禁原因：${reason}</div>
      `;
      errEl.hidden = false;
      return;
    }
    setError(res.error || fallbackMsg);
  }

  function applyRegistrationConfigUI() {
    const isOpenMode = regConfig.mode === 'open';
    const isClosed = Boolean(regConfig.closed);
    if (regTabBtn) {
      regTabBtn.textContent = isOpenMode ? '新居民注册' : '邀请码注册';
    }
    if (footSwitchRegBtn) {
      footSwitchRegBtn.textContent = isOpenMode ? '立即注册新居民账号 →' : '凭内测邀请码注册 →';
    }
    if (inviteLabelEl) {
      inviteLabelEl.textContent = isOpenMode ? '邀请码（选填）' : '内测邀请码';
    }
    if (inviteHintEl) {
      inviteHintEl.textContent = isOpenMode ? '选填 · 已开放自由注册' : 'INVITE CODE';
    }
    if (regInviteInp) {
      regInviteInp.placeholder = isOpenMode
        ? '选填，当前已开放自由注册'
        : '请输入内测群邀请码或好友专属码（免手机验证）';
    }
    if (regNoticeEl) {
      const note = String(regConfig.notice || '').trim();
      if (isClosed) {
        regNoticeEl.textContent = note || '当前已暂停新居民注册，请留意官方公告。';
        regNoticeEl.classList.add('closed');
        regNoticeEl.hidden = false;
      } else if (note) {
        regNoticeEl.textContent = note;
        regNoticeEl.classList.remove('closed');
        regNoticeEl.hidden = false;
      } else {
        regNoticeEl.textContent = '';
        regNoticeEl.classList.remove('closed');
        regNoticeEl.hidden = true;
      }
    }
    syncSubmitState();
  }

  function setRegistrationConfig({ mode = 'invite', closed = false, notice = '' } = {}) {
    regConfig = {
      mode: mode === 'open' ? 'open' : 'invite',
      closed: Boolean(closed),
      notice: typeof notice === 'string' ? notice.trim() : '',
    };
    applyRegistrationConfigUI();
  }

  function syncSubmitState() {
    const regLocked = activeTab === 'register' && Boolean(regConfig.closed);
    submitBtn.disabled = busy || regLocked;
    if (busy) {
      if (activeTab === 'register') submitLbl.textContent = '正在办理户政注册…';
      else if (activeTab === 'recovery') submitLbl.textContent = recoveryState.ready ? '正在校验密保并重置…' : '正在查询密保问题…';
      else submitLbl.textContent = '正在验证登录…';
    } else if (regLocked) {
      submitLbl.textContent = '当前暂停注册';
    } else if (activeTab === 'register') {
      submitLbl.textContent = '注册并前往领证';
    } else if (activeTab === 'recovery') {
      submitLbl.textContent = recoveryState.ready ? '校验密保并重置密码' : '查询该账号的密保问题';
    } else {
      submitLbl.textContent = '登录进入柳州';
    }
  }

  function setBusy(on) {
    busy = Boolean(on);
    syncSubmitState();
  }

  function switchTab(nextTab, focusInput = true, { keepSuccess = false } = {}) {
    activeTab = nextTab === 'register' ? 'register' : (nextTab === 'recovery' ? 'recovery' : 'login');
    root.querySelectorAll('[data-am-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.amTab === activeTab);
    });
    root.querySelectorAll('[data-am-pane]').forEach((p) => {
      p.hidden = p.dataset.amPane !== activeTab;
    });
    footLogin.hidden = activeTab !== 'login';
    footReg.hidden = activeTab !== 'register';
    if (footRec) footRec.hidden = activeTab !== 'recovery';
    setError('');
    if (!keepSuccess) setSuccess('');
    if (activeTab === 'recovery') {
      resetRecoveryUI(false);
      if (loginUserInp?.value?.trim() && recUserInp) {
        recUserInp.value = loginUserInp.value.trim();
      }
    }
    setBusy(false);
    if (focusInput && opened) {
      requestAnimationFrame(() => {
        const target = activeTab === 'register' ? regUserInp : (activeTab === 'recovery' ? recUserInp : loginUserInp);
        target?.focus?.();
      });
    }
  }

  function finish(result) {
    if (!opened) return;
    opened = false;
    busy = false;
    root.hidden = true;
    const resFn = pendingResolve;
    pendingResolve = null;
    resFn?.(result);
  }

  function close() {
    if (!opened) return;
    finish(null);
  }

  function open({ tab = 'login', reason = '', errorPayload = null } = {}) {
    if (disposed) return Promise.resolve(null);
    if (pendingResolve) {
      const prev = pendingResolve;
      pendingResolve = null;
      prev(null);
    }
    return new Promise((resolve) => {
      pendingResolve = resolve;
      opened = true;
      if (reason && String(reason).trim()) {
        reasonEl.textContent = String(reason).trim();
        reasonEl.hidden = false;
      } else {
        reasonEl.hidden = true;
        reasonEl.textContent = '';
      }
      loginPassInp.value = '';
      regPassInp.value = '';
      regPass2Inp.value = '';
      if (regSecSel) regSecSel.value = '';
      if (regSecCustomInp) regSecCustomInp.value = '';
      if (regSecAnsInp) regSecAnsInp.value = '';
      syncRegSecurityInputs();
      resetRecoveryUI(false);
      setSuccess('');
      root.hidden = false;
      switchTab(tab, true);
      if (errorPayload) {
        showStructuredError(errorPayload);
      }
    });
  }

  function showNotice(payload) {
    showStructuredError(payload);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy || !opened) return;
    if (!authClient) {
      setError('认证客户端未初始化，请刷新页面重试');
      return;
    }

    setError('');
    setSuccess('');
    if (activeTab === 'recovery') {
      const username = (recUserInp?.value || '').trim();
      if (!username) {
        setError('请输入需要找回密码的居民账号名');
        recUserInp?.focus?.();
        return;
      }
      if (!recoveryState.ready) {
        setBusy(true);
        try {
          const res = await authClient.lookupRecoveryQuestion(username);
          if (!opened) return;
          setBusy(false);
          if (!res?.ok) {
            setError(res?.error || '查询密保失败，请检查账号名');
            return;
          }
          if (!res.hasSecurityQuestion || !res.question) {
            if (recTipEl) {
              recTipEl.textContent = res.message || '该账号尚未设置密保问题，请联系城主/管理员在后台为你重置密码。';
              recTipEl.hidden = false;
            }
            return;
          }
          recoveryState = { username: res.username || username, question: res.question, ready: true };
          if (recTipEl) recTipEl.hidden = true;
          if (recQText) recQText.textContent = res.question;
          if (recQCard) recQCard.hidden = false;
          if (recStep2) recStep2.hidden = false;
          syncSubmitState();
          recAnsInp?.focus?.();
        } catch (err) {
          if (!opened) return;
          setBusy(false);
          setError(err?.message || '网络连接异常，请稍后重试');
        }
        return;
      }

      const answer = (recAnsInp?.value || '').trim();
      const newPassword = recPassInp?.value || '';
      const newPass2 = recPass2Inp?.value || '';
      if (!answer) {
        setError('请输入密保答案');
        recAnsInp?.focus?.();
        return;
      }
      if (newPassword.length < 6) {
        setError('新密码至少需要 6 位');
        recPassInp?.focus?.();
        return;
      }
      if (newPassword !== newPass2) {
        setError('两次输入的新密码不一致，请核对');
        recPass2Inp?.focus?.();
        return;
      }
      setBusy(true);
      try {
        const res = await authClient.resetPasswordWithSecurity({
          username: recoveryState.username || username,
          answer,
          newPassword,
        });
        if (!opened) return;
        setBusy(false);
        if (!res?.ok) {
          setError(res?.error || '密保验证失败，请重试');
          sfx()?.playUiClick?.();
          return;
        }
        sfx()?.playTeleport?.();
        loginUserInp.value = res.username || username;
        loginPassInp.value = '';
        setSuccess(res.message || '密码重置成功！请使用新密码登录');
        switchTab('login', false, { keepSuccess: true });
        loginPassInp.focus();
      } catch (err) {
        if (!opened) return;
        setBusy(false);
        setError(err?.message || '网络连接异常，请稍后重试');
      }
      return;
    }

    if (activeTab === 'login') {
      const username = loginUserInp.value.trim();
      const password = loginPassInp.value;
      if (!username) {
        setError('请输入居民账号名');
        loginUserInp.focus();
        return;
      }
      if (!password) {
        setError('请输入登录密码');
        loginPassInp.focus();
        return;
      }
      setBusy(true);
      try {
        const res = await authClient.login({ username, password });
        if (!opened) return;
        if (!res?.ok) {
          setBusy(false);
          showStructuredError(res, '登录失败，请检查账号或密码');
          sfx()?.playUiClick?.();
          return;
        }
        sfx()?.playTeleport?.();
        finish({ user: res.user, profile: res.profile });
      } catch (err) {
        if (!opened) return;
        setBusy(false);
        setError(err?.message || '网络连接异常，请稍后重试');
      }
      return;
    }

    // 注册流程
    if (regConfig.closed) {
      setError(regConfig.notice || '当前已暂停新居民注册，请留意官方公告。');
      return;
    }
    const username = regUserInp.value.trim();
    const password = regPassInp.value;
    const pass2 = regPass2Inp.value;
    const inviteCode = regInviteInp.value.trim();
    if (username.length < 3 || username.length > 20) {
      setError('账号名长度需为 3–20 位（支持中文、字母、数字）');
      regUserInp.focus();
      return;
    }
    if (password.length < 6) {
      setError('登录密码至少需要 6 位');
      regPassInp.focus();
      return;
    }
    if (password !== pass2) {
      setError('两次输入的密码不一致，请核对');
      regPass2Inp.focus();
      return;
    }
    if (regConfig.mode !== 'open' && !inviteCode) {
      setError('请输入内测群邀请码或好友专属码');
      regInviteInp.focus();
      return;
    }
    const selSecQ = regSecSel?.value || '';
    const securityQuestion = selSecQ === '__custom__' ? (regSecCustomInp?.value || '').trim() : selSecQ;
    const securityAnswer = (regSecAnsInp?.value || '').trim();
    if (selSecQ) {
      if (securityQuestion.length < 2 || securityQuestion.length > 60) {
        setError('请填写 2–60 字的密保问题');
        regSecCustomInp?.focus?.();
        return;
      }
      if (!securityAnswer) {
        setError('请填写密保答案（或把密保下拉框改为“暂不设置”）');
        regSecAnsInp?.focus?.();
        return;
      }
    }

    setBusy(true);
    try {
      const res = await authClient.register({
        username,
        password,
        inviteCode,
        securityQuestion,
        securityAnswer,
      });
      if (!opened) return;
      if (!res?.ok) {
        setBusy(false);
        showStructuredError(res, '注册失败，请检查邀请码或账号名');
        sfx()?.playUiClick?.();
        return;
      }
      sfx()?.playTeleport?.();
      finish({ user: res.user, profile: res.profile });
    } catch (err) {
      if (!opened) return;
      setBusy(false);
      setError(err?.message || '网络连接异常，请稍后重试');
    }
  }

  formEl.addEventListener('submit', handleSubmit);

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-am-close]')) {
      if (busy) return;
      sfx()?.playUiClick?.();
      close();
      return;
    }
    const tabBtn = e.target.closest('[data-am-tab]');
    if (tabBtn && !busy) {
      sfx()?.playUiClick?.();
      switchTab(tabBtn.dataset.amTab, true);
      return;
    }
    const swBtn = e.target.closest('[data-am-switch]');
    if (swBtn && !busy) {
      sfx()?.playUiClick?.();
      switchTab(swBtn.dataset.amSwitch, true);
    }
  });

  // 防止输入框内敲字误触游戏快捷键
  root.querySelectorAll('input, select').forEach((inp) => {
    inp.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) {
          sfx()?.playUiClick?.();
          close();
        }
        return;
      }
      e.stopPropagation();
    });
  });

  const onWindowKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!busy) {
        sfx()?.playUiClick?.();
        close();
      }
    }
  };
  window.addEventListener('keydown', onWindowKeyDown, { capture: true });

  function dispose() {
    disposed = true;
    close();
    window.removeEventListener('keydown', onWindowKeyDown, { capture: true });
    root.remove();
  }

  applyRegistrationConfigUI();

  return {
    open,
    close,
    setRegistrationConfig,
    showNotice,
    get isOpen() {
      return opened;
    },
    dispose,
  };
}
