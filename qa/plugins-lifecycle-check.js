/* 插件生命周期与分组回归：
   1) 关闭当前激活插件必须卸载页面、清掉 webview / keepAlive，而不是留在后台；
   2) 关闭后导航立即消失，重新打开后回来；
   3) 侧边栏按三组展示，页面可以在设置之外通过 API 改组；
   4) 重设分组后回到默认三组。
*/
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 15000) => {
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
  const navGroupIds = () => Array.from(document.querySelectorAll('.nav-group[data-nav-group]')).map(x => x.dataset.navGroup);
  const navIds = () => Array.from(document.querySelectorAll('.nav-item[data-nav]')).map(x => x.dataset.nav);
  const hostRoots = () => Array.from(document.querySelectorAll('#page-host > .page-host')).length;
  const keepAlive = () => document.querySelectorAll('.page-keepalive').length;
  const webviews = () => document.querySelectorAll('webview').length;

  try {
    store.replace({}, 'qa-plugin-lifecycle');
    await waitFor(() => registry.activeId, 15000);
    await sleep(350);

    // ---- 分组默认形态 ----
    const groups = navGroupIds();
    check('three-nav-groups', groups.length === 3 && groups.join(',') === 'garden,life,study', groups);
    const garden = Array.from(document.querySelectorAll('[data-nav-group="garden"] .nav-item[data-nav]')).map(x => x.dataset.nav);
    const life = Array.from(document.querySelectorAll('[data-nav-group="life"] .nav-item[data-nav]')).map(x => x.dataset.nav);
    check('garden-has-forest-catalog', garden.includes('forest') && garden.includes('catalog'), garden);
    check('life-has-weather-toolkit-noise', ['weather', 'toolkit', 'noise'].every(x => life.includes(x)), life);
    check('main-nav-still-first', (document.querySelector('#nav .nav-item[data-nav]') || {}).dataset.nav === 'pomodoro');

    // ---- 改组 / 重置 ----
    const oldGroup = registry.navGroupOf('tasks');
    const moved = registry.setNavGroup('tasks', 'garden');
    await sleep(160);
    check('move-group-ok', moved === true && registry.navGroupOf('tasks') === 'garden' &&
      !!document.querySelector('[data-nav-group="garden"] .nav-item[data-nav="tasks"]'), { oldGroup, now: registry.navGroupOf('tasks') });
    check('move-group-invalid-refused', registry.setNavGroup('settings', 'garden') === false);
    registry.resetNavGroups();
    await sleep(160);
    check('reset-groups-ok', registry.navGroupOf('tasks') === oldGroup && navGroupIds().join(',') === 'garden,life,study');

    // ---- 关闭激活中的白噪音：必须彻底卸载 ----
    registry.activate('noise');
    await sleep(900);
    check('noise-active-before', registry.activeId === 'noise');
    const noiseRootsBefore = hostRoots();
    const noiseViewsBefore = webviews();
    const offNoise = registry.setEnabled('noise', false);
    await sleep(650);
    check('noise-disable-returned', offNoise === true);
    check('noise-disabled', registry.isEnabled('noise') === false);
    check('noise-not-active', registry.activeId !== 'noise', registry.activeId);
    check('noise-nav-removed', !navIds().includes('noise'));
    check('noise-webview-cleared', webviews() === 0, { before: noiseViewsBefore, after: webviews() });
    check('noise-keepalive-cleared', keepAlive() === 0, keepAlive());
    check('noise-root-cleared', hostRoots() === 1, { before: noiseRootsBefore, after: hostRoots() });

    const onNoise = registry.setEnabled('noise', true);
    await sleep(260);
    check('noise-reenable', onNoise === true && registry.isEnabled('noise') === true && navIds().includes('noise'));

    // ---- 关闭激活中的天气：不留 keepAlive / webview ----
    registry.activate('weather');
    await sleep(700);
    check('weather-active-before', registry.activeId === 'weather');
    const offWeather = registry.setEnabled('weather', false);
    await sleep(500);
    check('weather-disabled', offWeather === true && registry.isEnabled('weather') === false);
    check('weather-not-active', registry.activeId !== 'weather', registry.activeId);
    check('weather-cleared', webviews() === 0 && keepAlive() === 0 && hostRoots() === 1, { webviews: webviews(), keepAlive: keepAlive(), roots: hostRoots() });
    registry.setEnabled('weather', true);
    await sleep(200);

    // ---- 设置本身不可关闭 ----
    check('settings-locked', registry.setEnabled('settings', false) === false && registry.isEnabled('settings') === true);

    // ---- 塔罗全屏：没有全屏 backdrop blur，7 张牌不再叠四层背景 ----
    registry.activate('toolkit');
    await sleep(500);
    const opener = document.querySelector('[data-ref="tarotOpen"]');
    if (opener) {
      const t0 = performance.now();
      opener.click();
      await sleep(120);
      const overlay = document.querySelector('.tarot-overlay.is-open');
      const pickCount = document.querySelectorAll('.tarot-pick-card').length;
      const overlayStyle = overlay ? getComputedStyle(overlay) : null;
      const backStyle = document.querySelector('.tarot-back');
      const backBg = backStyle ? getComputedStyle(backStyle).backgroundImage : '';
      const elapsed = Math.round(performance.now() - t0);
      check('tarot-overlay-open', !!overlay && pickCount === 7, { pickCount, elapsed });
      check('tarot-no-backdrop-blur', !!overlayStyle && (overlayStyle.backdropFilter === 'none' || overlayStyle.backdropFilter === ''), overlayStyle && overlayStyle.backdropFilter);
      check('tarot-back-layers-slim', (backBg.match(/gradient\(/g) || []).length <= 3, (backBg.match(/gradient\(/g) || []).length);
      // 点一张牌翻牌，确认改样式后交互仍正常
      const card = document.querySelector('.tarot-pick-card');
      if (card) {
        card.click();
        await sleep(450);
        check('tarot-pick-reveal', !!document.querySelector('.tarot-reveal'), document.querySelector('.tarot-reveal') ? 'reveal' : 'missing');
        const close = document.querySelector('.tarot-close');
        if (close) close.click();
      }
    } else {
      check('tarot-entry-present', false);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
    out.ok = false;
  }
  return out;
})()
