/* R101：四套场景 + 空状态一次性截图，页内拼成 2×3 联络表后落盘 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const task = {
    id: 'r101-task',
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
  await sleep(1600);

  const shots = [];
  const grab = async (label) => {
    const s = await window.ff.capturePage();
    shots.push({ label, dataUrl: s.dataUrl, w: s.width, h: s.height });
  };

  await grab('草地 meadow');
  const scenes = [['pond', '草塘 pond'], ['underwater', '海底 underwater'], ['snow', '雪原 snow']];
  for (const [key, label] of scenes) {
    click(document.querySelector('.fm-bg'));
    await sleep(300);
    const opt = document.querySelector('.fm-scene-opt[data-scene="' + key + '"]');
    click(opt);
    await sleep(1900);
    await grab(label);
  }

  // 空状态
  const keep = ff.store.get().garden.current;
  ff.store.replace({ ...ff.store.get(), garden: { ...ff.store.get().garden, current: null } });
  await sleep(700);
  await grab('空状态 empty');
  ff.store.replace({ ...ff.store.get(), garden: { ...ff.store.get().garden, current: keep } });

  // 拼 2×3
  const SCALE = 0.7;
  const cw = Math.round(shots[0].w * SCALE);
  const ch = Math.round(shots[0].h * SCALE);
  const pad = 18;
  const cv = document.createElement('canvas');
  cv.width = cw * 2 + pad * 3;
  cv.height = (ch + 26) * 3 + pad;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#f4f4f0';
  cx.fillRect(0, 0, cv.width, cv.height);
  const imgs = await Promise.all(shots.map((s) => new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.src = s.dataUrl;
  })));
  imgs.forEach((im, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * (cw + pad);
    const y = pad + row * (ch + 26) + (row ? 0 : 0);
    cx.fillStyle = '#22331f';
    cx.font = '20px "Microsoft YaHei", sans-serif';
    cx.fillText(shots[i].label, x, y + 18);
    cx.drawImage(im, x, y + 24, cw, ch);
  });

  const saved = await window.ff.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'r101.png' });
  return {
    sizes: shots.map((s) => [s.label, s.w, s.h]),
    sheet: [cv.width, cv.height],
    saved: saved ? { ok: saved.ok, filePath: saved.filePath, bytes: saved.bytes, error: saved.error } : null,
  };
})()
