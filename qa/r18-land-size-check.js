/* 花草土地贴图尺寸：应与树木土地同宽（树木立绘宽度的 72%）。 */
(async () => {
  const { registry, focusMode } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 10000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, errors: [] };
  try {
    await waitFor(() => registry.activeId, 12000);
    registry.activate('pomodoro');
    await sleep(300);
    focusMode.open();
    await waitFor(() => document.querySelector('.focus-mode[data-open="1"]'), 8000);
    await sleep(700);
    const root = document.querySelector('.focus-mode[data-open="1"]');
    const land = root.querySelector('.fm-land');
    const stack = root.querySelector('.fm-art-stack');
    if (!root || !land || !stack) throw new Error('focus land/stack missing');
    const oldKind = root.dataset.artKind;
    root.dataset.artKind = 'flower';
    await sleep(120);
    out.flower = { art: stack.getBoundingClientRect().width, land: land.getBoundingClientRect().width };
    root.dataset.artKind = 'tree';
    await sleep(120);
    out.tree = { art: stack.getBoundingClientRect().width, land: land.getBoundingClientRect().width };
    root.dataset.artKind = oldKind || 'flower';
    out.flowerLandMatchesTree = Math.abs(out.flower.land - out.tree.land) <= 1.5;
    out.landIs72pct = Math.abs(out.tree.land - out.tree.art * 0.72) <= 1.5;
    // 花草立绘本身不跟着土地一起放大：1024 窗口下应仍是 min(30vh, 278px)。
    out.flowerArtUnchanged = Math.abs(out.flower.art - 278) <= 2;
    out.ok = out.flowerLandMatchesTree && out.landIs72pct && out.flowerArtUnchanged;
    focusMode.close();
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  return out;
})()
