// 白噪音 · Lofi：验证三个内嵌站点使用持久化分区，且切页后保活不销毁。
// 只读检查 + 在站点自己的存储里写一个探针键；不改应用数据。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;

  function waitReady(wv, ms = 9000) {
    return new Promise((resolve) => {
      if (!wv) return resolve(false);
      let done = false;
      const finish = (ok) => { if (done) return; done = true; resolve(ok); };
      try { if (typeof wv.isLoading === 'function' && !wv.isLoading()) return finish(true); } catch (e) { /* 继续等事件 */ }
      wv.addEventListener('dom-ready', () => finish(true), { once: true });
      wv.addEventListener('did-finish-load', () => finish(true), { once: true });
      wv.addEventListener('did-fail-load', (e) => {
        if (e && e.isMainFrame === false) return;
        finish(false);
      }, { once: true });
      setTimeout(() => finish(false), ms);
    });
  }

  async function probe(wv, code) {
    try { return await wv.executeJavaScript(code, true); } catch (e) { return { error: String(e && e.message ? e.message : e) }; }
  }

  registry.activate('noise');
  await sleep(500);
  // 固定从白噪音库开始，避免上次停在 B 站导致探针写到别的 origin
  const noiseBtn = document.querySelector('.noise-seg .seg-btn[data-tab="noise"]');
  if (noiseBtn && !noiseBtn.classList.contains('is-active')) noiseBtn.click();
  await sleep(1200);
  let wv = document.querySelector('.noise-frame');
  const partitionAttr = wv ? wv.getAttribute('partition') : null;
  const ready = await waitReady(wv, 9000);
  if (ready) {
    await probe(wv, "localStorage.setItem('ff_noise_probe','1'); document.cookie='ff_noise_probe=1; path=/';");
  }
  const before = {
    ready,
    webContentsId: (() => { try { return wv.getWebContentsId(); } catch (e) { return null; } })(),
    local: ready ? await probe(wv, "localStorage.getItem('ff_noise_probe')") : null,
    cookie: ready ? await probe(wv, "document.cookie") : null,
    src: wv ? wv.src : null,
  };

  // 切到任务页：按旧实现这里会销毁 iframe；现在应当只隐藏、不销毁
  registry.activate('tasks');
  await sleep(500);
  const hidden = {
    active: registry.activeId,
    frameCount: document.querySelectorAll('.noise-frame').length,
    keepAliveClass: !!(document.querySelector('.page-keepalive')),
    frameConnected: !!(wv && wv.isConnected),
    sameNode: document.querySelector('.noise-frame') === wv,
  };

  registry.activate('noise');
  await sleep(400);
  const after = {
    active: registry.activeId,
    webContentsId: (() => { try { return wv.getWebContentsId(); } catch (e) { return null; } })(),
    local: await probe(wv, "localStorage.getItem('ff_noise_probe')"),
    cookie: await probe(wv, "document.cookie"),
    visible: !!(wv && wv.isConnected && !wv.closest('.page-keepalive')),
  };

  // 逐个站点检查 partition 属性和是否能建出 webview
  const tabs = {};
  for (const id of ['noise', 'lofi', 'bili']) {
    const btn = document.querySelector('.noise-seg .seg-btn[data-tab="' + id + '"]');
    if (!btn) { tabs[id] = { ok: false, reason: 'no button' }; continue; }
    btn.click();
    await sleep(700);
    if (id === 'bili') {
      const startBtn = document.querySelector('[data-ref="startBili"]');
      if (startBtn) startBtn.click();
    }
    await sleep(1200);
    const cur = document.querySelector('.noise-frame');
    tabs[id] = {
      ok: !!cur,
      partition: cur ? cur.getAttribute('partition') : null,
      src: cur ? cur.getAttribute('src') : null,
    };
  }

  // 回到白噪音页，避免测试结束时停在 B 站
  const back = document.querySelector('.noise-seg .seg-btn[data-tab="noise"]');
  if (back) back.click();
  await sleep(300);

  return {
    ok: !!wv && partitionAttr === 'persist:noise' && hidden.frameConnected && hidden.keepAliveClass && hidden.sameNode
      && after.visible && before.local === '1' && after.local === '1'
      && after.cookie && after.cookie.indexOf('ff_noise_probe=1') >= 0
      && ['noise', 'lofi', 'bili'].every((id) => tabs[id] && tabs[id].partition === 'persist:noise'),
    partitionAttr,
    before,
    hidden,
    after,
    tabs,
  };
})();
