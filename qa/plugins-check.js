/* 插件与侧边栏排序专项：小工具、天气、开关、排序、番茄钟固定。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false };
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };

  try {
    store.replace({}, 'qa-plugins-reset');
    // 等首页真正挂载完，避免复位数据触发的自动激活把随后的 toolkit 切走
    await waitFor(() => document.querySelector('.pomo-page') || document.querySelector('.toolkit-page'), 8000);
    await sleep(420);

    out.defaultIds = registry.navIds();
    out.pomodoroFirst = out.defaultIds[0] === 'pomodoro';
    out.toolRegistered = !!registry.get('toolkit');
    out.weatherRegistered = !!registry.get('weather');
    out.settingsLast = (() => {
      const items = [...document.querySelectorAll('#nav .nav-item')].map(x => x.dataset.nav);
      return items[items.length - 1] === 'settings';
    })();

    // ---------- 小工具 ----------
    registry.activate('toolkit');
    await waitFor(() => document.querySelector('.toolkit-page'));
    await sleep(220);
    out.toolkitMounted = !!document.querySelector('.toolkit-page');
    if (!out.toolkitMounted) throw new Error('toolkit 页没有挂载，无法继续检查小工具');
    out.toolkitPlaceholder = (document.querySelector('[data-ref="randomResult"]') || {}).textContent || '';
    out.toolkitPlaceholderEmpty = !!document.querySelector('.tool-number.is-empty');
    out.toolkitCards = {
      random: !!document.querySelector('[data-ref="randomResult"]'),
      single: !!document.querySelector('[data-ref="singleDie"]'),
      double: !!document.querySelector('[data-ref="doubleDice"]'),
      answer: !!document.querySelector('[data-ref="answerPage"]'),
    };

    const randomBtn = document.querySelector('[data-ref="randomBtn"]');
    if (randomBtn) { randomBtn.click(); await sleep(120); }
    out.randomValue = Number(document.querySelector('[data-ref="randomResult"]').textContent);
    out.randomInRange = Number.isInteger(out.randomValue) && out.randomValue >= 0 && out.randomValue <= 100;

    const singleBtn = document.querySelector('[data-ref="singleBtn"]');
    if (singleBtn) { singleBtn.click(); await sleep(120); }
    out.singleDie = document.querySelector('[data-ref="singleDie"] .die-face');
    out.singleValue = out.singleDie ? Number(out.singleDie.dataset.value) : null;

    const doubleBtn = document.querySelector('[data-ref="doubleBtn"]');
    if (doubleBtn) { doubleBtn.click(); await sleep(120); }
    out.doubleFaces = [...document.querySelectorAll('[data-ref="doubleDice"] .die-face')].map(x => Number(x.dataset.value));
    out.doubleText = (document.querySelector('[data-ref="doubleText"]') || {}).textContent || '';

    const answerInput = document.querySelector('[data-ref="answerInput"]');
    const answerOpen = document.querySelector('[data-ref="answerOpen"]');
    if (answerInput && answerOpen) {
      answerInput.value = '500';
      answerOpen.click();
      await sleep(120);
      out.answerPage500 = (document.querySelector('[data-ref="answerPage"]') || {}).textContent;
      out.answerText500 = (document.querySelector('[data-ref="answerText"]') || {}).textContent || '';
    }
    const answerRandom = document.querySelector('[data-ref="answerRandom"]');
    if (answerRandom) {
      answerRandom.click();
      await sleep(120);
      out.answerRandomPage = Number((document.querySelector('[data-ref="answerPage"]') || {}).textContent);
      out.answerRandomInRange = Number.isInteger(out.answerRandomPage) && out.answerRandomPage >= 1 && out.answerRandomPage <= 500;
    }
    const page = document.querySelector('.toolkit-page');
    out.toolkitOverflow = page ? { x: page.scrollWidth > page.clientWidth + 1, scrollWidth: page.scrollWidth, clientWidth: page.clientWidth } : null;

    // ---------- 设置页排序 ----------
    registry.activate('settings');
    await waitFor(() => document.querySelector('[data-ref="nav-up-weather"]'));
    await sleep(220);
    out.orderUi = {
      upWeather: !!document.querySelector('[data-ref="nav-up-weather"]'),
      downWeather: !!document.querySelector('[data-ref="nav-down-weather"]'),
      reset: !!document.querySelector('[data-ref="navOrderReset"]'),
      fixedTag: (document.querySelector('[data-nav-row="pomodoro"] .nav-order-fixed') || {}).textContent || '',
      fixedDesc: (document.querySelector('[data-nav-row="pomodoro"] .set-desc') || {}).textContent || '',
      fixedHasButtons: !!document.querySelector('[data-nav-row="pomodoro"] [data-nav-id]'),
      cardFirst: (() => {
        const card = document.querySelector('[data-sec="navOrder"]');
        const col = card ? card.parentElement : null;
        return !!(col && col.firstElementChild === card);
      })(),
    };

    document.querySelector('[data-ref="nav-up-weather"]').click();
    await sleep(220);
    out.afterMoveUpIds = registry.navIds();
    out.navOrderSaved = (store.get().settings.ui.navOrder || []).slice();
    out.weatherMoved = out.afterMoveUpIds.indexOf('weather') < out.defaultIds.indexOf('weather');
    out.weatherBeforeNoise = out.afterMoveUpIds.indexOf('weather') < out.afterMoveUpIds.indexOf('noise');

    document.querySelector('[data-ref="navOrderReset"]').click();
    await sleep(220);
    out.afterResetIds = registry.navIds();
    out.resetWorks = JSON.stringify(out.afterResetIds) === JSON.stringify(out.defaultIds);

    // ---------- 天气 ----------
    registry.activate('weather');
    const hero = await waitFor(() => document.querySelector('.weather-hero'), 15000);
    await sleep(220);
    out.weatherMounted = !!document.querySelector('.weather-page');
    out.weatherHero = !!hero;
    out.weatherAdviceCount = document.querySelectorAll('.weather-advice-list li').length;
    out.weatherForecastCount = document.querySelectorAll('.forecast-day').length;
    out.weatherLocation = (document.querySelector('.weather-location') || {}).textContent || '';
    out.weatherStatus = (document.querySelector('[data-ref="weatherStatus"]') || {}).textContent || '';
    out.weatherHasFallback = !!document.querySelector('.weather-empty');
    const weatherPage = document.querySelector('.weather-page');
    out.weatherOverflow = weatherPage ? { x: weatherPage.scrollWidth > weatherPage.clientWidth + 1, scrollWidth: weatherPage.scrollWidth, clientWidth: weatherPage.clientWidth } : null;

    // ---------- 单独关闭天气，番茄钟与任务仍在 ----------
    registry.setEnabled('weather', false);
    await sleep(220);
    out.weatherOff = {
      navGone: !document.querySelector('#nav .nav-item[data-nav="weather"]'),
      settingSaved: !!(store.get().settings.modules.weather === false),
      toolkitStillOn: !!document.querySelector('#nav .nav-item[data-nav="toolkit"]'),
      pomodoroStillOn: !!document.querySelector('#nav .nav-item[data-nav="pomodoro"]'),
    };
    registry.activate('pomodoro');
    await sleep(260);
    out.pomodoroAfterWeatherOff = !!document.querySelector('.pomo-page');

    registry.setEnabled('weather', true);
    await sleep(220);
    out.weatherBack = !!document.querySelector('#nav .nav-item[data-nav="weather"]');

    // ---------- 单独关闭小工具，番茄钟/任务/天气仍在 ----------
    registry.setEnabled('toolkit', false);
    await sleep(220);
    out.toolkitOff = {
      navGone: !document.querySelector('#nav .nav-item[data-nav="toolkit"]'),
      settingSaved: !!(store.get().settings.modules.toolkit === false),
      weatherStillOn: !!document.querySelector('#nav .nav-item[data-nav="weather"]'),
      pomodoroStillOn: !!document.querySelector('#nav .nav-item[data-nav="pomodoro"]'),
        };
    registry.activate('pomodoro');
    await sleep(260);
    out.pomodoroAfterToolkitOff = !!document.querySelector('.pomo-page');
    registry.setEnabled('toolkit', true);
    await sleep(220);
    out.toolkitBack = !!document.querySelector('#nav .nav-item[data-nav="toolkit"]');

    out.ok = out.pomodoroFirst && out.toolRegistered && out.weatherRegistered && out.settingsLast
      && out.toolkitMounted && out.toolkitCards.random && out.toolkitCards.single && out.toolkitCards.double && out.toolkitCards.answer
      && out.toolkitPlaceholder === '?' && out.toolkitPlaceholderEmpty
      && out.randomInRange && out.singleValue >= 1 && out.singleValue <= 6
      && out.doubleFaces.length === 2 && out.doubleFaces.every(v => v >= 1 && v <= 6)
      && out.answerPage500 === '500' && out.answerText500.length > 0 && out.answerRandomInRange
      && out.toolkitOverflow && !out.toolkitOverflow.x
      && out.orderUi.upWeather && out.orderUi.downWeather && out.orderUi.reset && out.orderUi.fixedTag.indexOf('固定') >= 0
      && out.orderUi.fixedDesc.indexOf('固定第一位') >= 0 && !out.orderUi.fixedHasButtons && out.orderUi.cardFirst
      && out.weatherMoved && out.weatherBeforeNoise && out.resetWorks
      && out.weatherMounted && out.weatherHero && out.weatherAdviceCount >= 2 && out.weatherForecastCount >= 5
      && out.weatherOverflow && !out.weatherOverflow.x
      && out.weatherOff.navGone && out.weatherOff.settingSaved && out.weatherOff.toolkitStillOn && out.weatherOff.pomodoroStillOn
      && out.pomodoroAfterWeatherOff && out.weatherBack
      && out.toolkitOff.navGone && out.toolkitOff.settingSaved && out.toolkitOff.weatherStillOn && out.toolkitOff.pomodoroStillOn
      && out.pomodoroAfterToolkitOff && out.toolkitBack;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
