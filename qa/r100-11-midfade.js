/* R100 过渡配色采样 + 中段截图：确认换场过程中文字始终压在合适的底色上 */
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

  const t0 = performance.now();
  const read = () => {
    const clock = document.querySelector('.fm-clock');
    const root = document.querySelector('.focus-mode');
    const layers = Array.from(document.querySelectorAll('.fm-scene')).map((x) => +getComputedStyle(x).opacity.slice(0, 5));
    return {
      ms: Math.round(performance.now() - t0),
      ink: getComputedStyle(clock).color,
      scene: root.dataset.scene,
      ops: layers,
    };
  };
  document.querySelector('.fm-scene-opt[data-scene="underwater"]').click();
  const samples = [read()];
  await sleep(200); samples.push(read());
  await sleep(280); samples.push(read());
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r100.png' }) : null;
  await sleep(600); samples.push(read());
  await sleep(500); samples.push(read());
  return { samples, saved: saved ? { ok: saved.ok, filePath: saved.filePath } : null };
})()
