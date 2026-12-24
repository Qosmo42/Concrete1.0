/**
 * 网上柳州 · 市民免费改名弹窗（RenameModal）
 *
 * 用于因昵称合规治理被重置为默认市民昵称的玩家使用赠送的 1 次免费改名机会。
 * 提交前强制走服务端双层审核（本地归一化 + 腾讯云 TMS），未通过审核不消耗改名机会。
 */

const RENAME_CSS = `
#lz-rename-modal{
  position:fixed;inset:0;z-index:95;
  display:flex;align-items:center;justify-content:center;padding:20px;
  background:rgba(15,23,42,.56);backdrop-filter:blur(6px);
  font-family:var(--font-ui,-apple-system,"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif);
  color:#14181f;
}
#lz-rename-modal[hidden]{display:none!important}
.rm-card{
  width:min(440px,100%);background:#ffffff;
  border:2.5px solid #14181f;border-radius:16px;
  box-shadow:7px 7px 0 #14181f;overflow:hidden;
}
.rm-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:14px 18px;background:#14181f;color:#ffffff;
}
.rm-title{font-size:15px;font-weight:900;letter-spacing:.03em;display:flex;align-items:center;gap:8px}
.rm-badge{
  padding:2px 8px;border-radius:999px;background:#ccf73a;color:#14181f;
  font-size:11px;font-weight:900;
}
.rm-close{
  all:unset;cursor:pointer;width:28px;height:28px;border-radius:8px;
  display:inline-flex;align-items:center;justify-content:center;
  color:#cbd5e1;font-size:18px;font-weight:900;
}
.rm-close:hover{background:rgba(255,255,255,.14);color:#ffffff}
.rm-body{padding:18px;display:flex;flex-direction:column;gap:12px}
.rm-notice{
  padding:10px 12px;border-radius:10px;
  background:#f7fee0;border:1.8px solid #14181f;
  font-size:12.5px;font-weight:700;line-height:1.5;color:#14181f;
}
.rm-current{font-size:12px;color:#5b6675;font-weight:700}
.rm-current b{color:#14181f}
.rm-form{display:flex;flex-direction:column;gap:10px}
.rm-input{
  width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;
  border:2px solid #cbd5e1;background:#f8fafc;color:#14181f;
  font:800 14px/1.3 var(--font-ui,inherit);outline:none;
  transition:border-color .15s,box-shadow .15s,background .15s;
}
.rm-input:focus{border-color:#14181f;background:#ffffff;box-shadow:0 0 0 3px rgba(0,184,148,.22)}
.rm-err{
  margin:0;padding:8px 11px;border-radius:9px;
  background:#fff1f2;color:#be123c;border:1.5px solid #fb7185;
  font-size:12px;font-weight:800;line-height:1.4;
}
.rm-err[hidden]{display:none}
.rm-hint{font-size:11.5px;color:#64748b;font-weight:600;line-height:1.45}
.rm-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:4px}
.rm-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  padding:9px 16px;border-radius:10px;font-size:13px;font-weight:900;
  border:2px solid #14181f;transition:transform .12s,background .12s;
}
.rm-btn-ghost{background:#f1f5f9;color:#14181f}
.rm-btn-ghost:hover{background:#e2e8f0}
.rm-btn-primary{background:#ccf73a;color:#14181f;box-shadow:3px 3px 0 #14181f}
.rm-btn-primary:hover{background:#d9ff59;transform:translate(-1px,-1px)}
.rm-btn-primary:disabled{opacity:.6;cursor:wait;transform:none}
`;

