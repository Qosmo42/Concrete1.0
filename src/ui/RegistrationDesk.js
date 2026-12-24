import { clerkSpeaker, clerkDialogueStyles } from './ClerkDialogue.js';
import { createIdPhotoBooth } from '../game/IdPhotoBooth.js';

const CSS = `
#viewport.registration-active {position:fixed;inset:0;z-index:9990}
.lz-registration {
  position:fixed;inset:var(--reg-top,0px) 0 auto;margin:0;padding:0;width:100%;height:var(--reg-height,100%);max-width:none;max-height:none;
  overflow:hidden;border:0;background:transparent;color:#14181f;box-sizing:border-box;
  font-family:var(--font-ui,"PingFang SC","Microsoft YaHei",sans-serif);
}
.lz-registration::backdrop {background:transparent}
.lz-registration * {box-sizing:border-box}
.lz-registration button,.lz-registration input {font:inherit}
${clerkDialogueStyles}
.reg-slip {
  display:flex;align-items:center;gap:12px;position:relative;max-width:620px;
  padding:10px 12px 10px 16px;background:#f4f6f9;color:#14181f;border:2px solid #14181f;
  border-radius:12px;box-shadow:4px 4px 0 rgba(20,24,31,.14);font-size:15px;
}
.reg-slip label {font-weight:900;flex:none;letter-spacing:.06em;color:#14181f}
.reg-slip input {min-width:0;width:100%;padding:7px 10px;color:#14181f;background:#ffffff;
  border:2px solid #cbd5e1;border-radius:8px;font-weight:700;outline:none;transition:border-color .15s,box-shadow .15s}
.reg-slip input:focus {border-color:#14181f;box-shadow:0 0 0 3px rgba(0,184,148,.22)}
.reg-slip input::placeholder {color:#94a3b8;font-weight:500}
.reg-slip .reg-next {flex:none;padding:8px 16px;border:2px solid #14181f;border-radius:9px;
  background:#ccf73a;color:#14181f;font-weight:900;cursor:pointer;box-shadow:3px 3px 0 #14181f;transition:background .14s,transform .14s}
.reg-next:hover {background:#d8ff52;transform:translate(-1px,-1px)}
.reg-next:active {transform:translateY(1px)}
.reg-next:disabled {opacity:.62;cursor:wait;transform:none}
.reg-err {
  margin:6px 0 0;padding:6px 10px;max-width:620px;border-radius:8px;
  background:#fff1f2;color:#be123c;border:1.8px solid #fb7185;
  font-size:12px;font-weight:800;line-height:1.4;
}
.reg-err[hidden] {display:none}
.reg-slip button:focus-visible,.reg-slip input:focus-visible {outline:2px solid #00b894;outline-offset:2px}

@media(max-width:650px){
  .reg-slip {gap:8px;padding:8px;font-size:14px}
  .reg-slip input {font-size:16px}
  .reg-slip .reg-next {padding:7px}
}
@media(max-height:460px){
  .reg-slip {padding:4px 8px}
}
`;

export function openRegistrationDesk({ engine, name, onRegister, validateName = null }) {
  if (!document.querySelector('#lz-registration-style')) {
    const style = document.createElement('style');
    style.id = 'lz-registration-style';
    style.textContent = CSS;
    document.head.append(style);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'lz-registration';
  dialog.setAttribute('aria-labelledby', 'reg-question');
  dialog.innerHTML = `
    <section class="reg-panel">
      ${clerkSpeaker}
      <p class="reg-line" id="reg-question" tabindex="-1" autofocus>来办居民证呀？名字怎么写？</p>
      <form class="reg-slip">
        <label for="reg-name">姓名</label>
        <input id="reg-name" name="resident" maxlength="12" placeholder="写下你的游戏昵称" autocomplete="off" required>
        <button class="reg-next" type="submit">确认姓名</button>
      </form>
      <p class="reg-err" data-reg-err hidden></p>
    </section>`;
  const input = dialog.querySelector('input');
  const submitBtn = dialog.querySelector('.reg-next');
  const errEl = dialog.querySelector('[data-reg-err]');
  input.value = name || '';
  let checking = false;
  function setErr(msg) {
    if (!errEl) return;
    if (msg) {
      errEl.textContent = msg;
      errEl.hidden = false;
    } else {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  }
  const viewport = engine.renderer.domElement;
  const visibleViewport = window.visualViewport;
  function fitVisibleArea() {
    if (!visibleViewport) return;
    dialog.style.setProperty('--reg-height', visibleViewport.height + 'px');
    dialog.style.setProperty('--reg-top', visibleViewport.offsetTop + 'px');
  }
  const resume = engine.isRunning;
  const start = performance.now();
  let booth, frame = 0, last = start, closed = false;
  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    visibleViewport?.removeEventListener('resize', fitVisibleArea);
    visibleViewport?.removeEventListener('scroll', fitVisibleArea);
    booth?.dispose();
    if (dialog.open) dialog.close();
    dialog.remove();
    viewport.classList.remove('registration-active');
    if (resume) engine.resume();
  }
  function render(now) {
    const elapsed = (now - start) / 1000;
    booth.draw({ dt: Math.min((now - last) / 1000, 0.06), elapsed, reveal: 0,
      ready: 0, live: false, talking: elapsed < 1.8 });
    last = now;
    frame = requestAnimationFrame(render);
  }
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  input.addEventListener('input', () => {
    input.setCustomValidity('');
    setErr('');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
  });
  dialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (checking) return;
    const value = input.value.trim();
    if (!value) {
      input.setCustomValidity('请写下你的游戏昵称');
      input.reportValidity();
      return;
    }
    setErr('');
    if (typeof validateName === 'function') {
      checking = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '审核中…';
      }
      try {
        const res = await validateName(value);
        if (closed) return;
        if (!res || res.ok !== true) {
          setErr(res?.error || '昵称包含不合规内容，请更换后重试');
          input.focus();
          return;
        }
      } catch {
        if (closed) return;
        setErr('昵称审核暂时繁忙，请稍后重试');
        return;
      } finally {
        checking = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '确认姓名';
        }
      }
    }
    close();
    onRegister(value);
  });
  try {
    engine.pause();
    booth = createIdPhotoBooth(engine, null, { registration: true });
    viewport.classList.add('registration-active');
    document.body.append(dialog);
    fitVisibleArea();
    visibleViewport?.addEventListener('resize', fitVisibleArea);
    visibleViewport?.addEventListener('scroll', fitVisibleArea);
    dialog.showModal();
    render(performance.now());
  } catch (error) {
    close();
    throw error;
  }
  return close;
}
