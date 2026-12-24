/* R100 复验：草塘场景 + 帧率 + 关闭/重开是否记住选择 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const task = {
    id: 'r100-verify-task', title: '整理实验数据并写结果分析', tag: '实验', done: false, createdAt: now, updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [task, ...(Array.isArray(base.tasks) ? base.tasks : [])],
    garden: {
      ...base.garden,
      current: {
        speciesId: plant.id, minutes: 96, growMin: plant.growMin,
        plantedAt: now - 3 * 86400000, deadlineAt: now + 86400000, mode: 'normal', lastAt: now,
      },
    },
  });
  ff.timer.setTask(task.id);
  try { localStorage.removeItem('yantu.focus.scene'); } catch (e) { /* 忽略 */ }
  ff.focusMode.open();
  await sleep(1400);

  document.querySelector('.fm-bg').click();
  await sleep(280);
  document.querySelector('.fm-scene-opt[data-scene="pond"]').click();
  await sleep(1800);
  const root = document.querySelector('.focus-mode');
  const picked = {
    scene: root.dataset.scene,
    pickerOpen: !document.querySelector('.fm-scene-picker').hidden,
    active: document.activeElement ? String(document.activeElement.className) : '',
    stored: localStorage.getItem('yantu.focus.scene'),
  };

  // 帧率：连续 90 帧的平均间隔
  const fps = await new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    const step = () => {
      const t = performance.now();
      times.push(t - last);
      last = t;
      if (times.length < 90) requestAnimationFrame(step);
      else {
        const arr = times.slice(5).sort((a, b) => a - b);
        const avg = arr.reduce((s, v) => s + v, 0) / arr.length;
        resolve({ avgMs: +avg.toFixed(2), fps: +(1000 / avg).toFixed(1), p95Ms: +arr[Math.floor(arr.length * 0.95)].toFixed(2) });
      }
    };
    requestAnimationFrame(step);
  });

  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r100.png' }) : null;

  // 关闭 → 重开：应恢复已选场景
  ff.focusMode.close();
  await sleep(800);
  const closed = {
    hidden: !!document.querySelector('.focus-mode').hidden,
    sceneSrc: Array.from(document.querySelectorAll('.fm-scene')).map((x) => String(x.getAttribute('src') || '')),
    sceneOn: Array.from(document.querySelectorAll('.fm-scene')).map((x) => x.classList.contains('is-on')),
  };
  ff.focusMode.open();
  await sleep(1600);
  const r2 = document.querySelector('.focus-mode');
  const reopened = {
    scene: r2.dataset.scene,
    onSrc: Array.from(document.querySelectorAll('.fm-scene')).filter((x) => x.classList.contains('is-on')).map((x) => String(x.getAttribute('src') || '')),
    pickerOnCount: document.querySelectorAll('.fm-scene-opt.is-on').length,
    pickerOnScene: (document.querySelector('.fm-scene-opt.is-on') || {}).dataset ? document.querySelector('.fm-scene-opt.is-on').dataset.scene : '',
  };

  return { picked, fps, closed, reopened, saved: saved ? { ok: saved.ok, filePath: saved.filePath, bytes: saved.bytes } : null };
})()
