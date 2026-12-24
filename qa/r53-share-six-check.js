// 6 种植物同屏：验证分享图植物条的最大密度，以及长名称截断不压株数。
(async () => {
  const { store } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail = '') => out.checks.push({ name, pass: !!pass, detail });
  try {
    const time = await import('app://local/core/time.js');
    const plants = await import('app://local/data/plants.js');
    const sel = await import('app://local/core/selectors.js');
    const weekly = await import('app://local/modules/weekly/index.js');

    store.replace({}, 'qa-r53-six-reset');
    await sleep(300);
    const weekStart = sel.weekStartKey(0);
    const baseAt = time.keyToTime(weekStart) + 9 * 3600000;
    const normal = plants.PLANTS.filter(p => !p.challengeOnly && !p.challengeMonth);
    const picked = normal.slice(0, 6);
    store.commit('qa-r53-six-seed', (d) => {
      d.settings.ui.weeklyOffset = 0;
      d.garden.collection = picked.map((p, i) => ({
        speciesId: p.id, firstAt: baseAt + i * 3600000, lastAt: baseAt + i * 3600000,
        totalMin: p.growMin, count: i + 1, lastTaskTitle: '六种同屏', lastTaskTag: '实验',
      }));
      d.garden.harvests = picked.map((p, i) => ({
        speciesId: p.id, at: baseAt + i * 3600000, minutes: p.growMin, count: i + 1,
        taskTitle: '六种同屏', taskTag: '实验', challenge: false, legacy: false,
      }));
    });
    await sleep(200);
    const rep = sel.weekReport(store.get(), 0);
    check('six-kinds', rep.plantKinds === 6, String(rep.plantKinds));
    check('six-count', rep.plantCount === 21, String(rep.plantCount));
    const map = new Map();
    await Promise.all(picked.map((p) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { map.set(p.art, img); resolve(); };
      img.onerror = resolve;
      img.src = p.art;
      setTimeout(resolve, 1500);
    })));
    check('six-art', map.size === 6, String(map.size));
    const canvas = weekly.drawShareCard(rep, {
      summary: '六种植物同屏，检查植物条最大密度与长名称截断。',
      diary: [], sections: { summary: true, diary: true }, plantImages: map,
    });
    check('six-canvas', canvas.width === 1920 && canvas.height === 1080, canvas.width + 'x' + canvas.height);
    const saved = await window.ff.savePng({ dataUrl: canvas.toDataURL('image/png'), name: 'r53-share-six.png' });
    check('six-save', !!saved.ok, saved.filePath || saved.error || '');
    out.ok = out.checks.every(c => c.pass);
    out.path = saved.filePath;
    out.names = rep.plants.map(p => p.name);
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
  }
  return out;
})();
