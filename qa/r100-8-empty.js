/* R100 空状态：今天没有在种植物时，新背景 + 空态文案 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const base = ff.store.get();
  const now = Date.now();
  ff.store.replace({
    ...base,
    tasks: [],
    garden: { ...base.garden, current: null },
  });
  try { localStorage.removeItem('yantu.focus.scene'); } catch (e) { /* 忽略 */ }
  ff.focusMode.open();
  await sleep(1600);
  const root = document.querySelector('.focus-mode');
  const empty = document.querySelector('.fm-empty');
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r100.png' }) : null;
  return {
    scene: root.dataset.scene,
    emptyVisible: empty ? !empty.hidden : null,
    emptyTitle: (document.querySelector('.fm-empty-title') || {}).textContent,
    stackHidden: getComputedStyle(document.querySelector('.fm-art-stack')).visibility,
    onSrc: Array.from(document.querySelectorAll('.fm-scene')).filter((x) => x.classList.contains('is-on')).map((x) => String(x.getAttribute('src') || '')),
    saved: saved ? { ok: saved.ok, filePath: saved.filePath } : null,
  };
})()
