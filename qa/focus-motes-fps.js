// 专注页浮尘动画帧率：56 颗 mote + 背景光斑同时运行时的长帧。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  ff.store.replace({}, 'qa-focus-motes-reset');
  await sleep(300);
  ff.focusMode.open();
  await sleep(1800);
  const nodes = document.querySelectorAll('.focus-mode .fm-mote');
  let frames = 0;
  let maxGap = 0;
  let last = performance.now();
  const start = last;
  await new Promise((resolve) => {
    function tick(now) {
      frames += 1;
      maxGap = Math.max(maxGap, now - last);
      last = now;
      if (now - start < 6000) requestAnimationFrame(tick);
      else resolve();
    }
    requestAnimationFrame(tick);
  });
  return {
    ok: nodes.length >= 40,
    motes: nodes.length,
    fps: Math.round((frames / (performance.now() - start)) * 1000 * 10) / 10,
    maxGapMs: Math.round(maxGap * 10) / 10,
  };
})();
