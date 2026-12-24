/* R100 专注背景（四套场景 + 切换面板）截图模板：__SCENE__ / __PICK__ 由 run 脚本替换 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const SCENE = '__SCENE__';
  const PICK = __PICK__ === 1;
  const ff = window.__ff;
  // 用 detail=1 的鼠标事件模拟真人点击，免得键盘焦点环留在按钮上
  const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const task = {
    id: 'r100-scene-task',
    title: '整理实验数据并写结果分析',
    tag: '实验',
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [task, ...(Array.isArray(base.tasks) ? base.tasks : [])],
    garden: {
      ...base.garden,
      current: {
        speciesId: plant.id,
        minutes: 96,
        growMin: plant.growMin,
        plantedAt: now - 3 * 86400000,
        deadlineAt: now + 86400000,
        mode: 'normal',
        lastAt: now,
      },
    },
  });
  ff.timer.setTask(task.id);
  try { localStorage.removeItem('yantu.focus.scene'); } catch (e) { /* 忽略 */ }
  ff.focusMode.open();
  await sleep(1500);

  const first = document.querySelector('.focus-mode');
  const info = {
    open: ff.focusMode.isOpen(),
    scene: first.dataset.scene,
    plant: first.dataset.plant,
    motes: document.querySelectorAll('.fm-mote').length,
    patch: !!document.querySelector('.fm-light-patch'),
    hasAurora: document.querySelectorAll('.fm-blob').length,
  };

  if (SCENE) {
    click(document.querySelector('.fm-bg'));
    await sleep(280);
    const opt = document.querySelector('.fm-scene-opt[data-scene="' + SCENE + '"]');
    info.optFound = !!opt;
    click(opt);
    await sleep(1700);
  }
  if (PICK) {
    click(document.querySelector('.fm-bg'));
    await sleep(420);
  }

  const root = document.querySelector('.focus-mode');
  const after = {
    scene: root.dataset.scene,
    pickerOpen: !document.querySelector('.fm-scene-picker').hidden,
    pickerOnCount: document.querySelectorAll('.fm-scene-opt.is-on').length,
    stored: localStorage.getItem('yantu.focus.scene'),
    imgs: Array.from(document.querySelectorAll('.fm-scene')).map((x) => ({
      src: String(x.getAttribute('src') || ''),
      on: x.classList.contains('is-on'),
      op: getComputedStyle(x).opacity,
      nw: x.naturalWidth,
      z: getComputedStyle(x).zIndex,
    })),
    clock: getComputedStyle(document.querySelector('.fm-clock')).color,
    tagColor: getComputedStyle(document.querySelector('.fm-tag')).color,
    pickerBg: (() => {
      const p = document.querySelector('.fm-scene-picker');
      if (!p) return '';
      const cs = getComputedStyle(p);
      return [cs.width, cs.backgroundColor, cs.position].join(' | ');
    })(),
  };

  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r100.png' }) : null;
  return {
    info,
    after,
    shot: shot ? { ok: shot.ok, width: shot.width, height: shot.height, error: shot.error } : null,
    saved: saved ? { ok: saved.ok, filePath: saved.filePath, bytes: saved.bytes, error: saved.error } : null,
  };
})()
