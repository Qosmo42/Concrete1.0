/* 2.5.37 专项：草地晨光 / 草塘暖阳的左上角文字改白
   覆盖：两种场景下任务名、当前任务标签、状态行均为白字；
   分隔线与文字阴影同步调整；雪原等其他场景保持原深色。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const rgb = (v) => String(v || '').replace(/\s+/g, '');

  try {
    const ff = window.__ff;
    const P = await import('app://local/data/plants.js');
    const plant = P.plantById('spring_玫瑰');
    const base = ff.store.get();
    const now = Date.now();
    const task = {
      id: 'qa-r134-task',
      title: '复习数学',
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
          minutes: 80,
          growMin: plant.growMin,
          plantedAt: now - 3 * 86400000,
          deadlineAt: now + 86400000,
          mode: 'normal',
          lastAt: now,
        },
      },
    });
    ff.timer.setTask(task.id);

    const read = async (scene) => {
      ff.focusMode.close();
      localStorage.setItem('yantu.focus.scene', scene);
      ff.focusMode.open();
      await sleep(500);
      const root = await waitFor(() => document.querySelector('.focus-mode'), 3000);
      if (!root) throw new Error('focus mode missing');
      const taskNode = root.querySelector('.fm-task');
      const label = root.querySelector('.fm-task-label');
      const name = root.querySelector('.fm-task-name');
      const tag = root.querySelector('.fm-tag');
      const tagMin = root.querySelector('.fm-tag-min');
      const cs = (n) => n ? window.getComputedStyle(n) : null;
      return {
        scene: root.dataset.scene,
        taskColor: rgb(cs(taskNode) && cs(taskNode).color),
        labelColor: rgb(cs(label) && cs(label).color),
        nameColor: rgb(cs(name) && cs(name).color),
        tagColor: rgb(cs(tag) && cs(tag).color),
        tagShadow: cs(tag) && cs(tag).textShadow,
        minBorder: rgb(cs(tagMin) && cs(tagMin).borderLeftColor),
        taskText: taskNode && taskNode.textContent.trim(),
      };
    };

    const meadow = await read('meadow');
    check('meadow-scene', meadow.scene === 'meadow', meadow.scene);
    check('meadow-task-white', meadow.taskColor === 'rgb(255,255,255)' && meadow.nameColor === 'rgb(255,255,255)',
      { task: meadow.taskColor, name: meadow.nameColor });
    check('meadow-label-white', meadow.labelColor === 'rgba(255,255,255,0.94)', meadow.labelColor);
    check('meadow-tag-white', meadow.tagColor === 'rgb(255,255,255)', meadow.tagColor);
    check('meadow-shadow-dark', /rgba\(22, 46, 28, 0\.38\)/.test(meadow.tagShadow), meadow.tagShadow);
    check('meadow-sep-white', meadow.minBorder === 'rgba(255,255,255,0.34)', meadow.minBorder);
    check('meadow-task-text', /复习数学/.test(meadow.taskText), meadow.taskText);

    const pond = await read('pond');
    check('pond-scene', pond.scene === 'pond', pond.scene);
    check('pond-task-white', pond.taskColor === 'rgb(255,255,255)' && pond.nameColor === 'rgb(255,255,255)',
      { task: pond.taskColor, name: pond.nameColor });
    check('pond-label-white', pond.labelColor === 'rgba(255,255,255,0.94)', pond.labelColor);
    check('pond-tag-white', pond.tagColor === 'rgb(255,255,255)', pond.tagColor);
    check('pond-sep-white', pond.minBorder === 'rgba(255,255,255,0.34)', pond.minBorder);

    const snow = await read('snow');
    check('snow-scene', snow.scene === 'snow', snow.scene);
    check('snow-task-stays-dark', snow.nameColor === 'rgb(51,80,107)', { task: snow.taskColor, name: snow.nameColor });
    check('snow-label-stays-accent', snow.labelColor === 'rgb(109,134,166)', snow.labelColor);
    check('snow-tag-stays-soft', snow.tagColor === 'rgba(51,80,107,0.8)', snow.tagColor);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
