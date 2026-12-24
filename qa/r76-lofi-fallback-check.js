// Lofi / 在线电台兜底专项：连接失败后错误页也会发 dom-ready，不能把兜底条盖成纯白。
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false };
  try {
    registry.activate('noise');
    for (let i = 0; i < 30 && !document.querySelector('.noise-frame'); i++) await sleep(100);
    const frame = document.querySelector('.noise-frame');
    if (!frame) throw new Error('电台 webview 未创建');

    const fail = new Event('did-fail-load');
    Object.defineProperties(fail, {
      errorCode: { value: -118 },
      errorDescription: { value: 'ERR_CONNECTION_TIMED_OUT' },
      isMainFrame: { value: true },
    });
    frame.dispatchEvent(fail);
    await sleep(120);
    const fallback = document.querySelector('.noise-fallback');
    const first = fallback ? { hidden: fallback.hidden, text: fallback.textContent.trim() } : null;
    out.first = first;
    out.firstVisible = !!(first && !first.hidden && first.text.indexOf('正在自动重试') >= 0);

    // 真实失败路径里，Electron 会紧接着触发 dom-ready；这里必须保持兜底条可见。
    frame.dispatchEvent(new Event('dom-ready'));
    await sleep(180);
    out.afterDomReady = fallback ? { hidden: fallback.hidden, text: fallback.textContent.trim() } : null;
    out.stillVisible = !!(fallback && !fallback.hidden && fallback.textContent.indexOf('正在自动重试') >= 0);

    // 手动“重新载入”必须重建 webview 并显示加载遮罩，不能把遮罩永久卡住。
    const reload = document.querySelector('[data-ref="reload"]');
    if (!reload) throw new Error('缺少重新载入按钮');
    reload.click();
    await sleep(160);
    const loading = document.querySelector('.noise-loading');
    const fallback2 = document.querySelector('.noise-fallback');
    out.reload = {
      loadingDisplay: loading ? loading.style.display : '',
      loadingText: loading ? loading.textContent.trim() : '',
      fallbackHidden: fallback2 ? fallback2.hidden : null,
      frameCreated: !!document.querySelector('.noise-frame'),
    };
    out.reloadSubtitleOnce = (out.reload.loadingText.match(/第一次打开会慢一点/g) || []).length === 1;
    out.reloadOk = !!(loading && loading.style.display !== 'none' && fallback2 && fallback2.hidden && document.querySelector('.noise-frame') && out.reloadSubtitleOnce);

    out.ok = out.firstVisible && out.stillVisible && out.reloadOk;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    try { registry.activate('tasks'); } catch (e) { /* 忽略 */ }
  }
  return out;
})()