export function createRenameModal({
  onSubmit = null,
  onSuccess = null,
  onOpenChange = null,
  sound = null,
} = {}) {
  if (!document.getElementById('lz-rename-modal-style')) {
    const style = document.createElement('style');
    style.id = 'lz-rename-modal-style';
    style.textContent = RENAME_CSS;
    document.head.appendChild(style);
  }

  const root = document.createElement('div');
  root.id = 'lz-rename-modal';
  root.hidden = true;
  root.innerHTML = `
    <div class="rm-card" role="dialog" aria-modal="true" aria-labelledby="rm-title">
      <div class="rm-head">
        <div class="rm-title" id="rm-title">
          <span>免费修改市民昵称</span>
          <span class="rm-badge" data-rm-badge>剩余 1 次</span>
        </div>
        <button type="button" class="rm-close" data-rm-close aria-label="稍后再改">×</button>
      </div>
      <div class="rm-body">
        <div class="rm-notice" data-rm-notice>
          你的原昵称触发内容合规治理，已暂重置为默认市民昵称。系统赠送你 1 次免费修改昵称的机会，修改后将立即全城同步。
        </div>
        <div class="rm-current">当前显示昵称：<b data-rm-cur>柳州市民</b></div>
        <form class="rm-form" data-rm-form>
          <input class="rm-input" data-rm-input type="text" maxlength="12" autocomplete="off" placeholder="输入新的合规游戏昵称（1–12 个字）" />
          <p class="rm-err" data-rm-err hidden></p>
          <div class="rm-hint">提示：昵称需文明合规，审核未通过不会消耗本次免费改名机会。</div>
          <div class="rm-actions">
            <button type="button" class="rm-btn rm-btn-ghost" data-rm-close>稍后再改</button>
            <button type="submit" class="rm-btn rm-btn-primary" data-rm-submit>确认改名</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const badgeEl = root.querySelector('[data-rm-badge]');
  const noticeEl = root.querySelector('[data-rm-notice]');
  const curEl = root.querySelector('[data-rm-cur]');
  const formEl = root.querySelector('[data-rm-form]');
  const inputEl = root.querySelector('[data-rm-input]');
  const errEl = root.querySelector('[data-rm-err]');
  const submitBtn = root.querySelector('[data-rm-submit]');

  let opened = false;
  let busy = false;
  let disposed = false;
  let focusTimer = null;

  function setError(msg) {
    if (!errEl) return;
    if (msg) {
      errEl.textContent = msg;
      errEl.hidden = false;
    } else {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  }

  function close() {
    if (!opened) return;
    opened = false;
    busy = false;
    root.hidden = true;
    setError('');
    onOpenChange?.(false);
  }

  function open({ currentName = '', remainingChances = 1, reason = '' } = {}) {
    const rem = Math.max(0, Math.floor(Number(remainingChances) || 0));
    if (rem <= 0) return false;
    if (badgeEl) badgeEl.textContent = `剩余 ${rem} 次`;
    if (curEl) curEl.textContent = currentName || '柳州市民';
    if (noticeEl) {
      noticeEl.textContent =
        reason ||
        '你的原昵称触发内容合规治理，已暂重置为默认市民昵称。系统赠送你 1 次免费修改昵称的机会，修改后将立即全城同步。';
    }
    if (inputEl) inputEl.value = '';
    setError('');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '确认改名';
    }
    opened = true;
    root.hidden = false;
    onOpenChange?.(true);
    clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      focusTimer = null;
      if (opened && !disposed) inputEl?.focus?.();
    }, 30);
    return true;
  }

  root.addEventListener('click', (e) => {
    if (e.target === root || e.target.closest('[data-rm-close]')) {
      if (busy) return;
      sound?.playUiClick?.();
      close();
    }
  });

  inputEl?.addEventListener('input', () => setError(''));
  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });

  const onGlobalKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Escape' && !busy) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  window.addEventListener('keydown', onGlobalKeyDown, { capture: true });

  formEl?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const val = (inputEl?.value || '').trim();
    if (!val) {
      setError('请输入 1–12 个字的新昵称');
      inputEl?.focus?.();
      return;
    }
    if (typeof onSubmit !== 'function') {
      close();
      return;
    }
    busy = true;
    setError('');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '审核中…';
    }
    try {
      const res = await onSubmit(val);
      if (!opened) return;
      if (!res || res.ok !== true) {
        setError(res?.error || '昵称包含不合规内容，请更换后重试');
        inputEl?.focus?.();
        return;
      }
      sound?.playUiClick?.();
      close();
      onSuccess?.(res);
    } catch {
      if (!opened) return;
      setError('网络繁忙，请稍后再试');
    } finally {
      busy = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '确认改名';
      }
    }
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(focusTimer);
    focusTimer = null;
    close();
    window.removeEventListener('keydown', onGlobalKeyDown, { capture: true });
    root.remove();
  }

  return {
    open,
    close,
    dispose,
    get isOpen() {
      return opened;
    },
  };
}
