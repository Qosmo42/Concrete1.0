/* R100 过渡帧：交叉淡入中间态，确认没有底色闪烁 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  ff.store.replace({
    ...base,
    garden: {
      ...base.garden,
      current: {
        speciesId: plant.id, minutes: 96, growMin: plant.growMin,
        plantedAt: now - 3 * 86400000, deadlineAt: now + 86400000, mode: 'normal', lastAt: now,
      },
    },
  });
  try { localStorage.setItem('yantu.focus.scene', 'meadow'); } catch (e) { /* 忽略 */ }
  ff.focusMode.open();
  await sleep(1500);
  document.querySelector('.fm-bg').click();
  await sleep(240);
  document.querySelector('.fm-scene-opt[data-scene="underwater"]').click();
  await sleep(200);
  const layers = Array.from(document.querySelectorAll('.fm-scene')).map((x) => ({
    src: String(x.getAttribute('src') || ''),
    on: x.classList.contains('is-on'),
    op: getComputedStyle(x).opacity,
    z: getComputedStyle(x).zIndex,
  }));
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r100.png' }) : null;
  return { layers, saved: saved ? { ok: saved.ok, filePath: saved.filePath } : null };
})()
