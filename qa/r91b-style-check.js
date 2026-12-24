/* R91b 关闭后 overlay 计算样式随时间变化 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, samples: [], errors: [] };
  try {
    document.querySelector('#sidebarFocus').click();
    await sleep(450);
    const fm = document.querySelector('.focus-mode');
    out.before = { open: fm.dataset.open, vis: getComputedStyle(fm).visibility, op: getComputedStyle(fm).opacity, style: fm.getAttribute('style') };
    document.querySelector('.focus-mode .fm-exit').click();
    out.afterClick = { open: fm.dataset.open, vis: getComputedStyle(fm).visibility, op: getComputedStyle(fm).opacity };
    for (const t of [0, 100, 250, 400, 600, 900, 1500, 2500]) {
      await sleep(t === 0 ? 0 : t - (out.samples.length ? out.samples[out.samples.length - 1].t : 0));
      out.samples.push({ t, open: fm.dataset.open, vis: getComputedStyle(fm).visibility, op: getComputedStyle(fm).opacity, anims: fm.getAnimations().map((a) => a.transitionProperty || a.animationName) });
    }
    out.htmlClass = document.documentElement.className;
    out.ok = true;
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  console.log('EVAL_RESULT ' + JSON.stringify(out));
})();
