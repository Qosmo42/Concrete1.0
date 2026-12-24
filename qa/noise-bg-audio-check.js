// 真实音频验证：在 Lofi 页点一次播放，然后切到任务页，看 guest 是否仍在发声。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  if (registry.activeId !== 'noise') registry.activate('noise');
  await sleep(700);
  const tabBtns = document.querySelectorAll('.noise-seg .seg-btn');
  if (tabBtns[1] && !tabBtns[1].classList.contains('is-active')) tabBtns[1].click();
  const wv = document.querySelector('.noise-frame');
  if (!wv) return { ok: false, reason: 'no webview' };

  // 等 guest 真正可执行脚本（刚创建的 webview 还没 attach 时 executeJavaScript 会抛错）
  await new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try { wv.addEventListener('dom-ready', finish, { once: true }); } catch (e) { /* ignore */ }
    setTimeout(finish, 15000);
    const poll = async () => {
      for (let i = 0; i < 30 && !done; i++) {
        await sleep(400);
        try { const id = wv.getWebContentsId(); if (id) { await sleep(500); finish(); return; } } catch (e) { /* not attached yet */ }
      }
      finish();
    };
    poll();
  });
  await sleep(1000);

  let played = null;
  try {
    played = await wv.executeJavaScript(`(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => (x.getAttribute('aria-label') || '') === '播放');
      if (!b) return { ok: false, reason: 'no play button', buttons: Array.from(document.querySelectorAll('button')).map(x => x.getAttribute('aria-label') || (x.textContent || '').trim().slice(0, 20)).slice(0, 12) };
      b.click();
      return { ok: true };
    })()`, true);
  } catch (e) { played = { ok: false, reason: e.message }; }
  await sleep(2500);

  let state = null;
  try {
    state = await wv.executeJavaScript(`(() => {
      const audios = Array.from(document.querySelectorAll('audio')).map(a => ({paused:a.paused, volume:a.volume, src:(a.currentSrc||'').slice(0,60)}));
      audios.forEach(a => { try { a.volume = 0.05; } catch (e) {} });
      return { audios, vis: document.visibilityState, hidden: document.hidden };
    })()`, true);
  } catch (e) { state = { error: e.message }; }
  const audibleBefore = (() => { try { return wv.isCurrentlyAudible(); } catch (e) { return String(e.message); } })();

  const tasksNav = document.querySelector('.nav-item[data-nav="tasks"]');
  if (tasksNav) tasksNav.click(); else registry.activate('tasks');
  await sleep(800);
  const activeWhileHidden = registry.activeId;
  await sleep(3000);
  const hiddenFrame = !!document.querySelector('.noise-frame');
  const audibleAfter = (() => { try { return wv.isCurrentlyAudible(); } catch (e) { return String(e.message); } })();
  let stateAfter = null;
  try {
    stateAfter = await wv.executeJavaScript(`(() => {
      const audios = Array.from(document.querySelectorAll('audio')).map(a => ({paused:a.paused, volume:a.volume, src:(a.currentSrc||'').slice(0,60)}));
      return { audios, vis: document.visibilityState, hidden: document.hidden };
    })()`, true);
  } catch (e) { stateAfter = { error: e.message }; }

  registry.activate('noise');
  await sleep(700);
  const currentFrame = document.querySelector('.noise-frame');
  const sameNode = currentFrame === wv;
  const released = !hiddenFrame;
  return {
    // 正在发声时必须保留同一个 guest；没有声音时允许按省内存策略释放。
    ok: played.ok && activeWhileHidden === 'tasks' && (audibleBefore === true ? (sameNode && audibleAfter === true) : released),
    played,
    state,
    audibleBefore,
    activeWhileHidden,
    hiddenFrame,
    audibleAfter,
    stateAfter,
    sameNode,
    released,
  };
})();
