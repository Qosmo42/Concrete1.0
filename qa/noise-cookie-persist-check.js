// 重启后的持久化验证：不写入，只读取上一轮放在 persist:noise 里的探针。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  if (registry.activeId !== 'noise') registry.activate('noise');
  await sleep(700);
  // 上次退出前可能停在 B 站或 Lofi，先切回白噪音库再验它自己站点里的存储
  const noiseBtn = document.querySelector('.noise-seg .seg-btn[data-tab="noise"]');
  if (noiseBtn && !noiseBtn.classList.contains('is-active')) noiseBtn.click();
  await sleep(1500);
  const wv = document.querySelector('.noise-frame');
  if (!wv) return { ok: false, reason: 'no webview' };
  const ready = await new Promise((resolve) => {
    let done = false;
    const finish = (ok) => { if (done) return; done = true; resolve(ok); };
    // 脚本可能在 dom-ready 之后才执行，先看 isLoading；不是加载中就直接认为已就绪
    try { if (typeof wv.isLoading === 'function' && !wv.isLoading()) return finish(true); } catch (e) { /* 继续等事件 */ }
    wv.addEventListener('dom-ready', () => finish(true), { once: true });
    wv.addEventListener('did-finish-load', () => finish(true), { once: true });
    wv.addEventListener('did-fail-load', (e) => { if (e && e.isMainFrame === false) return; finish(false); }, { once: true });
    setTimeout(() => finish(false), 9000);
  });
  let local = null;
  let cookie = null;
  try { local = await wv.executeJavaScript("localStorage.getItem('ff_noise_probe')", true); } catch (e) { local = 'error:' + e.message; }
  try { cookie = await wv.executeJavaScript('document.cookie', true); } catch (e) { cookie = 'error:' + e.message; }
  return {
    ok: ready && local === '1' && typeof cookie === 'string' && cookie.indexOf('ff_noise_probe=1') >= 0,
    ready,
    partition: wv.getAttribute('partition'),
    local,
    cookie,
    src: wv.src,
  };
})();
