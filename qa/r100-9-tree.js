/* R100 树类植物 + 雪原：看大立绘会不会压到时钟 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_樱花') || P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const task = {
    id: 'r100-tree-task', title: '设计评审：梳理交互流程与边界场景', tag: '评审', done: false, createdAt: now, updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [task, ...(Array.isArray(base.tasks) ? base.tasks : [])],
    garden: {
      ...base.garden,
      current: {
        speciesId: plant.id, minutes: 240, growMin: plant.growMin,
        plantedAt: now - 2 * 86400000, deadlineAt: now + 86400000, mode: 'normal', lastAt: now,
      },
    },
  });
  ff.timer.setTask(task.id);
  try { localStorage.setItem('yantu.focus.scene', 'snow'); } catch (e) { /* 忽略 */ }
  ff.focusMode.open();
  await sleep(1800);
  const root = document.querySelector('.focus-mode');
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r100.png' }) : null;
  return {
    plant: plant.id,
    scene: root.dataset.scene,
    stage: root.dataset.stage,
    tag: (document.querySelector('.fm-tag') || {}).textContent,
    rect: (() => {
      const a = document.querySelector('.fm-art-stack').getBoundingClientRect();
      const c = document.querySelector('.fm-clock').getBoundingClientRect();
      return { artBottom: Math.round(a.bottom), clockTop: Math.round(c.top), overlap: a.bottom > c.top };
    })(),
    saved: saved ? { ok: saved.ok, filePath: saved.filePath } : null,
  };
})()
