// 专注页浮尘性能对照：56 颗 mote 下逐项关掉 will-change / blur，看长帧是否下降。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  ff.store.replace({}, 'qa-focus-motes-perf-reset');
  await sleep(300);
  ff.focusMode.open();
  await sleep(2600);
  async function probe(ms = 4000) {
    let frames = 0;
    let maxGap = 0;
    let last = performance.now();
    const start = last;
    await new Promise((resolve) => {
      function tick(now) {
        frames += 1;
        maxGap = Math.max(maxGap, now - last);
        last = now;
        if (now - start < ms) requestAnimationFrame(tick);
        else resolve();
      }
      requestAnimationFrame(tick);
    });
    return {
      fps: Math.round((frames / (performance.now() - start)) * 1000 * 10) / 10,
      maxGapMs: Math.round(maxGap * 10) / 10,
    };
  }
  const style = document.createElement('style');
  document.head.append(style);
  const setCss = (text) => { style.textContent = text; };
  setCss('');
  const base = await probe();
  setCss('.fm-mote{will-change:auto!important}');
  const noWillChange = await probe();
  setCss('.fm-mote{filter:none!important}');
  const noBlur = await probe();
  setCss('.fm-mote{will-change:auto!important;filter:none!important}');
  const noBoth = await probe();
  style.remove();
  return {
    ok: true,
    motes: document.querySelectorAll('.fm-mote').length,
    base,
    noWillChange,
    noBlur,
    noBoth,
  };
})();
