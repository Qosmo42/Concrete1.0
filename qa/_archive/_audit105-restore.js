/* R105 检修回归：恢复备份 / 清空数据后，运行时模块开关必须跟上存档 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const base = () => store.get();
  const withSeed = (modules) => {
    const s = base();
    return Object.assign({}, s, {
      settings: Object.assign({}, s.settings, { modules: Object.assign({}, s.settings.modules, modules) }),
      garden: Object.assign({}, s.garden, { daily: null }),
    });
  };
  const today = new Date();
  const todayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

  // ---------- 重新启用：init 必须补跑 ----------
  store.replace(withSeed({ forest: true }), 'qa105-sync');
  registry.refreshNav();
  await sleep(500);
  check('刷新导航后森林模块补跑 init（当天种子已生成）', !!(base().garden && base().garden.daily), JSON.stringify(base().garden && base().garden.daily));
  check('种子日期是今天', base().garden.daily && base().garden.daily.date === todayKey, base().garden.daily && base().garden.daily.date);

  // ---------- 关闭后重新打开：dispose 再 init ----------
  registry.setEnabled('forest', false);
  await sleep(300);
  check('关闭森林后开关状态为假', registry.isEnabled('forest') === false);
  store.replace(withSeed({ forest: true }), 'import');
  registry.refreshNav();
  await sleep(500);
  check('恢复备份里森林是开的 → 运行时重新挂上', registry.isEnabled('forest') === true && !!(base().garden && base().garden.daily), String(!!(base().garden && base().garden.daily)));

  // ---------- 已初始化的模块不会被重复初始化 ----------
  const seedBefore = JSON.stringify(base().garden && base().garden.daily);
  registry.refreshNav();
  registry.refreshNav();
  await sleep(300);
  check('重复刷新导航不重复播种', JSON.stringify(base().garden && base().garden.daily) === seedBefore, JSON.stringify(base().garden && base().garden.daily));

  // ---------- 当前页被恢复成关闭：必须让位 ----------
  if (registry.isEnabled('noise')) {
    registry.activate('noise');
    await sleep(900);
    check('切到白噪音页', registry.activeId === 'noise', registry.activeId);
    const s = base();
    store.replace(Object.assign({}, s, {
      settings: Object.assign({}, s.settings, { modules: Object.assign({}, s.settings.modules, { noise: false }) }),
    }), 'import');
    registry.refreshNav();
    await sleep(900);
    check('恢复后当前页被关掉 → 自动切到别的页', registry.activeId && registry.activeId !== 'noise', registry.activeId);
    check('白噪音导航项已隐藏', !document.querySelector('[data-nav="noise"]'));
    const s2 = base();
    store.replace(Object.assign({}, s2, {
      settings: Object.assign({}, s2.settings, { modules: Object.assign({}, s2.settings.modules, { noise: true }) }),
    }), 'qa105-restore-noise');
    registry.refreshNav();
    await sleep(600);
    check('重新打开白噪音后导航项回来', !!document.querySelector('[data-nav="noise"]'), !!document.querySelector('[data-nav="noise"]'));
  } else {
    check('白噪音初始可用', false, 'noise disabled');
  }

  // ---------- 收尾 ----------
  const keep = store.get().settings || {};
  store.replace({
    settings: Object.assign({}, keep, { modules: {} }),
    garden: Object.assign({}, store.get().garden, { daily: null }),
  }, 'qa105-clear');
  out.ok = out.errors.length === 0;
  return out;
})()
