/* Lofi 白屏运行态探针：查看 webview 是否挂载、页面标题与正文是否为空。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, steps: [], errors: [] };
  try {
    window.__ff.registry.activate('noise');
    await sleep(1200);
    const lofiBtn = document.querySelector('.noise-seg button[data-tab="lofi"]');
    if (!lofiBtn) { out.errors.push('Lofi 标签不存在'); return out; }
    lofiBtn.click();
    await sleep(6500);
    const host = [...document.querySelectorAll('#page-host > .page-host')].find(x => !x.classList.contains('page-keepalive')) || document.querySelector('#page-host');
    const wv = document.querySelector('webview');
    out.steps.push({ active: window.__ff.registry.activeId, host: !!host, webview: !!wv });
    if (!wv) { out.errors.push('webview 未挂载'); return out; }
    out.src = wv.getAttribute('src');
    try { out.title = await wv.executeJavaScript('document.title'); } catch (e) { out.errors.push('title: ' + (e && e.message ? e.message : e)); }
    try { out.bodyText = (await wv.executeJavaScript('document.body ? document.body.innerText.slice(0,200) : ""')).trim(); } catch (e) { out.errors.push('body: ' + (e && e.message ? e.message : e)); }
    try { out.htmlLen = await wv.executeJavaScript('document.documentElement ? document.documentElement.outerHTML.length : 0'); } catch (e) { out.errors.push('html: ' + (e && e.message ? e.message : e)); }
    try { out.location = await wv.executeJavaScript('location.href'); } catch (e) { out.errors.push('loc: ' + (e && e.message ? e.message : e)); }
    out.ok = out.errors.length === 0 && !!out.title;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
