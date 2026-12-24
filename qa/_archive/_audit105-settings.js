/* R105 审计：设置页 —— 模块开关 / 分组与顺序 / 主题 / 备份状态与列表 / 备份→恢复整链 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const click = (n) => n && n.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  const change = (n) => n && n.dispatchEvent(new Event('change', { bubbles: true }));

  for (let i = 0; i < 20 && !document.querySelector('.settings-page'); i++) {
    registry.activate('settings');
    await sleep(300);
  }
  await sleep(700);
  const page = document.querySelector('.settings-page');
  check('设置页已渲染', !!page);
  if (!page) return out;

  const secs = [...page.querySelectorAll('[data-sec]')].map((s) => s.dataset.sec);
  check('七个分区齐全', ['navOrder', 'plugins', 'tags', 'behavior', 'data', 'logs', 'about'].every((k) => secs.includes(k)), secs.join(','));

  // ---------- 模块开关 ----------
  const pluginSec = page.querySelector('[data-sec="plugins"]');
  const rows = [...pluginSec.querySelectorAll('.set-row')];
  check('模块行数 = 模块数 - 设置自身', rows.length === registry.list().length - 1, rows.length + '/' + registry.list().length);
  check('模块列表里不出现设置自己', !rows.some((r) => r.textContent.includes('设置')));
  const pomRow = rows.find((r) => r.textContent.includes('核心模块'));
  check('专注页是锁定开关', pomRow && pomRow.querySelector('input').disabled && pomRow.textContent.includes('专注'), pomRow && pomRow.querySelector('.set-label').textContent);

  const findToolRow = () => [...page.querySelectorAll('[data-sec="plugins"] .set-row')].find((r) => r.textContent.includes('小工具'));
  const toolRow = findToolRow();
  const toolSwitch = toolRow && toolRow.querySelector('input');
  const enabledBefore = registry.isEnabled('toolkit');
  toolSwitch.checked = false;
  change(toolSwitch);
  await sleep(600);
  check('关闭小工具后 registry 立即生效', registry.isEnabled('toolkit') === false, registry.isEnabled('toolkit'));
  check('关闭状态写入存档', store.get().settings.modules.toolkit === false, store.get().settings.modules.toolkit);
  const toolSwitch2 = findToolRow().querySelector('input');
  check('开关重绘后仍指向关闭态', !!toolSwitch2 && toolSwitch2.checked === false);
  toolSwitch2.checked = true;
  change(toolSwitch2);
  await sleep(600);
  check('重新打开恢复', registry.isEnabled('toolkit') === enabledBefore && store.get().settings.modules.toolkit === enabledBefore, registry.isEnabled('toolkit') + '/' + store.get().settings.modules.toolkit);

  // ---------- 分组重命名 ----------
  const titleInput = page.querySelector('[data-ref="nav-group-title-garden"]');
  check('分组名输入框存在且为默认名', titleInput && titleInput.value === '小树林与图鉴', titleInput && titleInput.value);
  titleInput.value = 'QA花园组';
  change(titleInput);
  await sleep(450);
  check('分组改名生效', registry.navGroupTitle('garden') === 'QA花园组', registry.navGroupTitle('garden'));
  const titleAfter = page.querySelector('[data-ref="nav-group-title-garden"]');
  check('改名后标题回填', titleAfter && titleAfter.value === 'QA花园组', titleAfter && titleAfter.value);
  titleInput.value = '';
  change(titleInput);
  await sleep(450);
  check('留空恢复默认名', registry.navGroupTitle('garden') === '小树林与图鉴', registry.navGroupTitle('garden'));

  // ---------- 组内排序 ----------
  const gardenIds = registry.navIds().filter((id) => id !== 'pomodoro' && registry.navGroupOf(id) === 'garden');
  check('花园组至少两个页面', gardenIds.length >= 2, gardenIds.join(','));
  const lastId = gardenIds[gardenIds.length - 1];
  const beforeIds = registry.navIds().slice();
  click(page.querySelector('[data-ref="nav-up-' + lastId + '"]'));
  await sleep(450);
  const afterIds = registry.navIds();
  const beforePos = beforeIds.indexOf(lastId);
  const afterPos = afterIds.indexOf(lastId);
  check('上移后位置前移一位', afterPos === beforePos - 1, beforePos + '→' + afterPos);
  click(page.querySelector('[data-ref="navOrderReset"]'));
  await sleep(500);
  check('恢复默认分组与顺序', registry.navIds().join(',') === beforeIds.join(','), registry.navIds().slice(0, 4).join(','));

  // ---------- 主题 ----------
  const themeBtn = page.querySelector('[data-sec="behavior"] [data-theme="dark"]');
  click(themeBtn);
  await sleep(400);
  check('切换深色生效', document.documentElement.dataset.theme === 'dark', document.documentElement.dataset.theme);
  check('主题写入存档', store.get().settings.app.theme === 'dark', store.get().settings.app.theme);
  check('按钮高亮跟随', themeBtn.classList.contains('is-active'));
  click(page.querySelector('[data-sec="behavior"] [data-theme="light"]'));
  await sleep(400);
  check('切回浅色', document.documentElement.dataset.theme === 'light' && store.get().settings.app.theme === 'light');

  // ---------- 数据摘要 ----------
  const tags = [...page.querySelectorAll('[data-sec="data"] .data-summary .tag')].map((t) => t.textContent);
  check('数据摘要四枚标签', tags.length === 4 && tags[0].indexOf('累计') === 0, tags.join(' | '));

  // ---------- 备份状态与列表 ----------
  const backupText = page.querySelector('[data-ref="backupText"]');
  const marker = () => ({ id: 'qa105-task', title: 'R105 恢复标记', tag: '__all__', done: false, createdAt: Date.now(), updatedAt: Date.now(), pomodoros: 0, estimate: 0 });
  store.replace(Object.assign({}, store.get(), { tasks: [marker()] }), 'qa105-seed');
  await sleep(400);
  click(page.querySelector('[data-ref="backupNow"]'));
  await sleep(1200);
  const status = await window.ff.backupStatus();
  check('立即备份成功', status.ok && status.count >= 1, status.count + '/' + (status.lastFile || ''));
  check('备份状态文案已更新', /上次备份/.test(backupText.textContent), backupText.textContent);
  click(page.querySelector('[data-ref="backupToggle"]'));
  await sleep(900);
  const items = [...page.querySelectorAll('.backup-item')];
  check('备份列表有内容', items.length >= 1, items.length);
  const kinds = items.map((i) => (i.querySelector('.backup-kind') || {}).textContent);
  check('备份类型标注合法', kinds.every((k) => ['每日', '手动', '升级前', '备份'].includes(k)), kinds.join(','));
  check('手动备份出现在列表里', kinds.includes('手动'), kinds.join(','));
  check('列表按钮文案正确', page.querySelector('[data-ref="backupToggle"]').textContent === '收起备份');

  // ---------- 备份 → 恢复整链 ----------
  const manual = items.find((i) => (i.querySelector('.backup-kind') || {}).textContent === '手动');
  const countBefore = (await window.ff.backupStatus()).count;
  store.commit('qa105-wipe', (d) => { d.tasks = []; });
  await sleep(500);
  check('清掉标记后当前数据为空', store.get().tasks.length === 0);
  click(manual.querySelector('button'));
  let dlg = null;
  for (let i = 0; i < 20; i++) {
    await sleep(200);
    const host = document.getElementById('dialog-host');
    if (host && !host.hidden && host.querySelector('.dialog')) { dlg = host.querySelector('.dialog'); break; }
  }
  check('恢复前弹出确认框', !!dlg, dlg ? dlg.querySelector('h3').textContent : 'no dialog');
  if (dlg) {
    check('确认框列出备份内容', /专注记录/.test(dlg.textContent) && /确认恢复/.test(dlg.textContent));
    const okBtn = [...dlg.querySelectorAll('button')].find((b) => b.textContent === '确认恢复');
    click(okBtn);
    await sleep(1600);
  }
  check('恢复后标记任务回来了', (store.get().tasks || []).some((t) => t && t.title === 'R105 恢复标记'), (store.get().tasks || []).map((t) => t.title).join(','));
  const countAfter = (await window.ff.backupStatus()).count;
  check('恢复前自动多存一份', countAfter === countBefore + 1, countBefore + '→' + countAfter);
  await sleep(600);
  check('恢复后页面仍在设置页', !!document.querySelector('.settings-page'), 'active=' + registry.activeId + ' pages=' + document.querySelectorAll('.page-head h1').length);

  // ---------- 清空入口 ----------
  const clearBtn = page.querySelector('[data-ref="clearAll"]') || document.querySelector('[data-ref="clearAll"]');
  check('清空按钮存在且是危险样式', !!clearBtn && clearBtn.classList.contains('btn-danger'), clearBtn ? clearBtn.className : 'none');

  const keep = store.get().settings || {};
  store.replace({ settings: Object.assign({}, keep, { modules: {} }) }, 'qa105-clear');
  out.ok = out.errors.length === 0;
  return out;
})()
