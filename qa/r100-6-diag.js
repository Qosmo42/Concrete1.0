/* R100 诊断：面板开启 → 选场景后，panel 是否被重新打开 / 是否有多份专注层 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const task = {
    id: 'r100-diag-task', title: '整理实验数据并写结果分析', tag: '实验', done: false, createdAt: now, updatedAt: now,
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

  const sample = (tag) => {
    const p = document.querySelector('.fm-scene-picker');
    const b = document.querySelector('.fm-bg');
    return {
      tag,
      roots: document.querySelectorAll('.focus-mode').length,
      pickers: document.querySelectorAll('.fm-scene-picker').length,
      opts: document.querySelectorAll('.fm-scene-opt').length,
      hidden: p ? p.hidden : null,
      hasHiddenAttr: p ? p.hasAttribute('hidden') : null,
      display: p ? getComputedStyle(p).display : null,
      bgOn: b ? b.classList.contains('is-on') : null,
      bgExpanded: b ? b.getAttribute('aria-expanded') : null,
      scene: document.querySelector('.focus-mode').dataset.scene,
      active: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : '',
    };
  };

  const out = [sample('open')];
  document.querySelector('.fm-bg').click();
  await sleep(300);
  out.push(sample('after-bg-click'));
  document.querySelector('.fm-scene-opt[data-scene="pond"]').click();
  out.push(sample('after-opt-0ms'));
  await sleep(60); out.push(sample('after-opt-60ms'));
  await sleep(200); out.push(sample('after-opt-260ms'));
  await sleep(700); out.push(sample('after-opt-960ms'));
  await sleep(700); out.push(sample('after-opt-1660ms'));

  // 再试一次：点空白收面板
  document.querySelector('.fm-bg').click();
  await sleep(260);
  out.push(sample('reopen'));
  document.querySelector('.fm-clock').click();
  await sleep(260);
  out.push(sample('after-clock-click'));

  // 再试一次：Esc 收面板
  document.querySelector('.fm-bg').click();
  await sleep(260);
  out.push(sample('reopen2'));
  document.querySelector('.focus-mode').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(260);
  out.push(sample('after-esc'));
  out.push({ stillOpen: ff.focusMode.isOpen() });

  return { samples: out };
})()
