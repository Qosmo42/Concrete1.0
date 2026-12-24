/* 侧边栏分组重命名回归：
   1) 默认三个分组名称；
   2) API 改名后侧边栏与设置输入框同步，写入 store；
   3) 空名称回退默认、超长截到 12 字、非法分组拒绝；
   4) 关闭 / 重开插件后名称仍保留；
   5) 设置页“恢复默认分组、名称与顺序”同时还原名称和顺序。
*/
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const sideTitle = (id) => {
    const node = document.querySelector('[data-nav-group="' + id + '"] .nav-group-title');
    return node ? node.textContent.trim() : '';
  };
  const titleInput = (id) => document.querySelector('[data-ref="nav-group-title-' + id + '"]');

  try {
    store.replace({}, 'qa-nav-group-title');
    await waitFor(() => registry.activeId, 12000);
    await sleep(350);

    check('default-titles',
      registry.navGroupTitle('garden') === '小树林与图鉴' &&
      registry.navGroupTitle('life') === '天气与放松' &&
      registry.navGroupTitle('study') === '学习与记录',
      [registry.navGroupTitle('garden'), registry.navGroupTitle('life'), registry.navGroupTitle('study')]);
    check('default-sidebar-titles',
      sideTitle('garden') === '小树林与图鉴' && sideTitle('life') === '天气与放松' && sideTitle('study') === '学习与记录',
      [sideTitle('garden'), sideTitle('life'), sideTitle('study')]);

    // ---- API 改名 ----
    const renamed = registry.setNavGroupTitle('garden', '科研花园');
    await sleep(120);
    const saved = store.get().settings.ui.navGroupTitles || {};
    check('rename-returned', renamed === true);
    check('rename-api', registry.navGroupTitle('garden') === '科研花园', registry.navGroupTitle('garden'));
    check('rename-sidebar', sideTitle('garden') === '科研花园', sideTitle('garden'));
    check('rename-store', saved.garden === '科研花园', saved);
    check('rename-meta', (registry.navGroupMeta('garden') || {}).title === '科研花园', registry.navGroupMeta('garden'));

    // ---- 设置页输入框同步 ----
    registry.activate('settings');
    await waitFor(() => titleInput('garden'), 12000);
    await sleep(220);
    const gi = titleInput('garden');
    check('settings-title-input', !!gi && gi.value === '科研花园', gi ? gi.value : 'missing');

    gi.value = '文献与数据';
    gi.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(260);
    check('settings-change-sidebar', sideTitle('garden') === '文献与数据', sideTitle('garden'));
    check('settings-change-store', (store.get().settings.ui.navGroupTitles || {}).garden === '文献与数据');
    check('settings-rerender-value', (titleInput('garden') || {}).value === '文献与数据', (titleInput('garden') || {}).value);
    const gardenOption = document.querySelector('[data-ref="nav-group-forest"] option[value="garden"]');
    check('settings-select-option-title', !!gardenOption && gardenOption.textContent === '文献与数据', gardenOption ? gardenOption.textContent : 'missing');

    // ---- 空值 / 超长 / 非法分组 ----
    registry.setNavGroupTitle('life', '   ');
    await sleep(100);
    check('empty-restores-default', registry.navGroupTitle('life') === '天气与放松' && sideTitle('life') === '天气与放松', sideTitle('life'));
    registry.setNavGroupTitle('study', '一二三四五六七八九十一二三四五');
    await sleep(100);
    check('title-clipped-12', registry.navGroupTitle('study') === '一二三四五六七八九十一二', registry.navGroupTitle('study'));
    check('invalid-group-refused', registry.setNavGroupTitle('pomodoro', '不该存在') === false && registry.setNavGroupTitle('nope', '不该存在') === false);

    // ---- 关闭 / 重开插件后名称保留 ----
    registry.setEnabled('forest', false);
    await sleep(180);
    check('forest-off-title-kept', registry.navGroupTitle('garden') === '文献与数据' && sideTitle('garden') === '文献与数据', sideTitle('garden'));
    registry.setEnabled('forest', true);
    await sleep(180);
    check('forest-on-title-restored', registry.navGroupTitle('garden') === '文献与数据' && sideTitle('garden') === '文献与数据', sideTitle('garden'));

    // ---- 设置页恢复默认：名称 + 顺序 ----
    registry.activate('settings');
    await waitFor(() => document.querySelector('[data-ref="navOrderReset"]'), 12000);
    await sleep(220);
    registry.setNavOrder(['weather', 'noise', 'toolkit', 'notes', 'catalog', 'forest', 'ddl', 'weekly', 'stats', 'tasks']);
    document.querySelector('[data-ref="navOrderReset"]').click();
    await sleep(300);
    check('reset-titles', registry.navGroupTitle('garden') === '小树林与图鉴' &&
      registry.navGroupTitle('life') === '天气与放松' && registry.navGroupTitle('study') === '学习与记录',
      [registry.navGroupTitle('garden'), registry.navGroupTitle('life'), registry.navGroupTitle('study')]);
    check('reset-title-store', Object.keys(store.get().settings.ui.navGroupTitles || {}).length === 0, store.get().settings.ui.navGroupTitles);
    check('reset-order', registry.navIds()[0] === 'pomodoro' &&
      registry.navIds().indexOf('tasks') < registry.navIds().indexOf('forest') &&
      registry.navIds().indexOf('forest') < registry.navIds().indexOf('weather'), registry.navIds());
    check('reset-sidebar', sideTitle('garden') === '小树林与图鉴' && sideTitle('life') === '天气与放松' && sideTitle('study') === '学习与记录');

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
    out.ok = false;
  }
  return out;
})()
